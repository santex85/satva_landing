"""Lead page: which site page the lead came from

Revision ID: 013
Revises: 012
Create Date: 2026-12-16

Новые заявки получают страницу из формы (app/services/lead_pages.py). Старые размечаются по
тому, что о них известно: партнёрский источник, рецепты (только /veg/) и программа, которую
подставляет страница. Остальные остаются без страницы — в админке «не определена».
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "013"
down_revision: Union[str, None] = "012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("leads", sa.Column("page", sa.String(length=200), nullable=True))
    op.create_index("ix_leads_page", "leads", ["page"])
    op.execute(
        """
        UPDATE leads SET page = CASE
            WHEN source LIKE 'partner%' AND payload->>'lang' = 'en' THEN 'en-partners'
            WHEN source LIKE 'partner%' THEN 'ru-partners'
            WHEN type IN ('recipes_request', 'info_request') AND payload->>'lang' = 'en' THEN 'en-veg'
            WHEN type IN ('recipes_request', 'info_request') THEN 'ru-veg'
            WHEN payload->>'procedure' = 'Вегетарианский отель Satva Samui — проживание, завтрак и обед' THEN 'ru-veg'
            WHEN payload->>'procedure' = 'Satva Samui vegetarian hotel — room, breakfast and lunch' THEN 'en-veg'
            WHEN payload->>'procedure' = 'Отель Satva Samui — проживание и питание' THEN 'ru-hotel'
            WHEN payload->>'procedure' = 'Yoga Retreat in Thailand' THEN 'en-home'
            WHEN payload->>'procedure' LIKE 'Йога-тур%' THEN 'ru-home'
            ELSE NULL
        END
        WHERE page IS NULL
        """
    )


def downgrade() -> None:
    op.drop_index("ix_leads_page", table_name="leads")
    op.drop_column("leads", "page")
