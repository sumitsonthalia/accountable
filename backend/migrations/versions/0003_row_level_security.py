"""Row-level security on every table, on Postgres only.

Supabase serves the tables in the public schema through its Data API to anyone holding the
publishable key, which the browser has (R-AUTH-1). With row-level security on and no
policies, the Data API sees no rows. The backend connects as the tables' owner, which
row-level security doesn't limit, so the app works as before. SQLite has no such API.

Revision ID: 0003
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

TABLES = (
    "organizations",
    "contacts",
    "deals",
    "activities",
    "users",
    "alembic_version",
)


def _set(action: str) -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for table in TABLES:
        # SQLAlchemy has no construct for this, so it's a DDL statement on a known name.
        op.execute(sa.DDL(f'ALTER TABLE "{table}" {action} ROW LEVEL SECURITY'))


def upgrade() -> None:
    _set("ENABLE")


def downgrade() -> None:
    _set("DISABLE")
