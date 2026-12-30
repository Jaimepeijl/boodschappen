package nl.boodschappen.list;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.catalog.HouseholdCatalog;
import nl.boodschappen.catalog.HouseholdCatalog.Choice;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.Item.Section;
import nl.boodschappen.list.Item.Status;
import nl.boodschappen.list.ItemRepository.StoredItem;
import nl.boodschappen.list.ListAccess.ListRole;
import nl.boodschappen.list.ListEvents.ItemsChanged;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Applies changes to items one by one per list. A phone may send the same change again after a
 * bad connection; its ID makes sure it is applied once.
 */
@Service
class OperationService {

	private static final Duration MAX_AHEAD = Duration.ofMinutes(5);

	private static final Duration MAX_BEHIND = Duration.ofDays(30);

	private static final int MAX_QUANTITY = 50;

	private final JdbcClient jdbc;

	private final ItemRepository items;

	private final ListAccess access;

	private final Clock clock;

	private final ApplicationEventPublisher events;

	private final HouseholdCatalog catalog;

	OperationService(JdbcClient jdbc, ItemRepository items, ListAccess access, Clock clock,
			ApplicationEventPublisher events, HouseholdCatalog catalog) {
		this.jdbc = jdbc;
		this.items = items;
		this.access = access;
		this.clock = clock;
		this.events = events;
		this.catalog = catalog;
	}

	@Transactional
	Result apply(UUID listId, Operation operation, CurrentUser user) {
		if (operation.choosesLook()) {
			catalog.lockHouseholdOf(listId);
		}
		// The lock puts simultaneous changes to one list in a queue.
		LockedList list = jdbc.sql("select id, revision, household_id, type from shopping_list where id = ? for update")
			.param(listId)
			.query(LockedList.class)
			.optional()
			.orElseThrow(ApiException::notFound);
		access.require(listId, user, ListRole.BEWERKEN);
		Processed earlier = jdbc.sql("select list_id, user_id, item_id, revision from processed_operation where id = ?")
			.param(operation.id())
			.query(Processed.class)
			.optional()
			.orElse(null);
		if (earlier != null) {
			if (!earlier.listId().equals(listId) || !earlier.userId().equals(user.id())) {
				throw ApiException.conflict("OPERATION_ID_IN_USE");
			}
			return result(earlier.revision(), listId, earlier.itemId());
		}
		long next = list.revision() + 1;
		UUID itemId = operation.type() == Type.TOEVOEGEN ? add(list, operation, user, next)
				: change(list, operation, user, next);
		jdbc.sql("update shopping_list set revision = ? where id = ?").params(next, listId).update();
		jdbc.sql("insert into processed_operation (id, list_id, user_id, item_id, revision) values (?, ?, ?, ?, ?)")
			.params(operation.id(), listId, user.id(), itemId, next)
			.update();
		events.publishEvent(new ItemsChanged(listId, next));
		return result(next, listId, itemId);
	}

	private Result result(long revision, UUID listId, UUID itemId) {
		StoredItem stored = items.find(listId, itemId).orElseThrow();
		return new Result(revision, stored.item(), stored.deleted());
	}

	private UUID add(LockedList list, Operation operation, CurrentUser user, long revision) {
		String name = name(operation.name());
		String quantity = quantity(operation.quantity());
		String note = note(operation.note());
		if (operation.roundId() == null) {
			throw ApiException.badRequest("OPERATION_INVALID");
		}
		Section section = operation.section() == null ? Section.NU : operation.section();
		Item existing = items.findByName(list.id(), name).orElse(null);
		if (existing == null) {
			Choice look = remembered(list, name);
			Item item = new Item(operation.itemId(), name, quantity, note, Status.OPEN, operation.roundId(), time(operation.at()), null, section,
					look.category(), look.icon());
			if (!items.insert(list.id(), item, user.id(), revision)) {
				throw ApiException.conflict("ITEM_ID_IN_USE");
			}
			return item.id();
		}
		Item updated;
		if (existing.status() == Status.OPEN) {
			updated = new Item(existing.id(), existing.name(), combine(existing.quantity(), quantity), note == null ? existing.note() : note,
					Status.OPEN, existing.roundId(), existing.addedAt(), null, section == Section.NU ? section : existing.section(),
					existing.category(), existing.icon());
		}
		else {
			updated = new Item(existing.id(), existing.name(), quantity, note == null ? existing.note() : note, Status.OPEN,
					operation.roundId(), time(operation.at()), null, section, existing.category(), existing.icon());
			items.updateAddedBy(existing.id(), user.id());
		}
		items.update(updated, false, revision);
		return existing.id();
	}

	private UUID change(LockedList list, Operation operation, CurrentUser user, long revision) {
		StoredItem stored = items.find(list.id(), operation.itemId()).orElseThrow(ApiException::notFound);
		Item item = stored.item();
		if (stored.deleted() && operation.type() != Type.HERSTELLEN) {
			throw ApiException.gone("ITEM_DELETED");
		}
		// A change that belongs to an earlier round arrived too late to matter.
		boolean currentRound = item.roundId().equals(operation.roundId());
		switch (operation.type()) {
			case WIJZIGEN -> {
				String name = operation.name() == null ? item.name() : name(operation.name());
				boolean otherProduct = !ItemRepository.nameKey(name).equals(ItemRepository.nameKey(item.name()));
				Choice look = operation.applyTo(otherProduct ? remembered(list, name) : new Choice(item.category(), item.icon()));
				Item changed = new Item(item.id(), name,
						operation.quantity() == null ? item.quantity() : quantity(operation.quantity()),
						operation.note() == null ? item.note() : note(operation.note()), item.status(), item.roundId(), item.addedAt(),
						item.boughtAt(), operation.section() == null ? item.section() : operation.section(), look.category(), look.icon());
				freeName(list.id(), changed, revision);
				items.update(changed, false, revision);
				if (operation.choosesLook() && access.householdOf(user.id()).filter(list.householdId()::equals).isPresent()) {
					catalog.remember(list.householdId(), list.type(), ItemRepository.nameKey(name), operation.applyTo(remembered(list, name)),
							list.id());
				}
			}
			case AFVINKEN -> {
				if (currentRound && item.status() == Status.OPEN) {
					Item bought = item.with(Status.GEKOCHT, time(operation.at()));
					items.update(bought, false, revision);
					items.recordPurchase(bought, user.id(), Text.optional(operation.categoryName(), 40, "CATEGORY_INVALID"));
				}
			}
			case TERUGZETTEN -> {
				if (currentRound && item.status() == Status.GEKOCHT) {
					items.update(item.with(Status.OPEN, null), false, revision);
					items.voidPurchase(item.roundId());
				}
			}
			case VERWIJDEREN -> items.update(item, true, revision);
			case HERSTELLEN -> {
				freeName(list.id(), item, revision);
				items.update(item, false, revision);
			}
			case TOEVOEGEN -> throw new IllegalArgumentException("Handled in add");
		}
		return item.id();
	}

	/** An item that was only bought before makes room; its purchases stay. */
	private void freeName(UUID listId, Item item, long revision) {
		Item other = items.findByName(listId, item.name()).orElse(null);
		if (other == null || other.id().equals(item.id())) {
			return;
		}
		if (other.status() == Status.OPEN) {
			throw ApiException.conflict("ITEM_EXISTS");
		}
		items.update(other, true, revision);
	}

	private Choice remembered(LockedList list, String name) {
		return catalog.remembered(list.householdId(), list.type(), ItemRepository.nameKey(name)).orElse(new Choice(null, null));
	}

	/** Two people wanting a different quantity both see theirs. */
	private static String combine(String current, String added) {
		if (added == null || current == null) {
			return added == null ? current : added;
		}
		if (Arrays.asList(current.split(" \\+ ")).contains(added)) {
			return current;
		}
		String both = current + " + " + added;
		return both.length() <= MAX_QUANTITY ? both : added;
	}

	/** Purchases made without a connection keep the time on the phone, unless it is clearly wrong. */
	private Instant time(Instant phoneTime) {
		Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
		if (phoneTime == null || phoneTime.isAfter(now.plus(MAX_AHEAD)) || phoneTime.isBefore(now.minus(MAX_BEHIND))) {
			return now;
		}
		return phoneTime.truncatedTo(ChronoUnit.MICROS);
	}

	private static String name(String raw) {
		return Text.required(raw, 100, "ITEM_NAME_INVALID").replaceAll("\\s+", " ");
	}

	private static String quantity(String raw) {
		return Text.optional(raw, MAX_QUANTITY, "QUANTITY_INVALID");
	}

	private static String note(String raw) {
		return Text.optional(raw, 500, "NOTE_INVALID");
	}

	enum Type {

		TOEVOEGEN, WIJZIGEN, AFVINKEN, TERUGZETTEN, VERWIJDEREN, HERSTELLEN

	}

	/** In WIJZIGEN a missing field stays as it is, and an empty text clears it. AFVINKEN sends the category as shown. */
	record Operation(UUID id, Type type, UUID itemId, UUID roundId, String name, String quantity, String note, Instant at,
			Section section, String category, String icon, String categoryName) {

		boolean choosesLook() {
			return type == Type.WIJZIGEN && (category != null || icon != null);
		}

		Choice applyTo(Choice choice) {
			return new Choice(category == null ? choice.category() : HouseholdCatalog.code(category),
					icon == null ? choice.icon() : HouseholdCatalog.code(icon));
		}

	}

	private record LockedList(UUID id, long revision, UUID householdId, String type) {
	}

	/** After a repeated operation, someone else may have deleted the item meanwhile. */
	record Result(long revision, Item item, boolean deleted) {
	}

	private record Processed(UUID listId, UUID userId, UUID itemId, long revision) {
	}

}
