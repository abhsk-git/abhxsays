"""Create the initial application schema.

Revision ID: 0001_initial
Revises:
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
import re

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())

    if "admins" not in tables:
        op.create_table(
            "admins",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("username", sa.String(length=100), nullable=False),
            sa.Column("password_hash", sa.String(length=300), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("username"),
        )

    if "posts" not in tables:
        op.create_table(
            "posts",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("slug", sa.String(length=220), nullable=True),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("images", sa.JSON(), nullable=True),
            sa.Column("published", sa.Boolean(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.PrimaryKeyConstraint("id"),
        )
    else:
        columns = {column["name"] for column in inspect(bind).get_columns("posts")}
        if "slug" not in columns:
            op.add_column("posts", sa.Column("slug", sa.String(length=220), nullable=True))

    rows = bind.execute(sa.text("SELECT id, title, content FROM posts WHERE slug IS NULL OR slug = ''")).mappings().all()
    for row in rows:
        base = re.sub(r"[^a-z0-9]+", "-", (row["title"] or row["content"] or "").lower()).strip("-")[:220] or "untitled-note"
        candidate = base
        suffix = 2
        while bind.execute(sa.text("SELECT 1 FROM posts WHERE slug = :slug AND id != :id"), {"slug": candidate, "id": row["id"]}).first():
            candidate = f"{base}-{suffix}"
            suffix += 1
        bind.execute(sa.text("UPDATE posts SET slug = :slug WHERE id = :id"), {"slug": candidate, "id": row["id"]})

    if "login_attempts" not in tables:
        op.create_table(
            "login_attempts",
            sa.Column("key", sa.String(length=255), nullable=False),
            sa.Column("failures", sa.Integer(), nullable=False),
            sa.Column("first_failed_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("key"),
        )

    indexes = {index["name"] for index in inspect(bind).get_indexes("posts")}
    if "ix_posts_slug" not in indexes:
        op.create_index("ix_posts_slug", "posts", ["slug"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_posts_slug", table_name="posts")
    op.drop_table("login_attempts")
    op.drop_table("posts")
    op.drop_table("admins")
