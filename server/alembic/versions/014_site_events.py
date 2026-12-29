"""site_events and site_stats_salt: own anonymous visit statistics

Revision ID: 014
Revises: 013
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "014"
down_revision: Union[str, None] = "013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _text(name: str, length: int) -> sa.Column:
    return sa.Column(name, sa.String(length=length), nullable=False, server_default="")


def upgrade() -> None:
    op.create_table(
        "site_events",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("name", sa.String(length=32), nullable=False),
        sa.Column("visitor", sa.String(length=32), nullable=False),
        sa.Column("visit", sa.String(length=32), nullable=False),
        sa.Column("host", sa.String(length=100), nullable=False),
        sa.Column("path", sa.String(length=300), nullable=False),
        _text("referrer", 253),
        _text("utm_source", 100),
        _text("utm_medium", 100),
        _text("utm_campaign", 100),
        _text("utm_content", 100),
        _text("utm_term", 100),
        _text("ad_click", 10),
        _text("country", 2),
        _text("city", 100),
        _text("device", 10),
        _text("os", 20),
        _text("browser", 30),
        _text("lang", 2),
        sa.Column("test", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("data", postgresql.JSONB(), nullable=False, server_default="{}"),
    )
    op.create_index("ix_site_events_visitor_id", "site_events", ["visitor", "id"])
    op.create_index("ix_site_events_at", "site_events", ["at"])
    op.create_table(
        "site_stats_salt",
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("salt", sa.String(length=64), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("site_stats_salt")
    op.drop_table("site_events")
