package nl.boodschappen.list;

import java.time.Instant;
import java.util.UUID;

/** Without a category or icon of its own, the phone chooses them from the name. */
record Item(UUID id, String name, String quantity, int amount, String note, Status status, UUID roundId, Instant addedAt,
		Instant boughtAt, Section section, String category, String icon) {

	Item with(Status status, Instant boughtAt) {
		return new Item(id, name, quantity, amount, note, status, roundId, addedAt, boughtAt, section, category, icon);
	}

	enum Status {

		OPEN, GEKOCHT

	}

	enum Section {

		NU, OOIT

	}

}
