'use strict';
// The mounted gun and the horde (1.0). The owner (2026-12-13): "controlling the high ground on one level, maybe
// like even a mounted weapon where there's like a whole horde of them".
//
// A decoration named 'turret' in a level's decor table is a heavy machine gun on a tripod (G.turrets). It points
// L.turretFace degrees (0 = east, 90 = south) and turns TURRET.arc each way. E / X / USE next to it gets on it
// (p.mount), E again or walking backwards gets off. It never runs out of ammo but gets hot: fire too long and it
// has to cool down (t.heat 0..1, t.over).
// L.horde = { spawn: [[x, y], ...], count, types: { walker: 5, runner: 3, ... }, after: 'mount' | 'red' | 'blue' |
// 'yellow', time }: a rush of zombies from the spawn cells, the first time anyone gets on a mounted gun (or picks up
// that keycard). They count in the kill counter from the start of the level.
// Wi-Fi: the host decides who's on which gun (snapshot: each player's row has [turret, heat, over] at 35); a guest's
// own device turns and shoots it at once like a gun of its own.

const TURRET = {
  arc: 75 * Math.PI / 180,   // how far it turns each way
  rate: 11,                  // shots a second
  heatUp: 1 / 5.5,           // about 5.5 s of non-stop fire to get too hot
  coolDown: 1 / 3,           // and 3 s to cool right down
  ready: 0.3,                // after overheating it fires again below this
  seat: 0.62,                // where you stand: this far behind it
  reach: 1.35,               // how close you have to be to get on
};
// What a shot does (for hitscan; goes through one zombie and through riot shields).
const TURRET_WP = { name: 'Mounted Gun', dmg: 30, pierce: 1, knock: 1.4, ap: true, spread: 0.018, dance: true };   // dance: held and twitching like under the minigun

// ---- Setting up (items.js placeThings calls makeTurret for a 'turret' decoration) ----
function makeTurret(d, L) {
  const a = ((L && Number.isFinite(L.turretFace) ? L.turretFace : 0) * Math.PI) / 180;
  const t = { i: G.turrets.length, x: d.x, y: d.y, a, heat: 0, over: false, user: -1, cool: 0, kick: 0, flash: 0, spin: 0, d };
  d.turret = t;
  G.turrets.push(t);
  return t;
}
// The tripod gun as others see it (a billboard: it faces you from every side).
function turretPic() {
  if (turretPic.p) return turretPic.p;
  return (turretPic.p = makePic(56, 48, (c) => {
    const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    c.strokeStyle = '#3a3f36'; c.lineWidth = 3; c.beginPath();   // tripod legs
    c.moveTo(28, 30); c.lineTo(10, 47); c.moveTo(28, 30); c.lineTo(46, 47); c.moveTo(28, 30); c.lineTo(28, 47); c.stroke();
    R(24, 26, 8, 8, '#2c302a');                                  // the pivot
    R(6, 8, 44, 20, '#4a5a3a'); R(6, 8, 44, 3, '#5f7249'); R(6, 25, 44, 3, '#34402a');   // the shield
    for (const x of [9, 46]) for (const y of [11, 23]) R(x, y, 2, 2, '#7d8c66');       // rivets
    R(21, 12, 14, 9, '#1b1f19'); R(22, 13, 12, 7, '#262b24');    // the gun behind its window
    R(25, 15, 6, 4, '#0c0e0b'); R(27, 16, 2, 2, '#38403a');     // the muzzle, end on
    R(4, 6, 48, 2, '#2a3322');
  }));
}
const TURRET_INFO = { h: 0.62, r: 0.3 };

// ---- Getting on and off ----
// E / X / USE: get on a free mounted gun you're next to, or off the one you're on. Returns true if it did either.
function turretUse(p) {
  if (p.mount) { turretOff(p); return true; }
  if (!G.turrets || !G.turrets.length || p.car || p.ride || p.dead) return false;
  let best = null, bd = TURRET.reach;
  for (const t of G.turrets) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < bd && t.user < 0 && Math.abs((t.d.gz || 0) - (p.gz || 0)) < 0.5) { bd = d; best = t; }
  }
  if (!best) return false;
  p.mount = best; best.user = p.id; best.cool = 0;
  p.a = best.a + clamp(angDiff(best.a, p.a), -TURRET.arc, TURRET.arc) * 0.3;
  seatOn(p, best);
  Sound.play('turretmount', p);
  if (p === G.me) tip('turret');
  if (G.horde && G.horde.after === 'mount') startHorde();
  return true;
}
function turretOff(p) {
  const t = p.mount; if (!t) return;
  t.user = -1; p.mount = null; p.offAsked = false;
  Sound.play('turretmount', p);
}
// Stand behind the gun (if that spot is free; else stay where you are).
function seatOn(p, t) {
  const sx = t.x - Math.cos(t.a) * TURRET.seat, sy = t.y - Math.sin(t.a) * TURRET.seat, i = cellAt(sx, sy);
  if (i >= 0 && cellFree(i) && Math.abs(floorH(i) - (t.d.gz || 0)) < 0.3) { p.x = sx; p.y = sy; }
  p.vx = p.vy = 0; p.kx = p.ky = 0;
}

// ---- On the gun (player.js updatePlayer calls this instead of walking) ----
// I = the buttons (INP, or a Wi-Fi friend's). ghost = a Wi-Fi guest's own device (the host shoots for real).
function mountedStep(p, dt, I, ghost) {
  const t = p.mount;
  if (!t || p.dead) { if (t) turretOff(p); return; }
  if (!p.remote) {   // (a Wi-Fi friend turns on their own device: p.a comes with their buttons)
    p.a += I.look; I.look = 0;
    p.a += I.turn * TURN * dt * 0.8 / zoomOf(p);
  }
  const off = angDiff(t.a, p.a);
  if (Math.abs(off) > TURRET.arc) p.a = t.a + Math.sign(off) * TURRET.arc;
  p.a = (p.a + Math.PI * 4) % (Math.PI * 2);
  seatOn(p, t);
  p.bobAmt = approach(p.bobAmt, 0, dt * 6);
  // walking backwards gets you off (on a Wi-Fi guest that's a 'use' sent to the host: js/netgame.js)
  if (!p.remote && I.fwd < -0.5) { if (!ghost) { turretOff(p); return; } }
  turretFire(p, t, dt, I.fire && G.state === 'play' && !p.menu, ghost);
}
function turretFire(p, t, dt, firing, ghost) {
  t.kick = Math.max(0, t.kick - dt * 10); t.flash = Math.max(0, t.flash - dt * 12);
  t.cool -= dt;
  if (firing && !t.over) {
    t.spin = Math.min(1, t.spin + dt * 5);
    t.heat = Math.min(1, t.heat + TURRET.heatUp * dt);
    if (t.heat >= 1) { t.over = true; Sound.play('overheat', p); if (p === G.me) toast('OVERHEATED! LET IT COOL', '#ff8a3a'); }
    while (t.cool <= 0) {
      t.cool += 1 / TURRET.rate;
      t.kick = 1; t.flash = 1; G.light = Math.max(G.light, 0.5);
      if (p === G.me) shake(0.05);
      if (p.remote) G.muteFor = p.id;   // the friend's device already played it
      Sound.play('turret', p);
      G.muteFor = -1;
      const a = p.a + aimAssist(p, TURRET_WP) + rand(-1, 1) * TURRET_WP.spread, sl = aimUpDown(p, a);
      if (ghost) {   // a Wi-Fi guest: the host does the hitting; here just the tracer
        const E = shotEnd(p.x, p.y, Math.cos(a), Math.sin(a), sl, eyeOf(p));
        addTracer(p, a, E.t, E.z, TURRET_WP, null, sl);
        continue;
      }
      hitscan(p, a, TURRET_WP, sl);
      makeNoise(p.x, p.y, 16);
    }
  } else {
    t.spin = Math.max(0, t.spin - dt * 1.5);
    t.cool = Math.max(t.cool, 0);
    t.heat = Math.max(0, t.heat - TURRET.coolDown * dt);
    if (t.over && t.heat < TURRET.ready) { t.over = false; Sound.play('clink', p); }
  }
  if (t.over && Math.random() < dt * 14) {   // smoke off the hot barrel
    const k = 0.9;
    addPart(t.x + Math.cos(t.a) * 0.2, t.y + Math.sin(t.a) * 0.2, (t.d.gz || 0) + k * 0.62, rand(-0.2, 0.2), rand(-0.2, 0.2), rand(0.3, 0.7), rand(0.03, 0.06), pick([0xff707070, 0xff909090, 0xff585858]), -0.15);
  }
}
// Every frame (game.js): free a gun whose rider went down or left; guns nobody holds cool down.
function updateTurrets(dt) {
  if (!G.turrets) return;
  for (const t of G.turrets) {
    if (t.user >= 0) {
      const p = G.players.find(q => q.id === t.user);
      if (!p || p.dead || p.mount !== t) { t.user = -1; if (p && p.mount === t) p.mount = null; }
    }
    if (t.user < 0) { t.kick = 0; t.flash = 0; t.spin = Math.max(0, t.spin - dt); t.heat = Math.max(0, t.heat - TURRET.coolDown * dt); if (t.over && t.heat < TURRET.ready) t.over = false; }
  }
  updateHorde(dt);
}

// ---- The horde ----
function setupHorde(L) {
  G.horde = null;
  const H = L && L.horde;
  if (!H || !Array.isArray(H.spawn) || !H.spawn.length) return;
  const types = H.types || { walker: 1 }, names = Object.keys(types).filter(t => own(ZTYPES, t) && types[t] > 0);
  if (!names.length) return;
  const tot = names.reduce((n, t) => n + types[t], 0), list = [];
  for (let k = 0; k < clamp(H.count | 0, 0, 80); k++) {
    let r = Math.random() * tot, pickT = names[0];
    for (const t of names) { r -= types[t]; if (r <= 0) { pickT = t; break; } }
    list.push(pickT);
  }
  G.horde = { list, spawn: H.spawn.filter(s => Array.isArray(s)).map(([x, y]) => [x + 0.5, y + 0.5]), after: H.after || 'mount', on: false, t: 1.5, gap: (H.time || 40) / Math.max(1, list.length) };
  G.killGoal += list.reduce((n, t) => n + brood(t), 0);   // counted from the start (CLAUDE.md: the kill counter)
}
function startHorde() {
  const H = G.horde; if (!H || H.on) return;
  H.on = true;
  banner('HORDE INCOMING!', 'HOLD THE HIGH GROUND');
  radioSay('A HUGE HORDE IS COMING YOUR WAY! GET ON THAT MOUNTED GUN AND HOLD THE HIGH GROUND!');
  Sound.play('scream');
}
function updateHorde(dt) {
  const H = G.horde; if (!H || !H.on || !H.list.length || G.state !== 'play') return;
  H.t -= dt;
  let tries = 0;
  while (H.t <= 0 && H.list.length && tries++ < 4) {
    H.t += H.gap * rand(0.5, 1.5);
    const [sx, sy] = pick(H.spawn), x = sx + rand(-0.3, 0.3), y = sy + rand(-0.3, 0.3), i = cellAt(x, y);
    if (i < 0 || !cellFree(i)) continue;
    const z = spawnZombie(H.list.pop(), x, y, { awake: true });
    if (z) { z.state = 'chase'; z.sees = true; }
  }
}
// A keycard was picked up (items.js): some hordes start then.
function hordeKey(key) { if (G.horde && G.horde.after === key) startHorde(); }

// ---- Drawing ----
// Your view on the gun: drawn on the 480x270 hands layer instead of a weapon (game.js render).
function drawTurretView(c, p) {
  const t = p.mount; if (!t) return;
  const kx = (Math.random() - 0.5) * t.kick * 3, ky = t.kick * 6, h = t.heat;
  c.save(); c.translate(kx, ky);
  // the barrel with its cooling jacket, getting red when hot
  const hot = (r, g, b) => `rgb(${Math.min(255, r + h * 150) | 0},${Math.max(0, g + h * 30) | 0},${Math.max(0, b - h * 20) | 0})`;
  c.fillStyle = hot(40, 44, 40); c.beginPath(); c.moveTo(226, 232); c.lineTo(254, 232); c.lineTo(247, 150); c.lineTo(233, 150); c.closePath(); c.fill();
  c.fillStyle = hot(58, 62, 56); c.fillRect(234, 152, 4, 76);
  c.fillStyle = '#15170f';
  for (let k = 0; k < 6; k++) { const y = 160 + k * 12, w = 7 + k * 1.6; c.fillRect(240 - w / 2, y, w, 4); }   // holes in the jacket
  c.fillStyle = '#0b0c09'; c.fillRect(234, 146, 12, 7);   // the muzzle
  // the shield, with a window to look through
  c.fillStyle = '#46553a';
  c.beginPath(); c.moveTo(96, 270); c.lineTo(112, 196); c.lineTo(206, 186); c.lineTo(206, 214); c.lineTo(274, 214); c.lineTo(274, 186); c.lineTo(368, 196); c.lineTo(384, 270); c.closePath(); c.fill();
  c.fillStyle = '#5a6c49'; c.fillRect(112, 196, 94, 4); c.fillRect(274, 196, 94, 4);
  c.fillStyle = '#323d29'; c.fillRect(100, 258, 280, 12);
  c.fillStyle = '#8a9873'; for (const [x, y] of [[124, 206], [192, 202], [288, 202], [356, 206], [118, 246], [362, 246]]) c.fillRect(x, y, 3, 3);
  // the gun's body and the two grips, with your hands on them
  c.fillStyle = '#2a2d26'; c.fillRect(204, 222, 72, 48);
  c.fillStyle = '#3c4036'; c.fillRect(204, 222, 72, 6);
  c.fillStyle = '#1d1f1a'; c.fillRect(214, 236, 52, 4);
  const skin = '#c98f66', sleeve = '#3d4a36';
  for (const sx of [-1, 1]) {
    const gx = 240 + sx * 46;
    c.fillStyle = '#1b1c18'; c.fillRect(gx - 5, 232, 10, 38);   // a grip
    c.fillStyle = sleeve; c.fillRect(gx - 16 + sx * 4, 252, 28, 18);
    c.fillStyle = skin; c.beginPath(); c.ellipse(gx, 244, 11, 9, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#a8724f'; c.fillRect(gx - 8, 240, 16, 2); c.fillRect(gx - 8, 245, 16, 2);
  }
  // the muzzle flash
  if (t.flash > 0.3) {
    c.globalCompositeOperation = 'lighter';
    const f = t.flash, r = 10 + f * 12;
    const g = c.createRadialGradient(240, 146, 1, 240, 146, r * 1.6);
    g.addColorStop(0, 'rgba(255,250,210,0.95)'); g.addColorStop(0.4, 'rgba(255,190,70,0.8)'); g.addColorStop(1, 'rgba(255,120,20,0)');
    c.fillStyle = g; c.beginPath(); c.arc(240, 146, r * 1.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,240,170,0.9)';
    for (let k = 0; k < 4; k++) { const an = k * Math.PI / 2 + Math.random() * 0.4; c.beginPath(); c.moveTo(240, 146); c.lineTo(240 + Math.cos(an - 0.15) * r * 0.5, 146 + Math.sin(an - 0.15) * r * 0.5); c.lineTo(240 + Math.cos(an) * r * 1.5, 146 + Math.sin(an) * r * 1.5); c.lineTo(240 + Math.cos(an + 0.15) * r * 0.5, 146 + Math.sin(an + 0.15) * r * 0.5); c.fill(); }
    c.globalCompositeOperation = 'source-over';
  }
  c.restore();
}
// The heat gauge and how to get off (hud.js drawHUD, 960x540).
function drawTurretHud(c, p) {
  const t = p.mount; if (!t) return;
  const w = 250, x = W - w - 24, y = H - 96;   // where the weapon bar is when you're on foot
  c.fillStyle = 'rgba(8,10,12,0.72)'; c.fillRect(x - 10, y - 24, w + 20, 52);
  c.font = '13px Bungee, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillStyle = t.over ? (Math.sin(G.time * 14) > 0 ? '#ff5a3a' : '#ffd23f') : '#e8e2d0';
  c.fillText(t.over ? 'OVERHEATED!' : 'MOUNTED GUN', x, y - 6);
  c.textAlign = 'right'; c.fillStyle = '#9fb0a0';
  c.fillText(touch.on ? 'USE: GET OFF' : lastInput === 'pad' ? 'X: GET OFF' : 'E: GET OFF', x + w, y - 6);
  c.fillStyle = '#20252a'; c.fillRect(x, y, w, 12);
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, '#5ad05a'); g.addColorStop(0.6, '#ffd23f'); g.addColorStop(1, '#ff3a2a');
  c.fillStyle = g; c.fillRect(x, y, w * t.heat, 12);
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.strokeRect(x + 0.5, y + 0.5, w - 1, 11);
  c.textAlign = 'left';
}
if (typeof TIPS !== 'undefined') TIPS.turret = {
  keys: 'HOLD CLICK TO FIRE. IT NEVER RUNS OUT BUT GETS HOT: SHOOT IN BURSTS. E OR S TO GET OFF',
  touch: 'HOLD FIRE TO SHOOT. IT NEVER RUNS OUT BUT GETS HOT: SHOOT IN BURSTS. USE TO GET OFF',
  pad: 'HOLD RT TO FIRE. IT NEVER RUNS OUT BUT GETS HOT: SHOOT IN BURSTS. X TO GET OFF',
};
