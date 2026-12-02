"""Scheduled running and health reporting against a real PostgreSQL server."""

import argparse
import logging
from datetime import datetime, timedelta, timezone

import pytest

from retailiq import __main__ as cli
from retailiq import operations

DAY = timedelta(hours=24)


@pytest.fixture
def isolated_log(tmp_path, monkeypatch):
    """Point the run log at a temporary file and remove its handler afterwards."""
    monkeypatch.setattr(cli, "LOG_FILE", tmp_path / "logs" / "retailiq.log")
    root = logging.getLogger()
    before, level = list(root.handlers), root.level
    root.setLevel(logging.INFO)  # the command sets this at start-up; pytest does not
    yield tmp_path / "logs" / "retailiq.log"
    root.setLevel(level)
    for handler in root.handlers[len(before):]:
        handler.close()
        root.removeHandler(handler)


def use_database(monkeypatch, connection):
    monkeypatch.setenv("PGDATABASE", connection.info.dbname)


def test_run_loads_new_files_then_has_nothing_left_to_do(warehouse, landing):
    first = operations.run(warehouse, landing)
    second = operations.run(warehouse, landing)

    assert first.files_ingested > 0 and first.run_id is not None
    assert second.files_ingested == 0 and second.run_id is None
    assert warehouse.execute("SELECT count(*) FROM gold.fact_sales").fetchone()[0] > 0


def test_a_warehouse_that_never_ran_is_a_problem(warehouse):
    report = operations.status(warehouse, DAY)

    assert not report.is_healthy
    assert "never run" in report.problems[0]
    assert report.last_run_id is None and report.last_success_at is None


def test_a_recent_successful_run_is_healthy(warehouse, landing):
    operations.run(warehouse, landing)

    report = operations.status(warehouse, DAY)

    assert report.is_healthy and report.problems == []
    assert report.last_run_status == "succeeded" and report.pending_files == 0
    assert "Health: OK" in operations.format_status(report)


def test_old_data_is_a_problem_even_when_the_last_run_worked(warehouse, landing):
    operations.run(warehouse, landing)
    later = datetime.now(timezone.utc) + timedelta(hours=40)

    report = operations.status(warehouse, DAY, now=later)

    assert not report.is_healthy
    assert "hours ago" in report.problems[0]


def test_a_failed_last_run_is_a_problem_and_shows_why(warehouse, landing):
    operations.run(warehouse, landing)
    warehouse.execute(
        "INSERT INTO etl.pipeline_run (status, finished_at, error_message) "
        "VALUES ('failed', now(), 'returns_within_sale failed for 2 records')")

    report = operations.status(warehouse, DAY)

    assert not report.is_healthy
    assert "returns_within_sale" in operations.format_status(report)


def test_a_run_stuck_for_hours_is_a_problem(warehouse, landing):
    operations.run(warehouse, landing)
    warehouse.execute(
        "INSERT INTO etl.pipeline_run (started_at) VALUES (now() - interval '3 hours')")

    report = operations.status(warehouse, DAY)

    assert any("has been running since" in problem for problem in report.problems)


def test_warnings_from_the_last_good_run_are_listed_without_failing_the_status(
    warehouse, landing
):
    operations.run(warehouse, landing)
    run_id = warehouse.execute(
        "SELECT max(run_id) FROM etl.pipeline_run WHERE status = 'succeeded'").fetchone()[0]
    warehouse.execute(
        "UPDATE etl.dq_result SET failed_count = 7 WHERE run_id = %s "
        "AND check_name = 'unresolved_customer_code'", [run_id])

    report = operations.status(warehouse, DAY)

    assert report.is_healthy
    assert ("unresolved_customer_code", 7) in report.warnings


def test_the_run_command_exits_zero_and_writes_a_log(
    warehouse, landing, monkeypatch, isolated_log, capsys
):
    use_database(monkeypatch, warehouse)
    arguments = argparse.Namespace(command="run", landing=landing)

    assert cli._operate(arguments) == 0

    assert "succeeded" in isolated_log.read_text(encoding="utf-8")
    status = argparse.Namespace(command="status", max_age_hours=24)
    assert cli._operate(status) == 0
    assert "Health: OK" in capsys.readouterr().out


def test_the_run_command_exits_one_and_logs_when_a_source_file_is_unrecognised(
    warehouse, landing_copy, monkeypatch, isolated_log
):
    use_database(monkeypatch, warehouse)
    (landing_copy / "2026-03" / "pos" / "mystery.csv").write_text("a\n1\n")

    code = cli._operate(argparse.Namespace(command="run", landing=landing_copy))

    assert code == 1
    assert "mystery.csv" in isolated_log.read_text(encoding="utf-8")


def test_the_status_command_exits_one_for_a_warehouse_that_never_ran(
    warehouse, monkeypatch, capsys
):
    use_database(monkeypatch, warehouse)

    code = cli._operate(argparse.Namespace(command="status", max_age_hours=24))

    assert code == 1
    assert "Health: PROBLEM" in capsys.readouterr().out


def test_the_status_command_says_when_the_warehouse_is_not_set_up(
    create_warehouse, monkeypatch, caplog
):
    connection = create_warehouse()
    connection.execute("DROP SCHEMA etl CASCADE")
    use_database(monkeypatch, connection)

    with caplog.at_level(logging.ERROR):
        code = cli._operate(argparse.Namespace(command="status", max_age_hours=24))

    assert code == 1 and "not set up" in caplog.text
