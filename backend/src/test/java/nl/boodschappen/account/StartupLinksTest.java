package nl.boodschappen.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.Test;

class StartupLinksTest extends ApiTest {

	@Test
	void firstLinkMakesTheManagerAndTheHousehold() {
		Api jaime = manager("jaime");
		assertThat(jaime.get("/api/household").text("name")).isEqualTo("Familie");
		assertThat(startupLinks.firstAccountPath()).isEmpty();
	}

	@Test
	void restartReplacesAnUnusedFirstLink() {
		String old = token(startupLinks.firstAccountPath().orElseThrow());
		String current = token(startupLinks.firstAccountPath().orElseThrow());
		assertThat(browser().post("/api/links/" + old + "/accept", account("indringer", "X")).text("code")).isEqualTo("LINK_REVOKED");
		assertThat(browser().post("/api/links/" + current + "/accept", account("jaime", "Familie")).status()).isEqualTo(200);
	}

	@Test
	void lockedOutManagerGetsALinkInTheLog() {
		manager("jaime");
		String token = token(startupLinks.resetPath("Jaime").orElseThrow());
		assertThat(browser().post("/api/links/" + token + "/accept", Map.of("password", "heel-nieuw-wachtwoord")).status()).isEqualTo(200);
		assertThat(startupLinks.resetPath("niemand")).isEmpty();
		assertThat(startupLinks.resetPath("")).isEmpty();
	}

}
