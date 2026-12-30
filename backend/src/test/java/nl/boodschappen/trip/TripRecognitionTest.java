package nl.boodschappen.trip;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import nl.boodschappen.trip.TripRecognition.Purchase;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TripRecognitionTest {

	private static final Instant START = Instant.parse("2027-01-02T10:00:00Z");

	/** Times are minutes, or minutes:seconds. */
	@ParameterizedTest
	@CsvSource(delimiter = '|', nullValues = "geen", textBlock = """
			''                          | geen
			0 5 10                      | geen
			0 5 10 15                   | 0 5 10 15
			0 5 10 15:01                | geen
			0 1 2 3 33                  | 0 1 2 3 33
			0 1 2 3 33:01               | 0 1 2 3
			0 20 21 22 23               | 20 21 22 23
			0 1 2 3 40 41 42 43         | 0 1 2 3 / 40 41 42 43
			0 0 0 0                     | 0 0 0 0
			0 1 2 3 30 60 90            | 0 1 2 3 30 60 90
			0 1 2 3 40 41 42            | 0 1 2 3
			""")
	void recognises(String times, String trips) {
		List<Purchase> purchases = purchases(times);
		var expected = trips == null ? List.<List<Instant>>of()
				: Arrays.stream(trips.split(" / ")).map(trip -> purchases(trip).stream().map(Purchase::boughtAt).toList()).toList();
		var found = TripRecognition.recognise(purchases).stream().map(trip -> trip.stream().map(Purchase::boughtAt).toList()).toList();
		assertThat(found).isEqualTo(expected);
	}

	private static List<Purchase> purchases(String times) {
		return Arrays.stream(times.trim().split(" ")).filter(time -> !time.isEmpty()).map(time -> {
			String[] parts = time.split(":");
			Duration after = Duration.ofMinutes(Long.parseLong(parts[0])).plusSeconds(parts.length > 1 ? Long.parseLong(parts[1]) : 0);
			return new Purchase(UUID.randomUUID(), START.plus(after), UUID.randomUUID(), null);
		}).toList();
	}

}
