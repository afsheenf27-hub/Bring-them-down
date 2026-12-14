"""SQLite book for Lantern Hall clears."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "data" / "hall.sqlite"


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init() -> None:
    with connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS clears (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                token TEXT NOT NULL,
                lanterns INTEGER NOT NULL,
                won INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )


def save_clear(token: str, lanterns: int, won: int) -> dict:
    with connect() as conn:
        conn.execute(
            "INSERT INTO clears (token, lanterns, won, created_at) VALUES (?, ?, ?, ?)",
            (token, lanterns, 1 if won else 0, _now()),
        )
        won_n = conn.execute("SELECT COUNT(*) AS n FROM clears WHERE won = 1").fetchone()["n"]
    return {"ok": True, "won": won_n}


def board() -> dict:
    with connect() as conn:
        won = conn.execute("SELECT COUNT(*) AS n FROM clears WHERE won = 1").fetchone()["n"]
    return {"won": won}
