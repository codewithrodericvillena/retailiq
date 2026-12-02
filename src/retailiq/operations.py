"""Running the warehouse on a schedule, and asking whether it is healthy."""

import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg

from retailiq import bronze, pipeline

log = logging.getLogger(__name__)

# A run that has been "running" longer than this was probably killed.
STUCK_AFTER = timedelta(hours=1)


@dataclass(frozen=True)
class RunOutcome:
    files_ingested: int
    #: None when no file was waiting, so the warehouse was already current.
    run_id: int | None


def run(connection: psycopg.Connection, landing: Path) -> RunOutcome:
    """Load new source files and build silver and gold. Safe to run as often as you like."""
    ingested = bronze.ingest(connection, landing)
    run_id = pipeline.transform(connection)
    log.info("Finished: %d new files, %s", ingested,
             "nothing to transform" if run_id is None else f"run {run_id} succeeded")
    return RunOutcome(files_ingested=ingested, run_id=run_id)


@dataclass(frozen=True)
class Status:
    last_run_id: int | None
    last_run_status: str | None
    last_success_at: datetime | None
    pending_files: int
    #: Warning checks that found something in the last successful run, with their counts.
    warnings: list[tuple[str, int]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)

    @property
    def is_healthy(self) -> bool:
        return not self.problems


def status(
    connection: psycopg.Connection, max_age: timedelta, now: datetime | None = None
) -> Status:
    """Whether the last run worked and the data is recent enough to trust."""
    now = now or datetime.now(timezone.utc)
    last = connection.execute(
        """SELECT run_id, status, started_at, error_message FROM etl.pipeline_run
           ORDER BY run_id DESC LIMIT 1""").fetchone()
    success = connection.execute(
        """SELECT run_id, finished_at FROM etl.pipeline_run
           WHERE status = 'succeeded' ORDER BY run_id DESC LIMIT 1""").fetchone()
    pending = connection.execute(
        "SELECT count(*) FROM bronze.ingested_file WHERE processed_run_id IS NULL"
    ).fetchone()[0]
    warnings = [] if success is None else connection.execute(
        """SELECT check_name, failed_count FROM etl.dq_result
           WHERE run_id = %s AND severity = 'warning' AND failed_count > 0
           ORDER BY check_name""", [success[0]]).fetchall()

    problems = []
    if last is None:
        problems.append("The pipeline has never run. Run the ingest and transform commands.")
    else:
        run_id, state, started, error = last
        if state == "failed":
            problems.append(f"The last run (run {run_id}) failed: {error}")
        elif state == "running" and now - started > STUCK_AFTER:
            problems.append(f"Run {run_id} has been running since {started:%Y-%m-%d %H:%M}.")
    if success is not None and now - success[1] > max_age:
        hours = (now - success[1]) / timedelta(hours=1)
        limit = max_age / timedelta(hours=1)
        problems.append(f"The last successful load was {hours:.0f} hours ago (limit {limit:.0f}).")
    elif success is None and last is not None:
        problems.append("No run has succeeded yet.")

    return Status(
        last_run_id=None if last is None else last[0],
        last_run_status=None if last is None else last[1],
        last_success_at=None if success is None else success[1],
        pending_files=pending,
        warnings=[(name, count) for name, count in warnings],
        problems=problems,
    )


def format_status(report: Status) -> str:
    """The report as plain lines, for a person or a log."""
    lines = [f"Health: {'OK' if report.is_healthy else 'PROBLEM'}"]
    lines.append(f"Last run: {report.last_run_id or 'none'} ({report.last_run_status or 'n/a'})")
    loaded = report.last_success_at
    lines.append("Last successful load: "
                 + (f"{loaded:%Y-%m-%d %H:%M %Z}" if loaded else "never"))
    lines.append(f"Files waiting to be transformed: {report.pending_files}")
    lines += [f"Warning: {name} found {count} records" for name, count in report.warnings]
    lines += [f"Problem: {problem}" for problem in report.problems]
    return "\n".join(lines)
