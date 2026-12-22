"""drop jobs.location and jobs.company (not used)

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-09 17:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0006'
down_revision: Union[str, None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('jobs', schema=None) as batch_op:
        batch_op.drop_column('location')
        batch_op.drop_column('company')


def downgrade() -> None:
    with op.batch_alter_table('jobs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('company', sa.String(length=160), nullable=True))
        batch_op.add_column(sa.Column('location', sa.String(length=160), nullable=True))
