package nl.boodschappen.account;

import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Puts links in the server log that only someone with access to the server may use. */
@Component
public class StartupLinks implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(StartupLinks.class);

	private final UserRepository users;

	private final LinkService links;

	private final String resetUser;

	StartupLinks(UserRepository users, LinkService links, @Value("${app.reset-user}") String resetUser) {
		this.users = users;
		this.links = links;
		this.resetUser = resetUser;
	}

	@Override
	public void run(ApplicationArguments args) {
		firstAccountPath().ifPresent(path -> log.info("Maak het eerste account. Zet dit achter het adres van de app: {}", path));
		if (!resetUser.isBlank()) {
			resetPath(resetUser).ifPresentOrElse(
					path -> log.info("Nieuw wachtwoord voor {}. Zet dit achter het adres van de app: {}", resetUser, path),
					() -> log.warn("RESET_USER: gebruiker {} bestaat niet", resetUser));
		}
	}

	/** Only while there are no accounts. Replaces an earlier unused link. */
	public Optional<String> firstAccountPath() {
		return users.isEmpty() ? Optional.of(links.createFirstAccount().path()) : Optional.empty();
	}

	public Optional<String> resetPath(String username) {
		return users.findByUsername(Credentials.normalize(username)).map(user -> links.createReset(user.id(), null).path());
	}

}
