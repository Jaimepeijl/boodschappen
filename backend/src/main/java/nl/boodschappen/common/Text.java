package nl.boodschappen.common;

/** Cleans up text that people type. */
public final class Text {

	private Text() {
	}

	/** Trimmed text of 1 to max characters. */
	public static String required(String value, int max, String errorCode) {
		String text = optional(value, max, errorCode);
		if (text == null) {
			throw ApiException.badRequest(errorCode);
		}
		return text;
	}

	/** Trimmed text of at most max characters; blank becomes null. */
	public static String optional(String value, int max, String errorCode) {
		if (value == null || value.isBlank()) {
			return null;
		}
		String text = value.strip();
		// PostgreSQL cannot store the character 0.
		if (text.length() > max || text.indexOf('\0') >= 0) {
			throw ApiException.badRequest(errorCode);
		}
		return text;
	}

}
