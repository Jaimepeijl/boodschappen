package nl.boodschappen.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class CatalogTest extends ApiTest {

	private Api jaime;

	private Api anna;

	private String week;

	private String party;

	@BeforeEach
	void twoLists() {
		jaime = manager("jaime");
		anna = member(jaime, "anna");
		week = createList(jaime, "Week", true);
		party = createList(jaime, "Feest", true);
	}

	@Test
	void changeCountsForAllListsOfTheSameKind() {
		String packing = createGeneralList(jaime);
		String milk = add(jaime, week, "Melk");
		add(jaime, party, "melk");
		add(jaime, party, "Brood");
		add(jaime, packing, "Melk");
		try (var events = anna.events()) {
			var changed = send(jaime, week, operation("WIJZIGEN", milk, "category", "dranken", "icon", "glas"));
			assertThat(changed.body().path("item").path("category").asString()).isEqualTo("dranken");
			assertThat(changed.body().path("item").path("icon").asString()).isEqualTo("glas");
			var first = events.expect("lijst", Duration.ofSeconds(2)).data();
			var second = events.expect("lijst", Duration.ofSeconds(2)).data();
			assertThat(List.of(first.path("id").asString(), second.path("id").asString())).containsExactlyInAnyOrder(week, party);
		}
		assertThat(list(jaime, party).path("revision").asLong()).isEqualTo(3);
		assertThat(item(party, "melk").path("category").asString()).isEqualTo("dranken");
		assertThat(item(party, "melk").path("icon").asString()).isEqualTo("glas");
		assertThat(item(party, "Brood").path("category").isNull()).isTrue();
		assertThat(item(packing, "Melk").path("category").isNull()).isTrue();
		assertThat(list(jaime, packing).path("revision").asLong()).isEqualTo(1);
	}

	@Test
	void choiceIsRememberedForNewItems() {
		send(jaime, week, operation("WIJZIGEN", add(jaime, week, "Melk"), "category", "dranken"));
		send(jaime, week, operation("WIJZIGEN", item(week, "Melk").path("id").asString(), "icon", "glas"));
		assertThat(item(party, add(anna, party, "MELK"), "id").path("category").asString()).isEqualTo("dranken");
		var remembered = anna.get("/api/catalog").body().path("products");
		assertThat(remembered.size()).isEqualTo(1);
		assertThat(remembered.get(0).path("nameKey").asString()).isEqualTo("melk");
		assertThat(remembered.get(0).path("listType").asString()).isEqualTo("BOODSCHAPPEN");
		assertThat(remembered.get(0).path("category").asString()).isEqualTo("dranken");
		assertThat(remembered.get(0).path("icon").asString()).isEqualTo("glas");
	}

	@Test
	void choiceCanBeRemoved() {
		String milk = add(jaime, week, "Melk");
		add(jaime, party, "Melk");
		send(jaime, week, operation("WIJZIGEN", milk, "category", "dranken"));
		assertThat(send(anna, week, operation("WIJZIGEN", milk, "category", "")).body().path("item").path("category").isNull()).isTrue();
		assertThat(item(party, "Melk").path("category").isNull()).isTrue();
		assertThat(jaime.get("/api/catalog").body().path("products").size()).isZero();
	}

	@Test
	void anotherNameGetsItsOwnCategory() {
		send(jaime, week, operation("WIJZIGEN", add(jaime, week, "Melk"), "category", "dranken"));
		String typo = add(jaime, party, "Mlk");
		assertThat(send(jaime, party, operation("WIJZIGEN", typo, "name", "Melk")).body().path("item").path("category").asString()).isEqualTo("dranken");
		assertThat(send(jaime, party, operation("WIJZIGEN", typo, "note", "x")).body().path("item").path("category").asString()).isEqualTo("dranken");
		assertThat(send(jaime, party, operation("WIJZIGEN", typo, "name", "Brood")).body().path("item").path("category").isNull()).isTrue();
	}

	@Test
	void guestChangesOnlyThatItemAndLearnsNothing() {
		String private_ = add(jaime, party, "Wijn");
		send(jaime, party, operation("WIJZIGEN", private_, "category", "dranken"));
		buy(jaime, party, "Taart");
		buy(jaime, week, "Kaas");
		Api guest = guest(jaime, week, "BEWERKEN", "gast");
		String milk = add(guest, week, "Melk");
		add(jaime, party, "Melk");
		send(guest, week, operation("WIJZIGEN", milk, "category", "baby"));
		assertThat(item(week, "Melk").path("category").asString()).isEqualTo("baby");
		assertThat(item(party, "Melk").path("category").isNull()).isTrue();
		send(jaime, week, operation("WIJZIGEN", milk, "icon", "glas"));
		assertThat(item(party, "Melk").path("icon").asString()).isEqualTo("glas");
		assertThat(item(party, "Melk").path("category").isNull()).isTrue();
		JsonNode catalog = guest.get("/api/catalog").body();
		assertThat(catalog.path("products").size()).isZero();
		assertThat(catalog.path("categories").size()).isZero();
		assertThat(catalog.path("bought").findValuesAsString("name")).containsExactly("Kaas");
		assertThat(list(guest, week).path("ownHousehold").asBoolean(true)).isFalse();
		assertThat(guest.get("/api/lists").body().get(0).path("ownHousehold").asBoolean(true)).isFalse();
		assertThat(list(anna, week).path("ownHousehold").asBoolean()).isTrue();
		assertThat(anna.get("/api/lists").body().get(0).path("ownHousehold").asBoolean()).isTrue();
	}

	@Test
	void memberOfAnotherHouseholdIsAGuestToo() {
		Api buur = otherManager("buur");
		String path = jaime.post("/api/lists/" + week + "/invitations", Map.of("role", "BEWERKEN")).text("path");
		buur.post("/api/links/" + token(path) + "/accept", null);
		send(buur, week, operation("WIJZIGEN", add(buur, week, "Melk"), "category", "baby"));
		assertThat(buur.get("/api/catalog").body().path("products").size()).isZero();
		assertThat(jaime.get("/api/catalog").body().path("products").size()).isZero();
	}

	@Test
	void countsWhatWasBoughtOnVisibleLists() {
		String secret = createList(jaime, "Verrassing", false);
		buy(jaime, secret, "Cadeau");
		buy(jaime, week, "melk");
		buy(anna, party, "Brood");
		buy(anna, party, "Melk");
		var undone = addition("Kaas");
		send(jaime, week, undone);
		send(jaime, week, operation("AFVINKEN", (String) undone.get("itemId"), "roundId", undone.get("roundId")));
		send(jaime, week, operation("TERUGZETTEN", (String) undone.get("itemId"), "roundId", undone.get("roundId")));
		buy(jaime, week, "Oud");
		jdbc.sql("update purchase set bought_at = now() - interval '400 days' where product_name = 'Oud'").update();
		JsonNode bought = anna.get("/api/catalog").body().path("bought");
		assertThat(bought.findValuesAsString("name")).containsExactly("Melk", "Brood");
		assertThat(bought.get(0).path("count").asInt()).isEqualTo(2);
		assertThat(bought.get(0).path("listType").asString()).isEqualTo("BOODSCHAPPEN");
		assertThat(jaime.get("/api/catalog").body().path("bought").findValuesAsString("name")).contains("Cadeau");
	}

	@Test
	void householdChangesItsCategories() {
		String packing = createGeneralList(jaime);
		String clothes = UUID.randomUUID().toString();
		assertThat(put(anna, clothes, "ALGEMEEN", " Kleding ", "shirt")).isEqualTo(204);
		assertThat(put(jaime, "zuivel-eieren", "BOODSCHAPPEN", "Koeling", null)).isEqualTo(204);
		JsonNode categories = list(jaime, packing).path("categories");
		assertThat(categories.size()).isEqualTo(1);
		assertThat(categories.get(0).path("id").asString()).isEqualTo(clothes);
		assertThat(categories.get(0).path("name").asString()).isEqualTo("Kleding");
		assertThat(categories.get(0).path("icon").asString()).isEqualTo("shirt");
		assertThat(list(jaime, packing).path("revision").asLong()).isEqualTo(1);
		assertThat(list(jaime, week).path("categories").findValuesAsString("name")).containsExactly("Koeling");
		assertThat(jaime.get("/api/catalog").body().path("categories").size()).isEqualTo(2);

		add(jaime, packing, "Trui");
		send(jaime, packing, operation("WIJZIGEN", item(packing, "Trui").path("id").asString(), "category", clothes));
		assertThat(jaime.delete("/api/catalog/categories/" + clothes).status()).isEqualTo(204);
		assertThat(list(jaime, packing).path("categories").size()).isZero();
		assertThat(item(packing, "Trui").path("id").isMissingNode()).isFalse();
	}

	@Test
	void categoriesBelongToOneHousehold() {
		String clothes = UUID.randomUUID().toString();
		put(jaime, clothes, "ALGEMEEN", "Kleding", null);
		Api buur = otherManager("buur");
		assertThat(buur.delete("/api/catalog/categories/" + clothes).status()).isEqualTo(404);
		put(buur, clothes, "ALGEMEEN", "Van de buren", null);
		assertThat(jaime.get("/api/catalog").body().path("categories").findValuesAsString("name")).containsExactly("Kleding");
		Api guest = guest(jaime, week, "BEWERKEN", "gast");
		assertThat(put(guest, clothes, "ALGEMEEN", "Gast", null)).isEqualTo(404);
		assertThat(put(browser(), clothes, "ALGEMEEN", "Niemand", null)).isEqualTo(401);
		assertThat(browser().get("/api/catalog").status()).isEqualTo(401);
	}

	@Test
	void householdChoosesTheUsualOrder() {
		String packing = createGeneralList(jaime);
		Api guest = guest(jaime, week, "BEKIJKEN", "gast");
		Api buur = otherManager("buur");
		assertThat(jaime.get("/api/catalog").body().path("orders").size()).isZero();
		assertThat(list(jaime, week).path("categoryOrder").size()).isZero();
		assertThat(order(jaime, "BOODSCHAPPEN", List.of("dranken"))).isEqualTo(204);
		assertThat(order(anna, "BOODSCHAPPEN", List.of("overig", "bakkerij"))).isEqualTo(204);
		assertThat(jaime.get("/api/catalog").body().path("orders").toString()).isEqualTo("{\"BOODSCHAPPEN\":[\"overig\",\"bakkerij\"]}");
		for (Api api : List.of(anna, guest)) {
			assertThat(list(api, week).path("categoryOrder").toString()).isEqualTo("[\"overig\",\"bakkerij\"]");
			assertThat(list(api, week).path("revision").asLong()).isEqualTo(2);
		}
		assertThat(list(jaime, packing).path("categoryOrder").size()).isZero();
		assertThat(list(jaime, packing).path("revision").asLong()).isZero();

		assertThat(buur.get("/api/catalog").body().path("orders").size()).isZero();
		assertThat(order(guest, "BOODSCHAPPEN", List.of("baby"))).isEqualTo(404);
		assertThat(order(browser(), "BOODSCHAPPEN", List.of("baby"))).isEqualTo(401);
		assertThat(order(jaime, "ONZIN", List.of("baby"))).isEqualTo(400);
		for (List<String> wrong : List.of(List.of("baby", "baby"), List.of("Baby"), List.of(""))) {
			assertThat(order(jaime, "BOODSCHAPPEN", wrong)).isEqualTo(400);
		}
		assertThat(order(jaime, "BOODSCHAPPEN", null)).isEqualTo(400);
	}

	@Test
	void refusesInvalidCategories() {
		String clothes = UUID.randomUUID().toString();
		put(jaime, clothes, "ALGEMEEN", "Kleding", null);
		assertThat(put(jaime, clothes, "ALGEMEEN", "KLEDING", null)).isEqualTo(204);
		assertThat(put(jaime, UUID.randomUUID().toString(), "ALGEMEEN", "kleding", null)).isEqualTo(409);
		assertThat(put(jaime, clothes, "ALGEMEEN", " ", null)).isEqualTo(400);
		assertThat(put(jaime, clothes, "ALGEMEEN", "x".repeat(41), null)).isEqualTo(400);
		assertThat(put(jaime, clothes, "ALGEMEEN", "Kleding", "<svg>")).isEqualTo(400);
		assertThat(put(jaime, "Zuivel", "BOODSCHAPPEN", "Koeling", null)).isEqualTo(400);
		assertThat(put(jaime, clothes, "ONZIN", "Kleding", null)).isEqualTo(400);
	}

	/** The changes touch each other's lists, so a wrong order of locks would end in a deadlock. */
	@Test
	void simultaneousChangesOnSeveralListsAllArrive() throws Exception {
		String weekMilk = add(jaime, week, "Melk");
		String partyMilk = add(jaime, party, "Melk");
		int each = 50;
		List<Callable<Integer>> people = new ArrayList<>();
		people.add(() -> repeat(each, i -> send(jaime, week, operation("WIJZIGEN", weekMilk, "category", "week" + i))));
		people.add(() -> repeat(each, i -> send(anna, party, operation("WIJZIGEN", partyMilk, "category", "feest" + i))));
		people.add(() -> repeat(each, i -> send(login1, week, addition("Week " + i))));
		people.add(() -> repeat(each, i -> send(login2, party, addition("Feest " + i))));
		login1 = login("jaime");
		login2 = login("anna");
		try (var pool = Executors.newFixedThreadPool(4)) {
			for (Future<Integer> person : pool.invokeAll(people, 20, TimeUnit.SECONDS)) {
				assertThat(person.isCancelled()).isFalse();
				assertThat(person.get()).isEqualTo(each);
			}
		}
		for (String list : List.of(week, party)) {
			assertThat(list(jaime, list).path("revision").asLong()).isEqualTo(1 + 3 * each);
			assertThat(list(jaime, list).path("items").size()).isEqualTo(1 + each);
		}
		assertThat(item(week, "Melk").path("category")).isEqualTo(item(party, "Melk").path("category"));
	}

	private Api login1;

	private Api login2;

	private static int repeat(int times, java.util.function.IntFunction<Api.Response> action) {
		int succeeded = 0;
		for (int i = 0; i < times; i++) {
			succeeded += action.apply(i).status() == 200 ? 1 : 0;
		}
		return succeeded;
	}

	private static int order(Api api, String type, List<String> order) {
		var body = new java.util.HashMap<String, Object>(Map.of("listType", type));
		body.put("categoryOrder", order);
		return api.send("PUT", "/api/catalog/order", body).status();
	}

	private static int put(Api api, String id, String type, String name, String icon) {
		var body = new java.util.HashMap<String, Object>(Map.of("listType", type, "name", name));
		body.put("icon", icon);
		return api.send("PUT", "/api/catalog/categories/" + id, body).status();
	}

	private static String add(Api api, String list, String name) {
		var added = send(api, list, addition(name));
		assertThat(added.status()).isEqualTo(200);
		return added.body().path("item").path("id").asString();
	}

	private static JsonNode list(Api api, String list) {
		return api.get("/api/lists/" + list).body();
	}

	private JsonNode item(String list, String name) {
		return item(list, name, "name");
	}

	private JsonNode item(String list, String value, String field) {
		for (JsonNode item : list(jaime, list).path("items")) {
			if (item.path(field).asString().equals(value)) {
				return item;
			}
		}
		throw new AssertionError(value + " staat niet op de lijst");
	}

}
