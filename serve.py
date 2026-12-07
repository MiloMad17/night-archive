"""
Local preview server for Night Archive.

Same as `python3 -m http.server`, with two differences:
  * it tells the browser to check for a new version of every file each
    time, so an edited page or script never gets stuck in Arc's cache;
  * it only listens on this Mac (localhost), never on the Wi-Fi network,
    because it runs all the time as a login item.

    python3 serve.py          -> http://localhost:8123
    python3 serve.py 9000     -> another port

Always-on setup: ~/Library/LaunchAgents/com.nightarchive.server.plist
starts this file at login and restarts it if it stops.
"""
import http.server
import os
import socket
import sys
import threading

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
ROOT = os.path.dirname(os.path.abspath(__file__))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".js": "text/javascript",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class Server4(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET
    request_queue_size = 128  # many files at once (offline save) without dropped connections


class Server6(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET6
    request_queue_size = 128


if __name__ == "__main__":
    # "localhost" can mean 127.0.0.1 or ::1, so answer on both
    servers = [Server4(("127.0.0.1", PORT), NoCacheHandler)]
    try:
        servers.append(Server6(("::1", PORT), NoCacheHandler))
    except OSError:
        pass  # no IPv6 loopback: IPv4 alone is fine
    for s in servers[1:]:
        threading.Thread(target=s.serve_forever, daemon=True).start()
    print(f"Night Archive on http://localhost:{PORT}  (Ctrl+C to stop)", flush=True)
    try:
        servers[0].serve_forever()
    except KeyboardInterrupt:
        pass
