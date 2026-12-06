"""The sample data generator and its command line (spec §7).

    python -m backend.seed [--scale N] [--db PATH] [--force]

Dates are relative to today (spec concern 9), and the same seed always gives the same records.
Each deal is built by walking its stage history, so its stage-change entries, furthest stage
and dates agree. Reseeding deletes every row and inserts the new ones in one transaction, so
it works while the app is running. On Postgres, which the whole team shares, the command line
refuses unless it's given --force (R-RUN-4).
"""

import argparse
import math
import random
import re
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from pathlib import Path

from faker import Faker
from sqlalchemy import (
    Connection,
    Engine,
    Select,
    delete,
    func,
    insert,
    literal,
    select,
)

from backend import db, migrate
from backend.db import activities, contacts, deals, organizations
from backend.logic import (
    OPEN_STAGES,
    USUAL_PROBABILITY,
    add_months,
    last_12_months,
    month_start,
    stage_change_text,
)

SEED = 20261205

# ---------------------------------------------------------------- targets at scale 1

ORGANIZATIONS = 50
CONTACTS = {"lead": 70, "qualified": 50, "customer": 80}
LEADS_WITHOUT_ORGANIZATION = 20
OPEN_DEALS = {"new": 30, "qualified": 26, "proposal": 20, "negotiation": 14}
WON_DEALS = 110
LOST_DEALS = 50
WON_LAST_30_DAYS = 6
LOST_LAST_30_DAYS = 3
LATE_DEALS = 8
HAND_SET_PROBABILITY = 4
ACTIVITIES = 1000  # notes, calls and emails; stage changes come on top
FOLLOW_UPS = {"overdue": 8, "upcoming": 12, "later": 20, "done": 20}

# ---------------------------------------------------------------- words

INDUSTRIES = {
    "Software": ["Software", "Analytics", "Labs", "Systems"],
    "Manufacturing": ["Manufacturing", "Industries", "Engineering", "Fabrication"],
    "Healthcare": ["Clinics", "Dental Group", "Health", "Medical"],
    "Retail": ["Retail", "Stores", "Outfitters", "Home"],
    "Finance": ["Credit Union", "Capital", "Insurance", "Partners"],
    "Logistics": ["Logistics", "Freight", "Shipping", "Transport"],
    "Education": ["Academy", "College", "Learning", "Schools"],
    "Hospitality": ["Hotels", "Hospitality", "Inns", "Restaurants"],
    "Construction": ["Builders", "Construction", "Contracting", "Homes"],
    "Food and drink": ["Foods", "Brewing", "Bakeries", "Kitchens"],
}
PREFIXES = [
    "Saltmarsh",
    "Copperline",
    "Verity",
    "Pinecrest",
    "Oakridge",
    "Halvorsen",
    "Brightwater",
    "Kestrel",
    "Fieldstone",
    "Lumen",
    "Marlow & Finch",
    "Tidewater",
    "Northgate",
    "Ashford",
    "Bluehaven",
    "Cedarline",
    "Driftwood",
    "Elmstead",
    "Foxglove",
    "Granite Peak",
    "Harbourside",
    "Ironbridge",
    "Juniper",
    "Kingsway",
    "Larkspur",
    "Meadowbank",
    "Nettlefield",
    "Orchard Lane",
    "Pembroke",
    "Quarry Hill",
    "Redwater",
    "Silverbirch",
    "Thornbury",
    "Upland",
    "Vantage",
    "Westbrook",
    "Yarrow",
    "Alder & Rowe",
    "Beacon",
    "Coldstream",
    "Dunmore",
    "Evergreen",
    "Fairhaven",
    "Glenmore",
    "Hollybrook",
    "Ivywood",
    "Kingfisher",
    "Longmeadow",
    "Millbrook",
    "Newhaven",
    "Oakfield",
    "Pinewood",
    "Riverside",
    "Stonebridge",
    "Summit",
    "Waverley",
]
NOTES = [
    "Long-standing customer. Prefers quarterly reviews.",
    "Growing fast. Hiring across three sites this year.",
    "Introduced by a mutual client at a trade show.",
    "Budget cycle runs April to March.",
    "Head office handles all purchasing.",
    "Interested in a multi-year agreement.",
    "Moved from a competitor last year after a poor renewal.",
    "Small team, quick decisions.",
]
JOB_TITLES = [
    "Operations Director",
    "Finance Manager",
    "Head of IT",
    "Office Manager",
    "Chief Executive",
    "Procurement Lead",
    "General Manager",
    "Practice Manager",
    "Facilities Manager",
    "Head of Customer Service",
    "Managing Director",
    "Project Manager",
    "IT Manager",
    "Commercial Director",
    "Logistics Coordinator",
    "Head of Learning",
    "Owner",
]
DEAL_AREAS = [
    "Warehouse",
    "Guest Wi-Fi",
    "Payroll",
    "Customer portal",
    "Data warehouse",
    "Staff training",
    "Quality system",
    "Route planning",
    "Patient portal",
    "Cloud cost",
    "Supplier portal",
    "Loyalty app",
    "Security",
    "Clinic scheduling",
    "Campus network",
    "Cold-chain monitoring",
    "Board reporting",
    "Front desk",
    "Freight tracking",
    "Website",
    "Phone system",
    "Backup",
    "Inventory",
    "Compliance",
    "Help desk",
    "Onboarding",
    "Analytics",
    "Point of sale",
]
DEAL_SERVICES = [
    "audit",
    "upgrade",
    "rollout",
    "pilot",
    "review",
    "support renewal",
    "migration",
    "redesign",
    "retainer",
    "training",
    "build",
    "refresh",
    "integration",
    "assessment",
    "maintenance contract",
]
CALLS = [
    "Call with {first} about the renewal terms.",
    "Talked through pricing with {first}. Wants a two-year option.",
    "Intro call with {first}. Good fit, budget confirmed for next quarter.",
    "Checked in with {first} on the pilot. Going well so far.",
    "{first} called about onboarding dates.",
    "Walked {first} through the proposal line by line.",
    "Call with {first} and their finance lead about payment terms.",
    "Left a voicemail for {first} about next steps.",
    "Discovery call with {first}. Main pain is manual reporting.",
    "Quick call with {first} to confirm the scope.",
    "Still waiting on the signed order form. {first} will chase legal.",
    "Call with {first} about adding a second site.",
]
EMAILS = [
    "Sent the revised quote with onboarding included.",
    "Emailed {first} the case studies they asked for.",
    "Sent {first} the contract for signature.",
    "Followed up with {first} on the open questions.",
    "Shared the project timeline with {first}.",
    "Sent a thank-you note to {first} after the demo.",
    "Emailed {first} two reference contacts.",
    "Sent {first} the answers to the security questionnaire.",
    "Replied to {first} about the discount request.",
    "Sent the meeting notes and next steps to {first}.",
    "Asked {first} for references from two software clients.",
]
NOTES_LOGGED = [
    "Budget approved for next quarter. Decision after the board meets.",
    "{first} is moving to a new role in the spring. Need a second contact.",
    "A competitor is offering a lower price. Ours includes support.",
    "Trial going well, 14 active users.",
    "Procurement needs three quotes before signing.",
    "{first} prefers email to calls.",
    "The decision maker is the operations director, not IT.",
    "They want to start after the busy season.",
    "Legal review is taking longer than expected.",
    "Good relationship. Ask {first} for a referral after go-live.",
    "Met {first} at the regional trade show.",
]
FOLLOW_UP_TEXTS = [
    "Chase the signed order form.",
    "Send the revised proposal to {first}.",
    "Call {first} about the pilot scope.",
    "Book a demo for the wider team.",
    "Check in with {first} after the trial.",
    "Send two case studies to {first}.",
    "Confirm the start date with {first}.",
    "Ask {first} for the decision timeline.",
    "Renewal pricing call with {first}.",
]


# ---------------------------------------------------------------- generating


@dataclass
class SampleData:
    organizations: list[dict] = field(default_factory=list)
    contacts: list[dict] = field(default_factory=list)
    deals: list[dict] = field(default_factory=list)
    activities: list[dict] = field(default_factory=list)


class _Generator:
    def __init__(self, scale: int, seed: int, today: date):
        self.scale = scale
        self.today = today
        self.rng = random.Random(seed)
        self.fake = Faker("en_US")
        self.fake.seed_instance(seed)
        self.data = SampleData()
        self.months = last_12_months(today)
        self.window_start = self.months[0]

    # -- small helpers

    def n(self, count: int) -> int:
        return count * self.scale

    def at(self, day: date, early: bool = False) -> datetime:
        """A time of day on `day`. Today's events are early in the morning, so they've happened."""
        if day >= self.today or early:
            return datetime.combine(day, time(8, self.rng.randint(0, 59)))
        return datetime.combine(
            day,
            time(
                self.rng.randint(9, 17),
                self.rng.choice([0, 5, 10, 15, 20, 30, 40, 45, 50]),
            ),
        )

    def day_between(self, start: date, end: date) -> date:
        if end <= start:
            return start
        return start + timedelta(days=self.rng.randint(0, (end - start).days))

    def value(self) -> int:
        # Most between $5,000 and $40,000, a few up to $150,000.
        raw = math.exp(self.rng.gauss(math.log(16000), 0.62))
        return int(min(max(raw, 2000), 150000) // 100 * 100)

    # -- records

    def make_organizations(self) -> None:
        industries = list(INDUSTRIES)
        used: set[str] = set()
        for i in range(self.n(ORGANIZATIONS)):
            industry = industries[i % len(industries)]
            while True:
                name = f"{self.rng.choice(PREFIXES)} {self.rng.choice(INDUSTRIES[industry])}"
                if name not in used:
                    used.add(name)
                    break
            slug = re.sub(r"[^a-z0-9]", "", name.lower().replace("&", "and"))
            created = datetime.combine(
                self.window_start - timedelta(days=self.rng.randint(30, 400)), time(9)
            )
            self.data.organizations.append(
                {
                    "id": i + 1,
                    "name": name,
                    "website": f"https://{slug}.com",
                    "industry": industry,
                    "notes": self.rng.choice(NOTES)
                    if self.rng.random() < 0.5
                    else None,
                    "created_at": created,
                    "updated_at": created,
                }
            )

    def make_contacts(self) -> None:
        statuses = [s for s, count in CONTACTS.items() for _ in range(self.n(count))]
        self.rng.shuffle(statuses)
        no_org_left = self.n(LEADS_WITHOUT_ORGANIZATION)
        orgs = self.data.organizations
        for i, status in enumerate(statuses):
            first, last = self.fake.first_name(), self.fake.last_name()
            org = None
            if status == "lead" and no_org_left > 0:
                no_org_left -= 1
            else:
                # Every organization gets at least one contact, then the rest at random.
                org = orgs[i] if i < len(orgs) else self.rng.choice(orgs)
            handle = re.sub(r"[^a-z.]", "", f"{first}.{last}".lower())
            domain = (
                org["website"].removeprefix("https://")
                if org
                else self.rng.choice(["gmail.com", "outlook.com", "fastmail.com"])
            )
            created = datetime.combine(
                self.window_start - timedelta(days=self.rng.randint(0, 200)), time(10)
            )
            self.data.contacts.append(
                {
                    "id": i + 1,
                    "name": f"{first} {last}",
                    "email": f"{handle}@{domain}",
                    "phone": f"+1 {self.rng.randint(201, 989)} 555 {self.rng.randint(0, 9999):04d}",
                    "job_title": self.rng.choice(JOB_TITLES),
                    "organization_id": org["id"] if org else None,
                    "status": status,
                    "created_at": created,
                    "updated_at": created,
                }
            )
        self.contacts_by_org: dict[int, list[dict]] = {}
        for contact in self.data.contacts:
            if contact["organization_id"]:
                self.contacts_by_org.setdefault(contact["organization_id"], []).append(
                    contact
                )

    def close_dates(self, total: int, recent: int) -> list[date]:
        """`recent` dates in the last 30 days (one this month), the rest spread over every month."""
        recent_start = self.today - timedelta(days=29)
        this_month = month_start(self.today)
        dates = [self.day_between(max(this_month, recent_start), self.today)]
        dates += [self.day_between(recent_start, self.today) for _ in range(recent - 1)]
        earlier = []
        for first in self.months:
            end = min(
                add_months(first, 1) - timedelta(days=1),
                recent_start - timedelta(days=1),
            )
            if end >= first:
                earlier.append((first, end))
        weights = [self.rng.uniform(0.7, 1.3) for _ in earlier]
        remaining = total - recent
        counts = [max(1, int(remaining * w / sum(weights))) for w in weights]
        while sum(counts) < remaining:
            counts[self.rng.randrange(len(counts))] += 1
        while sum(counts) > remaining:
            i = max(range(len(counts)), key=lambda k: counts[k])
            counts[i] -= 1
        for (start, end), count in zip(earlier, counts):
            dates += [self.day_between(start, end) for _ in range(count)]
        return dates

    def pick_org_and_contact(self, prefer: str | None) -> tuple[int, int | None]:
        org = self.rng.choice(self.data.organizations)
        people = self.contacts_by_org.get(org["id"], [])
        if not people or self.rng.random() < 0.04:
            return org["id"], None
        preferred = [p for p in people if p["status"] == prefer]
        pool = preferred if preferred and self.rng.random() < 0.8 else people
        return org["id"], self.rng.choice(pool)["id"]

    def walk(self, deal: dict, path: list[str], start: date, end: date) -> None:
        """Writes the deal's stage changes along `path`, between `start` and `end`."""
        steps = len(path) - 1
        for i in range(steps):
            if i == steps - 1 and deal["stage"] in ("won", "lost"):
                day = end
            else:
                span = (end - start).days
                day = start + timedelta(
                    days=max(
                        1, round(span * (i + 1) / (steps + 1)) + self.rng.randint(-3, 3)
                    )
                )
                day = min(max(day, start + timedelta(days=1)), end)
            self.stage_changes.append(
                {
                    "kind": "stage_change",
                    "contact_id": None,
                    "deal_id": deal["id"],
                    "description": stage_change_text(path[i], path[i + 1]),
                    "occurred_at": self.at(day),
                    "follow_up_date": None,
                    "done": False,
                    "from_stage": path[i],
                    "to_stage": path[i + 1],
                }
            )

    def make_deals(self) -> None:
        self.stage_changes: list[dict] = []
        plans: list[tuple[str, date | None]] = []
        plans += [
            ("won", d)
            for d in self.close_dates(self.n(WON_DEALS), self.n(WON_LAST_30_DAYS))
        ]
        plans += [
            ("lost", d)
            for d in self.close_dates(self.n(LOST_DEALS), self.n(LOST_LAST_30_DAYS))
        ]
        for stage, count in OPEN_DEALS.items():
            plans += [(stage, None) for _ in range(self.n(count))]
        self.rng.shuffle(plans)

        late_left = self.n(LATE_DEALS)
        hand_set_left = self.n(HAND_SET_PROBABILITY)
        used_names: dict[str, int] = {}
        for i, (stage, close) in enumerate(plans):
            deal_id = i + 1
            area = self.rng.choice(DEAL_AREAS)
            service = self.rng.choice(
                [s for s in DEAL_SERVICES if s.split()[0] not in area.lower()]
            )
            name = f"{area} {service}"
            used_names[name] = used_names.get(name, 0) + 1
            if used_names[name] > 1:
                name = f"{name} phase {used_names[name]}"
            org_id, contact_id = self.pick_org_and_contact(
                "customer" if stage == "won" else None
            )
            deal = {
                "id": deal_id,
                "name": name,
                "organization_id": org_id,
                "contact_id": contact_id,
                "stage": stage,
                "value": self.value(),
                "probability": USUAL_PROBABILITY[stage],
            }
            if stage in OPEN_STAGES:
                created = self.today - timedelta(days=self.rng.randint(10, 150))
                if late_left > 0:
                    late_left -= 1
                    close = self.today - timedelta(days=self.rng.randint(1, 25))
                else:
                    close = self.today + timedelta(days=self.rng.randint(10, 120))
                if hand_set_left > 0 and stage != "new":
                    hand_set_left -= 1
                    deal["probability"] = USUAL_PROBABILITY[stage] + self.rng.choice(
                        [-15, -10, 10, 15]
                    )
                path = list(OPEN_STAGES[: OPEN_STAGES.index(stage) + 1])
                furthest = stage
                self.walk(deal, path, created, self.today - timedelta(days=1))
            else:
                assert close is not None  # every closed deal was planned with a date
                created = max(
                    close - timedelta(days=self.rng.randint(25, 150)),
                    self.today - timedelta(days=420),
                )
                if stage == "won":
                    furthest = "won"
                    path = ["new", "qualified", "proposal", "negotiation", "won"]
                    if self.rng.random() < 0.1:
                        path.remove("qualified")
                else:
                    furthest = self.rng.choices(OPEN_STAGES, weights=[20, 30, 30, 20])[
                        0
                    ]
                    path = list(OPEN_STAGES[: OPEN_STAGES.index(furthest) + 1]) + [
                        "lost"
                    ]
                self.walk(deal, path, created, close)
            created_at = self.at(created)
            deal.update(
                close_date=close,
                furthest_stage=furthest,
                created=created,
                created_at=created_at,
                updated_at=created_at,
            )
            self.data.deals.append(deal)

        # Positions: open columns by close date, soonest at the top; Won and Lost newest first.
        for stage in ("new", "qualified", "proposal", "negotiation", "won", "lost"):
            column = [d for d in self.data.deals if d["stage"] == stage]
            column.sort(
                key=lambda d: (d["close_date"], d["id"]),
                reverse=stage in ("won", "lost"),
            )
            for number, deal in enumerate(column, start=1):
                deal["position"] = float(number)

    def activity(
        self,
        kind: str,
        text: str,
        occurred: datetime,
        contact_id: int | None,
        deal_id: int | None,
    ) -> dict:
        first = (
            self.data.contacts[contact_id - 1]["name"].split()[0]
            if contact_id
            else "the team"
        )
        return {
            "kind": kind,
            "contact_id": contact_id,
            "deal_id": deal_id,
            "description": text.format(first=first),
            "occurred_at": occurred,
            "follow_up_date": None,
            "done": False,
            "from_stage": None,
            "to_stage": None,
        }

    def make_activities(self) -> None:
        templates = {"call": CALLS, "email": EMAILS, "note": NOTES_LOGGED}
        kinds = list(templates)
        open_deals = [
            d for d in self.data.deals if d["stage"] in OPEN_STAGES and d["contact_id"]
        ]
        logged: list[dict] = []

        # Follow-ups first: on open deals (and their contacts) or on contacts alone.
        def follow_up(due: date, occurred_on: date, done: bool) -> None:
            if self.rng.random() < 0.7:
                deal = self.rng.choice(open_deals)
                contact_id, deal_id = deal["contact_id"], deal["id"]
            else:
                contact_id, deal_id = self.rng.choice(self.data.contacts)["id"], None
            entry = self.activity(
                self.rng.choice(kinds),
                self.rng.choice(FOLLOW_UP_TEXTS),
                self.at(occurred_on),
                contact_id,
                deal_id,
            )
            entry.update(follow_up_date=due, done=done)
            logged.append(entry)

        for _ in range(self.n(FOLLOW_UPS["overdue"])):
            due = self.today - timedelta(days=self.rng.randint(1, 12))
            follow_up(due, due - timedelta(days=self.rng.randint(2, 10)), False)
        for _ in range(self.n(FOLLOW_UPS["upcoming"])):
            follow_up(
                self.today + timedelta(days=self.rng.randint(0, 7)),
                self.today - timedelta(days=self.rng.randint(1, 10)),
                False,
            )
        for _ in range(self.n(FOLLOW_UPS["later"])):
            follow_up(
                self.today + timedelta(days=self.rng.randint(8, 45)),
                self.today - timedelta(days=self.rng.randint(1, 20)),
                False,
            )
        for _ in range(self.n(FOLLOW_UPS["done"])):
            due = self.today - timedelta(days=self.rng.randint(1, 300))
            follow_up(due, due - timedelta(days=self.rng.randint(1, 14)), True)

        # The rest: notes, calls and emails over the last 12 months.
        yesterday = self.today - timedelta(days=1)
        while len(logged) < self.n(ACTIVITIES):
            kind = self.rng.choice(kinds)
            if self.rng.random() < 0.65:
                deal = self.rng.choice(self.data.deals)
                start = max(deal["created"], self.window_start)
                end = min(
                    deal["close_date"]
                    if deal["stage"] in ("won", "lost")
                    else yesterday,
                    yesterday,
                )
                logged.append(
                    self.activity(
                        kind,
                        self.rng.choice(templates[kind]),
                        self.at(self.day_between(start, end)),
                        deal["contact_id"],
                        deal["id"],
                    )
                )
            else:
                contact = self.rng.choice(self.data.contacts)
                if contact["status"] == "customer" and contact["organization_id"]:
                    # Some customer notes link to one of their deals.
                    theirs = [
                        d for d in self.data.deals if d["contact_id"] == contact["id"]
                    ]
                    deal_id = (
                        self.rng.choice(theirs)["id"]
                        if theirs and self.rng.random() < 0.3
                        else None
                    )
                else:
                    deal_id = None
                day = self.day_between(self.window_start, yesterday)
                logged.append(
                    self.activity(
                        kind,
                        self.rng.choice(templates[kind]),
                        self.at(day),
                        contact["id"],
                        deal_id,
                    )
                )

        everything = logged + self.stage_changes
        everything.sort(
            key=lambda a: (
                a["occurred_at"],
                a["kind"],
                a["deal_id"] or 0,
                a["contact_id"] or 0,
            )
        )
        for number, entry in enumerate(everything, start=1):
            entry.update(
                id=number,
                created_at=entry["occurred_at"],
                updated_at=entry["occurred_at"],
            )
        self.data.activities = everything

    def generate(self) -> SampleData:
        self.make_organizations()
        self.make_contacts()
        self.make_deals()
        self.make_activities()
        for deal in self.data.deals:
            del deal["created"]
        return self.data


def generate(scale: int = 1, seed: int = SEED, today: date | None = None) -> SampleData:
    return _Generator(scale, seed, today or db.today()).generate()


SEEDED_TABLES = (organizations, contacts, deals, activities)


def sequence_resets() -> list[Select]:
    """Postgres: move each table's id sequence past the highest id the sample data set, so
    the next record added gets a new id. The sample data sets its ids, which a sequence
    doesn't see."""
    statements: list[Select] = []
    for table in SEEDED_TABLES:
        highest = select(func.coalesce(func.max(table.c.id), 0) + 1).scalar_subquery()
        sequence = func.pg_get_serial_sequence(literal(str(table.name)), literal("id"))
        statements.append(select(func.setval(sequence, highest, False)))
    return statements


def _reset_sequences(conn: Connection) -> None:
    if conn.dialect.name == "postgresql":
        for statement in sequence_resets():
            conn.execute(statement)


def seed(engine: Engine, scale: int = 1, seed_value: int = SEED) -> SampleData:
    """Empties the four data tables (not users) and loads the sample data, in one transaction. The sample
    records have no created_by, so they show as added by System (R-AUTH-8)."""
    migrate.migrate(engine)
    data = generate(scale, seed_value)
    with engine.begin() as conn:
        for table in (activities, deals, contacts, organizations):
            conn.execute(delete(table))
        for table, rows in (
            (organizations, data.organizations),
            (contacts, data.contacts),
            (deals, data.deals),
            (activities, data.activities),
        ):
            if rows:
                conn.execute(insert(table), rows)
        _reset_sequences(conn)
    return data


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description="Reset the database to the sample data."
    )
    parser.add_argument(
        "--scale", type=int, default=1, help="multiply every count by N (default 1)"
    )
    parser.add_argument(
        "--db",
        type=Path,
        default=None,
        help="a SQLite file (default: DATABASE_URL, or the app's file)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="allow a Postgres database, which deletes the whole team's data",
    )
    args = parser.parse_args(argv)
    url = f"sqlite:///{args.db.resolve()}" if args.db else db.database_url()
    if db.is_postgres(url) and not args.force:
        sys.exit(
            "DATABASE_URL is a Postgres database, which the whole team shares. "
            "Seeding it deletes everyone's data. Run `npm run seed -- --force` to do it."
        )
    engine = db.make_engine(url)
    data = seed(engine, args.scale)
    engine.dispose()
    where = args.db.resolve() if args.db else engine.url.render_as_string()
    print(
        f"Loaded the sample data into {where}: {len(data.organizations)} organizations, "
        f"{len(data.contacts)} contacts, {len(data.deals)} deals and {len(data.activities)} timeline entries."
    )


if __name__ == "__main__":
    main()
