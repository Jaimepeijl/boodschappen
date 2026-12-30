package nl.boodschappen.baby;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.ListEvents.ListsChanged;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** The only place that decides who may see the baby. */
@Component
public class BabyAccess {

	private final JdbcClient jdbc;

	private final ApplicationEventPublisher events;

	BabyAccess(JdbcClient jdbc, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.events = events;
	}

	/** The household and its babysitters, only while the feature is on. */
	public boolean mayUse(UUID babyId, UUID userId) {
		return jdbc.sql("""
				select exists (select 1 from baby b where b.id = :baby and b.enabled and (
				  exists (select 1 from household_member m where m.household_id = b.household_id and m.user_id = :user)
				  or exists (select 1 from baby_sitter s where s.baby_id = b.id and s.user_id = :user)))""")
			.param("baby", babyId)
			.param("user", userId)
			.query(Boolean.class)
			.single();
	}

	/** Without access a baby is "not found", so its existence stays hidden. */
	void require(UUID babyId, CurrentUser user) {
		if (!mayUse(babyId, user.id())) {
			throw ApiException.notFound();
		}
	}

	/** The own baby if that is on, otherwise the one this user sits for, otherwise the own baby that is off. */
	Optional<Baby> babyOf(CurrentUser user) {
		return jdbc.sql("""
				select b.id, b.name, b.enabled, m.user_id is null as sitter from baby b
				  left join household_member m on m.household_id = b.household_id and m.user_id = :user
				  left join baby_sitter s on s.baby_id = b.id and s.user_id = :user
				where m.user_id is not null or (s.user_id is not null and b.enabled)
				order by b.enabled desc, sitter limit 1""").param("user", user.id()).query(Baby.class).optional();
	}

	/** Only while the feature is on. */
	UUID requireEnabled(UUID householdId) {
		return jdbc.sql("select id from baby where household_id = ? and enabled")
			.param(householdId)
			.query(UUID.class)
			.optional()
			.orElseThrow(ApiException::notFound);
	}

	List<Sitter> sitters(UUID babyId) {
		return jdbc.sql("""
				select u.id, u.display_name from baby_sitter s join app_user u on u.id = s.user_id
				where s.baby_id = ? order by lower(u.display_name)""").param(babyId).query(Sitter.class).list();
	}

	/** An earlier baby only counts while it is on; otherwise nobody could end that. */
	public void addSitter(UUID babyId, UUID userId) {
		UUID current = jdbc.sql("""
				select b.id from baby b join household_member m on m.household_id = b.household_id
				where m.user_id = :user and (b.enabled or b.id = :baby)""")
			.param("user", userId)
			.param("baby", babyId)
			.query(UUID.class)
			.optional()
			.orElse(null);
		if (current == null) {
			int added = jdbc.sql("""
					insert into baby_sitter (user_id, baby_id) values (?, ?)
					on conflict (user_id) do update set baby_id = excluded.baby_id
					where not (select b.enabled from baby b where b.id = baby_sitter.baby_id)""").params(userId, babyId).update();
			if (added > 0) {
				events.publishEvent(new ListsChanged());
				return;
			}
			current = jdbc.sql("select baby_id from baby_sitter where user_id = ?").param(userId).query(UUID.class).single();
		}
		throw ApiException.conflict(current.equals(babyId) ? "ALREADY_MEMBER" : "HAS_BABY");
	}

	/** What the babysitter recorded stays, with the name. */
	void removeSitter(UUID babyId, UUID userId) {
		if (jdbc.sql("delete from baby_sitter where baby_id = ? and user_id = ?").params(babyId, userId).update() == 0) {
			throw ApiException.notFound();
		}
		events.publishEvent(new ListsChanged());
	}

	/** A member of the household needs no separate access, and should not keep it after leaving. */
	public void joinedHousehold(UUID householdId, UUID userId) {
		jdbc.sql("delete from baby_sitter where user_id = ? and baby_id in (select id from baby where household_id = ?)")
			.params(userId, householdId)
			.update();
	}

	/** With sitter, it is the baby of another household. */
	record Baby(UUID id, String name, boolean enabled, boolean sitter) {
	}

	record Sitter(UUID id, String displayName) {
	}

}
