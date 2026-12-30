package nl.boodschappen.account;

import java.util.UUID;
import nl.boodschappen.account.UserRepository.HouseholdRole;
import nl.boodschappen.account.UserRepository.Membership;
import nl.boodschappen.common.ApiException;
import org.springframework.stereotype.Component;

/** Decides who manages a household. */
@Component
public class HouseholdManagers {

	private final UserRepository users;

	HouseholdManagers(UserRepository users) {
		this.users = users;
	}

	/** The household this user manages. */
	public UUID requireManaged(CurrentUser user) {
		Membership membership = users.membership(user.id()).orElseThrow(ApiException::notFound);
		if (membership.role() != HouseholdRole.BEHEERDER) {
			throw ApiException.forbidden();
		}
		return membership.householdId();
	}

}
