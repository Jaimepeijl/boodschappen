package nl.boodschappen.list;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.Test;

class ListTest extends ApiTest {

	@Test
	void householdSeesOnlySharedLists() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		createList(jaime, "Week", true);
		createList(jaime, "Verrassing", false);
		var lists = anna.get("/api/lists").body();
		assertThat(lists.findValuesAsString("name")).containsExactly("Week");
		assertThat(lists.get(0).path("role").asString()).isEqualTo("BEWERKEN");
		assertThat(jaime.get("/api/lists").body().size()).isEqualTo(2);
	}

	@Test
	void guestSeesOneListAndNothingOfTheHousehold() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Vakantie", false);
		createList(jaime, "Week", true);
		Api guest = guest(jaime, list, "BEKIJKEN", "gast");
		assertThat(guest.get("/api/lists").body().findValuesAsString("name")).containsExactly("Vakantie");
		assertThat(guest.get("/api/lists/" + list).text("role")).isEqualTo("BEKIJKEN");
		assertThat(guest.get("/api/household").status()).isEqualTo(404);
		assertThat(guest.post("/api/lists", Map.of("name", "X", "type", "ALGEMEEN", "sharedWithHousehold", false)).text("code"))
			.isEqualTo("NO_HOUSEHOLD");
	}

	@Test
	void existingUserOpensAListInvitation() {
		Api jaime = manager("jaime");
		Api buur = otherManager("buur");
		String list = createList(jaime, "Feest", false);
		String path = jaime.post("/api/lists/" + list + "/invitations", Map.of("role", "BEWERKEN")).text("path");
		var opened = buur.post("/api/links/" + token(path) + "/accept", null);
		assertThat(opened.text("listId")).isEqualTo(list);
		assertThat(send(buur, list, addition("Slingers")).status()).isEqualTo(200);
		String again = jaime.post("/api/lists/" + list + "/invitations", Map.of("role", "BEKIJKEN")).text("path");
		assertThat(buur.post("/api/links/" + token(again) + "/accept", null).text("code")).isEqualTo("ALREADY_MEMBER");
	}

	@Test
	void changedAndWithdrawnAccessWorksAtOnce() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Vakantie", false);
		Api guest = guest(jaime, list, "BEWERKEN", "gast");
		String member = "/api/lists/" + list + "/members/" + id(guest);
		assertThat(jaime.patch(member, Map.of("role", "BEKIJKEN")).status()).isEqualTo(204);
		assertThat(send(guest, list, addition("Melk")).status()).isEqualTo(403);
		assertThat(jaime.delete(member).status()).isEqualTo(204);
		assertThat(guest.get("/api/lists/" + list).status()).isEqualTo(404);
		assertThat(guest.get("/api/lists").body().size()).isZero();
	}

	@Test
	void ownerSeesWhoHasAccessAndWithdrawsInvitations() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Vakantie", true);
		guest(jaime, list, "BEKIJKEN", "gast");
		jaime.post("/api/lists/" + list + "/invitations", Map.of("role", "BEWERKEN"));
		var sharing = jaime.get("/api/lists/" + list + "/members").body();
		assertThat(sharing.path("sharedWithHousehold").asBoolean()).isTrue();
		assertThat(sharing.path("members").findValuesAsString("displayName")).containsExactly("gast");
		String invitation = sharing.path("invitations").get(0).path("id").asString();
		assertThat(jaime.delete("/api/lists/" + list + "/invitations/" + invitation).status()).isEqualTo(204);
		assertThat(jaime.get("/api/lists/" + list + "/members").body().path("invitations").size()).isZero();
	}

	@Test
	void ownerChangesTheList() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String list = createList(jaime, "Week", true);
		assertThat(jaime.patch("/api/lists/" + list, Map.of("name", " Weekend ")).status()).isEqualTo(204);
		assertThat(anna.get("/api/lists/" + list).text("name")).isEqualTo("Weekend");
		assertThat(jaime.patch("/api/lists/" + list, Map.of("sharedWithHousehold", false)).status()).isEqualTo(204);
		assertThat(anna.get("/api/lists/" + list).status()).isEqualTo(404);
		assertThat(jaime.get("/api/lists/" + list).text("name")).isEqualTo("Weekend");
		assertThat(jaime.patch("/api/lists/" + list, Map.of("name", "")).text("code")).isEqualTo("LIST_NAME_INVALID");
	}

	@Test
	void deletedListDisappearsButPurchasesStay() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Week", true);
		var milk = addition("Melk");
		send(jaime, list, milk);
		send(jaime, list, operation("AFVINKEN", (String) milk.get("itemId"), "roundId", milk.get("roundId")));
		String open = jaime.post("/api/lists/" + list + "/invitations", Map.of("role", "BEKIJKEN")).text("path");
		assertThat(jaime.delete("/api/lists/" + list).status()).isEqualTo(204);
		assertThat(jaime.get("/api/lists").body().size()).isZero();
		assertThat(jaime.get("/api/lists/" + list).status()).isEqualTo(404);
		assertThat(browser().get("/api/links/" + token(open)).text("code")).isEqualTo("LINK_REVOKED");
		assertThat(jdbc.sql("select count(*) from purchase where voided_at is null").query(Long.class).single()).isEqualTo(1);
	}

	/** Another tab may have logged in as someone else, with the same cookie. */
	@Test
	void refusesRequestsMeantForAnotherUser() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Week", true);
		String anna = id(member(jaime, "anna"));
		String own = id(jaime);
		jaime.header("X-User", own);
		assertThat(send(jaime, list, addition("Melk")).status()).isEqualTo(200);
		Api other = login("jaime").header("X-User", anna);
		var refused = send(other, list, addition("Brood"));
		assertThat(refused.status()).isEqualTo(409);
		assertThat(refused.text("code")).isEqualTo("USER_CHANGED");
		assertThat(other.get("/api/lists").text("code")).isEqualTo("USER_CHANGED");
		assertThat(browser().header("X-User", anna).get("/api/lists").status()).isEqualTo(401);
	}

	@Test
	void overviewCountsOpenItems() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Week", true);
		send(jaime, list, addition("Melk"));
		var bread = addition("Brood");
		send(jaime, list, bread);
		send(jaime, list, operation("AFVINKEN", (String) bread.get("itemId"), "roundId", bread.get("roundId")));
		assertThat(jaime.get("/api/lists").body().get(0).path("openCount").asInt()).isEqualTo(1);
		assertThat(jaime.get("/api/lists").body().get(0).path("revision").asLong()).isEqualTo(3);
	}

}
