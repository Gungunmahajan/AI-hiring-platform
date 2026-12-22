"""companies, hr_users, jobs.company_id

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-11 17:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0009'
down_revision: Union[str, None] = '0008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_COMPANY = "00000000-0000-0000-0000-000000000001"


def upgrade() -> None:
    op.create_table(
        'companies',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('name', sa.String(160), nullable=False),
        sa.Column('website', sa.String(200)),
        sa.Column('size', sa.String(32)),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        'hr_users',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id'), nullable=False),
        sa.Column('email', sa.String(254), nullable=False, unique=True),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('password_hash', sa.String(200), nullable=False),
        sa.Column('role', sa.String(16), nullable=False, server_default='owner'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_hr_users_company_id', 'hr_users', ['company_id'])
    with op.batch_alter_table('jobs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id', name='fk_jobs_company')))
        batch_op.create_index('ix_jobs_company_id', ['company_id'])
    # the existing roles belong to the platform's own company so nothing disappears
    op.execute(sa.text("INSERT INTO companies (id, name, created_at, updated_at) VALUES (:i, 'AI Recruit', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)").bindparams(i=DEFAULT_COMPANY))
    op.execute(sa.text("UPDATE jobs SET company_id = :i").bindparams(i=DEFAULT_COMPANY))


def downgrade() -> None:
    with op.batch_alter_table('jobs', schema=None) as batch_op:
        batch_op.drop_index('ix_jobs_company_id')
        batch_op.drop_column('company_id')
    op.drop_table('hr_users')
    op.drop_table('companies')
