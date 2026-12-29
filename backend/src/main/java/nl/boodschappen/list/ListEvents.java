package nl.boodschappen.list;

import java.util.UUID;

/** Published when something changed that other phones should know about. */
public interface ListEvents {

	record ItemsChanged(UUID listId, long revision) {
	}

	/** A list was made, changed or deleted, or someone's access changed. */
	record ListsChanged() {
	}

}
