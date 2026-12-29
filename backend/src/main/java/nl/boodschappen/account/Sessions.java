package nl.boodschappen.account;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.Optional;
import java.util.UUID;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.stereotype.Component;

/** The session holds only the user ID, so it stays readable after upgrades. */
@Component
class Sessions {

	private static final String USER_ID = FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME;

	private final FindByIndexNameSessionRepository<?> repository;

	Sessions(FindByIndexNameSessionRepository<?> repository) {
		this.repository = repository;
	}

	void start(HttpServletRequest request, UUID userId) {
		end(request);
		request.getSession(true).setAttribute(USER_ID, userId.toString());
	}

	void end(HttpServletRequest request) {
		HttpSession session = request.getSession(false);
		if (session != null) {
			session.invalidate();
		}
	}

	Optional<UUID> userId(HttpServletRequest request) {
		HttpSession session = request.getSession(false);
		return Optional.ofNullable(session).map(s -> (String) s.getAttribute(USER_ID)).map(UUID::fromString);
	}

	void endAll(UUID userId) {
		repository.findByPrincipalName(userId.toString()).keySet().forEach(repository::deleteById);
	}

}
