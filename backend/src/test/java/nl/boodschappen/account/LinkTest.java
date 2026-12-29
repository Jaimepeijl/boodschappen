package nl.boodschappen.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.Test;

class LinkTest extends ApiTest {

	@Test
	void linkTellsWhatItIsFor() {
		Api jaime = manager("Jaime");
		var link = browser().get("/api/links/" + invite(jaime));
		assertThat(link.text("purpose")).isEqualTo("HUISHOUDEN");
		assertThat(link.text("name")).isEqualTo("Familie");
		assertThat(link.text("invitedBy")).isEqualTo("Jaime");
	}

	@Test
	void linkWorksOnce() {
		Api jaime = manager("jaime");
		String token = invite(jaime);
		assertThat(accept(token, "anna").status()).isEqualTo(200);
		assertThat(accept(token, "tom").text("code")).isEqualTo("LINK_USED");
		assertThat(browser().get("/api/links/" + token).status()).isEqualTo(410);
	}

	@Test
	void linkWorksOnceEvenWhenUsedAtTheSameTime() throws Exception {
		Api jaime = manager("jaime");
		String token = invite(jaime);
		try (var pool = Executors.newFixedThreadPool(4)) {
			var tasks = IntStream.range(0, 4).<Callable<Integer>>mapToObj(i -> () -> accept(token, "anna" + i).status()).toList();
			var statuses = pool.invokeAll(tasks).stream().map(f -> f.resultNow()).toList();
			assertThat(statuses).containsOnlyOnce(200).filteredOn(s -> s != 200).containsOnly(410);
		}
		assertThat(jdbc.sql("select count(*) from app_user").query(Long.class).single()).isEqualTo(2);
	}

	@Test
	void expiredWithdrawnAndUnknownLinksSaySo() {
		Api jaime = manager("jaime");
		String expired = invite(jaime);
		jdbc.sql("update link_token set expires_at = now() - interval '1 second' where used_at is null").update();
		assertThat(accept(expired, "anna").text("code")).isEqualTo("LINK_EXPIRED");

		String withdrawn = invite(jaime);
		var open = jaime.get("/api/household/invitations").body();
		assertThat(open.size()).isEqualTo(1);
		assertThat(jaime.delete("/api/household/invitations/" + open.get(0).path("id").asString()).status()).isEqualTo(204);
		assertThat(accept(withdrawn, "anna").text("code")).isEqualTo("LINK_REVOKED");
		assertThat(accept("bestaat-niet", "anna").text("code")).isEqualTo("LINK_UNKNOWN");
	}

	@Test
	void aMistakeDoesNotUseUpTheLink() {
		Api jaime = manager("jaime");
		String token = invite(jaime);
		assertThat(accept(token, "Jaime").text("code")).isEqualTo("USERNAME_TAKEN");
		assertThat(accept(token, "a b").text("code")).isEqualTo("USERNAME_INVALID");
		assertThat(browser().post(path(token), Map.of("username", "anna", "displayName", "Anna", "password", "kort")).text("code"))
			.isEqualTo("PASSWORD_INVALID");
		assertThat(browser().post(path(token), Map.of("username", "anna", "displayName", "Anna", "password", "é".repeat(40))).text("code"))
			.isEqualTo("PASSWORD_INVALID");
		assertThat(accept(token, "anna").status()).isEqualTo(200);
	}

	@Test
	void databaseNeverHoldsAUsableLink() {
		String token = invite(manager("jaime"));
		assertThat(jdbc.sql("select token_hash from link_token").query(String.class).list()).isNotEmpty().doesNotContain(token);
	}

	@Test
	void someoneWithAnAccountJoinsWithoutANewOne() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		jdbc.sql("delete from household_member where user_id = ?::uuid").param(id(anna)).update();
		assertThat(anna.post(path(invite(jaime)), null).status()).isEqualTo(200);
		assertThat(anna.get("/api/household").text("name")).isEqualTo("Familie");
		assertThat(jdbc.sql("select count(*) from app_user").query(Long.class).single()).isEqualTo(2);
	}

	@Test
	void oneHouseholdPerPerson() {
		Api jaime = manager("jaime");
		Api buur = otherManager("buur");
		String token = invite(jaime);
		assertThat(buur.post(path(token), null).text("code")).isEqualTo("HAS_HOUSEHOLD");
		assertThat(jaime.post(path(token), null).text("code")).isEqualTo("ALREADY_MEMBER");
		assertThat(accept(token, "anna").status()).isEqualTo(200);
	}

	@Test
	void resetLinkSetsANewPasswordAndEndsOldSessions() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String token = token(jaime.post("/api/household/members/" + id(anna) + "/reset-link", null).text("path"));
		assertThat(browser().get("/api/links/" + token).text("name")).isEqualTo("anna");
		Api phone = browser();
		assertThat(phone.post(path(token), Map.of("password", "heel-nieuw-wachtwoord")).status()).isEqualTo(200);
		assertThat(id(phone)).isNotEmpty();
		assertThat(anna.get("/api/household").status()).isEqualTo(401);
		assertThat(browser().post("/api/login", Map.of("username", "anna", "password", PASSWORD)).status()).isEqualTo(401);
	}

	@Test
	void onlyTheNewestResetLinkWorksAndOnlyUntilThePasswordChanges() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String reset = "/api/household/members/" + id(anna) + "/reset-link";
		String first = token(jaime.post(reset, null).text("path"));
		String second = token(jaime.post(reset, null).text("path"));
		assertThat(browser().get("/api/links/" + first).text("code")).isEqualTo("LINK_REVOKED");
		assertThat(browser().get("/api/links/" + second).status()).isEqualTo(200);
		anna.post("/api/account/password", Map.of("current", PASSWORD, "next", "nieuw-wachtwoord"));
		assertThat(browser().get("/api/links/" + second).text("code")).isEqualTo("LINK_REVOKED");
	}

	@Test
	void ownResetLinkKeepsYouLoggedIn() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String token = token(jaime.post("/api/household/members/" + id(anna) + "/reset-link", null).text("path"));
		assertThat(anna.post(path(token), Map.of("password", "heel-nieuw-wachtwoord")).status()).isEqualTo(200);
		assertThat(anna.get("/api/household").status()).isEqualTo(200);
	}

	@Test
	void twoLinksForOneListAtTheSameTimeGiveAClearAnswer() throws Exception {
		Api jaime = manager("jaime");
		Api buur = otherManager("buur");
		try (var pool = Executors.newFixedThreadPool(2)) {
			for (int round = 0; round < 8; round++) {
				String list = createList(jaime, "Feest", false);
				var tasks = IntStream.range(0, 2)
					.mapToObj(i -> path(token(jaime.post("/api/lists/" + list + "/invitations", Map.of("role", "BEWERKEN")).text("path"))))
					.<Callable<Integer>>map(path -> () -> buur.post(path, null).status())
					.toList();
				assertThat(pool.invokeAll(tasks).stream().map(f -> f.resultNow())).containsExactlyInAnyOrder(200, 409);
			}
		}
	}

	@Test
	void resetLinkBelongsToItsOwnerEvenWhenSomeoneElseIsLoggedIn() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String token = token(jaime.post("/api/household/members/" + id(anna) + "/reset-link", null).text("path"));
		assertThat(jaime.post(path(token), Map.of("password", "heel-nieuw-wachtwoord")).status()).isEqualTo(200);
		assertThat(jaime.get("/api/session").body().path("user").path("username").asString()).isEqualTo("anna");
		assertThat(login("jaime").get("/api/household").status()).isEqualTo(200);
	}

	private Api.Response accept(String token, String username) {
		return browser().post(path(token), account(username, null));
	}

	private static String invite(Api manager) {
		return token(manager.post("/api/household/invitations", null).text("path"));
	}

	private static String path(String token) {
		return "/api/links/" + token + "/accept";
	}

}
