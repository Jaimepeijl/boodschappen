package nl.boodschappen.baby;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.account.HouseholdManagers;
import nl.boodschappen.baby.Babies.Saved;
import nl.boodschappen.baby.BabyAccess.Baby;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.node.ObjectNode;

/** Entries arrive as plain JSON objects, because a record cannot tell a missing field from null. */
@RestController
@RequestMapping("/api/baby")
class BabyController {

	private final Babies babies;

	private final BabyAccess access;

	private final HouseholdManagers managers;

	BabyController(Babies babies, BabyAccess access, HouseholdManagers managers) {
		this.babies = babies;
		this.access = access;
		this.managers = managers;
	}

	/** Phones ask this often, so it is not an error when there is no baby. */
	@GetMapping
	Overview overview(@AuthenticationPrincipal CurrentUser user) {
		Baby baby = access.babyOf(user).orElse(null);
		return new Overview(baby, baby != null && baby.enabled() ? babies.recent(baby.id()) : List.of());
	}

	@PutMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void save(@RequestBody Settings settings, @AuthenticationPrincipal CurrentUser user) {
		UUID household = managers.requireManaged(user);
		String name = Text.required(settings.name(), 40, "BABY_NAME_INVALID");
		if (settings.enabled() == null) {
			throw ApiException.badRequest("BABY_INVALID");
		}
		babies.save(household, name, settings.enabled());
	}

	@GetMapping("/{babyId}/entries")
	List<Entry> entries(@PathVariable UUID babyId, @RequestParam(required = false) Instant from,
			@RequestParam(required = false) Instant to, @AuthenticationPrincipal CurrentUser user) {
		access.require(babyId, user);
		if (from != null && to != null && !from.isBefore(to)) {
			throw ApiException.badRequest("PERIOD_INVALID");
		}
		return babies.entries(babyId, from, to);
	}

	@PutMapping("/{babyId}/entries/{id}")
	Saved create(@PathVariable UUID babyId, @PathVariable UUID id, @RequestBody ObjectNode fields,
			@AuthenticationPrincipal CurrentUser user) {
		access.require(babyId, user);
		return babies.create(babyId, id, fields, user.id());
	}

	@PatchMapping("/{babyId}/entries/{id}")
	Saved change(@PathVariable UUID babyId, @PathVariable UUID id, @RequestBody ObjectNode changes,
			@AuthenticationPrincipal CurrentUser user) {
		access.require(babyId, user);
		return babies.change(babyId, id, changes);
	}

	record Overview(Baby baby, List<Entry> entries) {
	}

	record Settings(String name, Boolean enabled) {
	}

}
