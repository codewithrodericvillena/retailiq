"""Command line interface: python -m retailiq <command>."""

import argparse
import logging
import logging.handlers
import os
import sys
from datetime import date, timedelta
from pathlib import Path

import psycopg
import uvicorn

from retailiq import bronze, database, operations, pipeline
from retailiq.generator import GeneratorConfig, generate

DEFAULT_LANDING = database.PROJECT_ROOT / "data" / "landing"
LOG_FILE = database.PROJECT_ROOT / "logs" / "retailiq.log"


def parse_month(value: str) -> date:
    return date.fromisoformat(f"{value}-01")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="retailiq", description="RetailIQ data warehouse")
    commands = parser.add_subparsers(dest="command", required=True)

    defaults = GeneratorConfig()
    source = commands.add_parser("generate", help="create simulated source system files")
    source.add_argument("--landing", type=Path, default=DEFAULT_LANDING)
    source.add_argument("--months", type=int, default=defaults.months)
    source.add_argument("--end-month", type=parse_month, default=defaults.end_month,
                        help="last month to generate, YYYY-MM")
    source.add_argument("--daily-transactions", type=int, default=defaults.daily_transactions,
                        help="average transactions per store per day")
    source.add_argument("--seed", type=int, default=defaults.seed)

    commands.add_parser("init-db", help="create the database and warehouse schema")
    load = commands.add_parser("ingest", help="load new source files into bronze")
    load.add_argument("--landing", type=Path, default=DEFAULT_LANDING)
    commands.add_parser("transform", help="build silver and gold from pending bronze files")
    scheduled = commands.add_parser(
        "run", help="ingest and transform in one step, for a scheduler; exits 1 on failure")
    scheduled.add_argument("--landing", type=Path, default=DEFAULT_LANDING)
    health = commands.add_parser(
        "status", help="report whether the last run worked and the data is recent; exits 1 if not")
    health.add_argument("--max-age-hours", type=int, default=36,
                        help="how old the last successful load may be")
    server = commands.add_parser("serve", help="run the dashboard API on this computer")
    server.add_argument("--port", type=int, default=8000)
    return parser


def main() -> None:
    args = build_parser().parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    if args.command == "generate":
        generate(
            args.landing,
            GeneratorConfig(
                end_month=args.end_month,
                months=args.months,
                daily_transactions=args.daily_transactions,
                seed=args.seed,
            ),
        )
        return

    database.load_env_file()
    if args.command in ("run", "status"):
        sys.exit(_operate(args))
    if args.command == "serve":
        # Loopback only: the API has no authentication.
        uvicorn.run("retailiq.api:app", host="127.0.0.1", port=args.port)
        return
    if args.command == "init-db":
        database.create_database(os.environ["PGDATABASE"])
    with database.connect() as connection:
        if args.command == "init-db":
            database.apply_schema(connection)
        elif args.command == "ingest":
            bronze.ingest(connection, args.landing)
        else:
            pipeline.transform(connection)


def _operate(args: argparse.Namespace) -> int:
    """Run the scheduled commands. Every failure is logged and gives a non-zero exit code."""
    if args.command == "run":
        LOG_FILE.parent.mkdir(exist_ok=True)
        handler = logging.handlers.RotatingFileHandler(
            LOG_FILE, maxBytes=1_000_000, backupCount=3, encoding="utf-8")
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        logging.getLogger().addHandler(handler)
    try:
        with database.connect() as connection:
            if args.command == "run":
                operations.run(connection, args.landing)
                return 0
            report = operations.status(connection, timedelta(hours=args.max_age_hours))
            print(operations.format_status(report))
            return 0 if report.is_healthy else 1
    except (bronze.IngestError, pipeline.QualityGateError) as error:
        logging.getLogger(__name__).error("Run stopped: %s", error)
    except psycopg.errors.UndefinedTable:
        logging.getLogger(__name__).error(
            "The warehouse is not set up. Run init-db, ingest and transform.")
    except psycopg.OperationalError as error:
        logging.getLogger(__name__).error("Cannot reach PostgreSQL: %s", error)
    return 1


if __name__ == "__main__":
    main()
