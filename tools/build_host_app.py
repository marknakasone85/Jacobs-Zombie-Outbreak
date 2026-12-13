#!/usr/bin/env python3
"""Pack the Wi-Fi host app (tools/host_app.py) and the game into a double-click app for this computer:

    Mac      dist/host/Zombie-Outbreak-<version>-Mac.zip       "Zombie Outbreak.app" (Apple chip and Intel with --universal)
    Windows  dist/host/Zombie-Outbreak-<version>-Windows.zip   a "Zombie Outbreak" folder with "Zombie Outbreak.exe"
    Linux    dist/host/Zombie-Outbreak-<version>-Linux.tar.gz  a "Zombie Outbreak" folder with the "Zombie Outbreak" program

Each one has a "READ ME FIRST.txt" next to it. An app can only be made on its own kind of computer, so GitHub's
build machines make all three for every release (.github/workflows/host-app.yml). The app holds only
index.html, css/, js/ and the LICENSE, and the share server inside it serves only those.

    python3 -m pip install pyinstaller==6.11.1 pillow==11.0.0     (Pillow turns the icon into .icns / .ico)
    python3 tools/build_host_app.py [--universal]
"""
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tarfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build" / "host"
OUT = ROOT / "dist" / "host"
NAME = "Zombie Outbreak"

READ_ME = {
    "Mac": """ZOMBIE OUTBREAK - share the game on your home Wi-Fi

1. Double-click "Zombie Outbreak". (You can drag it into Applications first.)
2. The first time, the Mac says it can't check the app, because it doesn't come from the App Store.
   Press Done, then open System Settings > Privacy & Security, scroll down and press "Open Anyway"
   next to "Zombie Outbreak". You only do this once.
3. A small window opens and the game starts in your web browser.
   To play together: in the game press WI-FI, then HOST A GAME.
4. Friends on the same Wi-Fi type the address from the window into their web browser
   (phones and tablets too), then the 4-digit code the game shows you.

Close the window to stop sharing. It also stops by itself after 3 hours.
Only use it on your own home Wi-Fi, not in cafes, hotels or airports.
You don't need this app to play alone: https://marknakasone85.github.io/Jacobs-Zombie-Outbreak/
""",
    "Windows": """ZOMBIE OUTBREAK - share the game on your home Wi-Fi

1. Right-click the downloaded ZIP and choose "Extract All". (It won't start from inside the ZIP.)
2. Open the "Zombie Outbreak" folder and double-click "Zombie Outbreak" (Zombie Outbreak.exe).
3. The first time, Windows may say "Windows protected your PC", because the app is new and not from the
   Microsoft Store. Press "More info", then "Run anyway".
4. If Windows asks whether to allow the app on networks, tick "Private networks" and press "Allow".
   Otherwise friends can't join.
5. A small window opens and the game starts in your web browser.
   To play together: in the game press WI-FI, then HOST A GAME.
6. Friends on the same Wi-Fi type the address from the window into their web browser
   (phones and tablets too), then the 4-digit code the game shows you.

Close the window to stop sharing. It also stops by itself after 3 hours.
Only use it on your own home Wi-Fi, not in cafes, hotels or airports.
You don't need this app to play alone: https://marknakasone85.github.io/Jacobs-Zombie-Outbreak/
""",
    "Linux": """ZOMBIE OUTBREAK - share the game on your home Wi-Fi

1. Unpack the download and open the "Zombie Outbreak" folder.
2. Double-click "Zombie Outbreak" (or run ./"Zombie Outbreak" in a terminal).
3. A small window opens and the game starts in your web browser.
   To play together: in the game press WI-FI, then HOST A GAME.
4. Friends on the same Wi-Fi type the address from the window into their web browser
   (phones and tablets too), then the 4-digit code the game shows you.
   If a firewall is on (ufw), let them in with: sudo ufw allow 8030/tcp

Close the window to stop sharing. It also stops by itself after 3 hours.
Only use it on your own home Wi-Fi, not in cafes, hotels or airports.
You don't need this app to play alone: https://marknakasone85.github.io/Jacobs-Zombie-Outbreak/
""",
}


def kind():
    return {"darwin": "Mac", "win32": "Windows"}.get(sys.platform, "Linux")


def stage():
    """Only the game itself (no hidden files), plus the LICENSE."""
    game = BUILD / "stage" / "game"
    shutil.rmtree(BUILD / "stage", ignore_errors=True)
    game.mkdir(parents=True)
    shutil.copy2(ROOT / "index.html", game / "index.html")
    for folder in ("css", "js"):
        for p in sorted((ROOT / folder).rglob("*")):
            rel = p.relative_to(ROOT)
            if p.is_file() and not any(part.startswith(".") for part in rel.parts):
                (game / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(p, game / rel)
    shutil.copy2(ROOT / "LICENSE", BUILD / "stage" / "LICENSE")
    return BUILD / "stage"


def pyinstaller(staged, universal):
    import PyInstaller.__main__
    sep = os.pathsep
    args = [
        str(ROOT / "tools" / "host_app.py"), "--name", NAME, "--noconfirm", "--clean", "--windowed",
        "--paths", str(ROOT / "tools"),
        "--add-data", f"{staged / 'game'}{sep}game", "--add-data", f"{staged / 'LICENSE'}{sep}.",
        "--icon", str(ROOT / "icons" / "icon-512.png"),
        "--distpath", str(BUILD / "dist"), "--workpath", str(BUILD / "work"), "--specpath", str(BUILD),
        # the app needs none of these: leaving them out keeps it small
        "--exclude-module", "unittest", "--exclude-module", "pydoc", "--exclude-module", "sqlite3",
    ]
    if sys.platform == "darwin":
        args += ["--osx-bundle-identifier", "io.github.marknakasone85.zombieoutbreak"]
        if universal:
            args += ["--target-arch", "universal2"]
    PyInstaller.__main__.run(args)


def package(version):
    k = kind()
    OUT.mkdir(parents=True, exist_ok=True)
    built = BUILD / "dist"
    (built / "READ ME FIRST.txt").write_text(READ_ME[k], encoding="utf-8", newline="\r\n" if k == "Windows" else "\n")
    if k == "Mac":
        out = OUT / f"Zombie-Outbreak-{version}-Mac.zip"
        folder = BUILD / "pack" / NAME
        shutil.rmtree(BUILD / "pack", ignore_errors=True)
        folder.mkdir(parents=True)
        # ditto keeps the app's links and signature intact (a plain ZIP would break the app)
        subprocess.run(["ditto", str(built / f"{NAME}.app"), str(folder / f"{NAME}.app")], check=True)
        shutil.copy2(built / "READ ME FIRST.txt", folder / "READ ME FIRST.txt")
        out.unlink(missing_ok=True)
        subprocess.run(["ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", str(folder), str(out)], check=True)
    elif k == "Windows":
        out = OUT / f"Zombie-Outbreak-{version}-Windows.zip"
        shutil.copy2(built / "READ ME FIRST.txt", built / NAME / "READ ME FIRST.txt")
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            for p in sorted((built / NAME).rglob("*")):
                if p.is_file():
                    z.write(p, (pathlib.Path(NAME) / p.relative_to(built / NAME)).as_posix())
    else:
        out = OUT / f"Zombie-Outbreak-{version}-Linux.tar.gz"
        shutil.copy2(built / "READ ME FIRST.txt", built / NAME / "READ ME FIRST.txt")
        with tarfile.open(out, "w:gz") as t:
            t.add(built / NAME, arcname=NAME)
    print(f"{out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB")
    return out


def main():
    m = re.search(r"const VERSION = '([0-9.]+)'", (ROOT / "js" / "util.js").read_text(encoding="utf-8"))
    if not m:
        sys.exit("No VERSION in js/util.js")
    pyinstaller(stage(), "--universal" in sys.argv)
    package(m.group(1))


if __name__ == "__main__":
    main()
