package nl.boodschappen.account;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import nl.boodschappen.account.UserRepository.HouseholdRole;
import nl.boodschappen.baby.BabyAccess;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.list.ListAccess;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.keygen.Base64StringKeyGenerator;
import org.springframework.security.crypto.keygen.StringKeyGenerator;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * One-time links for invitations and new passwords. A link is used in the same transaction as its
 * effect, so a typo never wastes it and a double tap never uses it twice.
 */
@Service
public class LinkService {

	static final Duration INVITATION_VALIDITY = Duration.ofDays(7);

	static final Duration RESET_VALIDITY = Duration.ofHours(24);

	private static final StringKeyGenerator TOKENS = new Base64StringKeyGenerator(Base64.getUrlEncoder().withoutPadding(), 32);

	private final JdbcClient jdbc;

	private final UserRepository users;

	private final ListAccess lists;

	private final BabyAccess babies;

	private final Sessions sessions;

	private final PasswordEncoder encoder;

	private final Clock clock;

	LinkService(JdbcClient jdbc, UserRepository users, ListAccess lists, BabyAccess babies, Sessions sessions,
			PasswordEncoder encoder, Clock clock) {
		this.jdbc = jdbc;
		this.users = users;
		this.lists = lists;
		this.babies = babies;
		this.sessions = sessions;
		this.encoder = encoder;
		this.clock = clock;
	}

	CreatedLink createFirstAccount() {
		jdbc.sql("update link_token set revoked_at = now() where purpose = 'EERSTE_ACCOUNT' and used_at is null").update();
		return create(Purpose.EERSTE_ACCOUNT, null, null, null, null, null, null, INVITATION_VALIDITY);
	}

	CreatedLink createHouseholdInvitation(UUID householdId, UUID createdBy) {
		return create(Purpose.HUISHOUDEN, householdId, null, null, null, null, createdBy, INVITATION_VALIDITY);
	}

	/** The caller checks that createdBy may share this list. */
	public CreatedLink createListInvitation(UUID listId, String listRole, UUID createdBy) {
		return create(Purpose.LIJST, null, listId, listRole, null, null, createdBy, INVITATION_VALIDITY);
	}

	/** The caller checks that createdBy manages the household of this baby. */
	public CreatedLink createBabyInvitation(UUID babyId, UUID createdBy) {
		return create(Purpose.BABY, null, null, null, babyId, null, createdBy, INVITATION_VALIDITY);
	}

	/** Replaces an earlier unused link. */
	@Transactional
	CreatedLink createReset(UUID userId, UUID createdBy) {
		revokeResets(userId);
		return create(Purpose.WACHTWOORD, null, null, null, null, userId, createdBy, RESET_VALIDITY);
	}

	private CreatedLink create(Purpose purpose, UUID householdId, UUID listId, String listRole, UUID babyId, UUID userId,
			UUID createdBy, Duration validity) {
		String token = TOKENS.generateKey();
		Instant expiresAt = clock.instant().plus(validity);
		jdbc.sql("""
				insert into link_token (id, token_hash, purpose, household_id, list_id, list_role, baby_id, user_id, created_by, expires_at)
				values (:id, :hash, :purpose, :household, :list, :role, :baby, :user, :createdBy, :expiresAt)""")
			.param("id", UUID.randomUUID())
			.param("hash", hash(token))
			.param("purpose", purpose.name())
			.param("household", householdId)
			.param("list", listId)
			.param("role", listRole)
			.param("baby", babyId)
			.param("user", userId)
			.param("createdBy", createdBy)
			.param("expiresAt", expiresAt.atOffset(ZoneOffset.UTC))
			.update();
		return new CreatedLink("/welkom/" + token, expiresAt);
	}

	/** Open invitations for one household, list or baby. */
	public List<OpenInvitation> openInvitations(UUID targetId) {
		return jdbc.sql("""
				select id, list_role as role, expires_at from link_token
				where :target in (household_id, list_id, baby_id)
				  and used_at is null and revoked_at is null and expires_at > :now
				order by created_at desc""")
			.param("target", targetId)
			.param("now", clock.instant().atOffset(ZoneOffset.UTC))
			.query(OpenInvitation.class)
			.list();
	}

	public void revokeInvitation(UUID id, UUID targetId) {
		int changed = jdbc.sql("""
				update link_token set revoked_at = now()
				where id = :id and :target in (household_id, list_id, baby_id) and used_at is null and revoked_at is null""")
			.param("id", id)
			.param("target", targetId)
			.update();
		if (changed == 0) {
			throw ApiException.notFound();
		}
	}

	/** Every open link by or for this user. */
	void revokeAllOf(UUID userId) {
		revokeResets(userId);
		jdbc.sql("update link_token set revoked_at = now() where created_by = ? and used_at is null and revoked_at is null")
			.param(userId)
			.update();
	}

	private void revokeResets(UUID userId) {
		jdbc.sql("update link_token set revoked_at = now() where user_id = ? and used_at is null and revoked_at is null")
			.param(userId)
			.update();
	}

	LinkInfo info(String token) {
		Link link = requireOpen(token);
		String name = switch (link.purpose()) {
			case EERSTE_ACCOUNT -> null;
			case HUISHOUDEN, LIJST, BABY -> link.targetName();
			case WACHTWOORD -> link.username();
		};
		return new LinkInfo(link.purpose(), name, link.invitedBy());
	}

	/** Sets a new password and ends everything that still relied on the old one. */
	@Transactional
	void setPassword(UUID userId, String password) {
		users.updatePassword(userId, encoder.encode(Credentials.password(password)));
		revokeResets(userId);
		sessions.endAll(userId);
	}

	/** Returns the user who is logged in afterwards, and the list to open. */
	@Transactional
	Accepted accept(String token, Acceptance input, UUID currentUserId) {
		Link link = requireOpen(token);
		use(token);
		if (link.purpose() == Purpose.WACHTWOORD) {
			setPassword(link.userId(), input.password());
			return new Accepted(link.userId(), null);
		}
		if (link.purpose() == Purpose.EERSTE_ACCOUNT) {
			UUID householdId = users.insertHousehold(Text.required(input.householdName(), 40, "HOUSEHOLD_NAME_INVALID"));
			UUID userId = register(input);
			users.addMember(householdId, userId, HouseholdRole.BEHEERDER);
			return new Accepted(userId, null);
		}
		UUID userId = currentUserId == null ? register(input) : currentUserId;
		if (link.purpose() == Purpose.HUISHOUDEN) {
			requireNoHousehold(link.householdId(), userId);
			users.addMember(link.householdId(), userId, HouseholdRole.LID);
			babies.joinedHousehold(link.householdId(), userId);
			lists.joinedHousehold();
		}
		else if (link.purpose() == Purpose.BABY) {
			babies.addSitter(link.babyId(), userId);
		}
		else {
			lists.addGuest(link.listId(), userId, link.listRole());
		}
		return new Accepted(userId, link.listId());
	}

	private UUID register(Acceptance input) {
		String username = Credentials.username(input.username());
		String displayName = Credentials.displayName(input.displayName());
		return users.insert(username, displayName, encoder.encode(Credentials.password(input.password())));
	}

	private void requireNoHousehold(UUID householdId, UUID userId) {
		users.membership(userId).ifPresent(current -> {
			throw ApiException.conflict(current.householdId().equals(householdId) ? "ALREADY_MEMBER" : "HAS_HOUSEHOLD");
		});
	}

	private Link requireOpen(String token) {
		Link link = jdbc.sql("""
				select t.purpose, t.household_id, t.list_id, t.list_role, t.baby_id, t.user_id, t.expires_at, t.used_at,
				  t.revoked_at is not null or l.deleted_at is not null or not coalesce(b.enabled, true) as revoked,
				  coalesce(h.name, l.name, b.name) as target_name, c.display_name as invited_by, u.username
				from link_token t
				  left join household h on h.id = t.household_id
				  left join shopping_list l on l.id = t.list_id
				  left join baby b on b.id = t.baby_id
				  left join app_user c on c.id = t.created_by
				  left join app_user u on u.id = t.user_id
				where t.token_hash = ?""")
			.param(hash(token))
			.query(Link.class)
			.optional()
			.orElseThrow(() -> ApiException.gone("LINK_UNKNOWN"));
		if (link.usedAt() != null) {
			throw ApiException.gone("LINK_USED");
		}
		if (link.revoked()) {
			throw ApiException.gone("LINK_REVOKED");
		}
		if (!link.expiresAt().isAfter(clock.instant())) {
			throw ApiException.gone("LINK_EXPIRED");
		}
		return link;
	}

	/** Only one of several simultaneous attempts changes the row. */
	private void use(String token) {
		int changed = jdbc.sql("update link_token set used_at = now() where token_hash = ? and used_at is null and revoked_at is null")
			.param(hash(token))
			.update();
		if (changed == 0) {
			throw ApiException.gone("LINK_USED");
		}
	}

	private static String hash(String token) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
		}
		catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}

	enum Purpose {

		EERSTE_ACCOUNT, HUISHOUDEN, LIJST, WACHTWOORD, BABY

	}

	private record Link(Purpose purpose, UUID householdId, UUID listId, String listRole, UUID babyId, UUID userId,
			Instant expiresAt, Instant usedAt, boolean revoked, String targetName, String invitedBy, String username) {
	}

	/** Leaves the link out of toString, because Spring can log return values. */
	public record CreatedLink(String path, Instant expiresAt) {

		@Override
		public String toString() {
			return "CreatedLink[expiresAt=" + expiresAt + "]";
		}

	}

	public record OpenInvitation(UUID id, String role, Instant expiresAt) {
	}

	record LinkInfo(Purpose purpose, String name, String invitedBy) {
	}

	record Acceptance(String username, String displayName, String password, String householdName) {

		static final Acceptance EMPTY = new Acceptance(null, null, null, null);

	}

	record Accepted(UUID userId, UUID listId) {
	}

}
