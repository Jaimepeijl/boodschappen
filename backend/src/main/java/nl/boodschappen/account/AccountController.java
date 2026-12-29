package nl.boodschappen.account;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import nl.boodschappen.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AccountController {

	private final UserRepository users;

	private final LinkService links;

	private final Sessions sessions;

	private final LoginLimiter limiter;

	private final PasswordEncoder encoder;

	private final String dummyHash;

	AccountController(UserRepository users, LinkService links, Sessions sessions, LoginLimiter limiter,
			PasswordEncoder encoder) {
		this.users = users;
		this.links = links;
		this.sessions = sessions;
		this.limiter = limiter;
		this.encoder = encoder;
		this.dummyHash = encoder.encode("niemand");
	}

	/** Also gives the browser its CSRF cookie, which every change needs. */
	@GetMapping("/api/session")
	Session session(@AuthenticationPrincipal CurrentUser current, CsrfToken csrf) {
		csrf.getToken();
		return new Session(current == null ? null : users.find(current.id()).map(this::view).orElse(null));
	}

	@PostMapping("/api/login")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void login(@RequestBody Login login, HttpServletRequest request) {
		String username = Credentials.normalize(login.username());
		if (!Credentials.isValidUsername(username) || !Credentials.fitsBcrypt(login.password())) {
			username = "";
		}
		String address = address(request);
		if (!limiter.tryAttempt(username, address)) {
			throw ApiException.tooManyRequests();
		}
		AppUser user = users.findByUsername(username).orElse(null);
		// Compare a password for unknown names too, so the response time does not reveal which names exist.
		boolean matches = encoder.matches(username.isEmpty() ? "" : login.password(), user == null ? dummyHash : user.passwordHash());
		if (user == null || !matches) {
			throw ApiException.unauthorized("WRONG_CREDENTIALS");
		}
		limiter.succeeded(username, address);
		sessions.start(request, user.id());
	}

	@PostMapping("/api/logout")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void logout(HttpServletRequest request) {
		sessions.end(request);
	}

	@PostMapping("/api/account/password")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void changePassword(@RequestBody PasswordChange change, @AuthenticationPrincipal CurrentUser current, HttpServletRequest request) {
		AppUser user = users.find(current.id()).orElseThrow(ApiException::notFound);
		if (!Credentials.fitsBcrypt(change.current()) || !encoder.matches(change.current(), user.passwordHash())) {
			throw ApiException.badRequest("CURRENT_PASSWORD_WRONG");
		}
		links.setPassword(user.id(), change.next());
		sessions.start(request, user.id());
	}

	private UserView view(AppUser user) {
		HouseholdView household = users.membership(user.id())
			.map(m -> new HouseholdView(m.householdId(), m.name(), m.role()))
			.orElse(null);
		return new UserView(user.id(), user.username(), user.displayName(), household);
	}

	/** Behind the tunnel every request comes from the same address; Cloudflare passes on the real one. */
	private static String address(HttpServletRequest request) {
		String visitor = request.getHeader("CF-Connecting-IP");
		return LoginLimiter.network(visitor == null ? request.getRemoteAddr() : visitor);
	}

	record Login(String username, String password) {
	}

	record PasswordChange(String current, String next) {
	}

	record Session(UserView user) {
	}

	record UserView(UUID id, String username, String displayName, HouseholdView household) {
	}

	record HouseholdView(UUID id, String name, UserRepository.HouseholdRole role) {
	}

}
