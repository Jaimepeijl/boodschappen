package nl.boodschappen.account;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Pattern;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;

/** Rules for names and passwords. The Angular app shows the same rules. */
final class Credentials {

	private static final Pattern USERNAME = Pattern.compile("[a-z0-9._-]{3,32}");

	private static final int MIN_PASSWORD_LENGTH = 10;

	/** bcrypt cannot handle more. */
	private static final int MAX_PASSWORD_BYTES = 72;

	private Credentials() {
	}

	static String normalize(String username) {
		return username == null ? "" : username.strip().toLowerCase(Locale.ROOT);
	}

	static boolean isValidUsername(String normalized) {
		return USERNAME.matcher(normalized).matches();
	}

	static String username(String raw) {
		String username = normalize(raw);
		if (!isValidUsername(username)) {
			throw ApiException.badRequest("USERNAME_INVALID");
		}
		return username;
	}

	static String displayName(String raw) {
		return Text.required(raw, 40, "DISPLAY_NAME_INVALID");
	}

	static boolean fitsBcrypt(String password) {
		return password != null && password.getBytes(StandardCharsets.UTF_8).length <= MAX_PASSWORD_BYTES;
	}

	static String password(String password) {
		if (!fitsBcrypt(password) || password.length() < MIN_PASSWORD_LENGTH) {
			throw ApiException.badRequest("PASSWORD_INVALID");
		}
		return password;
	}

}
