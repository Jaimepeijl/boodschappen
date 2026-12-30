package nl.boodschappen.baby;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import nl.boodschappen.EventStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class BabySitterTest extends ApiTest {

	private static final Duration FAST = Duration.ofSeconds(2);

	private Api jaime;

	private String baby;

	@BeforeEach
	void aHouseholdWithABaby() {
		jaime = manager("jaime");
		enable(jaime, "Emma", true);
		baby = baby(jaime).path("id").asString();
	}

	@Test
	void linkTellsWhatItIsFor() {
		var link = browser().get("/api/links/" + token(invite(jaime)));
		assertThat(link.text("purpose")).isEqualTo("BABY");
		assertThat(link.text("name")).isEqualTo("Emma");
		assertThat(link.text("invitedBy")).isEqualTo("jaime");
	}

	@Test
	void aSitterSeesTheBabyAndNothingElse() {
		String list = createList(jaime, "Week", true);
		String store = createStore(jaime, "Dorpsstraat");
		for (String product : List.of("Melk", "Kaas", "Brood", "Eieren")) {
			buy(jaime, list, product);
		}
		assertThat(jaime.get("/api/trips").body().size()).isEqualTo(1);
		String entry = record(jaime);
		Api oma = join(invite(jaime), "oma");
		assertThat(baby(oma).path("id").asString()).isEqualTo(baby);
		assertThat(baby(oma).path("sitter").asBoolean()).isTrue();
		assertThat(baby(jaime).path("sitter").asBoolean()).isFalse();
		assertThat(ids(oma)).containsExactly(entry);
		assertThat(oma.get(entries() + "?to=" + Instant.now().plusSeconds(60)).body().size()).isEqualTo(1);

		assertThat(oma.get("/api/session").body().path("user").path("household").isNull()).isTrue();
		assertThat(oma.get("/api/lists").body().size()).isZero();
		assertThat(oma.get("/api/lists/" + list).status()).isEqualTo(404);
		assertThat(oma.get("/api/household").status()).isEqualTo(404);
		assertThat(oma.get("/api/household/invitations").status()).isEqualTo(404);
		assertThat(oma.get("/api/trips").body().size()).isZero();
		assertThat(oma.send("PUT", "/api/stores/" + store, Map.of("name", "Anders")).status()).isEqualTo(404);
		assertThat(oma.get("/api/catalog").raw().body()).doesNotContain("Dorpsstraat", "Melk");
	}

	@Test
	void aSitterRecordsAndTheParentsHearIt() {
		Api oma = join(invite(jaime), "oma");
		try (EventStream parents = jaime.events()) {
			parents.expect("verbonden", FAST);
			String entry = record(oma);
			parents.expect("baby", FAST);
			assertThat(jaime.get("/api/baby").body().path("entries").get(0).path("by").asString()).isEqualTo("oma");
			assertThat(oma.patch(entries() + "/" + entry, Map.of("detail", "VIES")).status()).isEqualTo(200);
			parents.expect("baby", FAST);
		}
		try (EventStream sitter = oma.events()) {
			sitter.expect("verbonden", FAST);
			record(jaime);
			sitter.expect("baby", FAST);
		}
	}

	@Test
	void onlyAManagerDecidesWhoSits() {
		Api anna = member(jaime, "anna");
		Api oma = join(invite(jaime), "oma");
		for (var person : Map.of(anna, 403, oma, 404).entrySet()) {
			Api api = person.getKey();
			assertThat(api.get("/api/baby/sitters").status()).isEqualTo(person.getValue());
			assertThat(api.post("/api/baby/invitations", null).status()).isEqualTo(person.getValue());
			assertThat(api.delete("/api/baby/sitters/" + id(oma)).status()).isEqualTo(person.getValue());
			assertThat(enable(api, "Anders", false)).isEqualTo(person.getValue());
		}
		assertThat(ids(oma)).isEmpty();
	}

	@Test
	void aRemovedSitterLosesAccessAtOnce() {
		Api oma = join(invite(jaime), "oma");
		String entry = record(oma);
		JsonNode sitters = sitters(jaime).path("sitters");
		assertThat(sitters.size()).isEqualTo(1);
		assertThat(sitters.get(0).path("displayName").asString()).isEqualTo("oma");
		try (EventStream sitter = oma.events()) {
			sitter.expect("verbonden", FAST);
			assertThat(jaime.delete("/api/baby/sitters/" + sitters.get(0).path("id").asString()).status()).isEqualTo(204);
			sitter.expect("lijsten", FAST);
			record(jaime);
			assertThat(sitter.names()).isEmpty();
		}
		assertThat(baby(oma).isNull()).isTrue();
		assertNoAccess(oma, entry);
		assertThat(sitters(jaime).path("sitters").size()).isZero();
		assertThat(jaime.delete("/api/baby/sitters/" + id(oma)).status()).isEqualTo(404);
		assertThat(jaime.get(entries()).body().findValuesAsString("by")).contains("oma");
		// A new link brings the access back.
		assertThat(accept(oma, invite(jaime)).status()).isEqualTo(200);
		assertThat(ids(oma)).contains(entry);
	}

	@Test
	void switchingOffHidesTheBabyForASitterToo() {
		Api oma = join(invite(jaime), "oma");
		String entry = record(oma);
		String path = invite(jaime);
		enable(jaime, "Emma", false);
		assertThat(baby(oma).isNull()).isTrue();
		assertNoAccess(oma, entry);
		assertThat(browser().get("/api/links/" + token(path)).text("code")).isEqualTo("LINK_REVOKED");
		assertThat(accept(oma, path).text("code")).isEqualTo("LINK_REVOKED");
		assertThat(jaime.post("/api/baby/invitations", null).status()).isEqualTo(404);
		enable(jaime, "Emma", true);
		assertThat(ids(oma)).containsExactly(entry);
		join(path, "opa");
	}

	@Test
	void anInvitationCanBeWithdrawnAndIsNotForTheHousehold() {
		String path = invite(jaime);
		assertThat(jaime.get("/api/household/invitations").body().size()).isZero();
		String id = sitters(jaime).path("invitations").get(0).path("id").asString();
		Api buur = otherManager("buur");
		enable(buur, "Noor", true);
		assertThat(buur.delete("/api/baby/invitations/" + id).status()).isEqualTo(404);
		assertThat(jaime.delete("/api/household/invitations/" + id).status()).isEqualTo(404);
		assertThat(jaime.delete("/api/baby/invitations/" + id).status()).isEqualTo(204);
		assertThat(sitters(jaime).path("invitations").size()).isZero();
		assertThat(browser().get("/api/links/" + token(path)).text("code")).isEqualTo("LINK_REVOKED");
	}

	@Test
	void whoAlreadyTakesPartKeepsTheLinkForSomeoneElse() {
		String path = invite(jaime);
		Api oma = join(invite(jaime), "oma");
		assertThat(accept(jaime, path).text("code")).isEqualTo("ALREADY_MEMBER");
		assertThat(accept(oma, path).text("code")).isEqualTo("ALREADY_MEMBER");
		Api buur = otherManager("buur");
		enable(buur, "Noor", true);
		assertThat(accept(buur, path).text("code")).isEqualTo("HAS_BABY");
		assertThat(accept(oma, invite(buur)).text("code")).isEqualTo("HAS_BABY");
		join(path, "opa");
		assertThat(sitters(jaime).path("sitters").findValuesAsString("displayName")).containsExactly("oma", "opa");
	}

	@Test
	void anEarlierBabyThatIsOffIsNotInTheWay() {
		Api oma = join(invite(jaime), "oma");
		enable(jaime, "Emma", false);
		Api buur = otherManager("buur");
		enable(buur, "Noor", true);
		assertThat(accept(oma, invite(buur)).status()).isEqualTo(200);
		assertThat(baby(oma).path("name").asString()).isEqualTo("Noor");
		enable(jaime, "Emma", true);
		assertThat(baby(oma).path("name").asString()).isEqualTo("Noor");
		assertThat(oma.get(entries()).status()).isEqualTo(404);
	}

	@Test
	void yourOwnBabyComesFirst() {
		Api buur = otherManager("buur");
		assertThat(accept(buur, invite(jaime)).status()).isEqualTo(200);
		assertThat(baby(buur).path("name").asString()).isEqualTo("Emma");
		enable(buur, "Noor", true);
		assertThat(baby(buur).path("name").asString()).isEqualTo("Noor");
		assertThat(baby(buur).path("sitter").asBoolean()).isFalse();
		enable(buur, "Noor", false);
		assertThat(baby(buur).path("name").asString()).isEqualTo("Emma");
		assertThat(baby(jaime).path("name").asString()).isEqualTo("Emma");
	}

	@Test
	void joiningTheHouseholdEndsSitting() {
		Api oma = join(invite(jaime), "oma");
		assertThat(accept(oma, jaime.post("/api/household/invitations", null).text("path")).status()).isEqualTo(200);
		assertThat(sitters(jaime).path("sitters").size()).isZero();
		assertThat(baby(oma).path("sitter").asBoolean()).isFalse();
		assertThat(jaime.delete("/api/household/members/" + id(oma)).status()).isEqualTo(204);
		assertThat(baby(oma).isNull()).isTrue();
	}

	@Test
	void twoLinksAtTheSameTimeGiveAClearAnswer() throws Exception {
		Api buur = otherManager("buur");
		enable(buur, "Noor", true);
		Api gast = guest(jaime, createList(jaime, "Feest", false), "BEKIJKEN", "gast");
		try (var pool = Executors.newFixedThreadPool(2)) {
			for (int round = 0; round < 8; round++) {
				var tasks = List.of(invite(jaime), invite(buur)).stream()
					.<Callable<Integer>>map(path -> () -> accept(gast, path).status()).toList();
				assertThat(pool.invokeAll(tasks).stream().map(f -> f.resultNow())).containsExactlyInAnyOrder(200, 409);
				jdbc.sql("delete from baby_sitter").update();
			}
		}
	}

	private void assertNoAccess(Api api, String entry) {
		assertThat(api.get(entries()).status()).isEqualTo(404);
		assertThat(api.send("PUT", entries() + "/" + UUID.randomUUID(), nappy()).status()).isEqualTo(404);
		assertThat(api.patch(entries() + "/" + entry, Map.of("detail", "VIES")).status()).isEqualTo(404);
	}

	private String entries() {
		return "/api/baby/" + baby + "/entries";
	}

	private String record(Api api) {
		String id = UUID.randomUUID().toString();
		assertThat(api.send("PUT", entries() + "/" + id, nappy()).status()).isEqualTo(200);
		return id;
	}

	private static Map<String, Object> nappy() {
		return Map.of("type", "LUIER", "detail", "NAT", "startedAt", Instant.now().toString());
	}

	private static List<String> ids(Api api) {
		return api.get("/api/baby").body().path("entries").findValuesAsString("id");
	}

	private static JsonNode baby(Api api) {
		return api.get("/api/baby").body().path("baby");
	}

	private static JsonNode sitters(Api api) {
		return api.get("/api/baby/sitters").body();
	}

	private static String invite(Api manager) {
		var link = manager.post("/api/baby/invitations", null);
		assertThat(link.status()).isEqualTo(200);
		return link.text("path");
	}

	private static Api.Response accept(Api api, String path) {
		return api.post("/api/links/" + token(path) + "/accept", null);
	}

	private static int enable(Api api, String name, boolean enabled) {
		return api.send("PUT", "/api/baby", Map.of("name", name, "enabled", enabled)).status();
	}

}
