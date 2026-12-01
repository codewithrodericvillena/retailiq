"""Move pending bronze files through silver and gold as one atomic, quality-gated run."""

import logging
from dataclasses import dataclass

import psycopg

from retailiq.database import SQL_DIR

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class CheckResult:
    check_name: str
    dimension: str
    severity: str
    failed_count: int


class QualityGateError(RuntimeError):
    """A critical data quality check failed, so nothing from the run was committed."""


def transform(connection: psycopg.Connection) -> int | None:
    """Process all pending files. Returns the run id, or None when there is nothing to do."""
    pending = connection.execute(
        "SELECT count(*) FROM bronze.ingested_file WHERE processed_run_id IS NULL"
    ).fetchone()[0]
    if not pending:
        log.info("No pending files; warehouse is already current")
        return None

    run_id = connection.execute(
        "INSERT INTO etl.pipeline_run DEFAULT VALUES RETURNING run_id"
    ).fetchone()[0]
    results: list[CheckResult] = []
    try:
        with connection.transaction():
            connection.execute("SELECT pg_advisory_xact_lock(hashtext('retailiq.transform'))")
            connection.execute("SELECT set_config('retailiq.run_id', %s, true)", [str(run_id)])
            _run_transformations(connection)
            results = _run_quality_checks(connection)
            _enforce_quality_gate(connection, run_id, results)
            files = connection.execute(
                """UPDATE bronze.ingested_file SET processed_run_id = %s
                   WHERE file_id IN (SELECT file_id FROM pending_file)""",
                [run_id],
            ).rowcount
    except Exception as error:
        _finish_run(connection, run_id, "failed", results, error=str(error))
        raise
    _finish_run(connection, run_id, "succeeded", results, files=files)
    log.info("Run %d succeeded: %d files processed", run_id, files)
    return run_id


def _run_transformations(connection: psycopg.Connection) -> None:
    for layer in ("silver", "gold"):
        for script in sorted((SQL_DIR / layer).glob("*.sql")):
            log.info("Running %s/%s", layer, script.name)
            connection.execute(script.read_text(encoding="utf-8"))


def _run_quality_checks(connection: psycopg.Connection) -> list[CheckResult]:
    query = (SQL_DIR / "quality_checks.sql").read_text(encoding="utf-8")
    results = [CheckResult(*row) for row in connection.execute(query)]
    for result in results:
        if result.failed_count:
            log.warning(
                "Check %s (%s) failed for %d records",
                result.check_name, result.severity, result.failed_count,
            )
    return results


def _enforce_quality_gate(
    connection: psycopg.Connection, run_id: int, results: list[CheckResult]
) -> None:
    failures = [r for r in results if r.severity == "critical" and r.failed_count]
    if not failures:
        return
    # Rejected rows are rolled back with the run, so report why they were rejected now.
    rejects = connection.execute(
        """SELECT entity, reason, count(*) FROM silver.rejected_record
           WHERE run_id = %s GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 10""",
        [run_id],
    ).fetchall()
    summary = ", ".join(f"{r.check_name}={r.failed_count}" for r in failures)
    if rejects:
        summary += "; top rejects: " + ", ".join(f"{e}/{why}={n}" for e, why, n in rejects)
    raise QualityGateError(f"Run {run_id} rolled back: {summary}")


def _finish_run(
    connection: psycopg.Connection,
    run_id: int,
    status: str,
    results: list[CheckResult],
    *,
    files: int | None = None,
    error: str | None = None,
) -> None:
    with connection.transaction(), connection.cursor() as cursor:
        cursor.execute(
            """UPDATE etl.pipeline_run
               SET status = %s, finished_at = now(), files_processed = %s, error_message = %s
               WHERE run_id = %s""",
            [status, files, error, run_id],
        )
        cursor.executemany(
            """INSERT INTO etl.dq_result
                   (run_id, check_name, dimension, severity, failed_count)
               VALUES (%s, %s, %s, %s, %s)""",
            [(run_id, r.check_name, r.dimension, r.severity, r.failed_count) for r in results],
        )
