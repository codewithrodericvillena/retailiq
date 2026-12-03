"""Read-only HTTP API for the dashboard. Also serves the built web app."""

import logging
from collections.abc import Iterator
from datetime import date, datetime
from pathlib import PurePosixPath
from typing import Annotated

import psycopg
from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from retailiq import database, reporting

WEB_DIST = database.PROJECT_ROOT / "web" / "dist"

# Only these Host headers are served. Without the check, a web page could point its own domain
# at 127.0.0.1 (DNS rebinding) and read the warehouse through the visitor's browser.
LOCAL_HOSTS = ["127.0.0.1", "localhost"]

SECURITY_HEADERS = {
    # The chart library sets element styles at run time, hence 'unsafe-inline' for styles.
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                               "img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
}

log = logging.getLogger(__name__)


class Dataset(BaseModel):
    first_date: date | None
    last_date: date | None
    regions: list[str]
    categories: list[str]
    last_loaded_at: datetime | None


class Period(BaseModel):
    start: date
    end: date


class TrendPoint(BaseModel):
    period_start: date
    is_partial: bool
    net_revenue: float
    comparison_net_revenue: float | None


class Report(BaseModel):
    period: Period
    comparison_period: Period | None
    granularity: reporting.Grain
    trend: list[TrendPoint]


class Metrics(BaseModel):
    """Defaults describe a period with no activity. Ratios are null when undefined."""

    net_revenue: float = 0
    gross_profit: float = 0
    orders: int = 0
    gross_margin: float | None = None
    average_order_value: float | None = None
    return_rate: float | None = None


class StorePerformance(BaseModel):
    store_code: str
    store_name: str
    region: str
    store_type: str
    totals: Metrics
    comparison_totals: Metrics | None


class Overview(Report):
    totals: Metrics
    comparison_totals: Metrics | None
    stores: list[StorePerformance]


class SalesMetrics(BaseModel):
    gross_sales: float = 0
    discounts: float = 0
    refunds: float = 0
    net_revenue: float = 0
    gross_profit: float = 0
    units_sold: int = 0
    gross_margin: float | None = None
    discount_rate: float | None = None
    return_rate: float | None = None


class SalesMember(BaseModel):
    """One category, region or product."""

    key: str
    name: str
    category: str | None
    totals: SalesMetrics
    comparison_totals: SalesMetrics | None


class Sales(Report):
    totals: SalesMetrics
    comparison_totals: SalesMetrics | None
    categories: list[SalesMember]
    regions: list[SalesMember]
    products: list[SalesMember]


class StockMetrics(BaseModel):
    """Stock at one count. Items are store-product pairs; cover is null without recent sales."""

    items: int = 0
    units_on_hand: int = 0
    inventory_value: float = 0
    items_below_reorder: int = 0
    items_out_of_stock: int = 0
    units_sold: int = 0
    weeks_of_cover: float | None = None


class StockMember(BaseModel):
    """One category, region or product."""

    key: str
    name: str
    category: str | None
    totals: StockMetrics
    comparison_totals: StockMetrics | None


class StockAlert(BaseModel):
    store_code: str
    store_name: str
    region: str
    product_code: str
    product_name: str
    category: str
    quantity_on_hand: int
    reorder_point: int
    is_out_of_stock: bool
    units_sold: int
    weeks_of_cover: float | None


class StockCount(BaseModel):
    snapshot_date: date
    inventory_value: float
    units_on_hand: int
    items_below_reorder: int


class Inventory(BaseModel):
    period: Period
    comparison_period: Period | None
    # Null when the data has no count on or before the end of the period.
    as_of: date | None
    comparison_as_of: date | None
    cover_weeks: int
    totals: StockMetrics
    comparison_totals: StockMetrics | None
    categories: list[StockMember]
    regions: list[StockMember]
    products: list[StockMember]
    alerts: list[StockAlert]
    trend: list[StockCount]


class CustomerTrendPoint(BaseModel):
    period_start: date
    is_partial: bool
    active_customers: int
    new_customers: int
    comparison_active_customers: int | None
    comparison_new_customers: int | None


class CustomerMetrics(BaseModel):
    """Defaults describe a period with no active customers. Ratios are null when undefined."""

    active_customers: int = 0
    new_customers: int = 0
    returning_customers: int = 0
    repeat_customers: int = 0
    orders: int = 0
    units_sold: int = 0
    net_sales: float = 0
    net_revenue: float = 0
    orders_per_customer: float | None = None
    average_order_value: float | None = None
    repeat_rate: float | None = None
    revenue_per_customer: float | None = None


class CustomerGroup(BaseModel):
    """A customer group (new, returning) or an order-count band, with its comparison."""

    key: str
    totals: CustomerMetrics
    comparison_totals: CustomerMetrics | None


class Segment(BaseModel):
    segment: str
    customers: int
    net_revenue_12m: float
    average_lifetime_value: float
    average_recency_days: float
    average_orders_12m: float


class TopCustomer(BaseModel):
    customer_code: str
    customer_name: str
    region: str
    orders: int
    net_revenue: float
    average_order_value: float | None
    last_order: date
    lifetime_value: float
    segment: str


class Customers(BaseModel):
    period: Period
    comparison_period: Period | None
    granularity: reporting.Grain
    totals: CustomerMetrics
    comparison_totals: CustomerMetrics | None
    groups: list[CustomerGroup]
    frequency: list[CustomerGroup]
    segments: list[Segment]
    top_customers: list[TopCustomer]
    # Orders with a customer attached, against all orders; the rest are anonymous.
    identified_orders: int
    all_orders: int
    trend: list[CustomerTrendPoint]


class StoreMetrics(BaseModel):
    """Defaults describe a period with no trading. Ratios are null when undefined."""

    stores_trading: int = 0
    trading_days: int = 0
    net_revenue: float = 0
    gross_profit: float = 0
    gross_sales: float = 0
    discounts: float = 0
    net_sales: float = 0
    orders: int = 0
    gross_margin: float | None = None
    average_order_value: float | None = None
    discount_rate: float | None = None
    return_rate: float | None = None
    revenue_per_day: float | None = None
    revenue_per_store: float | None = None


class StoreMember(BaseModel):
    key: str
    store_name: str
    region: str
    store_type: str
    revenue_share: float | None
    # What the stores of the same type did, the store itself included.
    peer_revenue_per_day: float | None
    peer_gross_margin: float | None
    peer_count: int
    totals: StoreMetrics
    comparison_totals: StoreMetrics | None


class RegionMetrics(BaseModel):
    stores_trading: int = 0
    net_revenue: float = 0
    gross_profit: float = 0
    net_sales: float = 0
    orders: int = 0
    gross_margin: float | None = None
    revenue_per_store: float | None = None
    return_rate: float | None = None


class RegionMember(BaseModel):
    key: str
    revenue_share: float | None
    totals: RegionMetrics
    comparison_totals: RegionMetrics | None


class EmployeeSales(BaseModel):
    employee_code: str
    employee_name: str
    job_title: str
    store_code: str | None
    store_name: str | None
    orders: int
    units_sold: int
    net_sales: float
    average_order_value: float | None
    units_per_order: float | None
    discount_rate: float | None
    comparison_net_sales: float | None


class StoreTrendPoint(BaseModel):
    store_code: str
    period_start: date
    is_partial: bool
    net_revenue: float
    comparison_net_revenue: float | None


class Stores(BaseModel):
    period: Period
    comparison_period: Period | None
    granularity: reporting.Grain
    totals: StoreMetrics
    comparison_totals: StoreMetrics | None
    stores: list[StoreMember]
    regions: list[RegionMember]
    employees: list[EmployeeSales]
    # Net sales recorded against an employee, and all net sales; online has no cashier.
    employee_net_sales: float
    all_net_sales: float
    trend: list[StoreTrendPoint]


class FinanceMetrics(BaseModel):
    """The income statement lines. Defaults describe a period with no trading."""

    gross_sales: float = 0
    discounts: float = 0
    net_sales: float = 0
    refunds: float = 0
    net_revenue: float = 0
    cost_of_goods_sold: float = 0
    gross_profit: float = 0
    gross_margin: float | None = None
    discount_rate: float | None = None
    refund_rate: float | None = None


class FinanceMember(BaseModel):
    """One category or region."""

    key: str
    totals: FinanceMetrics
    comparison_totals: FinanceMetrics | None


class RefundMetrics(BaseModel):
    returns: int = 0
    units_returned: int = 0
    refunds: float = 0


class RefundReason(BaseModel):
    key: str
    totals: RefundMetrics
    comparison_totals: RefundMetrics | None


class PaymentMetrics(BaseModel):
    payments: int = 0
    amount: float = 0
    average_payment: float | None = None
    share: float | None = None


class PaymentMethod(BaseModel):
    key: str
    totals: PaymentMetrics
    comparison_totals: PaymentMetrics | None


class FinanceTrendPoint(BaseModel):
    period_start: date
    is_partial: bool
    net_revenue: float
    gross_profit: float
    cost_of_goods_sold: float
    discounts: float
    refunds: float
    gross_margin: float | None
    comparison_net_revenue: float | None
    comparison_gross_profit: float | None
    comparison_cost_of_goods_sold: float | None
    comparison_discounts: float | None
    comparison_refunds: float | None
    comparison_gross_margin: float | None


class Finance(BaseModel):
    period: Period
    comparison_period: Period | None
    granularity: reporting.Grain
    totals: FinanceMetrics
    comparison_totals: FinanceMetrics | None
    categories: list[FinanceMember]
    regions: list[FinanceMember]
    refund_reasons: list[RefundReason]
    payment_methods: list[PaymentMethod]
    payments_total: PaymentMetrics | None
    comparison_payments_total: PaymentMetrics | None
    trend: list[FinanceTrendPoint]


class ApiError(Exception):
    """A request the API refuses, with a message that is safe to show."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def get_connection() -> Iterator[psycopg.Connection]:
    """One read-only snapshot per request, so every figure on a page agrees."""
    # Known limit: a new connection per request; add a pool when several people use it at once.
    with database.connect() as connection:
        connection.read_only = True
        connection.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
        with connection.transaction():
            yield connection


Connection = Annotated[psycopg.Connection, Depends(get_connection)]
ShortText = Annotated[str | None, Query(max_length=50)]


def get_selection(
    connection: Connection,
    start: date,
    end: date,
    compare: reporting.Comparison = "previous_year",
    region: ShortText = None,
) -> reporting.Selection:
    """The filters every report shares, checked against the data that exists."""
    if end < start:
        raise ApiError(422, "invalid_dates", "The end date is before the start date.")
    available = reporting.dataset(connection)
    if available["first_date"] is None:
        raise ApiError(409, "no_data", "The warehouse has no data yet.")
    first, last = available["first_date"], available["last_date"]
    if start < first or end > last:
        raise ApiError(422, "invalid_dates", f"Choose dates between {first} and {last}.")
    if region is not None and region not in available["regions"]:
        raise ApiError(422, "unknown_region", "Unknown region.")
    return reporting.Selection(reporting.Period(start, end), compare, region, first)


Selected = Annotated[reporting.Selection, Depends(get_selection)]

# The interactive documentation pages load scripts from other sites, so they are off.
app = FastAPI(title="RetailIQ API", version="1", docs_url=None, redoc_url=None)
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=LOCAL_HOSTS)


@app.middleware("http")
async def add_response_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.update(SECURITY_HEADERS)
    # Built assets have content hashes in their names, so a browser may keep them.
    if request.url.path.startswith("/assets/") and response.status_code == 200:
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return response


def error_response(status: int, code: str, message: str) -> JSONResponse:
    """Every error has the same shape, whatever raised it."""
    headers = {"Retry-After": "10"} if status == 503 else None
    return JSONResponse(
        {"error": {"code": code, "message": message}}, status_code=status, headers=headers)


@app.exception_handler(ApiError)
def handle_api_error(request: Request, error: ApiError) -> JSONResponse:
    return error_response(error.status, error.code, error.message)


@app.exception_handler(RequestValidationError)
def handle_invalid_request(request: Request, error: RequestValidationError) -> JSONResponse:
    fields = ", ".join(sorted({str(item["loc"][-1]) for item in error.errors()}))
    return error_response(422, "invalid_request", f"Check these values: {fields}.")


@app.exception_handler(HTTPException)
def handle_http_error(request: Request, error: HTTPException) -> JSONResponse:
    code = "not_found" if error.status_code == 404 else "request_failed"
    return error_response(error.status_code, code, str(error.detail))


@app.exception_handler(psycopg.Error)
def handle_database_error(request: Request, error: psycopg.Error) -> JSONResponse:
    """Log the detail and give the client a safe, actionable message."""
    log.error("Database error on %s", request.url.path, exc_info=error)
    if isinstance(error, psycopg.OperationalError):
        return error_response(503, "database_unavailable", "The warehouse database is unavailable.")
    if isinstance(error, (psycopg.errors.UndefinedTable, psycopg.errors.InvalidSchemaName)):
        return error_response(
            503, "not_set_up", "The warehouse is not set up. Run init-db, ingest and transform.")
    return error_response(500, "query_failed", "The report query failed.")


@app.get("/api/dataset", response_model=Dataset)
def read_dataset(connection: Connection) -> dict:
    return reporting.dataset(connection)


@app.get("/api/overview", response_model=Overview)
def read_overview(connection: Connection, selection: Selected) -> dict:
    return _serialisable(reporting.overview(connection, selection), Metrics)


@app.get("/api/sales", response_model=Sales)
def read_sales(
    connection: Connection,
    selection: Selected,
    category: ShortText = None,
    grain: reporting.Grain | None = None,
) -> dict:
    check_category(connection, category)
    return _serialisable(reporting.sales(connection, selection, category, grain), SalesMetrics)


@app.get("/api/inventory", response_model=Inventory)
def read_inventory(
    connection: Connection, selection: Selected, category: ShortText = None
) -> dict:
    check_category(connection, category)
    return _serialisable(reporting.inventory(connection, selection, category), StockMetrics)


@app.get("/api/customers", response_model=Customers)
def read_customers(
    connection: Connection, selection: Selected, grain: reporting.Grain | None = None
) -> dict:
    return _serialisable(reporting.customers(connection, selection, grain), CustomerMetrics)


@app.get("/api/stores", response_model=Stores)
def read_stores(
    connection: Connection, selection: Selected, grain: reporting.Grain | None = None
) -> dict:
    return _serialisable(reporting.stores(connection, selection, grain), StoreMetrics)


@app.get("/api/finance", response_model=Finance)
def read_finance(
    connection: Connection, selection: Selected, grain: reporting.Grain | None = None
) -> dict:
    return _serialisable(reporting.finance(connection, selection, grain), FinanceMetrics)


def check_category(connection: psycopg.Connection, category: str | None) -> None:
    if category is not None and category not in reporting.dataset(connection)["categories"]:
        raise ApiError(422, "unknown_category", "Unknown category.")


def _serialisable(report: dict, metrics: type[BaseModel]) -> dict:
    """Turn periods into mappings and give an inactive period zero totals."""
    previous = report["comparison_period"]
    return {
        **report,
        "period": vars(report["period"]),
        "comparison_period": vars(previous) if previous else None,
        "totals": report["totals"] or metrics(),
    }


class SinglePageApp(StaticFiles):
    """Serve index.html for page addresses such as /sales, so reloads and links work."""

    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except HTTPException as error:
            page = PurePosixPath(path.replace("\\", "/"))
            is_page = not page.suffix and page.parts[:1] != ("api",)
            if error.status_code == 404 and is_page:
                return await super().get_response("index.html", scope)
            raise


if WEB_DIST.is_dir():
    app.mount("/", SinglePageApp(directory=WEB_DIST, html=True), name="web")
