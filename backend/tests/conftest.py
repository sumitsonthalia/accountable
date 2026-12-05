"""Shared fixtures. Every test gets its own database file, so the user's data is never touched."""

import os
import tempfile
from pathlib import Path

# Before the app is imported: point the default database somewhere harmless.
_SESSION_DIR = Path(tempfile.mkdtemp(prefix="accountable-tests-"))
os.environ["ACCOUNTABLE_DB_PATH"] = str(_SESSION_DIR / "default.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from backend import db  # noqa: E402
from backend.app import create_app  # noqa: E402

TODAY = "2026-12-05"


def _stat(path: Path):
    return (path.stat().st_mtime_ns, path.stat().st_size) if path.exists() else None


_DEFAULT_DB_BEFORE = _stat(db.DEFAULT_DB_PATH)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    """Tests run on a fixed today unless they set their own."""
    monkeypatch.setenv("ACCOUNTABLE_TODAY", TODAY)


@pytest.fixture
def engine(tmp_path):
    engine = db.make_engine(tmp_path / "test.db")
    db.create_if_missing(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def conn(engine):
    with engine.begin() as connection:
        yield connection


@pytest.fixture
def client(tmp_path):
    """An app on an empty database (its tables exist, so it isn't seeded)."""
    path = tmp_path / "api.db"
    engine = db.make_engine(path)
    db.create_if_missing(engine)
    engine.dispose()
    with TestClient(create_app(path), base_url="http://localhost") as test_client:
        yield test_client


def default_db_untouched() -> bool:
    return _stat(db.DEFAULT_DB_PATH) == _DEFAULT_DB_BEFORE
