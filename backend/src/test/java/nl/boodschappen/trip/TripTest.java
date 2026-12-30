package nl.boodschappen.trip;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class TripTest extends ApiTest {

	private static final Duration FAST = Duration.ofSeconds(2);

	private final Instant start = Instant.now().minus(Duration.ofDays(1)).truncatedTo(ChronoUnit.SECONDS);

	private Api jaime;

	private Api anna;

	private String week;

	private String party;

	@BeforeEach
	void twoLists() {
		jaime = manager("jaime");
		anna = member(jaime, "anna");
		week = createList(jaime, "Week", true);
		party = createList(jaime, "Feest", true);
	}

	/** Whatever happened, every trip has to fit its purchases. */
	@AfterEach
	void tripsFitTheirPurchases() {
		assertThat(jdbc.sql("""
				select count(*) from shopping_trip t left join lateral (
				  select count(*) as products, min(bought_at) as first, max(bought_at) as last from purchase p
				  where p.trip_id = t.id and p.voided_at is null and not p.no_trip) p on true
				where p.products < 4 or t.started_at <> p.first or t.ended_at <> p.last""").query(Long.class).single()).isZero();
		assertThat(jdbc.sql("select count(*) from purchase where trip_id is not null and (voided_at is not null or no_trip)")
			.query(Long.class)
			.single()).isZero();
	}

	@Test
	void twoPeopleTwoListsTwoStoresAreOneTrip() {
		String village = createStore(jaime, "Dorpsstraat");
		String south = createStore(jaime, "Zuid");
		buy(jaime, week, 0, village);
		buy(anna, party, 2, south);
		buy(jaime, party, 4, village);
		assertThat(trips()).isEmpty();
		buy(anna, week, 6, south);
		assertThat(trips()).containsExactly(4);
		assertThat(jdbc.sql("select distinct bought_by from purchase where trip_id is not null").query(UUID.class).list()).hasSize(2);
		assertThat(jdbc.sql("select distinct store_name from purchase where trip_id is not null").query(String.class).list())
			.containsExactlyInAnyOrder("Dorpsstraat", "Zuid");
	}

	@Test
	void generalListsMakeNoTrip() {
		String packing = createGeneralList(jaime);
		for (int i = 0; i < 3; i++) {
			buy(jaime, packing, i, null);
			buy(jaime, week, i, null);
		}
		assertThat(trips()).isEmpty();
	}

	@Test
	void anotherHouseholdIsSeparate() {
		Api buur = otherManager("buur");
		String theirs = createList(buur, "Buren", true);
		buyAll(jaime, week, 0, 1, 2);
		buyAll(buur, theirs, 0, 1, 2);
		assertThat(trips()).isEmpty();
		buy(buur, theirs, 3, null);
		assertThat(trips()).containsExactly(4);
	}

	@Test
	void aGuestCountsAsPresent() {
		Api guest = guest(jaime, week, "BEWERKEN", "gast");
		buyAll(jaime, week, 0, 1, 2);
		buy(guest, week, 3, null);
		assertThat(trips()).containsExactly(4);
	}

	@Test
	void undoingTheFourthRemovesTheTrip() {
		buyAll(jaime, week, 0, 1, 2);
		Bought last = buy(jaime, week, 3, null);
		assertThat(trips()).containsExactly(4);
		undo(last);
		assertThat(trips()).isEmpty();
		check(jaime, last, 4);
		assertThat(trips()).containsExactly(4);
	}

	@Test
	void undoingTheMiddleSplitsATrip() {
		buyAll(jaime, week, 0, 1, 2, 3);
		Bought middle = buy(jaime, week, 25, null);
		buyAll(jaime, week, 50, 51, 52, 53);
		assertThat(trips()).containsExactly(9);
		UUID trip = tripIds().getFirst();
		answer(trip, anna);
		undo(middle);
		assertThat(trips()).containsExactly(4, 4);
		assertThat(tripIds().getFirst()).isEqualTo(trip);
		for (UUID part : tripIds()) {
			assertThat(companions(part)).containsExactly(id(anna));
			assertThat(answered(part)).isTrue();
		}
	}

	@Test
	void lateCheckOffsJoinTwoTrips() {
		Api tom = member(jaime, "tom");
		buyAll(jaime, week, 0, 1, 2, 3);
		buyAll(jaime, week, 50, 51, 52, 53);
		assertThat(trips()).containsExactly(4, 4);
		UUID first = tripIds().getFirst();
		answer(first, anna);
		answer(tripIds().getLast(), tom);
		buy(jaime, party, 25, null);
		assertThat(trips()).containsExactly(9);
		assertThat(tripIds()).containsExactly(first);
		assertThat(companions(first)).containsExactlyInAnyOrder(id(anna), id(tom));
	}

	@Test
	void anAnswerWithoutCompanionsSurvivesAMerge() {
		buyAll(jaime, week, 0, 1, 2, 3);
		buyAll(jaime, week, 50, 51, 52, 53);
		answer(tripIds().getLast());
		buy(jaime, week, 25, null);
		assertThat(answered(tripIds().getFirst())).isTrue();
	}

	@Test
	void lateCheckOffsBeforeATripMoveItsStart() {
		buyAll(jaime, week, 10, 11, 12, 13);
		UUID trip = tripIds().getFirst();
		answer(trip, anna);
		buy(anna, party, 5, null);
		assertThat(trips()).containsExactly(5);
		assertThat(tripIds()).containsExactly(trip);
		assertThat(companions(trip)).containsExactly(id(anna));
	}

	/** Until then they were too far apart. */
	@Test
	void aLateCheckOffCanMakeATripOfEarlierOnes() {
		buyAll(jaime, week, 0, 10, 14);
		buy(anna, week, 40, null);
		assertThat(trips()).isEmpty();
		buy(anna, party, 12, null);
		assertThat(trips()).containsExactly(5);
	}

	@Test
	void sameOperationTwiceCountsOnce() {
		buyAll(jaime, week, 0, 1);
		var item = send(jaime, week, addition("Dubbel")).body().path("item");
		var operation = operation("AFVINKEN", item.path("id").asString(), "roundId", item.path("roundId").asString(), "at", at(2));
		send(jaime, week, operation);
		send(jaime, week, operation);
		assertThat(trips()).isEmpty();
		assertThat(jdbc.sql("select count(*) from purchase").query(Long.class).single()).isEqualTo(3);
	}

	@Test
	void theHouseholdHearsAboutATripAndNobodyElse() {
		Api buur = otherManager("buur");
		Api guest = guest(jaime, week, "BEWERKEN", "gast");
		buyAll(jaime, week, 0, 1, 2);
		try (var annaHears = anna.events(); var buurHears = buur.events(); var guestHears = guest.events()) {
			Bought last = buy(jaime, week, 3, null);
			annaHears.expect("tochten", FAST);
			buy(jaime, week, 4, null);
			assertThat(annaHears.names()).doesNotContain("tochten");
			buy(anna, week, 5, null);
			annaHears.expect("tochten", FAST);
			undo(last);
			assertThat(annaHears.names()).doesNotContain("tochten");
			assertThat(buurHears.names()).doesNotContain("tochten");
			assertThat(guestHears.names()).doesNotContain("tochten");
		}
	}

	/** Trips and categories touch the whole household, so a wrong order of locks would end in a deadlock. */
	@Test
	void simultaneousCheckOffsMakeOneTrip() throws Exception {
		int each = 25;
		List<Callable<Integer>> people = new ArrayList<>();
		for (String list : List.of(week, party)) {
			for (String name : List.of("jaime", "anna")) {
				Api phone = login(name);
				List<Bought> items = new ArrayList<>();
				for (int i = 0; i < each; i++) {
					items.add(add(phone, list));
				}
				people.add(() -> {
					int succeeded = 0;
					for (int i = 0; i < each; i++) {
						succeeded += check(phone, items.get(i), i % 10).status() == 200 ? 1 : 0;
					}
					return succeeded;
				});
			}
		}
		Bought milk = add(jaime, week);
		send(jaime, party, addition(milk.name()));
		people.add(() -> {
			int succeeded = 0;
			for (int i = 0; i < each; i++) {
				succeeded += send(jaime, week, operation("WIJZIGEN", milk.item(), "category", "c" + i)).status() == 200 ? 1 : 0;
			}
			return succeeded;
		});
		try (var pool = Executors.newFixedThreadPool(people.size())) {
			for (var person : pool.invokeAll(people, 20, TimeUnit.SECONDS)) {
				assertThat(person.isCancelled()).isFalse();
				assertThat(person.get()).isEqualTo(each);
			}
		}
		assertThat(trips()).containsExactly(4 * each);
	}

	private record Bought(String list, String item, String round, String name) {
	}

	private static Bought add(Api api, String list) {
		String name = "Product " + UUID.randomUUID();
		var item = send(api, list, addition(name)).body().path("item");
		return new Bought(list, item.path("id").asString(), item.path("roundId").asString(), name);
	}

	private Bought buy(Api api, String list, int minute, String store) {
		Bought bought = add(api, list);
		var operation = operation("AFVINKEN", bought.item(), "roundId", bought.round(), "at", at(minute), "storeId", store);
		assertThat(send(api, list, operation).status()).isEqualTo(200);
		return bought;
	}

	private void buyAll(Api api, String list, int... minutes) {
		for (int minute : minutes) {
			buy(api, list, minute, null);
		}
	}

	private Api.Response check(Api api, Bought bought, int minute) {
		return send(api, bought.list(), operation("AFVINKEN", bought.item(), "roundId", bought.round(), "at", at(minute)));
	}

	private void undo(Bought bought) {
		assertThat(send(jaime, bought.list(), operation("TERUGZETTEN", bought.item(), "roundId", bought.round())).status()).isEqualTo(200);
	}

	private String at(int minute) {
		return start.plus(Duration.ofMinutes(minute)).toString();
	}


	/** The number of products of each trip, in order. */
	private List<Integer> trips() {
		return jdbc.sql("""
				select (select count(*) from purchase p where p.trip_id = t.id) from shopping_trip t order by started_at""")
			.query(Integer.class)
			.list();
	}

	private List<UUID> tripIds() {
		return jdbc.sql("select id from shopping_trip order by started_at").query(UUID.class).list();
	}

	private void answer(UUID trip, Api... companions) {
		jdbc.sql("update shopping_trip set answered_at = now() where id = ?").param(trip).update();
		for (Api companion : companions) {
			jdbc.sql("insert into trip_participant values (?, ?)").params(trip, UUID.fromString(id(companion))).update();
		}
	}

	private List<String> companions(UUID trip) {
		return jdbc.sql("select user_id from trip_participant where trip_id = ?").param(trip).query(UUID.class).list().stream().map(UUID::toString).toList();
	}

	private boolean answered(UUID trip) {
		return jdbc.sql("select answered_at is not null from shopping_trip where id = ?").param(trip).query(Boolean.class).single();
	}

}
