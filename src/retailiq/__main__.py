"""Command line interface: python -m retailiq <command>."""

import argparse
import logging
import os
from datetime import date
from pathlib import Path

import uvicorn

from retailiq import bronze, database, pipeline
from retailiq.generator import GeneratorConfig, generate

DEFAULT_LANDING = database.PROJECT_ROOT / "data" / "landing"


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


if __name__ == "__main__":
    main()
