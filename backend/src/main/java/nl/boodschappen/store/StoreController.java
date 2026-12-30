package nl.boodschappen.store;

import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.catalog.HouseholdCatalog;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.ListAccess;
import nl.boodschappen.store.Stores.Category;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Phones read the stores with the catalogue, so they also know them without a connection. */
@RestController
@RequestMapping("/api/stores/{id}")
@ResponseStatus(HttpStatus.NO_CONTENT)
class StoreController {

	private final Stores stores;

	private final ListAccess access;

	StoreController(Stores stores, ListAccess access) {
		this.stores = stores;
		this.access = access;
	}

	@PutMapping
	void save(@PathVariable UUID id, @RequestBody StoreChange change, @AuthenticationPrincipal CurrentUser user) {
		stores.save(access.requireHousehold(user), id, change.name(), change.categoryOrder());
	}

	@DeleteMapping
	void delete(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser user) {
		stores.delete(access.requireHousehold(user), id);
	}

	@PutMapping("/categories/{category}")
	void saveCategory(@PathVariable UUID id, @PathVariable String category, @RequestBody CategoryChange change,
			@AuthenticationPrincipal CurrentUser user) {
		String name = Text.required(change.name(), 40, "CATEGORY_NAME_INVALID");
		stores.saveCategory(access.requireHousehold(user), id, new Category(HouseholdCatalog.code(category), name, HouseholdCatalog.code(change.icon())));
	}

	@DeleteMapping("/categories/{category}")
	void deleteCategory(@PathVariable UUID id, @PathVariable String category, @AuthenticationPrincipal CurrentUser user) {
		stores.deleteCategory(access.requireHousehold(user), id, category);
	}

	record StoreChange(String name, List<String> categoryOrder) {
	}

	record CategoryChange(String name, String icon) {
	}

}
