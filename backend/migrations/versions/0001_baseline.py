"""The baseline: the tables as they were before sign-in (spec §3).

Revision ID: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

STAGES = ("new", "qualified", "proposal", "negotiation", "won", "lost")
FUNNEL_STAGES = ("new", "qualified", "proposal", "negotiation", "won")
STATUSES = ("lead", "qualified", "customer")
KINDS = ("note", "call", "email", "stage_change")


def _enum(values: tuple[str, ...], name: str) -> sa.Enum:
    return sa.Enum(
        *values, name=name, native_enum=False, create_constraint=True, length=20
    )


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=False),
    ]


def _not_blank(field: str, name: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(
        sa.func.length(sa.func.trim(sa.column(field))) > 0, name=name
    )


def upgrade() -> None:
    op.create_table(
        "organizations",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("website", sa.String(300)),
        sa.Column("industry", sa.String(100)),
        sa.Column("notes", sa.Text),
        *_timestamps(),
        _not_blank("name", "organization_name_not_blank"),
    )
    op.create_table(
        "contacts",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("email", sa.String(254)),
        sa.Column("phone", sa.String(50)),
        sa.Column("job_title", sa.String(200)),
        sa.Column(
            "organization_id",
            sa.Integer,
            sa.ForeignKey("organizations.id", ondelete="SET NULL"),
        ),
        sa.Column("status", _enum(STATUSES, "contact_status"), nullable=False),
        *_timestamps(),
        _not_blank("name", "contact_name_not_blank"),
    )
    op.create_index("ix_contacts_organization_id", "contacts", ["organization_id"])
    op.create_table(
        "deals",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column(
            "organization_id",
            sa.Integer,
            sa.ForeignKey("organizations.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "contact_id", sa.Integer, sa.ForeignKey("contacts.id", ondelete="SET NULL")
        ),
        sa.Column("stage", _enum(STAGES, "deal_stage"), nullable=False),
        sa.Column("value", sa.Integer, nullable=False),
        sa.Column("probability", sa.Integer, nullable=False),
        sa.Column("close_date", sa.Date),
        sa.Column("position", sa.Float, nullable=False),
        sa.Column(
            "furthest_stage",
            _enum(FUNNEL_STAGES, "deal_furthest_stage"),
            nullable=False,
        ),
        *_timestamps(),
        _not_blank("name", "deal_name_not_blank"),
        sa.CheckConstraint(sa.column("value") >= 0, name="deal_value_not_negative"),
        sa.CheckConstraint(
            sa.column("probability").between(0, 100), name="deal_probability_range"
        ),
    )
    op.create_index("ix_deals_organization_id", "deals", ["organization_id"])
    op.create_index("ix_deals_contact_id", "deals", ["contact_id"])
    op.create_index("ix_deals_stage_position", "deals", ["stage", "position"])
    op.create_index("ix_deals_close_date", "deals", ["close_date"])
    op.create_table(
        "activities",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("kind", _enum(KINDS, "activity_kind"), nullable=False),
        sa.Column(
            "contact_id", sa.Integer, sa.ForeignKey("contacts.id", ondelete="SET NULL")
        ),
        sa.Column(
            "deal_id", sa.Integer, sa.ForeignKey("deals.id", ondelete="SET NULL")
        ),
        sa.Column("description", sa.Text, nullable=False),
        sa.Column("occurred_at", sa.DateTime, nullable=False),
        sa.Column("follow_up_date", sa.Date),
        sa.Column("done", sa.Boolean, nullable=False),
        sa.Column("from_stage", _enum(STAGES, "activity_from_stage")),
        sa.Column("to_stage", _enum(STAGES, "activity_to_stage")),
        *_timestamps(),
        _not_blank("description", "activity_description_not_blank"),
        sa.CheckConstraint(
            sa.or_(
                sa.column("contact_id").is_not(None), sa.column("deal_id").is_not(None)
            ),
            name="activity_has_contact_or_deal",
        ),
    )
    op.create_index("ix_activities_contact_id", "activities", ["contact_id"])
    op.create_index("ix_activities_deal_id", "activities", ["deal_id"])
    op.create_index("ix_activities_occurred_at", "activities", ["occurred_at"])
    op.create_index("ix_activities_follow_up", "activities", ["follow_up_date", "done"])


def downgrade() -> None:
    for table in ("activities", "deals", "contacts", "organizations"):
        op.drop_table(table)
