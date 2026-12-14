'use strict';
// The player: moving, turning, bumping into doors, getting hurt.

const WALK = 3.3, SPRINT = 4.8;           // cells per second
const TURN = 2.7;                         // radians per second with the arrow keys / a stick at full tilt
const P_RADIUS = 0.24;
const PITCH_MAX = 0.36;                   // how far you can look up or down (radians)
const PITCH_RATE = 1.5;                   // radians per second with a stick or Page Up / Page Down
// Up on a ledge you can look further down (1.0, the high ground).
const pitchMax = p => PITCH_MAX + clamp((p.gz || 0) * 0.28, 0, 0.32);

function makePlayer(id, from) {
  const s = from || save.player;
  return {
    id, x: 0, y: 0, a: 0, pitch: 0, r: P_RADIUS, vx: 0, vy: 0, kx: 0, ky: 0,
    // upgrades (js/game.js UPGRADES): health and armor plating at the start of every level, damage for every weapon
    up: Object.fromEntries(UPGRADES.map(u => [u.id, upLevel(s, u.id)])),   // (all of them, or a Wi-Fi save would lose one)
    hp: 100 + 25 * upLevel(s, 'hp'), maxHp: 100 + 25 * upLevel(s, 'hp'), armor: Math.max(s.armor || 0, 25 * upLevel(s, 'plate')), dmgMul: 1 + 0.1 * upLevel(s, 'dmg'), keys: {},
    owned: s.owned.slice(), ammo: Object.assign({ bullets: 0, shells: 0, rockets: 0, fuel: 0, cells: 0 }, s.ammo),
    grenades: s.grenades, coins: s.coins, weapon: s.weapon && s.owned.includes(s.weapon) ? s.weapon : 'pistol',
    cool: 0, kick: 0, flash: 0, swing: -1, throwT: -1, switchT: 0, nextWeapon: null, spin: 0, spinV: 0,
    bob: 0, bobAmt: 0, hurtT: 0, hitFrom: 0, hitT: 0, jabT: -1, dead: false, deadT: 0, coinFlash: 0, coarseAim: false, stepT: 0,
  };
}

function updatePlayer(p, dt) {
  p.hurtT = Math.max(0, p.hurtT - dt); p.hitT = Math.max(0, p.hitT - dt); p.coinFlash = Math.max(0, p.coinFlash - dt * 2);
  if (p.dead) { p.deadT += dt; return; }
  // A Wi-Fi friend (js/netgame.js, on the host) walks and looks on their own device: p.remote, p.inp = their buttons.
  const I = p.inp || INP;
  if (!p.remote) {
    p.coarseAim = lastInput === 'touch' || lastInput === 'pad'; p.aimAuto = save.aimAuto;
    // looking up and down (AIM UP/DOWN: AUTO keeps you looking straight ahead and aims for you)
    p.pitch = p.aimAuto ? 0 : clamp(p.pitch - I.lookY + I.pitch * PITCH_RATE * dt, -pitchMax(p), PITCH_MAX);
    I.lookY = 0;
  }
  if (p.mount) mountedStep(p, dt, I);   // on a mounted gun (js/turret.js)
  else if (p.car) driveTruck(p, dt);   // in a truck (js/vehicle.js)
  else if (p.ride) rideTruck(p, dt);   // a friend in the back of the truck (js/vehicle.js)
  else if (p.remote) followFriend(p, dt);   // where the friend's device says they walked (js/netgame.js)
  else walk(p, dt, I);
  floorStep(p, dt);
  const ci = cellAt(p.x, p.y); if (ci >= 0) G.map.seen[ci] = 1;
  markSeen(p);
  pickUps(p);
  updateSearch(p, dt);
  p.aiming = !!I.aim;
  if (p.remote) G.muteFor = p.id;   // a Wi-Fi friend's own gun: their device already played it (js/netgame.js)
  updateWeapon(p, dt, I.fire && G.state === 'play' && !p.search && !p.menu && !p.mount);
  G.muteFor = -1;
}
// Ledges and stairs (1.0): falling off, and a smooth camera going up and down stairs (also a Wi-Fi guest's own player).
function floorStep(p, dt) {
  if (!G.map.anyRaised || p.car || p.ride) { p.viewZ = p.gz || 0; return; }
  if (p.remote) p.gz = groundAt(p.x, p.y, p.r);
  else if (!p.mount) { const fell = fallStep(p, p.r, dt); if (fell > 0.6) { Sound.play('thud', p); shake(Math.min(0.3, fell * 0.15)); } }
  p.viewZ = p.viewZ === undefined ? (p.gz || 0) : p.viewZ + ((p.gz || 0) - p.viewZ) * Math.min(1, dt * 14);
}
// On foot: turning with the keys and the mouse, moving, bumping into doors.
function walk(p, dt, I = INP) {
  // turning
  p.a += I.look; I.look = 0;
  p.a += I.turn * TURN * dt * (I.run ? 1.15 : 1) / zoomOf(p);   // turning slower when zoomed in
  p.a = (p.a + Math.PI * 4) % (Math.PI * 2);
  // moving
  const water = G.map.water[cellAt(p.x, p.y)] ? 0.7 : 1;
  const sp = (I.run ? SPRINT : WALK) * water * (1 - 0.4 * (p.aimK || 0));   // aiming: walking slower
  const ca = Math.cos(p.a), sa = Math.sin(p.a);
  let mx = ca * I.fwd - sa * I.side, my = sa * I.fwd + ca * I.side;
  const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
  // a little speed-up and slow-down, so it doesn't feel like ice or like a robot
  const k = Math.min(1, dt * 14);
  p.vx += (mx * sp - p.vx) * k; p.vy += (my * sp - p.vy) * k;
  const ox = p.x, oy = p.y;
  moveBody(p, (p.vx + p.kx) * dt, (p.vy + p.ky) * dt, p.r);
  const f = Math.pow(0.01, dt); p.kx *= f; p.ky *= f;
  const moved = Math.hypot(p.x - ox, p.y - oy) / Math.max(dt, 1e-3);
  p.bobAmt = approach(p.bobAmt, Math.min(1, moved / WALK), dt * 6);
  p.bob += dt * moved * 2.4;
  p.stepT -= dt * moved;
  if (p.stepT <= 0) { p.stepT = 1.6; if (moved > 0.5) Sound.play(water < 1 ? 'splash' : 'step', p); }
  // walking into a door opens it (and E opens the one in front of you)
  if ((ml > 0.1 || p.wantUse) && !G.ghost) {
    const ang = ml > 0.1 ? Math.atan2(my, mx) : p.a;
    const di = doorAhead(p.x, p.y, ang, p.r + 0.45);
    if (di >= 0) bumpDoor(p, di);
    p.wantUse = false;
  }
}
function bumpDoor(p, di) {
  const why = tryDoor(di, p, false);
  if (!why) return;
  if (why === 'exit') return levelDone();
  if (p.lockT && G.time - p.lockT < 1.2) return;
  p.lockT = G.time;
  if (why === 'boss') { toast(`DEFEAT ${G.level.bossName || 'THE BOSS'} TO OPEN THE EXIT!`, '#ff5a5a'); Sound.play('locked'); }
  else if (own(KEY_COLS, why)) { toast(`YOU NEED THE ${why.toUpperCase()} KEYCARD`, KEY_COLS[why]); Sound.play('locked'); if (p === G.me) tip('locked'); }
}
// The map shows cells you've seen: a quick fan of rays every few frames.
function markSeen(p) {
  G.seenT = (G.seenT || 0) + 1;
  if (G.seenT % 4) return;
  const M = G.map;
  for (let k = -8; k <= 8; k++) {
    const a = p.a + k * (FOV / 16), dx = Math.cos(a), dy = Math.sin(a), d = Math.min(12, rayDist(p.x, p.y, dx, dy, 12) + 0.6);
    for (let t = 0; t < d; t += 0.45) { const i = cellAt(p.x + dx * t, p.y + dy * t); if (i >= 0) M.seen[i] = 1; }
  }
}

// from = { x, y } of whatever hurt you (shows a red mark on that side).
function hurtPlayer(p, dmg, from) {
  if (p.dead || dmg <= 0 || G.state !== 'play') return;
  if (G.godMode) return;
  if (p.car) dmg *= 0.5;   // the truck takes half
  else if (p.ride) dmg *= 0.7;   // in the back of it, a bit less
  dmg = Math.round(dmg);
  if (p.armor > 0) { const soak = Math.min(p.armor, Math.ceil(dmg * 0.6)); p.armor -= soak; dmg -= soak; }
  p.hp -= dmg; p.hurtT = 0.35;
  if (from) { p.hitFrom = Math.atan2(from.y - p.y, from.x - p.x); p.hitT = 1; }
  shake(Math.min(0.5, 0.12 + dmg / 60));
  if (p === G.me) { Sound.play('hurt', undefined); if (typeof padRumble === 'function') padRumble(0.5, 0.3, 120); }
  if (p.hp <= 0) {
    p.hp = 0; p.dead = true; p.deadT = 0;
    Sound.play('die', undefined);
    Sound.hold('mini' + p.id, 'mini', false); Sound.hold('flame' + p.id, 'flame', false);
    flashScreen('#a0000c', 0.55);   // the death scene follows (js/death.js); THE ZOMBIES GOT YOU! comes from updatePlay
  }
}
function padRumble(strong, weak, ms) {
  try {
    for (const gp of navigator.getGamepads ? navigator.getGamepads() : []) {
      const v = gp && gp.vibrationActuator;
      if (v && v.playEffect) v.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
    }
  } catch (e) { /* no buzz */ }
}
