package nl.boodschappen.account;

import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.LinkService.CreatedLink;
import nl.boodschappen.account.LinkService.OpenInvitation;
import nl.boodschappen.account.UserRepository.HouseholdRole;
import nl.boodschappen.account.UserRepository.Member;
import nl.boodschappen.account.UserRepository.Membership;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.ListAccess;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/household")
class HouseholdController {

	private final UserRepository users;

	private final LinkService links;

	private final ListAccess lists;

	HouseholdController(UserRepository users, LinkService links, ListAccess lists) {
		this.users = users;
		this.links = links;
		this.lists = lists;
	}

	@GetMapping
	Household household(@AuthenticationPrincipal CurrentUser current) {
		Membership membership = membership(current);
		return new Household(membership.name(), users.members(membership.householdId()));
	}

	@PatchMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void rename(@RequestBody Name name, @AuthenticationPrincipal CurrentUser current) {
		users.renameHousehold(managed(current), Text.required(name.name(), 40, "HOUSEHOLD_NAME_INVALID"));
	}

	@GetMapping("/invitations")
	List<OpenInvitation> invitations(@AuthenticationPrincipal CurrentUser current) {
		return links.openInvitations(managed(current));
	}

	@PostMapping("/invitations")
	CreatedLink invite(@AuthenticationPrincipal CurrentUser current) {
		return links.createHouseholdInvitation(managed(current), current.id());
	}

	@DeleteMapping("/invitations/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void withdraw(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser current) {
		links.revokeInvitation(id, managed(current));
	}

	/** Members can leave; only a manager removes others. A household always keeps a manager. */
	@DeleteMapping("/members/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Transactional
	void remove(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser current) {
		UUID householdId = id.equals(current.id()) ? membership(current).householdId() : managed(current);
		List<Member> members = users.members(householdId);
		Member leaving = member(members, id);
		Member manager = members.stream()
			.filter(m -> m.role() == HouseholdRole.BEHEERDER && !m.id().equals(leaving.id()))
			.findFirst()
			.orElseThrow(() -> ApiException.conflict("LAST_MANAGER"));
		users.removeMember(leaving.id());
		lists.leaveHousehold(householdId, leaving.id(), manager.id());
		links.revokeAllOf(leaving.id());
	}

	@PostMapping("/members/{id}/reset-link")
	CreatedLink resetLink(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser current) {
		return links.createReset(member(users.members(managed(current)), id).id(), current.id());
	}

	private Membership membership(CurrentUser current) {
		return users.membership(current.id()).orElseThrow(ApiException::notFound);
	}

	private UUID managed(CurrentUser current) {
		Membership membership = membership(current);
		if (membership.role() != HouseholdRole.BEHEERDER) {
			throw ApiException.forbidden();
		}
		return membership.householdId();
	}

	private static Member member(List<Member> members, UUID id) {
		return members.stream().filter(m -> m.id().equals(id)).findFirst().orElseThrow(ApiException::notFound);
	}

	record Household(String name, List<Member> members) {
	}

	record Name(String name) {
	}

}
