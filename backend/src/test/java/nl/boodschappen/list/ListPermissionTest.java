package nl.boodschappen.list;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import nl.boodschappen.Api;
import nl.boodschappen.ApiTest;
import org.assertj.core.api.SoftAssertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** Every address of a list, for every kind of user. */
class ListPermissionTest extends ApiTest {

	private static final List<String> USERS = List.of("eigenaar", "gezinslid", "bewerker", "kijker", "vreemde", "buur", "anoniem");

	/** Expected status per user, in the order of USERS. The owner goes last, because the owner's change really happens. */
	private static final Map<String, List<Integer>> EXPECTED = new LinkedHashMap<>();
	static {
		EXPECTED.put("GET /api/lists/{id}", List.of(200, 200, 200, 200, 404, 404, 401));
		EXPECTED.put("POST /api/lists/{id}/operations", List.of(200, 200, 200, 403, 404, 404, 401));
		EXPECTED.put("PATCH /api/lists/{id}", List.of(204, 403, 403, 403, 404, 404, 401));
		EXPECTED.put("GET /api/lists/{id}/members", List.of(200, 403, 403, 403, 404, 404, 401));
		EXPECTED.put("POST /api/lists/{id}/invitations", List.of(200, 403, 403, 403, 404, 404, 401));
		EXPECTED.put("DELETE /api/lists/{id}/invitations/{invitationId}", List.of(204, 403, 403, 403, 404, 404, 401));
		EXPECTED.put("PATCH /api/lists/{id}/members/{userId}", List.of(204, 403, 403, 403, 404, 404, 401));
		EXPECTED.put("DELETE /api/lists/{id}/members/{userId}", List.of(204, 403, 403, 403, 404, 404, 401));
		EXPECTED.put("DELETE /api/lists/{id}", List.of(204, 403, 403, 403, 404, 404, 401));
	}

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	RequestMappingHandlerMapping mappings;

	@Test
	void everyAddressIsInTheTable() {
		var actual = new TreeSet<String>();
		mappings.getHandlerMethods().keySet().forEach(mapping -> mapping.getPatternValues().forEach(path -> {
			if (path.startsWith("/api/lists/")) {
				mapping.getMethodsCondition().getMethods().forEach(method -> actual.add(method + " " + path));
			}
		}));
		assertThat(actual).containsExactlyInAnyOrderElementsOf(EXPECTED.keySet());
	}

	@Test
	void everyoneGetsExactlyTheirOwnRights() {
		Api owner = manager("eigenaar");
		String list = createList(owner, "Week", true);
		Map<String, Api> apis = Map.of("eigenaar", owner, "gezinslid", member(owner, "gezinslid"),
				"bewerker", guest(owner, list, "BEWERKEN", "bewerker"), "kijker", guest(owner, list, "BEKIJKEN", "kijker"),
				"vreemde", stranger(owner), "buur", otherManager("buur"), "anoniem", browser());
		String target = id(guest(owner, list, "BEKIJKEN", "doelwit"));
		owner.post("/api/lists/" + list + "/invitations", Map.of("role", "BEKIJKEN"));
		String invitation = owner.get("/api/lists/" + list + "/members").body().path("invitations").get(0).path("id").asString();

		SoftAssertions softly = new SoftAssertions();
		EXPECTED.forEach((address, statuses) -> {
			String method = address.split(" ")[0];
			String path = address.split(" ")[1].replace("{id}", list).replace("{userId}", target).replace("{invitationId}", invitation);
			for (int i = USERS.size() - 1; i >= 0; i--) {
				Object body = switch (address) {
					case "POST /api/lists/{id}/operations" -> addition("Product " + i);
					case "PATCH /api/lists/{id}" -> Map.of("name", "Nieuw");
					case "POST /api/lists/{id}/invitations", "PATCH /api/lists/{id}/members/{userId}" -> Map.of("role", "BEKIJKEN");
					default -> null;
				};
				softly.assertThat(apis.get(USERS.get(i)).send(method, path, body).status())
					.as(address + " als " + USERS.get(i)).isEqualTo(statuses.get(i));
			}
		});
		softly.assertAll();
	}

	@Test
	void ownerSeesWhichHouseholdMembersCanUseTheList() {
		Api owner = manager("eigenaar");
		member(owner, "tom");
		member(owner, "anna");
		otherManager("buur");
		String list = createList(owner, "Week", true);
		guest(owner, list, "BEKIJKEN", "gast");
		String members = "/api/lists/" + list + "/members";
		String names = owner.get("/api/household").body().path("members").toString();
		var household = owner.get(members).body().path("household");
		assertThat(household.size()).isEqualTo(2);
		household.forEach(name -> assertThat(names).contains(name.toString()));
		assertThat(household.toString().toLowerCase()).contains("anna", "tom").doesNotContain("eigenaar", "gast");
		owner.patch("/api/lists/" + list, Map.of("sharedWithHousehold", false));
		assertThat(owner.get(members).body().path("household").size()).isZero();
	}

	@Test
	void guestMayLeaveAList() {
		Api owner = manager("eigenaar");
		String list = createList(owner, "Week", false);
		Api guest = guest(owner, list, "BEKIJKEN", "gast");
		assertThat(guest.delete("/api/lists/" + list + "/members/" + id(guest)).status()).isEqualTo(204);
		assertThat(guest.get("/api/lists/" + list).status()).isEqualTo(404);
	}

	/** Has an account and another list of the same owner, but not this one. */
	private Api stranger(Api owner) {
		return guest(owner, createList(owner, "Iets anders", false), "BEWERKEN", "vreemde");
	}

}
