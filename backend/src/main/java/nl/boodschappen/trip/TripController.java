package nl.boodschappen.trip;

import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.ListAccess;
import nl.boodschappen.trip.Trips.Trip;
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

/** Only for members of the household; someone without one has no trips. */
@RestController
@RequestMapping("/api/trips")
class TripController {

	private final Trips trips;

	private final ListAccess access;

	TripController(Trips trips, ListAccess access) {
		this.trips = trips;
		this.access = access;
	}

	@GetMapping
	List<Trip> all(@AuthenticationPrincipal CurrentUser user) {
		return access.householdOf(user.id()).map(household -> trips.newest(household, user.id())).orElse(List.of());
	}

	/** Phones ask this often, so it is not an error when there is none. */
	@GetMapping("/current")
	Current current(@AuthenticationPrincipal CurrentUser user) {
		return new Current(access.householdOf(user.id()).flatMap(household -> trips.latestOf(household, user.id())).orElse(null));
	}

	@PutMapping("/{id}/companions")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void answer(@PathVariable UUID id, @RequestBody Companions companions, @AuthenticationPrincipal CurrentUser user) {
		if (companions.userIds() == null || companions.userIds().contains(null)) {
			throw ApiException.badRequest("COMPANION_INVALID");
		}
		trips.answer(access.requireHousehold(user), id, user.id(), new HashSet<>(companions.userIds()));
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser user) {
		trips.delete(access.requireHousehold(user), id);
	}

	record Current(Trip trip) {
	}

	record Companions(List<UUID> userIds) {
	}

}
