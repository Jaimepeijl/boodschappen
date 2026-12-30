package nl.boodschappen.catalog;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.HouseholdLock;
import nl.boodschappen.list.ListAccess;
import nl.boodschappen.list.ListEvents.ItemsChanged;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * What a household chose for its products and categories. The built-in catalogue is part of the
 * Angular app, so the server does not know which categories exist.
 * Every change needs the {@link HouseholdLock}, because it can touch several lists.
 */
@Component
public class HouseholdCatalog {

	private static final Pattern CODE = Pattern.compile("[a-z0-9-]{1,40}");

	private static final int MAX_BOUGHT = 500;

	/** A household can add any number of categories for general lists. */
	private static final int MAX_ORDER = 500;

	private final JdbcClient jdbc;

	private final ApplicationEventPublisher events;

	private final HouseholdLock household;

	HouseholdCatalog(JdbcClient jdbc, ApplicationEventPublisher events, HouseholdLock household) {
		this.jdbc = jdbc;
		this.household = household;
		this.events = events;
	}

	/** The ID of a category or icon; empty means that the choice is removed. */
	public static String code(String raw) {
		if (raw == null || raw.isEmpty()) {
			return null;
		}
		if (!CODE.matcher(raw).matches()) {
			throw ApiException.badRequest("CATEGORY_INVALID");
		}
		return raw;
	}

	/** An order of categories, each at most once. */
	public static String[] codes(List<String> order, int max) {
		if (order == null || order.size() > max) {
			throw ApiException.badRequest("CATEGORY_INVALID");
		}
		List<String> codes = order.stream().map(HouseholdCatalog::code).toList();
		if (codes.stream().anyMatch(Objects::isNull) || new HashSet<>(codes).size() < codes.size()) {
			throw ApiException.badRequest("CATEGORY_INVALID");
		}
		return codes.toArray(String[]::new);
	}

	public Optional<Choice> remembered(UUID householdId, String listType, String nameKey) {
		return jdbc.sql("select category, icon from household_product_setting where household_id = ? and list_type = ? and name_key = ?")
			.params(householdId, listType, nameKey)
			.query(Choice.class)
			.optional();
	}

	/** Also applies the choice to the same product on the other lists of the household. */
	public void remember(UUID householdId, String listType, String nameKey, Choice choice, UUID currentList) {
		if (choice.category() == null && choice.icon() == null) {
			jdbc.sql("delete from household_product_setting where household_id = ? and list_type = ? and name_key = ?")
				.params(householdId, listType, nameKey)
				.update();
		}
		else {
			jdbc.sql("""
					insert into household_product_setting (household_id, list_type, name_key, category, icon) values (?, ?, ?, ?, ?)
					on conflict (household_id, list_type, name_key) do update set category = excluded.category, icon = excluded.icon""")
				.params(householdId, listType, nameKey, choice.category(), choice.icon())
				.update();
		}
		List<UUID> others = jdbc.sql("""
				select l.id from shopping_list l where l.household_id = :household and l.type = :type and l.deleted_at is null and l.id <> :current
				  and exists (select 1 from list_item i where i.list_id = l.id and i.name_key = :name
				    and (i.category is distinct from cast(:category as text) or i.icon is distinct from cast(:icon as text)))
				order by l.id for update""")
			.param("household", householdId)
			.param("type", listType)
			.param("current", currentList)
			.param("name", nameKey)
			.param("category", choice.category())
			.param("icon", choice.icon())
			.query(UUID.class)
			.list();
		for (UUID list : others) {
			jdbc.sql("update list_item set category = ?, icon = ?, revision = ? where list_id = ? and name_key = ?")
				.params(choice.category(), choice.icon(), nextRevision(list), list, nameKey)
				.update();
		}
	}

	private long nextRevision(UUID listId) {
		long revision = jdbc.sql("update shopping_list set revision = revision + 1 where id = ? returning revision")
			.param(listId)
			.query(Long.class)
			.single();
		events.publishEvent(new ItemsChanged(listId, revision));
		return revision;
	}

	/** Changed and own categories, for one kind of list. */
	public List<Category> categories(UUID householdId, String listType) {
		return categories(householdId).stream().filter(category -> category.listType().equals(listType)).toList();
	}

	List<Category> categories(UUID householdId) {
		return jdbc.sql("select id, list_type, name, icon from household_category where household_id = ? order by created_at, id")
			.param(householdId)
			.query(Category.class)
			.list();
	}

	/** Empty as long as nobody has changed it. */
	public List<String> order(UUID householdId, String listType) {
		return orders(householdId).getOrDefault(listType, List.of());
	}

	/** By kind of list. */
	Map<String, List<String>> orders(UUID householdId) {
		return jdbc.sql("select list_type, category_order from household_category_order where household_id = ?")
			.param(householdId)
			.query((row, i) -> Map.entry(row.getString("list_type"), List.of((String[]) row.getArray("category_order").getArray())))
			.list()
			.stream()
			.collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
	}

	@Transactional
	void saveOrder(UUID householdId, String listType, List<String> order) {
		String[] codes = codes(order, MAX_ORDER);
		household.lock(householdId);
		jdbc.sql("""
				insert into household_category_order (household_id, list_type, category_order) values (?, ?, cast(? as text[]))
				on conflict (household_id, list_type) do update set category_order = excluded.category_order""")
			.params(householdId, listType, codes)
			.update();
		showOnLists(householdId, listType);
	}

	List<Product> products(UUID householdId) {
		return jdbc.sql("select list_type, name_key, category, icon from household_product_setting where household_id = ? order by name_key")
			.param(householdId)
			.query(Product.class)
			.list();
	}

	/** Only from lists this user can see now, so a private list never shows up in someone else's suggestions. */
	List<Bought> bought(UUID userId) {
		return jdbc.sql("""
				select l.type as list_type, (array_agg(p.product_name order by p.bought_at desc))[1] as name, count(*) as count
				from purchase p
				join (select l.id, l.type, %s as role from shopping_list l where l.deleted_at is null) l on l.id = p.list_id and l.role is not null
				where p.voided_at is null and p.bought_at > now() - interval '365 days'
				group by l.type, lower(p.product_name) order by count(*) desc, max(p.bought_at) desc limit %d""".formatted(ListAccess.ROLE,
				MAX_BOUGHT))
			.param("user", userId)
			.query(Bought.class)
			.list();
	}

	@Transactional
	void save(UUID householdId, Category category) {
		household.lock(householdId);
		boolean nameInUse = jdbc.sql("""
				select exists (select 1 from household_category where household_id = ? and list_type = ? and lower(name) = lower(?) and id <> ?)""")
			.params(householdId, category.listType(), category.name(), category.id())
			.query(Boolean.class)
			.single();
		if (nameInUse) {
			throw ApiException.conflict("CATEGORY_EXISTS");
		}
		jdbc.sql("""
				insert into household_category (household_id, id, list_type, name, icon) values (?, ?, ?, ?, ?)
				on conflict (household_id, id) do update set name = excluded.name, icon = excluded.icon""")
			.params(householdId, category.id(), category.listType(), category.name(), category.icon())
			.update();
		showOnLists(householdId, category.listType());
	}

	/** Products in it stay; without their category they belong to "Overig". */
	@Transactional
	void delete(UUID householdId, String id) {
		household.lock(householdId);
		String listType = jdbc.sql("delete from household_category where household_id = ? and id = ? returning list_type")
			.params(householdId, id)
			.query(String.class)
			.optional()
			.orElseThrow(ApiException::notFound);
		showOnLists(householdId, listType);
	}

	private void showOnLists(UUID householdId, String listType) {
		jdbc.sql("select id from shopping_list where household_id = ? and type = ? and deleted_at is null order by id for update")
			.params(householdId, listType)
			.query(UUID.class)
			.list()
			.forEach(this::nextRevision);
	}

	public record Choice(String category, String icon) {
	}

	public record Category(String id, String listType, String name, String icon) {
	}

	record Product(String listType, String nameKey, String category, String icon) {
	}

	record Bought(String listType, String name, int count) {
	}

}
