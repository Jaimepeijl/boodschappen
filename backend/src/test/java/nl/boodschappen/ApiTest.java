package nl.boodschappen;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import nl.boodschappen.account.LoginLimiter;
import nl.boodschappen.account.StartupLinks;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Tests the real server over HTTP, starting each test with an empty database. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public abstract class ApiTest {

	protected static final String PASSWORD = "lang-genoeg-1";

	@LocalServerPort
	int port;

	@Autowired
	protected JdbcClient jdbc;

	@Autowired
	protected StartupLinks startupLinks;

	@Autowired
	LoginLimiter limiter;

	@BeforeEach
	void empty() {
		limiter.clear();
		jdbc.sql("truncate app_user, household, spring_session cascade").update();
	}

	protected Api browser() {
		return new Api(port);
	}

	/** The manager of a new household, logged in. Only the first one uses the real first-account link. */
	protected Api manager(String username) {
		String path = startupLinks.firstAccountPath().orElseThrow();
		Api api = browser();
		assertThat(api.post("/api/links/" + token(path) + "/accept", account(username, "Familie")).status()).isEqualTo(200);
		return api;
	}

	/** A manager of a separate household, which the app itself cannot create yet. */
	protected Api otherManager(String username) {
		UUID household = UUID.randomUUID();
		UUID user = UUID.randomUUID();
		jdbc.sql("insert into household (id, name) values (?, 'Buren')").param(household).update();
		String hash = jdbc.sql("select password_hash from app_user limit 1").query(String.class).single();
		jdbc.sql("insert into app_user (id, username, display_name, password_hash) values (?, ?, ?, ?)")
			.params(user, username, username, hash).update();
		jdbc.sql("insert into household_member (user_id, household_id, role) values (?, ?, 'BEHEERDER')")
			.params(user, household).update();
		return login(username);
	}

	protected Api member(Api manager, String username) {
		return join(manager.post("/api/household/invitations", null).text("path"), username);
	}

	protected Api join(String path, String username) {
		Api api = browser();
		assertThat(api.post("/api/links/" + token(path) + "/accept", account(username, null)).status()).isEqualTo(200);
		return api;
	}

	protected Api login(String username) {
		Api api = browser();
		assertThat(api.post("/api/login", Map.of("username", username, "password", PASSWORD)).status()).isEqualTo(204);
		return api;
	}

	protected static Map<String, String> account(String username, String household) {
		return household == null ? Map.of("username", username, "displayName", username, "password", PASSWORD)
				: Map.of("username", username, "displayName", username, "password", PASSWORD, "householdName", household);
	}

	protected static String createList(Api api, String name, boolean shared) {
		var response = api.post("/api/lists", Map.of("name", name, "type", "BOODSCHAPPEN", "sharedWithHousehold", shared));
		assertThat(response.status()).isEqualTo(201);
		return response.text("id");
	}

	protected static String createGeneralList(Api api) {
		return api.post("/api/lists", Map.of("name", "Inpakken", "type", "ALGEMEEN", "sharedWithHousehold", true)).text("id");
	}

	protected static String createStore(Api api, String name) {
		String id = UUID.randomUUID().toString();
		assertThat(api.send("PUT", "/api/stores/" + id, Map.of("name", name)).status()).isEqualTo(204);
		return id;
	}

	protected Api guest(Api owner, String list, String role, String username) {
		return join(owner.post("/api/lists/" + list + "/invitations", Map.of("role", role)).text("path"), username);
	}

	protected static Map<String, Object> operation(String type, String itemId, Object... fields) {
		Map<String, Object> operation = new HashMap<>(Map.of("id", UUID.randomUUID().toString(), "type", type, "itemId", itemId));
		for (int i = 0; i < fields.length; i += 2) {
			operation.put((String) fields[i], fields[i + 1]);
		}
		return operation;
	}

	protected static Map<String, Object> addition(String name, Object... fields) {
		Map<String, Object> operation = operation("TOEVOEGEN", UUID.randomUUID().toString(), fields);
		operation.put("roundId", UUID.randomUUID().toString());
		operation.put("name", name);
		return operation;
	}

	protected static Api.Response send(Api api, String list, Map<String, Object> operation) {
		return api.post("/api/lists/" + list + "/operations", operation);
	}

	/** Adds a product and checks it off. */
	protected static Api.Response buy(Api api, String list, String name, Object... fields) {
		var item = send(api, list, addition(name)).body().path("item");
		Map<String, Object> checked = operation("AFVINKEN", item.path("id").asString(), fields);
		checked.put("roundId", item.path("roundId").asString());
		return send(api, list, checked);
	}

	protected static String token(String path) {
		assertThat(path).startsWith("/welkom/");
		return path.substring("/welkom/".length());
	}

	protected static String id(Api api) {
		return api.get("/api/session").body().path("user").path("id").asString();
	}

}
