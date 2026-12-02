"""Read side: report queries over the analytics marts."""

import calendar
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

import psycopg
from psycopg.rows import dict_row

from retailiq.database import SQL_DIR

Comparison = Literal["previous_year", "previous_period"]
Grain = Literal["day", "month", "year"]

# Longer ranges are charted by month unless the reader chooses otherwise.
MAX_DAILY_TREND_DAYS = 62

# Weeks of selling that "weeks of cover" is measured over. The reports state it in their
# definitions, so change both together.
COVER_WEEKS = 8

# The customer report lists this many top customers; the page shows ten and offers the rest.
TOP_CUSTOMERS = 50

# The store report lists this many employees, highest net sales first.
EMPLOYEE_LIMIT = 100


@dataclass(frozen=True)
class Period:
    start: date
    end: date

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1


@dataclass(frozen=True)
class Selection:
    """What a report covers, and what it is compared with."""

    period: Period
    comparison: Comparison
    region: str | None
    first_date: date

    @property
    def comparison_period(self) -> Period | None:
        """None when the data does not reach back over the whole earlier period."""
        previous = comparison_period(self.period, self.comparison)[0]
        return previous if previous.start >= self.first_date else None


def comparison_period(period: Period, comparison: Comparison) -> tuple[Period, str]:
    """The period to compare against, and the SQL interval that maps it onto the selected one."""
    if comparison == "previous_period":
        length = timedelta(days=period.days)
        return Period(period.start - length, period.end - length), f"{period.days} days"
    earlier = Period(_year_before(period.start), _year_before(period.end, keep_month_end=True))
    return earlier, "1 year"


def _year_before(day: date, *, keep_month_end: bool = False) -> date:
    year = day.year - 1
    last_day = calendar.monthrange(year, day.month)[1]
    ends_month = day.day == calendar.monthrange(day.year, day.month)[1]
    return date(year, day.month, last_day if keep_month_end and ends_month
                else min(day.day, last_day))


def default_grain(period: Period) -> Grain:
    return "day" if period.days <= MAX_DAILY_TREND_DAYS else "month"


def dataset(connection: psycopg.Connection) -> dict:
    return _query(connection, "dataset", {})[0]


def overview(connection: psycopg.Connection, selection: Selection) -> dict:
    rows = _query(connection, "store_performance", _range_parameters(selection))
    totals = {row["period"]: row for row in rows if row["store_code"] is None}
    stores = {(row["period"], row["store_code"]): row for row in rows if row["store_code"]}
    grain = default_grain(selection.period)
    return {
        **_header(selection),
        "granularity": grain,
        "totals": totals.get("current"),
        "comparison_totals": totals.get("comparison"),
        "trend": _trend(connection, selection, grain, category=None),
        # Rows arrive ordered by revenue, which is the ranking order.
        "stores": [
            {**row, "totals": row, "comparison_totals": stores.get(("comparison", code))}
            for (kind, code), row in stores.items() if kind == "current"
        ],
    }


def sales(
    connection: psycopg.Connection,
    selection: Selection,
    category: str | None,
    grain: Grain | None,
) -> dict:
    parameters = {**_range_parameters(selection), "category": category}
    rows = _query(connection, "sales_breakdown", parameters)
    by_key = {(row["period"], row["breakdown"], row["member"]): row for row in rows}

    def members(breakdown: str) -> list[dict]:
        return [
            {
                "key": row["member"],
                "name": row["name"],
                "category": row["product_category"],
                "totals": row,
                "comparison_totals": by_key.get(("comparison", breakdown, row["member"])),
            }
            for row in rows
            if row["period"] == "current" and row["breakdown"] == breakdown
        ]

    grain = grain or default_grain(selection.period)
    return {
        **_header(selection),
        "granularity": grain,
        "totals": by_key.get(("current", "total", None)),
        "comparison_totals": by_key.get(("comparison", "total", None)),
        "trend": _trend(connection, selection, grain, category),
        "categories": members("category"),
        "regions": members("region"),
        "products": members("product"),
    }


def inventory(
    connection: psycopg.Connection, selection: Selection, category: str | None
) -> dict:
    """Stock at the latest weekly count in the period, beside the count a year or period earlier."""
    comparison = selection.comparison_period
    counts = {row["period"]: row["as_of"] for row in _query(connection, "inventory_counts", {
        "end": selection.period.end,
        "comparison_end": comparison.end if comparison else None,
    })}
    as_of, comparison_as_of = counts["current"], counts["comparison"]
    report = {
        **_header(selection),
        "as_of": as_of,
        "comparison_as_of": comparison_as_of,
        "cover_weeks": COVER_WEEKS,
        "totals": None, "comparison_totals": None,
        "categories": [], "regions": [], "products": [], "alerts": [], "trend": [],
    }
    if as_of is None:
        return report  # the data has no count on or before the period's end

    stock = {"region": selection.region, "category": category, "cover_weeks": COVER_WEEKS}
    rows = _query(connection, "inventory_breakdown",
                  {**stock, "as_of": as_of, "comparison_as_of": comparison_as_of})
    by_key = {(row["period"], row["breakdown"], row["member"]): row for row in rows}

    def members(breakdown: str) -> list[dict]:
        return [
            {
                "key": row["member"],
                "name": row["name"],
                "category": row["product_category"],
                "totals": row,
                "comparison_totals": by_key.get(("comparison", breakdown, row["member"])),
            }
            for row in rows
            if row["period"] == "current" and row["breakdown"] == breakdown
        ]

    return {
        **report,
        "totals": by_key.get(("current", "total", None)),
        "comparison_totals": by_key.get(("comparison", "total", None)),
        "categories": members("category"),
        "regions": members("region"),
        "products": members("product"),
        "alerts": _query(connection, "inventory_alerts", {**stock, "as_of": as_of}),
        "trend": _query(connection, "inventory_trend", {
            "start": selection.period.start, "end": selection.period.end,
            "region": selection.region, "category": category,
        }),
    }


def customers(
    connection: psycopg.Connection, selection: Selection, grain: Grain | None
) -> dict:
    """Active customers, new against returning, RFM segments and top customers.

    Only orders with a customer attached count. Segments are as at the end of the period.
    """
    grain = grain or default_grain(selection.period)
    rows = _query(connection, "customer_summary", _range_parameters(selection))
    by_key = {(row["period"], row["breakdown"], row["member"]): row for row in rows}

    def members(breakdown: str) -> list[dict]:
        return [
            {
                "key": row["member"],
                "totals": row,
                "comparison_totals": by_key.get(("comparison", breakdown, row["member"])),
            }
            for row in rows
            if row["period"] == "current" and row["breakdown"] == breakdown
        ]

    scope = {"region": selection.region}
    coverage = _query(connection, "customer_coverage", {
        "start": selection.period.start, "end": selection.period.end})[0]
    return {
        **_header(selection),
        "granularity": grain,
        "totals": by_key.get(("current", "total", "total")),
        "comparison_totals": by_key.get(("comparison", "total", "total")),
        "groups": members("group"),
        "frequency": members("frequency"),
        "segments": _query(connection, "customer_segments",
                           {**scope, "as_of": selection.period.end}),
        "top_customers": _query(connection, "top_customers", {
            **scope, "start": selection.period.start, "end": selection.period.end,
            "limit": TOP_CUSTOMERS}),
        "identified_orders": coverage["identified_orders"],
        "all_orders": coverage["all_orders"],
        "trend": _query(connection, "customer_trend", {
            "start": selection.period.start,
            "end": selection.period.end,
            "grain": grain,
            "shift_by": comparison_period(selection.period, selection.comparison)[1],
            "region": selection.region,
            "first_date": selection.first_date,
        }),
    }


def stores(
    connection: psycopg.Connection, selection: Selection, grain: Grain | None
) -> dict:
    """Branch comparison, regional performance, employee sales and a revenue trend per store."""
    grain = grain or default_grain(selection.period)
    parameters = _range_parameters(selection)
    rows = _query(connection, "store_comparison", parameters)
    by_key = {(row["period"], row["member"]): row for row in rows}
    regions = _query(connection, "region_comparison", parameters)
    earlier_regions = {row["region"]: row for row in regions if row["period"] == "comparison"}
    coverage = _query(connection, "employee_coverage", {
        "start": selection.period.start, "end": selection.period.end,
        "region": selection.region})[0]
    return {
        **_header(selection),
        "granularity": grain,
        "totals": by_key.get(("current", "total")),
        "comparison_totals": by_key.get(("comparison", "total")),
        # Rows arrive ordered by revenue, which is the ranking order.
        "stores": [
            {
                "key": row["member"],
                **{field: row[field] for field in (
                    "store_name", "region", "store_type", "revenue_share",
                    "peer_revenue_per_day", "peer_gross_margin", "peer_count")},
                "totals": row,
                "comparison_totals": by_key.get(("comparison", row["member"])),
            }
            for row in rows if row["period"] == "current" and row["member"] != "total"
        ],
        "regions": [
            {"key": row["region"], "revenue_share": row["revenue_share"], "totals": row,
             "comparison_totals": earlier_regions.get(row["region"])}
            for row in regions if row["period"] == "current"
        ],
        "employees": _query(connection, "employee_sales", {
            **parameters, "limit": EMPLOYEE_LIMIT}),
        "employee_net_sales": coverage["attributed_net_sales"],
        "all_net_sales": coverage["all_net_sales"],
        "trend": _query(connection, "store_trend", {
            "start": selection.period.start,
            "end": selection.period.end,
            "grain": grain,
            "shift_by": comparison_period(selection.period, selection.comparison)[1],
            "region": selection.region,
            "first_date": selection.first_date,
        }),
    }


def finance(
    connection: psycopg.Connection, selection: Selection, grain: Grain | None
) -> dict:
    """The income statement, profitability by category and region, refunds and payments."""
    grain = grain or default_grain(selection.period)
    parameters = _range_parameters(selection)
    rows = _query(connection, "finance_summary", parameters)
    by_key = {(row["period"], row["breakdown"], row["member"]): row for row in rows}
    payments = {(row["period"], row["member"]): row
                for row in _query(connection, "payment_methods", parameters)}
    refunds = _query(connection, "refunds_by_reason", parameters)
    earlier_refunds = {row["reason"]: row for row in refunds if row["period"] == "comparison"}

    def members(breakdown: str) -> list[dict]:
        return [
            {
                "key": row["member"],
                "totals": row,
                "comparison_totals": by_key.get(("comparison", breakdown, row["member"])),
            }
            for row in rows
            if row["period"] == "current" and row["breakdown"] == breakdown
        ]

    return {
        **_header(selection),
        "granularity": grain,
        "totals": by_key.get(("current", "total", "total")),
        "comparison_totals": by_key.get(("comparison", "total", "total")),
        "categories": members("category"),
        "regions": members("region"),
        "refund_reasons": [
            {"key": row["reason"], "totals": row,
             "comparison_totals": earlier_refunds.get(row["reason"])}
            for row in refunds if row["period"] == "current"
        ],
        "payment_methods": [
            {"key": method, "totals": row,
             "comparison_totals": payments.get(("comparison", method))}
            for (period, method), row in payments.items()
            if period == "current" and method != "total"
        ],
        "payments_total": payments.get(("current", "total")),
        "comparison_payments_total": payments.get(("comparison", "total")),
        "trend": _query(connection, "finance_trend", {
            "start": selection.period.start,
            "end": selection.period.end,
            "grain": grain,
            "shift_by": comparison_period(selection.period, selection.comparison)[1],
            "region": selection.region,
            "first_date": selection.first_date,
        }),
    }


def _header(selection: Selection) -> dict:
    return {"period": selection.period, "comparison_period": selection.comparison_period}


def _range_parameters(selection: Selection) -> dict:
    previous = selection.comparison_period
    return {
        "start": selection.period.start,
        "end": selection.period.end,
        "comparison_start": previous.start if previous else None,
        "comparison_end": previous.end if previous else None,
        "region": selection.region,
    }


def _trend(
    connection: psycopg.Connection, selection: Selection, grain: Grain, category: str | None
) -> list[dict]:
    return _query(connection, "revenue_trend", {
        "start": selection.period.start,
        "end": selection.period.end,
        "grain": grain,
        "shift_by": comparison_period(selection.period, selection.comparison)[1],
        "region": selection.region,
        "category": category,
        "first_date": selection.first_date,
    })


def _query(connection: psycopg.Connection, name: str, parameters: dict) -> list[dict]:
    statement = (SQL_DIR / "analytics" / f"{name}.sql").read_text(encoding="utf-8")
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(statement, parameters).fetchall()
