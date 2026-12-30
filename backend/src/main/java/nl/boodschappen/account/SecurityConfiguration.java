package nl.boodschappen.account;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
class SecurityConfiguration {

	@Bean
	Clock clock() {
		return Clock.systemUTC();
	}

	@Bean
	PasswordEncoder passwordEncoder() {
		return new BCryptPasswordEncoder();
	}

	@Bean
	@Order(1)
	SecurityFilterChain apiSecurity(HttpSecurity http, Sessions sessions, UserRepository users) throws Exception {
		return http
			.securityMatcher("/api/**")
			.authorizeHttpRequests(requests -> requests
				// The end of a live connection; its start was checked.
				.dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
				.requestMatchers(HttpMethod.GET, "/api/status", "/api/session", "/api/links/*").permitAll()
				.requestMatchers(HttpMethod.POST, "/api/login", "/api/links/*/accept").permitAll()
				.anyRequest().authenticated())
			.csrf(csrf -> csrf.spa())
			// Without these two, every visiting bot would leave a session in the database.
			.requestCache(AbstractHttpConfigurer::disable)
			.securityContext(context -> context.securityContextRepository(new RequestAttributeSecurityContextRepository()))
			.addFilterBefore(new CurrentUserFilter(sessions, users), AnonymousAuthenticationFilter.class)
			.exceptionHandling(errors -> errors.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
			.formLogin(AbstractHttpConfigurer::disable)
			.httpBasic(AbstractHttpConfigurer::disable)
			.logout(AbstractHttpConfigurer::disable)
			.build();
	}

	/**
	 * The app's own files, which everyone may read. They give no CSRF cookie: browsers fetch the service
	 * worker and the manifest without cookies, and a new token would replace the one the app is just using.
	 */
	@Bean
	@Order(2)
	SecurityFilterChain filesSecurity(HttpSecurity http) throws Exception {
		return http
			.authorizeHttpRequests(requests -> requests.anyRequest().permitAll())
			.csrf(AbstractHttpConfigurer::disable)
			.requestCache(AbstractHttpConfigurer::disable)
			.securityContext(context -> context.securityContextRepository(new RequestAttributeSecurityContextRepository()))
			.formLogin(AbstractHttpConfigurer::disable)
			.httpBasic(AbstractHttpConfigurer::disable)
			.logout(AbstractHttpConfigurer::disable)
			.build();
	}

	/** Reads the user again on every API request, so a removed user is logged out at once. */
	private static class CurrentUserFilter extends OncePerRequestFilter {

		private final Sessions sessions;

		private final UserRepository users;

		CurrentUserFilter(Sessions sessions, UserRepository users) {
			this.sessions = sessions;
			this.users = users;
		}

		@Override
		protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
				throws ServletException, IOException {
			AppUser current = sessions.userId(request).flatMap(users::find).orElse(null);
			String expected = request.getHeader("X-User");
			if (current != null && expected != null && !expected.equals(current.id().toString())) {
				// Another tab logged in as someone else: never act in the name of the wrong person.
				response.setStatus(HttpStatus.CONFLICT.value());
				response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
				response.getWriter().write("{\"status\":409,\"code\":\"USER_CHANGED\"}");
				return;
			}
			if (current != null) {
				SecurityContext context = SecurityContextHolder.createEmptyContext();
				context.setAuthentication(
						UsernamePasswordAuthenticationToken.authenticated(new CurrentUser(current.id()), null, List.of()));
				SecurityContextHolder.setContext(context);
			}
			chain.doFilter(request, response);
		}

	}

}
