package nl.boodschappen.list;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;

abstract class ListApiTest extends ApiTest {

	Api guest(Api owner, String list, String role, String username) {
		return join(owner.post("/api/lists/" + list + "/invitations", Map.of("role", role)).text("path"), username);
	}

	static Map<String, Object> operation(String type, String itemId, Object... fields) {
		Map<String, Object> operation = new HashMap<>(Map.of("id", UUID.randomUUID().toString(), "type", type, "itemId", itemId));
		for (int i = 0; i < fields.length; i += 2) {
			operation.put((String) fields[i], fields[i + 1]);
		}
		return operation;
	}

	static Map<String, Object> addition(String name, Object... fields) {
		Map<String, Object> operation = operation("TOEVOEGEN", UUID.randomUUID().toString(), fields);
		operation.put("roundId", UUID.randomUUID().toString());
		operation.put("name", name);
		return operation;
	}

	static Api.Response send(Api api, String list, Map<String, Object> operation) {
		return api.post("/api/lists/" + list + "/operations", operation);
	}

}
