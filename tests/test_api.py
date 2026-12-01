"""The report API against a loaded warehouse: figures must equal the facts and the sources."""

import json
from collections import Counter
from datetime import date

import psycopg
import pytest
from fastapi.testclient import TestClient

from retailiq import database
from retailiq.api import app, get_connection
from retailiq.reporting import Period, comparison_period

FIRST, LAST = "2026-01-01", "2026-03-31"
SUMS = ("gross_sales", "discounts", "refunds", "net_revenue", "gross_profit", "units_sold")


def client_for(connection):
    def use_test_database():
        with database.connect(connection.info.dbname) as fresh, fresh.transaction():
            yield fresh

    app.dependency_overrides[get_connection] = use_test_database
    return TestClient(app, base_url="http://localhost")


@pytest.fixture
def client(loaded_warehouse):
    yield client_for(loaded_warehouse)
    app.dependency_overrides.clear()


def report(client, name, **parameters):
    response = client.get(f"/api/{name}", params={"start": FIRST, "end": LAST, **parameters})
    assert response.status_code == 200, response.text
    return response.json()


def overview(client, **parameters):
    return report(client, "overview", **parameters)


def sales(client, **parameters):
    return report(client, "sales", **parameters)


def total(rows, measure):
    return sum(row["totals"][measure] for row in rows)


def test_totals_match_the_source_control_totals(client, landing):
    expected = Counter()
    for path in landing.glob("*/manifest.json"):
        expected.update(json.loads(path.read_text())["clean"])
    revenue = (expected["net_sales_cents"] - expected["refund_cents"]) / 100

    assert overview(client)["totals"]["net_revenue"] == pytest.approx(revenue, abs=0.001)
    assert sales(client)["totals"]["net_revenue"] == pytest.approx(revenue, abs=0.001)


def test_figures_match_the_facts_and_add_up(client, loaded_warehouse):
    result = overview(client)
    orders, profit = loaded_warehouse.execute("""
        SELECT (SELECT count(DISTINCT (source_system, transaction_id)) FROM gold.fact_sales),
               (SELECT sum(gross_profit) FROM gold.fact_sales)
               - (SELECT sum(refund_amount - cost_amount) FROM gold.fact_returns)""").fetchone()

    totals = result["totals"]
    assert totals["orders"] == orders
    assert totals["gross_profit"] == pytest.approx(float(profit), abs=0.001)
    for measure in ("net_revenue", "gross_profit", "orders"):
        assert total(result["stores"], measure) == pytest.approx(totals[measure])
    assert sum(p["net_revenue"] for p in result["trend"]) == pytest.approx(totals["net_revenue"])
    revenue = [s["totals"]["net_revenue"] for s in result["stores"]]
    assert revenue == sorted(revenue, reverse=True)


def test_every_sales_breakdown_adds_up_to_the_total(client):
    result = sales(client)

    for breakdown in ("categories", "regions", "products"):
        for measure in SUMS:
            assert total(result[breakdown], measure) == pytest.approx(
                result["totals"][measure]), f"{breakdown} {measure}"
    assert sum(p["net_revenue"] for p in result["trend"]) == pytest.approx(
        result["totals"]["net_revenue"])


def test_product_figures_match_the_facts(client, loaded_warehouse):
    best = sales(client)["products"][0]
    units, gross, discounts, refunds = loaded_warehouse.execute("""
        SELECT sum(f.quantity), sum(f.gross_amount), sum(f.discount_amount),
               (SELECT coalesce(sum(r.refund_amount), 0)
                FROM gold.fact_returns AS r JOIN gold.dim_product AS q USING (product_key)
                WHERE q.product_code = %(code)s)
        FROM gold.fact_sales AS f JOIN gold.dim_product AS p USING (product_key)
        WHERE p.product_code = %(code)s""", {"code": best["key"]}).fetchone()

    figures = best["totals"]
    assert figures["units_sold"] == units
    assert figures["net_revenue"] == pytest.approx(float(gross - discounts - refunds))


def test_category_filter_limits_every_sales_figure(client):
    everything = sales(client)
    apparel = sales(client, category="Apparel")

    expected = next(c for c in everything["categories"] if c["key"] == "Apparel")
    assert apparel["totals"] == expected["totals"]
    assert {p["category"] for p in apparel["products"]} == {"Apparel"}
    assert sum(p["net_revenue"] for p in apparel["trend"]) == pytest.approx(
        apparel["totals"]["net_revenue"])


def test_sales_trend_can_be_daily_monthly_or_yearly(client):
    lengths = {grain: len(sales(client, grain=grain)["trend"])
               for grain in ("day", "month", "year")}
    [year] = sales(client, grain="year")["trend"]

    assert lengths == {"day": 90, "month": 3, "year": 1}
    assert year["is_partial"] is True
    assert sales(client)["granularity"] == "month"


def test_region_filter_limits_every_figure(client):
    everything = overview(client)
    north = overview(client, region="North")

    assert {s["region"] for s in north["stores"]} == {"North"}
    assert 0 < north["totals"]["net_revenue"] < everything["totals"]["net_revenue"]
    assert sum(p["net_revenue"] for p in north["trend"]) == pytest.approx(
        north["totals"]["net_revenue"])
    assert sales(client, region="North")["totals"]["net_revenue"] == pytest.approx(
        north["totals"]["net_revenue"])


def test_previous_period_comparison_equals_querying_that_period(client):
    march = overview(client, start="2026-03-01", end=LAST, compare="previous_period")
    earlier = overview(client, start="2026-01-29", end="2026-02-28", compare="previous_period")

    assert march["comparison_period"] == {"start": "2026-01-29", "end": "2026-02-28"}
    assert march["comparison_totals"] == earlier["totals"]
    assert march["granularity"] == "day"
    assert sum(p["comparison_net_revenue"] for p in march["trend"]) == pytest.approx(
        earlier["totals"]["net_revenue"])


def test_sales_members_carry_their_own_comparison(client):
    march = sales(client, start="2026-03-01", end=LAST, compare="previous_period")
    earlier = sales(client, start="2026-01-29", end="2026-02-28", compare="previous_period")

    before = {p["key"]: p["totals"] for p in earlier["products"]}
    for product in march["products"]:
        assert product["comparison_totals"] == before.get(product["key"])


def test_no_comparison_is_reported_when_data_does_not_reach_back(client):
    result = overview(client, compare="previous_year")

    assert result["comparison_period"] is None
    assert result["comparison_totals"] is None
    assert [p["comparison_net_revenue"] for p in result["trend"]] == [None, None, None]
    assert [s["comparison_totals"] for s in result["stores"]] == [None] * len(result["stores"])
    assert sales(client)["comparison_totals"] is None


def test_a_month_cut_by_the_range_is_marked_partial(client):
    result = overview(client, start="2026-01-15", end=LAST)

    assert [p["is_partial"] for p in result["trend"]] == [True, False, False]


@pytest.mark.parametrize(("name", "parameters"), [
    ("overview", {"start": "2026-02-01", "end": "2026-01-01"}),
    ("overview", {"start": "2020-01-01", "end": LAST}),
    ("overview", {"start": FIRST, "end": LAST, "region": "Atlantis"}),
    ("overview", {"start": FIRST, "end": LAST, "compare": "something"}),
    ("overview", {"start": "soon", "end": LAST}),
    ("sales", {"start": FIRST, "end": LAST, "category": "Furniture"}),
    ("sales", {"start": FIRST, "end": LAST, "grain": "week"}),
    ("sales", {"start": FIRST, "end": LAST, "region": "x" * 51}),
])
def test_invalid_requests_are_refused_in_one_error_shape(client, name, parameters):
    response = client.get(f"/api/{name}", params=parameters)

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] and error["message"]


def test_empty_warehouse_reports_no_data(warehouse):
    try:
        client = client_for(warehouse)

        dataset = client.get("/api/dataset").json()
        assert (dataset["first_date"], dataset["categories"]) == (None, [])
        response = client.get("/api/sales", params={"start": FIRST, "end": LAST})
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "no_data"
    finally:
        app.dependency_overrides.clear()


def test_uninitialised_database_gives_a_safe_message(create_warehouse):
    connection = create_warehouse()
    connection.execute("DROP SCHEMA analytics CASCADE")
    try:
        response = client_for(connection).get("/api/dataset")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "not_set_up"
    assert response.headers["Retry-After"] == "10"
    assert "analytics" not in response.text


def test_requests_for_another_host_name_are_refused():
    response = TestClient(app, base_url="http://attacker.example").get("/api/dataset")

    assert response.status_code == 400


def test_responses_carry_security_headers_and_docs_are_off():
    client = TestClient(app, base_url="http://localhost")

    response = client.get("/api/nothing-here")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert "swagger" not in client.get("/docs").text.lower()


def test_request_connections_cannot_write(warehouse, monkeypatch):
    monkeypatch.setenv("PGDATABASE", warehouse.info.dbname)
    connections = get_connection()
    connection = next(connections)

    with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
        connection.execute("DELETE FROM gold.fact_sales")


@pytest.mark.parametrize(("period", "comparison", "expected"), [
    (Period(date(2026, 3, 1), date(2026, 3, 31)), "previous_period",
     Period(date(2026, 1, 29), date(2026, 2, 28))),
    (Period(date(2025, 2, 1), date(2025, 2, 28)), "previous_year",
     Period(date(2024, 2, 1), date(2024, 2, 29))),
    (Period(date(2028, 2, 29), date(2028, 3, 15)), "previous_year",
     Period(date(2027, 2, 28), date(2027, 3, 15))),
])
def test_comparison_period(period, comparison, expected):
    assert comparison_period(period, comparison)[0] == expected
