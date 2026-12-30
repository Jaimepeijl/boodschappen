package nl.boodschappen.list;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Every change of what a household shares waits here for the one before it.
 *
 * <p>Such a change can touch several lists. To avoid deadlocks it first locks the household, then
 * lists in the order of their IDs. So do purchases, because a trip can cover several lists. Other
 * changes lock a single list and nothing after it.
 */
@Component
public class HouseholdLock {

	private final JdbcClient jdbc;

	HouseholdLock(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public void lock(UUID householdId) {
		jdbc.sql("select id from household where id = ? for no key update").param(householdId).query(UUID.class).single();
	}

	/** Call this before locking the list itself. */
	void lockHouseholdOf(UUID listId) {
		jdbc.sql("select h.id from household h join shopping_list l on l.household_id = h.id where l.id = ? for no key update of h")
			.param(listId)
			.query(UUID.class)
			.optional();
	}

}
