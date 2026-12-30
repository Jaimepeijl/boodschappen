package nl.boodschappen.trip;

import java.util.UUID;

/** Published when phones of the household should fetch the trips again. */
public interface TripEvents {

	record TripsChanged(UUID householdId) {
	}

}
