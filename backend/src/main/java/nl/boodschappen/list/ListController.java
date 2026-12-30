package nl.boodschappen.list;

import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.catalog.HouseholdCatalog;
import nl.boodschappen.catalog.HouseholdCatalog.Category;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.ListAccess.ListRole;
import nl.boodschappen.list.ListRepository.Details;
import nl.boodschappen.list.ListRepository.ListType;
import nl.boodschappen.list.ListRepository.Overview;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/lists")
class ListController {

	private final ListRepository lists;

	private final ItemRepository items;

	private final ListAccess access;

	private final HouseholdCatalog catalog;

	ListController(ListRepository lists, ItemRepository items, ListAccess access, HouseholdCatalog catalog) {
		this.lists = lists;
		this.items = items;
		this.access = access;
		this.catalog = catalog;
	}

	@GetMapping
	List<Overview> all(@AuthenticationPrincipal CurrentUser user) {
		return lists.visibleTo(user.id());
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Created create(@RequestBody NewList input, @AuthenticationPrincipal CurrentUser user) {
		UUID household = household(user);
		String name = name(input.name());
		if (input.type() == null) {
			throw ApiException.badRequest("LIST_TYPE_INVALID");
		}
		return new Created(lists.insert(household, user.id(), name, input.type(), Boolean.TRUE.equals(input.sharedWithHousehold())));
	}

	/** In one transaction, so the revision belongs to exactly these items. */
	@GetMapping("/{id}")
	@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
	ShoppingList one(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser user) {
		ListRole role = access.require(id, user, ListRole.BEKIJKEN);
		Details list = lists.find(id);
		boolean ownHousehold = access.isMember(list.householdId(), user.id());
		return new ShoppingList(id, list.name(), list.type(), role, list.revision(), ownHousehold,
				catalog.categories(list.householdId(), list.type().name()), catalog.order(list.householdId(), list.type().name()),
				items.visible(id));
	}

	@PatchMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void change(@PathVariable UUID id, @RequestBody ListChange change, @AuthenticationPrincipal CurrentUser user) {
		access.require(id, user, ListRole.EIGENAAR);
		String name = change.name() == null ? null : name(change.name());
		lists.update(id, name, change.sharedWithHousehold(), Boolean.TRUE.equals(change.sharedWithHousehold()) ? household(user) : null);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser user) {
		access.require(id, user, ListRole.EIGENAAR);
		lists.delete(id);
	}

	private UUID household(CurrentUser user) {
		return access.householdOf(user.id()).orElseThrow(() -> ApiException.conflict("NO_HOUSEHOLD"));
	}

	private static String name(String raw) {
		return Text.required(raw, 60, "LIST_NAME_INVALID");
	}

	record NewList(String name, ListType type, Boolean sharedWithHousehold) {
	}

	record ListChange(String name, Boolean sharedWithHousehold) {
	}

	record Created(UUID id) {
	}

	record ShoppingList(UUID id, String name, ListType type, ListRole role, long revision, boolean ownHousehold, List<Category> categories,
			List<String> categoryOrder, List<Item> items) {
	}

}
