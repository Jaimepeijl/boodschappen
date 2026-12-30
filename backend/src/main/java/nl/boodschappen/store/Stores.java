package nl.boodschappen.store;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.UnaryOperator;
import nl.boodschappen.catalog.HouseholdCatalog;
import nl.boodschappen.catalog.HouseholdCatalog.Choice;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.HouseholdLock;
import nl.boodschappen.list.ListEvents.ListsChanged;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The supermarkets of a household: the order of the categories in each one, and what is different
 * there from the general choices in {@link HouseholdCatalog}. Every change locks the household first.
 */
@Component
public class Stores {

	private static final int MAX_CATEGORIES = 50;

	private final JdbcClient jdbc;

	private final HouseholdLock household;

	private final ApplicationEventPublisher events;

	Stores(JdbcClient jdbc, HouseholdLock household, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.household = household;
		this.events = events;
	}

	public static ApiException gone() {
		return ApiException.conflict("STORE_DELETED");
	}

	/** In one transaction, so the queries for each store share one connection. */
	@Transactional(readOnly = true)
	public List<Store> of(UUID householdId) {
		return jdbc.sql("select id, name, category_order from store where household_id = ? and deleted_at is null order by lower(name), id")
			.param(householdId)
			.query((row, i) -> store(row))
			.list();
	}

	private Store store(ResultSet row) throws SQLException {
		UUID id = row.getObject("id", UUID.class);
		return new Store(id, row.getString("name"), List.of((String[]) row.getArray("category_order").getArray()),
				jdbc.sql("select id, name, icon from store_category where store_id = ? order by id").param(id).query(Category.class).list(),
				jdbc.sql("select name_key, category, icon from store_product_setting where store_id = ? order by name_key")
					.param(id)
					.query(Product.class)
					.list());
	}

	/** Also for a deleted store: someone may have been shopping there without a connection. */
	public Optional<String> nameFor(UUID storeId, UUID householdId) {
		return jdbc.sql("select name from store where id = ? and household_id = ?").params(storeId, householdId).query(String.class).optional();
	}

	/** Null leaves a value as it is. */
	@Transactional
	void save(UUID householdId, UUID storeId, String rawName, List<String> order) {
		String name = rawName == null ? null : Text.required(rawName, 40, "STORE_NAME_INVALID");
		String[] categoryOrder = order == null ? null : codes(order);
		household.lock(householdId);
		boolean exists = jdbc.sql("select exists (select 1 from store where id = ?)").param(storeId).query(Boolean.class).single();
		if (exists) {
			requireStore(householdId, storeId);
		}
		else if (name == null) {
			throw ApiException.badRequest("STORE_NAME_INVALID");
		}
		boolean nameInUse = jdbc.sql("""
				select exists (select 1 from store where household_id = ? and lower(name) = lower(?) and id <> ? and deleted_at is null)""")
			.params(householdId, name, storeId)
			.query(Boolean.class)
			.single();
		if (nameInUse) {
			throw ApiException.conflict("STORE_EXISTS");
		}
		if (!exists) {
			jdbc.sql("insert into store (id, household_id, name) values (?, ?, ?)").params(storeId, householdId, name).update();
		}
		jdbc.sql("""
				update store set name = coalesce(cast(? as text), name), category_order = coalesce(cast(? as text[]), category_order)
				where id = ?""").params(name, categoryOrder, storeId).update();
		events.publishEvent(new ListsChanged());
	}

	private static String[] codes(List<String> order) {
		List<String> codes = order.stream().map(HouseholdCatalog::code).toList();
		if (codes.size() > MAX_CATEGORIES || codes.stream().anyMatch(Objects::isNull) || new HashSet<>(codes).size() < codes.size()) {
			throw ApiException.badRequest("CATEGORY_INVALID");
		}
		return codes.toArray(String[]::new);
	}

	@Transactional
	void delete(UUID householdId, UUID storeId) {
		lockStore(householdId, storeId);
		jdbc.sql("update store set deleted_at = now() where id = ?").param(storeId).update();
		events.publishEvent(new ListsChanged());
	}

	@Transactional
	void saveCategory(UUID householdId, UUID storeId, Category category) {
		lockStore(householdId, storeId);
		jdbc.sql("""
				insert into store_category (store_id, id, name, icon) values (?, ?, ?, ?)
				on conflict (store_id, id) do update set name = excluded.name, icon = excluded.icon""")
			.params(storeId, category.id(), category.name(), category.icon())
			.update();
		events.publishEvent(new ListsChanged());
	}

	@Transactional
	void deleteCategory(UUID householdId, UUID storeId, String category) {
		lockStore(householdId, storeId);
		jdbc.sql("delete from store_category where store_id = ? and id = ?").params(storeId, category).update();
		events.publishEvent(new ListsChanged());
	}

	/** The category or icon of a product in this store only. The household is already locked. */
	public void choose(UUID householdId, UUID storeId, String nameKey, UnaryOperator<Choice> change) {
		if (!isUsable(householdId, storeId)) {
			throw gone();
		}
		Choice choice = change.apply(jdbc.sql("select category, icon from store_product_setting where store_id = ? and name_key = ?")
			.params(storeId, nameKey)
			.query(Choice.class)
			.optional()
			.orElse(new Choice(null, null)));
		if (choice.category() == null && choice.icon() == null) {
			jdbc.sql("delete from store_product_setting where store_id = ? and name_key = ?").params(storeId, nameKey).update();
		}
		else {
			jdbc.sql("""
					insert into store_product_setting (store_id, name_key, category, icon) values (?, ?, ?, ?)
					on conflict (store_id, name_key) do update set category = excluded.category, icon = excluded.icon""")
				.params(storeId, nameKey, choice.category(), choice.icon())
				.update();
		}
		// The choice is not part of any list, so phones have to fetch the catalogue.
		events.publishEvent(new ListsChanged());
	}

	private void lockStore(UUID householdId, UUID storeId) {
		household.lock(householdId);
		requireStore(householdId, storeId);
	}

	private void requireStore(UUID householdId, UUID storeId) {
		if (!isUsable(householdId, storeId)) {
			throw ApiException.notFound();
		}
	}

	private boolean isUsable(UUID householdId, UUID storeId) {
		return jdbc.sql("select exists (select 1 from store where id = ? and household_id = ? and deleted_at is null)")
			.params(storeId, householdId)
			.query(Boolean.class)
			.single();
	}

	public record Store(UUID id, String name, List<String> categoryOrder, List<Category> categories, List<Product> products) {
	}

	public record Category(String id, String name, String icon) {
	}

	public record Product(String nameKey, String category, String icon) {
	}

}
