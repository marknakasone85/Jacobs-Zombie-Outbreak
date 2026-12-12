"""Locked-down web server for sharing Zombie Outbreak on a home network,
plus a tiny message relay for Wi-Fi co-op (up to 4 players).

Security choices:
  * Only the game itself is served: /index.html, /css/... and /js/...
    Everything else (hidden files, the .git backup history, settings, README,
    scripts) answers "404 Not Found", and folders are never listed.
    Addresses are decoded once and anything still encoded after that (like
    %252e%252e, a hidden ".." that a second decoding would reveal) is refused.
  * Only answers when the browser used an IP address or a home-network name
    (localhost, *.local, ...), so a website can't reach the game by pointing its
    own name at this computer ("DNS rebinding").
  * Files are read-only: nothing anyone sends is ever written to disk.
  * Co-op relay (/net/...):
      - only the person sitting at THIS computer can host a game (localhost only)
      - joining needs the 4-digit code shown on the host's screen; after too many
        wrong codes a device is locked out for a minute, and after WRONG_CODE_BUDGET
        wrong codes from all devices together, joining closes until the host starts
        a new game (with a new code), so the code can't be guessed from many addresses
      - every request needs a secret per-player token; messages are small (guests'
        even smaller), limited per second, kept only in memory and simply passed
        between players
  * Connections that go quiet are dropped, and each device may only keep a few
    open, so nobody on the network can freeze the sharing window.
      - requests must carry an "X-Zombie" header, so other web pages a player
        happens to have open cannot talk to the game
  * Stops by itself after a few hours so it is never left running by accident.

Usage:  python3 tools/share_server.py [--port 8030] [--hours 3] [--local]
        (--local = only this computer can connect, for testing)
(Ported from Part 1, Jacob's Zombie Survival, with its security fixes. start() is kept so a double-click host app
can run this same server later, with ROOT set to the game files packed inside it.)
"""
import argparse
import collections
import http.server
import ipaddress
import json
import os
import posixpath
import secrets
import socket
import sys
import threading
import time
import urllib.parse
try:
    import resource         # macOS and Linux: see more_open_files()
except ImportError:         # Windows has no such limit to raise
    resource = None

ROOT = os.path.realpath(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # the host app changes it
# Each kind of game file, named here instead of asking the computer: Windows takes the answer from its
# settings, which other programs sometimes change (a .js file as "text/plain" would stop the game from loading).
FILE_TYPES = {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2",
              ".txt": "text/plain", "": "application/octet-stream"}
ALLOWED_PREFIXES = ("/css/", "/js/")
HOME_NAMES = (".localhost", ".local", ".lan", ".home", ".home.arpa")   # names only a home network uses
MAX_BODY = 256 * 1024       # biggest message accepted (bytes): the host's game updates
GUEST_MAX_BODY = 8 * 1024   # ...and from any other device (a guest's button presses are well under 2 KB)
GUEST_RATE = 60             # messages a second a guest may send (they send about 20)...
GUEST_BURST = 120           # ...with this many in a quick burst
MAX_PLAYERS = 4             # host + 3 guests
WRONG_CODE_LIMIT = 8        # wrong join codes before a lockout
LOCKOUT_SECONDS = 60
WRONG_CODE_BUDGET = 100     # wrong codes from all devices together before joining closes (1% of the codes)
IDLE_TIMEOUT = 20           # seconds a connection may sit without sending or receiving anything
MAX_CONNS_PER_DEVICE = 24   # open connections one device may keep (a browser uses about 7)
LOOPBACK = ("127.0.0.1", "::1")
GONE_AFTER = 20             # seconds without a connection before a player counts as gone
HOST_GONE_AFTER = 30        # ...and before the host's game is closed

LOCK = threading.Lock()
ROOM = None                 # the one co-op game this computer can host
FAILS = {}                  # ip -> [wrong attempts, locked until, last attempt]
TOTAL_FAILS = 0             # wrong codes from every device since the host started this game
CONNS = collections.Counter()   # ip -> open connections
CONN_LOCK = threading.Lock()
OPEN = {}                   # connection -> ip, for the ones we accepted
ADDRESS = ""                # http://<wifi ip>:<port>, shown to the host


def allowed(path):
    if path == "/index.html":
        return True
    if not path.startswith(ALLOWED_PREFIXES):
        return False
    # no hidden files or folders anywhere in the path
    return not any(part.startswith(".") for part in path.split("/") if part)


def game_file(raw_path):
    """The file on disk for a web address, or None if it isn't one of the game's files."""
    path = posixpath.normpath(urllib.parse.unquote(raw_path))  # collapses any "../"
    if path in ("/", "."):
        path = "/index.html"
    # Decode only once. Anything still encoded is a trick address, like %252e%252e for "..".
    # No game file has a ":" either (on Windows it could name another drive or a hidden part of a file).
    if any(ch in path for ch in "%\\\0:") or not allowed(path):
        return None, None
    full = os.path.realpath(os.path.join(ROOT, *[p for p in path.split("/") if p]))
    if not full.startswith(ROOT + os.sep) or not os.path.isfile(full):
        return None, None
    return path, full


def host_ok(host):
    """True if the browser reached us by an IP address or a home-network name."""
    host = (host or "").strip().lower()
    if host.startswith("["):                      # IPv6, like [::1]:8030
        name = host[1:host.find("]")] if "]" in host else ""
    else:
        name = host.rsplit(":", 1)[0]
    if not name:
        return False
    if name == "localhost" or name.endswith(HOME_NAMES):
        return True
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


# ---------------------------------------------------------------- co-op relay
class Client:
    def __init__(self, pid, ip):
        self.id = pid
        self.ip = ip
        self.token = secrets.token_urlsafe(18)
        self.queue = collections.deque(maxlen=400)  # a slow player just misses old updates
        self.cond = threading.Condition(LOCK)
        self.streams = 0
        self.stream_gen = 0   # only the newest connection may take messages (an old one may be dead)
        self.last_seen = time.time()
        self.gone = False
        self.allowance, self.allow_t = GUEST_BURST, time.time()   # messages it may still send (GUEST_RATE)

    def may_send(self):  # caller holds LOCK
        now = time.time()
        self.allowance = min(GUEST_BURST, self.allowance + (now - self.allow_t) * GUEST_RATE)
        self.allow_t = now
        if self.allowance < 1:
            return False
        self.allowance -= 1
        return True

    def deliver(self, text):  # caller holds LOCK
        self.queue.append(text)
        self.cond.notify_all()


class Room:
    def __init__(self, code=None):
        self.code = code or f"{secrets.randbelow(10000):04d}"
        self.host = Client(0, "127.0.0.1")
        self.guests = {}  # id -> Client

    def by_token(self, token):
        if not isinstance(token, str) or not token or not token.isascii():
            return None
        if secrets.compare_digest(token, self.host.token):
            return self.host
        for g in self.guests.values():
            if secrets.compare_digest(token, g.token):
                return g
        return None

    def everyone(self):
        return [self.host] + list(self.guests.values())


def pack(sender, m):
    return json.dumps({"from": sender, "m": m}, separators=(",", ":"))


def close_room_locked(reason, rehost=False):
    global ROOM
    if not ROOM:
        return
    for c in ROOM.everyone():
        if c is not ROOM.host:
            # rehost = the host is reconnecting with the same code: players rejoin automatically
            c.deliver(pack("server", {"t": "hostLeft", "reason": reason, "rehost": rehost}))
        c.gone = True
        c.cond.notify_all()
    ROOM = None


def remove_guest_locked(g):
    g.gone = True
    g.cond.notify_all()
    if ROOM and ROOM.guests.get(g.id) is g:
        del ROOM.guests[g.id]
        ROOM.host.deliver(pack("server", {"t": "left", "id": g.id}))
        print(f"  Player {g.id + 1} left the game.")
        sys.stdout.flush()


def janitor():
    while True:
        time.sleep(2)
        now = time.time()
        with LOCK:
            if not ROOM:
                continue
            for g in list(ROOM.guests.values()):
                if g.streams == 0 and now - g.last_seen > GONE_AFTER:
                    remove_guest_locked(g)
            h = ROOM.host
            if h.streams == 0 and now - h.last_seen > HOST_GONE_AFTER:
                close_room_locked("The host closed the game.")


class GameOnlyHandler(http.server.SimpleHTTPRequestHandler):
    server_version = "ZombieOutbreak"
    sys_version = ""
    extensions_map = FILE_TYPES
    timeout = IDLE_TIMEOUT   # a connection that goes quiet is dropped (the event stream sends a ping every 10 s)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # ---------- static files (whitelisted, read-only) ----------
    def send_head(self):
        path, full = game_file(urllib.parse.urlsplit(self.path).path)
        if not path or self.translate_path(path) != full:
            self.send_error(404, "Not Found")
            return None
        self.path = path
        return super().send_head()

    def list_directory(self, path):  # never show folder contents
        self.send_error(404, "Not Found")
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")  # players always get the newest version
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # keep the window quiet

    # ---------- helpers ----------
    def json_reply(self, code, obj=None):
        body = json.dumps(obj if obj is not None else {}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def query(self):
        return urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)

    def token_client(self):
        token = (self.query().get("token") or [""])[0]
        return ROOM.by_token(token) if ROOM else None

    def wrong_address(self):
        if host_ok(self.headers.get("Host")):
            return False
        self.send_error(403, "Open the game with the address shown in the sharing window")
        return True

    # ---------- relay endpoints ----------
    def do_GET(self):
        if self.wrong_address():
            return
        if urllib.parse.urlsplit(self.path).path == "/net/events":
            return self.events()
        return super().do_GET()

    def do_HEAD(self):
        if self.wrong_address():
            return
        return super().do_HEAD()

    def do_POST(self):
        if self.wrong_address():
            return
        path = urllib.parse.urlsplit(self.path).path
        # A refused message's body is never read, so close the connection: the next request can't get mixed up with it.
        if not path.startswith("/net/"):
            self.close_connection = True
            return self.json_reply(405, {"error": "Not allowed"})
        if self.headers.get("X-Zombie") != "1":
            self.close_connection = True
            return self.json_reply(403, {"error": "Not allowed"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            self.close_connection = True
            return self.json_reply(400, {"error": "Bad request"})
        # Only the host's own computer sends big messages (the game updates). A negative length
        # used to mean "read until they stop sending", with no limit at all.
        limit = MAX_BODY if self.client_address[0] in LOOPBACK else GUEST_MAX_BODY
        if length < 0 or length > limit:
            self.close_connection = True
            return self.json_reply(413, {"error": "Message too big"})
        try:
            data = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, RecursionError):   # RecursionError: JSON nested thousands of levels deep
            return self.json_reply(400, {"error": "Bad request"})
        if not isinstance(data, dict):
            return self.json_reply(400, {"error": "Bad request"})

        routes = {"/net/host": self.net_host, "/net/join": self.net_join,
                  "/net/send": self.net_send, "/net/leave": self.net_leave}
        handler = routes.get(path)
        if not handler:
            return self.json_reply(404, {"error": "Not found"})
        return handler(data)

    def net_host(self, data):
        global ROOM, TOTAL_FAILS
        if self.client_address[0] not in ("127.0.0.1", "::1"):
            return self.json_reply(403, {"error": "Only the computer running the game can host."})
        # The host may ask for its previous code back (after a lost connection or a
        # restarted sharing window) so everyone can rejoin without a new code.
        want = str(data.get("code", ""))
        reuse = want if len(want) == 4 and want.isdigit() else None
        automatic = bool(data.get("rehost"))
        with LOCK:
            if automatic and ROOM and ROOM.code != reuse:
                # A window reconnecting by itself must never take over a game that another
                # window started since. (Two host windows used to keep stealing the game from
                # each other, which kicked everyone out every few seconds.)
                return self.json_reply(409, {"error": "Another window on this computer is hosting the Wi-Fi game now.", "taken": True})
            rehost = bool(reuse and ROOM and ROOM.code == reuse)
            if not rehost:
                TOTAL_FAILS = 0   # a new game has a new code, so guessing starts again from nothing
            if ROOM and not rehost:
                # The person pressed HOST A GAME in a new window: the old window is told to stop.
                ROOM.host.deliver(pack("server", {"t": "replaced"}))
            close_room_locked("The host is reconnecting..." if rehost else "The host started a new game. Ask for the new code.", rehost)
            ROOM = Room(reuse if automatic else None)
            room = ROOM
        print(f"  Wi-Fi game {'re-opened' if rehost else 'started'}. Join code: {room.code}")
        sys.stdout.flush()
        return self.json_reply(200, {"id": 0, "token": room.host.token, "code": room.code, "address": ADDRESS})

    def net_join(self, data):
        global TOTAL_FAILS
        ip = self.client_address[0]
        now = time.time()
        with LOCK:
            if len(FAILS) > 500:   # forget devices that stopped trying long ago
                for k in [k for k, f in FAILS.items() if f[1] < now and now - f[2] > 600]:
                    del FAILS[k]
            fails = FAILS.get(ip, [0, 0, now])
            if fails[1] > now:
                return self.json_reply(429, {"error": "Too many wrong codes. Wait a minute and try again."})
            if not ROOM:
                return self.json_reply(409, {"error": "No Wi-Fi game is being hosted right now."})
            if TOTAL_FAILS >= WRONG_CODE_BUDGET:
                return self.json_reply(429, {"error": "Too many wrong codes on this network. The host can press HOST A GAME again for a new code."})
            if not secrets.compare_digest(str(data.get("code", "")).encode(), ROOM.code.encode()):
                fails[0] += 1
                fails[2] = now
                if fails[0] >= WRONG_CODE_LIMIT:
                    fails = [0, now + LOCKOUT_SECONDS, now]
                FAILS[ip] = fails
                TOTAL_FAILS += 1
                if TOTAL_FAILS == WRONG_CODE_BUDGET:
                    ROOM.host.deliver(pack("server", {"t": "codeLocked"}))
                    print("  Too many wrong join codes: joining is closed. Press HOST A GAME again for a new code.")
                    sys.stdout.flush()
                return self.json_reply(403, {"error": "That code is not right. Check the host's screen."})
            FAILS.pop(ip, None)
            free = [i for i in range(1, MAX_PLAYERS) if i not in ROOM.guests]
            if not free:
                return self.json_reply(409, {"error": "The game is full (4 players)."})
            g = Client(free[0], ip)
            ROOM.guests[g.id] = g
            ROOM.host.deliver(pack("server", {"t": "joined", "id": g.id}))
        print(f"  Player {g.id + 1} joined the game (device {ip}).")
        sys.stdout.flush()
        return self.json_reply(200, {"id": g.id, "token": g.token})

    def net_send(self, data):
        with LOCK:
            c = self.token_client()
            if not c or c.gone:
                return self.json_reply(403, {"error": "Not in this game."})
            if c is not ROOM.host and not c.may_send():
                return self.json_reply(429, {"error": "Too many messages."})
            c.last_seen = time.time()
            text = pack(c.id, data.get("m"))
            if c is ROOM.host:
                to = data.get("to", "all")
                targets = list(ROOM.guests.values()) if to == "all" else [ROOM.guests.get(to)]
                for g in targets:
                    if g:
                        g.deliver(text)
            else:
                ROOM.host.deliver(text)  # guests can only talk to the host
        self.send_response(204)
        self.end_headers()

    def net_leave(self, data):
        with LOCK:
            c = self.token_client()
            if c is not None:
                if c is ROOM.host:
                    close_room_locked("The host ended the game.")
                else:
                    remove_guest_locked(c)
        self.send_response(204)
        self.end_headers()

    def events(self):
        """Server-Sent Events stream: pushes messages to one player."""
        with LOCK:
            c = self.token_client()
            if not c or c.gone:
                c = None
            else:
                c.streams += 1
                # A player who reconnects gets a new stream. The old one stops right away instead of
                # taking messages and writing them into a connection that is probably dead.
                c.stream_gen += 1
                gen = c.stream_gen
                c.cond.notify_all()
        if c is None:
            return self.json_reply(403, {"error": "Not in this game."})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        try:
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
            while True:
                with LOCK:
                    if c.stream_gen != gen:
                        break
                    if not c.queue and not c.gone:
                        c.cond.wait(timeout=10)
                    if c.stream_gen != gen:
                        break
                    items = list(c.queue)
                    c.queue.clear()
                    c.last_seen = time.time()
                    gone = c.gone
                # The ping is a real message (comments are invisible to the page), so a quiet game
                # never looks like a lost connection.
                chunk = "".join(f"data: {t}\n\n" for t in items) if items else 'data: {"from":"server","m":{"t":"ping"}}\n\n'
                self.wfile.write(chunk.encode())
                self.wfile.flush()
                if gone:
                    break
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with LOCK:
                c.streams -= 1
                c.last_seen = time.time()


class ShareServer(http.server.ThreadingHTTPServer):
    """Each device may keep only MAX_CONNS_PER_DEVICE connections open (this computer: any number),
    so a device on the network can't use up every connection and freeze the game."""
    daemon_threads = True
    # On Windows "reuse the address" would let a second program open the same port and take over
    # connections: there, ask for the port all to ourselves instead.
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def verify_request(self, request, client_address):
        ip = client_address[0]
        with CONN_LOCK:
            if ip not in LOOPBACK and CONNS[ip] >= MAX_CONNS_PER_DEVICE:
                return False
            CONNS[ip] += 1
            OPEN[request] = ip
        return True

    def shutdown_request(self, request):
        with CONN_LOCK:
            ip = OPEN.pop(request, None)
            if ip is not None:
                CONNS[ip] -= 1
                if CONNS[ip] <= 0:
                    del CONNS[ip]
        super().shutdown_request(request)


def more_open_files():
    """macOS lets a program have only 256 files and connections open by default: allow more."""
    if resource is None:
        return
    try:
        soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
        want = 4096 if hard == resource.RLIM_INFINITY else min(4096, hard)
        if soft < want:
            resource.setrlimit(resource.RLIMIT_NOFILE, (want, hard))
    except (ValueError, OSError):
        pass


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # no traffic is sent; just picks the Wi-Fi address
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


def start(port=8030, hours=3, local=False):
    """Start sharing: the server, the clean-up helper and the switch-off timer. Returns (server, Wi-Fi address
    or None); the caller then runs server.serve_forever(). OSError if the port is busy.
    Used by main() and by the Wi-Fi host app (tools/host_app.py)."""
    global ADDRESS
    more_open_files()
    server = ShareServer(("127.0.0.1" if local else "0.0.0.0", port), GameOnlyHandler)
    ip = None if local else lan_ip()
    ADDRESS = f"http://{ip}:{port}" if ip else f"http://localhost:{port}"
    threading.Thread(target=janitor, daemon=True).start()
    timer = threading.Timer(hours * 3600, server.shutdown)
    timer.daemon = True
    timer.start()
    return server, ip


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8030)
    ap.add_argument("--hours", type=float, default=3)
    ap.add_argument("--local", action="store_true")
    args = ap.parse_args()

    try:
        server, ip = start(args.port, args.hours, args.local)
    except OSError:
        print(f"\n  Port {args.port} is busy. Is the game already being shared in another window?\n")
        sys.exit(1)

    print("\n  Zombie Outbreak is now shared on your home network!\n")
    if ip:
        print("  On another computer or tablet on the same Wi-Fi, open this in a web browser:\n")
        print(f"      {ADDRESS}\n")
    print(f"  On this computer:  http://localhost:{args.port}")
    print("  (To host a Wi-Fi game, open that address on THIS computer: WI-FI -> HOST A GAME.)\n")
    print("  Only the game files are shared, read-only.")
    print(f"  Sharing stops automatically after {args.hours:g} hours.")
    print("  Close this window (or press Ctrl+C) to stop sharing now.\n")
    sys.stdout.flush()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        print("\n  Sharing stopped.\n")


if __name__ == "__main__":
    main()
