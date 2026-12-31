package nl.boodschappen.statistics;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.StreamSupport;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class StatisticsTest extends ApiTest {

	private static final String MARCH = "2026-03-10T10:00:00Z";

	/** The server does not accept purchases of long ago, so they are made yesterday and moved afterwards. */
	private final Instant start = Instant.now().minus(Duration.ofDays(1)).truncatedTo(ChronoUnit.SECONDS);

	private Api jaime;

	private Api anna;

	private String week;

	@BeforeEach
	void sharedList() {
		jaime = manager("jaime");
		anna = member(jaime, "anna");
		week = createList(jaime, "Week", true);
	}

	@Test
	void countsProductsWhateverTheCapitals() {
		buy(jaime, week, "Melk", 0);
		buy(jaime, createList(jaime, "Feest", true), "melk", 1);
		buy(jaime, week, "Halfvolle melk", 2);
		moveTo(MARCH);
		assertThat(products(jaime)).containsExactly("melk 2 2", "Halfvolle melk 1 1");
	}

	@Test
	void ranksByAmountAndCountsTimes() {
		for (int i = 0; i < 3; i++) {
			buy(jaime, week, "Melk", i);
		}
		buy(jaime, week, addition("Appels", "amount", 12), 3, null);
		buy(jaime, week, addition("Rijst", "quantity", "500 kg"), 4, null);
		moveTo(MARCH);
		assertThat(products(jaime)).containsExactly("Appels 12 1", "Melk 3 3", "Rijst 1 1");
	}

	@Test
	void showsTheTenMostBought() {
		for (int i = 10; i <= 20; i++) {
			buy(jaime, week, "Product " + i, i);
		}
		buy(jaime, week, "Product 20", 21);
		moveTo(MARCH);
		assertThat(products(jaime)).hasSize(10).startsWith("Product 20 2 2", "Product 10 1 1", "Product 11 1 1").endsWith("Product 18 1 1");
	}

	@Test
	void undoneDoesNotCount() {
		buy(jaime, week, "Melk", 0);
		var again = buy(jaime, week, "Melk", 1);
		send(jaime, week, operation("TERUGZETTEN", again.path("id").asString(), "roundId", again.path("roundId").asString()));
		moveTo(MARCH);
		assertThat(products(jaime)).containsExactly("Melk 1 1");
	}

	@Test
	void theSameRoundCountsOnce() {
		var milk = send(jaime, week, addition("Melk")).body().path("item");
		for (Api phone : List.of(jaime, anna)) {
			send(phone, week, operation("AFVINKEN", milk.path("id").asString(), "roundId", milk.path("roundId").asString(), "at", at(0)));
		}
		moveTo(MARCH);
		assertThat(products(jaime)).containsExactly("Melk 1 1");
	}

	@Test
	void onlyProductsFromListsYouCanOpen() {
		buy(jaime, createList(jaime, "Geheim", false), "Ring", 0);
		buy(jaime, week, "Melk", 1);
		moveTo(MARCH);
		assertThat(products(jaime)).containsExactly("Melk 1 1", "Ring 1 1");
		assertThat(products(anna)).containsExactly("Melk 1 1");
	}

	@Test
	void aPrivatePurchaseStillCountsAsATrip() {
		trip(jaime, createList(jaime, "Geheim", false), 0, null);
		moveTo(MARCH);
		assertThat(products(anna)).isEmpty();
		assertThat(trips(anna)).isEqualTo("0 0 1");
	}

	@Test
	void aDeletedListKeepsCounting() {
		String secret = createList(jaime, "Geheim", false);
		buy(jaime, secret, "Ring", 0);
		buy(jaime, week, "Melk", 1);
		assertThat(jaime.delete("/api/lists/" + secret).status()).isEqualTo(204);
		assertThat(jaime.delete("/api/lists/" + week).status()).isEqualTo(204);
		moveTo(MARCH);
		assertThat(products(jaime)).containsExactly("Melk 1 1", "Ring 1 1");
		assertThat(products(anna)).containsExactly("Melk 1 1");
	}

	@Test
	void generalListsDoNotCount() {
		buy(jaime, createGeneralList(jaime), "Tent", 0);
		moveTo(MARCH);
		assertThat(products(jaime)).isEmpty();
	}

	@Test
	void splitsTripsByCompany() {
		trip(jaime, week, 0, null);
		buy(anna, week, "Kaas", 5);
		answer(trip(jaime, week, 100, null), id(anna));
		answer(trip(jaime, week, 200, null));
		trip(jaime, week, 300, null);
		moveTo(MARCH);
		assertThat(trips(anna)).isEqualTo("2 1 1");
	}

	@Test
	void aTripToTwoStoresCountsForBoth() {
		String village = createStore(jaime, "Dorp");
		String south = createStore(jaime, "Zuid");
		for (int i = 0; i < 4; i++) {
			buy(jaime, week, addition("Product " + i), i, i < 2 ? village : south);
		}
		moveTo(MARCH);
		assertThat(trips(jaime)).isEqualTo("0 0 1");
		assertThat(stores(jaime)).containsExactly("Dorp 1", "Zuid 1");
	}

	@Test
	void unknownOnlyWithoutAnyStore() {
		String village = createStore(jaime, "Dorp");
		trip(jaime, week, 0, village);
		buy(jaime, week, "Kaas", 5);
		trip(jaime, week, 100, null);
		trip(jaime, week, 200, null);
		moveTo(MARCH);
		assertThat(stores(jaime)).containsExactly("Dorp 1", "null 2");
	}

	@Test
	void aStoreKeepsOneRow() {
		String old = createStore(jaime, "Zuid");
		trip(jaime, week, 0, old);
		assertThat(jaime.delete("/api/stores/" + old).status()).isEqualTo(204);
		String south = createStore(jaime, "Zuid");
		trip(jaime, week, 100, south);
		moveTo(MARCH);
		assertThat(stores(jaime)).containsExactly("Zuid 2");
		jaime.send("PUT", "/api/stores/" + south, Map.of("name", "Station"));
		assertThat(stores(jaime)).containsExactly("Station 1", "Zuid 1");
	}

	@Test
	void monthsFollowAmsterdam() {
		for (int minute : List.of(0, 1, 3, 4)) {
			buy(jaime, week, "Product " + minute, minute);
		}
		moveTo("2026-03-31T21:58:00Z");
		assertThat(products(jaime)).containsExactly("Product 0 1 1", "Product 1 1 1");
		assertThat(trips(jaime)).isEqualTo("0 0 1");
		var april = month(jaime, "2026-04").body();
		assertThat(products(april)).containsExactly("Product 3 1 1", "Product 4 1 1");
		assertThat(trips(april)).isEqualTo("0 0 0");
		assertThat(april.path("stores").size()).isZero();
	}

	@Test
	void refusesABrokenMonth() {
		for (String wrong : List.of("?month=2026-13", "?month=maart", "?month=", "")) {
			var answer = jaime.get("/api/statistics" + wrong);
			assertThat(answer.status()).isEqualTo(400);
			assertThat(answer.text("code")).isEqualTo("PERIOD_INVALID");
		}
	}

	@Test
	void onlyForTheHousehold() {
		Api guest = guest(jaime, week, "BEWERKEN", "gast");
		Api neighbour = otherManager("buur");
		trip(jaime, week, 0, null);
		moveTo(MARCH);
		assertThat(month(guest, "2026-03").status()).isEqualTo(404);
		assertThat(month(browser(), "2026-03").status()).isEqualTo(401);
		assertThat(products(neighbour)).isEmpty();
		assertThat(trips(neighbour)).isEqualTo("0 0 0");
	}

	private JsonNode buy(Api api, String list, String name, int minute) {
		return buy(api, list, addition(name), minute, null);
	}

	private JsonNode buy(Api api, String list, Map<String, Object> addition, int minute, String store) {
		var item = send(api, list, addition).body().path("item");
		var answer = send(api, list, operation("AFVINKEN", item.path("id").asString(), "roundId", item.path("roundId").asString(), "at",
				at(minute), "storeId", store));
		assertThat(answer.status()).isEqualTo(200);
		return answer.body().path("item");
	}

	/** Four purchases, which is just enough. */
	private UUID trip(Api api, String list, int minute, String store) {
		for (int i = 0; i < 4; i++) {
			buy(api, list, addition("Product " + UUID.randomUUID()), minute + i, store);
		}
		return jdbc.sql("select id from shopping_trip order by started_at desc limit 1").query(UUID.class).single();
	}

	private void answer(UUID trip, String... companions) {
		assertThat(jaime.send("PUT", "/api/trips/" + trip + "/companions", Map.of("userIds", companions)).status()).isEqualTo(204);
	}

	private String at(int minute) {
		return start.plus(Duration.ofMinutes(minute)).toString();
	}

	private void moveTo(String moment) {
		long seconds = Duration.between(start, Instant.parse(moment)).toSeconds();
		jdbc.sql("update purchase set bought_at = bought_at + make_interval(secs => ?)").param(seconds).update();
		jdbc.sql("""
				update shopping_trip set started_at = started_at + make_interval(secs => :s),
				  ended_at = ended_at + make_interval(secs => :s)""").param("s", seconds).update();
	}

	private static Api.Response month(Api api, String month) {
		return api.get("/api/statistics?month=" + month);
	}

	private static List<String> products(Api api) {
		return products(month(api, "2026-03").body());
	}

	private static List<String> products(JsonNode month) {
		assertThat(month.has("products")).isTrue();
		return StreamSupport.stream(month.path("products").spliterator(), false)
			.map(one -> one.path("name").asString() + " " + one.path("amount").asInt() + " " + one.path("times").asInt())
			.toList();
	}

	private static String trips(Api api) {
		return trips(month(api, "2026-03").body());
	}

	private static String trips(JsonNode month) {
		var trips = month.path("trips");
		return trips.path("together").asInt() + " " + trips.path("alone").asInt() + " " + trips.path("unknown").asInt();
	}

	private static List<String> stores(Api api) {
		return StreamSupport.stream(month(api, "2026-03").body().path("stores").spliterator(), false)
			.map(one -> (one.path("name").isNull() ? "null" : one.path("name").asString()) + " " + one.path("trips").asInt())
			.toList();
	}

}
