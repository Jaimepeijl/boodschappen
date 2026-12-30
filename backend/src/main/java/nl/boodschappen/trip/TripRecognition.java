package nl.boodschappen.trip;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Decides which purchases were one shopping trip. Nobody has to press start or stop. */
final class TripRecognition {

	static final int MIN_PRODUCTS = 4;

	/** The first products of a trip are bought within this time. */
	static final Duration START_WITHIN = Duration.ofMinutes(15);

	/** Long enough to travel to the next supermarket. */
	static final Duration MAX_PAUSE = Duration.ofMinutes(30);

	private TripRecognition() {
	}

	/** Expects the purchases in order of time. Returns only the groups that are a trip. */
	static List<List<Purchase>> recognise(List<Purchase> purchases) {
		List<List<Purchase>> trips = new ArrayList<>();
		int first = 0;
		while (first + MIN_PRODUCTS <= purchases.size()) {
			int last = first + MIN_PRODUCTS - 1;
			if (between(purchases, first, last).compareTo(START_WITHIN) > 0) {
				first++;
				continue;
			}
			while (last + 1 < purchases.size() && between(purchases, last, last + 1).compareTo(MAX_PAUSE) <= 0) {
				last++;
			}
			trips.add(List.copyOf(purchases.subList(first, last + 1)));
			first = last + 1;
		}
		return trips;
	}

	private static Duration between(List<Purchase> purchases, int from, int to) {
		return Duration.between(purchases.get(from).boughtAt(), purchases.get(to).boughtAt());
	}

	record Purchase(UUID id, Instant boughtAt, UUID boughtBy, UUID tripId) {
	}

}
