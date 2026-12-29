package nl.boodschappen.live;

import nl.boodschappen.account.CurrentUser;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
class LiveController {

	private final LiveConnections connections;

	LiveController(LiveConnections connections) {
		this.connections = connections;
	}

	@GetMapping("/api/events")
	ResponseEntity<SseEmitter> events(@AuthenticationPrincipal CurrentUser user) {
		SseEmitter emitter = new SseEmitter(0L);
		connections.add(user.id(), emitter);
		return ResponseEntity.ok().contentType(MediaType.TEXT_EVENT_STREAM).cacheControl(CacheControl.noCache()).body(emitter);
	}

}
