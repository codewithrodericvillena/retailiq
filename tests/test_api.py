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


def client_for(connection):
    def use_test_database():
        with database.connect(connection.info.dbname) as fresh, fresh.transaction():
            yield fresh

    app.dependency_overrides[get_connection] = use_test_database
    return TestClient(app)


@pytest.fixture
def client(loaded_warehouse):
    yield client_for(loaded_warehouse)
    app.dependency_overrides.clear()


def overview(client, **parameters):
    response = client.get("/api/overview", params={"start": FIRST, "end": LAST, **parameters})
    assert response.status_code == 200, response.text
    return response.json()


def test_totals_match_the_source_control_totals(client, landing):
    expected = Counter()
    for path in landing.glob("*/manifest.json"):
        expected.update(json.loads(path.read_text())["clean"])

    report = overview(client)

    revenue = (expected["net_sales_cents"] - expected["refund_cents"]) / 100
    assert report["totals"]["net_revenue"] == pytest.approx(revenue, abs=0.001)


def test_figures_match_the_facts_and_add_up(client, loaded_warehouse):
    report = overview(client)
    orders, profit = loaded_warehouse.execute("""
        SELECT (SELECT count(DISTINCT (source_system, transaction_id)) FROM gold.fact_sales),
               (SELECT sum(gross_profit) FROM gold.fact_sales)
               - (SELECT sum(refund_amount - cost_amount) FROM gold.fact_returns)""").fetchone()

    totals = report["totals"]
    assert totals["orders"] == orders
    assert totals["gross_profit"] == pytest.approx(float(profit), abs=0.001)
    for measure in ("net_revenue", "gross_profit", "orders"):
        assert sum(s["totals"][measure] for s in report["stores"]) == pytest.approx(
            totals[measure])
    assert sum(p["net_revenue"] for p in report["trend"]) == pytest.approx(totals["net_revenue"])
    revenue = [s["totals"]["net_revenue"] for s in report["stores"]]
    assert revenue == sorted(revenue, reverse=True)


def test_region_filter_limits_every_figure(client):
    everything = overview(client)
    north = overview(client, region="North")

    assert {s["region"] for s in north["stores"]} == {"North"}
    assert 0 < north["totals"]["net_revenue"] < everything["totals"]["net_revenue"]
    assert sum(p["net_revenue"] for p in north["trend"]) == pytest.approx(
        north["totals"]["net_revenue"])


def test_previous_period_comparison_equals_querying_that_period(client):
    march = overview(client, start="2026-03-01", end=LAST, compare="previous_period")
    earlier = overview(client, start="2026-01-29", end="2026-02-28", compare="previous_period")

    assert march["comparison_period"] == {"start": "2026-01-29", "end": "2026-02-28"}
    assert march["comparison_totals"] == earlier["totals"]
    assert march["granularity"] == "day"
    assert sum(p["comparison_net_revenue"] for p in march["trend"]) == pytest.approx(
        earlier["totals"]["net_revenue"])


def test_no_comparison_is_reported_when_data_does_not_reach_back(client):
    report = overview(client, compare="previous_year")

    assert report["comparison_period"] is None
    assert report["comparison_totals"] is None
    assert [p["comparison_net_revenue"] for p in report["trend"]] == [None, None, None]
    assert [s["comparison_totals"] for s in report["stores"]] == [None] * len(report["stores"])


def test_a_month_cut_by_the_range_is_marked_partial(client):
    report = overview(client, start="2026-01-15", end=LAST)

    assert [p["is_partial"] for p in report["trend"]] == [True, False, False]


@pytest.mark.parametrize("parameters", [
    {"start": "2026-02-01", "end": "2026-01-01"},
    {"start": "2020-01-01", "end": LAST},
    {"start": FIRST, "end": LAST, "region": "Atlantis"},
    {"start": FIRST, "end": LAST, "compare": "something"},
    {"start": "soon", "end": LAST},
])
def test_invalid_requests_are_refused(client, parameters):
    assert client.get("/api/overview", params=parameters).status_code == 422


def test_empty_warehouse_reports_no_data(warehouse):
    try:
        client = client_for(warehouse)

        assert client.get("/api/dataset").json()["first_date"] is None
        response = client.get("/api/overview", params={"start": FIRST, "end": LAST})
        assert response.status_code == 409
    finally:
        app.dependency_overrides.clear()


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
