"""Public web entry for hosts that only run a WSGI app, such as PythonAnywhere.

The local game still starts with mind-maze/server.py. This file is the same
game, served the way a free PythonAnywhere account requires.
"""

from __future__ import annotations

import json
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "mind-maze"))

from engine.tutor import get_tutor
from store import board, finish_run, init as init_db, save_room, start_run

WEB = ROOT / "mind-maze" / "web"
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/game.css": ("game.css", "text/css; charset=utf-8"),
    "/game.js": ("game.js", "application/javascript; charset=utf-8"),
    "/maze.js": ("maze.js", "application/javascript; charset=utf-8"),
}

init_db()


def _json(payload: dict, status: str = "200 OK") -> tuple[str, list[tuple[str, str]], bytes]:
    body = json.dumps(payload).encode("utf-8")
    headers = [
        ("Content-Type", "application/json"),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
    ]
    return status, headers, body


def _file(name: str, content_type: str) -> tuple[str, list[tuple[str, str]], bytes]:
    body = (WEB / name).read_bytes()
    headers = [
        ("Content-Type", content_type),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
    ]
    return "200 OK", headers, body


def application(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    path = (environ.get("PATH_INFO") or "/").split("?", 1)[0]
    if method == "GET" and path == "/favicon.ico":
        start_response("204 No Content", [("Content-Length", "0")])
        return [b""]
    if method == "GET" and path == "/api/health":
        status, headers, body = _json({"ok": True, **get_tutor().info(), **board()})
    elif method == "GET" and path == "/api/board":
        status, headers, body = _json(board())
    elif method == "GET" and path in FILES:
        name, content_type = FILES[path]
        status, headers, body = _file(name, content_type)
    elif method == "POST":
        length = int(environ.get("CONTENT_LENGTH") or 0)
        raw = environ["wsgi.input"].read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            status, headers, body = _json({"error": "bad json"}, "400 Bad Request")
        else:
            status, headers, body = _post(path, payload)
    else:
        status, headers, body = _json({"error": "not found"}, "404 Not Found")
    start_response(status, headers)
    return [body]


def _post(path: str, payload: dict) -> tuple[str, list[tuple[str, str]], bytes]:
    if path == "/api/run":
        return _json(start_run(secrets.token_hex(4)))
    if path == "/api/room":
        return _json(save_room(
            str(payload.get("token") or ""),
            str(payload.get("skill") or "flood"),
            int(payload.get("difficulty") or 1),
            int(payload.get("cleared") or 0),
        ))
    if path == "/api/finish":
        return _json(finish_run(str(payload.get("token") or "")))
    if path != "/api/next":
        return _json({"error": "not found"}, "404 Not Found")
    try:
        tutor = get_tutor()
        choice = tutor.choose(
            payload.get("mastery") or [0.4, 0.4, 0.4, 0.4, 0.4],
            payload.get("attempts") or [0, 0, 0, 0, 0],
            int(payload.get("lastSkill", 0)),
            int(payload.get("lastCorrect", 1)),
            float(payload.get("speed", 0.5)),
        )
        return _json({**choice, "intel": tutor.info()})
    except Exception as exc:
        return _json({"error": str(exc), "skill": "flood", "difficulty": 1, "intel": {}}, "500 Internal Server Error")
