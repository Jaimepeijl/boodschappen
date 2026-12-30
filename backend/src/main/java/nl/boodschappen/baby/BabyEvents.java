package nl.boodschappen.baby;

import java.util.UUID;

/** Published when phones should fetch the entries of a baby again. */
public interface BabyEvents {

	record BabyChanged(UUID babyId) {
	}

}
