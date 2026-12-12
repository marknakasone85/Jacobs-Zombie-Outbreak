#!/usr/bin/env python3
"""A test server for this computer only: shows the whole game folder (tools/, test pages ...),
which the Wi-Fi share (share_server.py) doesn't. Used by `outbreak` in .claude/launch.json (port 8801).

It still keeps the private parts private while it runs:
  * listens on 127.0.0.1 only, so other devices can't reach it;
  * answers only to the names localhost / 127.0.0.1, so a web page can't reach it by pointing its own
    name at this computer ("DNS rebinding");
  * never serves hidden files or folders (.git, .claude, .gitignore ...).

    python3 tools/dev_server.py [port]      (default 8801)
"""
import http.server
import os
import sys
import urllib.parse

ROOT = os.path.realpath(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class DevHandler(http.server.SimpleHTTPRequestHandler):
    timeout = 20

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def allowed(self):
        host = (self.headers.get('Host') or '').lower().rsplit(':', 1)[0]
        if host not in ('localhost', '127.0.0.1'):
            return False
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        return not any(part.startswith('.') for part in path.replace('\\', '/').split('/') if part)

    def do_GET(self):
        if not self.allowed():
            return self.send_error(404, 'Not Found')
        return super().do_GET()

    def do_HEAD(self):
        if not self.allowed():
            return self.send_error(404, 'Not Found')
        return super().do_HEAD()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8801
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), DevHandler)
    server.daemon_threads = True
    print(f'Test server (this computer only): http://127.0.0.1:{port}/')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
