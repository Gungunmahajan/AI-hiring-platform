"""store the resume file itself in the database

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-09 18:00:00
"""
from pathlib import Path
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0007'
down_revision: Union[str, None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

MIME = {".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".txt": "text/plain; charset=utf-8"}


def upgrade() -> None:
    with op.batch_alter_table('candidates', schema=None) as batch_op:
        batch_op.add_column(sa.Column('resume_data', sa.LargeBinary(), nullable=True))
        batch_op.add_column(sa.Column('resume_mime', sa.String(length=100), nullable=True))
    # copy resumes that so far only exist as files on disk into the table
    conn = op.get_bind()
    rows = conn.execute(sa.text("SELECT id, resume_path FROM candidates WHERE resume_path IS NOT NULL")).fetchall()
    base = Path("storage/resumes")
    for cid, rel in rows:
        f = base / rel
        if f.is_file():
            conn.execute(sa.text("UPDATE candidates SET resume_data=:d, resume_mime=:m WHERE id=:i"), {"d": f.read_bytes(), "m": MIME.get(f.suffix.lower(), "application/octet-stream"), "i": cid})


def downgrade() -> None:
    with op.batch_alter_table('candidates', schema=None) as batch_op:
        batch_op.drop_column('resume_mime')
        batch_op.drop_column('resume_data')
