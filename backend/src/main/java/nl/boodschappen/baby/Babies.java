package nl.boodschappen.baby;

import static nl.boodschappen.common.Times.utc;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import nl.boodschappen.baby.BabyEvents.BabyChanged;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.HouseholdLock;
import nl.boodschappen.list.ListEvents.ListsChanged;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.SimplePropertyRowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** The baby of a household and what is recorded about it. The caller checks the access. */
@Component
class Babies {

	private static final String SELECT = """
			select e.id, e.type, e.detail, e.amount_ml, e.note, e.started_at, e.ended_at, u.display_name as by, e.baby_id, e.deleted_at
			from baby_entry e join app_user u on u.id = e.created_by
			""";

	private static final RowMapper<Entry> ENTRY = new SimplePropertyRowMapper<>(Entry.class);

	private final JdbcClient jdbc;

	private final HouseholdLock household;

	private final Clock clock;

	private final ApplicationEventPublisher events;

	Babies(JdbcClient jdbc, HouseholdLock household, Clock clock, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.household = household;
		this.clock = clock;
		this.events = events;
	}

	/** Switching off keeps the entries. */
	@Transactional
	void save(UUID householdId, String name, boolean enabled) {
		household.lock(householdId);
		jdbc.sql("""
				insert into baby (id, household_id, name, enabled) values (?, ?, ?, ?)
				on conflict (household_id) do update set name = excluded.name, enabled = excluded.enabled""")
			.params(UUID.randomUUID(), householdId, name, enabled)
			.update();
		// Access changed, also for phones that may no longer see the baby.
		events.publishEvent(new ListsChanged());
	}

	List<Entry> recent(UUID babyId) {
		return entries(babyId, now().minus(14, ChronoUnit.DAYS), null);
	}

	/** Newest first; from counts and to does not. Includes sleep that began before the period and ended in it. */
	List<Entry> entries(UUID babyId, Instant from, Instant to) {
		return jdbc.sql(SELECT + """
				where e.baby_id = :baby and e.deleted_at is null
				  and (cast(:from as timestamptz) is null or e.started_at >= :from or e.ended_at > :from)
				  and (cast(:to as timestamptz) is null or e.started_at < :to)
				order by e.started_at desc, e.id""")
			.param("baby", babyId)
			.param("from", utc(from))
			.param("to", utc(to))
			.query(ENTRY)
			.list();
	}

	/** Creating an entry again changes nothing, because others may have changed it since. */
	@Transactional
	Saved create(UUID babyId, UUID id, ObjectNode fields, UUID userId) {
		Entry entry = Entry.create(id, fields, now());
		boolean created = jdbc.sql("""
				insert into baby_entry (id, baby_id, type, detail, amount_ml, note, started_at, ended_at, created_by)
				values (?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (id) do nothing""")
			.params(id, babyId, entry.type(), entry.detail(), entry.amountMl(), entry.note(), utc(entry.startedAt()), utc(entry.endedAt()),
					userId)
			.update() > 0;
		if (created) {
			events.publishEvent(new BabyChanged(babyId));
		}
		return find(babyId, id, "").orElseThrow();
	}

	/** The lock makes simultaneous changes wait, so changes to different fields both stay. */
	@Transactional
	Saved change(UUID babyId, UUID id, ObjectNode changes) {
		Saved stored = find(babyId, id, " for update of e").orElseThrow(ApiException::notFound);
		Saved changed = new Saved(stored.entry().with(changes, now()), deleted(changes, stored.deleted()));
		if (changed.equals(stored)) {
			return stored;
		}
		Entry entry = changed.entry();
		jdbc.sql("""
				update baby_entry set type = ?, detail = ?, amount_ml = ?, note = ?, started_at = ?, ended_at = ?,
				  deleted_at = case when ? then coalesce(deleted_at, now()) end where id = ?""")
			.params(entry.type(), entry.detail(), entry.amountMl(), entry.note(), utc(entry.startedAt()), utc(entry.endedAt()),
					changed.deleted(), id)
			.update();
		events.publishEvent(new BabyChanged(babyId));
		return changed;
	}

	private static boolean deleted(ObjectNode changes, boolean current) {
		JsonNode value = changes.get("deleted");
		if (value == null) {
			return current;
		}
		if (!value.isBoolean()) {
			throw Entry.invalid();
		}
		return value.booleanValue();
	}

	private Optional<Saved> find(UUID babyId, UUID id, String lock) {
		return jdbc.sql(SELECT + "where e.id = ?" + lock).param(id).query((row, i) -> {
			if (!babyId.equals(row.getObject("baby_id", UUID.class))) {
				throw ApiException.conflict("ENTRY_ID_IN_USE");
			}
			return new Saved(ENTRY.mapRow(row, i), row.getObject("deleted_at") != null);
		}).optional();
	}

	private Instant now() {
		return clock.instant().truncatedTo(ChronoUnit.MICROS);
	}

	record Saved(Entry entry, boolean deleted) {
	}

}
