"""Local game server. The scanner never leaves this process."""

from __future__ import annotations

import json
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from engine.model import get_scanner
from engine.session import get_game, new_game

ROOT = Path(__file__).resolve().parent
WEB = {
    "/": (ROOT / "web" / "index.html", "text/html; charset=utf-8"),
    "/game.css": (ROOT / "web" / "game.css", "text/css; charset=utf-8"),
    "/game.js": (ROOT / "web" / "game.js", "application/javascript; charset=utf-8"),
    "/world.js": (ROOT / "web" / "world.js", "application/javascript; charset=utf-8"),
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path == "/api/health":
            scanner = get_scanner()
            self._json({"ok": True, **scanner.info()})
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
        try:
            payload = self._read_json()
            if path == "/api/new":
                seed = payload.get("seed")
                game = new_game(int(seed) if seed else None)
                self._json(game.public())
                return
            if path == "/api/inspect":
                game = get_game(str(payload.get("id", "")))
                self._json(game.inspect(str(payload.get("case", ""))))
                return
            if path == "/api/commit":
                game = get_game(str(payload.get("id", "")))
                crews = payload.get("crews") or []
                if not isinstance(crews, list):
                    raise ValueError("crews must be a list")
                self._json(game.commit([str(item) for item in crews]))
                return
            self.send_error(404)
        except KeyError as exc:
            self._json({"error": str(exc)}, status=404)
        except ValueError as exc:
            self._json({"error": str(exc)}, status=400)
        except Exception as exc:
            self._json({"error": str(exc)}, status=500)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        data = json.loads(raw.decode("utf-8") or "{}")
        if not isinstance(data, dict):
            raise ValueError("expected an object")
        return data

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


def serve(start_port: int = 8741) -> None:
    get_scanner()
    httpd = None
    port = start_port
    for port in range(start_port, start_port + 8):
        try:
            httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    if httpd is None:
        raise SystemExit("Could not open a local port for the game.")
    url = f"http://127.0.0.1:{port}"
    print(f"Before the Rain  {url}")
    print("Leave this window open while you play. Close it to stop the game.")
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    serve()
