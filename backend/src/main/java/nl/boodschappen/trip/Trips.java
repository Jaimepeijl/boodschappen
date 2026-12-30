package nl.boodschappen.trip;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.HouseholdLock;
import nl.boodschappen.list.ListAccess;
import nl.boodschappen.trip.TripEvents.TripsChanged;
import nl.boodschappen.trip.TripRecognition.Purchase;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The shopping trips of a household. They follow from the purchases, so every purchase that is made
 * or undone, also one that arrives hours later, only changes the trips around its own time. Every
 * change needs the lock on the household.
 */
@Component
public class Trips {

	private static final String COUNTS = "household_id = :household and list_type = 'BOODSCHAPPEN' and voided_at is null and not no_trip";

	private static final String BUYERS = "u.id in (select bought_by from purchase where trip_id = t.id)";

	private static final String COMPANIONS = "u.id in (select user_id from trip_participant where trip_id = t.id) and not " + BUYERS;

	/** The household, and people on the lists that were used, as far as the viewer can see those lists. */
	private static final String CANDIDATES = """
			not %s and (
			  u.id in (select user_id from trip_participant where trip_id = t.id)
			  or u.id in (select h.user_id from household_member h where h.household_id = t.household_id)
			  or exists (select 1 from (select l.id, l.owner_id, %s as role from shopping_list l where l.deleted_at is null) l
			    where l.role is not null and l.id in (select list_id from purchase where trip_id = t.id)
			      and (l.owner_id = u.id or exists (select 1 from list_member m where m.list_id = l.id and m.user_id = u.id))))"""
		.formatted(BUYERS, ListAccess.ROLE);

	private static final int MAX_SHOWN = 50;

	private final JdbcClient jdbc;

	private final HouseholdLock household;

	private final ApplicationEventPublisher events;

	Trips(JdbcClient jdbc, HouseholdLock household, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.household = household;
		this.events = events;
	}

	/** Call this after a grocery purchase was made or undone, with the household locked. */
	public void purchasesChanged(UUID householdId, Instant at) {
		Around around = around(householdId, at);
		List<OldTrip> old = tripsBetween(householdId, around.from(), around.to());
		Set<UUID> free = old.stream().map(OldTrip::id).collect(Collectors.toCollection(HashSet::new));
		List<List<Purchase>> trips = TripRecognition.recognise(around.purchases());
		for (List<Purchase> purchases : trips) {
			Set<UUID> earlier = purchases.stream().map(Purchase::tripId).filter(Objects::nonNull).collect(Collectors.toSet());
			List<OldTrip> origins = old.stream().filter(trip -> earlier.contains(trip.id())).toList();
			UUID id = origins.stream().map(OldTrip::id).filter(free::remove).findFirst().orElseGet(UUID::randomUUID);
			save(householdId, id, purchases, origins);
		}
		// The database takes the remaining purchases out of a deleted trip.
		free.forEach(id -> jdbc.sql("delete from shopping_trip where id = ?").param(id).update());

		if (!old.stream().map(OldTrip::buyers).toList().equals(trips.stream().map(Trips::buyersOf).toList())) {
			events.publishEvent(new TripsChanged(householdId));
		}
	}

	/** Every purchase that is linked to this moment by pauses that are short enough for one trip. */
	private Around around(UUID householdId, Instant at) {
		Instant first = at;
		Instant last = at;
		int found = -1;
		while (true) {
			List<Purchase> purchases = jdbc.sql("select id, bought_at, bought_by, trip_id from purchase where " + COUNTS
					+ " and bought_at between :from and :to order by bought_at, id")
				.param("household", householdId)
				.param("from", utc(first.minus(TripRecognition.MAX_PAUSE)))
				.param("to", utc(last.plus(TripRecognition.MAX_PAUSE)))
				.query(Purchase.class)
				.list();
			if (purchases.size() == found || purchases.isEmpty()) {
				return new Around(purchases, first, last);
			}
			found = purchases.size();
			first = purchases.getFirst().boughtAt().isBefore(first) ? purchases.getFirst().boughtAt() : first;
			last = purchases.getLast().boughtAt().isAfter(last) ? purchases.getLast().boughtAt() : last;
		}
	}

	/** In order of time. The buyers include the one whose purchase was just undone. */
	private List<OldTrip> tripsBetween(UUID householdId, Instant from, Instant to) {
		return jdbc.sql("""
				select id, answered_at from shopping_trip where household_id = ? and started_at <= ? and ended_at >= ? order by started_at, id""")
			.params(householdId, utc(to), utc(from))
			.query((row, i) -> {
				UUID id = row.getObject("id", UUID.class);
				return new OldTrip(id, row.getObject("answered_at", OffsetDateTime.class),
						users("select user_id from trip_participant where trip_id = ?", id),
						users("select distinct bought_by from purchase where trip_id = ?", id));
			})
			.list();
	}

	private Set<UUID> users(String sql, UUID tripId) {
		return jdbc.sql(sql).param(tripId).query(UUID.class).set();
	}

	/** What someone answered about any part of the trip counts for the whole trip. */
	private void save(UUID householdId, UUID id, List<Purchase> purchases, List<OldTrip> origins) {
		OffsetDateTime answeredAt = origins.stream()
			.map(OldTrip::answeredAt)
			.filter(Objects::nonNull)
			.max(Comparator.naturalOrder())
			.orElse(null);
		jdbc.sql("""
				insert into shopping_trip (id, household_id, started_at, ended_at, answered_at) values (?, ?, ?, ?, ?)
				on conflict (id) do update set started_at = excluded.started_at, ended_at = excluded.ended_at, answered_at = excluded.answered_at""")
			.params(id, householdId, utc(purchases.getFirst().boughtAt()), utc(purchases.getLast().boughtAt()), answeredAt)
			.update();
		origins.stream()
			.flatMap(trip -> trip.companions().stream())
			.forEach(user -> jdbc.sql("insert into trip_participant (trip_id, user_id) values (?, ?) on conflict do nothing")
				.params(id, user)
				.update());
		// Most purchases are in this trip already.
		List<UUID> ids = purchases.stream().map(Purchase::id).toList();
		jdbc.sql("update purchase set trip_id = null where trip_id = :trip and id not in (:purchases)")
			.param("trip", id)
			.param("purchases", ids)
			.update();
		jdbc.sql("update purchase set trip_id = :trip where id in (:purchases) and trip_id is distinct from :trip")
			.param("trip", id)
			.param("purchases", ids)
			.update();
	}

	@Transactional(readOnly = true)
	List<Trip> newest(UUID householdId, UUID viewer) {
		return trips(jdbc
			.sql("select id, started_at, ended_at, answered_at from shopping_trip where household_id = ? order by started_at desc, id limit ?")
			.params(householdId, MAX_SHOWN)
			.query(TripRow.class)
			.list(), viewer);
	}

	/** The newest trip on which this person bought something. */
	@Transactional(readOnly = true)
	Optional<Trip> latestOf(UUID householdId, UUID buyer) {
		return jdbc.sql("""
				select id, started_at, ended_at, answered_at from shopping_trip t where household_id = ?
				  and exists (select 1 from purchase p where p.trip_id = t.id and p.bought_by = ?)
				order by started_at desc, id limit 1""").params(householdId, buyer).query(TripRow.class).optional().map(row -> trips(List.of(row), buyer).getFirst());
	}

	private List<Trip> trips(List<TripRow> rows, UUID viewer) {
		if (rows.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = rows.stream().map(TripRow::id).toList();
		Map<UUID, List<Visit>> visits = jdbc.sql("""
				select trip_id, store_name, count(*) as products from purchase where trip_id in (:trips)
				group by trip_id, store_name order by min(bought_at)""")
			.param("trips", ids)
			.query(Visit.class)
			.list()
			.stream()
			.collect(Collectors.groupingBy(Visit::tripId));
		Map<UUID, List<Present>> people = people(ids, viewer).stream().collect(Collectors.groupingBy(Present::tripId));
		return rows.stream()
			.map(row -> trip(row, visits.getOrDefault(row.id(), List.of()), people.getOrDefault(row.id(), List.of())))
			.toList();
	}

	/** Lists and products stay out of it: they may be private. */
	private static Trip trip(TripRow row, List<Visit> visits, List<Present> people) {
		return new Trip(row.id(), row.startedAt(), row.endedAt(), row.answeredAt() != null, visits.stream().mapToInt(Visit::products).sum(),
				visits.stream().map(Visit::storeName).filter(Objects::nonNull).toList(),
				visits.stream().anyMatch(visit -> visit.storeName() == null), persons(people, Present::buyer),
				persons(people, Present::companion), persons(people, Present::candidate));
	}

	private List<Present> people(List<UUID> tripIds, UUID viewer) {
		return jdbc.sql("""
				select * from (select t.id as trip_id, u.id, u.display_name as name, %s as buyer, %s as companion, %s as candidate
				  from shopping_trip t cross join app_user u where t.id in (:trips)) p
				where buyer or companion or candidate order by lower(name), id""".formatted(BUYERS, COMPANIONS, CANDIDATES))
			.param("trips", tripIds)
			.param("user", viewer)
			.query(Present.class)
			.list();
	}

	/** An empty list means that nobody else came along. */
	@Transactional
	void answer(UUID householdId, UUID tripId, UUID viewer, Set<UUID> companions) {
		lockTrip(householdId, tripId);
		List<Present> people = people(List.of(tripId), viewer);
		companions.removeAll(ids(people, Present::buyer));
		if (!ids(people, Present::candidate).containsAll(companions)) {
			throw ApiException.badRequest("COMPANION_INVALID");
		}
		jdbc.sql("delete from trip_participant where trip_id = ?").param(tripId).update();
		companions.forEach(user -> jdbc.sql("insert into trip_participant (trip_id, user_id) values (?, ?)").params(tripId, user).update());
		jdbc.sql("update shopping_trip set answered_at = now() where id = ?").param(tripId).update();
		events.publishEvent(new TripsChanged(householdId));
	}

	/** The purchases stay, but never form a trip again. Otherwise the next one would bring it back. */
	@Transactional
	void delete(UUID householdId, UUID tripId) {
		lockTrip(householdId, tripId);
		jdbc.sql("update purchase set trip_id = null, no_trip = true where trip_id = ?").param(tripId).update();
		jdbc.sql("delete from shopping_trip where id = ?").param(tripId).update();
		events.publishEvent(new TripsChanged(householdId));
	}

	/** A trip disappears when it becomes part of another one, or when purchases are undone. */
	private void lockTrip(UUID householdId, UUID tripId) {
		household.lock(householdId);
		boolean exists = jdbc.sql("select exists (select 1 from shopping_trip where id = ? and household_id = ?)")
			.params(tripId, householdId)
			.query(Boolean.class)
			.single();
		if (!exists) {
			throw ApiException.notFound("TRIP_GONE");
		}
	}

	private static Set<UUID> ids(List<Present> people, Predicate<Present> which) {
		return people.stream().filter(which).map(Present::id).collect(Collectors.toSet());
	}

	private static List<Person> persons(List<Present> people, Predicate<Present> which) {
		return people.stream().filter(which).map(person -> new Person(person.id(), person.name())).toList();
	}

	private static Set<UUID> buyersOf(List<Purchase> purchases) {
		return purchases.stream().map(Purchase::boughtBy).collect(Collectors.toSet());
	}

	private static OffsetDateTime utc(Instant time) {
		return time.atOffset(ZoneOffset.UTC);
	}

	record Trip(UUID id, Instant startedAt, Instant endedAt, boolean answered, int products, List<String> stores, boolean unknownStore,
			List<Person> buyers, List<Person> companions, List<Person> candidates) {
	}

	record Person(UUID id, String name) {
	}

	private record Around(List<Purchase> purchases, Instant from, Instant to) {
	}

	private record Visit(UUID tripId, String storeName, int products) {
	}

	private record Present(UUID tripId, UUID id, String name, boolean buyer, boolean companion, boolean candidate) {
	}

	private record TripRow(UUID id, Instant startedAt, Instant endedAt, Instant answeredAt) {
	}

	private record OldTrip(UUID id, OffsetDateTime answeredAt, Set<UUID> companions, Set<UUID> buyers) {
	}

}
