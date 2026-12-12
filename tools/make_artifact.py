#!/usr/bin/env python3
"""Make the Claude Artifact version of the game: a web page anyone with the link can play (once the owner shares it).

The Artifact uses the same js/ files with its own page, artifact.html (published as the Artifact's index.html),
which this script makes from index.html. Run it after changing index.html or css/style.css, then publish
artifact.html as index.html together with the js/ files it prints. artifact.html is made here, so it is not
saved in the backups (.gitignore).

What is different in the Artifact:
- css/style.css and its fonts go inside the page (as data), because an Artifact can't load font files of its own.
- No Content-Security-Policy line: the Artifact service has its own.
- The page stays clear of phone notches (safe areas) and keeps its one dark look in light and dark mode.

    python3 tools/make_artifact.py
"""
import base64
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

ARTIFACT_STYLE = """<style>
  /* The Artifact: the game keeps its dark look in light and dark mode, and stays clear of phone notches. */
  :root, :root[data-theme=light], :root[data-theme=dark] { color-scheme: dark; }
  body { padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px); }
  canvas#game {
    --sides: calc(env(safe-area-inset-left, 0px) + env(safe-area-inset-right, 0px));
    --bars: calc(env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px));
    width: min(calc(100vw - var(--sides)), calc((100vh - var(--bars)) * 16 / 9));
    width: min(calc(100vw - var(--sides)), calc((100dvh - var(--bars)) * 16 / 9));
  }
  .overlay { padding: calc(12px + env(safe-area-inset-top, 0px)) calc(12px + env(safe-area-inset-right, 0px)) calc(12px + env(safe-area-inset-bottom, 0px)) calc(12px + env(safe-area-inset-left, 0px)); }
</style>"""


def main():
    page = (ROOT / 'index.html').read_text(encoding='utf-8')
    csp = re.compile(r'<!-- Security:[^\n]*-->\n<meta http-equiv="Content-Security-Policy"[^>]*>\n')
    page, n = csp.subn('', page)
    if n != 1:
        sys.exit('Could not find the Content-Security-Policy line in index.html. Update tools/make_artifact.py to match.')
    style_link = '<link rel="stylesheet" href="css/style.css">'
    if page.count(style_link) != 1:
        sys.exit('Could not find the css/style.css link in index.html. Update tools/make_artifact.py to match.')
    css = (ROOT / 'css/style.css').read_text(encoding='utf-8')
    font_url = re.compile(r"url\('fonts/([^']+\.woff2)'\)")
    css, fonts = font_url.subn(lambda m: 'url(data:font/woff2;base64,'
                               + base64.b64encode((ROOT / 'css/fonts' / m.group(1)).read_bytes()).decode() + ')', css)
    if fonts != 3:
        sys.exit('Expected 3 fonts in css/style.css. Update tools/make_artifact.py to match.')
    page = page.replace(style_link, '<style>\n' + css + '</style>\n' + ARTIFACT_STYLE)
    if not page.lstrip().lower().startswith('<!doctype html>'):
        sys.exit('index.html must start with <!doctype html>.')
    (ROOT / 'artifact.html').write_text(page, encoding='utf-8')

    files = re.findall(r'src="(js/[^"]+)"', page)
    missing = [f for f in files if not (ROOT / f).is_file()]
    if missing:
        sys.exit('These files are missing: ' + ', '.join(missing))
    print('Wrote artifact.html. Publish it as index.html with these files (as -> path):')
    print(json.dumps([{'as': 'index.html', 'path': str(ROOT / 'artifact.html')}]
                     + [{'as': f, 'path': str(ROOT / f)} for f in files], indent=1))


if __name__ == '__main__':
    main()
