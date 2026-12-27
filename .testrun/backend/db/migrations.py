# -*- coding: utf-8 -*-
"""Versiyalangan SQLite migratsiyalar.

Har bir migratsiya bir marta, tranzaksiya ichida bajariladi va
`schema_migrations` jadvalida qayd etiladi. Eski (migratsiyasiz) bazalar
bilan ham to'liq mos: 0001 mavjud jadval/ustunlarni idempotent tekshiradi.
"""
import time

from ..core import config
from .connection import db, db_lock


def add_column_if_missing(table: str, column: str, ddl: str) -> None:
    cols = [r["name"] for r in db.execute(f"PRAGMA table_info({table})").fetchall()]
    if column not in cols:
        db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def _migration_001_schema() -> None:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id         TEXT PRIMARY KEY,
                phone      TEXT UNIQUE NOT NULL,
                name       TEXT NOT NULL DEFAULT '',
                avatar     TEXT NOT NULL DEFAULT '',
                token      TEXT UNIQUE,
                created_at INTEGER NOT NULL,
                last_seen  INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS telegram_chats (
                phone     TEXT PRIMARY KEY,
                chat_id   TEXT NOT NULL,
                linked_at INTEGER NOT NULL
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_codes (
                phone      TEXT PRIMARY KEY,
                code       TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                sent       INTEGER NOT NULL DEFAULT 0,
                attempts   INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS link_tokens (
                token      TEXT PRIMARY KEY,
                phone      TEXT NOT NULL,
                chat_id    TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                used       INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS chats (
                id         TEXT PRIMARY KEY,
                created_at INTEGER NOT NULL
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_members (
                chat_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                PRIMARY KEY (chat_id, user_id)
            )
            """
        )
        db.execute("CREATE INDEX IF NOT EXISTS idx_members_user ON chat_members(user_id)")
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS messages (
                id             TEXT PRIMARY KEY,
                chat_id        TEXT NOT NULL,
                sender         TEXT NOT NULL,
                mtype          TEXT NOT NULL,
                content        TEXT NOT NULL,
                created_at     INTEGER NOT NULL,
                edited_at      INTEGER NOT NULL DEFAULT 0,
                deleted        INTEGER NOT NULL DEFAULT 0,
                reply_to       TEXT NOT NULL DEFAULT '',
                forwarded_from TEXT NOT NULL DEFAULT '',
                forwarded_name TEXT NOT NULL DEFAULT '',
                delivered_at   INTEGER NOT NULL DEFAULT 0,
                read_at        INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        # Eski bazadan yangilanish
        add_column_if_missing("users", "token_expires", "INTEGER NOT NULL DEFAULT 0")
        add_column_if_missing("users", "settings", "TEXT NOT NULL DEFAULT '{}'")
        add_column_if_missing("chats", "kind", "TEXT NOT NULL DEFAULT 'private'")
        add_column_if_missing("chats", "title", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("chats", "avatar", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("chats", "owner_id", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("chats", "invite_token", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("chats", "description", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("chat_members", "joined_at", "INTEGER NOT NULL DEFAULT 0")
        add_column_if_missing("messages", "reply_to", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("messages", "forwarded_from", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("messages", "forwarded_name", "TEXT NOT NULL DEFAULT ''")
        add_column_if_missing("messages", "delivered_at", "INTEGER NOT NULL DEFAULT 0")
        add_column_if_missing("messages", "read_at", "INTEGER NOT NULL DEFAULT 0")
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_reads (
                chat_id         TEXT NOT NULL,
                user_id         TEXT NOT NULL,
                last_read_rowid INTEGER NOT NULL DEFAULT 0,
                updated_at      INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (chat_id, user_id)
            )
            """
        )
        db.execute("CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender)")
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_chats_invite ON chats(invite_token) WHERE invite_token != ''")
        db.execute("CREATE INDEX IF NOT EXISTS idx_msg_chat ON messages(chat_id, created_at)")
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS pins (
                message_id TEXT PRIMARY KEY,
                chat_id    TEXT NOT NULL,
                pinned_by  TEXT NOT NULL,
                pinned_at  INTEGER NOT NULL
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS reactions (
                message_id TEXT NOT NULL,
                user_id    TEXT NOT NULL,
                emoji      TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (message_id, user_id)
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS message_deletes (
                message_id TEXT NOT NULL,
                user_id    TEXT NOT NULL,
                PRIMARY KEY (message_id, user_id)
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS contacts (
                owner_id   TEXT NOT NULL,
                contact_id TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (owner_id, contact_id)
            )
            """
        )
        db.execute("CREATE INDEX IF NOT EXISTS idx_contacts_owner ON contacts(owner_id)")
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS calls (
                id          TEXT PRIMARY KEY,
                chat_id     TEXT NOT NULL,
                caller_id   TEXT NOT NULL,
                callee_id   TEXT NOT NULL,
                mode        TEXT NOT NULL DEFAULT 'audio',
                status      TEXT NOT NULL DEFAULT 'ringing',
                created_at  INTEGER NOT NULL,
                answered_at INTEGER NOT NULL DEFAULT 0,
                ended_at    INTEGER NOT NULL DEFAULT 0,
                notified    INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        db.execute("CREATE INDEX IF NOT EXISTS idx_calls_callee ON calls(callee_id, status, notified)")
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS login_events (
                id         TEXT PRIMARY KEY,
                user_id    TEXT NOT NULL,
                ip         TEXT NOT NULL DEFAULT '',
                ua         TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            )
            """
        )
        db.execute("CREATE INDEX IF NOT EXISTS idx_login_user ON login_events(user_id, created_at)")


def _migration_002_query_indexes() -> None:
    """Tez-tez ishlatiladigan so'rovlar uchun qo'shimcha indekslar."""
    db.execute("CREATE INDEX IF NOT EXISTS idx_reactions_message ON reactions(message_id)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_pins_chat ON pins(chat_id)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_deletes_user ON message_deletes(user_id)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_calls_chat ON calls(chat_id, created_at)")


MIGRATIONS = [
    (1, "initial_schema", _migration_001_schema),
    (2, "query_indexes", _migration_002_query_indexes),
]


def run_migrations() -> None:
    with db_lock:
        db.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations ("
            "version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)"
        )
        applied = {r["version"] for r in db.execute("SELECT version FROM schema_migrations").fetchall()}
        for version, name, fn in MIGRATIONS:
            if version in applied:
                continue
            db.execute("BEGIN")
            try:
                fn()
                db.execute(
                    "INSERT INTO schema_migrations(version, name, applied_at) VALUES (?,?,?)",
                    (version, name, int(time.time())),
                )
                db.execute("COMMIT")
            except BaseException:
                db.execute("ROLLBACK")
                raise


def cleanup_stale_calls() -> None:
    """Server qayta ishga tushganda yarim qolgan ringing qo'ng'iroqlarni missed qilamiz."""
    nowt = int(time.time())
    with db_lock:
        db.execute(
            "UPDATE calls SET status = 'missed', notified = 0, ended_at = ? "
            "WHERE status = 'ringing' AND created_at > ?",
            (nowt, nowt - 400),
        )
