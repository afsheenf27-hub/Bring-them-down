"""Clear the Ward. The tutor runs on this PC and picks the next city system."""

from __future__ import annotations

import json
import os
import secrets
import socket
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PARENT = ROOT.parent
sys.path.insert(0, str(PARENT))
sys.path.insert(0, str(ROOT))

from engine.tutor import get_tutor
from store import board, finish_run, init as init_db, save_room, start_run

WEB = {
    "/": (ROOT / "web" / "index.html", "text/html; charset=utf-8"),
    "/game.css": (ROOT / "web" / "game.css", "text/css; charset=utf-8"),
    "/game.js": (ROOT / "web" / "game.js", "application/javascript; charset=utf-8"),
    "/maze.js": (ROOT / "web" / "maze.js", "application/javascript; charset=utf-8"),
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path == "/api/health":
            info = get_tutor().info()
            self._json({"ok": True, **info, **board()})
            return
        if path == "/api/board":
            self._json(board())
            return
        item = WEB.get(path)
        if item is None:
            self.send_error(404)
            return
        file, content_type = item
        body = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            self._json({"error": "bad json"}, status=400)
            return
        if path == "/api/run":
            token = secrets.token_hex(4)
            self._json(start_run(token))
            return
        if path == "/api/room":
            self._json(save_room(
                str(payload.get("token") or ""),
                str(payload.get("skill") or "flood"),
                int(payload.get("difficulty") or 1),
                int(payload.get("cleared") or 0),
            ))
            return
        if path == "/api/finish":
            self._json(finish_run(str(payload.get("token") or "")))
            return
        if path != "/api/next":
            self.send_error(404)
            return
        try:
            tutor = get_tutor()
            choice = tutor.choose(
                payload.get("mastery") or [0.4, 0.4, 0.4, 0.4, 0.4],
                payload.get("attempts") or [0, 0, 0, 0, 0],
                int(payload.get("lastSkill", 0)),
                int(payload.get("lastCorrect", 1)),
                float(payload.get("speed", 0.5)),
            )
            self._json({**choice, "intel": tutor.info()})
        except Exception as exc:
            self._json({"error": str(exc), "skill": "flood", "difficulty": 1, "intel": {}}, status=500)

    def _json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args) -> None:
        if args and len(args) >= 2 and str(args[1]) not in {"200", "204"}:
            super().log_message(fmt, *args)


class ExclusiveServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self) -> None:
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def serve() -> None:
    init_db()
    get_tutor()
    hosted = "PORT" in os.environ
    if hosted:
        host = os.environ.get("HOST", "0.0.0.0")
        port = int(os.environ["PORT"])
        httpd = ThreadingHTTPServer((host, port), Handler)
    else:
        httpd = None
        port = 8781
        for port in range(8781, 8789):
            try:
                httpd = ExclusiveServer(("127.0.0.1", port), Handler)
                break
            except OSError:
                continue
        if httpd is None:
            raise SystemExit("Could not open a port.")
        host = "127.0.0.1"
    url = f"http://127.0.0.1:{port}"
    print(f"Clear the Ward  {url}")
    print("Leave this window open. Close it to stop the game.")
    if not hosted:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    serve()
