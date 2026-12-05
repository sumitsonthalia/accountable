"""B-LOGIC: the business rules, positions, stage changes, dates and database constraints."""

from datetime import date, timedelta

import pytest
from sqlalchemy import insert, select, text
from sqlalchemy.exc import IntegrityError

from backend import db, logic
from backend.db import activities, deals


def make_deal(conn, name="Deal", stage="new", value=1000, **extra) -> dict:
    return logic.create_deal(
        conn, {"name": name, "stage": stage, "value": value, **extra}
    )


def column(conn, stage) -> list[str]:
    rows = conn.execute(
        select(deals.c.name)
        .where(deals.c.stage == stage)
        .order_by(deals.c.position, deals.c.id)
    )
    return list(rows.scalars())


def entries(conn, deal_id) -> list[str]:
    rows = conn.execute(
        select(activities.c.description)
        .where(activities.c.deal_id == deal_id)
        .order_by(activities.c.id)
    )
    return list(rows.scalars())


# ---------------------------------------------------------------- rules


def test_usual_probabilities():
    assert logic.USUAL_PROBABILITY == {
        "new": 10,
        "qualified": 25,
        "proposal": 50,
        "negotiation": 75,
        "won": 100,
        "lost": 0,
    }


def test_open_means_not_won_or_lost():
    assert [s for s in db.STAGES if logic.is_open(s)] == [
        "new",
        "qualified",
        "proposal",
        "negotiation",
    ]


@pytest.mark.parametrize(
    ("stage", "close_date", "late"),
    [
        ("proposal", date(2026, 12, 4), True),  # open and before today
        ("proposal", date(2026, 12, 5), False),  # due today
        ("proposal", date(2026, 12, 6), False),
        ("won", date(2026, 11, 1), False),  # closed, with a past date
        ("lost", date(2026, 11, 1), False),
        ("new", None, False),  # no close date
    ],
)
def test_late(stage, close_date, late):
    assert logic.is_late(stage, close_date, date(2026, 12, 5)) is late


def test_expected_revenue():
    assert logic.expected_revenue(12500, 25) == 3125
    assert logic.expected_revenue(999, 75) == pytest.approx(749.25)
    assert logic.expected_revenue(5000, 0) == 0


def test_stage_change_text():
    assert (
        logic.stage_change_text("proposal", "negotiation")
        == "Moved from Proposal to Negotiation"
    )


# ---------------------------------------------------------------- positions


def test_new_deal_goes_to_the_bottom(conn):
    for name in "ABC":
        make_deal(conn, name)
    assert column(conn, "new") == ["A", "B", "C"]


def test_drop_at_top_middle_and_bottom(conn):
    a, b, c = (make_deal(conn, n) for n in "ABC")
    moving = make_deal(conn, "M", stage="qualified")

    logic.move_deal(conn, moving["id"], "new", None, a["id"])  # top
    assert column(conn, "new") == ["M", "A", "B", "C"]
    logic.move_deal(
        conn, moving["id"], "new", b["id"], c["id"]
    )  # middle, within its own column
    assert column(conn, "new") == ["A", "B", "M", "C"]
    logic.move_deal(conn, moving["id"], "new", c["id"], None)  # bottom
    assert column(conn, "new") == ["A", "B", "C", "M"]


def test_drop_in_an_empty_column(conn):
    moving = make_deal(conn, "M")
    logic.move_deal(conn, moving["id"], "proposal", None, None)
    assert column(conn, "proposal") == ["M"]
    assert column(conn, "new") == []


def test_stale_neighbour_is_a_conflict(conn):
    a = make_deal(conn, "A")
    elsewhere = make_deal(conn, "E", stage="qualified")
    moving = make_deal(conn, "M")
    with pytest.raises(logic.Conflict):
        logic.move_deal(conn, moving["id"], "new", elsewhere["id"], None)
    with pytest.raises(logic.Conflict):
        logic.move_deal(conn, moving["id"], "new", None, 99999)
    with pytest.raises(logic.Conflict):
        logic.move_deal(conn, moving["id"], "new", moving["id"], None)
    with pytest.raises(logic.Conflict):  # neighbours in the wrong order
        b = make_deal(conn, "B")
        logic.move_deal(conn, moving["id"], "new", b["id"], a["id"])


def test_renumbering_keeps_the_order(conn):
    a, b, c = (make_deal(conn, n) for n in "ABC")
    # Squeeze A and B to within 1e-6 of each other.
    conn.execute(deals.update().where(deals.c.id == a["id"]).values(position=5.0))
    conn.execute(deals.update().where(deals.c.id == b["id"]).values(position=5.0000001))
    conn.execute(deals.update().where(deals.c.id == c["id"]).values(position=9.0))
    moving = make_deal(conn, "M", stage="won")
    logic.move_deal(conn, moving["id"], "new", a["id"], b["id"])
    assert column(conn, "new") == ["A", "M", "B", "C"]
    positions = list(
        conn.execute(
            select(deals.c.position)
            .where(deals.c.stage == "new")
            .order_by(deals.c.position)
        ).scalars()
    )
    assert positions == [1.0, 1.5, 2.0, 3.0]


def test_many_drops_between_the_same_two_cards(conn):
    a, b = make_deal(conn, "A"), make_deal(conn, "B")
    names = []
    for i in range(
        60
    ):  # halving 60 times passes 1e-6, so the column is renumbered on the way
        m = make_deal(conn, f"M{i}", stage="qualified")
        logic.move_deal(
            conn, m["id"], "new", a["id"], names[-1][1] if names else b["id"]
        )
        names.append((f"M{i}", m["id"]))
    # Each new card went just below A, above the one before it.
    expected = ["A"] + [n for n, _ in reversed(names)] + ["B"]
    assert column(conn, "new") == expected


# ---------------------------------------------------------------- stage changes


def test_stage_change_sets_stage_probability_and_one_entry(conn):
    deal = make_deal(conn, "D", stage="proposal", probability=60)
    logic.move_deal(conn, deal["id"], "negotiation", None, None)
    moved = logic.get_deal(conn, deal["id"])
    assert (moved["stage"], moved["probability"]) == ("negotiation", 75)
    assert entries(conn, deal["id"]) == ["Moved from Proposal to Negotiation"]
    entry = conn.execute(
        select(activities).where(activities.c.deal_id == deal["id"])
    ).one()
    assert (entry.kind, entry.from_stage, entry.to_stage, entry.contact_id) == (
        "stage_change",
        "proposal",
        "negotiation",
        None,
    )
    assert entry.occurred_at.date() == date(2026, 12, 5)


def test_an_activity_logged_after_a_stage_change_in_the_same_minute_comes_first(conn):
    """Stage changes are timed to the minute, like the times people enter."""
    deal = make_deal(conn, "D", stage="new")
    logic.move_deal(conn, deal["id"], "qualified", None, None)
    logged_at = db.now()
    assert logged_at.second == 0
    logic.create_activity(
        conn,
        {
            "kind": "call",
            "description": "Called",
            "occurred_at": logged_at,
            "deal_id": deal["id"],
        },
    )
    items = logic.timeline(conn, "deal", deal["id"])["items"]
    assert [i["description"] for i in items] == [
        "Called",
        "Moved from New to Qualified",
    ]


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_won_or_lost_sets_the_close_date_to_today(conn, stage):
    deal = make_deal(conn, "D", stage="negotiation", close_date=date(2027, 2, 1))
    logic.move_deal(conn, deal["id"], stage, None, None)
    moved = logic.get_deal(conn, deal["id"])
    assert moved["close_date"] == date(2026, 12, 5)
    assert moved["probability"] == logic.USUAL_PROBABILITY[stage]


def test_reopening_keeps_the_close_date_and_the_deal_is_late(conn, monkeypatch):
    deal = make_deal(conn, "D", stage="negotiation")
    logic.move_deal(conn, deal["id"], "won", None, None)
    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2026-12-09")
    logic.move_deal(conn, deal["id"], "proposal", None, None)
    reopened = logic.get_deal(conn, deal["id"])
    assert reopened["close_date"] == date(2026, 12, 5)
    assert reopened["is_late"] is True
    assert reopened["probability"] == 50


def test_furthest_stage_only_moves_up_and_never_for_lost(conn):
    deal = make_deal(conn, "D")
    furthest = lambda: logic.get_deal(conn, deal["id"])["furthest_stage"]
    logic.move_deal(conn, deal["id"], "proposal", None, None)
    assert furthest() == "proposal"
    logic.move_deal(conn, deal["id"], "qualified", None, None)
    assert furthest() == "proposal"
    logic.move_deal(conn, deal["id"], "lost", None, None)
    assert furthest() == "proposal"
    logic.move_deal(conn, deal["id"], "won", None, None)
    assert furthest() == "won"
    logic.move_deal(conn, deal["id"], "negotiation", None, None)
    assert furthest() == "won"


def test_moving_within_a_column_writes_no_entry(conn):
    a, b = make_deal(conn, "A"), make_deal(conn, "B")
    logic.move_deal(conn, b["id"], "new", None, a["id"])
    assert column(conn, "new") == ["B", "A"]
    assert entries(conn, b["id"]) == []


def test_edit_keeps_the_probability_the_user_sent(conn):
    deal = make_deal(conn, "D", stage="new")
    body = {"name": "D", "stage": "qualified", "value": 1000, "probability": 40}
    logic.update_deal(conn, deal["id"], body)
    assert logic.get_deal(conn, deal["id"])["probability"] == 40
    assert entries(conn, deal["id"]) == ["Moved from New to Qualified"]
    # No probability sent with a new stage: the usual one.
    logic.update_deal(
        conn, deal["id"], {**body, "stage": "proposal", "probability": None}
    )
    assert logic.get_deal(conn, deal["id"])["probability"] == 50
    # A probability set by hand with no change of stage is kept.
    logic.update_deal(
        conn, deal["id"], {**body, "stage": "proposal", "probability": 65}
    )
    assert logic.get_deal(conn, deal["id"])["probability"] == 65


def test_edit_to_won_sets_today_unless_the_close_date_changed_too(conn):
    """Plan choice 8."""
    first = make_deal(conn, "F", stage="negotiation", close_date=date(2027, 1, 15))
    base = {"name": "F", "value": 1000, "stage": "won", "close_date": date(2027, 1, 15)}
    logic.update_deal(conn, first["id"], base)
    assert logic.get_deal(conn, first["id"])["close_date"] == date(2026, 12, 5)

    second = make_deal(conn, "S", stage="negotiation", close_date=date(2027, 1, 15))
    logic.update_deal(
        conn, second["id"], {**base, "name": "S", "close_date": date(2026, 11, 30)}
    )
    assert logic.get_deal(conn, second["id"])["close_date"] == date(2026, 11, 30)


def test_a_new_deal_at_won_closes_today(conn):
    deal = make_deal(conn, "W", stage="won")
    assert (deal["close_date"], deal["probability"], deal["furthest_stage"]) == (
        date(2026, 12, 5),
        100,
        "won",
    )
    lost = make_deal(conn, "L", stage="lost")
    assert (lost["close_date"], lost["furthest_stage"]) == (date(2026, 12, 5), "new")


# ---------------------------------------------------------------- dates


def test_today_comes_from_the_setting(monkeypatch):
    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2027-02-28")
    assert db.today() == date(2027, 2, 28)
    assert db.now().date() == date(2027, 2, 28)
    monkeypatch.delenv("ACCOUNTABLE_TODAY")
    assert db.today() == date.today()


@pytest.mark.parametrize(
    ("today", "first", "last"),
    [
        (date(2026, 12, 1), "2026-01", "2026-12"),  # the 1st of a month
        (date(2026, 12, 31), "2026-01", "2026-12"),  # the 31st
        (date(2027, 1, 1), "2026-02", "2027-01"),  # 1 January: across the year end
        (date(2027, 2, 28), "2026-03", "2027-02"),  # a 28-day February
        (date(2026, 3, 31), "2025-04", "2026-03"),  # a month after February
    ],
)
def test_month_buckets(today, first, last):
    months = logic.last_12_months(today)
    keys = [logic.month_key(m) for m in months]
    assert len(keys) == 12 and len(set(keys)) == 12
    assert (keys[0], keys[-1]) == (first, last)
    assert all(m.day == 1 for m in months)
    assert keys == sorted(keys)


def test_add_months_across_years():
    assert logic.add_months(date(2026, 12, 1), 1) == date(2027, 1, 1)
    assert logic.add_months(date(2027, 1, 1), -1) == date(2026, 12, 1)
    assert logic.add_months(date(2027, 1, 1), -13) == date(2025, 12, 1)


# ---------------------------------------------------------------- database


def test_foreign_keys_are_on(conn):
    assert conn.execute(text("PRAGMA foreign_keys")).scalar() == 1


def _base_deal(**changes):
    values = {
        "name": "X",
        "stage": "new",
        "value": 1,
        "probability": 10,
        "position": 1.0,
        "furthest_stage": "new",
    }
    return {**values, **changes}


@pytest.mark.parametrize(
    "changes",
    [
        {"stage": "closed"},
        {"value": -1},
        {"probability": 101},
        {"probability": -1},
        {"name": "  "},
    ],
)
def test_constraints_reject_bad_deals(engine, changes):
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(insert(deals).values(**_base_deal(**changes)))


def test_constraints_reject_an_activity_with_neither_contact_nor_deal(engine):
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            insert(activities).values(
                kind="note", description="Hello", occurred_at=db.now()
            )
        )


def test_constraints_reject_a_link_to_a_missing_record(engine):
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(insert(deals).values(**_base_deal(organization_id=12345)))


def test_follow_up_window_is_a_week(conn):
    """Day 7 is in the follow-ups list and day 8 isn't (checked fully in test_api)."""
    assert logic.FOLLOW_UP_DAYS == 7
    assert date(2026, 12, 5) + timedelta(days=logic.FOLLOW_UP_DAYS) == date(
        2026, 12, 12
    )
