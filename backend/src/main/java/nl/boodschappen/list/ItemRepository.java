package nl.boodschappen.list;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.SimplePropertyRowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class ItemRepository {

	private static final int RECENTLY_BOUGHT = 20;

	private static final String COLUMNS = "id, name, quantity, note, status, round_id, added_at, bought_at, deleted_at, section, category, icon";

	private static final RowMapper<Item> ITEM = new SimplePropertyRowMapper<>(Item.class);

	private final JdbcClient jdbc;

	ItemRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Open items in the order they were added, then the last bought ones. */
	List<Item> visible(UUID listId) {
		return jdbc.sql("""
				(select %1$s from list_item where list_id = :list and deleted_at is null and status = 'OPEN' order by added_at, id)
				union all
				(select %1$s from list_item where list_id = :list and deleted_at is null and status = 'GEKOCHT'
				  order by bought_at desc, revision desc limit %2$d)""".formatted(COLUMNS, RECENTLY_BOUGHT))
			.param("list", listId)
			.query(ITEM)
			.list();
	}

	Optional<StoredItem> find(UUID listId, UUID itemId) {
		return jdbc.sql("select " + COLUMNS + " from list_item where list_id = ? and id = ?")
			.params(listId, itemId)
			.query((row, i) -> new StoredItem(ITEM.mapRow(row, i), row.getObject("deleted_at") != null))
			.optional();
	}

	Optional<Item> findByName(UUID listId, String name) {
		return jdbc.sql("select " + COLUMNS + " from list_item where list_id = ? and name_key = ? and deleted_at is null")
			.params(listId, nameKey(name))
			.query(ITEM)
			.optional();
	}

	/** False when the ID is already in use. */
	boolean insert(UUID listId, Item item, UUID addedBy, long revision) {
		return jdbc.sql("""
				insert into list_item (id, list_id, name, name_key, quantity, note, status, round_id, added_by, added_at, revision,
				  section, category, icon)
				values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (id) do nothing""")
			.params(item.id(), listId, item.name(), nameKey(item.name()), item.quantity(), item.note(), item.status().name(), item.roundId(), addedBy,
					utc(item.addedAt()), revision, item.section().name(), item.category(), item.icon())
			.update() > 0;
	}

	void update(Item item, boolean deleted, long revision) {
		jdbc.sql("""
				update list_item set name = ?, name_key = ?, quantity = ?, note = ?, status = ?, round_id = ?, added_at = ?, bought_at = ?,
				  deleted_at = case when ? then now() end, revision = ?, section = ?, category = ?, icon = ? where id = ?""")
			.params(item.name(), nameKey(item.name()), item.quantity(), item.note(), item.status().name(), item.roundId(), utc(item.addedAt()),
					utc(item.boughtAt()), deleted, revision, item.section().name(), item.category(), item.icon(), item.id())
			.update();
	}

	void updateAddedBy(UUID itemId, UUID userId) {
		jdbc.sql("update list_item set added_by = ? where id = ?").params(userId, itemId).update();
	}

	/**
	 * One purchase per round. Checking off again after an undo brings the same purchase back. It does not
	 * count for the household when the owner has left and took this private list along.
	 */
	void recordPurchase(Item item, UUID boughtBy, String categoryName, UUID storeId, String storeName) {
		jdbc.sql("""
				insert into purchase (id, round_id, item_id, list_id, list_name, list_type, product_name, added_by, bought_by, bought_at,
				  category_name, store_id, store_name, household_id)
				select ?, i.round_id, i.id, l.id, l.name, l.type, i.name, i.added_by, ?, ?, ?, ?, ?,
				  (select h.household_id from household_member h where h.household_id = l.household_id and h.user_id = l.owner_id)
				from list_item i join shopping_list l on l.id = i.list_id where i.id = ?
				on conflict (round_id) do update set bought_by = excluded.bought_by, bought_at = excluded.bought_at,
				  list_name = excluded.list_name, product_name = excluded.product_name, category_name = excluded.category_name,
				  store_id = excluded.store_id, store_name = excluded.store_name, household_id = excluded.household_id, no_trip = false,
				  voided_at = null""")
			.params(UUID.randomUUID(), boughtBy, utc(item.boughtAt()), categoryName, storeId, storeName, item.id())
			.update();
	}

	void voidPurchase(UUID roundId) {
		jdbc.sql("update purchase set voided_at = now() where round_id = ?").param(roundId).update();
	}

	/** A product is on a list once, however its name is written. */
	static String nameKey(String name) {
		return name.toLowerCase(Locale.ROOT);
	}

	private static OffsetDateTime utc(Instant time) {
		return time == null ? null : time.atOffset(ZoneOffset.UTC);
	}

	record StoredItem(Item item, boolean deleted) {
	}

}
