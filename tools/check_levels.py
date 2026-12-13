#!/usr/bin/env python3
"""Checks the maps in js/levels.js, js/levels_a.js and js/levels_b.js (in the order of LEVEL_ORDER in js/level_order.js),
so a level can't ship with a door you can't open or a key you can't reach.

    python3 tools/check_levels.py                 check every level, print a summary of each
    python3 tools/check_levels.py --png DIR       also draw each map as DIR/<id>.png (one colour per kind of cell)

Only the standard library. Exit code 1 if any level has a problem.

What it checks (the legend is in CLAUDE.md, "js/levels.js"):
  * the map is rectangular, at most 64x64, closed by walls all round, and every character means something
    (the legend, or the level's `walls` / `decor` tables); every texture and decoration name exists;
  * exactly one start '@' and one boss '&', at least one exit '=';
  * doors (+ 1 2 3 = %) have walls on exactly two opposite sides and open floor on the other two
    (so the engine knows which way they slide), and no two doors touch;
  * with keys: starting at '@' with no keys, a red/blue/yellow door opens only once its keycard has been reached.
    Every key, the boss and the exit must be reachable that way without secret walls, and the boss and the exit
    must need every keycard of the level;
  * nothing is sealed off (every open cell can be reached once all keys and secrets are open), and solid
    decorations never cut off a part of the map or stand in a 1-wide passage;
  * the boss stands in a big room (the 11x11 square round it is mostly open) and an exit door opens from that room;
  * `weapons` has one entry per '^'; creatures belong to the level (no gators outside the sewer ...).
"""
import os
import re
import struct
import sys
import zlib
from collections import Counter, deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEVELS_JS = os.path.join(ROOT, 'js', 'levels.js')
LEVEL_FILES = [('levels.js', 'LEVELS'), ('levels_a.js', 'LEVELS_A'), ('levels_b.js', 'LEVELS_B'), ('levels_c.js', 'LEVELS_C')]
ORDER_JS = os.path.join(ROOT, 'js', 'level_order.js')

# ---- The contract (CLAUDE.md, "js/texart.js" and "js/zombieart.js") ------------------------------------------------
WALL_TEX = set('''door door_red door_blue door_yellow door_track exit exit_locked brick brick_red concrete concrete_dark
metal wood tile_white crate_wall hosp_wall hosp_ward hosp_window hosp_sign hosp_curtain hosp_cabinet facade_brick
facade_stone facade_glass shop_front shop_front2 fence graffiti store_shelves subway_tile subway_sign subway_ad train
train_door tunnel tunnel_light mall_wall store_clothes store_toys store_food mall_glass mall_pillar sewer_brick
sewer_slime sewer_pipe sewer_grate army_wall sandbag_wall lab_panel lab_hazard lab_computer lab_tank lab_window
wall_light vent_wall poster_wall crack_wall pipe_wall window_dark fusebox exit_sign
police_wall police_stripe cell_bars lockers notice_board police_glass records
school_wall school_brick chalkboard bulletin trophy_case gym_mat cafeteria_wall
stadium_seats stadium_wall scoreboard concession
plant_wall turbine plant_pipes control_panel high_voltage generator_wall catwalk
terminal_wall terminal_glass departures baggage_belt hangar_wall plane_side
bunker_wall blast_door bunker_panel ammo_rack bunker_stripe map_board
fire_escape escalator'''.split())
FLOOR_TEX = set('''hosp_floor floor_tile concrete_floor asphalt sidewalk grass dirt carpet carpet_red mall_floor platform
rails sewer_floor metal_floor lab_floor wood_floor water water0 water1 water2 water3
police_floor school_floor gym_floor turf track plant_floor airport_carpet tarmac runway bunker_floor'''.split())
CEIL_TEX = set('ceil_tiles ceil_concrete ceil_pipes ceil_mall ceil_lab sewer_ceil ceil_office ceil_plant ceil_bunker ceil_terminal'.split())
SKIES = {'night', 'dusk'}
DECOR = set('''barrel barrel_toxic crate trashcan plant lamp_hang chair desk vending bench bed wheelchair ivstand car
car_blue police hydrant streetlamp cone tree dumpster turnstile column cart fountain palm kiosk cafe_table slime_puddle
tank specimen pumptank computer sandbags jeep
ceil_lamp emergency_light fire_barrel floodlight locker school_desk water_cooler luggage luggage_cart plane_stairs
generator transformer ammo_crate bunk_bed filing_cabinet barrier forklift goalpost turret'''.split())
WALK_THROUGH_DECOR = {'lamp_hang', 'slime_puddle', 'ceil_lamp', 'emergency_light'}   # hang from the ceiling / lie flat: everything else blocks
SKINS = set('civilian patient doctor nurse cop worker shopper soldier scientist hazmat sewerman athlete janitor pilot firefighter'.split())
BOSSES = set('nurse roadhulk conductor mascot ratking patientzero captain lunchlady linebacker livewire baggage general trucker'.split())
WEAPONS = set('knuckles machete bat axe saber pistol magnum flaregun shotgun smg rifle autoshotgun flamer rocket minigun laser'.split())

# ---- The legend ---------------------------------------------------------------------------------------------------
FLOORS = set('.,:~')
DOORS = set('+123=%')
LOCKS = {'1': 'R', '2': 'B', '3': 'Y'}                   # door -> the keycard that opens it
KEY_NAMES = {'R': 'red', 'B': 'blue', 'Y': 'yellow'}
ZOMBIES = {'w': 'walker', 'r': 'runner', 'c': 'crawler', 'u': 'brute', 'f': 'bloater', 's': 'spitter',
           'x': 'bomb carrier', 'q': 'riot', 'e': 'screamer', 'd': 'dog', 't': 'rat', 'v': 'bat', 'i': 'spider',
           'o': 'slime', 'g': 'gator', 'm': 'mannequin'}
ITEMS = {'h': 'health', 'j': 'medkit', 'a': 'armor', 'b': 'bullets', 'l': 'shells', 'p': 'rockets', 'y': 'fuel',
         'z': 'cells', 'n': 'grenades', '*': 'coins', '$': 'coin pile', '^': 'weapon'}
BARRELS = {'0': 'barrel', '9': 'toxic barrel'}
SPECIAL = set('@&RBY')
LEGEND = FLOORS | DOORS | set(ZOMBIES) | set(ITEMS) | set(BARRELS) | SPECIAL
WALL_CHARS = set('#') | (set('ABCDEFGHIJKLMNOPQRSTUVWXYZ') - set('RBY'))

# Which creatures each level may use (the level brief). Unknown ids aren't limited.
ALLOWED = {
    'hospital': 'wcrfs',
    'downtown': 'wcrfsdxqu',
    'subway': 'wcrfsdxqutve',
    'mall': 'wcrfsxquem',
    'sewers': 'wcrfsxtveoigu',
    'lab': ''.join(ZOMBIES),
    'police': 'wcrfsdxqeu',
    'school': 'wcrfsxeiv',
    'stadium': 'wcrfsdxqeu',
    'power': 'wcrfsxqtveiou',
    'airport': 'wcrfsdxqeum',
    'bunker': 'wcrfsxqeudtvimo',
    'highway': 'wcrfsdxqeu',
}


# ---- A small tolerant reader for the JS object literal --------------------------------------------------------------
class JSReader:
    def __init__(self, src, pos):
        self.s, self.i = src, pos

    def ws(self):
        s = self.s
        while self.i < len(s):
            if s[self.i].isspace():
                self.i += 1
            elif s.startswith('//', self.i):
                j = s.find('\n', self.i)
                self.i = len(s) if j < 0 else j + 1
            elif s.startswith('/*', self.i):
                j = s.find('*/', self.i + 2)
                self.i = len(s) if j < 0 else j + 2
            else:
                break

    def peek(self):
        self.ws()
        return self.s[self.i] if self.i < len(self.s) else ''

    def expect(self, ch):
        if self.peek() != ch:
            raise ValueError('expected %r at %s' % (ch, self.where()))
        self.i += 1

    def where(self):
        line = self.s.count('\n', 0, self.i) + 1
        return 'line %d' % line

    def value(self):
        ch = self.peek()
        if ch == '{':
            return self.obj()
        if ch == '[':
            return self.arr()
        if ch in '\'"`':
            return self.string()
        m = re.compile(r'-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?').match(self.s, self.i)
        if m:
            self.i = m.end()
            t = m.group(0)
            return float(t) if ('.' in t or 'e' in t or 'E' in t) else int(t)
        m = re.compile(r'[A-Za-z_$][\w$]*').match(self.s, self.i)
        if m:
            self.i = m.end()
            return {'true': True, 'false': False, 'null': None, 'undefined': None}.get(m.group(0), m.group(0))
        raise ValueError('cannot read a value at %s' % self.where())

    def string(self):
        q = self.s[self.i]
        self.i += 1
        out = []
        while True:
            if self.i >= len(self.s):
                raise ValueError('unterminated string')
            c = self.s[self.i]
            if c == '\\':
                n = self.s[self.i + 1]
                out.append({'n': '\n', 't': '\t'}.get(n, n))
                self.i += 2
                continue
            self.i += 1
            if c == q:
                return ''.join(out)
            out.append(c)

    def key(self):
        ch = self.peek()
        if ch in '\'"`':
            return self.string()
        m = re.compile(r'[\w$]+').match(self.s, self.i)
        if not m:
            raise ValueError('cannot read a key at %s' % self.where())
        self.i = m.end()
        return m.group(0)

    def obj(self):
        self.expect('{')
        out = {}
        while self.peek() != '}':
            k = self.key()
            self.expect(':')
            out[k] = self.value()
            if self.peek() == ',':
                self.i += 1
        self.i += 1
        return out

    def arr(self):
        self.expect('[')
        out = []
        while self.peek() != ']':
            out.append(self.value())
            if self.peek() == ',':
                self.i += 1
        self.i += 1
        return out


def read_levels(path=None):
    """Every level from the level files, in the order of LEVEL_ORDER (js/level_order.js); others before the last."""
    found = []
    for name, var in ([(os.path.basename(path), 'LEVELS')] if path else LEVEL_FILES):
        full = path or os.path.join(ROOT, 'js', name)
        if not os.path.exists(full):
            continue
        src = open(full, encoding='utf-8').read()
        m = re.search(r'\bconst\s+%s\s*=' % var, src)
        if not m:
            raise ValueError('no "const %s =" in %s' % (var, name))
        found += JSReader(src, m.end()).value()
    order = []
    if os.path.exists(ORDER_JS):
        m = re.search(r'LEVEL_ORDER\s*=\s*\[([^\]]*)\]', open(ORDER_JS, encoding='utf-8').read())
        if m:
            order = re.findall(r"'([^']+)'", m.group(1))
    out = [next(L for L in found if L.get('id') == i) for i in order if any(L.get('id') == i for L in found)]
    for L in found:
        if L not in out:
            out.insert(max(0, len(out) - 1), L)
    return out


# ---- Checking one level ---------------------------------------------------------------------------------------------
N4 = ((1, 0), (-1, 0), (0, 1), (0, -1))


class Level:
    def __init__(self, lv):
        self.lv = lv
        self.id = lv.get('id', '?')
        self.rows = lv.get('map') or []
        self.h = len(self.rows)
        self.w = max((len(r) for r in self.rows), default=0)
        self.decor = lv.get('decor') or {}
        self.walls = lv.get('walls') or {}
        self.problems = []
        self.notes = []
        # raised floors (1.0): '1'..'8' = quarters of a wall; lv.ledges adds kinds { char: [height, top, side] }
        self.raised = lv.get('raised') or []
        self.ledges = lv.get('ledges') or {}

    def fh(self, x, y):
        if not self.raised or not (0 <= y < len(self.raised)) or not (0 <= x < len(self.raised[y])):
            return 0.0
        c = self.raised[y][x]
        if '1' <= c <= '8':
            return (ord(c) - 48) * 0.25
        k = self.ledges.get(c)
        return float(k[0]) if k else 0.0

    def at(self, x, y):
        if 0 <= y < self.h and 0 <= x < len(self.rows[y]):
            return self.rows[y][x]
        return '#'

    def is_wall(self, c):
        return c in WALL_CHARS

    def floor_under(self, x, y):
        """The floor char of a cell: its own, or what most of its neighbours have (a few passes, like world.js)."""
        c = self.at(x, y)
        if c in FLOORS:
            return c
        seen, q = {(x, y)}, deque([(x, y)])
        while q:
            cx, cy = q.popleft()
            cnt = Counter(self.at(cx + dx, cy + dy) for dx, dy in N4 if self.at(cx + dx, cy + dy) in FLOORS)
            if cnt:
                return max(sorted(cnt), key=lambda f: (cnt[f], f == '.'))
            for dx, dy in N4:
                n = (cx + dx, cy + dy)
                if n not in seen and not self.is_wall(self.at(*n)) and len(seen) < 50:
                    seen.add(n); q.append(n)
        return '.'

    def solid_decor(self, c):
        if c in BARRELS:
            return True
        name = self.decor.get(c)
        return name is not None and name not in WALK_THROUGH_DECOR

    def open_cell(self, c):
        """Floor you can stand on (things that don't block included)."""
        return not self.is_wall(c) and c not in DOORS and not self.solid_decor(c)

    def bad(self, msg):
        self.problems.append(msg)

    def cells(self, chars):
        return [(x, y) for y, r in enumerate(self.rows) for x, c in enumerate(r) if c in chars]

    # -- flood fill: which cells can be reached with these keys
    def flood(self, keys, secrets=True, decor_blocks=True, start=None, stop_at_doors=False):
        start = start or self.start
        seen = {start}
        q = deque([start])
        while q:
            x, y = q.popleft()
            for dx, dy in N4:
                nx, ny = x + dx, y + dy
                if (nx, ny) in seen or not (0 <= nx < self.w and 0 <= ny < self.h):
                    continue
                c = self.at(nx, ny)
                if self.is_wall(c):
                    continue
                if self.fh(nx, ny) > self.fh(x, y) + 0.3:   # a ledge too high to step up (stairs are 0.25 a step)
                    continue
                if c in LOCKS and LOCKS[c] not in keys:
                    continue
                if c == '%' and not secrets:
                    continue
                if stop_at_doors and c in DOORS:
                    continue
                if decor_blocks and self.solid_decor(c):
                    continue
                seen.add((nx, ny))
                q.append((nx, ny))
        return seen

    def progress(self, secrets=False, never=()):
        """Start with no keys; pick up every key you can reach; repeat. Returns (cells reached, [(key, step)])."""
        keys, order, step = set(), [], 0
        while True:
            reach = self.flood(keys, secrets)
            found = {self.at(x, y) for (x, y) in reach if self.at(x, y) in KEY_NAMES} - set(never)
            new = found - keys
            if not new:
                return reach, order
            step += 1
            for k in sorted(new):
                order.append((k, step))
            keys |= new

    def check(self):
        lv, rows = self.lv, self.rows
        for f in ('id', 'name', 'sub', 'walls', 'floor', 'ceil', 'sky', 'fog', 'fogDist', 'skins', 'weapons',
                  'boss', 'bossName', 'face', 'map'):
            if f not in lv:
                self.bad('missing field %r' % f)
        if not rows:
            self.bad('no map')
            return
        # -- shape
        if any(len(r) != self.w for r in rows):
            self.bad('map is not rectangular (row lengths %s)' % sorted({len(r) for r in rows}))
        if self.w > 64 or self.h > 64:
            self.bad('map is %dx%d (at most 64x64)' % (self.w, self.h))
        for y, r in enumerate(rows):
            for x, c in enumerate(r):
                if (x in (0, self.w - 1) or y in (0, self.h - 1)) and not self.is_wall(c):
                    self.bad('border cell (%d,%d) is %r, not a wall' % (x, y, c))
        # -- raised floors (1.0, the high ground)
        if self.raised:
            if len(self.raised) != self.h or any(len(r) != self.w for r in self.raised):
                self.bad('raised is not the same size as the map')
            for k, v in self.ledges.items():
                if len(k) != 1 or '1' <= k <= '8' or k in ' .':
                    self.bad('ledges key %r must be one character, not a digit 1-8, space or dot' % k)
                if not isinstance(v, list) or len(v) < 1 or not (0 < float(v[0]) <= 2):
                    self.bad('ledges %r: [height 0.25..2, top texture, side texture]' % k)
                for t in (v[1:3] if isinstance(v, list) else []):
                    if t not in FLOOR_TEX and t not in WALL_TEX:
                        self.bad('ledges %r: texture %r does not exist' % (k, t))
            lg = lv.get('ledge') or {}
            for t in (lg.get('top'), lg.get('side')):
                if t is not None and t not in FLOOR_TEX and t not in WALL_TEX:
                    self.bad('ledge texture %r does not exist' % t)
            for y, r in enumerate(self.raised):
                for x, c in enumerate(r):
                    if c in ' .':
                        continue
                    if not ('1' <= c <= '8') and c not in self.ledges:
                        self.bad('raised (%d,%d) is %r: use 1-8, a ledges key, space or dot' % (x, y, c))
                        continue
                    m = self.at(x, y)
                    if self.is_wall(m):
                        self.bad('raised (%d,%d) is on a wall' % (x, y))
                    elif m in DOORS:
                        self.bad('raised (%d,%d) is on a door (doors stand on the ground)' % (x, y))
                    elif self.fh(x, y) > 0.25 and self.floor_under(x, y) != ',':
                        self.bad('raised (%d,%d) is %.2f high indoors (under a ceiling: 0.25 at most)' % (x, y, self.fh(x, y)))
        hd = lv.get('horde')
        if hd is not None:
            if 'turret' not in self.decor.values():
                self.notes.append('a horde with no mounted gun')
            for xy in hd.get('spawn') or []:
                if not (isinstance(xy, list) and len(xy) == 2) or self.is_wall(self.at(int(xy[0]), int(xy[1]))):
                    self.bad('horde spawn %r is not an open cell' % (xy,))
            if not (1 <= int(hd.get('count', 0)) <= 80):
                self.bad('horde count must be 1..80')
            if hd.get('after', 'mount') not in ('mount', 'red', 'blue', 'yellow'):
                self.bad("horde after must be 'mount', 'red', 'blue' or 'yellow'")
        # -- tables and names
        for k, name in self.walls.items():
            if len(k) != 1 or k not in WALL_CHARS:
                self.bad('walls key %r is not "#" or a capital letter (R, B, Y are keycards)' % k)
            if name not in WALL_TEX:
                self.bad('wall texture %r (for %r) does not exist' % (name, k))
        for k, name in self.decor.items():
            if len(k) != 1 or k in LEGEND or k in WALL_CHARS or k.isalpha() or k in '\'"\\ ':
                self.bad('decor key %r clashes with the legend (use 4-8 or symbols)' % k)
            if name not in DECOR:
                self.bad('decoration %r (for %r) does not exist' % (name, k))
        for f, ok in (('floor', FLOOR_TEX), ('floor2', FLOOR_TEX), ('outFloor', FLOOR_TEX), ('water', FLOOR_TEX),
                      ('ceil', CEIL_TEX), ('ceil2', CEIL_TEX)):
            if f in lv and lv[f] not in ok:
                self.bad('%s %r is not a known texture' % (f, lv[f]))
        if lv.get('sky') not in SKIES:
            self.bad('sky %r is not one of %s' % (lv.get('sky'), sorted(SKIES)))
        for s in lv.get('skins', []):
            if s not in SKINS:
                self.bad('walker skin %r does not exist' % s)
        if lv.get('boss') not in BOSSES:
            self.bad('boss %r does not exist' % lv.get('boss'))
        for wpn in lv.get('weapons', []):
            if wpn not in WEAPONS:
                self.bad('weapon %r does not exist' % wpn)
        if 'secretGun' in lv:   # a gun the game hides behind a secret wall (js/items.js placeSecretGun)
            if lv['secretGun'] not in WEAPONS:
                self.bad('secret gun %r does not exist' % lv['secretGun'])
            if not any('%' in r for r in rows):
                self.bad('secret gun %r but the map has no secret wall' % lv['secretGun'])
        if not re.fullmatch(r'#[0-9a-fA-F]{6}', str(lv.get('fog', ''))):
            self.bad('fog %r is not a #rrggbb colour' % lv.get('fog'))
        used = Counter(c for r in rows for c in r)
        for c in used:
            if c in LEGEND or c in self.decor:
                continue
            if c in WALL_CHARS:
                if c not in self.walls:
                    self.bad('wall %r is used but not in the walls table' % c)
                continue
            self.bad('unknown map character %r (%d times)' % (c, used[c]))
        for k in self.walls:
            if k not in used:
                self.notes.append('wall %r (%s) is never used' % (k, self.walls[k]))
        for k in self.decor:
            if k not in used:
                self.notes.append('decor %r (%s) is never used' % (k, self.decor[k]))
        for need, f in ((':', 'floor2'), (':', 'ceil2'), (',', 'outFloor'), ('~', 'water')):
            if used[need] and f not in lv:
                self.bad('%r is used but the level has no %s' % (need, f))
        # -- the one-of-a-kind cells
        if used['@'] != 1:
            self.bad('%d player starts (need exactly one @)' % used['@'])
        if used['&'] != 1:
            self.bad('%d bosses (need exactly one &)' % used['&'])
        if used['='] < 1:
            self.bad('no exit (=)')
        for k in KEY_NAMES:
            if used[k] > 1:
                self.bad('%d %s keycards (one is enough)' % (used[k], KEY_NAMES[k]))
        for d, k in LOCKS.items():
            if used[d] and not used[k]:
                self.bad('%s doors but no %s keycard' % (KEY_NAMES[k], KEY_NAMES[k]))
            if used[k] and not used[d]:
                self.bad('a %s keycard but no %s door' % (KEY_NAMES[k], KEY_NAMES[k]))
        if len(lv.get('weapons', [])) != used['^']:
            self.bad('weapons lists %d but the map has %d "^"' % (len(lv.get('weapons', [])), used['^']))
        allowed = ALLOWED.get(self.id)
        if allowed is not None:
            for z in ZOMBIES:
                if used[z] and z not in allowed:
                    self.bad('%d %s (%r) do not belong in this level' % (used[z], ZOMBIES[z], z))
        # -- doors
        for (x, y) in self.cells(DOORS):
            ns = (self.at(x, y - 1), self.at(x, y + 1))
            ew = (self.at(x - 1, y), self.at(x + 1, y))
            ok = (all(self.is_wall(c) for c in ns) and all(self.open_cell(c) for c in ew)) or \
                 (all(self.is_wall(c) for c in ew) and all(self.open_cell(c) for c in ns))
            if not ok:
                self.bad('door %r at (%d,%d) needs walls on two opposite sides and open floor on the other two'
                         % (self.at(x, y), x, y))
            for dx, dy in N4:
                if self.at(x + dx, y + dy) in DOORS and (dx, dy) in ((1, 0), (0, 1)):
                    self.bad('doors touch at (%d,%d) and (%d,%d)' % (x, y, x + dx, y + dy))
        if self.problems and used['@'] != 1:
            return
        self.start = self.cells('@')[0]
        # -- keys in order, then the boss and the exit
        reach, order = self.progress(secrets=False)
        self.key_order = order
        level_keys = [k for k in KEY_NAMES if used[k]]
        for k in level_keys:
            if not any(self.at(x, y) == k for (x, y) in reach):
                self.bad('the %s keycard cannot be reached (without secret walls)' % KEY_NAMES[k])
        for what, ch in (('boss', '&'), ('exit', '=')):
            pts = self.cells(ch)
            if pts and not any(p in reach for p in pts):
                self.bad('the %s cannot be reached with the keys' % what)
        for k in level_keys:
            r2, _ = self.progress(secrets=True, never=(k,))
            for what, ch in (('boss', '&'), ('exit', '=')):
                if any(p in r2 for p in self.cells(ch)):
                    self.bad('the %s can be reached without the %s keycard' % (what, KEY_NAMES[k]))
        # -- nothing sealed off, decorations never cut the map
        everything = self.flood(set(KEY_NAMES), secrets=True, decor_blocks=False)
        sealed = [(x, y) for (x, y) in self.cells(set(''.join(rows)) - WALL_CHARS) if (x, y) not in everything]
        if sealed:
            self.bad('%d cells can never be reached, e.g. %s' % (len(sealed), sealed[:6]))
        walk = self.flood(set(KEY_NAMES), secrets=True, decor_blocks=True)
        cut = [(x, y) for (x, y) in everything if (x, y) not in walk and not self.solid_decor(self.at(x, y))]
        if cut:
            self.bad('solid decorations or barrels cut off %d cells, e.g. %s' % (len(cut), cut[:6]))
        for (x, y) in self.cells(set(self.decor) | set(BARRELS)):
            if not self.solid_decor(self.at(x, y)):
                continue
            if (self.is_wall(self.at(x, y - 1)) and self.is_wall(self.at(x, y + 1))) or \
               (self.is_wall(self.at(x - 1, y)) and self.is_wall(self.at(x + 1, y))):
                self.bad('solid %r (%s) at (%d,%d) stands in a 1-wide passage' % (
                    self.at(x, y), self.decor.get(self.at(x, y), 'barrel'), x, y))
        for (x, y) in self.cells(set(self.decor) | set(BARRELS) | set(ITEMS) | set(ZOMBIES) | set('RBY&')):
            if all(self.is_wall(self.at(x + dx, y + dy)) for dx, dy in N4):
                self.bad('%r at (%d,%d) is boxed in by walls' % (self.at(x, y), x, y))
        for (x, y) in self.cells('g'):
            if sum(self.at(x + dx, y + dy) == '~' for dx, dy in N4) < 2:
                self.bad('gator at (%d,%d) is not in the water' % (x, y))
        # -- secrets: what they hide
        no_secret = self.flood(set(KEY_NAMES), secrets=False, decor_blocks=False)
        hidden = [self.at(x, y) for (x, y) in everything if (x, y) not in no_secret]
        self.secret_loot = Counter(c for c in hidden if c in ITEMS or c in KEY_NAMES or c == '^')
        for c in hidden:
            if c in KEY_NAMES or c in '&=^':
                self.bad('%r is only reachable through a secret wall' % c)
        if used['%'] and not self.secret_loot:
            self.bad('the secret walls hide nothing')
        # -- the boss room
        if used['&'] == 1:
            bx, by = self.cells('&')[0]
            box = [(bx + dx, by + dy) for dx in range(-5, 6) for dy in range(-5, 6)]
            open_n = sum(not self.is_wall(self.at(x, y)) and self.at(x, y) not in DOORS for x, y in box)
            if open_n < 100:
                self.bad('the boss room is small: only %d of the 121 cells round the boss are open' % open_n)
            arena = self.flood(set(KEY_NAMES), secrets=False, decor_blocks=False, start=(bx, by),
                               stop_at_doors=True)
            self.arena = len(arena)
            if not any(self.at(x + dx, y + dy) == '=' for (x, y) in arena for dx, dy in N4):
                self.bad('no exit door opens from the boss room')

    def summary(self):
        lv = self.lv
        used = Counter(c for r in self.rows for c in r)
        z = {ZOMBIES[c]: used[c] for c in ZOMBIES if used[c]}
        total = sum(z.values())
        out = ['%s  "%s" (%s)  %dx%d' % (self.id, lv.get('name'), lv.get('sub', ''), self.w, self.h)]
        out.append('  zombies: %d + boss %s  (%s)' % (total, lv.get('boss'),
                                                     ', '.join('%s %d' % kv for kv in z.items())))
        out.append('  coins: %d coins + %d piles   health: %d + %d medkits   armor: %d   grenades: %d' % (
            used['*'], used['$'], used['h'], used['j'], used['a'], used['n']))
        ammo = ['%s %d' % (ITEMS[c], used[c]) for c in 'blpyz' if used[c]]
        out.append('  ammo: %s   barrels: %d (+%d toxic)   weapons: %s' % (
            ', '.join(ammo) or 'none', used['0'], used['9'], ', '.join(lv.get('weapons', [])) or 'none') + ('   secret gun: %s' % lv['secretGun'] if lv.get('secretGun') else ''))
        doors = '%d doors, %d red, %d blue, %d yellow, %d exit' % (used['+'], used['1'], used['2'], used['3'],
                                                                   used['='])
        keys = getattr(self, 'key_order', [])
        out.append('  %s   keys in order: %s' % (doors, ' -> '.join('%s(step %d)' % (KEY_NAMES[k], s)
                                                                    for k, s in keys) or 'none'))
        loot = getattr(self, 'secret_loot', Counter())
        out.append('  secrets: %d  hiding %s   boss room: %s cells' % (
            used['%'], ', '.join('%s %d' % (ITEMS.get(c, c), n) for c, n in loot.items()) or 'nothing',
            getattr(self, 'arena', '?')))
        return '\n'.join(out)


# ---- Pictures of the maps (PNG, standard library only) -----------------------------------------------------------
def write_png(path, w, h, pix):
    """pix: bytearray of w*h*3 (RGB)."""
    raw = b''.join(b'\x00' + bytes(pix[y * w * 3:(y + 1) * w * 3]) for y in range(h))

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


CELL_COL = {'.': '#3a3530', ':': '#5e3a2c', ',': '#2c5a26', '~': '#1f4f8f',
            '+': '#d08a2a', '1': '#ff2020', '2': '#2a60ff', '3': '#ffd800', '=': '#ff30ff', '%': '#9050c0'}
THING_COL = {'@': '#00ffff', '&': '#ffffff', 'R': '#ff2020', 'B': '#3070ff', 'Y': '#ffe000',
             '0': '#c03010', '9': '#40c020', '^': '#80ff40', '*': '#ffd040', '$': '#ffaa00'}
ZOMBIE_COL = {'w': '#e02020', 'r': '#ff6000', 'c': '#a01010', 'u': '#ff00a0', 'f': '#90c020', 's': '#30d060',
              'x': '#ff9000', 'q': '#4060a0', 'e': '#ff80ff', 'd': '#c07040', 't': '#a08070', 'v': '#8060c0',
              'i': '#303030', 'o': '#60ff60', 'g': '#207040', 'm': '#e0d0c0'}
ITEM_COL = {'h': '#40ff40', 'j': '#00c000', 'a': '#40a0ff', 'b': '#e0e080', 'l': '#ff8060', 'p': '#ff4000',
            'y': '#ffa000', 'z': '#40ffff', 'n': '#607030'}


def render(level, path, cs=10):
    rows, w, h = level.rows, level.w, level.h
    W, H = w * cs, h * cs
    pix = bytearray(W * H * 3)

    def rect(x0, y0, x1, y1, col):
        for yy in range(max(0, y0), min(H, y1)):
            for xx in range(max(0, x0), min(W, x1)):
                i = (yy * W + xx) * 3
                pix[i:i + 3] = bytes(col)
    wall_cols = {}
    for y in range(h):
        for x in range(len(rows[y])):
            c = rows[y][x]
            px, py = x * cs, y * cs
            if c in WALL_CHARS:
                if c not in wall_cols:
                    k = ord(c) * 2654435761 & 0xffffff
                    wall_cols[c] = (130 + (k & 63), 130 + ((k >> 8) & 63), 140 + ((k >> 16) & 63))
                rect(px, py, px + cs, py + cs, wall_cols[c])
                rect(px, py + cs - 1, px + cs, py + cs, tuple(v // 2 for v in wall_cols[c]))
                continue
            # the floor under a thing: what most neighbours have
            base = c
            if c not in FLOORS and c not in DOORS:
                n = Counter(level.at(x + dx, y + dy) for dx, dy in N4)
                fl = [f for f, _ in n.most_common() if f in FLOORS]
                base = fl[0] if fl else '.'
            rect(px, py, px + cs, py + cs, hexrgb(CELL_COL.get(base, '#3a3530')))
            if c in DOORS:
                if c == '%':
                    rect(px + 2, py + 2, px + cs - 2, py + cs - 2, (40, 20, 60))
                continue
            m = cs // 5
            if c in THING_COL:
                col = hexrgb(THING_COL[c])
                if c in '@&=RBY^':
                    rect(px, py, px + cs, py + cs, (0, 0, 0))
                    rect(px + 1, py + 1, px + cs - 1, py + cs - 1, col)
                elif c in '*':
                    rect(px + 3 * m // 2, py + 3 * m // 2, px + cs - 3 * m // 2, py + cs - 3 * m // 2, col)
                else:
                    rect(px + m, py + m, px + cs - m, py + cs - m, col)
            elif c in ZOMBIE_COL:
                rect(px + m, py + m, px + cs - m, py + cs - m, (0, 0, 0))
                rect(px + m + 1, py + m + 1, px + cs - m - 1, py + cs - m - 1, hexrgb(ZOMBIE_COL[c]))
            elif c in ITEM_COL:
                rect(px + m, py + 2 * m, px + cs - m, py + cs - m, hexrgb(ITEM_COL[c]))
            elif c in level.decor:
                solid = level.solid_decor(c)
                col = (150, 110, 70) if solid else (120, 120, 60)
                rect(px + 1, py + 1, px + cs - 1, py + cs - 1, col if solid else hexrgb(CELL_COL['.']))
                if not solid:
                    rect(px + 3, py + 3, px + cs - 3, py + cs - 3, col)
    write_png(path, W, H, pix)


def main(argv):
    png_dir = None
    if '--png' in argv:
        png_dir = argv[argv.index('--png') + 1]
        os.makedirs(png_dir, exist_ok=True)
    try:
        levels = read_levels()
    except (OSError, ValueError) as e:
        print('Cannot read the level files:', e)
        return 1
    failed = 0
    ids = set()
    for n, lv in enumerate(levels, 1):
        L = Level(lv)
        if L.id in ids:
            L.bad('id %r is used twice' % L.id)
        ids.add(L.id)
        try:
            L.check()
        except Exception as e:      # a broken map must not hide the other levels' results
            L.bad('checker error: %r' % e)
        print('Level %d: %s' % (n, L.summary()))
        for note in L.notes:
            print('  note:', note)
        for p in L.problems:
            print('  PROBLEM:', p)
        if L.problems:
            failed += 1
        if png_dir and L.rows:
            out = os.path.join(png_dir, '%d-%s.png' % (n, L.id))
            render(L, out)
            print('  picture:', out)
        print()
    # every gun can be found somewhere (1.0.3): out in a level or behind a secret wall; the starters you always have
    found = {w for lv in levels for w in lv.get('weapons', []) + ([lv['secretGun']] if lv.get('secretGun') else [])}
    never = sorted(WEAPONS - found - {'knuckles', 'machete', 'pistol'})
    if never:
        print('PROBLEM: these guns can\'t be found in any level:', ', '.join(never))
        failed += 1
    total = sum(sum(c in ZOMBIES for r in lv.get('map', []) for c in r) for lv in levels)
    print('%d levels, %d zombies in all. %s' % (len(levels), total,
                                                 'All levels pass.' if not failed else '%d with problems.' % failed))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
