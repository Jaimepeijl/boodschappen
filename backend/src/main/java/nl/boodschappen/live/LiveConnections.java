package nl.boodschappen.live;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import nl.boodschappen.baby.BabyAccess;
import nl.boodschappen.baby.BabyEvents.BabyChanged;
import nl.boodschappen.list.ListAccess;
import nl.boodschappen.list.ListEvents.ItemsChanged;
import nl.boodschappen.list.ListEvents.ListsChanged;
import nl.boodschappen.trip.TripEvents.TripsChanged;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Tells phones that something changed; they fetch the change themselves. A missed signal is
 * harmless, because a phone also catches up each time it connects.
 */
@Component
class LiveConnections {

	private static final int MAX_PER_USER = 10;

	private static final int MAX_WAITING = 100;

	/** Without traffic the tunnel closes the connection, and the phone would not notice a dead one. */
	private static final int PING_SECONDS = 20;

	private final List<Connection> connections = new CopyOnWriteArrayList<>();

	private final ListAccess access;

	private final BabyAccess babies;

	LiveConnections(ListAccess access, BabyAccess babies) {
		this.access = access;
		this.babies = babies;
	}

	void add(UUID userId, SseEmitter emitter) {
		Connection connection = new Connection(userId, emitter);
		connection.signal("verbonden", Map.of());
		synchronized (connections) {
			List<Connection> own = connections.stream().filter(c -> c.userId.equals(userId)).toList();
			if (own.size() >= MAX_PER_USER) {
				close(own.getFirst());
			}
			connections.add(connection);
		}
		emitter.onCompletion(() -> close(connection));
		emitter.onError(e -> close(connection));
		connection.thread.start();
	}

	@TransactionalEventListener(fallbackExecution = true)
	void itemsChanged(ItemsChanged change) {
		Map<String, Object> data = Map.of("id", change.listId(), "revision", change.revision());
		signal("lijst", data, user -> access.mayView(change.listId(), user));
	}

	/** Goes to everyone, because it says nothing. Someone who lost access has to hear it too. */
	@TransactionalEventListener(fallbackExecution = true)
	void listsChanged(ListsChanged change) {
		connections.forEach(connection -> connection.signal("lijsten", Map.of()));
	}

	@TransactionalEventListener(fallbackExecution = true)
	void tripsChanged(TripsChanged change) {
		signal("tochten", Map.of(), user -> access.isMember(change.householdId(), user));
	}

	@TransactionalEventListener(fallbackExecution = true)
	void babyChanged(BabyChanged change) {
		signal("baby", Map.of(), user -> babies.mayUse(change.babyId(), user));
	}

	/** In the background, because finding out who may hear it takes a query for each phone. */
	private void signal(String name, Map<String, Object> data, Predicate<UUID> mayHear) {
		Thread.startVirtualThread(() -> connections.stream()
			.filter(connection -> mayHear.test(connection.userId))
			.forEach(connection -> connection.signal(name, data)));
	}

	/** The server waits for open requests before it stops. */
	@EventListener(ContextClosedEvent.class)
	void closeAll() {
		connections.forEach(this::close);
	}

	private void close(Connection connection) {
		if (connections.remove(connection)) {
			connection.thread.interrupt();
		}
	}

	/** Has its own thread, so a phone with a bad connection only delays itself. */
	private class Connection {

		private final UUID userId;

		private final SseEmitter emitter;

		private final BlockingQueue<SseEmitter.SseEventBuilder> waiting = new LinkedBlockingQueue<>(MAX_WAITING);

		private final Thread thread = Thread.ofVirtual().unstarted(this::sendAll);

		Connection(UUID userId, SseEmitter emitter) {
			this.userId = userId;
			this.emitter = emitter;
		}

		void signal(String name, Map<String, Object> data) {
			if (!waiting.offer(event(name, data))) {
				close(this);
			}
		}

		private void sendAll() {
			try {
				while (true) {
					SseEmitter.SseEventBuilder next = waiting.poll(PING_SECONDS, TimeUnit.SECONDS);
					emitter.send(next == null ? event("ping", Map.of()) : next);
				}
			}
			catch (InterruptedException e) {
				emitter.complete();
			}
			catch (IOException | IllegalStateException e) {
				// The phone is gone.
				close(this);
			}
		}

		private static SseEmitter.SseEventBuilder event(String name, Map<String, Object> data) {
			return SseEmitter.event().name(name).data(data);
		}

	}

}
