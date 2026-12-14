'use strict';
// Weapons, shooting, things flying through the air (rockets, grenades, flames, zombie spit), explosions and
// the little particles. Real calibres are fine in names; real brand names are not.

// dmg = per bullet (pellets = bullets per shot), cd = seconds between shots, spread = radians, pierce = extra
// zombies a bullet goes through, ammo = which ammo it uses (none = never runs out), auto = hold to keep firing.
// Every weapon has a special (v0.6, the owner: "if each of them had a special thing they did to bad guys"), shown in
// the shop and when you pick it up: stun = seconds a hit stops a zombie (not bosses), slow = [speed x, seconds],
// headMul = headshot damage (default HEADSHOT), finisher = cuts down a zombie below that share of its health, ap = goes
// through riot shields, blastBack = shotgun pellets knock back and stun, dance = the minigun holds zombies in place,
// shock = the rocket's shockwave, dust = laser kills turn to dust, flare = fires a burning flare.
const WEAPONS = table({
  knuckles:    { name: 'Brass Knuckles', melee: true, punch: true, dmg: 22, reach: 0.95, arc: 0.6, cd: 0.34, knock: 1.6, price: 0, sound: 'jab', hit: 'punch', slot: 1, stun: 0.5, special: 'DAZE: every punch stuns a zombie for a moment' },
  machete:     { name: 'Machete', melee: true, dmg: 42, reach: 1.15, arc: 0.8, cd: 0.46, knock: 1.6, price: 0, sound: 'sword', hit: 'slice', slot: 1, finisher: 0.35, special: 'FINISHER: cuts down a badly hurt zombie in one swing' },
  bat:         { name: 'Baseball Bat', melee: true, dmg: 36, reach: 1.2, arc: 0.85, cd: 0.5, knock: 3.5, price: 40, sound: 'bat', hit: 'bonk', slot: 1, special: 'HOME RUN: knocks zombies flying' },
  axe:         { name: 'Fire Axe', melee: true, dmg: 85, reach: 1.2, arc: 0.7, cd: 0.62, knock: 2, price: 150, sound: 'axe', hit: 'chop', slot: 1, stun: 0.7, special: 'KNOCKDOWN: knocks zombies off their feet' },
  saber:       { name: 'Laser Sword', melee: true, dmg: 130, reach: 1.55, arc: 0.9, cd: 0.42, knock: 1.5, price: 700, sound: 'saber', hit: 'saberhit', cuts: true, slot: 1, special: 'CUTS THROUGH SHIELDS: riot shields are no help' },
  pistol:      { name: '9mm Pistol', dmg: 20, cd: 0.3, spread: 0.012, ammo: 'bullets', price: 0, sound: 'pistol', slot: 2, headMul: 3, special: 'STEADY AIM: headshots do triple damage' },
  magnum:      { name: '.44 Magnum', dmg: 95, cd: 0.62, spread: 0.008, pierce: 2, ammo: 'bullets', price: 250, sound: 'magnum', slot: 2, knock: 3, stun: 0.6, special: 'HAND CANNON: goes through 3 zombies and knocks them down' },
  flaregun:    { name: 'Flare Gun', dmg: 45, cd: 0.8, ammo: 'shells', price: 120, sound: 'glaunch', slot: 2, flare: true, special: 'FLARE: sets zombies on fire, and the flare lights up the dark' },
  shotgun:     { name: 'Pump Shotgun', dmg: 13, pellets: 8, cd: 0.85, spread: 0.085, ammo: 'shells', price: 60, sound: 'shotgun', slot: 3, knock: 1.5, blastBack: 1, special: 'BLAST BACK: knocks zombies back and stuns them' },
  smg:         { name: 'SMG', dmg: 14, cd: 0.075, spread: 0.035, ammo: 'bullets', auto: true, price: 150, sound: 'smg', slot: 4, slow: [0.5, 0.6], special: 'SLOWDOWN: every hit slows a zombie down' },
  rifle:       { name: '7.62 Battle Rifle', dmg: 44, cd: 0.14, spread: 0.008, pierce: 3, ap: true, ammo: 'bullets', auto: true, price: 300, sound: 'rifle', slot: 4, special: 'ARMOR PIERCING: goes through 4 zombies, even riot shields' },
  autoshotgun: { name: 'Auto Shotgun', dmg: 13, pellets: 8, cd: 0.27, spread: 0.1, ammo: 'shells', auto: true, price: 450, sound: 'autoshotgun', slot: 3, knock: 1.2, blastBack: 0.7, special: 'BLAST BACK: a wall of pellets that pushes the crowd back' },
  flamer:      { name: 'Flamethrower', dmg: 10, cd: 0.05, ammo: 'fuel', auto: true, flame: true, price: 550, slot: 5, special: 'SPREADING FIRE: burning zombies set others alight' },
  rocket:      { name: 'Rocket Launcher', dmg: 150, blast: 2.5, cd: 0.9, ammo: 'rockets', price: 750, sound: 'rocket', slot: 6, rocket: true, special: 'SHOCKWAVE: throws zombies back and blasts them apart' },
  minigun:     { name: '7.62 Minigun', dmg: 24, cd: 0.045, spread: 0.05, pierce: 1, ammo: 'bullets', auto: true, spin: 0.45, price: 1000, sound: 'mini', slot: 4, dance: true, knock: 0.3, special: 'CHAIN GUN DANCE: zombies under fire freeze and get shot full of holes' },
  laser:       { name: 'Laser Cannon', dmg: 170, cd: 0.5, pierce: 12, ammo: 'cells', price: 1400, sound: 'laser', slot: 7, beam: true, special: 'DISINTEGRATE: burns through everything; kills turn to glowing dust' },
});
const WEAPON_ORDER = ['knuckles', 'machete', 'bat', 'axe', 'saber', 'pistol', 'flaregun', 'magnum', 'shotgun', 'autoshotgun', 'smg', 'rifle', 'minigun', 'flamer', 'rocket', 'laser'];
const STARTER = ['knuckles', 'machete', 'pistol'];   // everyone has these; they can't be sold
// Ammo matters (the owner asked for it): every gun uses some, even the pistol. max = the most you can carry (doubled
// in v0.5: enough in one gun for a level, and it builds up between levels),
// pick = an ammo box in the level, give = what a new gun comes with, drop = a little clip some zombies drop.
const AMMO = table({
  bullets: { name: 'BULLETS', max: 400, pick: 30, give: 60, drop: 10, col: '#ffd23f', spr: 'bullets' },
  shells:  { name: 'SHELLS', max: 100, pick: 10, give: 16, drop: 4, col: '#ff7a59', spr: 'shells' },
  rockets: { name: 'ROCKETS', max: 40, pick: 3, give: 6, drop: 1, col: '#ff5a5a', spr: 'rockets' },
  fuel:    { name: 'FUEL', max: 400, pick: 40, give: 80, drop: 20, col: '#ff9a3a', spr: 'fuel' },
  cells:   { name: 'CELLS', max: 200, pick: 15, give: 30, drop: 6, col: '#5ab0ff', spr: 'cells' },
});
const PISTOL_MIN = 60;   // the pistol starts every level with at least this many bullets, so you're never stuck
const GRENADE = { dmg: 160, blast: 2.7, fuse: 1.6, max: 9 };

// ---- Aiming (v0.10, the owner: "with some guns, like, the range is different, but there should be a way to like aim and
// kind of zoom in... It can't be right click") ----
// Hold Z (the right stick's click or the AIM button toggle it): the view zooms in by the gun's ZOOM, shots spread a lot
// less, and you walk slower. Scoped guns (the rifle, the laser) show a scope instead of the gun. Melee doesn't aim.
const ZOOM = table({ pistol: 1.35, flaregun: 1.3, magnum: 1.6, shotgun: 1.25, autoshotgun: 1.25, smg: 1.4, rifle: 2.6, minigun: 1.3, flamer: 1.15, rocket: 1.6, laser: 2.2 });
const SCOPED = new Set(['rifle', 'laser']);
const zoomOf = p => 1 + ((own(ZOOM, p.weapon) ? ZOOM[p.weapon] : 1) - 1) * (p.aimK || 0);

// ---- Shooting ----
function updateWeapon(p, dt, firing) {
  const wp = WEAPONS[p.weapon];
  p.aimK = approach(p.aimK || 0, p.aiming && !wp.melee && !(p.switchT > 0) && !p.dead ? 1 : 0, dt * 7);
  p.cool -= dt;
  p.kick = Math.max(0, p.kick - dt * (wp.auto ? 9 : 4));
  p.flash = Math.max(0, p.flash - dt * 12);
  // G.ghost: a Wi-Fi friend's own device only shows the gun (the host does the real hits: js/netgame.js)
  if (p.swing >= 0) { p.swing += dt / (wp.cd * 0.9); if (p.swing >= 1) p.swing = -1; if (p.swing >= 0.35 && !p.swung) { p.swung = true; if (!G.ghost) meleeHit(p, wp); } }
  if (p.jabT >= 0) { p.jabT += dt / JAB.time; if (p.jabT >= JAB.hitAt && !p.jabbed) { p.jabbed = true; if (!G.ghost) meleeHit(p, JAB_WP); } if (p.jabT >= 1) p.jabT = -1; }   // the quick punch
  if (p.throwT >= 0) { p.throwT += dt / 0.55; if (p.throwT >= 0.6 && !p.thrown) { p.thrown = true; if (!G.ghost) throwGrenade(p); } if (p.throwT >= 1) p.throwT = -1; }
  if (p.switchT > 0) { p.switchT -= dt; if (p.switchT <= 0.15 && p.nextWeapon) { p.weapon = p.nextWeapon; p.nextWeapon = null; Sound.play('swap'); } return; }
  // the minigun spins up first
  if (wp.spin) {
    p.spinV = approach(p.spinV || 0, firing ? 1 : 0, dt / wp.spin);
    p.spin = (p.spin || 0) + p.spinV * dt * 40;
    Sound.hold('mini' + p.id, 'mini', firing && p.spinV > 0.2 && hasAmmo(p, wp), p);
  }
  if (wp.flame) Sound.hold('flame' + p.id, 'flame', firing && hasAmmo(p, wp), p);
  if (!firing || p.cool > 0 || p.throwT >= 0 || p.jabT >= 0) return;
  if (wp.spin && p.spinV < 0.6) return;
  if (!hasAmmo(p, wp)) {
    if (!p.emptyT || G.time - p.emptyT > 0.6) { p.emptyT = G.time; Sound.play('dryfire'); toast('OUT OF ' + AMMO[wp.ammo].name + '!', '#ff9a3a'); }
    if (p === G.me && typeof tip === 'function') tip('empty');
    if (!wp.auto || !p.autoSwitched) { p.autoSwitched = true; bestWeapon(p); }
    return;
  }
  p.autoSwitched = false;
  p.cool = wp.cd;
  if (wp.melee) { p.swing = 0; p.swung = false; Sound.play(wp.sound, p); return; }
  if (wp.ammo && !G.ghost) { p.ammo[wp.ammo]--; if (p === G.me && p.ammo[wp.ammo] <= ammoMax(p, wp.ammo) * 0.06 && typeof tip === 'function') tip('lowammo'); }
  p.kick = 1; p.flash = 1; G.light = Math.max(G.light, wp.flame ? 0.35 : 0.8);
  if (wp.sound && !wp.spin) Sound.play(wp.sound, p);
  else if (wp.spin && Math.random() < 0.5) Sound.play('mini', p);
  G.muteFor = -1;
  if (G.ghost) return;
  makeNoise(p.x, p.y, wp.flame ? 7 : 16);
  if (wp.flame) return fireFlame(p, wp);
  if (wp.rocket) return fireRocket(p, wp);
  if (wp.flare) return fireFlare(p, wp);
  if (wp.beam) return fireBeam(p, wp);
  const base = p.a + aimAssist(p, wp), sl = aimUpDown(p, base);
  SHOT_HITS.clear();
  const steady = 1 - 0.65 * (p.aimK || 0);   // aiming: much tighter
  for (let k = 0; k < (wp.pellets || 1); k++) { const f = (k ? 1 : 0.4) * steady; hitscan(p, base + rand(-1, 1) * wp.spread * f, wp, sl + rand(-1, 1) * wp.spread * f * 0.7); }
  if (wp.blastBack) blastBack(p, wp);
  if (wp.pellets) shake(0.12);
}
// A little X on the crosshair when a shot lands (red when it was the last hit, gold on the head).
function hitMark(p, z, head) {
  if (p !== G.me) { if (p && p.remote) { p.hm = Math.max(p.hm || 0, z.state === 'dead' ? 0.3 : 0.12); p.hk = z.state === 'dead'; p.hh = !!head; } return; }   // a Wi-Fi friend's screen (js/netgame.js)
  G.hitMark = z.state === 'dead' ? 0.3 : Math.max(G.hitMark || 0, 0.12); G.hitKill = z.state === 'dead'; G.hitHead = !!head;
}
const hasAmmo = (p, wp) => !wp.ammo || p.ammo[wp.ammo] > 0;
// Out of ammo: change to the best gun that still has some, or else the best melee weapon.
function bestWeapon(p) {
  for (let k = WEAPON_ORDER.length - 1; k >= 0; k--) {
    const id = WEAPON_ORDER[k], wp = WEAPONS[id];
    if (id !== p.weapon && p.owned.includes(id) && !wp.melee && hasAmmo(p, wp)) return switchWeapon(p, id);
  }
  const melee = bestMelee(p);
  if (melee && melee !== p.weapon) { switchWeapon(p, melee); if (p === G.me) toast('MELEE TIME: ' + WEAPONS[melee].name.toUpperCase() + '!', '#7CFC4A'); }
}
// The strongest melee weapon you own (the brass knuckles at least).
function bestMelee(p) {
  let best = null;
  for (const id of WEAPON_ORDER) if (WEAPONS[id].melee && p.owned.includes(id)) best = id;
  return best;
}
function switchWeapon(p, id) {
  if (!p.owned.includes(id) || id === p.weapon || p.nextWeapon === id) return;
  p.nextWeapon = id; p.switchT = 0.3; p.swing = -1;
  if (p === G.me) G.swapT = G.time;   // the weapon bar lights up for a moment
}
// Next/previous gun you own (Q, the mouse wheel, LB/RB).
// In the truck (js/vehicle.js) only guns: you can't swing a bat out of the window (out of ammo it still falls back to melee).
const canPick = (p, id) => p.owned.includes(id) && !((p.car || p.ride) && WEAPONS[id].melee);
function cycleWeapon(p, dir) {
  const list = WEAPON_ORDER.filter(id => canPick(p, id));
  if (!list.length) return;
  const cur = list.indexOf(p.nextWeapon || p.weapon);
  switchWeapon(p, list[(cur + dir + list.length) % list.length]);
}
// The weapon bar's boxes (v0.10, the owner: "each gun its own key"): box 1 = your melee weapons (press 1 again for the
// next one), then every gun you carry, each in its own box, in WEAPON_ORDER (cheap to big). The number on a box is
// its key: 1-9, then 0 for the tenth; more than that only by Q / the mouse wheel. In the truck melee can't be picked,
// but its box stays, so the numbers don't change.
function weaponSlots(p) {
  const melee = WEAPON_ORDER.filter(id => WEAPONS[id].melee && p.owned.includes(id));
  const guns = WEAPON_ORDER.filter(id => !WEAPONS[id].melee && p.owned.includes(id));
  return [...(melee.length ? [{ ids: melee, melee: true }] : []), ...guns.map(id => ({ ids: [id], melee: false }))];
}
// Key n (1-10): that box.
function slotWeapon(p, n) {
  const box = weaponSlots(p)[n - 1];
  if (!box) return;
  const list = box.ids.filter(id => canPick(p, id));
  if (!list.length) return;
  const cur = list.indexOf(p.nextWeapon || p.weapon);
  switchWeapon(p, list[cur < 0 ? list.length - 1 : (cur + 1) % list.length]);   // the best one first, then the next
}

// A little help aiming: nudges the shot towards a zombie that's nearly under the crosshair.
function aimAssist(p, wp) {
  const cone = p.coarseAim ? 0.085 : 0.03;
  let best = 0, bestOff = 1e9;
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'hang') continue;
    const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy);
    if (d > 30) continue;
    const off = angDiff(p.a, Math.atan2(dy, dx)), half = Math.atan2(z.T.r, d);
    if (Math.abs(off) < half) return 0;   // already on target
    const extra = Math.abs(off) - half;
    if (extra < cone && extra < bestOff && canSee(p.x, p.y, z.x, z.y)) { bestOff = extra; best = off - Math.sign(off) * half * 0.6; }
  }
  return best;
}

// Up/down: where you look (p.pitch), helped onto the zombie the shot is lined up with: a lot on touch screens and
// controllers, a little with a mouse, all the way with AIM UP/DOWN: AUTO. The help aims at the chest (or the edge of
// the body you nearly hit), so headshots are yours. Returns the slope (height gained per cell).
function aimUpDown(p, a) {
  const EYE = eyeOf(p);   // (up on a ledge your eyes are higher)
  const s0 = Math.tan(p.pitch || 0), dx = Math.cos(a), dy = Math.sin(a), end = shotEnd(p.x, p.y, dx, dy, s0, EYE).t;
  const col = [];
  for (const z of G.zombies) {
    if (z.state === 'dead') continue;
    const rx = z.x - p.x, ry = z.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0.15 || t > 40 || Math.abs(rx * dy - ry * dx) > z.T.r * (z.T.small ? 1.35 : 1.1)) continue;
    const b = zBody(z);
    if (!canSee(p.x, p.y, z.x, z.y, EYE, (b.lo + b.hi) / 2)) continue;
    col.push({ z, t, b, lo: (b.lo - EYE) / t, hi: (b.hi - EYE) / t });
  }
  col.sort((u, v) => u.t - v.t);
  for (const c of col) if (c.t < end && s0 >= c.lo && s0 <= c.hi) return s0;   // you're on one already
  // Something right at your feet (or overhead) is lower (higher) than you can look: looking down (up) as far as you
  // can is enough (on touch screens and controllers, halfway).
  const lim = Math.tan(pitchMax(p)), reach = p.coarseAim ? lim * 0.5 : lim - 0.03;
  for (const c of col) {
    if ((s0 <= -reach && c.hi < -lim) || (s0 >= reach && c.lo > lim)) { const b = c.b, zc = b.head !== null ? b.lo + (b.head - b.lo) * 0.7 : (b.lo + b.hi) / 2; return (zc - EYE) / c.t; }
  }
  for (const c of col) {
    const tol = p.aimAuto ? 9 : p.coarseAim ? 0.2 : 0.018, err = s0 < c.lo ? c.lo - s0 : s0 - c.hi;
    if (err > tol) continue;
    const b = c.b;
    if (p.aimAuto || p.coarseAim) { const zc = b.head !== null ? b.lo + (b.head - b.lo) * 0.7 : (b.lo + b.hi) / 2; return (zc - EYE) / c.t; }
    if (s0 < c.lo) return c.lo + (c.hi - c.lo) * 0.12;                                   // just under it
    return b.head !== null ? (b.head - 0.03 - EYE) / c.t : c.hi - (c.hi - c.lo) * 0.12;    // just over it: the shoulders, not the head
  }
  return s0;
}
// Where a shot along (dx, dy), climbing s per cell, from height z0, stops in the level:
// { t, kind: 'wall' | 'floor' | 'ceil' | 'sky', z }. Walls are 1 tall (outdoors a level can make them taller), doors
// are panels in the middle of their cell, raised floors (ledges, 1.0) stop a shot that runs into their side or top, and
// a shot from up on a ledge flies over low walls.
function shotEnd(x, y, dx, dy, s, z0 = EYE) {
  const M = G.map, W = M.w, fh = M.fh, tall = G.tallH, MAX = 40;
  let mx = x | 0, my = y | 0;
  const ddx = Math.abs(1 / (dx || 1e-9)), ddy = Math.abs(1 / (dy || 1e-9));
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  let sdx = (dx < 0 ? x - mx : mx + 1 - x) * ddx, sdy = (dy < 0 ? y - my : my + 1 - y) * ddy;
  let tPrev = 0, i = my * W + mx, prevOut = i >= 0 && i < M.out.length ? M.out[i] : 0;
  for (let n = 0; n < 300; n++) {
    const tNext = Math.min(sdx, sdy, MAX);
    // inside cell i between tPrev and tNext: its floor, an indoor ceiling
    if (i >= 0 && i < fh.length && M.kind[i] !== K_WALL) {
      const fl = fh[i] + 0.01, zB = z0 + s * tNext;
      if (s < -1e-4 && !M.out[i] && z0 + s * tPrev > 1 && zB < 1) return { t: Math.max(tPrev, (z0 - 1) / -s), kind: 'floor', z: 1 };   // down onto a roof
      if (s < -1e-4 && zB < fl) return { t: Math.max(tPrev, (z0 - fl) / -s), kind: 'floor', z: fl };
      if (s > 1e-4 && !M.out[i] && zB > 0.99 && z0 + s * tPrev <= 0.99) return { t: Math.max(tPrev, (0.99 - z0) / s), kind: 'ceil', z: 0.99 };
    }
    if (tNext >= MAX) return { t: MAX, kind: 'sky', z: z0 + s * MAX };
    let side;
    if (sdx < sdy) { sdx += ddx; mx += sx; side = 0; } else { sdy += ddy; my += sy; side = 1; }
    const t = tNext, zt = z0 + s * t;
    if (mx < 0 || my < 0 || mx >= W || my >= M.h) return { t, kind: 'wall', z: zt };
    i = my * W + mx;
    const k = M.kind[i];
    if (k === K_WALL) {
      const top = prevOut && tall ? tall[M.tex[i]] || 1 : 1;
      if (zt < top) return { t, kind: 'wall', z: zt };
      const tOut = Math.min(sdx, sdy);   // over it: does it come down on top of the wall?
      if (s < -1e-4 && z0 + s * tOut < top) return { t: (z0 - top) / -s, kind: 'floor', z: top };
      tPrev = t; prevOut = 1; continue;
    }
    if (k === K_DOOR && M.door[i].open < 0.5) {   // the same test as rayDist and the 3D view
      const across = M.door[i].axis === 'x' ? 0 : 1;
      if (side === across) {
        const tm = t + 0.5 * (across === 0 ? ddx : ddy);
        if (tm <= (across === 0 ? sdy : sdx) && z0 + s * tm < 1) return { t: tm, kind: 'wall', z: z0 + s * tm };
      }
    }
    if (fh[i] > zt) return { t, kind: 'wall', z: zt };   // the side of a ledge
    tPrev = t; prevOut = M.out[i];
  }
  return { t: MAX, kind: 'sky', z: z0 + s * MAX };
}
// A bullet: a straight line (up/down slope s), hits the nearest zombies (and barrels and crates) before the wall,
// the floor or the ceiling. On the head it does HEADSHOT times the damage. Leaves a tracer.
const HOLE_SIDE = 1;   // which way 'right of its middle' is, from the shot's side offset
function hitscan(p, a, wp, s = 0) {
  const dx = Math.cos(a), dy = Math.sin(a), EYE = eyeOf(p);
  const E = shotEnd(p.x, p.y, dx, dy, s, EYE);
  const hits = [];
  for (const z of G.zombies) {
    if (z.state === 'dead') continue;
    const rx = z.x - p.x, ry = z.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0 || t > E.t) continue;
    const e = Math.abs(rx * dy - ry * dx), rr = z.T.r * (z.T.small ? 1.35 : 1.1);
    if (e >= rr) continue;
    const h = EYE + s * t, b = zBody(z);
    if (h < b.lo - 0.02 || h > b.hi + 0.02) continue;   // over its head or under it
    hits.push({ t, z, h, head: b.head !== null && h >= b.head, side: rx * dy - ry * dx });
  }
  for (const b of G.barrels) {
    if (b.gone) continue;
    const rx = b.x - p.x, ry = b.y - p.y, t = rx * dx + ry * dy;
    const bz = EYE + s * t - (b.gz || 0);
    if (t <= 0 || t > E.t || bz > b.pic.h * b.scale + 0.02 || bz < -0.05) continue;
    if (Math.abs(rx * dy - ry * dx) < b.r) hits.push({ t, b });
  }
  const pr = propsOnRay(p.x, p.y, dx, dy, E.t, s, EYE);
  if (pr) hits.push({ t: pr.t, d: pr.d });
  hits.sort((u, v) => u.t - v.t);
  let left = 1 + (wp.pierce || 0), endT = E.t, endZ = E.z, impact = null;
  for (const h of hits) {
    if (h.b) { hitBarrel(h.b, wp.dmg, p); left = 0; endT = h.t - h.b.r * 0.8; endZ = EYE + s * endT; addPart(h.b.x - dx * 0.3, h.b.y - dy * 0.3, endZ, 0, 0, 0.2, 0.15, 0xff30d0ff, 0.04, true); break; }
    if (h.d) { hitProp(h.d, wp.dmg, p); left = 0; endT = h.t - h.d.hitR * 0.7; endZ = EYE + s * endT; impact = { x: p.x + dx * endT, y: p.y + dy * endT, z: endZ, nx: -dx, ny: -dy, kind: 'prop' }; break; }
    const mul = h.head ? (h.z.T.boss ? BOSS_HEADSHOT : wp.headMul || HEADSHOT) : 1;
    const res = hurtZombie(h.z, wp.dmg * mul * (p.dmgMul || 1), p, { knock: wp.knock || 1, head: h.head, ap: wp.ap });
    if (res === true) onHitSpecial(p, h.z, wp);
    endT = h.t - h.z.T.r * 0.6; endZ = h.h;
    const hx = p.x + dx * endT, hy = p.y + dy * endT;
    if (res === 'shield') { sparks(hx, hy, h.h, 4); left = 0; break; }
    goo(hx, hy, h.h, 3);
    zombieHole(h.z, HOLE_SIDE * h.side, h.h);   // it keeps the hole (js/items.js holedZombiePic)
    if (h.head) headHit(p, h.z, hx, hy, h.h);
    hitMark(p, h.z, h.head);
    if (--left <= 0) break;
  }
  if (left > 0) {
    endT = E.t; endZ = E.z;
    const hx = p.x + dx * E.t, hy = p.y + dy * E.t;
    if (E.kind === 'wall') {   // sparks, dust and a bullet hole (when the tracer gets there)
      const ci = cellAt(hx + dx * 0.03, hy + dy * 0.03);
      const across = Math.floor(hx + dx * 0.03) !== Math.floor(hx - dx * 0.03);
      impact = { x: hx, y: hy, z: E.z, nx: across ? -Math.sign(dx) : 0, ny: across ? 0 : -Math.sign(dy), kind: 'wall', hole: !(ci >= 0 && G.map.kind[ci] === K_DOOR) };
    } else if (E.kind !== 'sky') impact = { x: hx, y: hy, z: E.z, nx: -dx * 0.3, ny: -dy * 0.3, kind: E.kind };
  }
  addTracer(p, a, endT, endZ, wp, impact, s);
}
// A hit on the head: more goo, a crunch, and HEADSHOT! when it was the last hit.
function headHit(p, z, x, y, h) {
  goo(x, y, h, 6);
  if (p && p.remote) { Sound.play('headshot'); if (z.state === 'dead') { G.headshots = (G.headshots || 0) + 1; p.hpop = (p.hpop || 0) + 1; } return; }   // their device's crunch and HEADSHOT!
  if (p !== G.me) return;
  Sound.play('headshot', z);
  if (z.state === 'dead') { G.headshots = (G.headshots || 0) + 1; G.headPop = 1; }
}
// ---- Specials (see WEAPONS) ----
const SHOT_HITS = new Map();   // zombie -> pellets that hit it this shot (shotguns)
function onHitSpecial(p, z, wp) {
  if (z.state === 'dead') return;
  if (wp.pellets) SHOT_HITS.set(z, (SHOT_HITS.get(z) || 0) + 1);
  if (wp.stun && !z.T.boss) { z.stun = Math.max(z.stun || 0, wp.stun * (z.T.heavy ? 0.4 : 1)); if (wp.melee) z.dazed = 0.8; }
  if (wp.slow) { z.slowK = z.T.boss ? Math.max(wp.slow[0], 0.8) : wp.slow[0]; z.slowT = wp.slow[1]; }
  if (wp.dance) { z.danceT = 0.25; if (!z.T.boss) z.stun = Math.max(z.stun || 0, z.T.heavy ? 0.06 : 0.14); }   // held in place while you keep firing
}
// Shotguns: a zombie that took most of a blast flies back and is stunned for a moment.
function blastBack(p, wp) {
  for (const [z, n] of SHOT_HITS) {
    if (n < 4 || z.state === 'dead' || z.T.boss) continue;
    const a = Math.atan2(z.y - p.y, z.x - p.x), f = (z.T.heavy ? 2 : 5) * wp.blastBack * Math.min(1.5, n / 5);
    z.kx += Math.cos(a) * f; z.ky += Math.sin(a) * f;
    z.stun = Math.max(z.stun || 0, 0.45 * wp.blastBack);
  }
  SHOT_HITS.clear();
}
// The flare gun: a burning flare flies (dropping a little), sets the zombie it hits on fire, and keeps burning where it
// lands for FLARE_TIME seconds: it sets zombies near it on fire and lights up the place (a light in js/light.js).
const FLARE_TIME = 10;
function fireFlare(p, wp) {
  const a = p.a + aimAssist(p, wp), sl = aimUpDown(p, a), sp = 12;
  G.shots.push({ kind: 'flare', x: p.x + Math.cos(a) * 0.3, y: p.y + Math.sin(a) * 0.3, z: eyeOf(p) - 0.08 + sl * 0.3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: sl * sp + 0.6, grav: 2.2, dmg: wp.dmg, life: 4, r: 0.12, owner: p });
}
function landFlare(s) {
  if (!G.flares) G.flares = [];
  if (G.flares.length >= 6) G.flares.shift();
  const f = { x: s.x, y: s.y, t: 0, owner: s.owner };
  G.flares.push(f);
  if (typeof addTempLight === 'function') addTempLight(s.x, s.y, '#ff6a3a', 5, 1.15, FLARE_TIME, 'fire');
  Sound.play('fuse', f);
}
function updateFlares(dt) {
  if (!G.flares || !G.flares.length) return;
  for (const f of G.flares) {
    f.t += dt;
    if (Math.random() < dt * 14) addPart(f.x + rand(-0.05, 0.05), f.y + rand(-0.05, 0.05), 0.06, rand(-0.4, 0.4), rand(-0.4, 0.4), rand(0.6, 1.4), 0.025, pick([0xff3a5aff, 0xff60c0ff, 0xffd0f0ff]), 0.5, true);
    if (Math.random() < dt * 3) G.fx.push({ x: f.x + rand(-0.1, 0.1), y: f.y + rand(-0.1, 0.1), z: 0.1, pic: 'puff', life: 1.2, t: 0, size: 0.35, tint: true });
    for (const z of G.zombies) if (z.state !== 'dead' && !z.T.fly && dist2(z.x, z.y, f.x, f.y) < 0.55) z.burn = Math.max(z.burn, 2.5);
  }
  G.flares = G.flares.filter(f => f.t < FLARE_TIME);
}
function flarePic() {
  return flarePic.pic || (flarePic.pic = makePic(10, 10, c => {
    c.fillStyle = '#ff3a1a'; c.beginPath(); c.arc(5, 5, 4.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffb040'; c.beginPath(); c.arc(5, 5, 3, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(5, 5, 1.6, 0, Math.PI * 2); c.fill();
  }));
}

// ---- Tracers ----
// A bright streak flies from the gun to where the bullet stopped (the shot itself already hit: this is just to see
// it). When it gets to a wall: sparks, a puff of dust and a bullet hole that stays (the last 90).
const TRACER = { speed: 80, len: 3.2 };
function addTracer(p, a, endT, endZ, wp, impact, s = 0) {
  const ca = Math.cos(p.a), sa = Math.sin(p.a);
  const sx = p.x + ca * 0.32 - sa * 0.075, sy = p.y + sa * 0.32 + ca * 0.075;   // the muzzle: ahead, right of and below your eyes
  const ex = p.x + Math.cos(a) * endT, ey = p.y + Math.sin(a) * endT;
  G.tracers.push({ sx, sy, sz: eyeOf(p) - 0.1 + s * 0.32, ex, ey, ez: endZ, L: Math.max(0.01, Math.hypot(ex - sx, ey - sy)), t: 0, pellet: !!wp.pellets, impact });
}
function updateTracers(dt) {
  for (const r of G.tracers) {
    r.t += dt;
    const head = r.t * TRACER.speed;
    if (r.impact && head >= r.L) { bulletImpact(r.impact); r.impact = null; }
    if (head - TRACER.len >= r.L) r.dead = true;
  }
  G.tracers = G.tracers.filter(r => !r.dead);
}
// What the 3D view draws for each tracer (a line: see View.draw).
function tracerLines(list) {
  for (const r of G.tracers) {
    const h = Math.min(r.L, r.t * TRACER.speed), tl = Math.max(0, h - TRACER.len), at = u => [r.sx + (r.ex - r.sx) * u / r.L, r.sy + (r.ey - r.sy) * u / r.L, r.sz + (r.ez - r.sz) * u / r.L];
    if (h - tl < 0.05) continue;
    const A = at(tl), B = at(h);
    list.push({ line: true, x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2, ax: A[0], ay: A[1], az: A[2], bx: B[0], by: B[1], bz: B[2], near: 0.01,
      head: 0xffe0faff, tail: 0xff2a90ff, alpha: r.pellet ? 0.7 : 1, wide: r.pellet ? 2.5 : 6 });
  }
}
function bulletImpact(h) {
  const x = h.x + h.nx * 0.04, y = h.y + h.ny * 0.04, up = h.kind === 'floor' ? 1 : h.kind === 'ceil' ? -1 : 0;
  for (let k = 0; k < 4; k++) addPart(x, y, h.z, h.nx * rand(0.8, 2.6) + rand(-1, 1), h.ny * rand(0.8, 2.6) + rand(-1, 1), up ? up * rand(0.8, 2) : rand(0.2, 1.6), 0.022, pick([0xff40e0ff, 0xffa0f8ff, 0xffffffff, 0xff30a0ff]), 0.7, true);
  for (let k = 0; k < 3; k++) addPart(x, y, h.z, h.nx * rand(0.3, 0.9) + rand(-0.3, 0.3), h.ny * rand(0.3, 0.9) + rand(-0.3, 0.3), rand(0.05, 0.4), rand(0.018, 0.03), pick([0xff8a949a, 0xff6a7278, 0xffa8b0b4]), 0.15);
  G.fx.push({ x, y, z: clamp(h.z - 0.06, 0, 0.9), pic: 'spark', life: 0.07, t: 0, size: 0.12, bright: true });
  if (h.hole) {
    if (G.holes.length > 90) G.holes.shift();
    const pic = holePic();
    G.holes.push({ x: h.x + h.nx * 0.012, y: h.y + h.ny * 0.012, z: h.z - 0.02, pic, scale: 0.045 / pic.h });
  }
  if (Math.random() < 0.2) Sound.play('ricochet', { x, y });
}
function holePic() {
  return holePic.pic || (holePic.pic = makePic(8, 8, c => {
    c.fillStyle = '#4a4640'; c.beginPath(); c.arc(4, 4, 3.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#0c0b0a'; c.beginPath(); c.arc(4, 4, 2.4, 0, Math.PI * 2); c.fill();
  }));
}
function meleeHit(p, wp) {
  let hit = false;
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'hang') continue;
    const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy);
    if (d > wp.reach + z.T.r) continue;
    if (Math.abs(angDiff(p.a, Math.atan2(dy, dx))) > (z.T.small ? Math.max(wp.arc, SMALL_ARC) : wp.arc)) continue;
    if (Math.abs((z.gz || 0) - (p.gz || 0)) > 0.6 && !z.T.fly) continue;   // down below a ledge (or up on one)
    if (!canSee(p.x, p.y, z.x, z.y)) continue;
    const res = hurtZombie(z, wp.dmg * (p.dmgMul || 1), p, { knock: wp.knock, cuts: wp.cuts });
    if (res === true) {
      onHitSpecial(p, z, wp);
      if (wp.finisher && !z.T.boss && z.state !== 'dead' && z.hp < z.maxHp * wp.finisher) { hurtZombie(z, z.hp + 1, p, { quiet: true }); if (p === G.me) toast('FINISHER!', '#ffd23f'); }
    }
    if (res === 'shield') sparks(z.x, z.y, (z.gz || 0) + 0.45, 5);
    else { goo(z.x - dx / d * z.T.r, z.y - dy / d * z.T.r, (z.gz || 0) + 0.4, 5); hitMark(p, z); }
    hit = true;
  }
  for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - p.x, b.y - p.y) < wp.reach + b.r && Math.abs(angDiff(p.a, Math.atan2(b.y - p.y, b.x - p.x))) < wp.arc) { hitBarrel(b, wp.dmg, p); hit = true; }
  for (const d of G.decor.slice()) if (d.hp && !d.broken && Math.hypot(d.x - p.x, d.y - p.y) < wp.reach + d.hitR && Math.abs(angDiff(p.a, Math.atan2(d.y - p.y, d.x - p.x))) < wp.arc) { hitProp(d, wp.dmg * 1.5, p); hit = true; }
  if (hit) { Sound.play(wp.hit, p); shake(wp.punch ? 0.06 : 0.1); if (wp === WEAPONS.bat && Math.random() < 0.15) toast('HOME RUN!', '#ffd23f'); }
  makeNoise(p.x, p.y, 4);
}
// Small things at your feet (rats, spiders, blobs, crawlers, dogs) are hard to hit, so every melee hit reaches wider
// for them (1.0.4).
const SMALL_ARC = 1.15;

// ---- The quick punch (1.0.4) ----
// The owner: "a button... so you know you have brass knuckles on: if you're shooting and you want to punch, you can
// just hit that button, or when you're searching, to break the crate", and "when there's a mouse at your foot and you
// can't really shoot it, that attack also gets it". F (B on a controller, PUNCH on a touch screen) punches with the
// brass knuckles whatever is in your hand: the gun dips while the fist goes out (drawHands, js/hud.js), then comes
// back. E (X, USE) punches too when there's nothing to use or a zombie is in your face (useOrPunch, js/game.js).
const JAB = { time: 0.36, hitAt: 0.35 };
const JAB_WP = Object.assign({}, WEAPONS.knuckles, { reach: 1.05, arc: 0.75 });   // a little further and wider than a plain punch
function quickPunch(p) {
  if (p.dead || p.car || p.ride || p.mount || p.search || p.jabT >= 0 || p.throwT >= 0 || p.switchT > 0) return false;
  if (p.weapon === 'knuckles') {   // they're already in your hand: an ordinary punch
    if (p.cool > 0 || p.swing >= 0) return false;
    p.cool = WEAPONS.knuckles.cd; p.swing = 0; p.swung = false; Sound.play('jab', p);
    return true;
  }
  p.jabT = 0; p.jabbed = false; Sound.play('jab', p);
  return true;
}
// A zombie close enough to punch, in front of you.
function punchable(p) {
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'hang' || z.gone) continue;
    const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy);
    if (d > JAB_WP.reach + z.T.r || Math.abs(angDiff(p.a, Math.atan2(dy, dx))) > (z.T.small ? SMALL_ARC : JAB_WP.arc)) continue;
    if (Math.abs((z.gz || 0) - (p.gz || 0)) > 0.6 && !z.T.fly) continue;
    if (canSee(p.x, p.y, z.x, z.y)) return true;
  }
  return false;
}
function fireFlame(p, wp) {
  for (let k = 0; k < 2; k++) {
    const a = p.a + rand(-0.12, 0.12), sp = rand(6, 7.5);
    const sl = Math.tan(p.pitch || 0);
    G.shots.push({ kind: 'flame', x: p.x + Math.cos(p.a) * 0.45, y: p.y + Math.sin(p.a) * 0.45, z: eyeOf(p) - 0.15 + sl * 0.45, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-0.1, 0.25) + sl * sp * 0.9, dmg: wp.dmg, life: 0.6, t: 0, r: 0.2, owner: p, hit: new Set() });
  }
}
function fireRocket(p, wp) {
  const a = p.a + aimAssist(p, wp) * 0.7, sp = 13, sl = aimUpDown(p, a);
  G.shots.push({ kind: 'rocket', x: p.x + Math.cos(a) * 0.3, y: p.y + Math.sin(a) * 0.3, z: eyeOf(p) - 0.08 + sl * 0.3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: sl * sp, dmg: wp.dmg, blast: wp.blast, life: 5, r: 0.12, owner: p });
  shake(0.2);
}
// The laser: straight through up to 12 zombies, all the way to the wall. Leaves a glowing beam for a moment.
function fireBeam(p, wp) {
  const a = p.a + aimAssist(p, wp), dx = Math.cos(a), dy = Math.sin(a), sl = aimUpDown(p, a), EYE = eyeOf(p);
  const E = shotEnd(p.x, p.y, dx, dy, sl, EYE), wall = E.t;
  const hits = [];
  for (const z of G.zombies) {
    if (z.state === 'dead') continue;
    const rx = z.x - p.x, ry = z.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0 || t >= wall || Math.abs(rx * dy - ry * dx) >= z.T.r * 1.2) continue;
    const h = EYE + sl * t, b = zBody(z);
    if (h < b.lo - 0.04 || h > b.hi + 0.04) continue;
    hits.push({ t, z, h, head: b.head !== null && h >= b.head });
  }
  hits.sort((u, v) => u.t - v.t);
  hits.slice(0, 1 + wp.pierce).forEach(h => {
    const mul = h.head ? (h.z.T.boss ? BOSS_HEADSHOT : HEADSHOT) : 1;
    hurtZombie(h.z, wp.dmg * mul * (p.dmgMul || 1), p, { blast: true, knock: 0.5, head: h.head, dust: true });
    goo(h.z.x, h.z.y, h.h, 4); if (h.head) headHit(p, h.z, h.z.x, h.z.y, h.h); hitMark(p, h.z, h.head);
  });
  for (const b of G.barrels) { if (b.gone) continue; const rx = b.x - p.x, ry = b.y - p.y, t = rx * dx + ry * dy; if (t > 0 && t < wall && Math.abs(rx * dy - ry * dx) < b.r && EYE + sl * t < (b.gz || 0) + b.pic.h * b.scale + 0.03) hitBarrel(b, wp.dmg, p); }
  const pr = propsOnRay(p.x, p.y, dx, dy, wall, sl); if (pr) hitProp(pr.d, wp.dmg, p);
  for (let t = 0.6; t < wall; t += 0.35) G.fx.push({ x: p.x + dx * t, y: p.y + dy * t, z: EYE - 0.18 + sl * t - 0.1 * Math.max(0, 1 - t / 3), pic: 'beam', life: 0.18, t: 0, size: 0.1, bright: true });
  shake(0.15);
}

// Throwing a grenade (G key, the grenade button, LT/B).
function startThrow(p) {
  if (p.dead || p.throwT >= 0 || p.switchT > 0) return;
  if (p.grenades <= 0) { if (!p.noNadeT || G.time - p.noNadeT > 1) { p.noNadeT = G.time; toast('NO GRENADES LEFT!', '#ff9a3a'); Sound.play('nope'); } return; }
  p.grenades--; p.throwT = 0; p.thrown = false; p.swing = -1;
  Sound.play('toss', p);
}
function throwGrenade(p) {
  const a = p.a, sl = Math.tan(p.pitch || 0), sp = 7.5 * (1 - Math.max(0, sl) * 0.5);   // look up to throw it higher and further
  G.shots.push({ kind: 'grenade', x: p.x + Math.cos(a) * 0.3, y: p.y + Math.sin(a) * 0.3, z: eyeOf(p), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 2.2 + sl * 7, life: GRENADE.fuse, r: 0.1, owner: p, dmg: GRENADE.dmg, blast: GRENADE.blast });
}

// ---- Things in the air ----
function updateShots(dt) {
  for (const s of G.shots) {
    s.t = (s.t || 0) + dt; s.life -= dt;
    if (s.kind === 'grenade') {
      s.vz -= 9 * dt;
      const ox = s.x, oy = s.y;
      s.x += s.vx * dt; if (solidAt(s.x, s.y, s.z)) { s.x = ox; s.vx *= -0.5; Sound.play('clink', s); }
      s.y += s.vy * dt; if (solidAt(s.x, s.y, s.z)) { s.y = oy; s.vy *= -0.5; Sound.play('clink', s); }
      s.z += s.vz * dt;
      const fl = floorAt(s.x, s.y) + 0.06;   // (a ledge's top, 1.0)
      if (s.z < fl) { s.z = fl; s.vz *= -0.4; s.vx *= 0.6; s.vy *= 0.6; if (Math.abs(s.vz) > 0.5) Sound.play('clink', s); }
      for (const z of G.zombies) if (z.state !== 'dead' && z.state !== 'hang' && Math.hypot(z.x - s.x, z.y - s.y) < z.T.r + 0.15 && s.z < (z.gz || 0) + 0.9 && s.z > (z.gz || 0) - 0.1 && s.t > 0.08) { s.life = 0; break; }
      if (s.life <= 0) { s.dead = true; explode(s.x, s.y, s.dmg, s.blast, { by: s.owner }); }
      continue;
    }
    const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt, oz = s.z;
    if (s.grav) s.vz -= s.grav * dt;
    s.z += (s.vz || 0) * dt;
    if (s.kind === 'flame') { s.vx *= Math.pow(0.15, dt); s.vy *= Math.pow(0.15, dt); s.r = 0.2 + s.t * 0.8; }
    const ci = cellAt(nx, ny), top = ci < 0 || G.map.out[ci] ? G.maxTall + 1 + RAISED_MAX : oz > 1 ? 99 : 1;   // indoors the ceiling (unless it flies over the roof), outdoors the sky
    if (solidAt(nx, ny, s.z) || s.z < 0 || s.z > top) {
      s.dead = true;
      if (s.kind === 'rocket') explode(s.x, s.y, s.dmg, s.blast, { shock: true, by: s.owner, z: s.z });
      else if (s.kind === 'flare') { s.x -= s.vx * dt; s.y -= s.vy * dt; landFlare(s); }
      else if (s.kind === 'acid') { goo(s.x, s.y, s.z, 4); Sound.play('splat', s); }
      else if (s.kind === 'syringe') sparks(s.x, s.y, s.z, 3);
      if (s.enemy && own(ENEMY_SHOTS, s.kind) && ENEMY_SHOTS[s.kind].wall) ENEMY_SHOTS[s.kind].wall(s);
      continue;
    }
    s.x = nx; s.y = ny;
    if (s.life <= 0) { s.dead = true; if (s.kind === 'flare') landFlare(s); continue; }
    if (s.enemy) {
      for (const p of G.players) {
        if (p.dead) continue;
        if (Math.hypot(p.x - s.x, p.y - s.y) < p.r + s.r && Math.abs(s.z - (p.gz || 0) - 0.4) < 0.65) {
          hurtPlayer(p, s.dmg, s);
          s.dead = true;
          if (own(ENEMY_SHOTS, s.kind) && ENEMY_SHOTS[s.kind].hit) ENEMY_SHOTS[s.kind].hit(s, p);
          if (s.kind === 'acid') { goo(s.x, s.y, s.z, 5); Sound.play('acid', s); flashScreen('#7CFC4A', 0.35); }
          break;
        }
      }
      continue;
    }
    // the players' rockets and flames
    for (const z of G.zombies) {
      if (z.state === 'dead' || z.state === 'hang') continue;
      if (Math.hypot(z.x - s.x, z.y - s.y) > z.T.r + s.r || Math.abs((z.gz || 0) + (z.z || 0) + 0.35 - s.z) > 0.6) continue;
      if (s.kind === 'rocket') { s.dead = true; explode(s.x, s.y, s.dmg, s.blast, { shock: true, by: s.owner, direct: z, z: s.z }); break; }
      if (s.kind === 'flare') { s.dead = true; hurtZombie(z, s.dmg * (s.owner.dmgMul || 1), s, { fire: true, knock: 1.5 }); z.burn = Math.max(z.burn, 4); landFlare(s); break; }
      if (s.kind === 'flame' && !s.hit.has(z)) { s.hit.add(z); hurtZombie(z, s.dmg * (s.owner.dmgMul || 1), s, { fire: true, knock: 0.2 }); z.burn = Math.max(z.burn, 2.5); }
    }
    if (s.kind === 'flame') for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - s.x, b.y - s.y) < b.r + s.r) hitBarrel(b, 4, s.owner);
    if (s.kind === 'rocket') {
      for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - s.x, b.y - s.y) < b.r + s.r) { s.dead = true; explode(s.x, s.y, s.dmg, s.blast, { shock: true, by: s.owner }); break; }
      if (Math.random() < 0.7) addPart(s.x, s.y, s.z, rand(-0.3, 0.3), rand(-0.3, 0.3), rand(0.4, 0.7), 0.12, 0xff8a8a8a, 0.3);
    }
  }
  G.shots = G.shots.filter(s => !s.dead);
}

// ---- Explosions ----
// o.by = the player who caused it (their own blasts hurt them less), o.gas = a bloater's gas, o.direct = took a direct hit.
function explode(x, y, dmg, radius, o = {}) {
  if (!o.quiet) Sound.play(radius > 2.4 ? 'bigboom' : 'boom', { x, y });
  shake(Math.min(1, 0.25 + radius * 0.15)); G.light = 1;
  const exSize = Math.min(1.3, 0.45 + radius * 0.3), fl = floorAt(x, y), ez = Math.max(fl, o.z ?? fl);   // how high it went off (ledges, 1.0)
  G.fx.push({ x, y, z: Math.max(fl, ez + 0.45 - exSize / 2), pic: 'ex', anim: 4, life: 0.5, t: 0, size: exSize, bright: true });
  for (let k = 0; k < 18; k++) addPart(x, y, ez + rand(0.1, 0.6), rand(-4, 4), rand(-4, 4), rand(0.4, 0.9), rand(0.08, 0.16), o.gas ? pick([0xff40c060, 0xff60e080, 0xff2a8040]) : pick([0xff2a8cff, 0xff1ac8ff, 0xff60e0ff, 0xff505050]), 0.4, !o.gas);
  if (o.gas) for (let k = 0; k < 8; k++) G.fx.push({ x: x + rand(-1, 1) * radius * 0.5, y: y + rand(-1, 1) * radius * 0.5, z: 0.1, pic: 'puff', life: 1.2, t: 0, size: 0.5, tint: true });
  if (o.shock) ring(x, y, radius * 1.3, 0xff9ae0ff);   // the shockwave
  if (dmg <= 0) return;
  makeNoise(x, y, 18);
  for (const z of G.zombies.slice()) {
    if (z.state === 'dead' || z.state === 'hang') continue;
    const d = Math.hypot(z.x - x, z.y - y) - z.T.r;
    if (d > radius || Math.abs((z.gz || 0) - ez) > 1.1) continue;   // (on another floor)
    if (d > 0.4 && !canSee(x, y, z.x, z.y, ez + 0.3, (z.gz || 0) + 0.4)) continue;
    const k = z === o.direct ? 1 : clamp(1 - d / radius, 0.25, 1);
    const boss = z.T.boss;   // grenades and rockets hit bosses harder and make them stagger for a moment
    hurtZombie(z, dmg * k * (boss ? 1.3 : 1) * (o.by && o.by.dmgMul || 1), { x, y }, { blast: true, knock: 2.5, gib: o.shock, by: o.by });
    if (boss && k > 0.3 && z.state !== 'dead') { z.stun = Math.max(z.stun || 0, 0.35); z.hurtT = 0.3; }
    if (o.shock && !boss && z.state !== 'dead') {   // the rocket's shockwave throws the survivors back
      const a = Math.atan2(z.y - y, z.x - x), f = (z.T.heavy ? 2.5 : 6) * k;
      z.kx += Math.cos(a) * f; z.ky += Math.sin(a) * f; z.stun = Math.max(z.stun || 0, 0.5 * k);
    }
  }
  for (const p of G.players) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d > radius || Math.abs((p.gz || 0) - ez) > 1.1 || (d > 0.4 && !canSee(x, y, p.x, p.y, ez + 0.3, (p.gz || 0) + 0.4))) continue;
    const k = clamp(1 - d / radius, 0.2, 1), own = o.by === p ? 0.35 : o.by ? 0 : 1;
    if (own > 0) hurtPlayer(p, dmg * k * own * (o.by ? 1 : o.playerMul ?? 0.6), { x, y });
    const a = Math.atan2(p.y - y, p.x - x); p.kx += Math.cos(a) * 4 * k; p.ky += Math.sin(a) * 4 * k;
  }
  for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - x, b.y - y) < radius + b.r) hitBarrel(b, 999, o.by, 0.12 + Math.random() * 0.15);
  blastProps(x, y, radius * 0.8, o.by);
}

// ---- Barrels: shoot them! ----
// kind 'boom' = red explosive, 'toxic' = green: a cloud that hurts zombies (not players) for a few seconds.
function hitBarrel(b, dmg, by, delay = 0) {
  if (b.gone || b.fuse) return;
  b.hp -= dmg;
  if (b.hp > 0) { Sound.play('drumhit', b); b.flash = 1; return; }
  b.fuse = true;
  const go = () => {
    b.gone = true; removeSolid(b);
    if (b.kind === 'toxic') {
      Sound.play('acid', b); explode(b.x, b.y, 40, 2.2, { by, gas: true });
      G.clouds.push({ x: b.x, y: b.y, r: 2.4, life: 6, by });
    } else explode(b.x, b.y, 140, 2.8, { by });
  };
  if (delay) setTimeout(() => { if (G.barrels.includes(b)) go(); }, delay * 1000); else go();
}
function updateClouds(dt) {
  for (const c of G.clouds) {
    c.life -= dt;
    if (Math.random() < dt * 8) G.fx.push({ x: c.x + rand(-1, 1) * c.r * 0.6, y: c.y + rand(-1, 1) * c.r * 0.6, z: 0.05, pic: 'puff', life: 1.4, t: 0, size: 0.55, tint: true });
    for (const z of G.zombies) if (z.state !== 'dead' && dist2(z.x, z.y, c.x, c.y) < c.r * c.r) hurtZombie(z, 30 * dt, null, { blast: true, quiet: true });
  }
  G.clouds = G.clouds.filter(c => c.life > 0);
}

// ---- Particles and effects ----
// A particle = a little square of colour (col = 0xAABBGGRR) that flies, falls and fades. glow = not darkened by fog.
function addPart(x, y, z, vx, vy, vz, size, col, grav = 0.5, glow = false) {
  if (G.parts.length > 900) G.parts.shift();
  G.parts.push({ x, y, z, vx, vy, vz, size, col, grav, glow, life: rand(0.35, 0.8), dot: true });
}
function updateParts(dt) {
  const fh = G.map.fh;
  for (const q of G.parts) {
    q.life -= dt;
    q.vz -= q.grav * 6 * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    const ci = cellAt(q.x, q.y), fl = ci < 0 ? 0 : fh[ci] + 0.01;
    if (q.z < fl) { if (q.z < fl - 0.15) { q.vx *= -0.3; q.vy *= -0.3; q.x += q.vx * dt * 2; q.y += q.vy * dt * 2; } else { q.z = fl; q.vz *= -0.3; q.vx *= 0.5; q.vy *= 0.5; } }
    if (!cellFree(ci)) { q.vx *= -0.3; q.vy *= -0.3; q.x += q.vx * dt * 2; q.y += q.vy * dt * 2; }
  }
  G.parts = G.parts.filter(q => q.life > 0);
  for (const f of G.fx) f.t += dt;
  G.fx = G.fx.filter(f => f.t < f.life);
}
// Green zombie goo (never red blood: it's a kids' game).
function goo(x, y, z, n) { for (let k = 0; k < n; k++) addPart(x, y, z, rand(-1.2, 1.2), rand(-1.2, 1.2), rand(0, 1.4), rand(0.03, 0.06), pick([0xff2ec24a, 0xff1f9a35, 0xff4ae06a, 0xff15702a]), 0.8); }
function gooBurst(x, y, n, r) { const fl = floorAt(x, y); goo(x, y, fl + 0.4, n); if (G.decals.length > 120) G.decals.shift(); G.decals.push({ x: x + rand(-0.1, 0.1), y: y + rand(-0.1, 0.1), size: r * 2.2, z: fl }); }
function sparks(x, y, z, n) { for (let k = 0; k < n; k++) addPart(x, y, z, rand(-2, 2), rand(-2, 2), rand(0.5, 2), 0.03, pick([0xff40e0ff, 0xffa0f8ff, 0xffffffff]), 0.6, true); }
function poof(x, y) { G.fx.push({ x, y, z: floorAt(x, y) + 0.05, pic: 'puff', life: 0.6, t: 0, size: 0.6 }); }
function ring(x, y, r, col) { const fl = floorAt(x, y); for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; addPart(x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, fl + 0.05, Math.cos(a) * r * 2, Math.sin(a) * r * 2, 0.3, 0.08, col, 0.2, true); } }
