"""Attack test for the Wi-Fi share server (tools/share_server.py). Start it first on a test port that only this
computer can reach, e.g.  python3 tools/share_server.py --local --port 8831 --hours 1
then:                      python3 tools/test_share_server.py 8831
It checks that only the game's files are served (no .git, tools/, README, folders, trick addresses), that a
website's name is refused (DNS rebinding), that bad requests are refused, and that wrong join codes lock out.
(Never point it at 8030 while the family is playing: the wrong-code test locks joining for a minute.)"""
import http.client, socket, sys
PORT = int(sys.argv[1])
def req(method, path, headers=None, body=None):
    c = http.client.HTTPConnection('localhost', PORT, timeout=4)
    c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    h = {'Host': f'localhost:{PORT}'}; h.update(headers or {})
    for k, v in h.items(): c.putheader(k, v)
    c.endheaders(body.encode() if isinstance(body, str) else body)
    try: r = c.getresponse(); return r.status, r.getheader('Content-Type'), r.getheader('X-Content-Type-Options'), r.read()
    except Exception as e: return type(e).__name__, '', '', b''
ok = True
def expect(name, got, want):
    global ok
    good = got in want if isinstance(want, tuple) else got == want
    ok &= good
    print(f"{'PASS' if good else 'FAIL'}  {name:42} {got}")
for p in ['/', '/index.html', '/js/game.js', '/js/netgame.js', '/css/style.css', '/css/fonts/bungee.woff2']:
    expect('serves ' + p, req('GET', p)[0], 200)
expect('js type', req('GET', '/js/game.js')[1], 'text/javascript')
expect('nosniff', req('GET', '/js/game.js')[2], 'nosniff')
for p in ['/README.md', '/CLAUDE.md', '/LICENSE', '/.git/config', '/.git/HEAD', '/tools/share_server.py', '/js/', '/css/', '/css/fonts/',
          '/js/%252e%252e/%252egit/config', '/js/..%2f.git/config', '/js/%2e%2e/CLAUDE.md', '/js/../CLAUDE.md', '/js/.hidden',
          '/sw.js', '/manifest.webmanifest', '/icons/icon-512.png', '/screenshots/hospital.jpg', '/js/game.js::$DATA', '/js/C:game.js',
          '/js/game.js%00.txt', '//etc/passwd', '/js//../../CLAUDE.md', '/.claude/launch.json', '/share-on-network.command']:
    expect('refuses ' + p, req('GET', p)[0], 404)
expect('other site name (DNS rebinding)', req('GET', '/index.html', {'Host': 'evil.example:%d' % PORT})[0], 403)
expect('POST without X-Zombie', req('POST', '/net/join', {'Content-Length': '2'}, '{}')[0], 403)
expect('negative Content-Length', req('POST', '/net/join', {'X-Zombie': '1', 'Content-Length': '-5'})[0], 413)
expect('huge Content-Length', req('POST', '/net/join', {'X-Zombie': '1', 'Content-Length': '99999999'})[0], 413)
expect('bad Content-Length', req('POST', '/net/join', {'X-Zombie': '1', 'Content-Length': 'abc'})[0], 400)
expect('POST to a file', req('POST', '/index.html', {'X-Zombie': '1', 'Content-Length': '2'}, '{}')[0], 405)
expect('JSON that is a list', req('POST', '/net/join', {'X-Zombie': '1', 'Content-Length': '2'}, '[]')[0], 400)
expect('events with a bad token', req('GET', '/net/events?token=nope')[0], 403)
expect('send with a bad token', req('POST', '/net/send?token=nope', {'X-Zombie': '1', 'Content-Length': '2'}, '{}')[0], 403)
codes = [req('POST', '/net/join', {'X-Zombie': '1', 'Content-Length': '15', 'Content-Type': 'application/json'}, '{"code":"0000"}')[0] for _ in range(10)]
expect('wrong codes: locked out after 8', codes[-1], 429)
print('ALL PASS' if ok else 'SOME FAILED')
