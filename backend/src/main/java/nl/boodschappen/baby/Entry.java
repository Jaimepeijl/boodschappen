package nl.boodschappen.baby;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Set;
import java.util.UUID;
import nl.boodschappen.common.ApiException;
import nl.boodschappen.common.Text;
import nl.boodschappen.common.Times;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** Something recorded about the baby. {@code by} is the name of who recorded it. */
record Entry(UUID id, String type, String detail, Integer amountMl, String note, Instant startedAt, Instant endedAt, String by) {

	private static final String FEEDING = "VOEDING";

	private static final String BOTTLE = "FLES";

	private static final String NAPPY = "LUIER";

	private static final String SLEEP = "SLAAP";

	private static final String NOTE = "NOTITIE";

	private static final Set<String> SIDES = Set.of("LINKS", "RECHTS", BOTTLE);

	private static final Set<String> CONTENTS = Set.of("NAT", "VIES", "ALLEBEI");

	private static final int MAX_AMOUNT = 500;

	private static final Instant EARLIEST = Instant.parse("2000-01-01T00:00:00Z");

	static Entry create(UUID id, ObjectNode fields, Instant now) {
		return new Entry(id, null, null, null, null, null, null, null).with(fields, now);
	}

	/** A missing field stays as it is and null clears it. A new kind clears what no longer fits. */
	Entry with(ObjectNode changes, Instant now) {
		String newType = changes.has("type") ? text(changes.get("type")) : type;
		boolean sameType = newType != null && newType.equals(type);
		String newDetail = changes.has("detail") ? text(changes.get("detail")) : sameType ? detail : null;
		boolean bottle = FEEDING.equals(newType) && BOTTLE.equals(newDetail);
		boolean sleep = SLEEP.equals(newType);
		Integer newAmount = changes.has("amountMl") ? amount(changes.get("amountMl")) : bottle ? amountMl : null;
		String newNote = changes.has("note") ? Text.optional(text(changes.get("note")), 500, "NOTE_INVALID") : note;
		Instant start = changes.has("startedAt") ? time(changes.get("startedAt")) : startedAt;
		Instant end = changes.has("endedAt") ? time(changes.get("endedAt")) : sleep ? endedAt : null;
		boolean detailFits = switch (newType) {
			case FEEDING -> newDetail != null && SIDES.contains(newDetail);
			case NAPPY -> newDetail != null && CONTENTS.contains(newDetail);
			case SLEEP -> newDetail == null;
			case NOTE -> newDetail == null && newNote != null;
			case null, default -> false;
		};
		if (!detailFits || start == null || newAmount != null && !bottle || end != null && (!sleep || end.isBefore(start))) {
			throw invalid();
		}
		Instant newStart = notAhead(start, now);
		Instant newEnd = end == null ? null : notAhead(end, now);
		if (newEnd != null && newEnd.isBefore(newStart)) {
			// Only because of the correction of the end.
			newEnd = newStart;
		}
		return new Entry(id, newType, newDetail, newAmount, newNote, newStart, newEnd, by);
	}

	static ApiException invalid() {
		return ApiException.badRequest("ENTRY_INVALID");
	}

	private static Instant notAhead(Instant time, Instant now) {
		return time.isAfter(now.plus(Times.MAX_AHEAD)) ? now : time;
	}

	private static String text(JsonNode value) {
		if (value.isNull()) {
			return null;
		}
		if (!value.isString()) {
			throw invalid();
		}
		return value.stringValue();
	}

	private static Integer amount(JsonNode value) {
		if (value.isNull()) {
			return null;
		}
		if (!value.isIntegralNumber() || !value.canConvertToInt() || value.intValue() < 1 || value.intValue() > MAX_AMOUNT) {
			throw invalid();
		}
		return value.intValue();
	}

	private static Instant time(JsonNode value) {
		String text = text(value);
		if (text == null) {
			return null;
		}
		try {
			Instant time = Instant.parse(text).truncatedTo(ChronoUnit.MICROS);
			if (time.isBefore(EARLIEST)) {
				throw invalid();
			}
			return time;
		}
		catch (DateTimeParseException e) {
			throw invalid();
		}
	}

}
