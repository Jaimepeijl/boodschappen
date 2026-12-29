package nl.boodschappen.account;

import java.security.Principal;
import java.util.UUID;

/** The logged-in user of this request. */
public record CurrentUser(UUID id) implements Principal {

	@Override
	public String getName() {
		return id.toString();
	}

}
