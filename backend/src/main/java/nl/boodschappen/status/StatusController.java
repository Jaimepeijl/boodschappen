package nl.boodschappen.status;

import java.time.Instant;
import java.time.OffsetDateTime;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class StatusController {

	private final JdbcClient jdbc;

	StatusController(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	@GetMapping("/api/status")
	Status status() {
		Instant installedAt = jdbc.sql("select installed_at from installation")
			.query(OffsetDateTime.class)
			.single()
			.toInstant();
		return new Status(installedAt);
	}

	record Status(Instant installedAt) {
	}

}
