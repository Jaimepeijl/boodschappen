package nl.boodschappen.web;

import static org.assertj.core.api.Assertions.assertThat;

import nl.boodschappen.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class SpaTest {

	@Autowired
	MockMvcTester mvc;

	@Test
	void rootOpensApp() {
		assertThat(mvc.get().uri("/")).hasStatusOk().hasForwardedUrl("/index.html");
	}

	@Test
	void deepLinkOpensAppAndIsNotCached() {
		assertThat(mvc.get().uri("/lijsten/12")).hasStatusOk()
			.hasHeader("Cache-Control", "no-cache")
			.bodyText().contains("testpagina");
	}

	@ParameterizedTest
	@ValueSource(strings = { "/actuator", "/actuator/env", "/oud-ABCD9999.js" })
	void unknownAddressesGive404(String uri) {
		assertThat(mvc.get().uri(uri)).hasStatus(404);
	}

	/** Never the app itself, and without a login it does not even say whether the address exists. */
	@Test
	void unknownApiAddressAsksForALogin() {
		assertThat(mvc.get().uri("/api/bestaat-niet")).hasStatus(401);
	}

	@Test
	void hashedFilesAreCachedForAYear() {
		assertThat(mvc.get().uri("/main-ABCD1234.js"))
			.hasHeader("Cache-Control", "max-age=31536000, public, immutable");
	}

	@Test
	void serviceWorkerIsAlwaysChecked() {
		assertThat(mvc.get().uri("/ngsw-worker.js")).hasHeader("Cache-Control", "no-cache");
	}

}
