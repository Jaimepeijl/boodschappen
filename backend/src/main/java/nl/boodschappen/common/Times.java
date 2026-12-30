package nl.boodschappen.common;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

/** What everything that stores times shares. */
public final class Times {

	/** Clocks of phones differ a little. A time further ahead is wrong. */
	public static final Duration MAX_AHEAD = Duration.ofMinutes(5);

	private Times() {
	}

	/** The form in which the database driver accepts a time. */
	public static OffsetDateTime utc(Instant time) {
		return time == null ? null : time.atOffset(ZoneOffset.UTC);
	}

}
