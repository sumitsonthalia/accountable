"""B-MIGRATE: the migrations give exactly db.metadata's tables, and upgrade a database that
already has data without losing any of it."""

import importlib
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import Engine, func, insert, inspect, select

from backend import db, migrate, seed
from backend.db import activities, contacts, deals, organizations

TODAY_ROWS = (organizations, contacts, deals, activities)


def shape(engine: Engine) -> dict:
    """Each table's columns (name, type, nullable) and indexes, the way they're stored."""
    inspector = inspect(engine)
    tables = {}
    for table in sorted(set(inspector.get_table_names()) - {"alembic_version"}):
        tables[table] = {
            "columns": [
                (c["name"], str(c["type"]), c["nullable"])
                for c in inspector.get_columns(table)
            ],
            "indexes": sorted(
                (i["name"], tuple(i["column_names"]))
                for i in inspector.get_indexes(table)
            ),
            "foreign_keys": sorted(
                (tuple(f["constrained_columns"]), f["referred_table"])
                for f in inspector.get_foreign_keys(table)
            ),
            "checks": sorted(
                c["name"] or "" for c in inspector.get_check_constraints(table)
            ),
        }
    return tables


def baseline(path: Path) -> Engine:
    """A database as it was before this change: the baseline's tables, no migration record."""
    engine = db.make_engine(path)
    module = importlib.import_module("backend.migrations.versions.0001_baseline")
    with engine.begin() as conn:
        context = MigrationContext.configure(conn)
        with Operations.context(context):
            module.upgrade()
    return engine


def test_migrations_on_an_empty_database_give_exactly_the_tables_in_db(tmp_path):
    migrated = db.make_engine(tmp_path / "migrated.db")
    assert migrate.migrate(migrated) is True
    expected = db.make_engine(tmp_path / "expected.db")
    db.metadata.create_all(expected)
    # Column order differs (migrations add columns at the end), so compare as sets.
    for table, actual in shape(migrated).items():
        wanted = shape(expected)[table]
        assert sorted(actual["columns"]) == sorted(wanted["columns"]), table
        assert actual["indexes"] == wanted["indexes"], table
        assert actual["foreign_keys"] == wanted["foreign_keys"], table
        assert actual["checks"] == wanted["checks"], table
    assert set(shape(migrated)) == set(shape(expected))
    with migrated.connect() as conn:
        assert migrate.current(conn) == migrate.head()


def test_a_database_from_before_migrations_keeps_its_rows_and_gains_the_columns(
    tmp_path,
):
    engine = baseline(tmp_path / "old.db")
    data = seed.generate(today=db.today())
    with engine.begin() as conn:
        for table, rows in zip(
            TODAY_ROWS,
            (data.organizations, data.contacts, data.deals, data.activities),
            strict=True,
        ):
            plain = [{k: v for k, v in r.items() if k in table.c} for r in rows]
            conn.execute(insert(table), plain)
        before = {
            t.name: conn.execute(select(func.count()).select_from(t)).scalar()
            for t in TODAY_ROWS
        }
        linked = conn.execute(
            select(func.count()).where(contacts.c.organization_id.is_not(None))
        ).scalar()
        assert migrate.current(conn) is None

    assert migrate.migrate(engine) is False  # not new: marked as the baseline, upgraded

    with engine.connect() as conn:
        assert migrate.current(conn) == migrate.head()
        for table in TODAY_ROWS:
            count = conn.execute(select(func.count()).select_from(table)).scalar()
            assert count == before[table.name]
            names = {c["name"] for c in inspect(conn).get_columns(table.name)}
            assert {"created_by", "updated_by"} <= names
        # Copying a table to add its foreign keys didn't unlink anything pointing at it.
        assert (
            conn.execute(
                select(func.count()).where(contacts.c.organization_id.is_not(None))
            ).scalar()
            == linked
        )
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").fetchall() == []
    engine.dispose()


def test_running_the_migrations_twice_changes_nothing(tmp_path):
    engine = db.make_engine(tmp_path / "twice.db")
    migrate.migrate(engine)
    first = shape(engine)
    assert migrate.migrate(engine) is False
    assert shape(engine) == first


def test_foreign_keys_are_back_on_after_migrating(tmp_path):
    engine = db.make_engine(tmp_path / "fk.db")
    migrate.migrate(engine)
    with engine.connect() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
