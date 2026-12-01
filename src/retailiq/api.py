"""Read-only HTTP API for the dashboard. Also serves the built web app."""

import logging
from collections.abc import Iterator
from datetime import date, datetime
from typing import Annotated, Literal

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from retailiq import database, reporting

WEB_DIST = database.PROJECT_ROOT / "web" / "dist"

log = logging.getLogger(__name__)


class Dataset(BaseModel):
    first_date: date | None
    last_date: date | None
    regions: list[str]
    last_loaded_at: datetime | None


class Period(BaseModel):
    start: date
    end: date


class Metrics(BaseModel):
    """Defaults describe a period with no activity. Ratios are null when undefined."""

    net_revenue: float = 0
    gross_profit: float = 0
    orders: int = 0
    gross_margin: float | None = None
    average_order_value: float | None = None
    return_rate: float | None = None


class TrendPoint(BaseModel):
    period_start: date
    is_partial: bool
    net_revenue: float
    comparison_net_revenue: float | None


class StorePerformance(BaseModel):
    store_code: str
    store_name: str
    region: str
    store_type: str
    totals: Metrics
    comparison_totals: Metrics | None


class Overview(BaseModel):
    period: Period
    comparison_period: Period | None
    granularity: Literal["day", "month"]
    totals: Metrics
    comparison_totals: Metrics | None
    trend: list[TrendPoint]
    stores: list[StorePerformance]


def get_connection() -> Iterator[psycopg.Connection]:
    """One read-only snapshot per request, so every figure on a page agrees."""
    # shortcut: a new connection per request; add a pool when several people use it at once.
    with database.connect() as connection:
        connection.read_only = True
        connection.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
        with connection.transaction():
            yield connection


Connection = Annotated[psycopg.Connection, Depends(get_connection)]

app = FastAPI(title="RetailIQ API", version="1")


@app.exception_handler(psycopg.Error)
def handle_database_error(request: Request, error: psycopg.Error) -> JSONResponse:
    """Log the detail and give the client a safe, actionable message."""
    log.error("Database error on %s", request.url.path, exc_info=error)
    if isinstance(error, psycopg.OperationalError):
        detail = "The warehouse database is unavailable."
    elif isinstance(error, (psycopg.errors.UndefinedTable, psycopg.errors.InvalidSchemaName)):
        detail = "The warehouse is not set up. Run init-db, ingest and transform."
    else:
        return JSONResponse({"detail": "The report query failed."}, status_code=500)
    return JSONResponse({"detail": detail}, status_code=503)


@app.get("/api/dataset", response_model=Dataset)
def read_dataset(connection: Connection) -> dict:
    return reporting.dataset(connection)


@app.get("/api/overview", response_model=Overview)
def read_overview(
    connection: Connection,
    start: date,
    end: date,
    compare: reporting.Comparison = "previous_year",
    region: Annotated[str | None, Query(max_length=50)] = None,
) -> dict:
    if end < start:
        raise HTTPException(422, "The end date is before the start date.")
    available = reporting.dataset(connection)
    if available["first_date"] is None:
        raise HTTPException(409, "The warehouse has no data yet.")
    if start < available["first_date"] or end > available["last_date"]:
        raise HTTPException(
            422, f"Choose dates between {available['first_date']} and {available['last_date']}.")
    if region is not None and region not in available["regions"]:
        raise HTTPException(422, "Unknown region.")

    report = reporting.overview(
        connection, reporting.Period(start, end), compare, region, available["first_date"])
    return {
        **report,
        "period": vars(report["period"]),
        "comparison_period": report["comparison_period"] and vars(report["comparison_period"]),
        "totals": report["totals"] or Metrics(),
    }


if WEB_DIST.is_dir():
    app.mount("/", StaticFiles(directory=WEB_DIST, html=True), name="web")
