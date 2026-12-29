package nl.boodschappen.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class LoginLimiterTest {

	private Instant now = Instant.parse("2027-01-01T12:00:00Z");

	private final LoginLimiter limiter = new LoginLimiter(() -> now);

	@Test
	void blocksAfterFiveFailuresForTheSameNameAndAddress() {
		assertThat(attempts("jaime", "a", 6)).isEqualTo(5);
		assertThat(limiter.tryAttempt("jaime", "b")).isTrue();
		assertThat(limiter.tryAttempt("anna", "a")).isTrue();
	}

	@Test
	void opensAgainAfterFifteenMinutes() {
		attempts("jaime", "a", 5);
		now = now.plus(Duration.ofMinutes(15));
		assertThat(limiter.tryAttempt("jaime", "a")).isTrue();
	}

	@Test
	void successResetsTheName() {
		attempts("jaime", "a", 5);
		limiter.succeeded("jaime", "a");
		assertThat(attempts("jaime", "a", 6)).isEqualTo(5);
	}

	@Test
	void successDoesNotCountForTheAddress() {
		for (int i = 0; i < 40; i++) {
			assertThat(limiter.tryAttempt("jaime", "a")).isTrue();
			limiter.succeeded("jaime", "a");
		}
	}

	@Test
	void blocksAnAddressThatTriesManyNames() {
		for (int i = 0; i < 30; i++) {
			attempts("naam" + i, "a", 1);
		}
		assertThat(limiter.tryAttempt("jaime", "a")).isFalse();
		assertThat(limiter.tryAttempt("jaime", "b")).isTrue();
	}

	@Test
	void forgetsOldFailures() {
		attempts("jaime", "a", 3);
		now = now.plus(Duration.ofMinutes(16));
		limiter.sweep();
		assertThat(limiter.size()).isZero();
	}

	/** Returns how many were allowed. */
	private int attempts(String username, String address, int times) {
		int allowed = 0;
		for (int i = 0; i < times; i++) {
			allowed += limiter.tryAttempt(username, address) ? 1 : 0;
		}
		return allowed;
	}

}
