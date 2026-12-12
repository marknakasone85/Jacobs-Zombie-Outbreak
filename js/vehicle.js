'use strict';
// Driving (v0.7, the owner: "having a level where you're driving around... driving a car while shooting stuff and
// running over stuff"). In a level with `vehicle: 'truck'` you sit in a pickup truck the whole level:
//   W/S (left stick up/down) speed up, brake and reverse; A/D or the arrow keys (left stick sideways) steer;
//   the mouse (right stick, a touch drag) turns your view and aim anywhere: you shoot out of the window.
// The view turns with the truck (p.a = car.a + car.look). Running into zombies hurts or kills them (faster = harder;
// big ones and bosses stop the truck and bounce it back), walls bounce it, zombies' bites do half damage through it.
// js/carart.js draws the dashboard under the gun (game.js render).

const TRUCK = { r: 0.42, accel: 6.5, brake: 14, max: 9, maxBack: 3.2, coast: 1.8, steer: 2.1, ramMin: 1.6 };

function enterTruck(p) {
  p.car = { a: p.a, v: 0, steer: 0, look: 0, idleLook: 0, bump: 0 };
  p.r = TRUCK.r;
  if (WEAPONS[p.weapon].melee) {   // you can't swing a bat out of a truck window: the best gun with ammo
    const gun = [...WEAPON_ORDER].reverse().find(id => p.owned.includes(id) && !WEAPONS[id].melee && hasAmmo(p, WEAPONS[id]));
    p.weapon = gun || 'pistol';
  }
}

function driveTruck(p, dt) {
  const c = p.car, I = p.inp || INP;
  // looking round: the mouse/drag turns the view from the truck's heading; it drifts back ahead when you drive and
  // don't aim for a while (keyboard-only players just look where they drive)
  const padLook = (I.padTurn || 0) * TURN * dt;
  if (I.look || padLook) { c.look += I.look + padLook; c.idleLook = 0; } else c.idleLook += dt;
  I.look = 0;
  c.look = angDiff(0, c.look);
  if (I.fire) c.idleLook = 0;   // not while you're shooting at something
  if (c.idleLook > 1.6 && Math.abs(c.v) > 2.5) c.look = approach(c.look, 0, dt * 1.2);
  // speed
  const th = I.fwd;
  if (th > 0.1) c.v = c.v < 0 ? Math.min(0, c.v + TRUCK.brake * dt) : Math.min(TRUCK.max, c.v + TRUCK.accel * th * dt);
  else if (th < -0.1) c.v = c.v > 0 ? Math.max(0, c.v - TRUCK.brake * dt) : Math.max(-TRUCK.maxBack, c.v + TRUCK.accel * 0.6 * th * dt);
  else c.v = approach(c.v, 0, TRUCK.coast * dt);
  if (G.map.water[cellAt(p.x, p.y)]) c.v *= Math.pow(0.6, dt);
  // steering: turns quicker at speed, and the other way when reversing
  const st = clamp(I.side + (I.keyTurn || 0), -1, 1);
  c.steer = approach(c.steer, st, dt * 6);
  c.a += c.steer * TRUCK.steer * dt * clamp(c.v / 3, -1, 1);
  c.a = (c.a + Math.PI * 4) % (Math.PI * 2);
  // moving: bounce off walls
  const dx = Math.cos(c.a) * c.v * dt, dy = Math.sin(c.a) * c.v * dt, ox = p.x, oy = p.y;
  moveBody(p, dx + p.kx * dt, dy + p.ky * dt, TRUCK.r);
  const f = Math.pow(0.01, dt); p.kx *= f; p.ky *= f;
  const moved = Math.hypot(p.x - ox, p.y - oy) / Math.max(dt, 1e-3);
  if (Math.abs(c.v) > 2.2 && moved < Math.abs(c.v) * 0.45) {   // hit a wall
    if (c.bump <= 0) { shake(Math.min(0.6, Math.abs(c.v) / 14)); Sound.play('thud', p); if (typeof padRumble === 'function') padRumble(0.6, 0.3, 140); }
    c.bump = 0.3; c.v *= -0.25;
  }
  c.bump = Math.max(0, c.bump - dt);
  p.vx = Math.cos(c.a) * c.v; p.vy = Math.sin(c.a) * c.v;
  p.a = (c.a + c.look + Math.PI * 4) % (Math.PI * 2);
  // a little rumble in the view, and the engine
  p.bobAmt = approach(p.bobAmt, Math.min(0.35, Math.abs(c.v) / TRUCK.max * 0.35), dt * 4);
  p.bob += dt * (4 + Math.abs(c.v) * 1.5);
  Sound.hold('engine' + p.id, 'engine', !p.dead && G.state === 'play', p, clamp(Math.abs(c.v) / TRUCK.max, 0, 1));
  // doors open when you drive into them
  // doors and gates open as the truck comes: the faster it goes, the further ahead it calls them (a door takes about
  // half a second to open), across the truck's whole width
  if (Math.abs(c.v) > 0.3) {
    const fa = c.v > 0 ? c.a : c.a + Math.PI, reach = TRUCK.r + 0.45 + Math.abs(c.v) * 0.5, seen = new Set();
    for (let k = 0.4; k <= reach; k += 0.4) for (const side of [-0.3, 0, 0.3]) {
      const i = cellAt(p.x + Math.cos(fa) * k - Math.sin(fa) * side, p.y + Math.sin(fa) * k + Math.cos(fa) * side);
      if (i < 0 || G.map.kind[i] !== K_DOOR || seen.has(i)) continue;
      const d = G.map.door[i];
      if (d && d.exit && k > TRUCK.r + 0.45) continue;   // the exit only when you drive into it
      seen.add(i); bumpDoor(p, i);
    }
  }
  if (p.wantUse) { const di = doorAhead(p.x, p.y, c.a, TRUCK.r + 0.6); if (di >= 0) bumpDoor(p, di); p.wantUse = false; }
  ramZombies(p, dt);
  ramThings(p);
}

// Crates, boxes and cones break when you drive through them, and barrels go off (blasts don't hurt players).
function ramThings(p) {
  const c = p.car, sp = Math.abs(c.v);
  if (sp < 2.5) return;
  const hx = Math.cos(c.a) * Math.sign(c.v), hy = Math.sin(c.a) * Math.sign(c.v);
  const near = (o, r) => { const rx = o.x - p.x, ry = o.y - p.y; return Math.hypot(rx, ry) < TRUCK.r + r + 0.15 && rx * hx + ry * hy > 0; };
  for (const d of G.decor) if (d.hp && !d.broken && near(d, d.hitR || d.r || 0.3)) { breakProp(d, p); c.v *= 0.85; shake(0.2); }
  for (const b of G.barrels) if (!b.gone && !b.fuse && near(b, b.r)) { hitBarrel(b, 999, p, 0.08); c.v *= 0.8; }
}

// Running zombies over: a hit at speed hurts (fast enough = splat); big ones and bosses stop the truck and bounce it.
function ramZombies(p, dt) {
  const c = p.car, sp = Math.abs(c.v);
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'hang' || (z.ramT || 0) > G.time) continue;
    const rx = z.x - p.x, ry = z.y - p.y, d = Math.hypot(rx, ry);
    if (d > TRUCK.r + z.T.r + 0.08 || (z.z || 0) > 0.5) continue;
    const ahead = (rx * Math.cos(c.a) + ry * Math.sin(c.a)) * Math.sign(c.v || 1) > 0;
    if (!ahead || sp < TRUCK.ramMin) continue;
    z.ramT = G.time + 0.35;
    const nx = rx / (d || 1), ny = ry / (d || 1), big = z.T.boss || z.T.heavy;
    if (big) {
      hurtZombie(z, sp * (z.T.boss ? 16 : 22), p, { knock: 1.5 });
      if (z.state !== 'dead') { z.stun = Math.max(z.stun || 0, z.T.boss ? 0.7 : 0.9); z.hurtT = Math.max(z.hurtT, z.stun); z.dazed = Math.max(z.dazed || 0, z.stun); }   // staggering the whole time
      c.v *= -0.35; shake(0.55); Sound.play('thud', z); Sound.play('chop', z);
      if (typeof padRumble === 'function') padRumble(0.8, 0.5, 180);
    } else {
      hurtZombie(z, sp * 30, p, { knock: 3, gib: sp > 6.5 });
      if (z.state !== 'dead') { z.kx += nx * sp * 0.9; z.ky += ny * sp * 0.9; z.stun = Math.max(z.stun || 0, 0.6); }
      c.v *= 0.93; shake(0.15); Sound.play('splat', z);
      if (p === G.me && z.state === 'dead' && Math.random() < 0.25) toast(pick(['ROADKILL!', 'SPLAT!', 'BEEP BEEP!']), '#ffd23f');
    }
  }
}

// Wi-Fi friends ride in the back of the truck (p.ride) and shoot all round while player 1 drives: the drive-by.
// They stand in the truck bed behind the cab, side by side; where they look is their own (sent by their device).
const BED = [[-0.2, -0.17], [-0.2, 0.17], [-0.32, 0]];   // seats: [along the truck (- = behind the middle), across]
function rideTruck(p, dt) {
  const d = G.players.find(q => q.car);
  if (!d) return;
  const riders = G.players.filter(q => q.ride), seat = BED[Math.max(0, riders.indexOf(p)) % BED.length];
  const ca = Math.cos(d.car.a), sa = Math.sin(d.car.a);
  const x = d.x + ca * seat[0] - sa * seat[1], y = d.y + sa * seat[0] + ca * seat[1];
  p.vx = (x - p.x) / Math.max(dt, 1e-3); p.vy = (y - p.y) / Math.max(dt, 1e-3);   // how it really moved (not into a wall)
  if (Math.hypot(p.vx, p.vy) > 20) p.vx = p.vy = 0;   // just got in
  p.x = x; p.y = y; p.kx = p.ky = 0;
  p.bobAmt = approach(p.bobAmt, Math.min(0.4, Math.abs(d.car.v) / TRUCK.max * 0.4), dt * 4);
  p.bob += dt * (4 + Math.abs(d.car.v) * 1.5);
}
