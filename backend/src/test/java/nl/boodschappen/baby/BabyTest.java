package nl.boodschappen.baby;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class BabyTest extends ApiTest {

	private final Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);

	private Api jaime;

	private Api anna;

	private String baby;

	@BeforeEach
	void aHouseholdWithABaby() {
		jaime = manager("jaime");
		anna = member(jaime, "anna");
		assertThat(enable(jaime, true).status()).isEqualTo(204);
		baby = babyId(jaime);
	}

	@Test
	void offByDefault() {
		var answer = otherManager("buur").get("/api/baby");
		assertThat(answer.status()).isEqualTo(200);
		assertThat(answer.body().path("baby").isNull()).isTrue();
		assertThat(answer.body().path("entries").size()).isZero();
	}

	@Test
	void someoneWithoutAHouseholdHasNoBaby() {
		Api guest = guest(jaime, createList(jaime, "Week", true), "BEWERKEN", "gast");
		assertThat(guest.get("/api/baby").body().path("baby").isNull()).isTrue();
		assertThat(enable(guest, true).status()).isEqualTo(404);
		assertThat(browser().get("/api/baby").status()).isEqualTo(401);
	}

	@Test
	void onlyAManagerSwitches() {
		assertThat(enable(anna, false).status()).isEqualTo(403);
		assertThat(anna.get("/api/baby").body().path("baby").path("enabled").asBoolean()).isTrue();
	}

	@Test
	void aNameHas1To40Characters() {
		for (String wrong : List.of("", " ", "x".repeat(41))) {
			assertThat(jaime.send("PUT", "/api/baby", Map.of("name", wrong, "enabled", true)).text("code")).isEqualTo("BABY_NAME_INVALID");
		}
		assertThat(jaime.send("PUT", "/api/baby", Map.of("name", " Noor ", "enabled", true)).status()).isEqualTo(204);
		assertThat(anna.get("/api/baby").body().path("baby").path("name").asString()).isEqualTo("Noor");
		assertThat(babyId(jaime)).isEqualTo(baby);
		assertThat(jaime.send("PUT", "/api/baby", Map.of("name", "Noor")).status()).isEqualTo(400);
	}

	@Test
	void switchingOffHidesAndSwitchingOnBringsBack() {
		String nappy = create(jaime, nappy("NAT"));
		enable(jaime, false);
		var off = anna.get("/api/baby").body();
		assertThat(off.path("baby").path("enabled").asBoolean()).isFalse();
		assertThat(off.path("entries").size()).isZero();
		assertThat(anna.get(entries()).status()).isEqualTo(404);
		assertThat(put(anna, newId(), nappy("NAT")).status()).isEqualTo(404);
		assertThat(patch(anna, nappy, Map.of("detail", "VIES")).status()).isEqualTo(404);
		enable(jaime, true);
		assertThat(ids(anna)).containsExactly(nappy);
	}

	@Test
	void everyKindIsSaved() {
		var bottle = entry("VOEDING", "FLES", "amountMl", 90, "note", " Dronk goed ", "startedAt", now.toString());
		String id = newId();
		var answer = put(jaime, id, bottle);
		assertThat(answer.status()).isEqualTo(200);
		assertThat(answer.body().path("deleted").asBoolean()).isFalse();
		JsonNode saved = answer.body().path("entry");
		assertThat(saved.path("id").asString()).isEqualTo(id);
		assertThat(saved.path("type").asString()).isEqualTo("VOEDING");
		assertThat(saved.path("detail").asString()).isEqualTo("FLES");
		assertThat(saved.path("amountMl").asInt()).isEqualTo(90);
		assertThat(saved.path("note").asString()).isEqualTo("Dronk goed");
		assertThat(saved.path("startedAt").asString()).isEqualTo(now.toString());
		assertThat(saved.path("endedAt").isNull()).isTrue();
		assertThat(saved.path("by").asString()).isEqualTo("jaime");
		assertThat(find(anna, id)).isEqualTo(saved);
		for (String side : List.of("LINKS", "RECHTS")) {
			create(jaime, entry("VOEDING", side));
		}
		for (String kind : List.of("NAT", "VIES", "ALLEBEI")) {
			create(jaime, nappy(kind));
		}
		create(jaime, entry("SLAAP", null, "startedAt", ago(60), "endedAt", ago(10)));
		create(jaime, entry("NOTITIE", null, "note", "Vragen over huid"));
		assertThat(ids(anna)).hasSize(8);
	}

	@Test
	void sameEntryTwiceIsSavedOnce() throws Exception {
		String id = newId();
		var body = nappy("NAT");
		assertThat(put(jaime, id, body).body()).isEqualTo(put(jaime, id, body).body());
		assertThat(ids(jaime)).containsExactly(id);

		String other = newId();
		Callable<Integer> create = () -> put(jaime, other, body).status();
		try (var threads = Executors.newFixedThreadPool(8)) {
			for (var answer : threads.invokeAll(Collections.nCopies(8, create))) {
				assertThat(answer.get()).isEqualTo(200);
			}
		}
		assertThat(ids(jaime)).containsExactlyInAnyOrder(id, other);
	}

	@Test
	void aRepeatedCreateKeepsLaterChanges() {
		String id = newId();
		var body = nappy("NAT");
		put(jaime, id, body);
		patch(anna, id, Map.of("detail", "ALLEBEI"));
		var repeated = put(jaime, id, body);
		assertThat(repeated.status()).isEqualTo(200);
		assertThat(repeated.body().path("entry").path("detail").asString()).isEqualTo("ALLEBEI");
		patch(anna, id, Map.of("deleted", true));
		assertThat(put(jaime, id, body).body().path("deleted").asBoolean()).isTrue();
		assertThat(ids(jaime)).isEmpty();
	}

	@Test
	void changesToDifferentFieldsBothStay() {
		String sleep = create(jaime, entry("SLAAP", null, "startedAt", ago(60)));
		patch(anna, sleep, Map.of("endedAt", ago(5)));
		var answer = patch(jaime, sleep, Map.of("note", "Onrustig")).body().path("entry");
		assertThat(answer.path("endedAt").asString()).isEqualTo(ago(5));
		assertThat(answer.path("note").asString()).isEqualTo("Onrustig");
		// Undoing "Wakker".
		assertThat(patch(anna, sleep, value("endedAt", null)).body().path("entry").path("endedAt").isNull()).isTrue();
		assertThat(find(jaime, sleep).path("note").asString()).isEqualTo("Onrustig");
	}

	@Test
	void simultaneousChangesBothStay() throws Exception {
		String bottle = create(jaime, entry("VOEDING", "FLES"));
		for (int i = 1; i <= 10; i++) {
			int amount = i;
			try (var threads = Executors.newFixedThreadPool(2)) {
				var first = threads.submit(() -> patch(jaime, bottle, Map.of("amountMl", amount)));
				var second = threads.submit(() -> patch(anna, bottle, Map.of("note", "n" + amount)));
				assertThat(first.get().status()).isEqualTo(200);
				assertThat(second.get().status()).isEqualTo(200);
			}
			assertThat(find(jaime, bottle).path("amountMl").asInt()).isEqualTo(i);
			assertThat(find(jaime, bottle).path("note").asString()).isEqualTo("n" + i);
		}
	}

	@Test
	void changingTheKindClearsWhatNoLongerFits() {
		String id = create(jaime, entry("VOEDING", "FLES", "amountMl", 90));
		assertThat(patch(jaime, id, Map.of("detail", "LINKS")).body().path("entry").path("amountMl").isNull()).isTrue();
		assertThat(patch(jaime, id, Map.of("type", "LUIER")).text("code")).isEqualTo("ENTRY_INVALID");
		assertThat(patch(jaime, id, Map.of("type", "LUIER", "detail", "NAT")).status()).isEqualTo(200);
		assertThat(patch(jaime, id, Map.of("type", "SLAAP", "endedAt", now.toString())).status()).isEqualTo(200);
		JsonNode nappy = patch(jaime, id, Map.of("type", "LUIER", "detail", "VIES")).body().path("entry");
		assertThat(nappy.path("endedAt").isNull()).isTrue();
	}

	@Test
	void changingKeepsWhoRecordedIt() {
		String id = create(jaime, nappy("NAT"));
		assertThat(patch(anna, id, Map.of("detail", "VIES")).body().path("entry").path("by").asString()).isEqualTo("jaime");
	}

	@Test
	void removingAndRestoring() {
		String id = create(jaime, nappy("NAT"));
		assertThat(patch(anna, id, Map.of("deleted", true)).body().path("deleted").asBoolean()).isTrue();
		assertThat(ids(jaime)).isEmpty();
		// A late change does not bring it back.
		assertThat(patch(jaime, id, Map.of("note", "Laat")).body().path("deleted").asBoolean()).isTrue();
		assertThat(ids(jaime)).isEmpty();
		assertThat(patch(anna, id, Map.of("deleted", false)).body().path("deleted").asBoolean()).isFalse();
		assertThat(find(jaime, id).path("note").asString()).isEqualTo("Laat");
	}

	@Test
	void anotherHouseholdGets404() {
		String id = create(jaime, nappy("NAT"));
		Api neighbour = otherManager("buur");
		enable(neighbour, true);
		Api guest = guest(jaime, createList(jaime, "Week", true), "BEWERKEN", "gast");
		for (Api other : List.of(neighbour, guest)) {
			assertThat(other.get(entries()).status()).isEqualTo(404);
			assertThat(put(other, newId(), nappy("NAT")).status()).isEqualTo(404);
			assertThat(put(other, id, nappy("VIES")).status()).isEqualTo(404);
			assertThat(patch(other, id, Map.of("deleted", true)).status()).isEqualTo(404);
		}
		assertThat(neighbour.get("/api/baby").body().path("entries").size()).isZero();
		assertThat(browser().get(entries()).status()).isEqualTo(401);
		assertThat(find(jaime, id).path("detail").asString()).isEqualTo("NAT");
	}

	@Test
	void someoneWhoLeftLosesAccess() {
		jaime.delete("/api/household/members/" + id(anna));
		assertThat(anna.get("/api/baby").body().path("baby").isNull()).isTrue();
		assertThat(anna.get(entries()).status()).isEqualTo(404);
	}

	@Test
	void anIdOfAnotherBabyIsRefused() {
		String id = create(jaime, nappy("NAT"));
		Api neighbour = otherManager("buur");
		enable(neighbour, true);
		String path = "/api/baby/" + babyId(neighbour) + "/entries/" + id;
		var refused = neighbour.send("PUT", path, nappy("VIES"));
		assertThat(refused.status()).isEqualTo(409);
		assertThat(refused.text("code")).isEqualTo("ENTRY_ID_IN_USE");
		assertThat(neighbour.patch(path, Map.of("deleted", true)).status()).isEqualTo(409);
		assertThat(ids(jaime)).containsExactly(id);
		assertThat(patch(jaime, newId(), Map.of("deleted", true)).status()).isEqualTo(404);
	}

	@Test
	void impossibleEntriesAreRefused() {
		List<Map<String, Object>> wrong = new ArrayList<>(List.of(Map.of(), Map.of("type", "LUIER", "detail", "NAT"), entry("BAD", null),
				entry("VOEDING", null), entry("VOEDING", "NAT"), entry("LUIER", null), entry("LUIER", "FLES"), entry("SLAAP", "LINKS"),
				entry("NOTITIE", "NAT", "note", "x"), entry("VOEDING", "LINKS", "amountMl", 90), entry("LUIER", "NAT", "amountMl", 90),
				entry("SLAAP", null, "amountMl", 90), entry("LUIER", "NAT", "endedAt", now.toString()),
				entry("SLAAP", null, "startedAt", ago(5), "endedAt", ago(6)), entry("LUIER", "NAT", "startedAt", "gisteren"),
				entry("LUIER", "NAT", "startedAt", 12), entry("LUIER", "NAT", "startedAt", "-999999999-01-01T00:00:00Z"),
				entry("LUIER", 3), entry("LUIER", "NAT", "note", 3)));
		for (Object amount : List.of(0, -1, 501, 1.5, "90", 9_999_999_999L)) {
			wrong.add(entry("VOEDING", "FLES", "amountMl", amount));
		}
		for (var body : wrong) {
			var answer = put(jaime, newId(), body);
			assertThat(answer.status()).as("%s", body).isEqualTo(400);
			assertThat(answer.text("code")).as("%s", body).isEqualTo("ENTRY_INVALID");
		}
		String id = create(jaime, nappy("NAT"));
		for (var change : List.<Map<String, Object>>of(Map.of("amountMl", 90), value("startedAt", null), value("type", null),
				value("detail", null), Map.of("deleted", "ja"), Map.of("endedAt", now.toString()))) {
			assertThat(patch(jaime, id, change).text("code")).as("%s", change).isEqualTo("ENTRY_INVALID");
		}
		assertThat(put(jaime, newId(), List.of()).status()).isEqualTo(400);
		assertThat(ids(jaime)).containsExactly(id);
	}

	@Test
	void aTimeInTheFutureBecomesNow() {
		String soon = now.plus(4, ChronoUnit.MINUTES).toString();
		assertThat(find(jaime, create(jaime, entry("LUIER", "NAT", "startedAt", soon))).path("startedAt").asString()).isEqualTo(soon);
		String later = now.plus(1, ChronoUnit.HOURS).toString();
		JsonNode sleep = find(jaime, create(jaime, entry("SLAAP", null, "startedAt", later, "endedAt", later)));
		assertThat(Duration.between(now, time(sleep, "startedAt"))).isBetween(Duration.ZERO, Duration.ofMinutes(1));
		assertThat(sleep.path("endedAt")).isEqualTo(sleep.path("startedAt"));
		// Never refused, also when the corrected end would come before the start.
		String fast = create(jaime, entry("SLAAP", null, "startedAt", soon));
		assertThat(patch(jaime, fast, Map.of("endedAt", later)).body().path("entry").path("endedAt").asString()).isEqualTo(soon);
	}

	@Test
	void entriesOlderThan14DaysAreLeftOut() {
		String recent = create(jaime, entry("LUIER", "NAT", "startedAt", ago(13 * 24 * 60)));
		String old = create(jaime, entry("LUIER", "NAT", "startedAt", ago(15 * 24 * 60)));
		String across = create(jaime, entry("SLAAP", null, "startedAt", ago(14 * 24 * 60 + 30), "endedAt", ago(14 * 24 * 60 - 30)));
		assertThat(jaime.get("/api/baby").body().path("entries").findValuesAsString("id")).containsExactly(recent, across);
		assertThat(ids(jaime)).contains(old);
	}

	@Test
	void aNoteIsSavedChangedAndCleared() {
		String id = create(jaime, entry("LUIER", "NAT", "note", "Rood"));
		assertThat(patch(jaime, id, Map.of("note", "Minder rood")).body().path("entry").path("note").asString()).isEqualTo("Minder rood");
		for (String empty : new String[] { " ", null }) {
			patch(jaime, id, Map.of("note", "Rood"));
			assertThat(patch(jaime, id, value("note", empty)).body().path("entry").path("note").isNull()).isTrue();
		}
	}

	@Test
	void aSeparateNoteNeedsText() {
		assertThat(put(jaime, newId(), entry("NOTITIE", null)).text("code")).isEqualTo("ENTRY_INVALID");
		assertThat(put(jaime, newId(), entry("NOTITIE", null, "note", " ")).text("code")).isEqualTo("ENTRY_INVALID");
		String id = create(jaime, entry("NOTITIE", null, "note", "Vraag"));
		assertThat(patch(jaime, id, Map.of("note", "")).text("code")).isEqualTo("ENTRY_INVALID");
	}

	@Test
	void aNoteOf501CharactersIsRefused() {
		String id = create(jaime, entry("NOTITIE", null, "note", "x".repeat(500)));
		assertThat(put(jaime, newId(), entry("NOTITIE", null, "note", "x".repeat(501))).text("code")).isEqualTo("NOTE_INVALID");
		assertThat(patch(jaime, id, Map.of("note", "x".repeat(501))).text("code")).isEqualTo("NOTE_INVALID");
	}

	@Test
	void aPeriodReturnsOnlyItsEntries() {
		String from = ago(300);
		String to = ago(200);
		String before = create(jaime, entry("LUIER", "NAT", "startedAt", ago(301)));
		String first = create(jaime, entry("LUIER", "NAT", "startedAt", from));
		String last = create(jaime, entry("LUIER", "NAT", "startedAt", ago(201)));
		String after = create(jaime, entry("LUIER", "NAT", "startedAt", to));
		String across = create(jaime, entry("SLAAP", null, "startedAt", ago(310), "endedAt", ago(290)));
		String ended = create(jaime, entry("SLAAP", null, "startedAt", ago(320), "endedAt", from));
		String removed = create(jaime, entry("LUIER", "NAT", "startedAt", ago(250)));
		patch(jaime, removed, Map.of("deleted", true));

		assertThat(ids(anna, "?from=" + from + "&to=" + to)).containsExactly(last, first, across);
		assertThat(ids(anna, "?from=" + from)).containsExactly(after, last, first, across);
		assertThat(ids(anna, "?to=" + to)).containsExactly(last, first, before, across, ended);
		assertThat(ids(anna)).hasSize(6);
		for (String wrong : List.of(from, ago(400))) {
			var answer = jaime.get(entries() + "?from=" + from + "&to=" + wrong);
			assertThat(answer.status()).isEqualTo(400);
			assertThat(answer.text("code")).isEqualTo("PERIOD_INVALID");
		}
	}

	private String entries() {
		return "/api/baby/" + baby + "/entries";
	}

	private Api.Response put(Api api, String id, Object body) {
		return api.send("PUT", entries() + "/" + id, body);
	}

	private Api.Response patch(Api api, String id, Map<String, Object> changes) {
		return api.patch(entries() + "/" + id, changes);
	}

	private String create(Api api, Map<String, Object> body) {
		String id = newId();
		assertThat(put(api, id, body).status()).as("%s", body).isEqualTo(200);
		return id;
	}

	private List<String> ids(Api api) {
		return ids(api, "");
	}

	private List<String> ids(Api api, String period) {
		return api.get(entries() + period).body().findValuesAsString("id");
	}

	private JsonNode find(Api api, String id) {
		for (JsonNode entry : api.get(entries()).body()) {
			if (entry.path("id").asString().equals(id)) {
				return entry;
			}
		}
		throw new AssertionError("Niet gevonden: " + id);
	}

	private String ago(long minutes) {
		return now.minus(minutes, ChronoUnit.MINUTES).toString();
	}

	private static Instant time(JsonNode entry, String field) {
		return Instant.parse(entry.path(field).asString());
	}

	private Map<String, Object> nappy(String detail) {
		return entry("LUIER", detail);
	}

	private Map<String, Object> entry(String type, Object detail, Object... fields) {
		Map<String, Object> entry = new HashMap<>(Map.of("type", type, "startedAt", now.toString()));
		entry.put("detail", detail);
		for (int i = 0; i < fields.length; i += 2) {
			entry.put((String) fields[i], fields[i + 1]);
		}
		return entry;
	}

	/** Map.of does not accept null. */
	private static Map<String, Object> value(String field, Object value) {
		return Collections.singletonMap(field, value);
	}

	private static String newId() {
		return UUID.randomUUID().toString();
	}

	private static Api.Response enable(Api api, boolean enabled) {
		return api.send("PUT", "/api/baby", Map.of("name", "Emma", "enabled", enabled));
	}

	private static String babyId(Api api) {
		return api.get("/api/baby").body().path("baby").path("id").asString();
	}

}
