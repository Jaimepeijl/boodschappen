package nl.boodschappen.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class LoginTest extends ApiTest {

	@Test
	void sessionShowsWhoIsLoggedIn() {
		manager("Jaime");
		Api phone = login("jaime");
		var user = phone.get("/api/session").body().path("user");
		assertThat(user.path("username").asString()).isEqualTo("jaime");
		assertThat(user.path("displayName").asString()).isEqualTo("Jaime");
		assertThat(user.path("household").path("name").asString()).isEqualTo("Familie");
		assertThat(user.path("household").path("role").asString()).isEqualTo("BEHEERDER");
		assertThat(browser().get("/api/session").body().path("user").isNull()).isTrue();
	}

	@Test
	void usernameIgnoresCapitalsAndSpaces() {
		manager("jaime");
		assertThat(browser().post("/api/login", Map.of("username", " JAIME ", "password", PASSWORD)).status()).isEqualTo(204);
	}

	@Test
	void wrongPasswordAndUnknownUserLookTheSame() {
		manager("jaime");
		var wrong = browser().post("/api/login", Map.of("username", "jaime", "password", "verkeerd-wachtwoord"));
		var unknown = browser().post("/api/login", Map.of("username", "niemand", "password", PASSWORD));
		assertThat(wrong.status()).isEqualTo(401);
		assertThat(wrong.text("code")).isEqualTo("WRONG_CREDENTIALS");
		assertThat(unknown.raw().body()).isEqualTo(wrong.raw().body());
		assertThat(unknown.status()).isEqualTo(401);
	}

	@Test
	void incompleteLoginIsRefused() {
		assertThat(browser().post("/api/login", Map.of()).status()).isEqualTo(401);
		assertThat(browser().post("/api/login", Map.of("username", "jaime", "password", "x".repeat(5000))).status()).isEqualTo(401);
	}

	@Test
	void apiNeedsALogin() {
		assertThat(browser().get("/api/lists").status()).isEqualTo(401);
		assertThat(browser().get("/api/household").status()).isEqualTo(401);
	}

	@Test
	void changesNeedTheCsrfToken() {
		Api api = manager("jaime").without("XSRF-TOKEN");
		assertThat(api.post("/api/logout", null).status()).isEqualTo(403);
	}

	/** Browsers fetch these without cookies; a new token would replace the one the app is just using. */
	@Test
	void onlyTheApiGivesTheCsrfToken() {
		for (String path : List.of("/", "/sw.js", "/ngsw-worker.js", "/manifest.webmanifest")) {
			assertThat(browser().without("XSRF-TOKEN").get(path).raw().headers().allValues("Set-Cookie")).as(path).isEmpty();
		}
		assertThat(browser().without("XSRF-TOKEN").get("/api/session").raw().headers().allValues("Set-Cookie"))
			.anyMatch(cookie -> cookie.startsWith("XSRF-TOKEN="));
	}

	@Test
	void logoutEndsTheSession() {
		Api api = manager("jaime");
		assertThat(api.post("/api/logout", null).status()).isEqualTo(204);
		assertThat(api.get("/api/household").status()).isEqualTo(401);
		assertThat(jdbc.sql("select count(*) from spring_session").query(Long.class).single()).isZero();
	}

	@Test
	void loginGetsANewSession() {
		manager("jaime");
		Api phone = login("jaime");
		String before = session(phone);
		phone.post("/api/login", Map.of("username", "jaime", "password", PASSWORD));
		assertThat(session(phone)).isNotEqualTo(before);
	}

	private static String session(Api api) {
		return api.get("/api/session").raw().request().headers().firstValue("Cookie").orElseThrow().replaceAll(".*SESSION=([^;]+).*", "$1");
	}

	@ParameterizedTest
	@ValueSource(strings = { "/", "/lijsten/12", "/ngsw-worker.js", "/api/status", "/actuator/health/readiness" })
	void appOpensWithoutLogin(String path) {
		assertThat(browser().get(path).status()).isEqualTo(200);
	}

	@Test
	void visitorsDoNotGetASession() {
		Api visitor = browser();
		visitor.get("/");
		visitor.get("/api/lists");
		visitor.post("/api/login", Map.of("username", "jaime", "password", "verkeerd-wachtwoord"));
		assertThat(visitor.hasCookie("SESSION")).isFalse();
		assertThat(jdbc.sql("select count(*) from spring_session").query(Long.class).single()).isZero();
	}

	@Test
	void cookieIsSecureThroughTheTunnelAndLastsLong() {
		manager("jaime");
		var response = browser().header("X-Forwarded-Proto", "https")
			.post("/api/login", Map.of("username", "jaime", "password", PASSWORD));
		assertThat(response.raw().headers().allValues("Set-Cookie")).filteredOn(c -> c.startsWith("SESSION")).singleElement()
			.asString().contains("Secure", "HttpOnly", "SameSite=Lax", "Max-Age=34560000");
		assertThat(jdbc.sql("select max(max_inactive_interval) from spring_session").query(Integer.class).single())
			.isEqualTo(90 * 24 * 3600);
	}

	@Test
	void tooManyAttemptsAreSlowedDownPerAddress() {
		manager("jaime");
		Api attacker = browser().header("CF-Connecting-IP", "203.0.113.7");
		for (int i = 0; i < 5; i++) {
			assertThat(attacker.post("/api/login", Map.of("username", "jaime", "password", "gok-nummer-" + i)).status()).isEqualTo(401);
		}
		assertThat(attacker.post("/api/login", Map.of("username", "jaime", "password", PASSWORD)).status()).isEqualTo(429);
		assertThat(login("jaime").get("/api/household").status()).isEqualTo(200);
	}

	@Test
	void guessingAtTheSameTimeDoesNotHelp() throws Exception {
		manager("jaime");
		try (var pool = Executors.newFixedThreadPool(20)) {
			var tasks = IntStream.range(0, 20)
				.<Callable<Integer>>mapToObj(i -> () -> browser().post("/api/login", Map.of("username", "jaime", "password", "gok-nummer-" + i)).status())
				.toList();
			assertThat(pool.invokeAll(tasks).stream().map(f -> f.resultNow()).filter(s -> s == 401)).hasSize(5);
		}
	}

	@Test
	void oneIpv6NetworkCountsAsOneAddress() {
		manager("jaime");
		for (int i = 0; i < 5; i++) {
			browser().header("CF-Connecting-IP", "2001:db8:1:2::" + i).post("/api/login", Map.of("username", "jaime", "password", "gok-nummer-" + i));
		}
		var same = browser().header("CF-Connecting-IP", "2001:db8:1:2:ffff::1").post("/api/login", Map.of("username", "jaime", "password", PASSWORD));
		var other = browser().header("CF-Connecting-IP", "2001:db8:1:3::1").post("/api/login", Map.of("username", "jaime", "password", PASSWORD));
		assertThat(same.status()).isEqualTo(429);
		assertThat(other.status()).isEqualTo(204);
	}

	@Test
	void changingThePasswordEndsOtherSessions() {
		Api laptop = manager("jaime");
		Api phone = login("jaime");
		assertThat(phone.post("/api/account/password", Map.of("current", "fout-wachtwoord", "next", "nieuw-wachtwoord")).text("code"))
			.isEqualTo("CURRENT_PASSWORD_WRONG");
		assertThat(phone.post("/api/account/password", Map.of("current", PASSWORD, "next", "kort")).text("code"))
			.isEqualTo("PASSWORD_INVALID");
		assertThat(phone.post("/api/account/password", Map.of("current", PASSWORD, "next", "nieuw-wachtwoord")).status()).isEqualTo(204);
		assertThat(phone.get("/api/household").status()).isEqualTo(200);
		assertThat(laptop.get("/api/household").status()).isEqualTo(401);
		assertThat(browser().post("/api/login", Map.of("username", "jaime", "password", PASSWORD)).status()).isEqualTo(401);
	}

}
