'use strict';
// Helpers for testing in a browser (not part of the game). In the page's console:
//   const s = document.createElement('script'); s.src = 'tools/test_helpers.js'; document.body.appendChild(s);
// then for example: view(3, { out: true, gun: 'rifle', zombies: ['walker', 'brute'] }); botStep(20)
// G.testing stops the game pausing itself when the window is hidden. God mode stops damage.
G.testing = true;

// Jump into level lv at a spot with a long view (opts.out: outdoors only; opts.seed: another spot),
// holding opts.gun, with opts.zombies standing in front of you (awake).
window.view = function (lv, opts = {}) {
  startLevel(lv); hideAll(); G.state = 'play'; G.godMode = opts.god !== false; G.banner = null;
  const p = G.me, M = G.map;
  if (opts.out !== undefined || opts.seed) {
    const rnd = seeded(opts.seed || 3); let best = null, bs = -1;
    for (let k = 0; k < 500; k++) {
      const i = Math.floor(rnd() * M.w * M.h);
      if (M.kind[i] || (opts.out && !M.out[i])) continue;
      const x = i % M.w + 0.5, y = (i / M.w | 0) + 0.5;
      for (let a = 0; a < 6.28; a += 0.4) { const d = Math.min(14, rayDist(x, y, Math.cos(a), Math.sin(a), 20)); if (d > bs) { bs = d; best = { x, y, a }; } }
    }
    Object.assign(p, best);
  }
  if (opts.a !== undefined) p.a = opts.a;
  if (opts.gun) { if (!p.owned.includes(opts.gun)) p.owned.push(opts.gun); p.weapon = opts.gun; for (const k in p.ammo) p.ammo[k] = 99; }
  if (opts.zombies) {
    for (const z of G.zombies) if (!z.T.boss) z.x = -50;
    opts.zombies.forEach((t, k) => {
      const d = 2.5 + k * 0.8, sd = ((k * 7) % 5 - 2) * 0.6;
      const x = p.x + Math.cos(p.a) * d - Math.sin(p.a) * sd, y = p.y + Math.sin(p.a) * d + Math.cos(p.a) * sd;
      if (cellFree(cellAt(x, y))) { const z = spawnZombie(t, x, y, { awake: true }); if (z) z.cd = 9; }
    });
  }
  for (let i = 0; i < 2; i++) step(1 / 60);
  render();
  return { at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.a.toFixed(2)] };
};

// A simple bot for secs seconds: turns to the nearest zombie it can see and fires.
window.botStep = function (secs) {
  const p = G.me, n = Math.round(secs * 60);
  for (let i = 0; i < n && G.state === 'play'; i++) {
    let best = null, bd = 1e9;
    for (const z of G.zombies) {
      if (z.state === 'dead' || z.state === 'hang') continue;
      const d = Math.hypot(z.x - p.x, z.y - p.y);
      if (d < bd && d < 14 && canSee(p.x, p.y, z.x, z.y)) { bd = d; best = z; }
    }
    if (best) { p.a = Math.atan2(best.y - p.y, best.x - p.x); mouseDown = true; } else mouseDown = false;
    step(1 / 60);
  }
  mouseDown = false;
  return { kills: G.kills, goal: G.killGoal, hp: p.hp, armor: p.armor, coins: p.coins, dead: p.dead, state: G.state };
};

// Plays a whole level by itself (god mode): walks to each keycard, then to the boss, then out of the exit,
// shooting any zombie it can see on the way. Shows that the level really works in the game, door by door.
// Returns what happened; stuck = where it got stuck.
window.autoPlay = function (lv, maxSecs = 900) {
  view(lv, { gun: 'minigun' });
  const p = G.me, M = G.map, log = [];
  const passable = i => {
    const k = M.kind[i];
    if (k === K_OPEN) return !(G.solid[i] && G.solid[i].some(o => o.r && !o.gone));   // not through desks, cars...
    if (k !== K_DOOR) return false;
    const d = M.door[i];
    if (d.secret) return false;
    if (d.lock && !p.keys[d.lock]) return false;
    if (d.exit && G.bossAlive) return false;
    return true;
  };
  const path = (tx, ty) => {   // breadth-first path from you to (tx, ty)
    const n = M.w * M.h, prev = new Int32Array(n).fill(-1), q = [cellAt(p.x, p.y)], goal = cellAt(tx, ty);
    prev[q[0]] = q[0];
    for (let h = 0; h < q.length; h++) {
      const i = q[h]; if (i === goal) break;
      for (const j of [i - 1, i + 1, i - M.w, i + M.w]) if (j >= 0 && j < n && prev[j] < 0 && (passable(j) || j === goal)) { prev[j] = i; q.push(j); }
    }
    if (prev[goal] < 0) return null;
    const out = []; for (let i = goal; i !== prev[i]; i = prev[i]) out.push(i);
    return out.reverse();
  };
  let t = 0, stuckT = 0, lastD = 1e9;
  const goal = () => {
    const key = G.items.find(it => it.I && it.I.key && path(it.x, it.y));
    if (key) return { x: key.x, y: key.y, what: 'key ' + key.I.key };
    if (G.bossAlive) { const b = G.zombies.find(z => z.T.boss && z.state !== 'dead'); if (b) return { x: b.x, y: b.y, what: 'boss', boss: b }; }
    const ex = G.doors.find(d => d.exit);
    return { x: ex.x + 0.5, y: ex.y + 0.5, what: 'exit' };
  };
  let last = '';
  while (t < maxSecs && G.state === 'play') {
    for (const k in p.ammo) p.ammo[k] = 99;
    const g = goal();
    if (g.what !== last) { log.push(`${Math.round(t)}s: going to ${g.what}`); last = g.what; lastD = 1e9; stuckT = 0; }
    // a zombie in sight and close? shoot it
    let foe = null, fd = 1e9;
    for (const z of G.zombies) { if (z.state === 'dead' || z.state === 'hang') continue; const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < 9 && d < fd && canSee(p.x, p.y, z.x, z.y)) { fd = d; foe = z; } }
    if (foe && (fd < 5 || g.boss)) { p.a = Math.atan2(foe.y - p.y, foe.x - p.x); mouseDown = true; keys.KeyW = false; }
    else {
      mouseDown = !!foe; if (foe) p.a = Math.atan2(foe.y - p.y, foe.x - p.x);
      const pa = path(g.x, g.y);
      if (pa && pa.length > 1) {
        const nx = pa[1] % M.w + 0.5, ny = (pa[1] / M.w | 0) + 0.5;
        if (!foe) p.a = Math.atan2(ny - p.y, nx - p.x);
        else { const a = Math.atan2(ny - p.y, nx - p.x); p.vx = Math.cos(a) * WALK; p.vy = Math.sin(a) * WALK; }
        keys.KeyW = !foe;
      } else { keys.KeyW = true; p.a = Math.atan2(g.y - p.y, g.x - p.x); }
    }
    for (let i = 0; i < 6; i++) step(1 / 60);
    t += 0.1;
    const pl = path(g.x, g.y), d = pl ? pl.length : Math.hypot(g.x - p.x, g.y - p.y) + 999;   // progress = steps left on the path
    if (d < lastD) { lastD = d; stuckT = 0; } else stuckT += 0.1;
    if (stuckT > 25 && !foe) { log.push(`STUCK at ${p.x.toFixed(1)},${p.y.toFixed(1)} going to ${g.what}`); break; }
  }
  keys.KeyW = false; mouseDown = false;
  return { level: LEVELS[lv].name, state: G.state, secs: Math.round(t), kills: G.kills + '/' + G.killGoal, log };
};
