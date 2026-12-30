package nl.boodschappen.trip;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class TripApiTest extends ApiTest {

	private final Instant start = Instant.now().minus(Duration.ofDays(1)).truncatedTo(ChronoUnit.SECONDS);

	private Api jaime;

	private Api anna;

	private Api tom;

	private String week;

	@BeforeEach
	void family() {
		jaime = manager("jaime");
		anna = member(jaime, "anna");
		tom = member(jaime, "tom");
		week = createList(jaime, "Week", true);
	}

	@Test
	void showsWhoWhereAndHowMuch() {
		String village = createStore(jaime, "Dorpsstraat");
		buy(jaime, week, 0, village);
		buy(jaime, week, 1, village);
		buy(anna, week, 2, null);
		buy(anna, week, 3, null);
		JsonNode trip = trips(tom).get(0);
		assertThat(Instant.parse(trip.path("startedAt").asString())).isEqualTo(start);
		assertThat(Instant.parse(trip.path("endedAt").asString())).isEqualTo(start.plus(Duration.ofMinutes(3)));
		assertThat(trip.path("products").asInt()).isEqualTo(4);
		assertThat(trip.path("stores").valueStream().map(JsonNode::asString)).containsExactly("Dorpsstraat");
		assertThat(trip.path("unknownStore").asBoolean()).isTrue();
		assertThat(names(trip, "buyers")).containsExactly("anna", "jaime");
		assertThat(names(trip, "companions")).isEmpty();
		assertThat(names(trip, "candidates")).containsExactly("tom");
		assertThat(trip.path("answered").asBoolean(true)).isFalse();
	}

	@Test
	void neverShowsListsOrProducts() {
		String secret = createList(jaime, "Verrassing", false);
		for (int i = 0; i < 4; i++) {
			buy(jaime, secret, i, null);
		}
		String answer = anna.get("/api/trips").raw().body();
		assertThat(answer).contains("jaime").doesNotContain("Verrassing").doesNotContain("Product").doesNotContain(secret);
	}

	@Test
	void newestTripComesFirst() {
		trip(jaime, 0);
		trip(jaime, 60);
		assertThat(trips(anna).size()).isEqualTo(2);
		assertThat(Instant.parse(trips(anna).get(0).path("startedAt").asString())).isEqualTo(start.plus(Duration.ofMinutes(60)));
	}

	@Test
	void currentIsTheNewestTripOfThisPerson() {
		assertThat(current(jaime).isNull()).isTrue();
		String mine = trip(jaime, 0);
		trip(anna, 60);
		assertThat(current(jaime).path("id").asString()).isEqualTo(mine);
		assertThat(current(tom).isNull()).isTrue();
		answer(jaime, mine);
		assertThat(current(jaime).path("answered").asBoolean()).isTrue();
	}

	@Test
	void companionsAreReplacedAndAloneIsAnAnswer() {
		String trip = trip(jaime, 0);
		try (var events = anna.events()) {
			assertThat(answer(jaime, trip, anna, tom).status()).isEqualTo(204);
			events.expect("tochten", Duration.ofSeconds(2));
		}
		assertThat(names(current(jaime), "companions")).containsExactly("anna", "tom");
		assertThat(names(current(jaime), "candidates")).containsExactly("anna", "tom");
		assertThat(answer(tom, trip, anna).status()).isEqualTo(204);
		assertThat(names(current(jaime), "companions")).containsExactly("anna");
		assertThat(answer(jaime, trip).status()).isEqualTo(204);
		assertThat(names(current(jaime), "companions")).isEmpty();
		assertThat(current(jaime).path("answered").asBoolean()).isTrue();
	}

	@Test
	void aCompanionWhoBuysLaterIsShownOnce() {
		String trip = trip(jaime, 0);
		answer(jaime, trip, anna, jaime);
		assertThat(names(current(jaime), "companions")).containsExactly("anna");
		buy(anna, week, 5, null);
		assertThat(names(current(jaime), "buyers")).containsExactly("anna", "jaime");
		assertThat(names(current(jaime), "companions")).isEmpty();
		assertThat(names(current(jaime), "candidates")).containsExactly("tom");
	}

	@Test
	void guestsOfAListCanComeAlongButStayHiddenOnAPrivateList() {
		String secret = createList(jaime, "Verrassing", false);
		Api guest = guest(jaime, secret, "BEWERKEN", "gast");
		for (int i = 0; i < 4; i++) {
			buy(jaime, secret, i, null);
		}
		String trip = current(jaime).path("id").asString();
		assertThat(names(current(jaime), "candidates")).containsExactly("anna", "gast", "tom");
		assertThat(names(trips(anna).get(0), "candidates")).containsExactly("anna", "tom");
		assertThat(answer(anna, trip, guest).text("code")).isEqualTo("COMPANION_INVALID");
		assertThat(answer(jaime, trip, guest).status()).isEqualTo(204);
		// Once chosen, everybody can keep or remove them.
		assertThat(names(trips(anna).get(0), "companions")).containsExactly("gast");
		assertThat(answer(anna, trip, guest, tom).status()).isEqualTo(204);
	}

	@Test
	void aStrangerIsNoCompanion() {
		String trip = trip(jaime, 0);
		assertThat(answer(jaime, trip, otherManager("buur")).text("code")).isEqualTo("COMPANION_INVALID");
		assertThat(jaime.send("PUT", "/api/trips/" + trip + "/companions", Map.of()).text("code")).isEqualTo("COMPANION_INVALID");
		assertThat(current(jaime).path("answered").asBoolean(true)).isFalse();
	}

	@Test
	void aDeletedTripStaysAway() {
		String trip = trip(jaime, 0);
		answer(jaime, trip, anna);
		try (var events = anna.events()) {
			assertThat(tom.delete("/api/trips/" + trip).status()).isEqualTo(204);
			events.expect("tochten", Duration.ofSeconds(2));
		}
		buy(jaime, week, 5, null);
		assertThat(trips(jaime).size()).isZero();
		assertThat(jaime.get("/api/catalog").body().path("bought").size()).isEqualTo(5);
		for (int i = 6; i < 9; i++) {
			buy(jaime, week, i, null);
		}
		assertThat(trips(jaime).size()).isEqualTo(1);
		assertThat(trips(jaime).get(0).path("products").asInt()).isEqualTo(4);
	}

	@Test
	void onlyTheHouseholdMayUseTrips() {
		String trip = trip(jaime, 0);
		for (Api other : List.of(guest(jaime, week, "BEWERKEN", "gast"), otherManager("buur"))) {
			assertThat(answer(other, trip).text("code")).isIn("NOT_FOUND", "TRIP_GONE");
			assertThat(other.delete("/api/trips/" + trip).status()).isEqualTo(404);
			assertThat(other.get("/api/trips").body().size()).isZero();
			assertThat(current(other).isNull()).isTrue();
		}
		assertThat(browser().get("/api/trips").status()).isEqualTo(401);
		assertThat(trips(jaime).size()).isEqualTo(1);
	}

	@Test
	void someoneWhoLeftMakesNoTripsInTheOldHousehold() {
		String own = createList(tom, "Van Tom", false);
		String shared = createList(tom, "Samen", true);
		assertThat(tom.delete("/api/household/members/" + id(tom)).status()).isEqualTo(204);
		try (var events = anna.events()) {
			for (int i = 0; i < 4; i++) {
				buy(tom, own, i, null);
			}
			assertThat(events.names()).doesNotContain("tochten");
		}
		assertThat(trips(anna).size()).isZero();
		// Nor does Tom become part of what the others do at the same time.
		trip(jaime, 0);
		assertThat(names(trips(anna).get(0), "buyers")).containsExactly("jaime");
		// The shared list stayed with the household.
		buy(anna, shared, 4, null);
		assertThat(trips(anna).get(0).path("products").asInt()).isEqualTo(5);
	}

	@Test
	void aTripThatIsGoneSaysSo() {
		String gone = UUID.randomUUID().toString();
		assertThat(answer(jaime, gone).text("code")).isEqualTo("TRIP_GONE");
		assertThat(answer(jaime, gone).status()).isEqualTo(404);
		assertThat(jaime.delete("/api/trips/" + gone).text("code")).isEqualTo("TRIP_GONE");
	}

	/** Four products; returns the ID of the trip. */
	private String trip(Api api, int minute) {
		for (int i = 0; i < 4; i++) {
			buy(api, week, minute + i, null);
		}
		return current(api).path("id").asString();
	}

	private void buy(Api api, String list, int minute, String store) {
		String at = start.plus(Duration.ofMinutes(minute)).toString();
		assertThat(buy(api, list, "Product " + UUID.randomUUID(), "at", at, "storeId", store).status()).isEqualTo(200);
	}

	private static Api.Response answer(Api api, String trip, Api... companions) {
		return api.send("PUT", "/api/trips/" + trip + "/companions", Map.of("userIds", List.of(companions).stream().map(ApiTest::id).toList()));
	}

	private static JsonNode trips(Api api) {
		return api.get("/api/trips").body();
	}

	private static JsonNode current(Api api) {
		return api.get("/api/trips/current").body().path("trip");
	}

	private static List<String> names(JsonNode trip, String who) {
		return trip.path(who).findValuesAsString("name");
	}

}
