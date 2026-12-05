"""B-SEED: the sample data meets every target in spec §7."""

from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

import pytest
from sqlalchemy import func, select

from backend import db, logic, seed
from backend.db import activities, contacts, deals, organizations

TODAY = date(2026, 12, 5)


@pytest.fixture(scope="module")
def data():
    return seed.generate(today=TODAY)


def near(actual: int, target: float, tolerance: float = 0.1) -> bool:
    return abs(actual - target) <= target * tolerance


def logged(data):
    return [a for a in data.activities if a["kind"] != "stage_change"]


def test_counts(data):
    assert near(len(data.organizations), 50)
    assert near(len(data.contacts), 200)
    assert near(len(data.deals), 250)
    assert near(len(logged(data)), 1000)


def test_organizations_span_eight_industries_with_websites_and_some_notes(data):
    assert len({o["industry"] for o in data.organizations}) >= 8
    assert all(o["website"].startswith("https://") for o in data.organizations)
    with_notes = sum(1 for o in data.organizations if o["notes"])
    assert 15 <= with_notes <= 35
    assert len({o["name"] for o in data.organizations}) == len(data.organizations)


def test_contact_status_mix(data):
    counts = Counter(c["status"] for c in data.contacts)
    total = len(data.contacts)
    assert near(counts["lead"], total * 0.35, 0.15)
    assert near(counts["qualified"], total * 0.25, 0.15)
    assert near(counts["customer"], total * 0.40, 0.15)
    without = [c for c in data.contacts if c["organization_id"] is None]
    assert near(len(without), total * 0.10, 0.5)
    assert all(c["status"] == "lead" for c in without)


def test_every_stage_has_deals_and_open_deals_lean_early(data):
    counts = Counter(d["stage"] for d in data.deals)
    assert set(counts) == set(db.STAGES)
    assert near(sum(counts[s] for s in logic.OPEN_STAGES), 90)
    assert near(counts["won"], 110) and near(counts["lost"], 50)
    assert counts["new"] > counts["negotiation"]


def test_values_range(data):
    values = [d["value"] for d in data.deals]
    assert min(values) >= 2000 and max(values) <= 150000
    middle = sum(1 for v in values if 5000 <= v <= 40000)
    assert middle / len(values) > 0.6


def test_won_deals_in_each_of_the_last_12_months(data):
    months = {logic.month_key(m) for m in logic.last_12_months(TODAY)}
    won_months = {
        d["close_date"].strftime("%Y-%m") for d in data.deals if d["stage"] == "won"
    }
    lost_months = {
        d["close_date"].strftime("%Y-%m") for d in data.deals if d["stage"] == "lost"
    }
    assert months <= won_months
    assert months <= lost_months
    window_start = logic.last_12_months(TODAY)[0]
    closed = [d for d in data.deals if d["stage"] in ("won", "lost")]
    assert all(window_start <= d["close_date"] <= TODAY for d in closed)


@pytest.mark.parametrize(
    "today", [date(2026, 12, 1), date(2027, 1, 1), date(2027, 3, 31), date(2027, 2, 28)]
)
def test_won_this_month_on_awkward_days(today):
    data = seed.generate(today=today)
    this_month = logic.month_start(today)
    assert any(
        d["stage"] == "won" and d["close_date"] >= this_month for d in data.deals
    )
    months = {logic.month_key(m) for m in logic.last_12_months(today)}
    assert months <= {
        d["close_date"].strftime("%Y-%m") for d in data.deals if d["stage"] == "won"
    }


def test_late_and_upcoming_deals(data):
    open_deals = [d for d in data.deals if d["stage"] in logic.OPEN_STAGES]
    late = [d for d in open_deals if logic.is_late(d["stage"], d["close_date"], TODAY)]
    assert near(len(late), 8, 0.25)
    on_time = [d for d in open_deals if d not in late]
    assert all(TODAY < d["close_date"] <= TODAY + timedelta(days=125) for d in on_time)
    hand_set = [
        d for d in open_deals if d["probability"] != logic.USUAL_PROBABILITY[d["stage"]]
    ]
    assert 2 <= len(hand_set) <= 8


def test_won_and_lost_in_the_last_30_days(data):
    since = TODAY - timedelta(days=29)
    won = [d for d in data.deals if d["stage"] == "won" and d["close_date"] >= since]
    lost = [d for d in data.deals if d["stage"] == "lost" and d["close_date"] >= since]
    assert near(len(won), 6, 0.35) and near(len(lost), 3, 0.35)


def test_follow_ups(data):
    follow_ups = [a for a in data.activities if a["follow_up_date"]]
    assert near(len(follow_ups), 60, 0.2)
    pending = [a for a in follow_ups if not a["done"]]
    overdue = [a for a in pending if a["follow_up_date"] < TODAY]
    upcoming = [
        a for a in pending if TODAY <= a["follow_up_date"] <= TODAY + timedelta(days=7)
    ]
    assert near(len(overdue), 8, 0.25) and near(len(upcoming), 12, 0.25)
    assert all(
        a["occurred_at"].date() < a["follow_up_date"] or a["done"]
        for a in follow_ups
        if a["follow_up_date"] < TODAY
    )


def test_activities_spread_over_the_last_12_months_and_none_in_the_future(data):
    months = {logic.month_key(m) for m in logic.last_12_months(TODAY)}
    per_month = Counter(a["occurred_at"].strftime("%Y-%m") for a in logged(data))
    assert months <= set(per_month)
    assert all(a["occurred_at"].date() <= TODAY for a in data.activities)
    assert Counter(a["kind"] for a in logged(data)).keys() == {"note", "call", "email"}
    assert all(a["contact_id"] or a["deal_id"] for a in data.activities)


def test_stage_changes_match_each_deals_history(data):
    changes = defaultdict(list)
    for a in sorted(data.activities, key=lambda a: (a["occurred_at"], a["id"])):
        if a["kind"] == "stage_change":
            changes[a["deal_id"]].append(a)
    for deal in data.deals:
        history = changes[deal["id"]]
        path = ["new"] + [h["to_stage"] for h in history]
        assert path[-1] == deal["stage"], deal
        for h in history:
            assert h["description"] == logic.stage_change_text(
                h["from_stage"], h["to_stage"]
            )
            assert h["contact_id"] is None
        reached = [s for s in path if s != "lost"]
        assert deal["furthest_stage"] == max(reached, key=db.FUNNEL_STAGES.index)
        if deal["stage"] in ("won", "lost"):
            assert history[-1]["occurred_at"].date() == deal["close_date"]


def test_positions_are_unique_within_each_stage(data):
    for stage in db.STAGES:
        positions = [d["position"] for d in data.deals if d["stage"] == stage]
        assert len(positions) == len(set(positions))


def test_the_same_seed_gives_the_same_records():
    first, second = seed.generate(today=TODAY), seed.generate(today=TODAY)
    assert first == second
    other = seed.generate(seed=7, today=TODAY)
    assert other.contacts != first.contacts


def test_dates_move_with_today():
    later = seed.generate(today=TODAY + timedelta(days=10))
    first = seed.generate(today=TODAY)
    assert [c["name"] for c in later.contacts] == [c["name"] for c in first.contacts]


def test_scale_10_gives_10_times_the_data():
    big = seed.generate(scale=10, today=TODAY)
    small = seed.generate(today=TODAY)
    assert len(big.organizations) == 10 * len(small.organizations)
    assert len(big.contacts) == 10 * len(small.contacts)
    assert len(big.deals) == 10 * len(small.deals)
    assert len(logged(big)) == 10 * len(logged(small))


def test_seed_loads_the_database(engine):
    data = seed.seed(engine)
    with engine.connect() as conn:
        for table, rows in (
            (organizations, data.organizations),
            (contacts, data.contacts),
            (deals, data.deals),
            (activities, data.activities),
        ):
            assert conn.execute(
                select(func.count()).select_from(table)
            ).scalar() == len(rows)


def test_reseeding_while_another_connection_is_open(engine):
    """R-RUN-4: the app's connection stays open while `npm run seed` runs."""
    seed.seed(engine)
    changed = select(func.count()).select_from(deals).where(deals.c.name == "Changed")
    with engine.connect() as app_conn:
        app_conn.execute(deals.update().values(name="Changed"))
        app_conn.commit()
        assert app_conn.execute(changed).scalar() == 250
        other = db.make_engine(Path(engine.url.database))
        seed.seed(other)
        other.dispose()
        assert app_conn.execute(changed).scalar() == 0
        assert app_conn.execute(select(func.count()).select_from(deals)).scalar() == 250


def test_command_line(tmp_path, capsys):
    path = tmp_path / "cli.db"
    seed.main(["--db", str(path), "--scale", "2"])
    assert "100 organizations" in capsys.readouterr().out
    engine = db.make_engine(path)
    with engine.connect() as conn:
        assert conn.execute(select(func.count()).select_from(deals)).scalar() == 500
    engine.dispose()
