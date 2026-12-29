package nl.boodschappen.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.Test;

class HouseholdTest extends ApiTest {

	@Test
	void membersSeeEachOther() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		var household = anna.get("/api/household").body();
		assertThat(household.path("name").asString()).isEqualTo("Familie");
		assertThat(household.path("members").size()).isEqualTo(2);
	}

	@Test
	void onlyTheManagerManages() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		assertThat(anna.post("/api/household/invitations", null).status()).isEqualTo(403);
		assertThat(anna.get("/api/household/invitations").status()).isEqualTo(403);
		assertThat(anna.patch("/api/household", Map.of("name", "Nieuw")).status()).isEqualTo(403);
		assertThat(anna.delete("/api/household/members/" + id(jaime)).status()).isEqualTo(403);
		assertThat(anna.post("/api/household/members/" + id(jaime) + "/reset-link", null).status()).isEqualTo(403);
		assertThat(jaime.patch("/api/household", Map.of("name", " Thuis ")).status()).isEqualTo(204);
		assertThat(anna.get("/api/household").text("name")).isEqualTo("Thuis");
		assertThat(jaime.patch("/api/household", Map.of("name", " ")).status()).isEqualTo(400);
	}

	@Test
	void managerCannotReachAnotherHousehold() {
		Api jaime = manager("jaime");
		Api buur = otherManager("buur");
		jaime.post("/api/household/invitations", null);
		String invitation = jaime.get("/api/household/invitations").body().get(0).path("id").asString();
		assertThat(buur.delete("/api/household/members/" + id(jaime)).status()).isEqualTo(404);
		assertThat(buur.post("/api/household/members/" + id(jaime) + "/reset-link", null).status()).isEqualTo(404);
		assertThat(buur.delete("/api/household/invitations/" + invitation).status()).isEqualTo(404);
	}

	@Test
	void removedMemberLosesAccessAndSharedListsStay() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		createList(anna, "Samen", true);
		createList(anna, "Geheim", false);
		assertThat(jaime.delete("/api/household/members/" + id(anna)).status()).isEqualTo(204);
		assertThat(anna.get("/api/household").status()).isEqualTo(404);
		assertThat(anna.get("/api/lists").body().findValuesAsString("name")).containsExactly("Geheim");
		var lists = jaime.get("/api/lists").body();
		assertThat(lists.findValuesAsString("name")).containsExactly("Samen");
		assertThat(lists.get(0).path("role").asString()).isEqualTo("EIGENAAR");
	}

	@Test
	void linksOfARemovedMemberStopWorking() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String list = createList(anna, "Samen", true);
		String path = anna.post("/api/lists/" + list + "/invitations", Map.of("role", "BEKIJKEN")).text("path");
		jaime.delete("/api/household/members/" + id(anna));
		assertThat(browser().get("/api/links/" + token(path)).text("code")).isEqualTo("LINK_REVOKED");
	}

	@Test
	void removedMemberAlsoLosesAnEarlierInvitationToOneList() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Week", true);
		Api anna = join(jaime.post("/api/lists/" + list + "/invitations", Map.of("role", "BEWERKEN")).text("path"), "anna");
		anna.post("/api/links/" + token(jaime.post("/api/household/invitations", null).text("path")) + "/accept", null);
		assertThat(anna.get("/api/household").status()).isEqualTo(200);
		jaime.delete("/api/household/members/" + id(anna));
		assertThat(anna.get("/api/lists/" + list).status()).isEqualTo(404);
	}

	@Test
	void resetLinkOfARemovedMemberStopsWorking() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String path = jaime.post("/api/household/members/" + id(anna) + "/reset-link", null).text("path");
		jaime.delete("/api/household/members/" + id(anna));
		assertThat(browser().get("/api/links/" + token(path)).text("code")).isEqualTo("LINK_REVOKED");
	}

	@Test
	void sharingUsesTheHouseholdTheOwnerIsInNow() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		Api buur = otherManager("buur");
		String list = createList(anna, "Geheim", false);
		jaime.delete("/api/household/members/" + id(anna));
		assertThat(anna.patch("/api/lists/" + list, Map.of("sharedWithHousehold", true)).text("code")).isEqualTo("NO_HOUSEHOLD");
		anna.post("/api/links/" + token(buur.post("/api/household/invitations", null).text("path")) + "/accept", null);
		assertThat(anna.patch("/api/lists/" + list, Map.of("sharedWithHousehold", true)).status()).isEqualTo(204);
		assertThat(jaime.get("/api/lists/" + list).status()).isEqualTo(404);
		assertThat(buur.get("/api/lists/" + list).status()).isEqualTo(200);
	}

	@Test
	void memberCanLeaveButTheLastManagerCannot() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		assertThat(jaime.delete("/api/household/members/" + id(jaime)).text("code")).isEqualTo("LAST_MANAGER");
		assertThat(anna.delete("/api/household/members/" + id(anna)).status()).isEqualTo(204);
	}

	@Test
	void deletedUserIsLoggedOutAtOnce() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String anna_id = id(anna);
		jdbc.sql("delete from household_member where user_id = ?::uuid").param(anna_id).update();
		jdbc.sql("delete from app_user where id = ?::uuid").param(anna_id).update();
		assertThat(anna.get("/api/lists").status()).isEqualTo(401);
	}

}
