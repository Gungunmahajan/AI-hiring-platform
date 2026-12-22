"""applications: the final result mail (selected / not selected) is sent later

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-15 18:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0011'
down_revision: Union[str, None] = '0010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('applications') as b:
        b.add_column(sa.Column('result_mail_at', sa.DateTime(timezone=True), nullable=True))
        b.add_column(sa.Column('result_mail_status', sa.String(12), nullable=True))
        b.create_index('ix_applications_result_mail_at', ['result_mail_at'])


def downgrade() -> None:
    with op.batch_alter_table('applications') as b:
        b.drop_index('ix_applications_result_mail_at')
        b.drop_column('result_mail_status')
        b.drop_column('result_mail_at')
