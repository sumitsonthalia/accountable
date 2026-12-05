"""B-API: the HTTP API, through FastAPI's test client. B-SPEED is at the end (marked `speed`)."""

import statistics
import time
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from backend import db, seed
from backend.db import activities
from backend.tests.conftest import (
    DANA,
    DANA_NAME,
    TODAY,
    app_for,
    bearer,
    client_for,
    default_db_untouched,
    make_token,
)

# ---------------------------------------------------------------- helpers


def ok(response, status=200):
    assert response.status_code == status, response.text
    return response.json()


def org(client, name="Acme", **extra):
    return ok(client.post("/api/organizations", json={"name": name, **extra}), 201)


def contact(client, name="Dana Whitfield", **extra):
    return ok(client.post("/api/contacts", json={"name": name, **extra}), 201)


def deal(client, name="Big deal", stage="new", value=10000, **extra):
    return ok(
        client.post(
            "/api/deals", json={"name": name, "stage": stage, "value": value, **extra}
        ),
        201,
    )


def activity(
    client, description="Called them", when="2026-12-01T10:00", kind="call", **extra
):
    body = {"kind": kind, "description": description, "occurred_at": when, **extra}
    return ok(client.post("/api/activities", json=body), 201)


def move(client, deal_id, stage, before_id=None, after_id=None, status=200):
    body = {"stage": stage, "before_id": before_id, "after_id": after_id}
    return ok(client.post(f"/api/deals/{deal_id}/move", json=body), status)


def errors(response) -> dict:
    assert response.status_code == 422, response.text
    return response.json()["errors"]


def deal_body(d, **changes):
    keys = (
        "name",
        "organization_id",
        "contact_id",
        "stage",
        "value",
        "probability",
        "close_date",
    )
    return {**{k: d[k] for k in keys}, **changes}


# ---------------------------------------------------------------- validation


@pytest.mark.parametrize(
    ("path", "body", "field", "message"),
    [
        ("/api/organizations", {}, "name", "Enter a name"),
        ("/api/organizations", {"name": "   "}, "name", "Enter a name"),
        (
            "/api/organizations",
            {"name": "A", "website": "not a website"},
            "website",
            "Enter a web address like acme.com",
        ),
        (
            "/api/organizations",
            {"name": "A", "website": "acme"},
            "website",
            "Enter a web address like acme.com",
        ),
        (
            "/api/organizations",
            {"name": "x" * 201},
            "name",
            "Keep it to 200 characters or fewer",
        ),
        ("/api/contacts", {}, "name", "Enter a name"),
        (
            "/api/contacts",
            {"name": "A", "email": "dana@"},
            "email",
            "Enter an email like name@company.com",
        ),
        (
            "/api/contacts",
            {"name": "A", "email": "dana.example.com"},
            "email",
            "Enter an email like name@company.com",
        ),
        (
            "/api/contacts",
            {"name": "A", "status": "friend"},
            "status",
            "Choose a status",
        ),
        (
            "/api/contacts",
            {"name": "A", "organization_id": 999},
            "organization_id",
            "Choose an organization from the list",
        ),
        ("/api/deals", {"stage": "new", "value": 1}, "name", "Enter a name"),
        ("/api/deals", {"name": "D", "value": 1}, "stage", "Choose a stage"),
        (
            "/api/deals",
            {"name": "D", "stage": "closed", "value": 1},
            "stage",
            "Choose a stage",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new"},
            "value",
            "Enter a whole number of dollars, 0 or more",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new", "value": -1},
            "value",
            "Enter a whole number of dollars, 0 or more",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new", "value": 12.5},
            "value",
            "Enter a whole number of dollars, 0 or more",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new", "value": "lots"},
            "value",
            "Enter a whole number of dollars, 0 or more",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new", "value": 1, "probability": 101},
            "probability",
            "Enter a whole number from 0 to 100",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new", "value": 1, "probability": -1},
            "probability",
            "Enter a whole number from 0 to 100",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new", "value": 1, "close_date": "31/12/2026"},
            "close_date",
            "Enter a date",
        ),
        (
            "/api/deals",
            {"name": "D", "stage": "new", "value": 1, "contact_id": 999},
            "contact_id",
            "Choose a contact from the list",
        ),
        (
            "/api/activities",
            {"description": "x", "occurred_at": "2026-12-01T10:00", "contact_id": 1},
            "kind",
            "Choose a type",
        ),
        (
            "/api/activities",
            {"kind": "call", "occurred_at": "2026-12-01T10:00", "contact_id": 1},
            "description",
            "Enter a description",
        ),
        (
            "/api/activities",
            {"kind": "call", "description": "x", "contact_id": 1},
            "occurred_at",
            "Enter a date and time",
        ),
        (
            "/api/activities",
            {"kind": "call", "description": "x", "occurred_at": "2026-12-01T10:00"},
            "contact_id",
            "Choose a contact or a deal",
        ),
    ],
)
def test_validation_gives_a_message_per_field(client, path, body, field, message):
    contact(client, "Someone")  # contact 1 exists, for the activity cases
    assert errors(client.post(path, json=body))[field] == message


def test_every_missing_required_field_is_reported_at_once(client):
    assert set(errors(client.post("/api/deals", json={}))) == {"name", "stage", "value"}
    assert set(errors(client.post("/api/activities", json={"contact_id": None}))) >= {
        "kind",
        "description",
        "occurred_at",
    }


def test_website_without_a_scheme_is_saved_with_https(client):
    assert org(client, website="acme.com")["website"] == "https://acme.com"
    assert (
        org(client, "B", website="http://b.example.co.uk/about")["website"]
        == "http://b.example.co.uk/about"
    )


def test_blank_optional_fields_are_saved_as_empty(client):
    created = contact(client, email="", phone="  ", job_title="")
    assert (created["email"], created["phone"], created["job_title"]) == (
        None,
        None,
        None,
    )
    assert created["status"] == "lead"


# ---------------------------------------------------------------- records


def test_organizations_create_read_update_and_list(client):
    acme = org(client, website="acme.com", industry="Software", notes="Good people")
    contact(client, organization_id=acme["id"])
    deal(client, organization_id=acme["id"], value=5000)
    deal(client, "Won one", stage="won", organization_id=acme["id"], value=7000)
    deal(client, "Open two", stage="proposal", organization_id=acme["id"], value=3000)

    read = ok(client.get(f"/api/organizations/{acme['id']}"))
    assert (
        read["name"] == "Acme"
        and len(read["contacts"]) == 1
        and len(read["deals"]) == 3
    )
    assert read["summary"] == {"open_deals": 2, "open_value": 8000, "won_value": 7000}

    updated = ok(
        client.put(
            f"/api/organizations/{acme['id']}",
            json={"name": "Acme Ltd", "industry": "Retail"},
        )
    )
    assert (updated["name"], updated["industry"], updated["website"]) == (
        "Acme Ltd",
        "Retail",
        None,
    )

    (row,) = ok(client.get("/api/organizations"))
    assert (row["contact_count"], row["open_deal_count"], row["open_value"]) == (
        1,
        2,
        8000,
    )


def test_contacts_create_read_update_and_list(client):
    acme = org(client)
    dana = contact(
        client,
        email="dana@acme.com",
        phone="+1 555",
        job_title="Boss",
        organization_id=acme["id"],
        status="customer",
    )
    assert dana["organization_name"] == "Acme"
    deal(client, contact_id=dana["id"])
    activity(
        client, "Follow up soon", contact_id=dana["id"], follow_up_date="2026-12-08"
    )
    read = ok(client.get(f"/api/contacts/{dana['id']}"))
    assert len(read["deals"]) == 1 and len(read["follow_ups"]) == 1
    updated = ok(
        client.put(
            f"/api/contacts/{dana['id']}",
            json={"name": "Dana W", "status": "qualified"},
        )
    )
    assert (updated["name"], updated["status"], updated["organization_id"]) == (
        "Dana W",
        "qualified",
        None,
    )
    (row,) = ok(client.get("/api/contacts"))
    assert row["name"] == "Dana W" and row["organization_name"] is None


def test_deals_create_read_update_and_list(client):
    acme, dana = org(client), contact(client)
    created = deal(
        client,
        organization_id=acme["id"],
        contact_id=dana["id"],
        stage="proposal",
        close_date="2026-12-01",
    )
    assert (
        created["probability"],
        created["is_late"],
        created["expected_revenue"],
    ) == (50, True, 5000)
    assert (created["organization_name"], created["contact_name"]) == (
        "Acme",
        "Dana Whitfield",
    )
    updated = ok(
        client.put(
            f"/api/deals/{created['id']}",
            json=deal_body(created, value=20000, close_date="2027-01-31"),
        )
    )
    assert (updated["value"], updated["is_late"]) == (20000, False)
    assert ok(client.get(f"/api/deals/{created['id']}"))["value"] == 20000
    (row,) = ok(client.get("/api/deals"))
    assert row["name"] == "Big deal" and row["contact_name"] == "Dana Whitfield"


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/api/organizations/999"),
        ("put", "/api/organizations/999"),
        ("delete", "/api/organizations/999"),
        ("get", "/api/organizations/999/delete-impact"),
        ("get", "/api/contacts/999"),
        ("put", "/api/contacts/999"),
        ("delete", "/api/contacts/999"),
        ("get", "/api/contacts/999/timeline"),
        ("get", "/api/deals/999"),
        ("put", "/api/deals/999"),
        ("delete", "/api/deals/999"),
        ("get", "/api/deals/999/timeline"),
        ("get", "/api/deals/999/delete-impact"),
        ("post", "/api/deals/999/move"),
        ("put", "/api/activities/999"),
        ("patch", "/api/activities/999/done"),
        ("delete", "/api/activities/999"),
    ],
)
def test_missing_records_are_404(client, method, path):
    bodies = {
        "organizations": {"name": "X"},
        "contacts": {"name": "X"},
        "deals": {"name": "X", "stage": "new", "value": 1},
        "move": {"stage": "new"},
        "activities": {
            "kind": "note",
            "description": "x",
            "occurred_at": "2026-12-01T10:00",
            "contact_id": 1,
        },
        "done": {"done": True},
    }
    contact(client, "Someone")
    key = next((k for k in ("move", "done") if path.endswith(k)), path.split("/")[2])
    response = client.request(
        method, path, json=bodies[key] if method in ("put", "post", "patch") else None
    )
    assert response.status_code == 404, response.text


def test_a_hand_set_probability_is_kept_on_edit(client):
    created = deal(client, stage="qualified")
    edited = ok(
        client.put(
            f"/api/deals/{created['id']}", json=deal_body(created, probability=40)
        )
    )
    assert edited["probability"] == 40
    renamed = ok(
        client.put(
            f"/api/deals/{created['id']}", json=deal_body(edited, name="Renamed")
        )
    )
    assert renamed["probability"] == 40
    moved = move(client, created["id"], "proposal")
    assert moved["probability"] == 50


def test_closing_a_deal_leaves_the_contacts_status_alone(client):
    dana = contact(client, status="lead")
    created = deal(client, contact_id=dana["id"], stage="negotiation")
    move(client, created["id"], "won")
    assert ok(client.get(f"/api/contacts/{dana['id']}"))["status"] == "lead"


# ---------------------------------------------------------------- moving


def test_move_puts_the_card_between_its_neighbours(client):
    a, b, c = (deal(client, n) for n in "ABC")
    m = deal(client, "M", stage="proposal", close_date="2027-02-01")
    moved = move(client, m["id"], "new", a["id"], b["id"])
    assert (moved["stage"], moved["probability"]) == ("new", 10)
    names = lambda: [
        d["name"] for d in ok(client.get("/api/pipeline"))["columns"][0]["deals"]
    ]
    assert names() == ["A", "M", "B", "C"]
    move(client, m["id"], "new", None, a["id"])
    assert names() == ["M", "A", "B", "C"]
    move(client, m["id"], "new", c["id"], None)
    assert names() == ["A", "B", "C", "M"]
    timeline = ok(client.get(f"/api/deals/{m['id']}/timeline"))
    assert [e["description"] for e in timeline["items"]] == [
        "Moved from Proposal to New"
    ]


def test_move_with_a_stale_neighbour_is_409(client):
    a = deal(client, "A")
    m = deal(client, "M")
    elsewhere = deal(client, "E", stage="won")
    assert (
        client.post(
            f"/api/deals/{m['id']}/move",
            json={"stage": "new", "before_id": elsewhere["id"]},
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/deals/{m['id']}/move",
            json={"stage": "proposal", "after_id": a["id"]},
        ).status_code
        == 409
    )
    assert (
        errors(client.post(f"/api/deals/{m['id']}/move", json={"stage": "nowhere"}))[
            "stage"
        ]
        == "Choose a stage"
    )
    assert ok(client.get(f"/api/deals/{m['id']}"))["stage"] == "new"


# ---------------------------------------------------------------- activities and timelines


def test_a_deal_activity_is_linked_to_its_main_contact_at_the_time(client):
    dana, sam = contact(client, "Dana"), contact(client, "Sam")
    d = deal(client, contact_id=dana["id"])
    logged = activity(client, "On the deal", deal_id=d["id"])
    assert (logged["contact_id"], logged["deal_id"], logged["contact_name"]) == (
        dana["id"],
        d["id"],
        "Dana",
    )

    ok(client.put(f"/api/deals/{d['id']}", json=deal_body(d, contact_id=sam["id"])))
    dana_timeline = ok(client.get(f"/api/contacts/{dana['id']}/timeline"))
    assert [e["description"] for e in dana_timeline["items"]] == ["On the deal"]
    assert ok(client.get(f"/api/contacts/{sam['id']}/timeline"))["items"] == []


def test_a_contact_activity_can_link_to_one_of_their_deals(client):
    dana = contact(client)
    d = deal(client, contact_id=dana["id"])
    logged = activity(client, "On the contact", contact_id=dana["id"], deal_id=d["id"])
    assert logged["deal_name"] == "Big deal"
    assert ok(client.get(f"/api/deals/{d['id']}/timeline"))["total"] == 1


def test_timelines_are_newest_first_with_limit_and_offset(client):
    dana = contact(client)
    d = deal(client, contact_id=dana["id"])
    for day in (3, 1, 4, 2, 5):
        activity(client, f"Day {day}", when=f"2026-11-0{day}T09:00", deal_id=d["id"])
    move(client, d["id"], "qualified")  # a stage change, now: the newest
    deal_timeline = ok(client.get(f"/api/deals/{d['id']}/timeline?limit=3"))
    assert deal_timeline["total"] == 6
    assert [e["description"] for e in deal_timeline["items"]] == [
        "Moved from New to Qualified",
        "Day 5",
        "Day 4",
    ]
    rest = ok(client.get(f"/api/deals/{d['id']}/timeline?limit=3&offset=3"))
    assert [e["description"] for e in rest["items"]] == ["Day 3", "Day 2", "Day 1"]
    # Stage changes belong to the deal only (plan choice 7).
    contact_timeline = ok(client.get(f"/api/contacts/{dana['id']}/timeline"))
    assert [e["description"] for e in contact_timeline["items"]] == [
        "Day 5",
        "Day 4",
        "Day 3",
        "Day 2",
        "Day 1",
    ]


def test_edit_done_and_delete_an_activity(client):
    dana = contact(client)
    logged = activity(client, contact_id=dana["id"], follow_up_date="2026-12-07")
    assert logged["done"] is False
    edited = ok(
        client.put(
            f"/api/activities/{logged['id']}",
            json={**logged, "description": "Edited", "kind": "email"},
        )
    )
    assert (edited["description"], edited["kind"]) == ("Edited", "email")
    assert (
        ok(client.patch(f"/api/activities/{logged['id']}/done", json={"done": True}))[
            "done"
        ]
        is True
    )
    assert (
        ok(client.patch(f"/api/activities/{logged['id']}/done", json={"done": False}))[
            "done"
        ]
        is False
    )
    ok(client.delete(f"/api/activities/{logged['id']}"))
    assert ok(client.get(f"/api/contacts/{dana['id']}/timeline"))["total"] == 0


def test_done_is_only_kept_with_a_follow_up_date(client):
    dana = contact(client)
    assert activity(client, contact_id=dana["id"], done=True)["done"] is False


def test_stage_change_entries_cant_be_created_edited_or_deleted(client):
    d = deal(client)
    move(client, d["id"], "qualified")
    (entry,) = ok(client.get(f"/api/deals/{d['id']}/timeline"))["items"]
    body = {
        "kind": "note",
        "description": "x",
        "occurred_at": "2026-12-01T10:00",
        "deal_id": d["id"],
    }
    assert (
        client.post(
            "/api/activities", json={**body, "kind": "stage_change"}
        ).status_code
        == 409
    )
    assert client.put(f"/api/activities/{entry['id']}", json=body).status_code == 409
    assert (
        client.patch(
            f"/api/activities/{entry['id']}/done", json={"done": True}
        ).status_code
        == 409
    )
    assert client.delete(f"/api/activities/{entry['id']}").status_code == 409


# ---------------------------------------------------------------- deleting


def test_deleting_an_organization_unlinks_its_contacts_and_deals(client):
    acme = org(client)
    people = [contact(client, f"P{i}", organization_id=acme["id"]) for i in range(3)]
    deals_ = [deal(client, f"D{i}", organization_id=acme["id"]) for i in range(2)]
    impact = ok(client.get(f"/api/organizations/{acme['id']}/delete-impact"))
    assert impact == {"name": "Acme", "contacts": 3, "deals": 2}
    assert ok(client.delete(f"/api/organizations/{acme['id']}")) == impact
    assert client.get(f"/api/organizations/{acme['id']}").status_code == 404
    assert all(
        ok(client.get(f"/api/contacts/{p['id']}"))["organization_id"] is None
        for p in people
    )
    assert all(
        ok(client.get(f"/api/deals/{d['id']}"))["organization_id"] is None
        for d in deals_
    )


def test_deleting_a_contact(client):
    dana, other = contact(client, "Dana"), contact(client, "Other")
    d1, d2 = (
        deal(client, "D1", contact_id=dana["id"]),
        deal(client, "D2", contact_id=dana["id"]),
    )
    unrelated = deal(client, "D3", contact_id=other["id"])
    only_hers = [activity(client, f"Only {i}", contact_id=dana["id"]) for i in range(3)]
    shared = [
        activity(client, f"Shared {i}", deal_id=d1["id"]) for i in range(2)
    ]  # linked to Dana too
    other_note = activity(client, "Other", contact_id=other["id"])

    impact = ok(client.get(f"/api/contacts/{dana['id']}/delete-impact"))
    assert impact == {
        "name": "Dana",
        "deals": 2,
        "activities_deleted": 3,
        "activities_kept": 2,
    }
    assert ok(client.delete(f"/api/contacts/{dana['id']}")) == impact

    assert client.get(f"/api/contacts/{dana['id']}").status_code == 404
    for d in (d1, d2):
        assert ok(client.get(f"/api/deals/{d['id']}"))["contact_id"] is None
    assert ok(client.get(f"/api/deals/{unrelated['id']}"))["contact_id"] == other["id"]
    kept = ok(client.get(f"/api/deals/{d1['id']}/timeline"))["items"]
    assert sorted(e["description"] for e in kept) == ["Shared 0", "Shared 1"]
    assert all(e["contact_id"] is None for e in kept)
    for a in only_hers:
        assert (
            client.put(
                f"/api/activities/{a['id']}", json={**a, "contact_id": other["id"]}
            ).status_code
            == 404
        )
    assert (
        len(shared) == 2
        and ok(client.get(f"/api/contacts/{other['id']}/timeline"))["items"][0]["id"]
        == other_note["id"]
    )


def test_deleting_a_deal(client):
    dana = contact(client, "Dana", status="customer")
    d = deal(client, contact_id=dana["id"])
    move(client, d["id"], "qualified")
    move(client, d["id"], "proposal")
    with_contact = activity(client, "With Dana", deal_id=d["id"])  # linked to Dana too
    ok(
        client.put(
            f"/api/deals/{d['id']}",
            json=deal_body(ok(client.get(f"/api/deals/{d['id']}")), contact_id=None),
        )
    )
    only_deal = activity(
        client, "Deal only", deal_id=d["id"]
    )  # the deal has no contact now
    assert only_deal["contact_id"] is None

    impact = ok(client.get(f"/api/deals/{d['id']}/delete-impact"))
    assert impact == {
        "name": "Big deal",
        "stage_changes": 2,
        "activities_deleted": 1,
        "activities_kept": 1,
    }
    assert ok(client.delete(f"/api/deals/{d['id']}")) == impact

    remaining = ok(client.get(f"/api/contacts/{dana['id']}/timeline"))["items"]
    assert [(e["id"], e["deal_id"]) for e in remaining] == [(with_contact["id"], None)]
    assert ok(client.get(f"/api/contacts/{dana['id']}"))["status"] == "customer"


def test_delete_counts_match_the_rows_that_changed(tmp_path):
    """Risk 6, on the sample data: every contact and deal's counts match the delete."""
    path = tmp_path / "impact.db"
    engine = db.make_engine(path)
    seed.seed(engine)
    with client_for(app_for(path)) as client:

        def total():
            with engine.connect() as conn:
                return conn.execute(
                    select(func.count()).select_from(activities)
                ).scalar()

        for kind, record_id in (
            ("contacts", 7),
            ("deals", 12),
            ("contacts", 31),
            ("deals", 40),
        ):
            impact = ok(client.get(f"/api/{kind}/{record_id}/delete-impact"))
            before = total()
            ok(client.delete(f"/api/{kind}/{record_id}"))
            deleted = impact.get("stage_changes", 0) + impact["activities_deleted"]
            assert before - total() == deleted
    engine.dispose()


# ---------------------------------------------------------------- the pipeline


def test_pipeline_lists_open_deals_and_won_and_lost_from_the_last_30_days(client):
    today = date.fromisoformat(TODAY)
    for stage in ("new", "qualified", "proposal", "negotiation"):
        deal(client, f"Open {stage}", stage=stage, value=1000)
    deal(client, "Won today", stage="won", value=500, close_date=today.isoformat())
    deal(
        client,
        "Won day 30",
        stage="won",
        value=700,
        close_date=(today - timedelta(days=29)).isoformat(),
    )
    deal(
        client,
        "Won day 31",
        stage="won",
        value=900,
        close_date=(today - timedelta(days=30)).isoformat(),
    )
    deal(
        client,
        "Lost day 30",
        stage="lost",
        value=300,
        close_date=(today - timedelta(days=29)).isoformat(),
    )
    deal(client, "Lost long ago", stage="lost", value=300, close_date="2026-01-01")

    board = ok(client.get("/api/pipeline"))
    columns = {c["stage"]: c for c in board["columns"]}
    assert [c["stage"] for c in board["columns"]] == [
        "new",
        "qualified",
        "proposal",
        "negotiation",
        "won",
        "lost",
    ]
    assert [d["name"] for d in columns["won"]["deals"]] == ["Won today", "Won day 30"]
    assert [d["name"] for d in columns["lost"]["deals"]] == ["Lost day 30"]
    assert (columns["won"]["count"], columns["won"]["value"]) == (2, 1200)
    assert (columns["proposal"]["value"], columns["proposal"]["expected"]) == (
        1000,
        500,
    )
    assert board["totals"] == {
        "count": 4,
        "value": 4000,
        "expected": 100 + 250 + 500 + 750,
        "late": 0,
    }
    assert len(ok(client.get("/api/deals"))) == 9  # the table still lists every deal


# ---------------------------------------------------------------- the dashboard

DASH_TODAY = "2027-01-10"  # so the 12 months cross a year end


@pytest.fixture
def dashboard_data(client, monkeypatch):
    """A small fixed data set (see the comments for what each deal adds)."""
    monkeypatch.setenv("ACCOUNTABLE_TODAY", DASH_TODAY)

    def closed(name, stage, value, close_date, furthest="won"):
        d = deal(
            client, name, stage=furthest if furthest != "won" else "won", value=value
        )
        if stage == "lost":
            d = move(client, d["id"], "lost")
        return ok(
            client.put(
                f"/api/deals/{d['id']}", json=deal_body(d, close_date=close_date)
            )
        )

    made = {
        "A": closed("A", "won", 10000, "2027-01-05"),  # won this month
        "B": closed("B", "won", 20000, "2026-12-20"),  # won last month
        "C": closed("C", "won", 5000, "2026-02-01"),  # the first month of the 12
        "D": closed(
            "D", "won", 7000, "2026-01-31"
        ),  # before the 12 months: not counted
        "E": closed("E", "lost", 3000, "2026-12-02", furthest="proposal"),
        "F": closed("F", "lost", 4000, "2027-01-02", furthest="new"),
        "G": deal(client, "G", stage="new", value=1000, close_date="2027-02-15"),
        "H": deal(client, "H", stage="proposal", value=2000, close_date="2027-03-01"),
        "I": deal(
            client, "I", stage="negotiation", value=4000, close_date="2027-01-05"
        ),  # late
        "J": deal(
            client, "J", stage="qualified", value=8000, close_date="2027-05-01"
        ),  # beyond 3 months
    }
    dana = contact(client, "Dana")
    for due, done in (
        ("2027-01-08", False),
        ("2027-01-10", False),
        ("2027-01-17", False),
        ("2027-01-18", False),
        ("2027-01-09", True),
    ):
        activity(
            client,
            f"Due {due}",
            when="2027-01-02T09:00",
            contact_id=dana["id"],
            follow_up_date=due,
            done=done,
        )
    return made


def test_dashboard_headline_figures(client, dashboard_data):
    dash = ok(client.get("/api/dashboard"))
    assert dash["today"] == DASH_TODAY
    assert dash["open"] == {"count": 4, "value": 15000, "late": 1}
    assert dash["expected_revenue"] == 100 + 1000 + 3000 + 2000
    assert dash["won_this_month"] == {"count": 1, "value": 10000}
    assert dash["won_last_month"] == {"count": 1, "value": 20000}
    assert dash["win_rate"] == {"won": 3, "lost": 2, "percent": 60}


def test_dashboard_months_cross_the_year_end(client, dashboard_data):
    dash = ok(client.get("/api/dashboard"))
    months = dash["monthly"]
    assert [m["month"] for m in months] == [f"2026-{m:02d}" for m in range(2, 13)] + [
        "2027-01"
    ]
    by_month = {m["month"]: m for m in months}
    assert by_month["2026-02"] == {
        "month": "2026-02",
        "won_value": 5000,
        "won_count": 1,
        "lost_count": 0,
    }
    assert by_month["2026-12"] == {
        "month": "2026-12",
        "won_value": 20000,
        "won_count": 1,
        "lost_count": 1,
    }
    assert by_month["2027-01"] == {
        "month": "2027-01",
        "won_value": 10000,
        "won_count": 1,
        "lost_count": 1,
    }
    assert sum(m["won_value"] for m in months) == 35000
    assert dash["forecast"] == [
        {"month": "2027-02", "expected": 100},
        {"month": "2027-03", "expected": 1000},
        {"month": "2027-04", "expected": 0},
    ]


def test_dashboard_funnel_counts_lost_deals_up_to_their_furthest_stage(
    client, dashboard_data
):
    funnel = ok(client.get("/api/dashboard"))["funnel"]
    assert [(f["stage"], f["count"], f["value"], f["conversion"]) for f in funnel] == [
        ("new", 9, 57000, None),
        ("qualified", 7, 52000, 91),
        ("proposal", 6, 44000, 85),
        ("negotiation", 4, 39000, 89),
        ("won", 3, 35000, 90),
    ]


def test_dashboard_follow_ups(client, dashboard_data):
    dash = ok(client.get("/api/dashboard"))
    assert [f["description"] for f in dash["follow_ups"]] == [
        "Due 2027-01-08",
        "Due 2027-01-10",
        "Due 2027-01-17",
    ]
    assert dash["follow_ups_overdue"] == 1


def test_dashboard_recent_activity(client, dashboard_data):
    dana = contact(client, "Sam")
    for i in range(12):
        activity(
            client,
            f"Note {i}",
            kind="note",
            when=f"2026-12-{10 + i:02d}T09:00",
            contact_id=dana["id"],
        )
    recent = ok(client.get("/api/dashboard"))["recent_activity"]
    assert len(recent) == 10
    times = [r["occurred_at"] for r in recent]
    assert times == sorted(times, reverse=True)
    assert recent[0]["kind"] == "stage_change"  # E and F moved to Lost today
    assert {r["description"] for r in recent} >= {
        "Moved from Proposal to Lost",
        "Moved from New to Lost",
    }


def test_dashboard_changes_after_a_win_and_a_new_follow_up(client, dashboard_data):
    move(client, dashboard_data["G"]["id"], "won")
    dash = ok(client.get("/api/dashboard"))
    assert dash["won_this_month"] == {"count": 2, "value": 11000}
    assert dash["open"]["count"] == 3
    assert dash["win_rate"]["won"] == 4
    assert dash["monthly"][-1]["won_value"] == 11000
    activity(
        client,
        "Brand new",
        when="2027-01-10T08:00",
        deal_id=dashboard_data["H"]["id"],
        follow_up_date="2027-01-11",
    )
    assert "Brand new" in [
        f["description"] for f in ok(client.get("/api/dashboard"))["follow_ups"]
    ]


@pytest.mark.parametrize(
    "today", ["2026-12-01", "2026-12-31", "2027-01-01", "2027-02-28"]
)
def test_dashboard_on_awkward_days(tmp_path, monkeypatch, today):
    monkeypatch.setenv("ACCOUNTABLE_TODAY", today)
    path = tmp_path / "awkward.db"
    with client_for(app_for(path)) as client:  # a new file: created and seeded
        dash = ok(client.get("/api/dashboard"))
        assert len(dash["monthly"]) == 12 and dash["monthly"][-1]["month"] == today[:7]
        assert dash["won_this_month"]["count"] >= 1
        deals_ = ok(client.get("/api/deals"))
        won_now = [
            d
            for d in deals_
            if d["stage"] == "won" and d["close_date"][:7] == today[:7]
        ]
        assert dash["won_this_month"] == {
            "count": len(won_now),
            "value": sum(d["value"] for d in won_now),
        }
        open_ = [d for d in deals_ if d["stage"] not in ("won", "lost")]
        assert dash["open"]["value"] == sum(d["value"] for d in open_)
        assert dash["expected_revenue"] == pytest.approx(
            sum(d["value"] * d["probability"] / 100 for d in open_)
        )
        assert dash["open"]["late"] == sum(1 for d in open_ if d["is_late"])


# ---------------------------------------------------------------- persistence


def test_a_record_written_by_one_app_is_read_by_a_new_app(tmp_path):
    """R-RUN-5: still there after a restart."""
    path = tmp_path / "keep.db"
    with client_for(app_for(path)) as first:
        made = deal(first, "Kept", value=4321)
    with client_for(app_for(path)) as second:
        assert ok(second.get(f"/api/deals/{made['id']}"))["value"] == 4321
        assert len(ok(second.get("/api/deals"))) == 251  # not reseeded


def test_a_missing_database_is_created_and_seeded(tmp_path):
    """R-RUN-3."""
    path = tmp_path / "sub" / "new.db"
    assert not path.exists()
    with client_for(app_for(path)) as client:
        assert len(ok(client.get("/api/deals"))) == 250
        assert len(ok(client.get("/api/organizations"))) == 50
    assert path.exists()


def test_the_default_database_is_never_touched():
    assert default_db_untouched()


# ---------------------------------------------------------------- B-SPEED


@pytest.fixture(scope="module")
def big_client(tmp_path_factory):
    path = tmp_path_factory.mktemp("speed") / "big.db"
    engine = db.make_engine(path)
    seed.seed(engine, scale=10)
    engine.dispose()
    with client_for(app_for(path)) as client:
        yield client


@pytest.mark.speed
@pytest.mark.parametrize("path", ["/api/deals", "/api/pipeline", "/api/dashboard"])
def test_speed_at_10x(big_client, path):
    big_client.get(path)  # warm up
    timings = []
    for _ in range(5):
        start = time.perf_counter()
        response = big_client.get(path)
        timings.append((time.perf_counter() - start) * 1000)
        assert response.status_code == 200
    assert statistics.median(timings) < 300, f"{path}: {timings}"


def test_requests_for_another_host_are_refused(client):
    """A page that rebinds its own domain to 127.0.0.1 can't reach the data."""
    assert client.get("/api/meta").status_code == 200
    assert client.get("/api/meta", headers={"host": "evil.example"}).status_code == 400


# ---------------------------------------------------------------- B-PEOPLE through the API

DANA_PERSON = {"id": DANA["id"], "name": DANA_NAME, "email": DANA["email"]}
SAM_ID = "22222222-2222-2222-2222-222222222222"
SAM_PERSON = {"id": SAM_ID, "name": "sam@acme.com", "email": "sam@acme.com"}


def as_sam() -> dict:
    return bearer(make_token(sub=SAM_ID, email="sam@acme.com", metadata={}))


def test_each_route_that_returns_a_record_says_who_added_and_changed_it(client):
    o = org(client)
    c = contact(client, organization_id=o["id"])
    d = deal(client, organization_id=o["id"], contact_id=c["id"])
    a = activity(client, deal_id=d["id"])
    for made in (o, c, d, a):
        assert made["created_by"] == DANA_PERSON and made["updated_by"] == DANA_PERSON

    sam = as_sam()
    changed = [
        ok(
            client.put(
                f"/api/organizations/{o['id']}", json={"name": "A2"}, headers=sam
            )
        ),
        ok(client.put(f"/api/contacts/{c['id']}", json={"name": "C2"}, headers=sam)),
        ok(
            client.put(
                f"/api/deals/{d['id']}", json=deal_body(d, name="D2"), headers=sam
            )
        ),
        ok(
            client.put(
                f"/api/activities/{a['id']}",
                json={
                    "kind": "call",
                    "description": "x",
                    "occurred_at": "2026-12-01T10:00",
                    "deal_id": d["id"],
                },
                headers=sam,
            )
        ),
    ]
    for record in changed:
        assert (
            record["created_by"] == DANA_PERSON and record["updated_by"] == SAM_PERSON
        )
    for path in (
        f"/api/organizations/{o['id']}",
        f"/api/contacts/{c['id']}",
        f"/api/deals/{d['id']}",
    ):
        assert ok(client.get(path))["updated_by"] == SAM_PERSON


def test_a_drag_is_recorded_as_the_mover_on_the_deal_and_its_timeline(client):
    d = deal(client)
    sam = as_sam()
    moved = ok(
        client.post(
            f"/api/deals/{d['id']}/move",
            json={"stage": "won", "before_id": None, "after_id": None},
            headers=sam,
        )
    )
    assert moved["created_by"] == DANA_PERSON and moved["updated_by"] == SAM_PERSON
    entry = ok(client.get(f"/api/deals/{d['id']}/timeline"))["items"][0]
    assert entry["kind"] == "stage_change" and entry["created_by"] == SAM_PERSON
    recent = ok(client.get("/api/dashboard"))["recent_activity"][0]
    assert recent["created_by"] == SAM_PERSON


def test_follow_ups_and_done_carry_people(client):
    c = contact(client)
    a = activity(client, contact_id=c["id"], follow_up_date="2026-12-07")
    assert (
        ok(client.get(f"/api/contacts/{c['id']}"))["follow_ups"][0]["created_by"]
        == DANA_PERSON
    )
    assert (
        ok(client.get("/api/dashboard"))["follow_ups"][0]["created_by"] == DANA_PERSON
    )
    done = ok(
        client.patch(
            f"/api/activities/{a['id']}/done", json={"done": True}, headers=as_sam()
        )
    )
    assert done["updated_by"] == SAM_PERSON


def test_sample_records_show_null_for_people(tmp_path):
    path = tmp_path / "sample.db"
    with client_for(app_for(path)) as client:
        first = ok(client.get("/api/deals"))[0]
        full = ok(client.get(f"/api/deals/{first['id']}"))
        assert full["created_by"] is None and full["updated_by"] is None


# ---------------------------------------------------------------- B-SEARCH through the API


def test_search_finds_each_kind_and_a_record_added_a_moment_ago(client):
    o = org(client, "Acme Corp", industry="Retail")
    contact(client, "Dana Acmeson", organization_id=o["id"])
    assert ok(client.get("/api/search", params={"q": "ACM"})) == {
        "organizations": [{"id": o["id"], "name": "Acme Corp", "industry": "Retail"}],
        "contacts": [
            {"id": 1, "name": "Dana Acmeson", "organization_name": "Acme Corp"}
        ],
        "deals": [],
    }
    d = deal(client, "Acme renewal", stage="proposal", organization_id=o["id"])
    assert ok(client.get("/api/search?q=cMe"))["deals"] == [
        {
            "id": d["id"],
            "name": "Acme renewal",
            "organization_name": "Acme Corp",
            "stage": "proposal",
        }
    ]


def test_search_with_no_query_gives_empty_lists(client):
    org(client, "Acme")
    empty = {"organizations": [], "contacts": [], "deals": []}
    assert ok(client.get("/api/search")) == empty
    assert ok(client.get("/api/search?q=%20%20")) == empty
