"""applications: Round 2 invite is sent later (1 day after Round 1)

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-14 16:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0010'
down_revision: Union[str, None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('applications') as b:
        b.add_column(sa.Column('r2_invite_at', sa.DateTime(timezone=True), nullable=True))
        b.add_column(sa.Column('r2_invite_url', sa.String(600), nullable=True))
        b.create_index('ix_applications_r2_invite_at', ['r2_invite_at'])


def downgrade() -> None:
    with op.batch_alter_table('applications') as b:
        b.drop_index('ix_applications_r2_invite_at')
        b.drop_column('r2_invite_url')
        b.drop_column('r2_invite_at')
