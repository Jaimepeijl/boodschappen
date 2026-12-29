package nl.boodschappen.status;

import static org.assertj.core.api.Assertions.assertThat;

import nl.boodschappen.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class StatusTest {

	@Autowired
	MockMvcTester mvc;

	@Test
	void statusShowsVersionAndInstallationDate() {
		assertThat(mvc.get().uri("/api/status")).hasStatusOk().bodyJson()
			.extractingPath("$.version").isEqualTo("dev");
		assertThat(mvc.get().uri("/api/status")).bodyJson()
			.extractingPath("$.installedAt").asString().isNotBlank();
	}

	@Test
	void readinessIncludesDatabase() {
		assertThat(mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
	}

}
