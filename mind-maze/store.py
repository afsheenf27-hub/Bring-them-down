"""SQLite ward book. Every cleared room is a row, so a hosted game keeps a record."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "data" / "ward.sqlite"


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
            CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                token TEXT UNIQUE NOT NULL,
                started_at TEXT NOT NULL,
                finished_at TEXT,
                rooms_cleared INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS rooms (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id INTEGER NOT NULL,
                skill TEXT NOT NULL,
                difficulty INTEGER NOT NULL,
                cleared INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (run_id) REFERENCES runs(id)
            )
            """
        )


def start_run(token: str) -> dict:
    with connect() as conn:
        conn.execute(
            "INSERT INTO runs (token, started_at) VALUES (?, ?)",
            (token, _now()),
        )
        row = conn.execute("SELECT id, token FROM runs WHERE token = ?", (token,)).fetchone()
    return {"id": row["id"], "token": row["token"]}


def save_room(token: str, skill: str, difficulty: int, cleared: int) -> dict:
    with connect() as conn:
        run = conn.execute("SELECT id FROM runs WHERE token = ?", (token,)).fetchone()
        if run is None:
            return {"ok": False}
        conn.execute(
            "INSERT INTO rooms (run_id, skill, difficulty, cleared, created_at) VALUES (?, ?, ?, ?, ?)",
            (run["id"], skill, difficulty, 1 if cleared else 0, _now()),
        )
        if cleared:
            conn.execute(
                "UPDATE runs SET rooms_cleared = rooms_cleared + 1 WHERE id = ?",
                (run["id"],),
            )
    return {"ok": True}


def finish_run(token: str) -> dict:
    with connect() as conn:
        conn.execute(
            "UPDATE runs SET finished_at = ? WHERE token = ? AND finished_at IS NULL",
            (_now(), token),
        )
    return {"ok": True}


def board() -> dict:
    with connect() as conn:
        held = conn.execute("SELECT COUNT(*) AS n FROM runs WHERE finished_at IS NOT NULL").fetchone()["n"]
        rooms = conn.execute("SELECT COUNT(*) AS n FROM rooms WHERE cleared = 1").fetchone()["n"]
        rows = conn.execute(
            """
            SELECT token, rooms_cleared, finished_at
            FROM runs
            WHERE finished_at IS NOT NULL
            ORDER BY id DESC
            LIMIT 5
            """
        ).fetchall()
    return {
        "held": held,
        "rooms": rooms,
        "runs": [
            {"token": row["token"][:4], "rooms": row["rooms_cleared"], "when": row["finished_at"]}
            for row in rows
        ],
    }
