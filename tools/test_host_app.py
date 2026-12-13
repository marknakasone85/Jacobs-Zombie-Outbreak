#!/usr/bin/env python3
"""Test a packed Wi-Fi host app the way a family gets it: unpack the download, start the app, then check that it
shares the game (and only the game), that hosting works, and that it closes cleanly. GitHub's build machines run
this on Mac, Windows and Linux (.github/workflows/host-app.yml); on Linux it needs a pretend screen (xvfb-run).

    python3 tools/test_host_app.py dist/host/Zombie-Outbreak-<version>-<Mac|Windows|Linux>.<zip|tar.gz>
"""
import http.client
import json
import os
import pathlib
import subprocess
import sys
import tarfile
import tempfile
import time
import zipfile

PORT = 8837
SECONDS = 25
FAILS = []


def check(name, ok, info=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  ({info})" if info else ""))
    if not ok:
        FAILS.append(name)


def unpack(archive, into):
    if archive.name.endswith(".tar.gz"):
        with tarfile.open(archive) as t:
            t.extractall(into, filter="tar")
    elif sys.platform == "darwin":   # like double-clicking it in Finder
        subprocess.run(["ditto", "-x", "-k", str(archive), str(into)], check=True)
    else:
        with zipfile.ZipFile(archive) as z:
            z.extractall(into)
    top = into / "Zombie Outbreak"
    if sys.platform == "darwin":
        return top / "Zombie Outbreak.app" / "Contents" / "MacOS" / "Zombie Outbreak"
    return top / ("Zombie Outbreak.exe" if sys.platform == "win32" else "Zombie Outbreak")


def get(path, host=f"localhost:{PORT}", method="GET", headers=None):
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=5)
    c.putrequest(method, path, skip_host=True)
    c.putheader("Host", host)
    for k, v in (headers or {}).items():
        c.putheader(k, v)
    c.putheader("Content-Length", "0")
    c.endheaders()
    r = c.getresponse()
    out = r.status, r.getheader("Content-Type", ""), r.read()
    c.close()
    return out


def main():
    archive = pathlib.Path(sys.argv[1]).resolve()
    tmp = pathlib.Path(tempfile.mkdtemp())
    program = unpack(archive, tmp)
    check("the download holds the app", program.is_file(), str(program.relative_to(tmp)))
    check("and a READ ME FIRST", (tmp / "Zombie Outbreak" / "READ ME FIRST.txt").is_file())
    report = tmp / "report.json"
    proc = subprocess.Popen([str(program), "--test", str(SECONDS), "--port", str(PORT), "--report", str(report)])
    up = False
    for _ in range(120):
        try:
            up = get("/")[0] == 200
            break
        except OSError:
            time.sleep(0.5)
    check("the app starts sharing", up)
    if up:
        st, ct, body = get("/")
        check("index.html", st == 200 and ct.startswith("text/html") and b"js/game.js" in body, ct)
        st, ct, _ = get("/js/game.js")
        check("a game script, as JavaScript", st == 200 and ct.startswith("text/javascript"), f"{st} {ct}")
        st, ct, _ = get("/css/style.css")
        check("the stylesheet, as CSS", st == 200 and ct.startswith("text/css"), f"{st} {ct}")
        for bad in ["/LICENSE", "/js/../LICENSE", "/js/%2e%2e/LICENSE", "/js/%252e%252e/LICENSE", "/js/game.js::$DATA",
                    "/js/C:/Windows/win.ini", "/js/..%5c..%5cLICENSE", "/.git/config", "/tools/share_server.py",
                    "/js/", "/css/fonts/"]:
            st = get(bad)[0]
            check(f"refuses {bad}", st == 404, str(st))
        check("refuses a website's name (DNS rebinding)", get("/", host="evil.example")[0] != 200)
        st, _, body = get("/net/host", method="POST", headers={"X-Zombie": "1", "Content-Type": "application/json"})
        try:
            code = json.loads(body).get("code", "")
        except ValueError:
            code = ""
        check("this computer can host a Wi-Fi game", st == 200 and len(str(code)) == 4, str(st))
    try:
        rc = proc.wait(timeout=SECONDS + 30)
    except subprocess.TimeoutExpired:
        proc.kill()
        rc = "still running"
    check("the app closes by itself and cleanly", rc == 0, str(rc))
    info = json.loads(report.read_text()) if report.is_file() else {}
    check("its window opened", info.get("window") is True, json.dumps(info))
    check("it found the game inside the app", info.get("root_ok") is True)
    print(f"\n{'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED'} on {sys.platform}")
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
