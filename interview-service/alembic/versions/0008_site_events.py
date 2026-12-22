"""site analytics events (page views and clicks)

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-10 12:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0008'
down_revision: Union[str, None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'site_events',
        sa.Column('id', sa.String(32), primary_key=True),
        sa.Column('at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('visitor_id', sa.String(40), nullable=False),
        sa.Column('session_id', sa.String(40), nullable=False),
        sa.Column('kind', sa.String(16), nullable=False),
        sa.Column('path', sa.String(300), nullable=False),
        sa.Column('target', sa.String(160)),
        sa.Column('source', sa.String(80)),
        sa.Column('referrer', sa.String(300)),
        sa.Column('device', sa.String(16)),
        sa.Column('browser', sa.String(32)),
        sa.Column('os', sa.String(32)),
        sa.Column('language', sa.String(16)),
        sa.Column('screen', sa.String(16)),
        sa.Column('ip_hash', sa.String(24)),
    )
    for c in ('at', 'visitor_id', 'session_id', 'kind'):
        op.create_index(f'ix_site_events_{c}', 'site_events', [c])


def downgrade() -> None:
    op.drop_table('site_events')
