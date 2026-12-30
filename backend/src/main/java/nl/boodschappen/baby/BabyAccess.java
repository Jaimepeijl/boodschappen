package nl.boodschappen.baby;

import java.util.Optional;
import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.common.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** The only place that decides who may see the baby. */
@Component
public class BabyAccess {

	private final JdbcClient jdbc;

	BabyAccess(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Only while the feature is on. */
	public boolean mayUse(UUID babyId, UUID userId) {
		return jdbc.sql("""
				select exists (select 1 from baby b join household_member m on m.household_id = b.household_id
				where b.id = ? and b.enabled and m.user_id = ?)""").params(babyId, userId).query(Boolean.class).single();
	}

	/** Without access a baby is "not found", so its existence stays hidden. */
	void require(UUID babyId, CurrentUser user) {
		if (!mayUse(babyId, user.id())) {
			throw ApiException.notFound();
		}
	}

	/** Also when the feature is off. */
	Optional<Baby> babyOf(CurrentUser user) {
		return jdbc.sql("""
				select b.id, b.name, b.enabled from baby b join household_member m on m.household_id = b.household_id
				where m.user_id = ?""").param(user.id()).query(Baby.class).optional();
	}

	record Baby(UUID id, String name, boolean enabled) {
	}

}
