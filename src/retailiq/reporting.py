"""Read side: report queries over the analytics mart."""

import calendar
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

import psycopg
from psycopg.rows import dict_row

from retailiq.database import SQL_DIR

Comparison = Literal["previous_year", "previous_period"]

# Longer ranges are charted by month so the trend stays readable.
MAX_DAILY_TREND_DAYS = 62


@dataclass(frozen=True)
class Period:
    start: date
    end: date

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1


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


def dataset(connection: psycopg.Connection) -> dict:
    return _query(connection, "dataset", {})[0]


def overview(
    connection: psycopg.Connection,
    period: Period,
    comparison: Comparison,
    region: str | None,
    first_date: date,
) -> dict:
    previous, shift_by = comparison_period(period, comparison)
    # Totals are only comparable when the data covers the whole comparison period.
    comparable = previous.start >= first_date
    parameters = {
        "start": period.start,
        "end": period.end,
        "comparison_start": previous.start if comparable else None,
        "comparison_end": previous.end if comparable else None,
        "region": region,
    }
    rows = _query(connection, "store_performance", parameters)
    totals = {row["period"]: row for row in rows if row["store_code"] is None}
    stores = {(row["period"], row["store_code"]): row for row in rows if row["store_code"]}
    granularity = "day" if period.days <= MAX_DAILY_TREND_DAYS else "month"
    trend = _query(connection, "revenue_trend", {
        "start": period.start, "end": period.end, "grain": granularity,
        "shift_by": shift_by, "region": region, "first_date": first_date,
    })
    return {
        "period": period,
        "comparison_period": previous if comparable else None,
        "granularity": granularity,
        "totals": totals.get("current"),
        "comparison_totals": totals.get("comparison"),
        "trend": trend,
        # Rows arrive ordered by revenue, which is the ranking order.
        "stores": [
            {**row, "totals": row, "comparison_totals": stores.get(("comparison", code))}
            for (kind, code), row in stores.items() if kind == "current"
        ],
    }


def _query(connection: psycopg.Connection, name: str, parameters: dict) -> list[dict]:
    statement = (SQL_DIR / "analytics" / f"{name}.sql").read_text(encoding="utf-8")
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(statement, parameters).fetchall()
