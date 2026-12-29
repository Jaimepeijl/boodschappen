package nl.boodschappen.list;

import java.util.UUID;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.OperationService.Operation;
import nl.boodschappen.list.OperationService.Result;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class OperationController {

	private final OperationService operations;

	OperationController(OperationService operations) {
		this.operations = operations;
	}

	@PostMapping("/api/lists/{id}/operations")
	Result apply(@PathVariable UUID id, @RequestBody Operation operation, @AuthenticationPrincipal CurrentUser user) {
		if (operation.id() == null || operation.type() == null || operation.itemId() == null) {
			throw ApiException.badRequest("OPERATION_INVALID");
		}
		return operations.apply(id, operation, user);
	}

}
