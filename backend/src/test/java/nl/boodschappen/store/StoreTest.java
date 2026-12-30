package nl.boodschappen.store;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class StoreTest extends ApiTest {

	private Api jaime;

	private Api anna;

	private String week;

	private String village;

	@BeforeEach
	void oneStore() {
		jaime = manager("jaime");
		anna = member(jaime, "anna");
		week = createList(jaime, "Week", true);
		village = createStore(jaime, "Dorpsstraat");
	}

	@Test
	void memberAddsRenamesAndOrdersAStore() {
		assertThat(put(anna, village, Map.of("name", " Dorp ", "categoryOrder", List.of("overig", "dranken"))).status()).isEqualTo(204);
		JsonNode store = stores(jaime).get(0);
		assertThat(store.path("id").asString()).isEqualTo(village);
		assertThat(store.path("name").asString()).isEqualTo("Dorp");
		assertThat(texts(store.path("categoryOrder"))).containsExactly("overig", "dranken");
	}

	@Test
	void aMissingFieldStaysAsItIs() {
		put(jaime, village, Map.of("categoryOrder", List.of("dranken")));
		put(jaime, village, Map.of("name", "Dorp"));
		assertThat(texts(stores(jaime).get(0).path("categoryOrder"))).containsExactly("dranken");
		put(anna, village, Map.of("categoryOrder", List.of("baby")));
		assertThat(stores(jaime).get(0).path("name").asString()).isEqualTo("Dorp");
	}

	@Test
	void storesAreSortedByName() {
		createStore(jaime, "albert");
		createStore(jaime, "Zuid");
		assertThat(stores(anna).findValuesAsString("name")).containsExactly("albert", "Dorpsstraat", "Zuid");
	}

	@Test
	void sameNameIsRefusedButFreeAfterDeleting() {
		String other = UUID.randomUUID().toString();
		assertThat(put(jaime, other, Map.of("name", "DORPSSTRAAT")).text("code")).isEqualTo("STORE_EXISTS");
		assertThat(put(jaime, village, Map.of("name", "DORPSSTRAAT")).status()).isEqualTo(204);
		assertThat(jaime.delete("/api/stores/" + village).status()).isEqualTo(204);
		assertThat(stores(jaime).size()).isZero();
		assertThat(put(jaime, other, Map.of("name", "Dorpsstraat")).status()).isEqualTo(204);
	}

	@Test
	void refusesInvalidInput() {
		String other = UUID.randomUUID().toString();
		assertThat(put(jaime, other, Map.of()).text("code")).isEqualTo("STORE_NAME_INVALID");
		assertThat(put(jaime, other, Map.of("name", " ")).text("code")).isEqualTo("STORE_NAME_INVALID");
		assertThat(put(jaime, village, Map.of("name", "")).text("code")).isEqualTo("STORE_NAME_INVALID");
		assertThat(put(jaime, village, Map.of("name", "x".repeat(41))).text("code")).isEqualTo("STORE_NAME_INVALID");
		var tooMany = IntStream.range(0, 51).mapToObj(i -> "c" + i).toList();
		for (List<String> wrong : List.of(List.of("Zuivel & eieren"), List.of(""), List.of("baby", "baby"), tooMany)) {
			assertThat(put(jaime, village, Map.of("categoryOrder", wrong)).text("code")).isEqualTo("CATEGORY_INVALID");
		}
		assertThat(put(jaime, village, Map.of("categoryOrder", tooMany.subList(0, 50))).status()).isEqualTo(204);
	}

	@Test
	void otherHouseholdsAndGuestsGet404OnEveryAction() {
		Api guest = guest(jaime, week, "BEWERKEN", "gast");
		for (Api other : List.of(otherManager("buur"), guest)) {
			assertThat(put(other, village, Map.of("name", "Van mij")).status()).isEqualTo(404);
			assertThat(other.delete("/api/stores/" + village).status()).isEqualTo(404);
			assertThat(putCategory(other, "dranken", "Drank")).isEqualTo(404);
			assertThat(other.delete("/api/stores/" + village + "/categories/dranken").status()).isEqualTo(404);
			assertThat(stores(other).size()).isZero();
		}
		assertThat(put(browser(), village, Map.of("name", "Niemand")).status()).isEqualTo(401);
		assertThat(stores(jaime).get(0).path("name").asString()).isEqualTo("Dorpsstraat");
	}

	@Test
	void aDeletedStoreCannotBeChanged() {
		jaime.delete("/api/stores/" + village);
		assertThat(put(jaime, village, Map.of("name", "Terug")).status()).isEqualTo(404);
		assertThat(jaime.delete("/api/stores/" + village).status()).isEqualTo(404);
		assertThat(putCategory(jaime, "dranken", "Drank")).isEqualTo(404);
	}

	@Test
	void aCategoryCanHaveAnotherNameInOneStore() {
		assertThat(putCategory(anna, "dranken", " Slijterij ")).isEqualTo(204);
		JsonNode category = stores(jaime).get(0).path("categories").get(0);
		assertThat(category.path("id").asString()).isEqualTo("dranken");
		assertThat(category.path("name").asString()).isEqualTo("Slijterij");
		assertThat(category.path("icon").asString()).isEqualTo("wine");
		assertThat(jaime.get("/api/catalog").body().path("categories").size()).isZero();
		assertThat(jaime.delete("/api/stores/" + village + "/categories/dranken").status()).isEqualTo(204);
		assertThat(stores(jaime).get(0).path("categories").size()).isZero();
		assertThat(putCategory(jaime, "dranken", " ")).isEqualTo(400);
	}

	@Test
	void aStoreChoiceLeavesTheGeneralChoiceAlone() {
		String party = createList(jaime, "Feest", true);
		send(jaime, party, addition("Melk"));
		String milk = add("Melk");
		change(jaime, milk, "category", "zuivel-eieren", "icon", "glas");
		var changed = change(jaime, milk, "category", "dranken", "storeId", village);
		assertThat(changed.status()).isEqualTo(200);
		assertThat(changed.body().path("item").path("category").asString()).isEqualTo("zuivel-eieren");
		assertThat(product().path("nameKey").asString()).isEqualTo("melk");
		assertThat(product().path("category").asString()).isEqualTo("dranken");
		assertThat(product().path("icon").isNull()).isTrue();
		change(anna, milk, "icon", "pak", "storeId", village);
		assertThat(product().path("category").asString()).isEqualTo("dranken");
		assertThat(product().path("icon").asString()).isEqualTo("pak");

		change(jaime, milk, "category", "ontbijt-beleg");
		assertThat(product().path("category").asString()).isEqualTo("dranken");
		JsonNode general = jaime.get("/api/catalog").body().path("products");
		assertThat(general.get(0).path("category").asString()).isEqualTo("ontbijt-beleg");
		assertThat(general.get(0).path("icon").asString()).isEqualTo("glas");
		assertThat(jaime.get("/api/lists/" + party).body().path("items").get(0).path("category").asString()).isEqualTo("ontbijt-beleg");
	}

	@Test
	void otherFieldsStillApplyNextToAStoreChoice() {
		var changed = change(jaime, add("Melk"), "category", "dranken", "note", "Bio", "storeId", village);
		assertThat(changed.body().path("item").path("note").asString()).isEqualTo("Bio");
		assertThat(changed.body().path("item").path("category").isNull()).isTrue();
	}

	@Test
	void emptyChoiceRemovesTheException() {
		String milk = add("Melk");
		change(jaime, milk, "category", "dranken", "icon", "glas", "storeId", village);
		change(jaime, milk, "category", "", "storeId", village);
		assertThat(product().path("category").isNull()).isTrue();
		assertThat(product().path("icon").asString()).isEqualTo("glas");
		change(jaime, milk, "icon", "", "storeId", village);
		assertThat(stores(jaime).get(0).path("products").size()).isZero();
	}

	@Test
	void aStoreChoiceIsRefusedWithoutAUsableStore() {
		String milk = add("Melk");
		Api guest = guest(jaime, week, "BEWERKEN", "gast");
		assertThat(change(guest, milk, "category", "dranken", "storeId", village).text("code")).isEqualTo("STORE_DELETED");
		assertThat(change(jaime, milk, "category", "dranken", "storeId", UUID.randomUUID().toString()).text("code")).isEqualTo("STORE_DELETED");
		String packing = createGeneralList(jaime);
		String towel = send(jaime, packing, addition("Handdoek")).body().path("item").path("id").asString();
		assertThat(send(jaime, packing, operation("WIJZIGEN", towel, "category", "dranken", "storeId", village)).text("code"))
			.isEqualTo("STORE_DELETED");
		jaime.delete("/api/stores/" + village);
		assertThat(change(jaime, milk, "category", "dranken", "storeId", village).text("code")).isEqualTo("STORE_DELETED");
		assertThat(jdbc.sql("select count(*) from store_product_setting").query(Long.class).single()).isZero();
	}

	@Test
	void purchaseKeepsTheStoreAsItWas() {
		buy(jaime, "Melk", village);
		put(jaime, village, Map.of("name", "Dorp"));
		assertThat(purchase("Melk")).containsEntry("store_name", "Dorpsstraat").containsEntry("store_id", UUID.fromString(village));
		UUID household = jdbc.sql("select id from household").query(UUID.class).single();
		assertThat(purchase("Melk")).containsEntry("household_id", household);
	}

	/** Someone was offline in the shop while the store was deleted at home. */
	@Test
	void checkingOffWithADeletedStoreWorks() {
		jaime.delete("/api/stores/" + village);
		assertThat(buy(anna, "Melk", village).status()).isEqualTo(200);
		assertThat(purchase("Melk")).containsEntry("store_name", "Dorpsstraat").containsEntry("store_id", UUID.fromString(village));
	}

	@Test
	void aForeignOrUnknownStoreIsSavedAsUnknown() {
		String theirs = createStore(otherManager("buur"), "Van de buren");
		assertThat(buy(jaime, "Melk", theirs).status()).isEqualTo(200);
		assertThat(buy(jaime, "Brood", UUID.randomUUID().toString()).status()).isEqualTo(200);
		assertThat(buy(jaime, "Kaas", null).status()).isEqualTo(200);
		for (String product : List.of("Melk", "Brood", "Kaas")) {
			assertThat(purchase(product)).containsEntry("store_id", null).containsEntry("store_name", null);
		}
	}

	@Test
	void checkingOffAgainElsewhereCountsForTheOtherStore() {
		String south = createStore(jaime, "Zuid");
		var item = buy(jaime, "Melk", village).body().path("item");
		String id = item.path("id").asString();
		String round = item.path("roundId").asString();
		send(jaime, week, operation("TERUGZETTEN", id, "roundId", round));
		send(jaime, week, operation("AFVINKEN", id, "roundId", round, "storeId", south));
		assertThat(purchase("Melk")).containsEntry("store_name", "Zuid").containsEntry("store_id", UUID.fromString(south));
	}

	@Test
	void theHouseholdHearsAboutStores() {
		String milk = add("Melk");
		try (var events = anna.events()) {
			Duration fast = Duration.ofSeconds(2);
			put(jaime, village, Map.of("name", "Dorp"));
			events.expect("lijsten", fast);
			change(jaime, milk, "category", "dranken", "storeId", village);
			events.expect("lijsten", fast);
			putCategory(jaime, "dranken", "Drank");
			events.expect("lijsten", fast);
			jaime.delete("/api/stores/" + village);
			events.expect("lijsten", fast);
		}
	}

	/** Every phone asks for the stores at the same moment, for example after a change. */
	@Test
	void manyPhonesCanReadTheStoresAtOnce() throws Exception {
		createStore(jaime, "Zuid");
		Callable<Integer> read = () -> jaime.get("/api/catalog").status();
		try (var pool = Executors.newFixedThreadPool(40)) {
			for (var answer : pool.invokeAll(Collections.nCopies(200, read), 20, TimeUnit.SECONDS)) {
				assertThat(answer.isCancelled()).isFalse();
				assertThat(answer.get()).isEqualTo(200);
			}
		}
	}

	private static Api.Response put(Api api, String id, Map<String, Object> store) {
		return api.send("PUT", "/api/stores/" + id, store);
	}

	private int putCategory(Api api, String category, String name) {
		return api.send("PUT", "/api/stores/" + village + "/categories/" + category, Map.of("name", name, "icon", "wine")).status();
	}

	private static JsonNode stores(Api api) {
		return api.get("/api/catalog").body().path("stores");
	}

	private JsonNode product() {
		return stores(jaime).get(0).path("products").get(0);
	}

	private String add(String name) {
		return send(jaime, week, addition(name)).body().path("item").path("id").asString();
	}

	private Api.Response change(Api api, String item, Object... fields) {
		return send(api, week, operation("WIJZIGEN", item, fields));
	}

	private Api.Response buy(Api api, String name, String store) {
		return buy(api, week, name, "storeId", store);
	}

	private Map<String, Object> purchase(String product) {
		return jdbc.sql("select * from purchase where product_name = ?").param(product).query().singleRow();
	}

	private static List<String> texts(JsonNode array) {
		return array.valueStream().map(JsonNode::asString).toList();
	}

}
