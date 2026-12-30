package nl.boodschappen;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.HashMap;
import java.util.Map;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** One browser: remembers its cookies and sends the CSRF header, like the Angular app does. */
public class Api {

	public record Response(int status, JsonNode body, HttpResponse<String> raw) {

		public String text(String field) {
			return body.path(field).asString();
		}

	}

	private static final HttpClient HTTP = HttpClient.newHttpClient();

	private static final JsonMapper JSON = new JsonMapper();

	private final String baseUrl;

	private final Map<String, String> cookies = new HashMap<>();

	private final Map<String, String> headers = new HashMap<>();

	public Api(int port) {
		this.baseUrl = "http://localhost:" + port;
		get("/api/session");
	}

	public Api header(String name, String value) {
		headers.put(name, value);
		return this;
	}

	public Api without(String cookie) {
		cookies.remove(cookie);
		return this;
	}

	public boolean hasCookie(String name) {
		return cookies.containsKey(name);
	}

	public Response get(String path) {
		return send("GET", path, null);
	}

	public Response post(String path, Object body) {
		return send("POST", path, body);
	}

	public Response patch(String path, Object body) {
		return send("PATCH", path, body);
	}

	public Response delete(String path) {
		return send("DELETE", path, null);
	}

	/** Makes an account, or uses a link in another way, and is logged in afterwards. */
	public Response acceptLink(String path, Object input) {
		return post("/api/links/" + path.substring("/welkom/".length()) + "/accept", input);
	}

	/** Opens the live connection. Close it at the end of the test. */
	public EventStream events() {
		try {
			var response = HTTP.send(HttpRequest.newBuilder(URI.create(baseUrl + "/api/events")).header("Cookie", cookieHeader()).build(),
					HttpResponse.BodyHandlers.ofLines());
			if (response.statusCode() != 200) {
				throw new IllegalStateException("Status " + response.statusCode());
			}
			return new EventStream(response);
		}
		catch (IOException e) {
			throw new IllegalStateException(e);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(e);
		}
	}

	private String cookieHeader() {
		return String.join("; ", cookies.entrySet().stream().map(c -> c.getKey() + "=" + c.getValue()).toList());
	}

	public Response send(String method, String path, Object body) {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(baseUrl + path))
			.header("Content-Type", "application/json")
			.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
					: HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)));
		headers.forEach(request::header);
		synchronized (cookies) {
			if (!cookies.isEmpty()) {
				request.header("Cookie", cookieHeader());
			}
			if (cookies.containsKey("XSRF-TOKEN")) {
				request.header("X-XSRF-TOKEN", cookies.get("XSRF-TOKEN"));
			}
		}
		try {
			HttpResponse<String> response = HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString());
			synchronized (cookies) {
				for (String cookie : response.headers().allValues("Set-Cookie")) {
					String[] pair = cookie.split(";")[0].split("=", 2);
					if (pair[1].isEmpty()) {
						cookies.remove(pair[0]);
					}
					else {
						cookies.put(pair[0], pair[1]);
					}
				}
			}
			String type = response.headers().firstValue("Content-Type").orElse("");
			JsonNode json = type.contains("json") ? JSON.readTree(response.body()) : JSON.nullNode();
			return new Response(response.statusCode(), json, response);
		}
		catch (IOException e) {
			throw new IllegalStateException(e);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(e);
		}
	}

}
