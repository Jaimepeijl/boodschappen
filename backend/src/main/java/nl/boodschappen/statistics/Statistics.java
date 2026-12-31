package nl.boodschappen.statistics;

import static nl.boodschappen.common.Times.utc;

import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import nl.boodschappen.list.ListAccess;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** What a household bought in a month, how often it went shopping and where. */
@Component
class Statistics {

	private static final ZoneId ZONE = ZoneId.of("Europe/Amsterdam");

	private static final int MOST_BOUGHT = 10;

	/** Only from lists the viewer can open. Deleted lists count on purpose: tidying up does not erase the past. */
	private static final String PRODUCTS = """
			select (array_agg(p.product_name order by p.bought_at desc, p.id))[1] as name, sum(p.amount) as amount, count(*) as times
			from purchase p join (select l.id, %s as role from shopping_list l) l on l.id = p.list_id and l.role is not null
			where p.household_id = :household and p.list_type = 'BOODSCHAPPEN' and p.voided_at is null
			  and p.bought_at >= :from and p.bought_at < :to
			group by lower(p.product_name) order by amount desc, times desc, lower(p.product_name) limit %d"""
		.formatted(ListAccess.ROLE, MOST_BOUGHT);

	/** The whole household, without products or lists: those may be private. */
	private static final String TRIPS = """
			select count(*) filter (where people > 1) as together, count(*) filter (where people = 1 and answered) as alone,
			  count(*) filter (where people = 1 and not answered) as unknown
			from (select t.answered_at is not null as answered, (select count(*) from (
			    select bought_by from purchase where trip_id = t.id
			    union select user_id from trip_participant where trip_id = t.id) present) as people
			  from shopping_trip t where t.household_id = :household and t.started_at >= :from and t.started_at < :to) trips""";

	/** The row of a deleted store stays, so that its name is still known. A trip without any store comes last. */
	private static final String STORES = """
			select (array_agg(s.name order by s.deleted_at desc nulls first))[1] as name, count(distinct t.id) as trips
			from shopping_trip t left join purchase p on p.trip_id = t.id and p.store_id is not null left join store s on s.id = p.store_id
			where t.household_id = :household and t.started_at >= :from and t.started_at < :to
			group by lower(s.name) order by lower(s.name) is null, trips desc, lower(s.name)""";

	private final JdbcClient jdbc;

	Statistics(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	@Transactional(readOnly = true)
	Month of(UUID household, UUID viewer, YearMonth month) {
		return new Month(select(PRODUCTS, household, month).param("user", viewer).query(Product.class).list(),
				select(TRIPS, household, month).query(TripCount.class).single(), select(STORES, household, month).query(Store.class).list());
	}

	private JdbcClient.StatementSpec select(String sql, UUID household, YearMonth month) {
		return jdbc.sql(sql).param("household", household).param("from", start(month)).param("to", start(month.plusMonths(1)));
	}

	private static OffsetDateTime start(YearMonth month) {
		return utc(month.atDay(1).atStartOfDay(ZONE).toInstant());
	}

	record Month(List<Product> products, TripCount trips, List<Store> stores) {
	}

	/** The amount adds up how many were bought; the times how often it was checked off. */
	record Product(String name, int amount, int times) {
	}

	record TripCount(int together, int alone, int unknown) {
	}

	/** Without a name, no supermarket was selected during the whole trip. */
	record Store(String name, int trips) {
	}

}
