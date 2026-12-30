package nl.boodschappen.live;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import nl.boodschappen.EventStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@ExtendWith(OutputCaptureExtension.class)
class LiveTest extends ApiTest {

	private static final Duration FAST = Duration.ofSeconds(2);

	@Autowired
	private LiveConnections connections;

	private final List<EventStream> open = new ArrayList<>();

	@AfterEach
	void close() {
		open.forEach(EventStream::close);
		connections.closeAll();
	}

	@Test
	void needsALogin() {
		assertThat(browser().get("/api/events").status()).isEqualTo(401);
	}

	@Test
	void saysAtOnceThatItIsConnected() {
		EventStream events = manager("jaime").events();
		open.add(events);
		events.expect("verbonden", Duration.ofSeconds(1));
		assertThat(events.header("Content-Type")).startsWith("text/event-stream");
		assertThat(events.header("Cache-Control")).contains("no-cache");
	}

	@Test
	void changeByAnnaReachesJaime() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String list = createList(jaime, "Week", true);
		EventStream events = listen(jaime);
		send(anna, list, addition("Melk"));
		var data = events.expect("lijst", FAST).data();
		assertThat(data.path("id").asString()).isEqualTo(list);
		assertThat(data.path("revision").asLong()).isEqualTo(1);
	}

	@Test
	void onlyPeopleWithAccessHearAboutAList() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String secret = createList(jaime, "Verrassing", false);
		Api guest = guest(jaime, secret, "BEKIJKEN", "gast");
		EventStream annaHears = listen(anna);
		EventStream guestHears = listen(guest);
		send(jaime, secret, addition("Melk"));
		guestHears.expect("lijst", FAST);
		assertThat(annaHears.names()).isEmpty();
		jaime.delete("/api/lists/" + secret + "/members/" + id(guest));
		guestHears.expect("lijsten", FAST);
		send(jaime, secret, addition("Melk"));
		assertThat(guestHears.names()).isEmpty();
	}

	@Test
	void nothingChangedMeansNoSignal() {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Week", true);
		var milk = addition("Melk");
		send(jaime, list, milk);
		EventStream events = listen(jaime);
		assertThat(send(jaime, list, milk).status()).isEqualTo(200);
		assertThat(send(jaime, list, operation("VERWIJDEREN", UUID.randomUUID().toString())).status()).isEqualTo(404);
		assertThat(events.names()).isEmpty();
	}

	@Test
	void changesInListsAndAccessReachEveryone() {
		Api jaime = manager("jaime");
		EventStream events = listen(jaime);
		Api anna = member(jaime, "anna");
		events.expect("lijsten", FAST);
		String list = createList(jaime, "Week", true);
		events.expect("lijsten", FAST);
		jaime.patch("/api/lists/" + list, Map.of("name", "Weekend"));
		events.expect("lijsten", FAST);
		jaime.patch("/api/lists/" + list, Map.of("sharedWithHousehold", false));
		events.expect("lijsten", FAST);
		Api guest = guest(jaime, list, "BEKIJKEN", "gast");
		events.expect("lijsten", FAST);
		jaime.patch("/api/lists/" + list + "/members/" + id(guest), Map.of("role", "BEWERKEN"));
		events.expect("lijsten", FAST);
		jaime.delete("/api/household/members/" + id(anna));
		events.expect("lijsten", FAST);
		jaime.delete("/api/lists/" + list);
		events.expect("lijsten", FAST);
		assertThat(events.names()).isEmpty();
	}

	@Test
	void onlyTheHouseholdHearsAboutTheBaby() {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		EventStream annaHears = listen(anna);
		EventStream neighbourHears = listen(otherManager("buur"));
		jaime.send("PUT", "/api/baby", Map.of("name", "Emma", "enabled", true));
		annaHears.expect("lijsten", FAST);
		neighbourHears.expect("lijsten", FAST);
		String entry = "/api/baby/" + jaime.get("/api/baby").body().path("baby").path("id").asString() + "/entries/" + UUID.randomUUID();
		var nappy = Map.of("type", "LUIER", "detail", "NAT", "startedAt", Instant.now().toString());
		jaime.send("PUT", entry, nappy);
		assertThat(annaHears.expect("baby", FAST).data().size()).isZero();
		jaime.patch(entry, Map.of("detail", "VIES"));
		annaHears.expect("baby", FAST);
		jaime.send("PUT", entry, nappy);
		jaime.patch(entry, Map.of("detail", "VIES"));
		assertThat(annaHears.names()).isEmpty();
		assertThat(neighbourHears.names()).isEmpty();
	}

	@Test
	void stalledPhoneDelaysNobody() throws Exception {
		Api jaime = manager("jaime");
		Api anna = member(jaime, "anna");
		String list = createList(jaime, "Week", true);
		CountDownLatch stalled = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);
		connections.add(UUID.fromString(id(anna)), new SseEmitter() {
			@Override
			public void send(SseEventBuilder builder) {
				stalled.countDown();
				try {
					release.await();
				}
				catch (InterruptedException e) {
					Thread.currentThread().interrupt();
				}
			}
		});
		stalled.await();
		EventStream events = listen(jaime);
		Instant start = Instant.now();
		send(jaime, list, addition("Melk"));
		assertThat(Duration.between(start, Instant.now())).isLessThan(Duration.ofSeconds(1));
		events.expect("lijst", FAST);
		release.countDown();
	}

	@Test
	void eleventhConnectionClosesTheOldest() {
		Api jaime = manager("jaime");
		EventStream oldest = listen(jaime);
		EventStream second = listen(jaime);
		for (int i = 0; i < 9; i++) {
			listen(jaime);
		}
		oldest.expectEnd(FAST);
		assertThat(second.names()).isEmpty();
	}

	@Test
	void closedConnectionsLeaveNoErrorsInTheLog(CapturedOutput output) {
		Api jaime = manager("jaime");
		String list = createList(jaime, "Week", true);
		EventStream gone = listen(jaime);
		EventStream closedByServer = listen(jaime);
		gone.close();
		for (int i = 0; i < 5; i++) {
			send(jaime, list, addition("Melk"));
			closedByServer.expect("lijst", FAST);
		}
		connections.closeAll();
		closedByServer.expectEnd(FAST);
		closedByServer.names();
		assertThat(output.getAll()).doesNotContain("\tat ").doesNotContain("ERROR");
	}

	private EventStream listen(Api api) {
		EventStream events = api.events();
		open.add(events);
		events.expect("verbonden", FAST);
		return events;
	}

}
