package nl.boodschappen.account;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import nl.boodschappen.account.LinkService.Acceptance;
import nl.boodschappen.account.LinkService.Accepted;
import nl.boodschappen.account.LinkService.LinkInfo;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class LinkController {

	private final LinkService links;

	private final Sessions sessions;

	LinkController(LinkService links, Sessions sessions) {
		this.links = links;
		this.sessions = sessions;
	}

	@GetMapping("/api/links/{token}")
	LinkInfo info(@PathVariable String token) {
		return links.info(token);
	}

	@PostMapping("/api/links/{token}/accept")
	Opened accept(@PathVariable String token, @RequestBody(required = false) Acceptance input,
			@AuthenticationPrincipal CurrentUser current, HttpServletRequest request) {
		Accepted accepted = links.accept(token, input == null ? Acceptance.EMPTY : input, current == null ? null : current.id());
		sessions.start(request, accepted.userId());
		return new Opened(accepted.listId());
	}

	record Opened(UUID listId) {
	}

}
