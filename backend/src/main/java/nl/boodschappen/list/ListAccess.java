package nl.boodschappen.list;

import java.util.Optional;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.common.ApiException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** The only place that decides who may do what with a list. */
@Component
public class ListAccess {

	/** The highest role counts. Also used to select the lists someone can see. */
	static final String ROLE = """
			case when l.owner_id = :user then 'EIGENAAR'
			  when l.shared_with_household and exists (select 1 from household_member h
			    where h.household_id = l.household_id and h.user_id = :user) then 'BEWERKEN'
			  else (select m.role from list_member m where m.list_id = l.id and m.user_id = :user) end""";

	private final JdbcClient jdbc;

	ListAccess(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Without any access a list is "not found", so its existence stays hidden. */
	ListRole require(UUID listId, CurrentUser user, ListRole minimum) {
		ListRole role = role(listId, user.id()).orElseThrow(ApiException::notFound);
		if (role.compareTo(minimum) < 0) {
			throw ApiException.forbidden();
		}
		return role;
	}

	private Optional<ListRole> role(UUID listId, UUID userId) {
		return jdbc.sql("select role from (select " + ROLE + " as role from shopping_list l where l.id = :list and l.deleted_at is null) r where role is not null")
			.param("list", listId)
			.param("user", userId)
			.query(ListRole.class)
			.optional();
	}

	public void addGuest(UUID listId, UUID userId, String role) {
		if (role(listId, userId).isPresent()) {
			throw ApiException.conflict("ALREADY_MEMBER");
		}
		try {
			jdbc.sql("insert into list_member (list_id, user_id, role) values (?, ?, ?)").params(listId, userId, role).update();
		}
		catch (DuplicateKeyException e) {
			throw ApiException.conflict("ALREADY_MEMBER");
		}
	}

	/**
	 * Lists the household uses together get a new owner. Someone who left loses access to every other
	 * list of the household, also after an earlier invitation to a single list.
	 */
	public void leaveHousehold(UUID householdId, UUID userId, UUID newOwner) {
		jdbc.sql("""
				update shopping_list set owner_id = ?
				where owner_id = ? and household_id = ? and shared_with_household""")
			.params(newOwner, userId, householdId)
			.update();
		jdbc.sql("""
				delete from list_member where user_id = ?
				  and list_id in (select id from shopping_list where household_id = ? and owner_id <> ?)""")
			.params(userId, householdId, userId)
			.update();
	}

	/** From low to high. */
	public enum ListRole {

		BEKIJKEN, BEWERKEN, EIGENAAR

	}

}
