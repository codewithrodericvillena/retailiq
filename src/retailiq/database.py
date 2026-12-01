"""PostgreSQL connection and schema setup."""

import logging
import os
from pathlib import Path

import psycopg
from psycopg import sql

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SQL_DIR = PROJECT_ROOT / "sql"
DEFAULT_DATABASE = "retailiq"

log = logging.getLogger(__name__)


def load_env_file(path: Path = PROJECT_ROOT / ".env") -> None:
    """Load KEY=VALUE lines into the environment. Variables already set take precedence."""
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            key, separator, value = line.strip().partition("=")
            if separator and value and not key.startswith("#"):
                os.environ.setdefault(key.strip(), value.strip())
    os.environ.setdefault("PGDATABASE", DEFAULT_DATABASE)


def connect(database: str | None = None) -> psycopg.Connection:
    """Open an autocommit connection configured by the standard PG* environment variables."""
    options = {"dbname": database} if database else {}
    return psycopg.connect(autocommit=True, **options)


def create_database(name: str) -> None:
    with connect("postgres") as connection:
        exists = connection.execute(
            "SELECT 1 FROM pg_database WHERE datname = %s", [name]
        ).fetchone()
        if not exists:
            connection.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
            log.info("Created database %s", name)


def apply_schema(connection: psycopg.Connection) -> None:
    """Create any missing schemas, tables and routines. Safe to run repeatedly."""
    with connection.transaction():
        for script in sorted((SQL_DIR / "schema").glob("*.sql")):
            connection.execute(script.read_text(encoding="utf-8"))
    log.info("Warehouse schema is up to date")
