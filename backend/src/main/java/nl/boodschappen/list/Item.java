package nl.boodschappen.list;

import java.time.Instant;
import java.util.UUID;

record Item(UUID id, String name, String quantity, String note, Status status, UUID roundId, Instant addedAt, Instant boughtAt) {

	enum Status {

		OPEN, GEKOCHT

	}

}
