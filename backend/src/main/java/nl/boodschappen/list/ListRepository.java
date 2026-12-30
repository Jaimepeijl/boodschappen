package nl.boodschappen.list;

import java.util.List;
import java.util.UUID;
import nl.boodschappen.list.ListAccess.ListRole;
import nl.boodschappen.list.ListEvents.ListsChanged;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class ListRepository {

	private final JdbcClient jdbc;

	private final ApplicationEventPublisher events;

	ListRepository(JdbcClient jdbc, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.events = events;
	}

	List<Overview> visibleTo(UUID userId) {
		return jdbc.sql("""
				select * from (
				  select l.id, l.name, l.type, l.revision, %s as role,
				    (select count(*) from list_item i where i.list_id = l.id and i.status = 'OPEN' and i.section = 'NU'
				      and i.deleted_at is null) as open_count,
				    exists (select 1 from household_member h where h.household_id = l.household_id and h.user_id = :user) as own_household
				  from shopping_list l where l.deleted_at is null) visible
				where role is not null order by lower(name), id""".formatted(ListAccess.ROLE))
			.param("user", userId)
			.query(Overview.class)
			.list();
	}

	UUID insert(UUID householdId, UUID ownerId, String name, ListType type, boolean shared) {
		UUID id = UUID.randomUUID();
		jdbc.sql("insert into shopping_list (id, household_id, owner_id, name, type, shared_with_household) values (?, ?, ?, ?, ?, ?)")
			.params(id, householdId, ownerId, name, type.name(), shared)
			.update();
		events.publishEvent(new ListsChanged());
		return id;
	}

	Details find(UUID id) {
		return jdbc.sql("select id, household_id, name, type, revision, shared_with_household from shopping_list where id = ?")
			.param(id)
			.query(Details.class)
			.single();
	}

	/** Null leaves a value as it is. The list moves along when its owner has joined another household. */
	void update(UUID id, String name, Boolean shared, UUID householdId) {
		jdbc.sql("""
				update shopping_list set name = coalesce(:name, name),
				  shared_with_household = coalesce(cast(:shared as boolean), shared_with_household),
				  household_id = coalesce(cast(:household as uuid), household_id) where id = :id""")
			.param("name", name)
			.param("shared", shared)
			.param("household", householdId)
			.param("id", id)
			.update();
		events.publishEvent(new ListsChanged());
	}

	void delete(UUID id) {
		jdbc.sql("update shopping_list set deleted_at = now() where id = ?").param(id).update();
		events.publishEvent(new ListsChanged());
	}

	List<Guest> guests(UUID listId) {
		return jdbc.sql("""
				select u.id, u.display_name, m.role from list_member m join app_user u on u.id = m.user_id
				where m.list_id = ? order by lower(u.display_name)""").param(listId).query(Guest.class).list();
	}

	boolean updateGuest(UUID listId, UUID userId, GuestRole role) {
		return changed(jdbc.sql("update list_member set role = ? where list_id = ? and user_id = ?")
			.params(role.name(), listId, userId)
			.update());
	}

	boolean removeGuest(UUID listId, UUID userId) {
		return changed(jdbc.sql("delete from list_member where list_id = ? and user_id = ?").params(listId, userId).update());
	}

	private boolean changed(int rows) {
		if (rows > 0) {
			events.publishEvent(new ListsChanged());
		}
		return rows > 0;
	}

	enum ListType {

		BOODSCHAPPEN, ALGEMEEN

	}

	enum GuestRole {

		BEWERKEN, BEKIJKEN

	}

	record Overview(UUID id, String name, ListType type, ListRole role, long revision, int openCount, boolean ownHousehold) {
	}

	record Details(UUID id, UUID householdId, String name, ListType type, long revision, boolean sharedWithHousehold) {
	}

	record Guest(UUID id, String displayName, GuestRole role) {
	}

}
