"""People: the users table, and who added and last changed each record (R-AUTH-8).

Revision ID: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

TABLES = ("organizations", "contacts", "deals", "activities")
PEOPLE = ("created_by", "updated_by")


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("name", sa.String(320), nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=False),
    )
    for table in TABLES:
        with op.batch_alter_table(table) as batch:
            for field in PEOPLE:
                batch.add_column(sa.Column(field, sa.String(64)))
                batch.create_foreign_key(
                    f"fk_{table}_{field}_users", "users", [field], ["id"]
                )


def downgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table) as batch:
            for field in PEOPLE:
                batch.drop_constraint(f"fk_{table}_{field}_users", type_="foreignkey")
                batch.drop_column(field)
    op.drop_table("users")
