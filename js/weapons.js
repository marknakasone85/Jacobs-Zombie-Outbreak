'use strict';
// Weapons, shooting, things flying through the air (rockets, grenades, flames, zombie spit), explosions and
// the little particles. Real calibres are fine in names; real brand names are not.

// dmg = per bullet (pellets = bullets per shot), cd = seconds between shots, spread = radians, pierce = extra
// zombies a bullet goes through, ammo = which ammo it uses (none = never runs out), auto = hold to keep firing.
const WEAPONS = table({
  bat:         { name: 'Baseball Bat', melee: true, dmg: 32, reach: 1.15, arc: 0.75, cd: 0.5, knock: 3.5, price: 0, sound: 'bat', hit: 'bonk', slot: 1 },
  axe:         { name: 'Fire Axe', melee: true, dmg: 85, reach: 1.2, arc: 0.7, cd: 0.62, knock: 2, price: 150, sound: 'axe', hit: 'chop', slot: 1 },
  saber:       { name: 'Laser Sword', melee: true, dmg: 130, reach: 1.55, arc: 0.9, cd: 0.42, knock: 1.5, price: 700, sound: 'saber', hit: 'zap', cuts: true, slot: 1 },
  pistol:      { name: '9mm Pistol', dmg: 20, cd: 0.3, spread: 0.012, price: 0, sound: 'pistol', slot: 2 },
  shotgun:     { name: 'Pump Shotgun', dmg: 13, pellets: 8, cd: 0.85, spread: 0.085, ammo: 'shells', price: 60, sound: 'shotgun', slot: 3, knock: 1.5 },
  smg:         { name: 'SMG', dmg: 14, cd: 0.075, spread: 0.035, ammo: 'bullets', auto: true, price: 150, sound: 'smg', slot: 4 },
  rifle:       { name: '7.62 Battle Rifle', dmg: 44, cd: 0.14, spread: 0.008, pierce: 1, ammo: 'bullets', auto: true, price: 300, sound: 'rifle', slot: 4 },
  autoshotgun: { name: 'Auto Shotgun', dmg: 13, pellets: 8, cd: 0.27, spread: 0.1, ammo: 'shells', auto: true, price: 450, sound: 'shotgun', slot: 3, knock: 1.2 },
  flamer:      { name: 'Flamethrower', dmg: 10, cd: 0.05, ammo: 'fuel', auto: true, flame: true, price: 550, slot: 5 },
  rocket:      { name: 'Rocket Launcher', dmg: 150, blast: 2.5, cd: 0.9, ammo: 'rockets', price: 750, sound: 'rocket', slot: 6, rocket: true },
  minigun:     { name: '7.62 Minigun', dmg: 24, cd: 0.045, spread: 0.05, pierce: 1, ammo: 'bullets', auto: true, spin: 0.45, price: 1000, sound: 'mini', slot: 4 },
  laser:       { name: 'Laser Cannon', dmg: 170, cd: 0.5, pierce: 12, ammo: 'cells', price: 1400, sound: 'laser', slot: 7, beam: true },
});
const WEAPON_ORDER = ['bat', 'axe', 'saber', 'pistol', 'shotgun', 'autoshotgun', 'smg', 'rifle', 'minigun', 'flamer', 'rocket', 'laser'];
// Ammo: the most you can carry, a pickup, and what a new gun comes with.
const AMMO = table({
  bullets: { name: 'BULLETS', max: 400, pick: 40, give: 80, col: '#ffd23f' },
  shells:  { name: 'SHELLS', max: 80, pick: 10, give: 20, col: '#ff7a59' },
  rockets: { name: 'ROCKETS', max: 40, pick: 4, give: 8, col: '#ff5a5a' },
  fuel:    { name: 'FUEL', max: 300, pick: 60, give: 120, col: '#ff9a3a' },
  cells:   { name: 'CELLS', max: 120, pick: 20, give: 40, col: '#5ab0ff' },
});
const GRENADE = { dmg: 160, blast: 2.7, fuse: 1.6, max: 9 };

// ---- Shooting ----
function updateWeapon(p, dt, firing) {
  const wp = WEAPONS[p.weapon];
  p.cool -= dt;
  p.kick = Math.max(0, p.kick - dt * (wp.auto ? 9 : 4));
  p.flash = Math.max(0, p.flash - dt * 12);
  if (p.swing >= 0) { p.swing += dt / (wp.cd * 0.9); if (p.swing >= 1) p.swing = -1; if (p.swing >= 0.35 && !p.swung) { p.swung = true; meleeHit(p, wp); } }
  if (p.throwT >= 0) { p.throwT += dt / 0.55; if (p.throwT >= 0.6 && !p.thrown) { p.thrown = true; throwGrenade(p); } if (p.throwT >= 1) p.throwT = -1; }
  if (p.switchT > 0) { p.switchT -= dt; if (p.switchT <= 0.15 && p.nextWeapon) { p.weapon = p.nextWeapon; p.nextWeapon = null; Sound.play('swap'); } return; }
  // the minigun spins up first
  if (wp.spin) {
    p.spinV = approach(p.spinV || 0, firing ? 1 : 0, dt / wp.spin);
    p.spin = (p.spin || 0) + p.spinV * dt * 40;
    Sound.hold('mini' + p.id, 'mini', firing && p.spinV > 0.2 && hasAmmo(p, wp), p);
  }
  if (wp.flame) Sound.hold('flame' + p.id, 'flame', firing && hasAmmo(p, wp), p);
  if (!firing || p.cool > 0 || p.throwT >= 0) return;
  if (wp.spin && p.spinV < 0.6) return;
  if (!hasAmmo(p, wp)) {
    if (!p.emptyT || G.time - p.emptyT > 0.6) { p.emptyT = G.time; Sound.play('click'); toast('OUT OF ' + AMMO[wp.ammo].name + '!', '#ff9a3a'); }
    if (!wp.auto || !p.autoSwitched) { p.autoSwitched = true; bestWeapon(p); }
    return;
  }
  p.autoSwitched = false;
  p.cool = wp.cd;
  if (wp.melee) { p.swing = 0; p.swung = false; Sound.play(wp.sound, p); return; }
  if (wp.ammo) p.ammo[wp.ammo]--;
  p.kick = 1; p.flash = 1; G.light = Math.max(G.light, wp.flame ? 0.35 : 0.8);
  if (wp.sound && !wp.spin) Sound.play(wp.sound, p);
  else if (wp.spin && Math.random() < 0.5) Sound.play('mini', p);
  makeNoise(p.x, p.y, wp.flame ? 7 : 16);
  if (wp.flame) return fireFlame(p, wp);
  if (wp.rocket) return fireRocket(p, wp);
  if (wp.beam) return fireBeam(p, wp);
  const base = p.a + aimAssist(p, wp);
  for (let k = 0; k < (wp.pellets || 1); k++) hitscan(p, base + rand(-1, 1) * wp.spread * (k ? 1 : 0.4), wp);
  if (wp.pellets) shake(0.12);
}
// A little X on the crosshair when a shot lands (red when it was the last hit).
function hitMark(p, z) { if (p !== G.me) return; G.hitMark = z.state === 'dead' ? 0.3 : Math.max(G.hitMark || 0, 0.12); G.hitKill = z.state === 'dead'; }
const hasAmmo = (p, wp) => !wp.ammo || p.ammo[wp.ammo] > 0;
// Out of ammo: change to the best gun that still has some.
function bestWeapon(p) {
  for (let k = WEAPON_ORDER.length - 1; k >= 0; k--) {
    const id = WEAPON_ORDER[k], wp = WEAPONS[id];
    if (id !== p.weapon && p.owned.includes(id) && !wp.melee && hasAmmo(p, wp)) return switchWeapon(p, id);
  }
}
function switchWeapon(p, id) {
  if (!p.owned.includes(id) || id === p.weapon || p.nextWeapon === id) return;
  p.nextWeapon = id; p.switchT = 0.3; p.swing = -1;
}
// Next/previous gun you own (Q, the mouse wheel, LB/RB).
function cycleWeapon(p, dir) {
  const list = WEAPON_ORDER.filter(id => p.owned.includes(id));
  const cur = list.indexOf(p.nextWeapon || p.weapon);
  switchWeapon(p, list[(cur + dir + list.length) % list.length]);
}
// Number keys: slot 1 melee, 2 pistol, 3 shotguns, 4 rifles, 5 flamer, 6 rockets, 7 laser. Pressing again goes to the next one in that slot.
function slotWeapon(p, slot) {
  const list = WEAPON_ORDER.filter(id => p.owned.includes(id) && WEAPONS[id].slot === slot);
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

// A bullet: straight line, hits the nearest zombies (and barrels) before the wall.
function hitscan(p, a, wp) {
  const dx = Math.cos(a), dy = Math.sin(a);
  const wall = rayDist(p.x, p.y, dx, dy, 40);
  const hits = [];
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'hang') continue;
    const rx = z.x - p.x, ry = z.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0 || t > wall) continue;
    const e = Math.abs(rx * dy - ry * dx), rr = z.T.r * (z.T.small ? 1.35 : 1.1);
    if (e < rr) hits.push({ t, z });
  }
  for (const b of G.barrels) {
    if (b.gone) continue;
    const rx = b.x - p.x, ry = b.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0 || t > wall) continue;
    if (Math.abs(rx * dy - ry * dx) < b.r) hits.push({ t, b });
  }
  hits.sort((u, v) => u.t - v.t);
  let left = 1 + (wp.pierce || 0);
  for (const h of hits) {
    if (h.b) { hitBarrel(h.b, wp.dmg, p); left = 0; addPart(h.b.x - dx * 0.3, h.b.y - dy * 0.3, 0.3, 0, 0, 0.2, 0.15, 0xff30d0ff, 0.04, true); break; }
    const res = hurtZombie(h.z, wp.dmg * (p.dmgMul || 1), p, { knock: wp.knock || 1 });
    const hx = p.x + dx * (h.t - h.z.T.r * 0.6), hy = p.y + dy * (h.t - h.z.T.r * 0.6);
    if (res === 'shield') { sparks(hx, hy, 0.45, 4); left = 0; break; }
    goo(hx, hy, 0.25 + h.z.z + rand(0.25), 3);
    hitMark(p, h.z);
    if (--left <= 0) break;
  }
  if (left > 0 && wall < 40) {   // hit the wall: a puff of dust and a spark
    const hx = p.x + dx * (wall - 0.05), hy = p.y + dy * (wall - 0.05);
    addPart(hx, hy, rand(0.3, 0.7), 0, 0, 0.12, 0.25, 0xff9aa0a8, 0.04);
    if (Math.random() < 0.5) addPart(hx, hy, rand(0.3, 0.7), rand(-1, 1), rand(-1, 1), 0.1, 0.15, 0xff60e0ff, 0.03, true);
  }
}
function meleeHit(p, wp) {
  let hit = false;
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'hang') continue;
    const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy);
    if (d > wp.reach + z.T.r) continue;
    if (Math.abs(angDiff(p.a, Math.atan2(dy, dx))) > wp.arc) continue;
    if (!canSee(p.x, p.y, z.x, z.y)) continue;
    const res = hurtZombie(z, wp.dmg * (p.dmgMul || 1), p, { knock: wp.knock, cuts: wp.cuts });
    if (res === 'shield') sparks(z.x, z.y, 0.45, 5);
    else { goo(z.x - dx / d * z.T.r, z.y - dy / d * z.T.r, 0.4, 5); hitMark(p, z); }
    hit = true;
  }
  for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - p.x, b.y - p.y) < wp.reach + b.r && Math.abs(angDiff(p.a, Math.atan2(b.y - p.y, b.x - p.x))) < wp.arc) { hitBarrel(b, wp.dmg, p); hit = true; }
  if (hit) { Sound.play(wp.hit, p); shake(0.1); if (wp === WEAPONS.bat && Math.random() < 0.15) toast('HOME RUN!', '#ffd23f'); }
  makeNoise(p.x, p.y, 4);
}
function fireFlame(p, wp) {
  for (let k = 0; k < 2; k++) {
    const a = p.a + rand(-0.12, 0.12), sp = rand(6, 7.5);
    G.shots.push({ kind: 'flame', x: p.x + Math.cos(p.a) * 0.45, y: p.y + Math.sin(p.a) * 0.45, z: 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-0.1, 0.25), dmg: wp.dmg, life: 0.6, t: 0, r: 0.2, owner: p, hit: new Set() });
  }
}
function fireRocket(p, wp) {
  const a = p.a + aimAssist(p, wp) * 0.7, sp = 13;
  G.shots.push({ kind: 'rocket', x: p.x + Math.cos(a) * 0.3, y: p.y + Math.sin(a) * 0.3, z: 0.42, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0, dmg: wp.dmg, blast: wp.blast, life: 5, r: 0.12, owner: p });
  shake(0.2);
}
// The laser: straight through up to 12 zombies, all the way to the wall. Leaves a glowing beam for a moment.
function fireBeam(p, wp) {
  const a = p.a + aimAssist(p, wp), dx = Math.cos(a), dy = Math.sin(a);
  const wall = rayDist(p.x, p.y, dx, dy, 40);
  const hits = [];
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'hang') continue;
    const rx = z.x - p.x, ry = z.y - p.y, t = rx * dx + ry * dy;
    if (t > 0 && t < wall && Math.abs(rx * dy - ry * dx) < z.T.r * 1.2) hits.push({ t, z });
  }
  hits.sort((u, v) => u.t - v.t);
  hits.slice(0, 1 + wp.pierce).forEach(h => { hurtZombie(h.z, wp.dmg * (p.dmgMul || 1), p, { blast: true, knock: 0.5 }); goo(h.z.x, h.z.y, 0.5, 4); hitMark(p, h.z); });
  for (const b of G.barrels) { if (b.gone) continue; const rx = b.x - p.x, ry = b.y - p.y, t = rx * dx + ry * dy; if (t > 0 && t < wall && Math.abs(rx * dy - ry * dx) < b.r) hitBarrel(b, wp.dmg, p); }
  for (let t = 0.6; t < wall; t += 0.35) G.fx.push({ x: p.x + dx * t, y: p.y + dy * t, z: 0.37 - 0.12 * Math.max(0, 1 - t / 3), pic: 'beam', life: 0.18, t: 0, size: 0.1, bright: true });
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
  const a = p.a, sp = 7.5;
  G.shots.push({ kind: 'grenade', x: p.x + Math.cos(a) * 0.3, y: p.y + Math.sin(a) * 0.3, z: 0.55, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 2.2, life: GRENADE.fuse, r: 0.1, owner: p, dmg: GRENADE.dmg, blast: GRENADE.blast });
}

// ---- Things in the air ----
function updateShots(dt) {
  for (const s of G.shots) {
    s.t = (s.t || 0) + dt; s.life -= dt;
    if (s.kind === 'grenade') {
      s.vz -= 9 * dt;
      const ox = s.x, oy = s.y;
      s.x += s.vx * dt; if (!cellFree(cellAt(s.x, s.y))) { s.x = ox; s.vx *= -0.5; Sound.play('clink', s); }
      s.y += s.vy * dt; if (!cellFree(cellAt(s.x, s.y))) { s.y = oy; s.vy *= -0.5; Sound.play('clink', s); }
      s.z += s.vz * dt;
      if (s.z < 0.06) { s.z = 0.06; s.vz *= -0.4; s.vx *= 0.6; s.vy *= 0.6; if (Math.abs(s.vz) > 0.5) Sound.play('clink', s); }
      for (const z of G.zombies) if (z.state !== 'dead' && z.state !== 'hang' && Math.hypot(z.x - s.x, z.y - s.y) < z.T.r + 0.15 && s.z < 0.9 && s.t > 0.08) { s.life = 0; break; }
      if (s.life <= 0) { s.dead = true; explode(s.x, s.y, s.dmg, s.blast, { by: s.owner }); }
      continue;
    }
    const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
    s.z += (s.vz || 0) * dt;
    if (s.kind === 'flame') { s.vx *= Math.pow(0.15, dt); s.vy *= Math.pow(0.15, dt); s.r = 0.2 + s.t * 0.8; }
    if (!cellFree(cellAt(nx, ny)) || s.z < 0 || s.z > 1) {
      s.dead = true;
      if (s.kind === 'rocket') explode(s.x, s.y, s.dmg, s.blast, { by: s.owner });
      else if (s.kind === 'acid') { goo(s.x, s.y, s.z, 4); Sound.play('splat', s); }
      else if (s.kind === 'syringe') sparks(s.x, s.y, s.z, 3);
      continue;
    }
    s.x = nx; s.y = ny;
    if (s.life <= 0) { s.dead = true; continue; }
    if (s.enemy) {
      for (const p of G.players) {
        if (p.dead) continue;
        if (Math.hypot(p.x - s.x, p.y - s.y) < p.r + s.r) {
          hurtPlayer(p, s.dmg, s);
          s.dead = true;
          if (s.kind === 'acid') { goo(s.x, s.y, s.z, 5); Sound.play('acid', s); flashScreen('#7CFC4A', 0.35); }
          break;
        }
      }
      continue;
    }
    // the players' rockets and flames
    for (const z of G.zombies) {
      if (z.state === 'dead' || z.state === 'hang') continue;
      if (Math.hypot(z.x - s.x, z.y - s.y) > z.T.r + s.r || Math.abs((z.z || 0) + 0.35 - s.z) > 0.6) continue;
      if (s.kind === 'rocket') { s.dead = true; explode(s.x, s.y, s.dmg, s.blast, { by: s.owner, direct: z }); break; }
      if (s.kind === 'flame' && !s.hit.has(z)) { s.hit.add(z); hurtZombie(z, s.dmg * (s.owner.dmgMul || 1), s, { fire: true, knock: 0.2 }); z.burn = Math.max(z.burn, 2.5); }
    }
    if (s.kind === 'flame') for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - s.x, b.y - s.y) < b.r + s.r) hitBarrel(b, 4, s.owner);
    if (s.kind === 'rocket') {
      for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - s.x, b.y - s.y) < b.r + s.r) { s.dead = true; explode(s.x, s.y, s.dmg, s.blast, { by: s.owner }); break; }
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
  const exSize = Math.min(1.3, 0.45 + radius * 0.3);
  G.fx.push({ x, y, z: Math.max(0, 0.45 - exSize / 2), pic: 'ex', anim: 4, life: 0.5, t: 0, size: exSize, bright: true });
  for (let k = 0; k < 18; k++) addPart(x, y, rand(0.1, 0.6), rand(-4, 4), rand(-4, 4), rand(0.4, 0.9), rand(0.08, 0.16), o.gas ? pick([0xff40c060, 0xff60e080, 0xff2a8040]) : pick([0xff2a8cff, 0xff1ac8ff, 0xff60e0ff, 0xff505050]), 0.4, !o.gas);
  if (o.gas) for (let k = 0; k < 8; k++) G.fx.push({ x: x + rand(-1, 1) * radius * 0.5, y: y + rand(-1, 1) * radius * 0.5, z: 0.1, pic: 'puff', life: 1.2, t: 0, size: 0.5, tint: true });
  if (dmg <= 0) return;
  makeNoise(x, y, 18);
  for (const z of G.zombies.slice()) {
    if (z.state === 'dead' || z.state === 'hang') continue;
    const d = Math.hypot(z.x - x, z.y - y) - z.T.r;
    if (d > radius) continue;
    if (d > 0.4 && !canSee(x, y, z.x, z.y)) continue;
    const k = z === o.direct ? 1 : clamp(1 - d / radius, 0.25, 1);
    hurtZombie(z, dmg * k * (o.by && o.by.dmgMul || 1), { x, y }, { blast: true, knock: 2.5 });
  }
  for (const p of G.players) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d > radius || (d > 0.4 && !canSee(x, y, p.x, p.y))) continue;
    const k = clamp(1 - d / radius, 0.2, 1), own = o.by === p ? 0.35 : o.by ? 0 : 1;
    if (own > 0) hurtPlayer(p, dmg * k * own * (o.by ? 1 : o.playerMul ?? 0.6), { x, y });
    const a = Math.atan2(p.y - y, p.x - x); p.kx += Math.cos(a) * 4 * k; p.ky += Math.sin(a) * 4 * k;
  }
  for (const b of G.barrels) if (!b.gone && Math.hypot(b.x - x, b.y - y) < radius + b.r) hitBarrel(b, 999, o.by, 0.12 + Math.random() * 0.15);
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
  for (const q of G.parts) {
    q.life -= dt;
    q.vz -= q.grav * 6 * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.z < 0.01) { q.z = 0.01; q.vz *= -0.3; q.vx *= 0.5; q.vy *= 0.5; }
    if (!cellFree(cellAt(q.x, q.y))) { q.vx *= -0.3; q.vy *= -0.3; q.x += q.vx * dt * 2; q.y += q.vy * dt * 2; }
  }
  G.parts = G.parts.filter(q => q.life > 0);
  for (const f of G.fx) f.t += dt;
  G.fx = G.fx.filter(f => f.t < f.life);
}
// Green zombie goo (never red blood: it's a kids' game).
function goo(x, y, z, n) { for (let k = 0; k < n; k++) addPart(x, y, z, rand(-1.2, 1.2), rand(-1.2, 1.2), rand(0, 1.4), rand(0.03, 0.06), pick([0xff2ec24a, 0xff1f9a35, 0xff4ae06a, 0xff15702a]), 0.8); }
function gooBurst(x, y, n, r) { goo(x, y, 0.4, n); if (G.decals.length > 120) G.decals.shift(); G.decals.push({ x: x + rand(-0.1, 0.1), y: y + rand(-0.1, 0.1), size: r * 2.2 }); }
function sparks(x, y, z, n) { for (let k = 0; k < n; k++) addPart(x, y, z, rand(-2, 2), rand(-2, 2), rand(0.5, 2), 0.03, pick([0xff40e0ff, 0xffa0f8ff, 0xffffffff]), 0.6, true); }
function poof(x, y) { G.fx.push({ x, y, z: 0.05, pic: 'puff', life: 0.6, t: 0, size: 0.6 }); }
function ring(x, y, r, col) { for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; addPart(x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 0.05, Math.cos(a) * r * 2, Math.sin(a) * r * 2, 0.3, 0.08, col, 0.2, true); } }
