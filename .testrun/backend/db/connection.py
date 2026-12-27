# -*- coding: utf-8 -*-
"""SQLite ulanishi va past darajadagi DB yordamchilari."""
import sqlite3
import threading
import time

from ..core import config

db = sqlite3.connect(str(config.DB_PATH), check_same_thread=False, isolation_level=None)
db.row_factory = sqlite3.Row
db_lock = threading.Lock()


def db_all(sql: str, params: tuple = ()):
    with db_lock:
        return [dict(r) for r in db.execute(sql, params).fetchall()]


def db_one(sql: str, params: tuple = ()):
    with db_lock:
        row = db.execute(sql, params).fetchone()
        return dict(row) if row else None


def db_exec(sql: str, params: tuple = ()):
    with db_lock:
        db.execute(sql, params)


def now() -> int:
    return int(time.time())
