package nl.boodschappen.status;

import java.time.Instant;
import java.time.OffsetDateTime;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class StatusController {

	private final JdbcClient jdbc;

	private final String version;

	StatusController(JdbcClient jdbc, @Value("${app.version}") String version) {
		this.jdbc = jdbc;
		this.version = version;
	}

	@GetMapping("/api/status")
	Status status() {
		Instant installedAt = jdbc.sql("select installed_at from installation")
			.query(OffsetDateTime.class)
			.single()
			.toInstant();
		return new Status(version, installedAt);
	}

	record Status(String version, Instant installedAt) {
	}

}
