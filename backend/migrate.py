"""Runs the migrations in backend/migrations/ (spec §3), from the app and from the seed.

There's no alembic.ini: the configuration is built here, on the engine the app already has.
"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, Engine, inspect

MIGRATIONS = Path(__file__).resolve().parent / "migrations"
BASELINE = "0001"


def _config(conn: Connection) -> Config:
    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS))
    config.attributes["connection"] = conn
    return config


def head() -> str:
    """The latest migration's revision."""
    revision = ScriptDirectory(str(MIGRATIONS)).get_current_head()
    assert revision is not None  # there's always at least the baseline
    return revision


def current(conn: Connection) -> str | None:
    """The revision the database is at, or None if it has no record of its migrations."""
    return MigrationContext.configure(conn).get_current_revision()


def migrate(engine: Engine) -> bool:
    """Brings the database up to the latest migration. Returns True if it was new (empty).

    A database with the baseline's tables but no record of its migrations (a local file
    from before migrations) is first marked as being at the baseline, then upgraded, so
    it keeps its rows.
    """
    sqlite = engine.dialect.name == "sqlite"
    with engine.connect() as conn:
        if current(conn) == head():
            return False
        tables = set(inspect(conn).get_table_names())
        is_new = "deals" not in tables
        if sqlite:
            # Batch mode copies a table and drops the old one; with foreign keys on, that
            # drop would unlink every row pointing at it. Off for this connection only.
            conn.exec_driver_sql("PRAGMA foreign_keys=OFF")
        try:
            config = _config(conn)
            if not is_new and current(conn) is None:
                command.stamp(config, BASELINE)
            command.upgrade(config, "head")
            conn.commit()
        finally:
            if sqlite:
                conn.exec_driver_sql("PRAGMA foreign_keys=ON")
    return is_new
