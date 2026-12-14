#!/usr/bin/env python3
"""Take the pictures on the README page (the screenshots/ folder) with Google Chrome on a Mac.

Chrome opens the game hidden, tools/screenshot_scenes.js sets up each scene (a level, zombies, a gun
firing), and Chrome saves a picture. macOS's own `sips` turns it into a small JPEG (1280x720).
Nothing is installed and your saved game isn't touched: Chrome uses a fresh, temporary profile.

    python3 tools/take_screenshots.py              # all the pictures
    python3 tools/take_screenshots.py lab mall     # just these scenes
    python3 tools/take_screenshots.py hero@3 hero@4 --out /some/folder   # try other moments, somewhere else

Look at the new pictures before saving them: zombies move a little differently every time. scene@N starts the
game's dice from N, so the same N gives the same picture; SEEDS keeps the N picked for each action picture.
"""
import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'screenshots'
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

# scene in screenshot_scenes.js -> picture name
SCENES = {
    'hospital': 'hospital', 'downtown': 'downtown', 'subway': 'subway', 'mall': 'mall',
    'sewers': 'sewers', 'lab': 'secret-lab', 'boss': 'boss-fight', 'map': 'journey-map', 'shop': 'gun-shop',
    'help': 'help', 'police': 'police-station', 'school': 'school', 'stadium': 'stadium', 'power': 'power-plant',
    'airport': 'airport', 'bunker': 'army-bunker', 'highway': 'highway',
    'highground': 'high-ground', 'turret': 'mounted-gun',
    # the action pictures at the top of the README (2026-12-14)
    'hero': 'action-horde', 'chaingun': 'action-chain-gun', 'inferno': 'action-flamethrower', 'kaboom': 'action-rocket',
    'laststand': 'action-last-stand', 'finalboss': 'action-patient-zero', 'saber': 'action-laser-sword',
    'gotyou': 'action-the-zombies-got-you',
}
SEEDS = {'hero': 3, 'chaingun': 3, 'inferno': 2, 'kaboom': 6, 'laststand': 2, 'finalboss': 2, 'saber': 2, 'gotyou': 2}   # scene -> the N for the picture in screenshots/


def make_page(tmp, script='tools/screenshot_scenes.js'):
    """index.html, reading the game's files from this folder, without the security line
    (it would stop the extra script, which isn't one of the game's files), plus the scene script."""
    html = (ROOT / 'index.html').read_text()
    html = re.sub(r'<!-- Security:[^\n]*-->\n<meta http-equiv="Content-Security-Policy"[^>]*>\n?', '', html)
    html = html.replace('<head>', f'<head><base href="{ROOT.as_uri()}/">', 1)
    html = html.replace('</body>', f'<script src="{script}"></script>\n</body>', 1)
    page = tmp / 'shots.html'
    page.write_text(html)
    return page


def main():
    args = sys.argv[1:]
    out = OUT
    if '--out' in args:
        k = args.index('--out'); out = pathlib.Path(args[k + 1]).resolve(); del args[k:k + 2]
    wanted = args or list(SCENES)
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as t:
        tmp = pathlib.Path(t)
        page = make_page(tmp)
        for want in wanted:
            scene, _, seed = want.partition('@')
            if scene not in SCENES:
                sys.exit(f'No scene called {scene!r}. Scenes: {", ".join(SCENES)}')
            name = SCENES[scene] + (f'@{seed}' if seed and out != OUT else '')
            seed = seed or str(SEEDS.get(scene, ''))
            png, jpg = tmp / f'{name}.png', out / f'{name}.jpg'
            subprocess.run([CHROME, '--headless=new', f'--user-data-dir={tmp / "profile"}', '--no-first-run',
                            '--allow-file-access-from-files', '--window-size=960,540', '--force-device-scale-factor=2',
                            '--hide-scrollbars', '--mute-audio', '--virtual-time-budget=6000',
                            f'--screenshot={png}', f'{page.as_uri()}#{scene}' + (f'@{seed}' if seed else '')], capture_output=True, timeout=120)
            if not png.exists():
                sys.exit(f'Chrome made no picture for {scene}')
            subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '74', '-z', '720', '1280',
                            str(png), '--out', str(jpg)], capture_output=True, check=True)
            print(f'{jpg}  {jpg.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
