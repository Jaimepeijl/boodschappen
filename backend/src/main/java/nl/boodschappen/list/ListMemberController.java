package nl.boodschappen.list;

import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.account.LinkService;
import nl.boodschappen.account.LinkService.CreatedLink;
import nl.boodschappen.account.LinkService.OpenInvitation;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.ListAccess.ListRole;
import nl.boodschappen.list.ListRepository.Guest;
import nl.boodschappen.list.ListRepository.GuestRole;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Who a list is shared with, and sharing it with people outside the household. */
@RestController
@RequestMapping("/api/lists/{id}")
class ListMemberController {

	private final ListRepository lists;

	private final ListAccess access;

	private final LinkService links;

	ListMemberController(ListRepository lists, ListAccess access, LinkService links) {
		this.lists = lists;
		this.access = access;
		this.links = links;
	}

	@GetMapping("/members")
	Sharing members(@PathVariable UUID id, @AuthenticationPrincipal CurrentUser user) {
		access.require(id, user, ListRole.EIGENAAR);
		return new Sharing(lists.find(id).sharedWithHousehold(), access.householdNames(id, user.id()), lists.guests(id),
				links.openInvitations(id));
	}

	@PostMapping("/invitations")
	CreatedLink invite(@PathVariable UUID id, @RequestBody RoleChange input, @AuthenticationPrincipal CurrentUser user) {
		access.require(id, user, ListRole.EIGENAAR);
		return links.createListInvitation(id, input.required().name(), user.id());
	}

	@DeleteMapping("/invitations/{invitationId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void withdraw(@PathVariable UUID id, @PathVariable UUID invitationId, @AuthenticationPrincipal CurrentUser user) {
		access.require(id, user, ListRole.EIGENAAR);
		links.revokeInvitation(invitationId, id);
	}

	@PatchMapping("/members/{userId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void change(@PathVariable UUID id, @PathVariable UUID userId, @RequestBody RoleChange input,
			@AuthenticationPrincipal CurrentUser user) {
		access.require(id, user, ListRole.EIGENAAR);
		if (!lists.updateGuest(id, userId, input.required())) {
			throw ApiException.notFound();
		}
	}

	/** Guests can leave by themselves. */
	@DeleteMapping("/members/{userId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void remove(@PathVariable UUID id, @PathVariable UUID userId, @AuthenticationPrincipal CurrentUser user) {
		access.require(id, user, userId.equals(user.id()) ? ListRole.BEKIJKEN : ListRole.EIGENAAR);
		if (!lists.removeGuest(id, userId)) {
			throw ApiException.notFound();
		}
	}

	/** The household has the names of the others in it, and is empty when the list is not shared with them. */
	record Sharing(boolean sharedWithHousehold, List<String> household, List<Guest> members, List<OpenInvitation> invitations) {
	}

	record RoleChange(GuestRole role) {

		GuestRole required() {
			if (role == null) {
				throw ApiException.badRequest("ROLE_INVALID");
			}
			return role;
		}

	}

}
