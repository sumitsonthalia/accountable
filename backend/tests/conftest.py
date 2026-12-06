"""Shared fixtures. Every test gets its own database file and signs in with a key made here,
so the user's data, Supabase and the network are never touched (R-RUN-6, B-ENV)."""

import os
import shutil
import tempfile
import time
from pathlib import Path

# Before the app is imported: nothing from a developer's shell or .env can point a test at
# Supabase, and the default database is somewhere harmless.
for _name in ("DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"):
    os.environ.pop(_name, None)
os.environ.pop("RENDER_EXTERNAL_HOSTNAME", None)
_SESSION_DIR = Path(tempfile.mkdtemp(prefix="accountable-tests-"))
os.environ["ACCOUNTABLE_DB_PATH"] = str(_SESSION_DIR / "default.db")

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm

from backend import auth, db, migrate
from backend.app import create_app

TODAY = "2026-12-05"
SLOW_SECONDS = 1.0

# ---------------------------------------------------------------- signing in

SUPABASE_URL = "http://supabase.invalid"
SETTINGS = auth.Settings(SUPABASE_URL, "test-publishable-key")
KEY_ID = "test-key"
_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())  # once per session: it's slow
PUBLIC_JWKS = {
    "keys": [
        {
            **ECAlgorithm.to_jwk(_PRIVATE_KEY.public_key(), as_dict=True),
            "kid": KEY_ID,
            "alg": "ES256",
            "use": "sig",
        }
    ]
}
DANA = {"id": "11111111-1111-1111-1111-111111111111", "email": "dana@acme.com"}
DANA_NAME = "Dana Lee"


def make_token(
    sub: str = DANA["id"],
    email: str | None = DANA["email"],
    metadata: dict | None = None,
    expires_in: int = 3600,
    key=None,
    kid: str = KEY_ID,
    **claims,
) -> str:
    """An access token shaped like Supabase's, signed with the session's test key."""
    now = int(time.time())
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "iss": f"{SUPABASE_URL}/auth/v1",
        "iat": now,
        "exp": now + expires_in,
        "role": "authenticated",
        "user_metadata": {"display_name": DANA_NAME} if metadata is None else metadata,
        **claims,
    }
    return jwt.encode(
        payload, key or _PRIVATE_KEY, algorithm="ES256", headers={"kid": kid}
    )


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def app_for(path: Path | str | None, keys: auth.KeySet | None = None) -> FastAPI:
    """The app on a database, checking tokens against the session's test key."""
    return create_app(
        path, settings=SETTINGS, keys=keys or auth.KeySet(keys=PUBLIC_JWKS)
    )


def client_for(app: FastAPI, token: str | None = "default") -> TestClient:
    """A test client that sends `token` (Dana's by default, none if None)."""
    headers = (
        {} if token is None else bearer(make_token() if token == "default" else token)
    )
    return TestClient(app, base_url="http://localhost", headers=headers)


# ---------------------------------------------------------------- databases


def _stat(path: Path):
    return (path.stat().st_mtime_ns, path.stat().st_size) if path.exists() else None


_DEFAULT_DB_BEFORE = _stat(db.DEFAULT_DB_PATH)


@pytest.fixture(scope="session")
def template_db() -> Path:
    """An empty database at the latest migration, made once and copied for each test."""
    path = _SESSION_DIR / "template.db"
    engine = db.make_engine(path)
    migrate.migrate(engine)
    engine.dispose()
    return path


def fresh_db(template: Path, path: Path) -> Path:
    shutil.copyfile(template, path)
    return path


@pytest.fixture(autouse=True)
def sign_ups_closed(monkeypatch):
    """The app checks Supabase's sign-up setting when it starts (R-AUTH-10): here Supabase
    says sign-ups are off, without the network."""
    monkeypatch.setattr(auth, "fetch_auth_settings", lambda _settings: CLOSED)


CLOSED = {"disable_signup": True}
REAL_FETCH_AUTH_SETTINGS = auth.fetch_auth_settings  # for the test of the real one


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    """Tests run on a fixed today unless they set their own."""
    monkeypatch.setenv("ACCOUNTABLE_TODAY", TODAY)


@pytest.fixture
def engine(tmp_path, template_db):
    engine = db.make_engine(fresh_db(template_db, tmp_path / "test.db"))
    yield engine
    engine.dispose()


@pytest.fixture
def conn(engine):
    with engine.begin() as connection:
        yield connection


@pytest.fixture
def client(tmp_path, template_db):
    """An app on an empty database (its tables exist, so it isn't seeded), signed in."""
    path = fresh_db(template_db, tmp_path / "api.db")
    with client_for(app_for(path)) as test_client:
        yield test_client


@pytest.fixture
def anonymous_client(tmp_path, template_db):
    """The same, signed out: no token."""
    path = fresh_db(template_db, tmp_path / "api.db")
    with client_for(app_for(path), token=None) as test_client:
        yield test_client


def default_db_untouched() -> bool:
    return _stat(db.DEFAULT_DB_PATH) == _DEFAULT_DB_BEFORE


# ---------------------------------------------------------------- F-SPEED's backend half


@pytest.hookimpl(wrapper=True)
def pytest_runtest_makereport(item, call):
    """Fails a unit test that takes over a second, set up, run and torn down (B-SPEED
    tests excepted). Off in CI, whose machines are slower."""
    report = yield
    durations = item.stash.setdefault(_DURATIONS, [])
    durations.append(report.duration)
    slow = (
        call.when == "teardown"
        and not os.environ.get("CI")
        and item.get_closest_marker("speed") is None
        and sum(durations) > SLOW_SECONDS
    )
    if slow and report.passed:
        report.outcome = "failed"
        report.longrepr = (
            f"{item.nodeid} took {sum(durations):.2f}s; every unit test must take "
            f"under {SLOW_SECONDS:.0f}s (F-SPEED)."
        )
    return report


_DURATIONS = pytest.StashKey[list[float]]()
