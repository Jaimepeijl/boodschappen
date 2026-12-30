package nl.boodschappen.catalog;

import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.catalog.HouseholdCatalog.Bought;
import nl.boodschappen.catalog.HouseholdCatalog.Category;
import nl.boodschappen.catalog.HouseholdCatalog.Product;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.ListAccess;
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

	CatalogController(HouseholdCatalog catalog, ListAccess access) {
		this.catalog = catalog;
		this.access = access;
	}

	@GetMapping
	Catalog all(@AuthenticationPrincipal CurrentUser user) {
		return access.householdOf(user.id())
			.map(household -> new Catalog(catalog.products(household), catalog.bought(user.id()), catalog.categories(household)))
			.orElseGet(() -> new Catalog(List.of(), catalog.bought(user.id()), List.of()));
	}

	@PutMapping("/categories/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void save(@PathVariable String id, @RequestBody CategoryChange input, @AuthenticationPrincipal CurrentUser user) {
		UUID household = household(user);
		if (input.listType() == null) {
			throw ApiException.badRequest("LIST_TYPE_INVALID");
		}
		String name = Text.required(input.name(), 40, "CATEGORY_NAME_INVALID");
		catalog.save(household, new Category(HouseholdCatalog.code(id), input.listType().name(), name, HouseholdCatalog.code(input.icon())));
	}

	@DeleteMapping("/categories/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable String id, @AuthenticationPrincipal CurrentUser user) {
		catalog.delete(household(user), id);
	}

	private UUID household(CurrentUser user) {
		return access.householdOf(user.id()).orElseThrow(ApiException::notFound);
	}

	enum ListType {

		BOODSCHAPPEN, ALGEMEEN

	}

	record Catalog(List<Product> products, List<Bought> bought, List<Category> categories) {
	}

	record CategoryChange(ListType listType, String name, String icon) {
	}

}
