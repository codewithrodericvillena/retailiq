"""End-to-end warehouse behaviour against a real PostgreSQL server."""

import json
import shutil
from collections import Counter
from decimal import Decimal

import pytest

from retailiq import bronze, pipeline

TOTALS_QUERY = """
SELECT
    (SELECT count(*) FROM gold.fact_sales),
    (SELECT sum(net_amount) FROM gold.fact_sales),
    (SELECT sum(gross_profit) FROM gold.fact_sales),
    (SELECT count(*) FROM gold.fact_returns),
    (SELECT sum(refund_amount) FROM gold.fact_returns),
    (SELECT count(*) FROM gold.fact_payments),
    (SELECT sum(amount) FROM gold.fact_payments),
    (SELECT count(*) FROM gold.fact_inventory),
    (SELECT sum(inventory_value) FROM gold.fact_inventory),
    (SELECT count(*) FROM gold.dim_product),
    (SELECT count(*) FROM gold.dim_customer),
    (SELECT count(*) FROM gold.dim_employee)
"""


def load(connection, landing_dir):
    bronze.ingest(connection, landing_dir)
    return pipeline.transform(connection)


def one(connection, query):
    return connection.execute(query).fetchone()


def expected_totals(landing_dir):
    clean, rejects = Counter(), Counter()
    for path in landing_dir.glob("*/manifest.json"):
        manifest = json.loads(path.read_text())
        clean.update(manifest["clean"])
        rejects.update(manifest["rejects"])
    return clean, rejects


def test_gold_matches_source_control_totals_to_the_cent(warehouse, landing):
    load(warehouse, landing)
    clean, rejects = expected_totals(landing)

    totals = one(warehouse, TOTALS_QUERY)
    cents = Decimal(100)
    assert totals[:2] == (clean["sales_lines"], clean["net_sales_cents"] / cents)
    assert totals[3:5] == (clean["returns"], clean["refund_cents"] / cents)
    assert totals[5:7] == (clean["payments"], clean["payment_cents"] / cents)
    assert totals[7] == clean["inventory_rows"]

    rejected = dict(warehouse.execute(
        "SELECT reason, count(*) FROM silver.rejected_record GROUP BY reason").fetchall())
    assert rejected == dict(rejects)
    assert one(warehouse, """SELECT count(*) FROM etl.dq_result
                             WHERE severity = 'critical' AND failed_count > 0""") == (0,)


def test_facts_use_the_dimension_version_valid_on_the_sale_date(warehouse, landing):
    load(warehouse, landing)

    # The source prices every sale at that day's list price, so a wrong version shows up here.
    assert one(warehouse, """SELECT count(*) FROM gold.fact_sales AS f
                             JOIN gold.dim_product AS p USING (product_key)
                             WHERE f.unit_price <> p.unit_price""") == (0,)
    historical_sales = one(warehouse, """SELECT count(*) FROM gold.fact_sales AS f
                                         JOIN gold.dim_product AS p USING (product_key)
                                         WHERE NOT p.is_current""")[0]
    assert historical_sales > 0


def test_standardises_untidy_source_values(warehouse, landing):
    load(warehouse, landing)

    assert one(warehouse, "SELECT count(DISTINCT category) FROM gold.dim_product") == (6,)
    methods = [r[0] for r in warehouse.execute(
        "SELECT payment_method FROM gold.dim_payment ORDER BY 1")]
    assert methods == ["Bank Transfer", "Cash", "Credit Card", "Debit Card", "E-Wallet"]


def test_rerunning_changes_nothing(warehouse, landing):
    load(warehouse, landing)
    before = one(warehouse, TOTALS_QUERY)

    assert bronze.ingest(warehouse, landing) == 0
    assert pipeline.transform(warehouse) is None
    # Replaying every file must also be harmless: loads are keyed upserts.
    warehouse.execute("UPDATE bronze.ingested_file SET processed_run_id = NULL")
    pipeline.transform(warehouse)

    assert one(warehouse, TOTALS_QUERY) == before


def test_redelivered_file_supersedes_the_earlier_copy(warehouse, landing_copy):
    bronze.ingest(warehouse, landing_copy)
    sales = landing_copy / "2026-03" / "pos" / "sales.csv"
    sales.write_bytes(sales.read_bytes() + b"\r\n")  # same rows, new content hash
    assert bronze.ingest(warehouse, landing_copy) == 1

    pipeline.transform(warehouse)

    clean, rejects = expected_totals(landing_copy)
    assert one(warehouse, "SELECT count(*), sum(net_amount) FROM gold.fact_sales") == (
        clean["sales_lines"], clean["net_sales_cents"] / Decimal(100))
    reasons = dict(warehouse.execute(
        "SELECT reason, count(*) FROM silver.rejected_record GROUP BY 1").fetchall())
    assert reasons["duplicate"] == rejects["duplicate"]
    assert reasons["superseded"] > 0


def test_month_by_month_loading_equals_one_full_load(create_warehouse, landing, tmp_path):
    full = create_warehouse()
    load(full, landing)

    incremental = create_warehouse()
    growing = tmp_path / "growing"
    for batch in sorted(p for p in landing.iterdir() if p.is_dir()):
        shutil.copytree(batch, growing / batch.name)
        assert load(incremental, growing) is not None

    assert one(incremental, TOTALS_QUERY) == one(full, TOTALS_QUERY)


@pytest.mark.parametrize(
    ("returns_per_line", "failed_check"),
    [(2, "returns_within_sale"), (None, "reject_rate_above_5_percent")],
)
def test_failed_quality_gate_rolls_the_run_back(
    warehouse, landing_copy, returns_per_line, failed_check
):
    load(warehouse, landing_copy)
    before = one(warehouse, TOTALS_QUERY)
    batch = landing_copy / "2026-04" / "pos"
    batch.mkdir(parents=True)
    if returns_per_line:
        # Each return is valid alone; together they send back more than was sold.
        receipt, line, quantity = one(warehouse, """
            SELECT s.transaction_id, s.line_number, s.quantity
            FROM gold.fact_sales AS s
            LEFT JOIN gold.fact_returns AS r USING (source_system, transaction_id, line_number)
            WHERE s.source_system = 'POS' AND r.return_key IS NULL
            LIMIT 1""")
        rows = [f"RT-BAD{n},{receipt},{line},2026-04-01 10:00:00,{quantity},0.00,Defective"
                for n in range(returns_per_line)]
        header = "return_no,receipt_no,line_no,returned_at,qty,refund_amount,reason"
        (batch / "returns.csv").write_text("\n".join([header, *rows]) + "\n")
    else:
        header = ("receipt_no,line_no,sold_at,store_code,cashier_code,customer_code,"
                  "sku,qty,unit_price,discount")
        bad = "R-BAD,1,not-a-date,S01,E0001,,SKU-0001,1,5.00,0.00"
        (batch / "sales.csv").write_text(f"{header}\n{bad}\n")

    with pytest.raises(pipeline.QualityGateError, match=failed_check):
        load(warehouse, landing_copy)

    assert one(warehouse, TOTALS_QUERY) == before
    assert one(warehouse, """SELECT status FROM etl.pipeline_run
                             ORDER BY run_id DESC LIMIT 1""") == ("failed",)
    assert one(warehouse, """SELECT count(*) FROM bronze.ingested_file
                             WHERE processed_run_id IS NULL""") == (1,)


def test_a_short_inventory_count_raises_a_warning_without_stopping_the_load(
    warehouse, landing_copy
):
    snapshots = landing_copy / "2026-03" / "inventory" / "stock_snapshots.csv"
    lines = snapshots.read_text().splitlines()
    first_count = lines[1].split(",")[0]
    dropped = [n for n, line in enumerate(lines[1:], 1) if line.startswith(first_count)][:3]
    kept = [line for n, line in enumerate(lines) if n not in dropped]
    snapshots.write_text("\n".join(kept) + "\n")

    load(warehouse, landing_copy)

    assert one(warehouse, """SELECT failed_count FROM etl.dq_result
                             WHERE check_name = 'inventory_counts_are_complete'
                             ORDER BY run_id DESC LIMIT 1""") == (1,)


def test_unrecognised_source_file_is_refused(warehouse, landing_copy):
    (landing_copy / "2026-03" / "pos" / "mystery.csv").write_text("a\n1\n")

    with pytest.raises(bronze.IngestError, match="mystery.csv"):
        bronze.ingest(warehouse, landing_copy)
    assert one(warehouse, "SELECT count(*) FROM bronze.ingested_file") == (0,)
