package nl.boodschappen.live;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import nl.boodschappen.Api;
import nl.boodschappen.BoodschappenApplication;
import nl.boodschappen.TestcontainersConfiguration;
import nl.boodschappen.account.StartupLinks;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;

class LiveShutdownTest {

	/** Otherwise every update of the server would wait 30 seconds for the phones. */
	@Test
	void stopsQuicklyWithAnOpenConnection() {
		var application = new SpringApplicationBuilder(BoodschappenApplication.class, TestcontainersConfiguration.class)
			.run("--server.port=0");
		try {
			Api jaime = new Api(application.getEnvironment().getRequiredProperty("local.server.port", Integer.class));
			String path = application.getBean(StartupLinks.class).firstAccountPath().orElseThrow();
			jaime.post("/api/links/" + path.substring("/welkom/".length()) + "/accept",
					Map.of("username", "jaime", "displayName", "Jaime", "password", "lang-genoeg-1", "householdName", "Familie"));
			try (var events = jaime.events()) {
				events.expect("verbonden", Duration.ofSeconds(2));
				Instant start = Instant.now();
				application.close();
				assertThat(Duration.between(start, Instant.now())).isLessThan(Duration.ofSeconds(5));
			}
		}
		finally {
			application.close();
		}
	}

}
