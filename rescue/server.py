"""Bring Them Down. The scanner runs on this PC. The people are the point."""

from __future__ import annotations

import json
import random
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PARENT = ROOT.parent
sys.path.insert(0, str(PARENT))

from engine.generator import LABELS, render_case
from engine.model import get_scanner

WEB = {
    "/": (ROOT / "web" / "index.html", "text/html; charset=utf-8"),
    "/game.css": (ROOT / "web" / "game.css", "text/css; charset=utf-8"),
    "/game.js": (ROOT / "web" / "game.js", "application/javascript; charset=utf-8"),
    "/world.js": (ROOT / "web" / "world.js", "application/javascript; charset=utf-8"),
}

# What the ceiling scanner was shown. People are in these rooms anyway.
ROOM_FRAMES = (
    ("A", "clear", "clinic"),
    ("B", "wet_road", "school"),
    ("C", "standing_water", "market"),
)


def scans() -> dict:
    scanner = get_scanner()
    rooms = []
    for name, scene, place in ROOM_FRAMES:
        frame = render_case(scene, "monsoon", 0.85, random.Random(name), place)
        pred, conf, _probs, elapsed = scanner.predict(frame)
        rooms.append(
            {
                "room": name,
                "pred": pred,
                "pred_label": LABELS[pred],
                "confidence": round(conf, 3),
                "ms": round(elapsed, 2),
            }
        )
    return {"rooms": rooms, "intel": scanner.info()}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path == "/api/health":
            info = get_scanner().info()
            self._json({"ok": True, **info})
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
        if self.path.split("?", 1)[0] != "/api/start":
            self.send_error(404)
            return
        try:
            self._json(scans())
        except Exception as exc:
            self._json({"error": str(exc), "rooms": [], "intel": {}}, status=500)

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


def serve() -> None:
    get_scanner()
    httpd = None
    port = 8755
    for port in range(8755, 8763):
        try:
            httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    if httpd is None:
        raise SystemExit("Could not open a port.")
    url = f"http://127.0.0.1:{port}"
    print(f"Bring Them Down  {url}")
    print("Leave this window open. Close it to stop the game.")
    threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    serve()
