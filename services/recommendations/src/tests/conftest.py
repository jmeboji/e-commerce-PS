import os

import psycopg
import pytest
from sqlalchemy.engine import make_url

# Point the whole suite at a dedicated test database before anything imports
# src.config: settings are parsed once at import time, and a real env var
# takes precedence over .env. Without this, tests share recommendations_db
# with local dev, and every product ingested there leaks into search results
# (ECOM-19).
TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://postgres:postgres@localhost:5433/recommendations_test_db",
)
if "test" not in (make_url(TEST_DATABASE_URL).database or ""):
    # The session fixture below empties product_embeddings; refuse to run it
    # against anything that doesn't look like a test database.
    raise RuntimeError(f"TEST_DATABASE_URL must name a test database, got {TEST_DATABASE_URL!r}")
os.environ["DATABASE_URL"] = TEST_DATABASE_URL

from src.db import Base, SessionLocal, engine  # noqa: E402
from src.models import ProductEmbedding  # noqa: E402


def _ensure_test_database(url: str) -> None:
    # Created on demand so an existing dev volume (where the docker init
    # scripts have already run) needs no manual step.
    url = make_url(url)
    conninfo = dict(
        host=url.host, port=url.port, user=url.username, password=url.password, autocommit=True
    )
    with psycopg.connect(dbname="postgres", **conninfo) as conn:
        exists = conn.execute("SELECT 1 FROM pg_database WHERE datname = %s", (url.database,)).fetchone()
        if not exists:
            conn.execute(f'CREATE DATABASE "{url.database}"')
    with psycopg.connect(dbname=url.database, **conninfo) as conn:
        conn.execute("CREATE EXTENSION IF NOT EXISTS vector")


@pytest.fixture(autouse=True, scope="session")
def _create_tables():
    _ensure_test_database(TEST_DATABASE_URL)
    Base.metadata.create_all(bind=engine)
    # Start from an empty table, so rows left behind by an interrupted run
    # can't leak into the next one. Safe: this is never the dev database.
    with SessionLocal() as session:
        session.query(ProductEmbedding).delete()
        session.commit()
    yield


@pytest.fixture
def db_session():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
