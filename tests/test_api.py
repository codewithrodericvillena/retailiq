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


def inventory(client, **parameters):
    return report(client, "inventory", **parameters)


def customers(client, **parameters):
    return report(client, "customers", **parameters)


def stores(client, **parameters):
    return report(client, "stores", **parameters)


def finance(client, **parameters):
    return report(client, "finance", **parameters)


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
    ("inventory", {"start": FIRST, "end": LAST, "category": "Furniture"}),
    ("sales", {"start": FIRST, "end": LAST, "grain": "week"}),
    ("customers", {"start": FIRST, "end": LAST, "grain": "week"}),
    ("stores", {"start": FIRST, "end": LAST, "grain": "week"}),
    ("finance", {"start": FIRST, "end": LAST, "grain": "week"}),
    ("sales", {"start": FIRST, "end": LAST, "region": "x" * 51}),
])
def test_invalid_requests_are_refused_in_one_error_shape(client, name, parameters):
    response = client.get(f"/api/{name}", params=parameters)

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] and error["message"]


# Counts are taken on Mondays. 30 March 2026 is the last one in the data.
LAST_COUNT = date(2026, 3, 30)
STOCK_SUMS = ("items", "units_on_hand", "inventory_value", "items_below_reorder",
              "items_out_of_stock", "units_sold")


def count_in_facts(connection, day, region=None):
    """Stock for one count, read straight from the fact table."""
    query = """
        SELECT count(*), sum(f.quantity_on_hand), sum(f.inventory_value),
               count(*) FILTER (WHERE f.quantity_on_hand <= f.reorder_point),
               count(*) FILTER (WHERE f.quantity_on_hand = 0)
        FROM gold.fact_inventory AS f
        JOIN gold.dim_store AS s USING (store_key)
        WHERE f.date_key = etl.date_key(%(day)s)
          AND (%(region)s::text IS NULL OR s.region = %(region)s::text)"""
    return connection.execute(query, {"day": day, "region": region}).fetchone()


def test_inventory_reads_the_latest_count_and_matches_the_facts(client, loaded_warehouse):
    result = inventory(client)
    items, units, value, below, empty = count_in_facts(loaded_warehouse, LAST_COUNT)

    assert result["as_of"] == LAST_COUNT.isoformat()
    totals = result["totals"]
    assert (totals["items"], totals["units_on_hand"], totals["items_below_reorder"],
            totals["items_out_of_stock"]) == (items, units, below, empty)
    assert totals["inventory_value"] == pytest.approx(float(value), abs=0.001)


def test_every_inventory_breakdown_adds_up_to_the_total(client):
    result = inventory(client)

    for breakdown in ("categories", "regions", "products"):
        for measure in STOCK_SUMS:
            assert total(result[breakdown], measure) == pytest.approx(
                result["totals"][measure]), f"{breakdown} {measure}"
    values = [m["totals"]["inventory_value"] for m in result["products"]]
    assert values == sorted(values, reverse=True)


def test_weeks_of_cover_uses_the_eight_weeks_of_sales_before_the_count(client, loaded_warehouse):
    result = inventory(client)
    query = """
        SELECT coalesce(sum(quantity), 0) FROM gold.fact_sales
        WHERE date_key BETWEEN etl.date_key(%(day)s - 56) AND etl.date_key(%(day)s - 1)"""
    sold = loaded_warehouse.execute(query, {"day": LAST_COUNT}).fetchone()[0]

    totals = result["totals"]
    assert result["cover_weeks"] == 8
    assert totals["units_sold"] == sold
    assert totals["weeks_of_cover"] == pytest.approx(totals["units_on_hand"] / (sold / 8))


def test_alerts_list_every_item_at_or_below_its_reorder_point_most_urgent_first(client):
    result = inventory(client)
    alerts = result["alerts"]

    assert len(alerts) == result["totals"]["items_below_reorder"]
    assert all(a["quantity_on_hand"] <= a["reorder_point"] for a in alerts)
    assert sum(a["is_out_of_stock"] for a in alerts) == result["totals"]["items_out_of_stock"]
    stockouts = [a["is_out_of_stock"] for a in alerts]
    assert stockouts == sorted(stockouts, reverse=True)
    cover = [a["weeks_of_cover"] for a in alerts
             if not a["is_out_of_stock"] and a["weeks_of_cover"] is not None]
    assert cover == sorted(cover)


def test_inventory_history_has_one_point_per_weekly_count(client):
    result = inventory(client)

    dates = [date.fromisoformat(p["snapshot_date"]) for p in result["trend"]]
    assert len(dates) == 13 and dates[-1] == LAST_COUNT
    assert all(d.weekday() == 0 for d in dates)
    last = result["trend"][-1]
    assert last["inventory_value"] == pytest.approx(result["totals"]["inventory_value"])
    assert last["items_below_reorder"] == result["totals"]["items_below_reorder"]


def test_a_period_that_ends_between_counts_reads_the_count_before_it(client):
    result = inventory(client, start="2026-02-01", end="2026-02-26")

    assert result["as_of"] == "2026-02-23"
    assert result["trend"][-1]["snapshot_date"] == "2026-02-23"


def test_a_period_before_the_first_count_reports_no_stock(client):
    result = inventory(client, start="2026-01-01", end="2026-01-03")

    assert result["as_of"] is None
    assert result["totals"]["items"] == 0
    assert (result["products"], result["alerts"], result["trend"]) == ([], [], [])


def test_inventory_is_compared_with_the_count_at_the_end_of_the_earlier_period(client):
    march = inventory(client, start="2026-03-01", end=LAST, compare="previous_period")
    earlier = inventory(client, start="2026-01-29", end="2026-02-28", compare="previous_period")

    assert march["comparison_as_of"] == earlier["as_of"] == "2026-02-23"
    assert march["comparison_totals"] == earlier["totals"]
    assert inventory(client)["comparison_totals"] is None  # data does not reach back a year


def test_inventory_filters_limit_every_figure(client, loaded_warehouse):
    everything = inventory(client)
    apparel = inventory(client, category="Apparel")
    north = inventory(client, region="North")

    expected = next(c for c in everything["categories"] if c["key"] == "Apparel")
    assert apparel["totals"]["inventory_value"] == expected["totals"]["inventory_value"]
    assert {p["category"] for p in apparel["products"]} == {"Apparel"}
    assert {a["category"] for a in apparel["alerts"]} == {"Apparel"}
    items, _, value, *_ = count_in_facts(loaded_warehouse, LAST_COUNT, region="North")
    assert north["totals"]["items"] == items
    assert north["totals"]["inventory_value"] == pytest.approx(float(value), abs=0.001)
    assert {a["region"] for a in north["alerts"]} == {"North"}


CUSTOMER_SEGMENTS = ["Champions", "Loyal", "Promising", "Needs attention", "At risk",
                     "Hibernating"]
IN_PERIOD = "f.date_key BETWEEN etl.date_key(%(start)s) AND etl.date_key(%(end)s)"


def test_customer_totals_match_the_facts(client, loaded_warehouse):
    result = customers(client)
    totals = result["totals"]
    window = {"start": date.fromisoformat(FIRST), "end": date.fromisoformat(LAST)}

    active, orders, units, net_sales = loaded_warehouse.execute(f"""
        SELECT count(DISTINCT c.customer_code),
               count(DISTINCT (f.source_system, f.transaction_id)),
               sum(f.quantity), sum(f.net_amount)
        FROM gold.fact_sales AS f JOIN gold.dim_customer AS c USING (customer_key)
        WHERE f.customer_key > 0 AND {IN_PERIOD}""", window).fetchone()
    refunds = loaded_warehouse.execute(f"""
        SELECT coalesce(sum(refund_amount), 0) FROM gold.fact_returns AS f
        WHERE f.customer_key > 0 AND {IN_PERIOD}""", window).fetchone()[0]

    assert (totals["active_customers"], totals["orders"], totals["units_sold"]) == (
        active, orders, units)
    assert totals["net_sales"] == pytest.approx(float(net_sales), abs=0.001)
    assert totals["net_revenue"] == pytest.approx(float(net_sales - refunds), abs=0.001)
    assert totals["average_order_value"] == pytest.approx(float(net_sales) / orders)
    assert totals["orders_per_customer"] == pytest.approx(orders / active)


def test_customer_groups_add_up_to_the_total(client):
    result = customers(client)
    totals = result["totals"]

    assert [g["key"] for g in result["groups"]] == ["new", "returning"]
    assert [g["key"] for g in result["frequency"]] == [
        "1 order", "2 orders", "3 to 4 orders", "5 or more orders"]
    for breakdown in ("groups", "frequency"):
        for measure in ("active_customers", "orders", "net_revenue"):
            assert total(result[breakdown], measure) == pytest.approx(
                totals[measure]), f"{breakdown} {measure}"
    assert totals["new_customers"] + totals["returning_customers"] == totals["active_customers"]
    assert 0 < totals["new_customers"] < totals["active_customers"]
    new = result["groups"][0]["totals"]
    assert new["active_customers"] == totals["new_customers"]


def test_new_customers_signed_up_inside_the_period(client, loaded_warehouse):
    march = customers(client, start="2026-03-01", end=LAST)

    expected = loaded_warehouse.execute("""
        SELECT count(DISTINCT c.customer_code)
        FROM gold.fact_sales AS f JOIN gold.dim_customer AS c USING (customer_key)
        WHERE f.customer_key > 0 AND f.date_key >= 20260301
          AND c.signup_date BETWEEN '2026-03-01' AND '2026-03-31'""").fetchone()[0]
    assert march["totals"]["new_customers"] == expected


def test_every_active_customer_is_in_exactly_one_segment(client, loaded_warehouse):
    result = customers(client)

    assert [s["segment"] for s in result["segments"]] == CUSTOMER_SEGMENTS
    scored = loaded_warehouse.execute(
        "SELECT count(*) FROM analytics.customer_rfm(%s)", [date.fromisoformat(LAST)]
    ).fetchone()[0]
    assert sum(s["customers"] for s in result["segments"]) == scored
    assert scored >= result["totals"]["active_customers"]


def test_rfm_scores_follow_the_customers_and_ties_share_a_score(loaded_warehouse):
    rows = loaded_warehouse.execute("""
        SELECT orders_12m, frequency_score, recency_days, recency_score, segment
        FROM analytics.customer_rfm(%s)""", [date.fromisoformat(LAST)]).fetchall()

    assert {score for _, score, *_ in rows} <= {1, 2, 3, 4, 5}
    by_orders, by_recency = {}, {}
    for orders, frequency_score, days, recency_score, _ in rows:
        by_orders.setdefault(orders, set()).add(frequency_score)
        by_recency.setdefault(days, set()).add(recency_score)
    assert all(len(scores) == 1 for scores in by_orders.values())
    assert all(len(scores) == 1 for scores in by_recency.values())
    # More orders never scores lower; more recent never scores lower.
    frequency = sorted((o, min(s)) for o, s in by_orders.items())
    assert [s for _, s in frequency] == sorted(s for _, s in frequency)
    recency = sorted(((-d, min(s)) for d, s in by_recency.items()))
    assert [s for _, s in recency] == sorted(s for _, s in recency)
    champions = [r for r in rows if r[4] == "Champions"]
    assert all(r[1] >= 4 and r[3] >= 4 for r in champions)


def test_top_customers_are_ranked_by_period_revenue(client, loaded_warehouse):
    result = customers(client)
    top = result["top_customers"]

    revenue = [c["net_revenue"] for c in top]
    assert revenue == sorted(revenue, reverse=True) and len(top) <= 50
    best = top[0]
    net, refunds = loaded_warehouse.execute("""
        SELECT (SELECT sum(f.net_amount) FROM gold.fact_sales AS f
                JOIN gold.dim_customer AS c USING (customer_key)
                WHERE c.customer_code = %(code)s),
               (SELECT coalesce(sum(r.refund_amount), 0) FROM gold.fact_returns AS r
                JOIN gold.dim_customer AS c USING (customer_key)
                WHERE c.customer_code = %(code)s)""", {"code": best["customer_code"]}).fetchone()
    assert best["lifetime_value"] == pytest.approx(float(net - refunds), abs=0.001)
    assert best["segment"] in CUSTOMER_SEGMENTS
    assert "email" not in json.dumps(top).lower()


def test_customer_report_says_how_many_orders_have_no_customer(client):
    result = customers(client)

    assert result["identified_orders"] == result["totals"]["orders"]
    assert result["all_orders"] == overview(client)["totals"]["orders"]
    assert result["identified_orders"] < result["all_orders"]


def test_customer_trend_counts_each_customer_once_per_bucket(client, loaded_warehouse):
    result = customers(client)

    assert result["granularity"] == "month"
    assert len(result["trend"]) == 3
    march = result["trend"][-1]
    expected = loaded_warehouse.execute("""
        SELECT count(DISTINCT c.customer_code)
        FROM gold.fact_sales AS f JOIN gold.dim_customer AS c USING (customer_key)
        WHERE f.customer_key > 0 AND f.date_key BETWEEN 20260301 AND 20260331""").fetchone()[0]
    assert march["active_customers"] == expected
    assert all(p["new_customers"] <= p["active_customers"] for p in result["trend"])
    assert all(p["comparison_active_customers"] is None for p in result["trend"])


def test_customer_regions_split_the_customers_without_overlap(client):
    everyone = customers(client)

    regions = client.get("/api/dataset").json()["regions"]
    split = [customers(client, region=r)["totals"]["active_customers"] for r in regions]
    assert sum(split) == everyone["totals"]["active_customers"]
    assert customers(client, region="North")["segments"] != everyone["segments"]


def test_customer_comparison_is_the_same_report_for_the_earlier_period(client):
    march = customers(client, start="2026-03-01", end=LAST, compare="previous_period")
    earlier = customers(client, start="2026-01-29", end="2026-02-28", compare="previous_period")

    assert march["comparison_totals"] == earlier["totals"]
    assert march["granularity"] == "day"


def test_store_figures_match_the_overview_and_the_facts(client, loaded_warehouse):
    result = stores(client)
    everything = overview(client)

    assert result["totals"]["net_revenue"] == pytest.approx(everything["totals"]["net_revenue"])
    assert result["totals"]["gross_profit"] == pytest.approx(everything["totals"]["gross_profit"])
    assert result["totals"]["orders"] == everything["totals"]["orders"]
    gross, discounts = loaded_warehouse.execute(
        "SELECT sum(gross_amount), sum(discount_amount) FROM gold.fact_sales").fetchone()
    assert result["totals"]["gross_sales"] == pytest.approx(float(gross), abs=0.001)
    assert result["totals"]["discount_rate"] == pytest.approx(float(discounts / gross))
    for measure in ("net_revenue", "gross_profit", "orders"):
        assert total(result["stores"], measure) == pytest.approx(result["totals"][measure])
    revenue = [s["totals"]["net_revenue"] for s in result["stores"]]
    assert revenue == sorted(revenue, reverse=True)
    assert sum(s["revenue_share"] for s in result["stores"]) == pytest.approx(1)


def test_regions_add_up_to_the_total_and_split_the_stores(client):
    result = stores(client)

    for measure in ("net_revenue", "gross_profit", "orders", "stores_trading"):
        assert total(result["regions"], measure) == pytest.approx(result["totals"][measure])
    assert sum(r["revenue_share"] for r in result["regions"]) == pytest.approx(1)
    online = next(r for r in result["regions"] if r["key"] == "Online")
    assert online["totals"]["revenue_per_store"] == pytest.approx(online["totals"]["net_revenue"])


def test_stores_are_compared_with_stores_of_the_same_type(client):
    result = stores(client)

    physical = [s for s in result["stores"] if s["store_type"] == "Physical"]
    days = sum(s["totals"]["trading_days"] for s in physical)
    revenue = sum(s["totals"]["net_revenue"] for s in physical)
    assert all(s["peer_revenue_per_day"] == pytest.approx(revenue / days) for s in physical)
    assert all(s["peer_count"] == len(physical) for s in physical)
    online = next(s for s in result["stores"] if s["store_type"] == "Online")
    assert online["peer_count"] == 1
    assert online["peer_revenue_per_day"] == pytest.approx(online["totals"]["revenue_per_day"])
    for store in result["stores"]:
        totals = store["totals"]
        assert totals["revenue_per_day"] == pytest.approx(
            totals["net_revenue"] / totals["trading_days"])


def test_employee_sales_come_from_till_sales_and_match_the_facts(client, loaded_warehouse):
    result = stores(client)
    employees = result["employees"]

    assert employees and all(e["store_code"] != "ONLINE" for e in employees)
    sales_made = [e["net_sales"] for e in employees]
    assert sales_made == sorted(sales_made, reverse=True)
    best = employees[0]
    net, orders = loaded_warehouse.execute("""
        SELECT sum(f.net_amount), count(DISTINCT (f.source_system, f.transaction_id))
        FROM gold.fact_sales AS f JOIN gold.dim_employee AS e USING (employee_key)
        WHERE e.employee_code = %s""", [best["employee_code"]]).fetchone()
    assert best["net_sales"] == pytest.approx(float(net), abs=0.001)
    assert best["orders"] == orders
    assert result["employee_net_sales"] == pytest.approx(sum(sales_made))
    assert result["employee_net_sales"] < result["all_net_sales"]  # online has no cashier
    all_sales = loaded_warehouse.execute(
        "SELECT sum(net_amount) FROM gold.fact_sales").fetchone()[0]
    assert result["all_net_sales"] == pytest.approx(float(all_sales), abs=0.001)


def test_each_store_has_a_point_for_every_period(client):
    result = stores(client)

    codes = {s["key"] for s in result["stores"]}
    assert {p["store_code"] for p in result["trend"]} == codes
    assert len(result["trend"]) == len(codes) * 3 and result["granularity"] == "month"
    for code in codes:
        points = [p for p in result["trend"] if p["store_code"] == code]
        expected = next(s for s in result["stores"] if s["key"] == code)
        assert sum(p["net_revenue"] for p in points) == pytest.approx(
            expected["totals"]["net_revenue"])
        assert all(p["comparison_net_revenue"] is None for p in points)


def test_store_region_filter_limits_every_section(client):
    north = stores(client, region="North")

    assert {s["region"] for s in north["stores"]} == {"North"}
    assert [r["key"] for r in north["regions"]] == ["North"]
    assert north["totals"]["net_revenue"] == pytest.approx(
        overview(client, region="North")["totals"]["net_revenue"])
    everyone = stores(client)
    assert 0 < len(north["employees"]) < len(everyone["employees"])


def test_store_comparison_period_is_the_same_report_for_the_earlier_period(client):
    march = stores(client, start="2026-03-01", end=LAST, compare="previous_period")
    earlier = stores(client, start="2026-01-29", end="2026-02-28", compare="previous_period")

    assert march["comparison_totals"]["net_revenue"] == pytest.approx(
        earlier["totals"]["net_revenue"])
    first = march["stores"][0]
    before = next(s for s in earlier["stores"] if s["key"] == first["key"])
    assert first["comparison_totals"]["net_revenue"] == pytest.approx(
        before["totals"]["net_revenue"])
    moved = {e["employee_code"]: e["comparison_net_sales"] for e in march["employees"]}
    for e in earlier["employees"][:5]:
        if e["employee_code"] in moved:
            assert moved[e["employee_code"]] == pytest.approx(e["net_sales"])


INCOME_LINES = ("gross_sales", "discounts", "net_sales", "refunds", "net_revenue",
                "cost_of_goods_sold", "gross_profit")


def test_income_statement_matches_the_facts_and_its_own_arithmetic(client, loaded_warehouse):
    totals = finance(client)["totals"]
    gross, discounts, net, cost, returned_cost, refunds = loaded_warehouse.execute("""
        SELECT sum(gross_amount), sum(discount_amount), sum(net_amount), sum(cost_amount),
               (SELECT coalesce(sum(cost_amount), 0) FROM gold.fact_returns),
               (SELECT coalesce(sum(refund_amount), 0) FROM gold.fact_returns)
        FROM gold.fact_sales""").fetchone()

    assert totals["gross_sales"] == pytest.approx(float(gross), abs=0.001)
    assert totals["discounts"] == pytest.approx(float(discounts), abs=0.001)
    assert totals["net_sales"] == pytest.approx(float(net), abs=0.001)
    assert totals["refunds"] == pytest.approx(float(refunds), abs=0.001)
    assert totals["cost_of_goods_sold"] == pytest.approx(float(cost - returned_cost), abs=0.001)
    assert totals["net_sales"] == pytest.approx(totals["gross_sales"] - totals["discounts"])
    assert totals["net_revenue"] == pytest.approx(totals["net_sales"] - totals["refunds"])
    assert totals["gross_profit"] == pytest.approx(
        totals["net_revenue"] - totals["cost_of_goods_sold"])
    assert totals["gross_margin"] == pytest.approx(totals["gross_profit"] / totals["net_revenue"])
    assert totals["discount_rate"] == pytest.approx(totals["discounts"] / totals["gross_sales"])
    assert totals["refund_rate"] == pytest.approx(totals["refunds"] / totals["net_sales"])


def test_finance_agrees_with_the_other_reports(client):
    result = finance(client)["totals"]

    assert result["net_revenue"] == pytest.approx(overview(client)["totals"]["net_revenue"])
    assert result["gross_profit"] == pytest.approx(overview(client)["totals"]["gross_profit"])
    everything = sales(client)["totals"]
    for line in ("gross_sales", "discounts", "refunds", "gross_profit"):
        assert result[line] == pytest.approx(everything[line]), line


def test_finance_breakdowns_add_up_to_the_statement(client):
    result = finance(client)

    for breakdown in ("categories", "regions"):
        for line in INCOME_LINES:
            assert total(result[breakdown], line) == pytest.approx(
                result["totals"][line]), f"{breakdown} {line}"
    profit = [m["totals"]["gross_profit"] for m in result["categories"]]
    assert profit == sorted(profit, reverse=True)


def test_refunds_by_reason_add_up_to_the_refunds(client, loaded_warehouse):
    result = finance(client)
    reasons = result["refund_reasons"]

    assert total(reasons, "refunds") == pytest.approx(result["totals"]["refunds"], abs=0.001)
    units = loaded_warehouse.execute("SELECT sum(quantity) FROM gold.fact_returns").fetchone()[0]
    assert total(reasons, "units_returned") == units
    amounts = [r["totals"]["refunds"] for r in reasons]
    assert amounts == sorted(amounts, reverse=True)


def test_payments_by_method_reconcile_to_net_sales(client):
    result = finance(client)
    methods = result["payment_methods"]

    assert total(methods, "amount") == pytest.approx(result["payments_total"]["amount"])
    assert result["payments_total"]["amount"] == pytest.approx(
        result["totals"]["net_sales"], abs=0.001)
    assert sum(m["totals"]["share"] for m in methods) == pytest.approx(1)
    assert {m["key"] for m in methods} >= {"Cash", "Credit Card"}


def test_finance_trend_adds_up_to_the_statement(client):
    result = finance(client)
    trend = result["trend"]

    assert result["granularity"] == "month" and len(trend) == 3
    for line in ("net_revenue", "gross_profit", "cost_of_goods_sold", "discounts", "refunds"):
        assert sum(p[line] for p in trend) == pytest.approx(result["totals"][line]), line
    for point in trend:
        assert point["gross_margin"] == pytest.approx(
            point["gross_profit"] / point["net_revenue"])
        assert point["comparison_gross_profit"] is None  # data does not reach back a year


def test_finance_region_filter_limits_every_section(client):
    north = finance(client, region="North")

    assert north["totals"]["gross_profit"] == pytest.approx(
        sales(client, region="North")["totals"]["gross_profit"])
    assert [r["key"] for r in north["regions"]] == ["North"]
    assert north["payments_total"]["amount"] == pytest.approx(
        north["totals"]["net_sales"], abs=0.001)
    assert total(north["refund_reasons"], "refunds") == pytest.approx(
        north["totals"]["refunds"], abs=0.001)


def test_finance_comparison_is_the_same_statement_for_the_earlier_period(client):
    march = finance(client, start="2026-03-01", end=LAST, compare="previous_period")
    earlier = finance(client, start="2026-01-29", end="2026-02-28", compare="previous_period")

    assert march["comparison_totals"] == earlier["totals"]
    assert march["comparison_payments_total"]["amount"] == pytest.approx(
        earlier["payments_total"]["amount"])
    reasons = {r["key"]: r["totals"]["refunds"] for r in earlier["refund_reasons"]}
    for reason in march["refund_reasons"]:
        before = reason["comparison_totals"]
        assert (before["refunds"] if before else None) == reasons.get(reason["key"])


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
