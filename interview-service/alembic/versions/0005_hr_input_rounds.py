"""HR input config, resume score /10, interview rounds

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-09 12:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0005'
down_revision: Union[str, None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

WHERE = "status = 'confirmed'"


def upgrade() -> None:
    with op.batch_alter_table('jobs', schema=None) as b:
        b.add_column(sa.Column('config', sa.JSON(), nullable=True))
    with op.batch_alter_table('applications', schema=None) as b:
        b.add_column(sa.Column('score10', sa.Float(), nullable=True))
        b.add_column(sa.Column('result', sa.JSON(), nullable=True))
        b.add_column(sa.Column('stage', sa.String(length=16), nullable=False, server_default='screened'))
        b.add_column(sa.Column('round_scores', sa.JSON(), nullable=True))
        b.add_column(sa.Column('final_decision', sa.String(length=16), nullable=True))
    with op.batch_alter_table('interview_bookings', schema=None) as b:
        b.add_column(sa.Column('round', sa.String(length=16), nullable=False, server_default='technical'))
    op.drop_index('uq_booking_active_candidate_job', table_name='interview_bookings')
    op.create_index('uq_booking_active_candidate_job', 'interview_bookings', ['candidate_id', 'job_id', 'round'], unique=True,
                    postgresql_where=sa.text(WHERE), sqlite_where=sa.text(WHERE))


def downgrade() -> None:
    op.drop_index('uq_booking_active_candidate_job', table_name='interview_bookings')
    op.create_index('uq_booking_active_candidate_job', 'interview_bookings', ['candidate_id', 'job_id'], unique=True,
                    postgresql_where=sa.text(WHERE), sqlite_where=sa.text(WHERE))
    with op.batch_alter_table('interview_bookings', schema=None) as b:
        b.drop_column('round')
    with op.batch_alter_table('applications', schema=None) as b:
        for c in ('final_decision', 'round_scores', 'stage', 'result', 'score10'):
            b.drop_column(c)
    with op.batch_alter_table('jobs', schema=None) as b:
        b.drop_column('config')
