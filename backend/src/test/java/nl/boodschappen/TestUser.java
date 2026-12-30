package nl.boodschappen;

import java.util.Map;
import nl.boodschappen.account.StartupLinks;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;

/** With TEST_USER=true (make run-user) the temporary database starts with an account. Never part of the real app. */
@TestConfiguration(proxyBeanMethods = false)
@ConditionalOnBooleanProperty("test.user")
class TestUser {

	private static final Logger log = LoggerFactory.getLogger(TestUser.class);

	static final String USERNAME = "test";

	static final String PASSWORD = "testtesttest";

	/** Before StartupLinks, which would otherwise log a link that no longer works. */
	@Bean
	@Order(Ordered.HIGHEST_PRECEDENCE)
	ApplicationRunner createTestUser(StartupLinks links, Environment environment) {
		return args -> links.firstAccountPath().ifPresent(path -> {
			Api api = new Api(environment.getRequiredProperty("local.server.port", Integer.class));
			int status = api.acceptLink(path,
					Map.of("username", USERNAME, "displayName", "Test", "password", PASSWORD, "householdName", "Testgezin")).status();
			if (status != 200) {
				throw new IllegalStateException("Could not make the test user: status " + status);
			}
			log.info("Log in as {} / {}", USERNAME, PASSWORD);
		});
	}

}
