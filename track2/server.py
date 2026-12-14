"""Lantern Hall. A 3D maze. The warden runs on this PC."""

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

from engine.warden import get_warden
from store import board, init as init_db, save_clear

WEB = {
    "/": (ROOT / "web" / "index.html", "text/html; charset=utf-8"),
    "/game.css": (ROOT / "web" / "game.css", "text/css; charset=utf-8"),
    "/game.js": (ROOT / "web" / "game.js", "application/javascript; charset=utf-8"),
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path == "/api/health":
            self._json({"ok": True, **get_warden().info(), **board()})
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
            self._json({"token": secrets.token_hex(4)})
            return
        if path == "/api/clear":
            self._json(save_clear(
                str(payload.get("token") or ""),
                int(payload.get("lanterns") or 0),
                int(payload.get("won") or 0),
            ))
            return
        if path != "/api/ambush":
            self.send_error(404)
            return
        try:
            history = [int(item) for item in (payload.get("history") or [0])]
            warden = get_warden()
            choice = warden.predict(history)
            self._json({**choice, "intel": warden.info()})
        except Exception as exc:
            self._json({"error": str(exc), "hall": "northeast", "index": 1, "speed": 0.5, "probs": {}}, status=500)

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
    get_warden()
    hosted = "PORT" in os.environ
    if hosted:
        port = int(os.environ["PORT"])
        httpd = ThreadingHTTPServer((os.environ.get("HOST", "0.0.0.0"), port), Handler)
    else:
        httpd = None
        port = 8791
        for port in range(8791, 8799):
            try:
                httpd = ExclusiveServer(("127.0.0.1", port), Handler)
                break
            except OSError:
                continue
        if httpd is None:
            raise SystemExit("Could not open a port.")
    url = f"http://127.0.0.1:{port}"
    print(f"Lantern Hall  {url}")
    print("Leave this window open. Close it to stop the game.")
    if not hosted:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    serve()
