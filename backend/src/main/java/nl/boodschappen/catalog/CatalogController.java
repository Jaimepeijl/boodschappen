package nl.boodschappen.catalog;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.catalog.HouseholdCatalog.Bought;
import nl.boodschappen.catalog.HouseholdCatalog.Category;
import nl.boodschappen.catalog.HouseholdCatalog.Product;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.ListAccess;
import nl.boodschappen.store.Stores;
import nl.boodschappen.store.Stores.Store;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/catalog")
class CatalogController {

	private final HouseholdCatalog catalog;

	private final ListAccess access;

	private final Stores stores;

	CatalogController(HouseholdCatalog catalog, ListAccess access, Stores stores) {
		this.catalog = catalog;
		this.access = access;
		this.stores = stores;
	}

	@GetMapping
	Catalog all(@AuthenticationPrincipal CurrentUser user) {
		return access.householdOf(user.id())
			.map(household -> new Catalog(catalog.products(household), catalog.bought(user.id()), catalog.categories(household),
					catalog.orders(household), stores.of(household)))
			.orElseGet(() -> new Catalog(List.of(), catalog.bought(user.id()), List.of(), Map.of(), List.of()));
	}

	@PutMapping("/categories/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void save(@PathVariable String id, @RequestBody CategoryChange input, @AuthenticationPrincipal CurrentUser user) {
		UUID household = access.requireHousehold(user);
		if (input.listType() == null) {
			throw ApiException.badRequest("LIST_TYPE_INVALID");
		}
		String name = Text.required(input.name(), 40, "CATEGORY_NAME_INVALID");
		catalog.save(household, new Category(HouseholdCatalog.code(id), input.listType().name(), name, HouseholdCatalog.code(input.icon())));
	}

	@DeleteMapping("/categories/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable String id, @AuthenticationPrincipal CurrentUser user) {
		catalog.delete(access.requireHousehold(user), id);
	}

	/** The usual order, for lists without a supermarket and supermarkets without an order of their own. */
	@PutMapping("/order")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void order(@RequestBody OrderChange input, @AuthenticationPrincipal CurrentUser user) {
		UUID household = access.requireHousehold(user);
		if (input.listType() == null) {
			throw ApiException.badRequest("LIST_TYPE_INVALID");
		}
		catalog.saveOrder(household, input.listType().name(), input.categoryOrder());
	}

	enum ListType {

		BOODSCHAPPEN, ALGEMEEN

	}

	record Catalog(List<Product> products, List<Bought> bought, List<Category> categories, Map<String, List<String>> orders,
			List<Store> stores) {
	}

	record OrderChange(ListType listType, List<String> categoryOrder) {
	}

	record CategoryChange(ListType listType, String name, String icon) {
	}

}
