'use strict';
// The world grid: loading a level's map, doors, bumping into walls, line of sight and the zombies' path map.
//
// G.map = { w, h, kind, tex, floor, ceil, water, seen, door }
//   kind[i]  0 = open floor, 1 = wall, 2 = door      (i = y * w + x)
//   tex[i]   the wall texture id of a wall cell
//   floor[i] / ceil[i]  texture ids; ceil -1 = open sky; floor -1 = water (animated)
//   door[i]  the door object of a door cell (or null)
// A door = { x, y, i, axis, open (0 shut .. 1 open), want, lock ('' | 'red' | 'blue' | 'yellow'), exit, secret,
//            tex, jamb, held }. axis 'x' = you walk through it going east/west, so the door itself is a
// north-south panel in the middle of the cell (and the other way round for 'y'). It slides sideways into the wall.

const K_OPEN = 0, K_WALL = 1, K_DOOR = 2;
const DOOR_SPEED = 2.2;        // a door opens or shuts in about half a second
const DOOR_WAIT = 3.5;         // seconds a door stays open after the last one went through
const KEY_COLS = table({ red: '#ff4040', blue: '#4aa8ff', yellow: '#ffd23f' });
const LOCKS = table({ '1': 'red', '2': 'blue', '3': 'yellow' });
const FLOORS = '.,:~';

// ---- Texture ids -------------------------------------------------------------------
// Every texture gets a number, so the map can keep numbers in typed arrays.
const TEXLIST = [], TEX_ID = table({});
function texId(name) {
  if (own(TEX_ID, name)) return TEX_ID[name];
  const p = (typeof TEX !== 'undefined' && own(TEX, name)) ? TEX[name] : missingTex();
  TEX_ID[name] = TEXLIST.length; TEXLIST.push(p);
  return TEX_ID[name];
}
function missingTex() {   // a texture someone forgot: grey and purple squares
  if (missingTex.p) return missingTex.p;
  return (missingTex.p = makePic(64, 64, (c) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = (x + y) % 2 ? '#5a4a6a' : '#3a3a44'; c.fillRect(x * 8, y * 8, 8, 8); }
  }));
}

// ---- Loading a level -----------------------------------------------------------------
// Returns { map, things: [{ ch, x, y }], start: { x, y, a } }.
function loadMap(L) {
  const rows = L.map, h = rows.length, w = Math.max(...rows.map(r => r.length));
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? '#' : (rows[y][x] || '#'));
  const isWallCh = ch => ch === '#' || (ch >= 'A' && ch <= 'Z' && ch !== 'R' && ch !== 'B' && ch !== 'Y');
  const isDoorCh = ch => '+123=%'.includes(ch);
  const n = w * h;
  const M = {
    w, h, kind: new Uint8Array(n), tex: new Uint16Array(n), floor: new Int32Array(n), ceil: new Int32Array(n),
    water: new Uint8Array(n), seen: new Uint8Array(n), door: new Array(n).fill(null), out: new Uint8Array(n),
    fh: new Float32Array(n), ftop: new Int32Array(n), fside: new Int32Array(n),   // raised floors (ledges, stairs: loadRaised)
  };
  const wallTex = ch => texId((L.walls && own(L.walls, ch) && L.walls[ch]) || (L.walls && L.walls['#']) || 'concrete');
  // Which floor each walkable cell has: its own char, or (things and doors) what most of its neighbours have.
  const fk = new Array(n).fill('');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const ch = at(x, y); if (FLOORS.includes(ch)) fk[y * w + x] = ch; }
  for (let pass = 0; pass < 64; pass++) {
    let changed = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, ch = at(x, y);
      if (fk[i] || isWallCh(ch)) continue;
      const cnt = {};
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const f = fk[ny * w + nx];
        if (f) cnt[f] = (cnt[f] || 0) + 1;
      }
      let best = '', bn = 0;
      for (const f in cnt) if (cnt[f] > bn || (cnt[f] === bn && f === '.')) { best = f; bn = cnt[f]; }
      if (best) { fk[i] = best; changed = true; }
    }
    if (!changed) break;
  }
  const floorOf = { '.': texId(L.floor || 'floor_tile'), ',': texId(L.outFloor || L.floor || 'asphalt'), ':': texId(L.floor2 || L.floor || 'floor_tile') };
  const ceilOf = { '.': texId(L.ceil || 'ceil_concrete'), ',': -1, ':': texId(L.ceil2 || L.ceil || 'ceil_concrete') };
  const things = [];
  let start = { x: 1.5, y: 1.5, a: 0 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, ch = at(x, y), border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
    if (isWallCh(ch) || border) { M.kind[i] = K_WALL; M.tex[i] = wallTex(isWallCh(ch) ? ch : '#'); continue; }
    const f = fk[i] || '.';
    if (f === '~') { M.water[i] = 1; M.floor[i] = -1; M.ceil[i] = ceilOf['.']; }
    else { M.floor[i] = floorOf[f]; M.ceil[i] = ceilOf[f]; }
    if (f === ',') M.out[i] = 1;
    if (isDoorCh(ch)) {
      M.kind[i] = K_DOOR;
      const ns = isWallCh(at(x, y - 1)) && isWallCh(at(x, y + 1));
      const d = { x, y, i, axis: ns ? 'x' : 'y', open: 0, want: 0, wait: 0, lock: LOCKS[ch] || '', exit: ch === '=', secret: ch === '%', tex: 0, jamb: texId('door_track') };
      if (ch === '+') d.tex = texId('door');
      else if (d.lock) d.tex = texId('door_' + d.lock);
      else if (d.exit) { d.tex = texId('exit_locked'); d.texOpen = texId('exit'); }
      else {   // a secret wall looks like the wall next to it
        const nb = ns ? [at(x, y - 1), at(x, y + 1)] : [at(x - 1, y), at(x + 1, y)];
        d.tex = wallTex(nb[0]); d.jamb = d.tex;
      }
      M.door[i] = d;
      continue;
    }
    if (ch === '@') { start = { x: x + 0.5, y: y + 0.5, a: (L.face || 0) * Math.PI / 180 }; continue; }
    if (!FLOORS.includes(ch)) things.push({ ch, x: x + 0.5, y: y + 0.5 });
  }
  loadRaised(L, M, w, h);
  return { map: M, things, start };
}
// ---- Ledges, stairs and the high ground (1.0) ----
// L.raised = rows like the map (same size): '1'..'8' = a floor raised by that many quarters of a wall (4 = as high as
// a wall, 8 = twice), anything else = the ground. Stairs are cells going up a quarter at a time (a body walks up
// STEP at most). The tops use L.ledge.top, the sides L.ledge.side; L.ledges = { char: [height, top, side] } adds
// kinds with their own textures (a truck's trailer, a rooftop). Indoors (under a ceiling) a floor may only be raised
// a quarter (the ceiling stays at 1).
const STEP = 0.3;
const RAISED_MAX = 2;
function loadRaised(L, M, w, h) {
  M.anyRaised = false;
  if (!Array.isArray(L.raised)) return;
  const lg = L.ledge || {}, top = texId(lg.top || 'concrete_floor'), side = texId(lg.side || 'concrete');
  const kinds = table({});
  if (L.ledges) for (const ch in L.ledges) if (own(L.ledges, ch)) { const k = L.ledges[ch]; kinds[ch] = [Number(k[0]) || 0, texId(k[1] || lg.top || 'concrete_floor'), texId(k[2] || lg.side || 'concrete')]; }
  for (let y = 0; y < h && y < L.raised.length; y++) {
    const row = String(L.raised[y] || '');
    for (let x = 0; x < w && x < row.length; x++) {
      const ch = row[x], i = y * w + x;
      if (M.kind[i] === K_WALL) continue;
      let hh = 0, t = top, sd = side;
      if (ch >= '1' && ch <= '8') hh = (ch.charCodeAt(0) - 48) * 0.25;
      else if (own(kinds, ch)) [hh, t, sd] = kinds[ch];
      if (!(hh > 0)) continue;
      M.fh[i] = Math.min(hh, M.out[i] ? RAISED_MAX : 0.25); M.ftop[i] = t; M.fside[i] = sd;
      M.anyRaised = true;
    }
  }
}
// How high the floor is in cell i (0 = the ground; walls and the outside count as 0).
const floorH = i => (i < 0 ? 0 : G.map.fh[i]);
const floorAt = (x, y) => floorH(cellAt(x, y));
// The highest floor under a round body at (x, y): you stand on a ledge until you're right off it.
function groundAt(x, y, r) {
  const M = G.map; if (!M.anyRaised) return 0;
  const k = r * 0.7, x0 = Math.floor(x - k), x1 = Math.floor(x + k), y0 = Math.floor(y - k), y1 = Math.floor(y + k);
  let g = 0;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) { const i = cellAt(cx, cy); if (i >= 0 && cellFree(i) && M.fh[i] > g) g = M.fh[i]; }
  return g;
}
// After moving: step up or down (a stair at most); a bigger drop is a fall (fallStep, every frame).
function settleZ(o, r) {
  if (!G.map.anyRaised) { o.gz = 0; return; }
  const g = groundAt(o.x, o.y, r), cur = o.gz || 0;
  if (g >= cur - STEP) { o.gz = g; o.fallV = 0; }
}
// Falling off a ledge. Returns how far it fell when it lands (0 while still in the air or standing).
function fallStep(o, r, dt) {
  if (!G.map.anyRaised) return 0;
  const g = groundAt(o.x, o.y, r), cur = o.gz || 0;
  if (cur <= g + 1e-4) { if (cur < g) o.gz = g; return 0; }
  if (!o.fallFrom) o.fallFrom = cur;
  o.fallV = (o.fallV || 0) + 16 * dt;
  o.gz = Math.max(g, cur - o.fallV * dt);
  if (o.gz <= g) { const fell = o.fallFrom - g; o.fallV = 0; o.fallFrom = 0; return fell; }
  return 0;
}
// Can a body walk from cell a to cell b? Up a stair at most; down any drop.
const climbOk = (a, b) => G.map.fh[b] <= G.map.fh[a] + STEP;
// Is the point (x, y, z) inside something solid (a wall, a shut door, a raised floor, an indoor ceiling)?
function solidAt(x, y, z) {
  const i = cellAt(x, y), M = G.map;
  if (i < 0) return true;
  const k = M.kind[i];
  if (k === K_WALL) return z < (G.tallH ? G.tallH[M.tex[i]] || 1 : 1);
  if (k === K_DOOR && M.door[i].open < 0.5) return z < 1;
  return z < M.fh[i] || (!M.out[i] && z > 1);
}
// The height of the eyes of a body standing at o (players: EYE above the floor they stand on).
const eyeOf = o => (o.gz || 0) + EYE;

// ---- Asking the grid ------------------------------------------------------------------
const cellAt = (x, y) => { const M = G.map; x |= 0; y |= 0; return x < 0 || y < 0 || x >= M.w || y >= M.h ? -1 : y * M.w + x; };
// Can a body stand in this cell? Doors count once they are most of the way open.
function cellFree(i) {
  if (i < 0) return false;
  const k = G.map.kind[i];
  return k === K_OPEN || (k === K_DOOR && G.map.door[i].open > 0.85);
}
// Does this cell stop a bullet or a look? (A door half open lets you see through.)
function cellBlocks(i) {
  if (i < 0) return true;
  const k = G.map.kind[i];
  return k === K_WALL || (k === K_DOOR && G.map.door[i].open < 0.5);
}

// Line of sight between two points (walls and shut doors block it).
// With raised floors, the look goes from eye to eye (az, bz: heights; by default the floor there + 0.5) and a ledge in
// between can hide one from the other.
function canSee(ax, ay, bx, by, az, bz) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
  if (d < 0.01) return true;
  if (rayDist(ax, ay, dx / d, dy / d, d) < d - 0.01) return false;
  if (!G.map.anyRaised) return true;
  if (az === undefined) az = floorAt(ax, ay) + 0.5;
  if (bz === undefined) bz = floorAt(bx, by) + 0.5;
  return !ledgeBlocks(ax, ay, az, dx / d, dy / d, d, (bz - az) / d);
}
// Does a straight line (slope s per cell) from (x, y, z) run into a raised floor before distance max?
function ledgeBlocks(x, y, z, dx, dy, max, s) {
  const M = G.map;
  let mx = x | 0, my = y | 0;
  const ddx = Math.abs(1 / (dx || 1e-9)), ddy = Math.abs(1 / (dy || 1e-9));
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  let sdx = (dx < 0 ? x - mx : mx + 1 - x) * ddx, sdy = (dy < 0 ? y - my : my + 1 - y) * ddy;
  for (let n = 0; n < 200; n++) {
    let t;
    if (sdx < sdy) { t = sdx; sdx += ddx; mx += sx; } else { t = sdy; sdy += ddy; my += sy; }
    if (t >= max - 0.05) return false;
    if (mx < 0 || my < 0 || mx >= M.w || my >= M.h) return false;
    const f = M.fh[my * M.w + mx];
    if (f > 0 && (z + s * t < f - 0.02 || z + s * Math.min(max, Math.min(sdx, sdy)) < f - 0.02)) return true;
  }
  return false;
}
// How far a straight line from (x, y) going (dx, dy) (a unit vector) travels before it hits a wall or a shut door.
function rayDist(x, y, dx, dy, max = 64) {
  const M = G.map;
  let mx = x | 0, my = y | 0;
  const ddx = Math.abs(1 / (dx || 1e-9)), ddy = Math.abs(1 / (dy || 1e-9));
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  let sdx = (dx < 0 ? x - mx : mx + 1 - x) * ddx, sdy = (dy < 0 ? y - my : my + 1 - y) * ddy;
  for (let n = 0; n < 200; n++) {
    let t, side;
    if (sdx < sdy) { t = sdx; sdx += ddx; mx += sx; side = 0; } else { t = sdy; sdy += ddy; my += sy; side = 1; }
    if (t > max) return max;
    if (mx < 0 || my < 0 || mx >= M.w || my >= M.h) return t;
    const i = my * M.w + mx;
    if (cellBlocks(i)) {
      if (M.kind[i] === K_DOOR) {   // doors sit in the middle of their cell (the same test as the 3D view)
        const across = M.door[i].axis === 'x' ? 0 : 1;
        if (side !== across) continue;
        const tm = t + 0.5 * (across === 0 ? ddx : ddy);
        if (tm > (across === 0 ? sdy : sdx)) continue;   // leaves the cell before it reaches the panel
        return Math.min(max, tm);
      }
      return t;
    }
  }
  return max;
}

// ---- Moving round things (players, zombies) ---------------------------------------------
// Moves o (with o.x, o.y) by (dx, dy) as a circle of radius r, sliding along walls.
function moveBody(o, dx, dy, r) {
  if (G.map.anyRaised && floorH(cellAt(o.x, o.y)) > (o.gz || 0) + STEP) o.gz = groundAt(o.x, o.y, r);   // put there by a jump in position (a respawn, Wi-Fi)
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (r * 0.8)));
  for (let s = 0; s < steps; s++) {
    o.x += dx / steps; pushOut(o, r);
    o.y += dy / steps; pushOut(o, r);
  }
  if (G.map.anyRaised) settleZ(o, r);
}
function pushOut(o, r) {
  const x0 = Math.floor(o.x - r), x1 = Math.floor(o.x + r), y0 = Math.floor(o.y - r), y1 = Math.floor(o.y + r);
  const M = G.map, gz = (o.gz || 0) + STEP;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const ci = cellAt(cx, cy);
    if (cellFree(ci) && !(M.anyRaised && M.fh[ci] > gz)) continue;
    const nx = clamp(o.x, cx, cx + 1), ny = clamp(o.y, cy, cy + 1);
    let ex = o.x - nx, ey = o.y - ny;
    const d = Math.hypot(ex, ey);
    if (d >= r) continue;
    if (d < 1e-6) {   // the centre is inside the wall: push out the shortest way
      const l = o.x - cx, rr2 = cx + 1 - o.x, t = o.y - cy, b = cy + 1 - o.y, m = Math.min(l, rr2, t, b);
      if (m === l) o.x = cx - r; else if (m === rr2) o.x = cx + 1 + r; else if (m === t) o.y = cy - r; else o.y = cy + 1 + r;
      continue;
    }
    o.x = nx + ex / d * r; o.y = ny + ey / d * r;
  }
  // solid decorations and barrels
  const cx = o.x | 0, cy = o.y | 0;
  for (let yy = cy - 1; yy <= cy + 1; yy++) for (let xx = cx - 1; xx <= cx + 1; xx++) {
    const i = cellAt(xx, yy); if (i < 0) continue;
    const list = G.solid[i]; if (!list) continue;
    for (const s of list) {
      if (s.gone || !s.r || Math.abs((s.gz || 0) - (o.gz || 0)) > 0.5) continue;   // on another floor
      const ex = o.x - s.x, ey = o.y - s.y, d = Math.hypot(ex, ey), min = r + s.r;
      if (d >= min) continue;
      if (d < 1e-6) { o.x += min; continue; }
      o.x = s.x + ex / d * min; o.y = s.y + ey / d * min;
    }
  }
}
function addSolid(s) { const i = cellAt(s.x, s.y); if (i < 0) return; (G.solid[i] || (G.solid[i] = [])).push(s); }
function removeSolid(s) { const i = cellAt(s.x, s.y); const l = i >= 0 && G.solid[i]; if (l) { const k = l.indexOf(s); if (k >= 0) l.splice(k, 1); } }

// ---- Doors -----------------------------------------------------------------------------
// Someone (a player, or a zombie when zombie = true) bumps into the door in cell i.
// Returns '' if it opens (or is already opening), or why it can't.
function tryDoor(i, who, zombie) {
  const d = G.map.door[i]; if (!d) return 'no';
  if (d.exit) {
    if (zombie) return 'locked';
    if (G.bossAlive) return 'boss';
    return 'exit';
  }
  if (d.secret) {
    if (zombie) return 'locked';
    if (!d.found) { d.found = true; G.secretsFound++; Sound.play('secret'); toast('A SECRET!', '#ffd23f'); }
    d.want = 1; d.stay = true; return '';
  }
  if (d.lock) {
    if (zombie) return 'locked';
    if (!who.keys[d.lock]) return d.lock;
  }
  if (d.want < 1 && d.open < 0.05) Sound.play('door', { x: d.x + 0.5, y: d.y + 0.5 });
  d.want = 1; d.wait = DOOR_WAIT;
  return '';
}
function updateDoors(dt) {
  for (const d of G.doors) {
    if (d.want) {
      if (!d.stay) {
        // someone standing in the doorway keeps it open
        let busy = false;
        for (const p of G.players) if (!p.dead && Math.abs(p.x - (d.x + 0.5)) < 0.5 + p.r && Math.abs(p.y - (d.y + 0.5)) < 0.5 + p.r) busy = true;
        if (!busy) { const near = G.zgrid && G.zgrid[d.i]; if (near && near.length) busy = true; }
        if (busy) d.wait = DOOR_WAIT;
        d.wait -= dt;
        if (d.wait <= 0 && d.open >= 1) { d.want = 0; Sound.play('door', { x: d.x + 0.5, y: d.y + 0.5 }); }
      }
    }
    d.open = approach(d.open, d.want, DOOR_SPEED * dt);
  }
}
// The cell a body at (x, y) facing angle a is pushing into (for opening doors you walk into).
function doorAhead(x, y, a, reach) {
  for (const k of [0.4, reach]) {
    const i = cellAt(x + Math.cos(a) * k, y + Math.sin(a) * k);
    if (i >= 0 && G.map.kind[i] === K_DOOR) return i;
  }
  // also any door cell touching the body (walking into it at an angle)
  return -1;
}

// ---- The zombies' path map ---------------------------------------------------------------
// A "flow field": for every cell, how many steps it is to the nearest living player. A zombie that can't see
// anyone walks to the next cell with a smaller number, so it finds its way round walls and through doors.
// Zombies may open plain doors, not keycard doors, secret walls or the exit.
function zombiePassable(i) {
  const M = G.map, k = M.kind[i];
  if (k === K_OPEN) return true;
  if (k !== K_DOOR) return false;
  const d = M.door[i];
  return d.open > 0.85 || (!d.lock && !d.secret && !d.exit);
}
function buildFlow() {
  const M = G.map, n = M.w * M.h;
  if (!G.flow || G.flow.length !== n) G.flow = new Uint16Array(n);
  const F = G.flow, q = G.flowQ || (G.flowQ = new Int32Array(n));
  F.fill(65535);
  let head = 0, tail = 0;
  for (const p of G.players) {
    if (p.dead) continue;
    const i = cellAt(p.x, p.y);
    if (i >= 0 && F[i] !== 0) { F[i] = 0; q[tail++] = i; }
  }
  const R = M.anyRaised, fh = M.fh;   // (a zombie in cell j walks to cell i: up a stair at most, down any drop)
  while (head < tail) {
    const i = q[head++], x = i % M.w, y = (i / M.w) | 0, nd = F[i] + 1;
    if (nd > 200) continue;
    if (x > 0 && F[i - 1] > nd && zombiePassable(i - 1) && (!R || fh[i] <= fh[i - 1] + STEP)) { F[i - 1] = nd; q[tail++] = i - 1; }
    if (x < M.w - 1 && F[i + 1] > nd && zombiePassable(i + 1) && (!R || fh[i] <= fh[i + 1] + STEP)) { F[i + 1] = nd; q[tail++] = i + 1; }
    if (y > 0 && F[i - M.w] > nd && zombiePassable(i - M.w) && (!R || fh[i] <= fh[i - M.w] + STEP)) { F[i - M.w] = nd; q[tail++] = i - M.w; }
    if (y < M.h - 1 && F[i + M.w] > nd && zombiePassable(i + M.w) && (!R || fh[i] <= fh[i + M.w] + STEP)) { F[i + M.w] = nd; q[tail++] = i + M.w; }
  }
}
// Where a zombie in cell i should head next: the centre of the best neighbouring cell (null = nowhere better).
function flowStep(x, y) {
  const M = G.map, F = G.flow, cx = x | 0, cy = y | 0, i = cy * M.w + cx;
  if (!F || i < 0 || i >= F.length) return null;
  let best = F[i], bx = -1, by = -1;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= M.w || ny >= M.h) continue;
    const j = ny * M.w + nx;
    let v = F[j];
    if (v === 65535) continue;
    if (M.anyRaised && !climbOk(i, j)) continue;   // a ledge too high to step up
    if (dx && dy) {   // diagonal: only if both sides are free (no cutting corners)
      if (!zombiePassable(cy * M.w + nx) || !zombiePassable(ny * M.w + cx)) continue;
      if (M.anyRaised && (M.fh[j] !== M.fh[i] || M.fh[cy * M.w + nx] !== M.fh[i] || M.fh[ny * M.w + cx] !== M.fh[i])) continue;
      v += 0.4;
    }
    if (v < best) { best = v; bx = nx; by = ny; }
  }
  return bx < 0 ? null : { x: bx + 0.5, y: by + 0.5, d: best };
}
