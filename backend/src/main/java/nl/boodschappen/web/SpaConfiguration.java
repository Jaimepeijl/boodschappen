package nl.boodschappen.web;

import java.io.IOException;
import java.time.Duration;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/** Serves the Angular app, including addresses that only exist in the Angular router. */
@Configuration
class SpaConfiguration implements WebMvcConfigurer {

	private static final String STATIC_FILES = "classpath:/static/";

	@Override
	public void addViewControllers(ViewControllerRegistry registry) {
		registry.addViewController("/").setViewName("forward:/index.html");
	}

	@Override
	public void addResourceHandlers(ResourceHandlerRegistry registry) {
		// The name of these files changes with their content, so they can be cached for good.
		registry.addResourceHandler("/{name:.+-[A-Z0-9]{8}\\.(?:js|css)}")
			.addResourceLocations(STATIC_FILES)
			.setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable());
		// Everything else must be checked each time, otherwise phones miss updates.
		registry.addResourceHandler("/**")
			.addResourceLocations(STATIC_FILES)
			.setCacheControl(CacheControl.noCache())
			.resourceChain(true)
			.addResolver(new AppRouteResolver());
	}

	private static class AppRouteResolver extends PathResourceResolver {

		@Override
		protected Resource getResource(String path, Resource location) throws IOException {
			Resource found = super.getResource(path, location);
			if (found != null) {
				return found;
			}
			boolean appRoute = !path.matches("(api|actuator)(/.*)?")
					&& !path.substring(path.lastIndexOf('/') + 1).contains(".");
			return appRoute ? super.getResource("index.html", location) : null;
		}

	}

}
