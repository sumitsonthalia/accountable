"""Settings, dates, the database engine and the tables (spec §3).

The same tables run on Postgres (Supabase, through DATABASE_URL) and on a SQLite file (when
DATABASE_URL isn't set, for development and the tests). Migrations in backend/migrations/
create and change them; see backend/migrate.py.
"""

import os
from datetime import UTC, date, datetime
from pathlib import Path

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Engine,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    column,
    create_engine,
    event,
    func,
    or_,
)

# ---------------------------------------------------------------- settings

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "accountable.db"


def db_path() -> Path:
    """The database file: ACCOUNTABLE_DB_PATH, or backend/data/accountable.db."""
    value = os.environ.get("ACCOUNTABLE_DB_PATH")
    return Path(value).resolve() if value else DEFAULT_DB_PATH


def normalize_url(url: str) -> str:
    """Postgres URLs as Supabase and Render give them, for SQLAlchemy's psycopg driver."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


def database_url() -> str:
    """DATABASE_URL (R-RUN-3), or the SQLite file at db_path() when it isn't set."""
    value = os.environ.get("DATABASE_URL", "").strip()
    return normalize_url(value) if value else f"sqlite:///{db_path()}"


def is_postgres(url: str) -> bool:
    return url.startswith("postgresql")


def today() -> date:
    """Today's date. ACCOUNTABLE_TODAY (YYYY-MM-DD) fixes it, for tests."""
    value = os.environ.get("ACCOUNTABLE_TODAY")
    return date.fromisoformat(value) if value else date.today()


def now() -> datetime:
    """
    The local date and time on today()'s date, to the minute: the precision people enter times
    in, so a stage change and an activity logged in the same minute keep the order they were
    made in (timelines break ties by id).
    """
    current = datetime.now().replace(second=0, microsecond=0)
    return datetime.combine(today(), current.time())


def utc_now() -> datetime:
    """For created_at and updated_at."""
    return datetime.now(UTC).replace(tzinfo=None, microsecond=0)


# ---------------------------------------------------------------- tables

STAGES = ("new", "qualified", "proposal", "negotiation", "won", "lost")
FUNNEL_STAGES = ("new", "qualified", "proposal", "negotiation", "won")
STATUSES = ("lead", "qualified", "customer")
KINDS = ("note", "call", "email", "stage_change")

metadata = MetaData()

USER_ID_LENGTH = 64
USER_TEXT_LENGTH = 320  # the longest email address


def _enum(values: tuple[str, ...], name: str) -> Enum:
    # Stored as text, with a CHECK constraint that rejects anything else.
    return Enum(
        *values, name=name, native_enum=False, create_constraint=True, length=20
    )


def _timestamps() -> list[Column]:
    return [
        Column("created_at", DateTime, nullable=False, default=utc_now),
        Column(
            "updated_at", DateTime, nullable=False, default=utc_now, onupdate=utc_now
        ),
    ]


def _people() -> list[Column]:
    """Who added the record and who last changed it (R-AUTH-8): empty means System."""
    return [
        Column("created_by", String(USER_ID_LENGTH), ForeignKey("users.id")),
        Column("updated_by", String(USER_ID_LENGTH), ForeignKey("users.id")),
    ]


# Each person who has changed something, as their latest access token named them. Sign-in
# itself is Supabase Auth's; this table only gives records a name and email to show.
users = Table(
    "users",
    metadata,
    Column("id", String(USER_ID_LENGTH), primary_key=True),
    Column("email", String(USER_TEXT_LENGTH), nullable=False),
    Column("name", String(USER_TEXT_LENGTH), nullable=False),
    *_timestamps(),
)


organizations = Table(
    "organizations",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(200), nullable=False),
    Column("website", String(300)),
    Column("industry", String(100)),
    Column("notes", Text),
    *_timestamps(),
    *_people(),
    CheckConstraint(
        func.length(func.trim(column("name"))) > 0, name="organization_name_not_blank"
    ),
)

contacts = Table(
    "contacts",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(200), nullable=False),
    Column("email", String(254)),
    Column("phone", String(50)),
    Column("job_title", String(200)),
    Column(
        "organization_id",
        Integer,
        ForeignKey("organizations.id", ondelete="SET NULL"),
        index=True,
    ),
    Column("status", _enum(STATUSES, "contact_status"), nullable=False, default="lead"),
    *_timestamps(),
    *_people(),
    CheckConstraint(
        func.length(func.trim(column("name"))) > 0, name="contact_name_not_blank"
    ),
)

deals = Table(
    "deals",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(200), nullable=False),
    Column(
        "organization_id",
        Integer,
        ForeignKey("organizations.id", ondelete="SET NULL"),
        index=True,
    ),
    Column(
        "contact_id",
        Integer,
        ForeignKey("contacts.id", ondelete="SET NULL"),
        index=True,
    ),
    Column("stage", _enum(STAGES, "deal_stage"), nullable=False),
    Column("value", Integer, nullable=False),
    Column("probability", Integer, nullable=False),
    Column("close_date", Date),
    Column("position", Float, nullable=False),
    Column(
        "furthest_stage", _enum(FUNNEL_STAGES, "deal_furthest_stage"), nullable=False
    ),
    *_timestamps(),
    *_people(),
    CheckConstraint(
        func.length(func.trim(column("name"))) > 0, name="deal_name_not_blank"
    ),
    CheckConstraint(column("value") >= 0, name="deal_value_not_negative"),
    CheckConstraint(
        column("probability").between(0, 100), name="deal_probability_range"
    ),
    Index("ix_deals_stage_position", "stage", "position"),
    Index("ix_deals_close_date", "close_date"),
)

activities = Table(
    "activities",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("kind", _enum(KINDS, "activity_kind"), nullable=False),
    Column(
        "contact_id",
        Integer,
        ForeignKey("contacts.id", ondelete="SET NULL"),
        index=True,
    ),
    Column("deal_id", Integer, ForeignKey("deals.id", ondelete="SET NULL"), index=True),
    Column("description", Text, nullable=False),
    Column("occurred_at", DateTime, nullable=False),
    Column("follow_up_date", Date),
    Column("done", Boolean, nullable=False, default=False),
    Column("from_stage", _enum(STAGES, "activity_from_stage")),
    Column("to_stage", _enum(STAGES, "activity_to_stage")),
    *_timestamps(),
    *_people(),
    CheckConstraint(
        func.length(func.trim(column("description"))) > 0,
        name="activity_description_not_blank",
    ),
    CheckConstraint(
        or_(column("contact_id").is_not(None), column("deal_id").is_not(None)),
        name="activity_has_contact_or_deal",
    ),
    Index("ix_activities_occurred_at", "occurred_at"),
    Index("ix_activities_follow_up", "follow_up_date", "done"),
)


# ---------------------------------------------------------------- engine


def _sqlite_lower(value: str | None) -> str | None:
    # SQLite's own lower() only knows A to Z. Python's matches Postgres, so "É" finds "é".
    return None if value is None else value.lower()


def make_engine(target: Path | str | None = None) -> Engine:
    """An engine for a SQLite file (a Path), a database URL, or database_url() if None.

    SQLite gets foreign keys on for every connection and a lower() that knows every
    letter; Postgres gets a check that each pooled connection is still alive.
    """
    if target is None:
        url = database_url()
    elif isinstance(target, Path):
        url = f"sqlite:///{target}"
    else:
        url = normalize_url(target)
    if is_postgres(url):
        return create_engine(url, pool_pre_ping=True)

    path = url.removeprefix("sqlite:///")
    if path and path != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(url, connect_args={"timeout": 30})

    @event.listens_for(engine, "connect")
    def _on_connect(dbapi_connection, _record):
        dbapi_connection.create_function("lower", 1, _sqlite_lower, deterministic=True)
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    return engine
