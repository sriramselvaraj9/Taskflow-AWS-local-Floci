"""Add avatar_url to users table.

Revision ID: 005_avatar_url
Revises: 004_activities
Create Date: 2026-11-23 15:30:00.000000
"""

from typing import Sequence, Union
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "005_avatar_url"
down_revision: Union[str, None] = "004_activities"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add nullable avatar_url column to users table (up to 512 characters)
    op.add_column("users", sa.Column("avatar_url", sa.String(length=512), nullable=True))


def downgrade() -> None:
    # Drop avatar_url column from users table
    op.drop_column("users", "avatar_url")
