#!/usr/bin/env python3
"""Jacob's Zombie Outbreak: the Wi-Fi host app.

A small window that shares the game on your home Wi-Fi, so nobody has to type commands in a terminal.
Double-click the app, press PLAY, then WI-FI -> HOST A GAME in the game. Friends on the same Wi-Fi open the
address the window shows. It runs the same locked-down share server as share-on-network.command
(tools/share_server.py): only the game files, only this computer can host, joining needs the 4-digit code,
and it switches off by itself after 3 hours. Closing the window stops it.

tools/build_host_app.py packs it into an app for Mac, Windows and Linux. GitHub's build machines do that for
every release (.github/workflows/host-app.yml). To try it from this folder:

    python3 tools/host_app.py
    python3 tools/host_app.py --test 30 --report out.json   # for the build machines: no browser, closes after 30 s
"""
import argparse
import json
import os
import queue
import re
import sys
import threading
import time
import urllib.request
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import share_server as S  # noqa: E402

PORTS = range(8030, 8040)   # 8030 first, like share-on-network.command
HOURS = 3
LOG = queue.Queue()         # what the server prints ("Player 2 joined the game.") goes to the window

BG, PANEL, INK, DIM, GREEN, YELLOW, RED = "#1c1238", "#2a1d52", "#ffffff", "#b3a9d6", "#7CFC4A", "#FFD23F", "#ff6b6b"


def game_folder():
    """index.html, css/ and js/: packed inside the app, or one folder up when run from the game's folder."""
    if getattr(sys, "frozen", False):
        return os.path.join(sys._MEIPASS, "game")
    return os.path.dirname(HERE)


def game_version(root):
    try:
        with open(os.path.join(root, "js", "util.js"), encoding="utf-8") as f:
            m = re.search(r"const VERSION = '([0-9.]+)'", f.read())
        return m.group(1) if m else ""
    except OSError:
        return ""


class ToWindow:
    """Stands in for the console: the app has none (and on Windows print() would have nowhere to go)."""
    def write(self, s):
        for line in s.splitlines():
            if line.strip():
                LOG.put(line.strip())
        return len(s)

    def flush(self):
        pass


def ours(port):
    """True if this game is already being shared on that port (by another window of the app, or the .command)."""
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{port}/index.html", headers={"Host": f"localhost:{port}"})
        with urllib.request.urlopen(req, timeout=2) as r:
            return r.headers.get("Server", "").startswith("ZombieOutbreak")
    except Exception:
        return False


def share(first_port=None, local=False):
    """Start the share server on the first free port. Returns (server, Wi-Fi address or None, port, already)."""
    for port in ([first_port] if first_port else PORTS):
        try:
            server, ip = S.start(port, HOURS, local)
            return server, ip, port, False
        except OSError:
            if ours(port):   # it's already shared: don't start a second copy, just use that one
                return None, S.lan_ip(), port, True
    return None, None, None, False


def run_window(server, ip, port, already, version, test):
    import tkinter as tk
    from tkinter import font as tkfont

    if sys.platform == "win32":   # sharp text on high-resolution Windows screens
        try:
            import ctypes
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            pass

    try:
        root = tk.Tk()
    except tk.TclError as e:   # no screen to show a window on (a Linux computer without a desktop)
        raise ImportError(str(e))
    root.title("Zombie Outbreak")
    root.configure(bg=BG, padx=26, pady=20)
    root.resizable(False, False)
    family = tkfont.nametofont("TkDefaultFont").actual("family")
    big = sys.platform == "darwin"   # Mac points are smaller
    F = lambda size, bold=False: (family, size + (3 if big else 0), "bold" if bold else "normal")
    local = f"http://localhost:{port}/" if port else ""
    friends = f"http://{ip}:{port}" if ip and port else ""

    def label(text, size=11, color=INK, bold=False, **kw):
        w = tk.Label(root, text=text, font=F(size, bold), fg=color, bg=BG, justify="left", anchor="w", **kw)
        w.pack(fill="x", anchor="w")
        return w

    def button(parent, text, cmd, color=GREEN, ink="#10220a", size=13):
        # A label that works like a button: Mac buttons ignore colours.
        b = tk.Label(parent, text=text, font=F(size, True), fg=ink, bg=color, padx=16, pady=8, cursor="hand2")
        b.bind("<Button-1>", lambda e: cmd())
        b.bind("<Enter>", lambda e: b.configure(bg=shade(color)))
        b.bind("<Leave>", lambda e: b.configure(bg=color))
        return b

    def shade(hex_col):
        n = int(hex_col[1:], 16)
        return "#%02x%02x%02x" % tuple(min(255, int(((n >> s) & 255) * 1.15) + 8) for s in (16, 8, 0))

    def gap(h=10):
        tk.Frame(root, height=h, bg=BG).pack()

    def play():
        if local:
            webbrowser.open(local)

    def copy():
        root.clipboard_clear()
        root.clipboard_append(friends)
        copy_btn.configure(text="COPIED!")
        root.after(1500, lambda: copy_btn.configure(text="COPY"))

    stopping = threading.Event()

    def stop():
        if server and not stopping.is_set():
            stopping.set()
            threading.Thread(target=server.shutdown, daemon=True).start()
        root.after(150, root.destroy)

    label("ZOMBIE OUTBREAK", 22, GREEN, True)
    label(f"Jacob's game  ·  Wi-Fi host  ·  version {version}" if version else "Jacob's game  ·  Wi-Fi host", 10, DIM)
    gap(12)
    if not port:
        status = label("Can't share the game: ports 8030 to 8039 are all in use by other programs.", 12, RED, True)
    elif already:
        status = label("●  The game is already being shared (in another window).", 12, GREEN, True)
    else:
        status = label("●  Sharing the game on your home Wi-Fi", 12, GREEN, True)
    gap(12)

    if port:
        row = tk.Frame(root, bg=BG)
        row.pack(fill="x", anchor="w")
        button(row, "▶  PLAY ON THIS COMPUTER", play, size=14).pack(side="left")
        gap(6)
        label("To play together: in the game press WI-FI, then HOST A GAME.", 11, INK)
        gap(16)
        box = tk.Frame(root, bg=PANEL, padx=16, pady=12)
        box.pack(fill="x")
        if friends:
            tk.Label(box, text="Friends on the same Wi-Fi open this in their web browser:", font=F(11), fg=INK, bg=PANEL,
                     anchor="w").pack(fill="x")
            line = tk.Frame(box, bg=PANEL, pady=6)
            line.pack(fill="x")
            addr = tk.Entry(line, font=F(17, True), fg=YELLOW, bg=PANEL, readonlybackground=PANEL, relief="flat",
                            highlightthickness=0, width=24, justify="left")
            addr.insert(0, friends)
            addr.configure(state="readonly")
            addr.pack(side="left")
            copy_btn = button(line, "COPY", copy, color=YELLOW, ink="#2a1d00", size=10)
            copy_btn.pack(side="left", padx=(8, 0))
            tk.Label(box, text="...then type the 4-digit code that the game shows you.", font=F(11), fg=DIM, bg=PANEL,
                     anchor="w").pack(fill="x")
        else:
            tk.Label(box, text="No Wi-Fi network found, so friends can't join right now.\n"
                     "You can still play on this computer.", font=F(11), fg=YELLOW, bg=PANEL, justify="left",
                     anchor="w").pack(fill="x")
    gap(10)
    news = label("", 10, DIM)   # the latest from the server: who joined, who left
    gap(6)
    bottom = tk.Frame(root, bg=BG)
    bottom.pack(fill="x")
    ends = time.localtime(time.time() + HOURS * 3600)
    when = time.strftime("%I:%M %p", ends).lstrip("0")
    tk.Label(bottom, text=f"Stops by itself at {when}.\nClosing this window stops it now." if server else
             "Closing this window doesn't stop the other one.", font=F(10), fg=DIM, bg=BG, justify="left",
             anchor="w").pack(side="left")
    button(bottom, "STOP SHARING" if server else "CLOSE", stop, color="#5b4a8a", ink=INK, size=11).pack(side="right")
    gap(8)
    label("Only use it on your own home Wi-Fi (not in cafes, hotels or airports).", 9, DIM)

    def poll():
        lines = []
        while not LOG.empty():
            lines.append(LOG.get())
        lines = [l for l in lines if not l.startswith("Wi-Fi game re-opened")]
        if lines:
            news.configure(text=lines[-1])
        if server and stopping.is_set() is False and not serving.is_alive():
            status.configure(text="■  Sharing has stopped (3 hours are up). Open the app again to share again.", fg=RED)
            stopping.set()
        root.after(300, poll)

    root.protocol("WM_DELETE_WINDOW", stop)
    if sys.platform == "darwin":
        root.createcommand("tk::mac::Quit", stop)   # Cmd+Q and Quit in the Dock
    serving = threading.Thread(target=server.serve_forever, daemon=True) if server else None
    if serving:
        serving.start()
    else:
        serving = threading.Thread(target=lambda: None)
        serving.start()
    root.after(300, poll)
    if test:
        root.after(int(test["seconds"] * 1000), stop)
        root.after(500, lambda: test["write"]({"window": True, "port": port, "address": friends}))
    elif port:
        root.after(600, play)
    root.lift()
    root.attributes("-topmost", True)
    root.after(800, lambda: root.attributes("-topmost", False))
    root.mainloop()
    if server:
        stopping.set()
        if serving.is_alive():
            server.shutdown()
        server.server_close()


def run_console(server, ip, port, already, test):
    """No window toolkit (some Linux computers): print the same things instead."""
    sys.stdout = sys.__stdout__ or sys.stdout
    if not port:
        print("\n  Can't share the game: ports 8030 to 8039 are all in use.\n")
        return
    print(f"\n  Zombie Outbreak {'is already shared' if already else 'is now shared on your home Wi-Fi'}!")
    print(f"  On this computer: http://localhost:{port}   (WI-FI -> HOST A GAME)")
    if ip:
        print(f"  Friends on the same Wi-Fi open: http://{ip}:{port}")
    print("  Close this window or press Ctrl+C to stop.\n")
    if test:
        test["write"]({"window": False, "port": port})
        threading.Timer(test["seconds"], server.shutdown).start()
    elif port:
        webbrowser.open(f"http://localhost:{port}/")
    if server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()


def main():
    ap = argparse.ArgumentParser(description="Share Zombie Outbreak on your home Wi-Fi.")
    ap.add_argument("--port", type=int, help="use this port (normally the first free one from 8030)")
    ap.add_argument("--test", type=float, help="build-machine test: no browser, close after this many seconds")
    ap.add_argument("--report", help="with --test: write what happened to this file")
    ap.add_argument("--console", action="store_true", help="no window, print instead")
    ap.add_argument("--local", action="store_true", help="for tests: only this computer can connect")
    args, _ = ap.parse_known_args()   # macOS may add its own arguments

    if getattr(sys, "frozen", False) and sys.platform.startswith("linux"):
        # The app's own libraries must not leak into the web browser it opens.
        orig = os.environ.get("LD_LIBRARY_PATH_ORIG")
        if orig is None:
            os.environ.pop("LD_LIBRARY_PATH", None)
        else:
            os.environ["LD_LIBRARY_PATH"] = orig

    S.ROOT = os.path.realpath(game_folder())
    version = game_version(S.ROOT)
    test = None
    if args.test:
        def write(info):
            if args.report:
                with open(args.report, "w", encoding="utf-8") as f:
                    json.dump(dict(info, version=version, root_ok=os.path.isfile(os.path.join(S.ROOT, "index.html"))), f)
        test = {"seconds": args.test, "write": write}

    if not args.console:
        sys.stdout = sys.stderr = ToWindow()
    server, ip, port, already = share(args.port, args.local)
    if not args.console:
        try:
            run_window(server, ip, port, already, version, test)
            return
        except ImportError:
            pass                      # no tkinter: fall through to the console
    run_console(server, ip, port, already, test)


if __name__ == "__main__":
    main()
