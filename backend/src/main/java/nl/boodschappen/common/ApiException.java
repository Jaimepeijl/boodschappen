package nl.boodschappen.common;

import org.springframework.http.HttpStatus;
import org.springframework.web.ErrorResponseException;

/** An error with a fixed code, which the app turns into a Dutch message. */
public class ApiException extends ErrorResponseException {

	private ApiException(HttpStatus status, String code) {
		super(status);
		getBody().setProperty("code", code);
	}

	public static ApiException badRequest(String code) {
		return new ApiException(HttpStatus.BAD_REQUEST, code);
	}

	public static ApiException unauthorized(String code) {
		return new ApiException(HttpStatus.UNAUTHORIZED, code);
	}

	public static ApiException forbidden() {
		return new ApiException(HttpStatus.FORBIDDEN, "NOT_ALLOWED");
	}

	public static ApiException notFound() {
		return notFound("NOT_FOUND");
	}

	public static ApiException notFound(String code) {
		return new ApiException(HttpStatus.NOT_FOUND, code);
	}

	public static ApiException conflict(String code) {
		return new ApiException(HttpStatus.CONFLICT, code);
	}

	public static ApiException gone(String code) {
		return new ApiException(HttpStatus.GONE, code);
	}

	public static ApiException tooManyRequests() {
		return new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS");
	}

}
