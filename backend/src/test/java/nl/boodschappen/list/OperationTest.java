package nl.boodschappen.list;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class OperationTest extends ApiTest {

	private Api jaime;

	private Api anna;

	private String list;

	@BeforeEach
	void sharedList() {
		jaime = manager("jaime");
		anna = member(jaime, "anna");
		list = createList(jaime, "Week", true);
	}

	@Test
	void addsAnItem() {
		var added = send(jaime, list, addition(" Halfvolle  melk ", "quantity", "2 pakken", "note", "Bio"));
		assertThat(added.status()).isEqualTo(200);
		assertThat(added.body().path("revision").asLong()).isEqualTo(1);
		JsonNode item = items().get(0);
		assertThat(item.path("name").asString()).isEqualTo("Halfvolle melk");
		assertThat(item.path("quantity").asString()).isEqualTo("2 pakken");
		assertThat(item.path("note").asString()).isEqualTo("Bio");
		assertThat(item.path("status").asString()).isEqualTo("OPEN");
	}

	@Test
	void sameOperationTwiceIsAppliedOnce() {
		var milk = addition("Melk");
		var first = send(jaime, list, milk);
		var second = send(jaime, list, milk);
		assertThat(second.status()).isEqualTo(200);
		assertThat(second.raw().body()).isEqualTo(first.raw().body());
		assertThat(items().size()).isEqualTo(1);
		assertThat(revision()).isEqualTo(1);
	}

	@Test
	void operationIdCannotBeReusedElsewhere() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		assertThat(send(anna, list, milk).status()).isEqualTo(409);
		assertThat(send(jaime, createList(jaime, "Ander", true), milk).status()).isEqualTo(409);
	}

	@Test
	void sameProductIsOneItem() {
		var first = send(jaime, list, addition("Melk"));
		var second = send(anna, list, addition(" melk ", "quantity", "2"));
		assertThat(second.body().path("item").path("id")).isEqualTo(first.body().path("item").path("id"));
		assertThat(items().size()).isEqualTo(1);
		assertThat(items().get(0).path("quantity").asString()).isEqualTo("2");
	}

	@Test
	void differentQuantitiesOfOneProductAreBothShown() {
		send(jaime, list, addition("Melk", "quantity", "1 pak"));
		send(anna, list, addition("Melk", "quantity", "2 pakken"));
		send(anna, list, addition("Melk", "quantity", "2 pakken"));
		assertThat(items().get(0).path("quantity").asString()).isEqualTo("1 pak + 2 pakken");
	}

	@Test
	void buyingAgainStartsANewRound() {
		var milk = addition("Melk", "quantity", "2");
		send(jaime, list, milk);
		check(jaime, milk);
		var again = send(anna, list, addition("melk"));
		assertThat(again.body().path("item").path("status").asString()).isEqualTo("OPEN");
		assertThat(again.body().path("item").path("quantity").isNull()).isTrue();
		assertThat(again.body().path("item").path("roundId").asString()).isNotEqualTo(milk.get("roundId"));
		assertThat(purchases()).isEqualTo(1);
		send(anna, list, operation("AFVINKEN", (String) milk.get("itemId"), "roundId", again.body().path("item").path("roundId").asString()));
		assertThat(purchases()).isEqualTo(2);
	}

	@Test
	void purchaseRemembersNamesAndBuyer() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		check(anna, milk);
		jaime.patch("/api/lists/" + list, Map.of("name", "Nieuw"));
		send(jaime, list, operation("WIJZIGEN", (String) milk.get("itemId"), "name", "Karnemelk"));
		var purchase = jdbc.sql("select * from purchase").query().singleRow();
		assertThat(purchase).containsEntry("product_name", "Melk").containsEntry("list_name", "Week")
			.containsEntry("added_by", UUID.fromString(id(jaime))).containsEntry("bought_by", UUID.fromString(id(anna)));
	}

	@Test
	void twoPeopleCheckingOffAtOnceIsOnePurchase() throws Exception {
		var milk = addition("Melk");
		send(jaime, list, milk);
		try (var pool = Executors.newFixedThreadPool(2)) {
			var results = pool.invokeAll(List.<Callable<Integer>>of(() -> check(jaime, milk).status(), () -> check(anna, milk).status()));
			assertThat(results).allSatisfy(r -> assertThat(r.get()).isEqualTo(200));
		}
		assertThat(purchases()).isEqualTo(1);
	}

	@Test
	void undoVoidsThePurchaseAndCheckingAgainRestoresIt() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		check(jaime, milk);
		send(jaime, list, operation("TERUGZETTEN", (String) milk.get("itemId"), "roundId", milk.get("roundId")));
		assertThat(items().get(0).path("status").asString()).isEqualTo("OPEN");
		assertThat(purchases()).isZero();
		check(anna, milk);
		assertThat(purchases()).isEqualTo(1);
		assertThat(jdbc.sql("select bought_by from purchase").query(UUID.class).single()).isEqualTo(UUID.fromString(id(anna)));
	}

	@Test
	void lateChangeForAnOldRoundDoesNothing() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		check(jaime, milk);
		send(jaime, list, addition("Melk"));
		assertThat(check(anna, milk).body().path("item").path("status").asString()).isEqualTo("OPEN");
		send(anna, list, operation("TERUGZETTEN", (String) milk.get("itemId"), "roundId", milk.get("roundId")));
		assertThat(purchases()).isEqualTo(1);
	}

	@Test
	void changesOnlyTheFieldsSent() {
		var milk = addition("Melk", "quantity", "2", "note", "Bio");
		send(jaime, list, milk);
		String item = (String) milk.get("itemId");
		send(jaime, list, operation("WIJZIGEN", item, "quantity", "3"));
		assertThat(items().get(0).path("note").asString()).isEqualTo("Bio");
		send(jaime, list, operation("WIJZIGEN", item, "note", ""));
		assertThat(items().get(0).path("note").isNull()).isTrue();
		assertThat(items().get(0).path("quantity").asString()).isEqualTo("3");
		assertThat(items().get(0).path("name").asString()).isEqualTo("Melk");
	}

	@Test
	void renamingToAnExistingProductIsRefused() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		send(jaime, list, addition("Brood"));
		var refused = send(jaime, list, operation("WIJZIGEN", (String) milk.get("itemId"), "name", "BROOD"));
		assertThat(refused.text("code")).isEqualTo("ITEM_EXISTS");
		assertThat(revision()).isEqualTo(2);
	}

	@Test
	void typoCanBeCorrectedToAProductThatWasBoughtBefore() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		check(jaime, milk);
		var typo = addition("Mlk");
		send(jaime, list, typo);
		assertThat(send(jaime, list, operation("WIJZIGEN", (String) typo.get("itemId"), "name", "Melk")).status()).isEqualTo(200);
		assertThat(items().size()).isEqualTo(1);
		assertThat(items().get(0).path("status").asString()).isEqualTo("OPEN");
		assertThat(purchases()).isEqualTo(1);
	}

	@Test
	void deletingCanBeUndone() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		String item = (String) milk.get("itemId");
		send(jaime, list, operation("VERWIJDEREN", item));
		assertThat(items().size()).isZero();
		assertThat(check(anna, milk).text("code")).isEqualTo("ITEM_DELETED");
		assertThat(send(jaime, list, operation("HERSTELLEN", item)).status()).isEqualTo(200);
		assertThat(items().size()).isEqualTo(1);
	}

	@Test
	void answerSaysWhetherTheItemIsDeleted() {
		var milk = addition("Melk");
		assertThat(send(jaime, list, milk).body().path("deleted").asBoolean(true)).isFalse();
		assertThat(send(anna, list, operation("VERWIJDEREN", (String) milk.get("itemId"))).body().path("deleted").asBoolean()).isTrue();
		assertThat(send(jaime, list, milk).body().path("deleted").asBoolean()).isTrue();
	}

	@Test
	void restoringNextToANewItemWithTheSameNameIsRefused() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		send(jaime, list, operation("VERWIJDEREN", (String) milk.get("itemId")));
		send(jaime, list, addition("Melk"));
		assertThat(send(jaime, list, operation("HERSTELLEN", (String) milk.get("itemId"))).text("code")).isEqualTo("ITEM_EXISTS");
	}

	@Test
	void itemOfAnotherListIsNotFound() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		String other = createList(jaime, "Ander", true);
		assertThat(send(jaime, other, operation("VERWIJDEREN", (String) milk.get("itemId"))).status()).isEqualTo(404);
		var stolenId = addition("Brood");
		stolenId.put("itemId", milk.get("itemId"));
		assertThat(send(jaime, other, stolenId).status()).isEqualTo(409);
	}

	@Test
	void phoneTimeIsKeptUnlessItIsClearlyWrong() {
		Instant yesterday = Instant.now().minus(Duration.ofDays(1)).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
		assertThat(boughtAt(yesterday)).isEqualTo(yesterday);
		assertThat(boughtAt(Instant.now().plus(Duration.ofHours(1)))).isBetween(Instant.now().minusSeconds(60), Instant.now().plusSeconds(5));
		assertThat(boughtAt(Instant.now().minus(Duration.ofDays(31)))).isAfter(Instant.now().minusSeconds(60));
	}

	private Instant boughtAt(Instant at) {
		var item = addition("Product " + UUID.randomUUID());
		send(jaime, list, item);
		var checked = send(jaime, list, operation("AFVINKEN", (String) item.get("itemId"), "roundId", item.get("roundId"), "at", at.toString()));
		return Instant.parse(checked.body().path("item").path("boughtAt").asString());
	}

	@Test
	void revisionGoesUpByOneForEveryChange() throws Exception {
		try (var pool = Executors.newFixedThreadPool(20)) {
			var tasks = IntStream.range(0, 20)
				.<Callable<Long>>mapToObj(i -> () -> send(i % 2 == 0 ? jaime : anna, list, addition("Product " + i)).body().path("revision").asLong())
				.toList();
			var revisions = pool.invokeAll(tasks).stream().map(f -> f.resultNow()).toList();
			assertThat(revisions).containsExactlyInAnyOrderElementsOf(IntStream.rangeClosed(1, 20).mapToObj(Long::valueOf).toList());
		}
		assertThat(revision()).isEqualTo(20);
	}

	@Test
	void refusesInvalidInput() {
		assertThat(send(jaime, list, addition(" ")).text("code")).isEqualTo("ITEM_NAME_INVALID");
		assertThat(send(jaime, list, addition("x".repeat(101))).text("code")).isEqualTo("ITEM_NAME_INVALID");
		assertThat(send(jaime, list, addition("Melk", "quantity", "x".repeat(51))).text("code")).isEqualTo("QUANTITY_INVALID");
		assertThat(send(jaime, list, addition("Melk", "note", "x".repeat(501))).text("code")).isEqualTo("NOTE_INVALID");
		assertThat(jaime.post("/api/lists/" + list + "/operations", Map.of("type", "TOEVOEGEN")).status()).isEqualTo(400);
		assertThat(jaime.post("/api/lists/" + list + "/operations", Map.of("type", "ONZIN")).status()).isEqualTo(400);
		assertThat(send(jaime, list, addition("Melk", "section", "ONZIN")).status()).isEqualTo(400);
		assertThat(revision()).isZero();
		var milk = addition("Melk");
		send(jaime, list, milk);
		for (String wrong : new String[] { "Zuivel & eieren", "x".repeat(41), "<b>" }) {
			assertThat(send(jaime, list, operation("WIJZIGEN", (String) milk.get("itemId"), "category", wrong)).text("code")).isEqualTo("CATEGORY_INVALID");
			assertThat(send(jaime, list, operation("WIJZIGEN", (String) milk.get("itemId"), "icon", wrong)).text("code")).isEqualTo("CATEGORY_INVALID");
		}
		assertThat(revision()).isEqualTo(1);
	}

	@Test
	void showsTheTwentyLastBoughtItems() {
		for (int i = 0; i < 22; i++) {
			var item = addition("Product " + i);
			send(jaime, list, item);
			check(jaime, item);
		}
		assertThat(items().size()).isEqualTo(20);
		assertThat(items().get(0).path("name").asString()).isEqualTo("Product 21");
	}

	@Test
	void newItemIsNeededNowUnlessItGoesToSomeday() {
		var milk = addition("Melk");
		assertThat(send(jaime, list, milk).body().path("item").path("section").asString()).isEqualTo("NU");
		var wine = addition("Wijn", "section", "OOIT");
		assertThat(send(jaime, list, wine).body().path("item").path("section").asString()).isEqualTo("OOIT");
		assertThat(jaime.get("/api/lists").body().get(0).path("openCount").asInt()).isEqualTo(1);
		assertThat(send(anna, list, addition("wijn", "section", "OOIT")).body().path("item").path("section").asString()).isEqualTo("OOIT");
		assertThat(send(anna, list, addition("wijn")).body().path("item").path("section").asString()).isEqualTo("NU");
		assertThat(send(anna, list, addition("wijn", "section", "OOIT")).body().path("item").path("section").asString()).isEqualTo("NU");
	}

	@Test
	void sectionSurvivesUndo() {
		var wine = addition("Wijn", "section", "OOIT");
		String item = (String) wine.get("itemId");
		send(jaime, list, wine);
		check(jaime, wine);
		send(jaime, list, operation("TERUGZETTEN", item, "roundId", wine.get("roundId")));
		send(jaime, list, operation("VERWIJDEREN", item));
		send(jaime, list, operation("HERSTELLEN", item));
		assertThat(items().get(0).path("section").asString()).isEqualTo("OOIT");
		send(jaime, list, operation("WIJZIGEN", item, "section", "NU"));
		assertThat(items().get(0).path("section").asString()).isEqualTo("NU");
	}

	@Test
	void buyingAgainMovesTheItemToWhereItIsAdded() {
		var wine = addition("Wijn", "section", "OOIT");
		send(jaime, list, wine);
		check(jaime, wine);
		assertThat(send(jaime, list, addition("Wijn")).body().path("item").path("section").asString()).isEqualTo("NU");
	}

	@Test
	void purchaseRemembersTheCategoryAsShown() {
		var milk = addition("Melk");
		send(jaime, list, milk);
		send(jaime, list, operation("AFVINKEN", (String) milk.get("itemId"), "roundId", milk.get("roundId"), "categoryName", "Koeling"));
		var bread = addition("Brood");
		send(jaime, list, bread);
		check(jaime, bread);
		assertThat(jdbc.sql("select category_name from purchase order by product_name desc").query(String.class).list())
			.containsExactly("Koeling", null);
	}

	@Test
	void anItemStartsAtOne() {
		assertThat(amount(send(jaime, list, addition("Melk")))).isEqualTo(1);
	}

	@Test
	void numberAndTextGoTogether() {
		var potatoes = addition("Aardappels", "amount", 2, "quantity", "500 kg");
		String item = (String) potatoes.get("itemId");
		assertThat(amount(send(jaime, list, potatoes))).isEqualTo(2);
		assertThat(items().get(0).path("quantity").asString()).isEqualTo("500 kg");
		send(jaime, list, operation("WIJZIGEN", item, "amount", 13));
		assertThat(items().get(0).path("amount").asInt()).isEqualTo(13);
		assertThat(items().get(0).path("quantity").asString()).isEqualTo("500 kg");
		send(jaime, list, operation("WIJZIGEN", item, "quantity", ""));
		assertThat(items().get(0).path("amount").asInt()).isEqualTo(13);
		assertThat(items().get(0).path("quantity").isNull()).isTrue();
	}

	/** Phones with an older version do not know the number. */
	@Test
	void aChangeWithoutAmountKeepsIt() {
		var milk = addition("Melk", "amount", 12);
		send(jaime, list, milk);
		assertThat(amount(send(anna, list, operation("WIJZIGEN", (String) milk.get("itemId"), "note", "Bio")))).isEqualTo(12);
	}

	@Test
	void addingAgainKeepsTheHighest() {
		send(jaime, list, addition("Melk", "amount", 3));
		assertThat(amount(send(anna, list, addition("melk")))).isEqualTo(3);
		assertThat(amount(send(anna, list, addition("melk", "amount", 2)))).isEqualTo(3);
		assertThat(amount(send(anna, list, addition("melk", "amount", 5)))).isEqualTo(5);
	}

	@Test
	void neededAgainStartsAtOne() {
		var milk = addition("Melk", "amount", 12);
		send(jaime, list, milk);
		check(jaime, milk);
		assertThat(amount(send(anna, list, addition("melk")))).isEqualTo(1);
	}

	@Test
	void undoingKeepsTheNumber() {
		var milk = addition("Melk", "amount", 12);
		send(jaime, list, milk);
		check(jaime, milk);
		assertThat(amount(undo(milk))).isEqualTo(12);
	}

	@Test
	void aPurchaseKeepsItsNumber() {
		var milk = addition("Melk", "amount", 12);
		send(jaime, list, milk);
		check(jaime, milk);
		send(jaime, list, operation("WIJZIGEN", (String) milk.get("itemId"), "amount", 3));
		assertThat(jdbc.sql("select amount from purchase").query(Integer.class).list()).containsExactly(12);
	}

	@Test
	void checkingOffAgainStoresTheNewNumber() {
		var milk = addition("Melk", "amount", 12);
		send(jaime, list, milk);
		check(jaime, milk);
		undo(milk);
		send(jaime, list, operation("WIJZIGEN", (String) milk.get("itemId"), "amount", 3));
		check(jaime, milk);
		assertThat(jdbc.sql("select amount from purchase").query(Integer.class).list()).containsExactly(3);
	}

	@Test
	void refusesOtherNumbers() {
		var milk = addition("Melk", "amount", 999);
		send(jaime, list, milk);
		for (int wrong : List.of(0, -1, 1000)) {
			assertThat(send(jaime, list, addition("Brood", "amount", wrong)).text("code")).isEqualTo("AMOUNT_INVALID");
			assertThat(send(jaime, list, operation("WIJZIGEN", (String) milk.get("itemId"), "amount", wrong)).text("code"))
				.isEqualTo("AMOUNT_INVALID");
		}
		assertThat(items().size()).isEqualTo(1);
		assertThat(items().get(0).path("amount").asInt()).isEqualTo(999);
	}

	private Api.Response undo(Map<String, Object> added) {
		return send(jaime, list, operation("TERUGZETTEN", (String) added.get("itemId"), "roundId", added.get("roundId")));
	}

	private static int amount(Api.Response response) {
		return response.body().path("item").path("amount").asInt();
	}

	private Api.Response check(Api api, Map<String, Object> added) {
		return send(api, list, operation("AFVINKEN", (String) added.get("itemId"), "roundId", added.get("roundId")));
	}

	private JsonNode items() {
		return jaime.get("/api/lists/" + list).body().path("items");
	}

	private long revision() {
		return jaime.get("/api/lists/" + list).body().path("revision").asLong();
	}

	private long purchases() {
		return jdbc.sql("select count(*) from purchase where voided_at is null").query(Long.class).single();
	}

}
