package nl.boodschappen.account;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Slows down guessing passwords. Counts per name and address together, so a stranger cannot
 * lock a family member out.
 */
@Component
public class LoginLimiter {

	private static final int MAX_PER_NAME = 5;

	private static final int MAX_PER_ADDRESS = 30;

	private static final Duration WINDOW = Duration.ofMinutes(15);

	private final Map<String, Deque<Instant>> attempts = new HashMap<>();

	private final InstantSource clock;

	LoginLimiter(InstantSource clock) {
		this.clock = clock;
	}

	/** Counts before the password is checked, so many attempts at the same time do not slip through. */
	synchronized boolean tryAttempt(String username, String address) {
		sweep();
		Deque<Instant> forName = attempts.computeIfAbsent(nameKey(username, address), key -> new ArrayDeque<>());
		Deque<Instant> forAddress = attempts.computeIfAbsent(address, key -> new ArrayDeque<>());
		if (forName.size() >= MAX_PER_NAME || forAddress.size() >= MAX_PER_ADDRESS) {
			return false;
		}
		forName.addLast(clock.instant());
		forAddress.addLast(clock.instant());
		return true;
	}

	/** Only failures count. */
	synchronized void succeeded(String username, String address) {
		attempts.remove(nameKey(username, address));
		Deque<Instant> forAddress = attempts.get(address);
		if (forAddress != null) {
			forAddress.pollLast();
		}
	}

	synchronized void sweep() {
		Instant oldest = clock.instant().minus(WINDOW);
		attempts.values().removeIf(times -> {
			times.removeIf(time -> !time.isAfter(oldest));
			return times.isEmpty();
		});
	}

	synchronized int size() {
		return attempts.size();
	}

	public synchronized void clear() {
		attempts.clear();
	}

	/** One IPv6 connection has countless addresses; the first half is the same for all of them. */
	static String network(String address) {
		try {
			return InetAddress.ofLiteral(address) instanceof Inet6Address ip
					? HexFormat.of().formatHex(Arrays.copyOf(ip.getAddress(), 8)) : address;
		}
		catch (IllegalArgumentException e) {
			return address;
		}
	}

	private static String nameKey(String username, String address) {
		return address + " " + username;
	}

}
