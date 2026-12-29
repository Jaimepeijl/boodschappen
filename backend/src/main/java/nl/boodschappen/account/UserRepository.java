package nl.boodschappen.account;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import nl.boodschappen.common.ApiException;

@Repository
class UserRepository {

	private static final String SELECT = "select id, username, display_name, password_hash from app_user ";

	private final JdbcClient jdbc;

	UserRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	Optional<AppUser> find(UUID id) {
		return jdbc.sql(SELECT + "where id = ?").param(id).query(AppUser.class).optional();
	}

	Optional<AppUser> findByUsername(String normalized) {
		return jdbc.sql(SELECT + "where username = ?").param(normalized).query(AppUser.class).optional();
	}

	boolean isEmpty() {
		return !jdbc.sql("select exists (select 1 from app_user)").query(Boolean.class).single();
	}

	UUID insert(String username, String displayName, String passwordHash) {
		UUID id = UUID.randomUUID();
		try {
			jdbc.sql("insert into app_user (id, username, display_name, password_hash) values (?, ?, ?, ?)")
				.params(id, username, displayName, passwordHash)
				.update();
		}
		catch (DuplicateKeyException e) {
			throw ApiException.conflict("USERNAME_TAKEN");
		}
		return id;
	}

	void updatePassword(UUID id, String passwordHash) {
		jdbc.sql("update app_user set password_hash = ? where id = ?").params(passwordHash, id).update();
	}

	Optional<Membership> membership(UUID userId) {
		return jdbc.sql("""
				select h.id as household_id, h.name, m.role
				from household_member m join household h on h.id = m.household_id
				where m.user_id = ?""").param(userId).query(Membership.class).optional();
	}

	UUID insertHousehold(String name) {
		UUID id = UUID.randomUUID();
		jdbc.sql("insert into household (id, name) values (?, ?)").params(id, name).update();
		return id;
	}

	void renameHousehold(UUID id, String name) {
		jdbc.sql("update household set name = ? where id = ?").params(name, id).update();
	}

	void addMember(UUID householdId, UUID userId, HouseholdRole role) {
		try {
			jdbc.sql("insert into household_member (user_id, household_id, role) values (?, ?, ?)")
				.params(userId, householdId, role.name())
				.update();
		}
		catch (DuplicateKeyException e) {
			throw ApiException.conflict("HAS_HOUSEHOLD");
		}
	}

	List<Member> members(UUID householdId) {
		return jdbc.sql("""
				select u.id, u.username, u.display_name, m.role
				from household_member m join app_user u on u.id = m.user_id
				where m.household_id = ? order by lower(u.display_name)""").param(householdId).query(Member.class).list();
	}

	void removeMember(UUID userId) {
		jdbc.sql("delete from household_member where user_id = ?").param(userId).update();
	}

	enum HouseholdRole {

		BEHEERDER, LID

	}

	record Membership(UUID householdId, String name, HouseholdRole role) {
	}

	record Member(UUID id, String username, String displayName, HouseholdRole role) {
	}

}
