package nl.boodschappen;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** An open connection to /api/events, like the one of the Angular app. */
public class EventStream implements AutoCloseable {

	public record Event(String name, JsonNode data) {
	}

	private static final Event END = new Event("einde", null);

	private final HttpResponse<Stream<String>> response;

	private final BlockingQueue<Event> events = new LinkedBlockingQueue<>();

	EventStream(HttpResponse<Stream<String>> response) {
		this.response = response;
		Thread.startVirtualThread(this::read);
	}

	private void read() {
		String[] name = new String[1];
		try {
			response.body().forEach(line -> {
				if (line.startsWith("event:")) {
					name[0] = line.substring(6).trim();
				}
				else if (line.startsWith("data:")) {
					events.add(new Event(name[0], new JsonMapper().readTree(line.substring(5))));
				}
			});
		}
		catch (RuntimeException e) {
			// Closed by the test or by the server.
		}
		events.add(END);
	}

	public String header(String name) {
		return response.headers().firstValue(name).orElse("");
	}

	/** The next event with this name; other events before it are skipped. */
	public Event expect(String name, Duration within) {
		Instant deadline = Instant.now().plus(within);
		List<String> others = new ArrayList<>();
		while (true) {
			Event event = poll(Duration.between(Instant.now(), deadline));
			assertThat(event).as("%s, na %s", name, others).isNotNull();
			if (event.name().equals(name)) {
				return event;
			}
			others.add(event.name());
		}
	}

	public void expectEnd(Duration within) {
		expect(END.name(), within);
	}

	/** Everything that arrives in half a second. */
	public List<String> names() {
		List<String> names = new ArrayList<>();
		for (Event event = poll(Duration.ofMillis(500)); event != null; event = poll(Duration.ofMillis(500))) {
			names.add(event.name());
		}
		return names;
	}

	private Event poll(Duration time) {
		try {
			return events.poll(Math.max(0, time.toMillis()), TimeUnit.MILLISECONDS);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(e);
		}
	}

	@Override
	public void close() {
		response.body().close();
	}

}
