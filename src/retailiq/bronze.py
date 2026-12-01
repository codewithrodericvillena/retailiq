"""Bronze ingestion: store source files record by record, unchanged."""

import csv
import hashlib
import io
import json
import logging
from collections.abc import Iterator
from pathlib import Path

import psycopg

SOURCE_FILES = frozenset(
    {
        "master/products.csv",
        "master/customers.csv",
        "master/stores.csv",
        "master/employees.csv",
        "pos/sales.csv",
        "pos/payments.csv",
        "pos/returns.csv",
        "ecommerce/orders.jsonl",
        "ecommerce/returns.jsonl",
        "inventory/stock_snapshots.csv",
    }
)

log = logging.getLogger(__name__)


class IngestError(RuntimeError):
    """A landing file cannot be ingested."""


def read_records(text: str, suffix: str) -> Iterator[dict]:
    """Yield one payload per source record; malformed ones are kept and flagged."""
    if suffix == ".csv":
        yield from _read_csv(text)
    else:
        yield from _read_json_lines(text)


def _read_csv(text: str) -> Iterator[dict]:
    reader = csv.reader(io.StringIO(text, newline=""))
    header = next(reader, None)
    for values in reader:
        if not values:
            continue
        if len(values) == len(header):
            yield dict(zip(header, values))
        else:
            error = f"expected {len(header)} fields, found {len(values)}"
            yield {"_raw": values, "_parse_error": error}


def _read_json_lines(text: str) -> Iterator[dict]:
    for line in text.split("\n"):
        if not line.strip():
            continue
        try:
            record = json.loads(line)
        except json.JSONDecodeError as error:
            yield {"_raw": line, "_parse_error": str(error)}
            continue
        if isinstance(record, dict):
            yield record
        else:
            yield {"_raw": line, "_parse_error": "record is not a JSON object"}


def ingest(connection: psycopg.Connection, landing_dir: Path) -> int:
    """Load new files from landing_dir/<batch>/<source>/<file>. Returns how many were new."""
    files = sorted(path for path in landing_dir.glob("*/*/*") if path.is_file())
    if not files:
        raise IngestError(f"No source files found under {landing_dir}")
    unknown = [p for p in files if f"{p.parent.name}/{p.name}" not in SOURCE_FILES]
    if unknown:
        raise IngestError(f"Unrecognised source files: {', '.join(map(str, unknown))}")

    new_files = sum(_ingest_file(connection, landing_dir, path) for path in files)
    log.info("Ingested %d new files, skipped %d already loaded", new_files, len(files) - new_files)
    return new_files


def _ingest_file(connection: psycopg.Connection, landing_dir: Path, path: Path) -> bool:
    content = path.read_bytes()
    relative_path = path.relative_to(landing_dir).as_posix()
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise IngestError(f"{relative_path} is not valid UTF-8: {error}") from error

    with connection.transaction(), connection.cursor() as cursor:
        row = cursor.execute(
            """INSERT INTO bronze.ingested_file (relative_path, sha256, entity)
               VALUES (%s, %s, %s)
               ON CONFLICT (relative_path, sha256) DO NOTHING
               RETURNING file_id""",
            [relative_path, hashlib.sha256(content).hexdigest(), f"{path.parent.name}.{path.stem}"],
        ).fetchone()
        if row is None:
            return False

        file_id = row[0]
        record_count = 0
        copy_query = "COPY bronze.raw_record (file_id, row_number, payload) FROM STDIN"
        with cursor.copy(copy_query) as copy:
            for record_count, record in enumerate(read_records(text, path.suffix), start=1):
                copy.write_row((file_id, record_count, json.dumps(record)))
        cursor.execute(
            "UPDATE bronze.ingested_file SET record_count = %s WHERE file_id = %s",
            [record_count, file_id],
        )
    log.info("Loaded %s (%d records)", relative_path, record_count)
    return True
