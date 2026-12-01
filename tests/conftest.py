"""Integration fixtures. Each test gets its own throwaway PostgreSQL database."""

import shutil
import uuid
from datetime import date

import psycopg
import pytest
from psycopg import sql

from retailiq import bronze, database, pipeline
from retailiq.generator import GeneratorConfig, generate

SMALL = GeneratorConfig(end_month=date(2026, 3, 1), months=3, daily_transactions=4, customers=400)


@pytest.fixture(scope="session")
def landing(tmp_path_factory):
    """Three months of generated source files, shared read-only across tests."""
    folder = tmp_path_factory.mktemp("landing")
    generate(folder, SMALL)
    return folder


@pytest.fixture
def landing_copy(landing, tmp_path):
    """A private copy for tests that add or change source files."""
    return shutil.copytree(landing, tmp_path / "landing")


@pytest.fixture
def create_warehouse():
    """Factory returning a connection to a fresh, empty warehouse."""
    yield from _warehouses()


@pytest.fixture(scope="module")
def loaded_warehouse(landing):
    """One loaded warehouse per module, for tests that only read it."""
    factory = _warehouses()
    connection = next(factory)()
    bronze.ingest(connection, landing)
    pipeline.transform(connection)
    yield connection
    next(factory, None)


def _warehouses():
    """Yield a factory of throwaway warehouses, then drop every database it created."""
    database.load_env_file()
    created, connections = [], []

    def create() -> psycopg.Connection:
        name = f"retailiq_test_{uuid.uuid4().hex[:12]}"
        try:
            database.create_database(name)
        except psycopg.OperationalError as error:
            pytest.skip(f"PostgreSQL is not reachable, see .env.example: {error}")
        created.append(name)
        connection = database.connect(name)
        connections.append(connection)
        database.apply_schema(connection)
        return connection

    yield create

    for connection in connections:
        connection.close()
    if created:
        with database.connect("postgres") as admin:
            for name in created:
                admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))


@pytest.fixture
def warehouse(create_warehouse):
    return create_warehouse()
