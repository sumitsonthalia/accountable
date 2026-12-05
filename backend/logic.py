"""Everything the app does with the data, as plain functions that take a connection.

Sections: errors; business rules (spec §4); months; positions; people; organizations;
contacts; deals and stage changes; activities and timelines; deleting; search; the pipeline;
the dashboard.

Every function that writes takes `user`, the signed-in person from the access token
({id, email, name}), or None for no one (the sample data). It records them as who added or
last changed what it writes (R-AUTH-8).
"""

from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from sqlalchemy import (
    Column,
    Connection,
    Insert,
    Select,
    Table,
    and_,
    case,
    delete,
    func,
    insert,
    or_,
    select,
    update,
)
from sqlalchemy.dialects import postgresql, sqlite

from backend import db
from backend.db import FUNNEL_STAGES, activities, contacts, deals, organizations, users

User = dict[str, str]

# ---------------------------------------------------------------- errors


class NotFound(Exception):
    """The record doesn't exist (404)."""


class Conflict(Exception):
    """The request can't be done as asked, such as editing a stage change (409)."""


class Invalid(Exception):
    """A field fails a rule the request model can't check, such as a missing link (422)."""

    def __init__(self, field: str, message: str):
        super().__init__(message)
        self.field = field
        self.message = message


# ---------------------------------------------------------------- business rules (spec §4)

STAGE_NAMES = {
    "new": "New",
    "qualified": "Qualified",
    "proposal": "Proposal",
    "negotiation": "Negotiation",
    "won": "Won",
    "lost": "Lost",
}
USUAL_PROBABILITY = {
    "new": 10,
    "qualified": 25,
    "proposal": 50,
    "negotiation": 75,
    "won": 100,
    "lost": 0,
}
OPEN_STAGES = ("new", "qualified", "proposal", "negotiation")
CLOSED_STAGES = ("won", "lost")
STAGE_COLOURS = {
    "new": {"fill": "#118AB2", "ink": "#0B6A8A", "tint": "#DBEDF3"},
    "qualified": {"fill": "#FFC145", "ink": "#8A5A00", "tint": "#FFF6E3"},
    "proposal": {"fill": "#F78C6B", "ink": "#B4471F", "tint": "#FEEEE9"},
    "negotiation": {"fill": "#073B4C", "ink": "#073B4C", "tint": "#DAE2E4"},
    "won": {"fill": "#06D6A0", "ink": "#057A5B", "tint": "#DAF9F1"},
    "lost": {"fill": "#8FA3A9", "ink": "#4E6872", "tint": "#EEF1F2"},
}
PIPELINE_CLOSED_DAYS = 30
FOLLOW_UP_DAYS = 7
RECENT_ACTIVITY = 10


def is_open(stage: str) -> bool:
    return stage in OPEN_STAGES


def is_late(stage: str, close_date: date | None, today: date) -> bool:
    """Open, and its expected close date is before today. Due today isn't late."""
    return is_open(stage) and close_date is not None and close_date < today


def expected_revenue(value: int, probability: int) -> float:
    """Value × probability. Rounded only for display."""
    return value * probability / 100


def stage_change_text(from_stage: str, to_stage: str) -> str:
    return f"Moved from {STAGE_NAMES[from_stage]} to {STAGE_NAMES[to_stage]}"


def further_stage(furthest: str, stage: str) -> str:
    """The furthest stage after moving to `stage`. It only moves up, and never for Lost."""
    if stage == "lost":
        return furthest
    return (
        stage
        if FUNNEL_STAGES.index(stage) > FUNNEL_STAGES.index(furthest)
        else furthest
    )


def meta() -> dict:
    return {
        "today": db.today().isoformat(),
        "stages": [
            {
                "key": key,
                "name": STAGE_NAMES[key],
                "probability": USUAL_PROBABILITY[key],
                "open": is_open(key),
                **STAGE_COLOURS[key],
            }
            for key in db.STAGES
        ],
        "statuses": [{"key": key, "name": key.capitalize()} for key in db.STATUSES],
        "kinds": [
            {"key": key, "name": key.capitalize()} for key in ("note", "call", "email")
        ],
    }


# ---------------------------------------------------------------- months


def month_start(day: date) -> date:
    return day.replace(day=1)


def add_months(first_of_month: date, months: int) -> date:
    index = first_of_month.year * 12 + first_of_month.month - 1 + months
    return date(index // 12, index % 12 + 1, 1)


def last_12_months(today: date) -> list[date]:
    """The first day of each of the last 12 calendar months, this one included, oldest first."""
    start = add_months(month_start(today), -11)
    return [add_months(start, i) for i in range(12)]


def month_key(first_of_month: date) -> str:
    return first_of_month.strftime("%Y-%m")


# ---------------------------------------------------------------- positions

POSITION_GAP = 1e-6


def bottom_position(
    conn: Connection, stage: str, exclude_id: int | None = None
) -> float:
    query = select(func.max(deals.c.position)).where(deals.c.stage == stage)
    if exclude_id is not None:
        query = query.where(deals.c.id != exclude_id)
    highest = conn.execute(query).scalar()
    return 1.0 if highest is None else highest + 1


def renumber(conn: Connection, stage: str, exclude_id: int | None = None) -> None:
    """Numbers a column 1, 2, 3 and so on, keeping its order."""
    query = (
        select(deals.c.id)
        .where(deals.c.stage == stage)
        .order_by(deals.c.position, deals.c.id)
    )
    if exclude_id is not None:
        query = query.where(deals.c.id != exclude_id)
    # Read every id first: updating rows while reading the same cursor would revisit them.
    for number, deal_id in enumerate(conn.execute(query).scalars().all(), start=1):
        conn.execute(
            update(deals).where(deals.c.id == deal_id).values(position=float(number))
        )


def position_for(
    conn: Connection,
    stage: str,
    before_id: int | None,
    after_id: int | None,
    moving_id: int,
) -> float:
    """The position for a card dropped between `before_id` (above) and `after_id` (below).

    Raises Conflict if a neighbour isn't in that stage any more, so the board reloads.
    """

    def neighbour(deal_id: int | None):
        if deal_id is None:
            return None
        if deal_id == moving_id:
            raise Conflict("A card can't be its own neighbour")
        row = conn.execute(
            select(deals.c.id, deals.c.position).where(
                deals.c.id == deal_id, deals.c.stage == stage
            )
        ).first()
        if row is None:
            raise Conflict("The board has changed. It has been reloaded.")
        return row

    before, after = neighbour(before_id), neighbour(after_id)
    if before is None and after is None:
        return bottom_position(conn, stage, exclude_id=moving_id)
    if after is None:
        return before.position + 1
    if before is None:
        return after.position - 1
    if (before.position, before.id) >= (after.position, after.id):
        raise Conflict("The board has changed. It has been reloaded.")
    if after.position - before.position < POSITION_GAP:
        renumber(conn, stage, exclude_id=moving_id)
        before, after = neighbour(before_id), neighbour(after_id)
    return (before.position + after.position) / 2


# ---------------------------------------------------------------- people

PEOPLE = ("created_by", "updated_by")


def upsert_user(conn: Connection, user: User | None) -> str | None:
    """Keeps the person's latest email and name (R-AUTH-8). Returns their id, or None."""
    if user is None:
        return None
    limit = db.USER_TEXT_LENGTH
    values = {
        "id": user["id"],
        "email": user["email"][:limit],
        "name": user["name"][:limit],
    }
    now = db.utc_now()
    dialect = postgresql if conn.dialect.name == "postgresql" else sqlite
    statement = dialect.insert(users).values(**values, created_at=now, updated_at=now)
    conn.execute(
        statement.on_conflict_do_update(
            index_elements=[users.c.id],
            set_={"email": values["email"], "name": values["name"], "updated_at": now},
            where=or_(users.c.email != values["email"], users.c.name != values["name"]),
        )
    )
    return values["id"]


def _added(conn: Connection, user: User | None) -> dict[str, str | None]:
    """created_by and updated_by for a new row."""
    person = upsert_user(conn, user)
    return {"created_by": person, "updated_by": person}


def _changed(conn: Connection, user: User | None) -> dict[str, str | None]:
    """updated_by for a changed row."""
    return {"updated_by": upsert_user(conn, user)}


def _plain(table: Table) -> list[Column]:
    """A table's columns without who added and changed it, for lists that stay small."""
    return [c for c in table.c if c.name not in PEOPLE]


def _with_people(query: Select, table: Table) -> Select:
    """Adds who added and who last changed each row, for _row() to gather."""
    for field in PEOPLE:
        person = users.alias(f"{table.name}_{field}")
        query = query.add_columns(
            person.c.id.label(f"{field}__id"),
            person.c.name.label(f"{field}__name"),
            person.c.email.label(f"{field}__email"),
        ).outerjoin(person, person.c.id == table.c[field])
    return query


def _row(row: Any) -> dict:
    """A row as a dict, with created_by and updated_by as {id, name, email} or None."""
    result = dict(row._mapping)
    for field in PEOPLE:
        if f"{field}__id" not in result:
            continue
        person = {key: result.pop(f"{field}__{key}") for key in ("id", "name", "email")}
        result[field] = person if person["id"] is not None else None
    return result


# ---------------------------------------------------------------- shared helpers


def _one(conn: Connection, query: Select) -> dict:
    row = conn.execute(query).first()
    if row is None:
        raise NotFound()
    return _row(row)


def _insert(conn: Connection, statement: Insert) -> int:
    """Run one INSERT and return the new row's id."""
    key = conn.execute(statement).inserted_primary_key
    assert key is not None  # a single-row INSERT always reports its key
    return key[0]


def _all(conn: Connection, query: Select) -> list[dict]:
    return [_row(row) for row in conn.execute(query)]


def _require(
    conn: Connection, table, record_id: int | None, field: str, message: str
) -> None:
    if record_id is None:
        return
    if conn.execute(select(table.c.id).where(table.c.id == record_id)).first() is None:
        raise Invalid(field, message)


def _exists(conn: Connection, table, record_id: int) -> None:
    if conn.execute(select(table.c.id).where(table.c.id == record_id)).first() is None:
        raise NotFound()


# ---------------------------------------------------------------- organizations

ORGANIZATION_FIELDS = ("name", "website", "industry", "notes")


def list_organizations(conn: Connection) -> list[dict]:
    contact_counts = (
        select(contacts.c.organization_id, func.count().label("n"))
        .group_by(contacts.c.organization_id)
        .subquery()
    )
    open_deals = (
        select(
            deals.c.organization_id,
            func.count().label("n"),
            func.sum(deals.c.value).label("value"),
        )
        .where(deals.c.stage.in_(OPEN_STAGES))
        .group_by(deals.c.organization_id)
        .subquery()
    )
    query = (
        select(
            *_plain(organizations),
            func.coalesce(contact_counts.c.n, 0).label("contact_count"),
            func.coalesce(open_deals.c.n, 0).label("open_deal_count"),
            func.coalesce(open_deals.c.value, 0).label("open_value"),
        )
        .outerjoin(
            contact_counts, contact_counts.c.organization_id == organizations.c.id
        )
        .outerjoin(open_deals, open_deals.c.organization_id == organizations.c.id)
        .order_by(organizations.c.name, organizations.c.id)
    )
    return _all(conn, query)


def get_organization(conn: Connection, org_id: int) -> dict:
    org = _one(
        conn,
        _with_people(select(organizations), organizations).where(
            organizations.c.id == org_id
        ),
    )
    org["contacts"] = _all(
        conn,
        select(*_plain(contacts))
        .where(contacts.c.organization_id == org_id)
        .order_by(contacts.c.name, contacts.c.id),
    )
    org["deals"] = _deal_dicts(
        conn,
        _deal_query()
        .where(deals.c.organization_id == org_id)
        .order_by(deals.c.close_date.desc(), deals.c.id),
    )
    open_list = [d for d in org["deals"] if is_open(d["stage"])]
    org["summary"] = {
        "open_deals": len(open_list),
        "open_value": sum(d["value"] for d in open_list),
        "won_value": sum(d["value"] for d in org["deals"] if d["stage"] == "won"),
    }
    return org


def create_organization(conn: Connection, data: dict, user: User | None = None) -> dict:
    values = {field: data.get(field) for field in ORGANIZATION_FIELDS}
    values.update(_added(conn, user))
    org_id = _insert(conn, insert(organizations).values(**values))
    return get_organization(conn, org_id)


def update_organization(
    conn: Connection, org_id: int, data: dict, user: User | None = None
) -> dict:
    _exists(conn, organizations, org_id)
    values = {field: data.get(field) for field in ORGANIZATION_FIELDS}
    values.update(_changed(conn, user))
    conn.execute(
        update(organizations).where(organizations.c.id == org_id).values(**values)
    )
    return get_organization(conn, org_id)


# ---------------------------------------------------------------- contacts

CONTACT_FIELDS = ("name", "email", "phone", "job_title", "organization_id", "status")


def _contact_query(people: bool = False) -> Select:
    """Contacts with their organization's name; with who added and changed them if asked."""
    columns = [contacts] if people else _plain(contacts)
    query = select(*columns, organizations.c.name.label("organization_name")).outerjoin(
        organizations, organizations.c.id == contacts.c.organization_id
    )
    return _with_people(query, contacts) if people else query


def list_contacts(conn: Connection) -> list[dict]:
    return _all(conn, _contact_query().order_by(contacts.c.name, contacts.c.id))


def get_contact(conn: Connection, contact_id: int) -> dict:
    contact = _one(conn, _contact_query(people=True).where(contacts.c.id == contact_id))
    contact["deals"] = _deal_dicts(
        conn,
        _deal_query()
        .where(deals.c.contact_id == contact_id)
        .order_by(deals.c.close_date.desc(), deals.c.id),
    )
    contact["follow_ups"] = _all(
        conn,
        _activity_query()
        .where(
            activities.c.contact_id == contact_id,
            activities.c.follow_up_date.is_not(None),
            activities.c.done.is_(False),
        )
        .order_by(activities.c.follow_up_date, activities.c.occurred_at),
    )
    return contact


def _contact_values(conn: Connection, data: dict) -> dict:
    values = {field: data.get(field) for field in CONTACT_FIELDS}
    values["status"] = values["status"] or "lead"
    _require(
        conn,
        organizations,
        values["organization_id"],
        "organization_id",
        "Choose an organization from the list",
    )
    return values


def create_contact(conn: Connection, data: dict, user: User | None = None) -> dict:
    values = _contact_values(conn, data)
    values.update(_added(conn, user))
    contact_id = _insert(conn, insert(contacts).values(**values))
    return get_contact(conn, contact_id)


def update_contact(
    conn: Connection, contact_id: int, data: dict, user: User | None = None
) -> dict:
    _exists(conn, contacts, contact_id)
    values = _contact_values(conn, data)
    values.update(_changed(conn, user))
    conn.execute(update(contacts).where(contacts.c.id == contact_id).values(**values))
    return get_contact(conn, contact_id)


# ---------------------------------------------------------------- deals and stage changes


def _deal_query(people: bool = False) -> Select:
    """Deals with their organization's and contact's names; with who added and changed
    them if asked."""
    columns = [deals] if people else _plain(deals)
    query = (
        select(
            *columns,
            organizations.c.name.label("organization_name"),
            contacts.c.name.label("contact_name"),
        )
        .outerjoin(organizations, organizations.c.id == deals.c.organization_id)
        .outerjoin(contacts, contacts.c.id == deals.c.contact_id)
    )
    return _with_people(query, deals) if people else query


def _deal_dicts(conn: Connection, query: Select) -> list[dict]:
    today = db.today()
    rows = _all(conn, query)
    for row in rows:
        row["is_late"] = is_late(row["stage"], row["close_date"], today)
        row["expected_revenue"] = expected_revenue(row["value"], row["probability"])
    return rows


def list_deals(conn: Connection) -> list[dict]:
    return _deal_dicts(conn, _deal_query().order_by(deals.c.close_date, deals.c.id))


def get_deal(conn: Connection, deal_id: int) -> dict:
    rows = _deal_dicts(conn, _deal_query(people=True).where(deals.c.id == deal_id))
    if not rows:
        raise NotFound()
    return rows[0]


def _deal_row(conn: Connection, deal_id: int):
    row = conn.execute(select(deals).where(deals.c.id == deal_id)).first()
    if row is None:
        raise NotFound()
    return row


def _check_deal_links(conn: Connection, data: dict) -> None:
    _require(
        conn,
        organizations,
        data.get("organization_id"),
        "organization_id",
        "Choose an organization from the list",
    )
    _require(
        conn,
        contacts,
        data.get("contact_id"),
        "contact_id",
        "Choose a contact from the list",
    )


def create_deal(conn: Connection, data: dict, user: User | None = None) -> dict:
    _check_deal_links(conn, data)
    stage = data["stage"]
    close_date = data.get("close_date")
    if stage in CLOSED_STAGES and close_date is None:
        close_date = db.today()
    values = {
        "name": data["name"],
        "organization_id": data.get("organization_id"),
        "contact_id": data.get("contact_id"),
        "stage": stage,
        "value": data["value"],
        "probability": USUAL_PROBABILITY[stage]
        if data.get("probability") is None
        else data["probability"],
        "close_date": close_date,
        "position": bottom_position(conn, stage),
        "furthest_stage": "new" if stage == "lost" else stage,
        **_added(conn, user),
    }
    deal_id = _insert(conn, insert(deals).values(**values))
    return get_deal(conn, deal_id)


def change_stage(
    conn: Connection,
    deal_id: int,
    stage: str,
    *,
    probability: int | None = None,
    set_close_date: bool = True,
    position: float | None = None,
    user: User | None = None,
) -> bool:
    """Moves a deal to `stage` in one transaction (spec §4). Returns True if the stage changed.

    The probability becomes the stage's usual one unless one is given (the edit form's).
    Won or Lost sets the close date to today unless `set_close_date` is False. A stage-change
    entry is written on the deal, as added by `user`. Without a position, the deal goes to the
    bottom of its column.
    """
    deal = _deal_row(conn, deal_id)
    people = _added(conn, user)
    if deal.stage == stage:
        if position is not None:
            conn.execute(
                update(deals)
                .where(deals.c.id == deal_id)
                .values(position=position, updated_by=people["updated_by"])
            )
        return False
    values: dict[str, Any] = {
        "updated_by": people["updated_by"],
        "stage": stage,
        "probability": USUAL_PROBABILITY[stage] if probability is None else probability,
        "furthest_stage": further_stage(deal.furthest_stage, stage),
        "position": position
        if position is not None
        else bottom_position(conn, stage, exclude_id=deal_id),
    }
    if stage in CLOSED_STAGES and set_close_date:
        values["close_date"] = db.today()
    conn.execute(update(deals).where(deals.c.id == deal_id).values(**values))
    conn.execute(
        insert(activities).values(
            kind="stage_change",
            deal_id=deal_id,
            contact_id=None,
            description=stage_change_text(deal.stage, stage),
            occurred_at=db.now(),
            from_stage=deal.stage,
            to_stage=stage,
            done=False,
            **people,
        )
    )
    return True


def update_deal(
    conn: Connection, deal_id: int, data: dict, user: User | None = None
) -> dict:
    current = _deal_row(conn, deal_id)
    _check_deal_links(conn, data)
    values: dict[str, Any] = {
        **_changed(conn, user),
        "name": data["name"],
        "organization_id": data.get("organization_id"),
        "contact_id": data.get("contact_id"),
        "value": data["value"],
        "close_date": data.get("close_date"),
    }
    stage_changes = data["stage"] != current.stage
    if not stage_changes and data.get("probability") is not None:
        values["probability"] = data["probability"]
    conn.execute(update(deals).where(deals.c.id == deal_id).values(**values))
    if stage_changes:
        change_stage(
            conn,
            deal_id,
            data["stage"],
            probability=data.get("probability"),
            # Choice 8: a close date the user changed in the same save is kept.
            set_close_date=data.get("close_date") == current.close_date,
            user=user,
        )
    return get_deal(conn, deal_id)


def move_deal(
    conn: Connection,
    deal_id: int,
    stage: str,
    before_id: int | None,
    after_id: int | None,
    user: User | None = None,
) -> dict:
    """The board's drag and the deal page's stage control."""
    _deal_row(conn, deal_id)
    position = position_for(conn, stage, before_id, after_id, deal_id)
    change_stage(conn, deal_id, stage, position=position, user=user)
    return get_deal(conn, deal_id)


# ---------------------------------------------------------------- activities and timelines

ACTIVITY_FIELDS = (
    "kind",
    "description",
    "occurred_at",
    "follow_up_date",
    "done",
    "contact_id",
    "deal_id",
)


def _activity_query() -> Select:
    deal_org = organizations.alias("deal_org")
    contact_org = organizations.alias("contact_org")
    query = (
        select(
            activities,
            contacts.c.name.label("contact_name"),
            deals.c.name.label("deal_name"),
            func.coalesce(deal_org.c.name, contact_org.c.name).label(
                "organization_name"
            ),
        )
        .outerjoin(contacts, contacts.c.id == activities.c.contact_id)
        .outerjoin(deals, deals.c.id == activities.c.deal_id)
        .outerjoin(deal_org, deal_org.c.id == deals.c.organization_id)
        .outerjoin(contact_org, contact_org.c.id == contacts.c.organization_id)
    )
    return _with_people(query, activities)


def get_activity(conn: Connection, activity_id: int) -> dict:
    return _one(conn, _activity_query().where(activities.c.id == activity_id))


def _activity_row(conn: Connection, activity_id: int):
    row = conn.execute(select(activities).where(activities.c.id == activity_id)).first()
    if row is None:
        raise NotFound()
    if row.kind == "stage_change":
        raise Conflict("Stage changes are recorded automatically and can't be changed")
    return row


def _activity_values(conn: Connection, data: dict) -> dict:
    if data["kind"] == "stage_change":
        raise Conflict(
            "Stage changes are recorded automatically and can't be logged by hand"
        )
    values = {field: data.get(field) for field in ACTIVITY_FIELDS}
    if values["contact_id"] is None and values["deal_id"] is None:
        raise Invalid("contact_id", "Choose a contact or a deal")
    _require(
        conn,
        contacts,
        values["contact_id"],
        "contact_id",
        "Choose a contact from the list",
    )
    _require(conn, deals, values["deal_id"], "deal_id", "Choose a deal from the list")
    if values["follow_up_date"] is None:
        values["done"] = False
    values["done"] = bool(values["done"])
    return values


def create_activity(conn: Connection, data: dict, user: User | None = None) -> dict:
    values = _activity_values(conn, data)
    values.update(_added(conn, user))
    if values["deal_id"] is not None and values["contact_id"] is None:
        # Spec concern 7: linked to the deal's main contact at the time it's logged.
        values["contact_id"] = conn.execute(
            select(deals.c.contact_id).where(deals.c.id == values["deal_id"])
        ).scalar()
    activity_id = _insert(conn, insert(activities).values(**values))
    return get_activity(conn, activity_id)


def update_activity(
    conn: Connection, activity_id: int, data: dict, user: User | None = None
) -> dict:
    _activity_row(conn, activity_id)
    values = _activity_values(conn, data)
    values.update(_changed(conn, user))
    conn.execute(
        update(activities).where(activities.c.id == activity_id).values(**values)
    )
    return get_activity(conn, activity_id)


def set_done(
    conn: Connection, activity_id: int, done: bool, user: User | None = None
) -> dict:
    _activity_row(conn, activity_id)
    conn.execute(
        update(activities)
        .where(activities.c.id == activity_id)
        .values(done=done, **_changed(conn, user))
    )
    return get_activity(conn, activity_id)


def timeline(
    conn: Connection, kind: str, record_id: int, limit: int = 20, offset: int = 0
) -> dict:
    """A contact's or deal's timeline, newest first."""
    table, link = (
        (contacts, activities.c.contact_id)
        if kind == "contact"
        else (deals, activities.c.deal_id)
    )
    _exists(conn, table, record_id)
    total = conn.execute(
        select(func.count()).select_from(activities).where(link == record_id)
    ).scalar()
    items = _all(
        conn,
        _activity_query()
        .where(link == record_id)
        .order_by(activities.c.occurred_at.desc(), activities.c.id.desc())
        .limit(limit)
        .offset(offset),
    )
    return {"items": items, "total": total}


# ---------------------------------------------------------------- deleting
#
# delete_impact() and delete() use the same query for each linked set, so the dialog's
# counts are the rows the delete acts on. Each action is "unlink" or "delete".


def _linked_sets(
    kind: str, record_id: int
) -> list[tuple[str, Any, Any, str, str | None]]:
    """(name, table, where, action, column to unlink) for each set of linked records."""
    a = activities.c
    if kind == "organization":
        return [
            (
                "contacts",
                contacts,
                contacts.c.organization_id == record_id,
                "unlink",
                "organization_id",
            ),
            (
                "deals",
                deals,
                deals.c.organization_id == record_id,
                "unlink",
                "organization_id",
            ),
        ]
    if kind == "contact":
        return [
            ("deals", deals, deals.c.contact_id == record_id, "unlink", "contact_id"),
            (
                "activities_deleted",
                activities,
                and_(a.contact_id == record_id, a.deal_id.is_(None)),
                "delete",
                None,
            ),
            (
                "activities_kept",
                activities,
                and_(a.contact_id == record_id, a.deal_id.is_not(None)),
                "unlink",
                "contact_id",
            ),
        ]
    if kind == "deal":
        return [
            (
                "stage_changes",
                activities,
                and_(a.deal_id == record_id, a.kind == "stage_change"),
                "delete",
                None,
            ),
            (
                "activities_deleted",
                activities,
                and_(
                    a.deal_id == record_id,
                    a.kind != "stage_change",
                    a.contact_id.is_(None),
                ),
                "delete",
                None,
            ),
            (
                "activities_kept",
                activities,
                and_(a.deal_id == record_id, a.contact_id.is_not(None)),
                "unlink",
                "deal_id",
            ),
        ]
    raise ValueError(kind)


_TABLES = {"organization": organizations, "contact": contacts, "deal": deals}


def delete_impact(conn: Connection, kind: str, record_id: int) -> dict:
    table = _TABLES[kind]
    name = conn.execute(select(table.c.name).where(table.c.id == record_id)).scalar()
    if name is None:
        raise NotFound()
    counts = {
        set_name: conn.execute(
            select(func.count()).select_from(set_table).where(where)
        ).scalar()
        for set_name, set_table, where, _action, _column in _linked_sets(
            kind, record_id
        )
    }
    return {"name": name, **counts}


def delete_record(
    conn: Connection, kind: str, record_id: int, user: User | None = None
) -> dict:
    """Deletes the record, unlinking or deleting its linked records (R-DEL-2 to 4). The
    records it unlinks are changed by `user`."""
    impact = delete_impact(conn, kind, record_id)
    changed = _changed(conn, user)
    for _set_name, set_table, where, action, column_name in _linked_sets(
        kind, record_id
    ):
        if action == "delete":
            conn.execute(delete(set_table).where(where))
        else:
            conn.execute(
                update(set_table).where(where).values({column_name: None, **changed})
            )
    table = _TABLES[kind]
    conn.execute(delete(table).where(table.c.id == record_id))
    return impact


def delete_activity(
    conn: Connection, activity_id: int, user: User | None = None
) -> None:
    _activity_row(conn, activity_id)
    upsert_user(conn, user)
    conn.execute(delete(activities).where(activities.c.id == activity_id))


# ---------------------------------------------------------------- search (R-SHELL-5)

SEARCH_MAX_LENGTH = 100
SEARCH_LIMIT = 8


def _like_pattern(text: str) -> str:
    """`text` for LIKE with `\\` as the escape, so % and _ match only themselves."""
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _find(query: Select, table: Table, text: str) -> Select:
    """Rows whose name contains `text`, ignoring case: those starting with it first, then
    by name. lower() is Postgres's own, and on SQLite it's Python's (db.make_engine)."""
    name = func.lower(table.c.name)
    pattern = _like_pattern(text.lower())
    starts = case((name.like(f"{pattern}%", escape="\\"), 0), else_=1)
    return (
        query.where(name.like(f"%{pattern}%", escape="\\"))
        .order_by(starts, name, table.c.id)
        .limit(SEARCH_LIMIT)
    )


def search(conn: Connection, q: str | None) -> dict:
    """Organizations, contacts and deals whose name contains `q`, up to 8 of each."""
    text = (q or "").strip()[:SEARCH_MAX_LENGTH]
    if not text:
        return {"organizations": [], "contacts": [], "deals": []}
    org_name = organizations.c.name.label("organization_name")
    return {
        "organizations": _all(
            conn,
            _find(
                select(
                    organizations.c.id, organizations.c.name, organizations.c.industry
                ),
                organizations,
                text,
            ),
        ),
        "contacts": _all(
            conn,
            _find(
                select(contacts.c.id, contacts.c.name, org_name).outerjoin(
                    organizations, organizations.c.id == contacts.c.organization_id
                ),
                contacts,
                text,
            ),
        ),
        "deals": _all(
            conn,
            _find(
                select(deals.c.id, deals.c.name, org_name, deals.c.stage).outerjoin(
                    organizations, organizations.c.id == deals.c.organization_id
                ),
                deals,
                text,
            ),
        ),
    }


# ---------------------------------------------------------------- the pipeline


def _totals(cards: list[dict]) -> dict:
    return {
        "count": len(cards),
        "value": sum(c["value"] for c in cards),
        "expected": sum(c["expected_revenue"] for c in cards),
    }


def pipeline(conn: Connection) -> dict:
    """Open deals, and Won and Lost closed in the last 30 days (counting today), by position."""
    today = db.today()
    since = today - timedelta(days=PIPELINE_CLOSED_DAYS - 1)
    cards = _deal_dicts(
        conn,
        _deal_query()
        .where(
            or_(
                deals.c.stage.in_(OPEN_STAGES),
                and_(deals.c.stage.in_(CLOSED_STAGES), deals.c.close_date >= since),
            )
        )
        .order_by(deals.c.position, deals.c.id),
    )
    columns = []
    for stage in db.STAGES:
        stage_cards = [c for c in cards if c["stage"] == stage]
        columns.append({"stage": stage, "deals": stage_cards, **_totals(stage_cards)})
    open_cards = [c for c in cards if is_open(c["stage"])]
    return {
        "today": today.isoformat(),
        "closed_since": since.isoformat(),
        "columns": columns,
        "totals": {
            **_totals(open_cards),
            "late": sum(1 for c in open_cards if c["is_late"]),
        },
    }


# ---------------------------------------------------------------- the dashboard


def dashboard(conn: Connection) -> dict:
    """Every figure on the dashboard, worked out from the database each time (R-DASH-7)."""
    today = db.today()
    this_month = month_start(today)
    next_month = add_months(this_month, 1)
    last_month = add_months(this_month, -1)
    months = last_12_months(today)
    window_start = months[0]
    is_open_deal = deals.c.stage.in_(OPEN_STAGES)
    closed_in_window = and_(
        deals.c.stage.in_(CLOSED_STAGES),
        deals.c.close_date >= window_start,
        deals.c.close_date < next_month,
    )

    # Headline figures.
    open_count, open_value, open_weighted = conn.execute(
        select(
            func.count(),
            func.coalesce(func.sum(deals.c.value), 0),
            func.coalesce(func.sum(deals.c.value * deals.c.probability), 0),
        ).where(is_open_deal)
    ).one()
    late = conn.execute(
        select(func.count()).where(is_open_deal, deals.c.close_date < today)
    ).scalar()

    def won_between(start: date, end: date) -> dict:
        count, value = conn.execute(
            select(func.count(), func.coalesce(func.sum(deals.c.value), 0)).where(
                deals.c.stage == "won",
                deals.c.close_date >= start,
                deals.c.close_date < end,
            )
        ).one()
        return {"count": count, "value": value}

    # Won and lost by month, over the last 12 months. Grouped here rather than in SQL,
    # since SQLite and Postgres name a date's month differently.
    by_month: dict[tuple[str, str], dict[str, int]] = defaultdict(
        lambda: {"count": 0, "value": 0}
    )
    for row in conn.execute(
        select(deals.c.close_date, deals.c.stage, deals.c.value).where(closed_in_window)
    ):
        totals_for = by_month[(month_key(month_start(row.close_date)), row.stage)]
        totals_for["count"] += 1
        totals_for["value"] += row.value
    monthly = []
    won_total = lost_total = 0
    for first in months:
        key = month_key(first)
        won, lost = by_month[(key, "won")], by_month[(key, "lost")]
        won_total += won["count"]
        lost_total += lost["count"]
        monthly.append(
            {
                "month": key,
                "won_value": won["value"],
                "won_count": won["count"],
                "lost_count": lost["count"],
            }
        )

    # Expected revenue of open deals by expected close month, for the next 3 months.
    forecast_end = add_months(this_month, 4)
    forecast_rows: dict[str, int] = defaultdict(int)
    for row in conn.execute(
        select(deals.c.close_date, deals.c.value, deals.c.probability).where(
            is_open_deal,
            deals.c.close_date >= next_month,
            deals.c.close_date < forecast_end,
        )
    ):
        forecast_rows[month_key(month_start(row.close_date))] += (
            row.value * row.probability
        )
    forecast = [
        {
            "month": month_key(first),
            "expected": forecast_rows[month_key(first)] / 100,
        }
        for first in (add_months(this_month, i) for i in (1, 2, 3))
    ]

    # The funnel: value reaching each stage, by furthest stage (spec concern 10).
    reached = {
        row.furthest_stage: row
        for row in conn.execute(
            select(
                deals.c.furthest_stage,
                func.count().label("count"),
                func.sum(deals.c.value).label("value"),
            )
            .where(or_(is_open_deal, closed_in_window))
            .group_by(deals.c.furthest_stage)
        )
    }
    totals: list[tuple[str, int, int]] = []
    count = value = 0
    for stage in reversed(FUNNEL_STAGES):
        row = reached.get(stage)
        count += row.count if row else 0
        value += row.value if row else 0
        totals.append((stage, count, value))
    totals.reverse()
    funnel = []
    previous: int | None = None
    for stage, count, value in totals:
        conversion = (
            None
            if previous is None
            else (round(100 * value / previous) if previous else 0)
        )
        funnel.append(
            {"stage": stage, "count": count, "value": value, "conversion": conversion}
        )
        previous = value

    # Follow-ups: every overdue one, then those due in the next 7 days, soonest first.
    follow_ups = _all(
        conn,
        _activity_query()
        .where(
            activities.c.follow_up_date.is_not(None),
            activities.c.done.is_(False),
            activities.c.follow_up_date <= today + timedelta(days=FOLLOW_UP_DAYS),
        )
        .order_by(
            activities.c.follow_up_date, activities.c.occurred_at, activities.c.id
        ),
    )

    recent = _all(
        conn,
        _activity_query()
        .order_by(activities.c.occurred_at.desc(), activities.c.id.desc())
        .limit(RECENT_ACTIVITY),
    )

    return {
        "today": today.isoformat(),
        "open": {"count": open_count, "value": open_value, "late": late},
        "expected_revenue": open_weighted / 100,
        "won_this_month": won_between(this_month, next_month),
        "won_last_month": won_between(last_month, this_month),
        "win_rate": {
            "won": won_total,
            "lost": lost_total,
            "percent": round(100 * won_total / (won_total + lost_total))
            if won_total + lost_total
            else None,
        },
        "monthly": monthly,
        "forecast": forecast,
        "funnel": funnel,
        "follow_ups": follow_ups,
        "follow_ups_overdue": sum(1 for f in follow_ups if f["follow_up_date"] < today),
        "recent_activity": recent,
    }
