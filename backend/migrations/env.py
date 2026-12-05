"""Alembic's environment: runs the migrations on the connection migrate.py hands it."""

from alembic import context

from backend import db

connection = context.config.attributes["connection"]
context.configure(
    connection=connection,
    target_metadata=db.metadata,
    # SQLite can't add a foreign key to a table, so batch mode copies the table instead.
    render_as_batch=True,
)
with context.begin_transaction():
    context.run_migrations()
