package nl.boodschappen.statistics;

import java.time.DateTimeException;
import java.time.YearMonth;
import nl.boodschappen.account.CurrentUser;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.list.ListAccess;
import nl.boodschappen.statistics.Statistics.Month;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Only for members of the household. */
@RestController
class StatisticsController {

	private final Statistics statistics;

	private final ListAccess access;

	StatisticsController(Statistics statistics, ListAccess access) {
		this.statistics = statistics;
		this.access = access;
	}

	@GetMapping("/api/statistics")
	Month month(@RequestParam(required = false) String month, @AuthenticationPrincipal CurrentUser user) {
		return statistics.of(access.requireHousehold(user), user.id(), parse(month));
	}

	private static YearMonth parse(String month) {
		// Java also accepts years that the database does not know.
		if (month == null || !month.matches("[0-9]{4}-[0-9]{2}")) {
			throw ApiException.badRequest("PERIOD_INVALID");
		}
		try {
			return YearMonth.parse(month);
		}
		catch (DateTimeException e) {
			throw ApiException.badRequest("PERIOD_INVALID");
		}
	}

}
