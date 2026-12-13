'use strict';
// Zombies: what each kind can do, how they wake up, find you, bite, and die.
//
// A zombie = { type, T, art, x, y, a (facing), hp, maxHp, state ('idle' | 'chase' | 'hang' | 'dead'),
//   cd (attack cool-down), atkT (attack animation), hurtT, flash, step (walk animation), kx, ky (knock-back),
//   rage (s), burn (s), z (height off the floor: bats, spiders, the hopping mascot), shield (riot), ... }
// Speeds are in cells per second; damage is out of the player's 100 health.
// Bosses have boss: true and their own trick (bossAI).

const ZTYPES = table({
  walker:    { hp: 60,  speed: 0.85, dmg: 8,  r: 0.28, coins: 1, voice: 'walker' },
  runner:    { hp: 45,  speed: 2.1,  dmg: 6,  r: 0.26, coins: 1, voice: 'runner' },
  crawler:   { hp: 45,  speed: 0.6,  dmg: 7,  r: 0.3,  coins: 1, voice: 'walker', small: true },
  brute:     { hp: 450, speed: 0.85, dmg: 22, r: 0.4,  coins: 6, voice: 'brute', heavy: true, charge: [3, 6, 4.2, 1.1, 5] },
  bloater:   { hp: 110, speed: 0.6,  dmg: 10, r: 0.4,  coins: 3, voice: 'bloater', pop: [45, 2.2] },
  spitter:   { hp: 70,  speed: 0.8,  dmg: 6,  r: 0.28, coins: 2, voice: 'walker', spit: [2.6, 9, 10] },
  bombie:    { hp: 50,  speed: 1.5,  dmg: 0,  r: 0.28, coins: 2, voice: 'runner', bomb: [130, 2.7] },
  riot:      { hp: 110, speed: 0.8,  dmg: 10, r: 0.32, coins: 3, voice: 'walker', shield: 260 },
  screamer:  { hp: 60,  speed: 0.9,  dmg: 6,  r: 0.27, coins: 2, voice: 'runner', scream: [8, 8] },
  dog:       { hp: 35,  speed: 3.0,  dmg: 6,  r: 0.25, coins: 1, body: 'dog', small: true },
  rat:       { hp: 8,   speed: 2.4,  dmg: 2,  r: 0.12, coins: 0.3, body: 'rat', small: true, atkCd: 0.5 },
  bat:       { hp: 14,  speed: 2.6,  dmg: 3,  r: 0.15, coins: 0.3, body: 'bat', fly: 0.45, small: true },
  spider:    { hp: 45,  speed: 1.7,  dmg: 6,  r: 0.22, coins: 1, body: 'spider', drops: true, small: true },
  slime:     { hp: 90,  speed: 0.7,  dmg: 8,  r: 0.3,  coins: 2, body: 'slime', split: ['blob', 2] },
  blob:      { hp: 25,  speed: 1.2,  dmg: 4,  r: 0.18, coins: 0.5, body: 'slime', small: true },
  gator:     { hp: 160, speed: 1.2,  dmg: 14, r: 0.38, coins: 4, body: 'gator', charge: [1.5, 3.5, 5, 0.45, 3] },
  mannequin: { hp: 70,  speed: 3.2,  dmg: 10, r: 0.26, coins: 2, voice: 'walker', statue: true },
  // bosses
  nurse:       { hp: 1000, speed: 0.9,  dmg: 14, r: 0.5, coins: 120, voice: 'boss', boss: true, name: 'THE HEAD NURSE', hint: 'KEEP MOVING ROUND HER. WHEN SHE RAISES HER ARM, STEP SIDEWAYS: THE SYRINGES FLY STRAIGHT' },
  roadhulk:    { hp: 1700, speed: 1.0,  dmg: 28, r: 0.55, coins: 150, voice: 'roadhulk', boss: true, name: 'THE ROAD HULK', hint: 'WHEN HE ROARS HE CHARGES: STEP OUT OF THE WAY, THEN SHOOT HIM WHILE HE IS DIZZY', charge: [2.5, 9, 5.5, 1.4, 4] },
  conductor:   { hp: 1700, speed: 1.05, dmg: 26, r: 0.55, coins: 160, voice: 'boss', boss: true, name: 'THE CONDUCTOR', hint: 'HE CHARGES AND WHISTLES FOR RUNNERS: STEP ASIDE AND KEEP SHOOTING', charge: [2.5, 10, 6, 1.3, 5] },
  mascot:      { hp: 2000, speed: 0.9,  dmg: 22, r: 0.55, coins: 180, body: 'mascot', boss: true, name: 'THE MEGA MASCOT', hint: 'IT HOPS AT YOU: KEEP MOVING SO IT LANDS WHERE YOU WERE' },
  ratking:     { hp: 1900, speed: 1.1,  dmg: 22, r: 0.55, coins: 180, body: 'rat', boss: true, name: 'THE RAT KING', hint: 'IT CALLS RATS: BACK OFF AND THROW A GRENADE INTO THE CROWD' },
  patientzero: { hp: 3600, speed: 1.0,  dmg: 30, r: 0.6, coins: 300, voice: 'boss', boss: true, name: 'PATIENT ZERO', hint: 'STEP SIDEWAYS TO DODGE THE ACID, AND OUT OF THE WAY WHEN IT CHARGES', charge: [3, 9, 5.5, 1.2, 7] },
});
const ZLETTERS = table({ w: 'walker', r: 'runner', c: 'crawler', u: 'brute', f: 'bloater', s: 'spitter', x: 'bombie', q: 'riot', e: 'screamer', d: 'dog', t: 'rat', v: 'bat', i: 'spider', o: 'slime', g: 'gator', m: 'mannequin' });
const DIFFS = table({
  easy:   { name: 'EASY',   hp: 0.6, dmg: 0.5, speed: 0.9 },
  normal: { name: 'NORMAL', hp: 1,   dmg: 1,   speed: 1 },
  hard:   { name: 'HARD',   hp: 1.4, dmg: 1.4, speed: 1.08 },
  insane: { name: 'INSANE', hp: 2,   dmg: 2,   speed: 1.15 },
});
const diff = () => DIFFS[save.diff] || DIFFS.normal;
// Where the head is, measured on each zombie's picture: [empty rows above the head, the neck], as parts of the picture's
// height from the top. Kinds not listed (dogs, rats, bats, spiders, slimes, gators) have no head to aim for.
const HEADS = table({
  walker: [0.03, 0.26], runner: [0.03, 0.26], spitter: [0.03, 0.26], bombie: [0.03, 0.26], screamer: [0.03, 0.26],
  mannequin: [0.03, 0.26], riot: [0.02, 0.26], crawler: [0.03, 0.29], brute: [0.06, 0.24], bloater: [0.07, 0.24],
  nurse: [0.03, 0.29], conductor: [0.03, 0.29], patientzero: [0.12, 0.24], roadhulk: [0.03, 0.24], mascot: [0.02, 0.16],
  ratking: [0.05, 0.27],
});
const HEADSHOT = 2, BOSS_HEADSHOT = 1.5;   // how much more a hit on the head does
// How high a zombie's body is now: lo..hi above the floor, and head = where the head starts (null = no head).
function zBody(z) {
  const g = z.gz || 0;   // the floor it stands on (ledges, 1.0)
  if (z.state === 'hang' || z.state === 'drop') { const lo = g + 0.68 * (z.state === 'hang' ? 1 : Math.min(1, z.z)); return { lo, hi: lo + 0.26, head: null }; }
  const H = z.art ? z.art.hw : 0.7, lo = g + (z.z || 0), hd = own(HEADS, z.type) ? HEADS[z.type] : null;
  return { lo, hi: lo + H * (1 - (hd ? hd[0] : 0)), head: hd ? lo + H * (1 - hd[1]) : null };
}
const WAKE_SEE = 15;      // how far a zombie can spot you
const REACH = 0.42;       // how close (beyond both bodies) a bite reaches

// How many zombies one of this kind turns into (slimes split into blobs), for the kill counter.
const brood = type => { const T = ZTYPES[type]; return 1 + (T && T.split ? T.split[1] * brood(T.split[0]) : 0); };

function zombieArt(type, skin) {
  if (typeof ZART === 'undefined') return null;
  if (type === 'walker' && skin && own(ZART, 'walker_' + skin)) return ZART['walker_' + skin];
  return own(ZART, type) ? ZART[type] : (own(ZART, 'walker') ? ZART.walker : null);
}

function spawnZombie(type, x, y, o = {}) {
  const T = ZTYPES[type]; if (!T) return null;
  const D = diff();
  const hp = Math.round(T.hp * D.hp * (T.boss ? bossTeam() : 1));
  const skin = o.skin || pick((G.level && G.level.skins) || ['civilian']);
  const z = {
    type, T, x, y, a: rand(Math.PI * 2), hp, maxHp: hp, state: 'idle', cd: rand(0.5, 1.5), atkT: 0, hurtT: 0, flash: 0,
    step: rand(10), kx: 0, ky: 0, rage: 0, burn: 0, z: 0, voice: rand(0.88, 1.12), groan: rand(2, 9), think: rand(0.3),
    art: zombieArt(type, skin), skin: type === 'walker' ? skin : '', sees: false, timer: rand(1, 3),
    shield: T.shield ? Math.round(T.shield * D.hp) : 0, wander: rand(Math.PI * 2), deadT: 0, id: ++G.zid,
    gz: G.map ? groundAt(x, y, T.r) : 0,   // the floor it stands on (ledges, 1.0)
  };
  if (T.fly) z.z = T.fly;
  if (T.drops && !o.awake) { z.state = 'hang'; z.z = 1; }
  if (o.awake) { z.state = 'chase'; }
  G.zombies.push(z);
  return z;
}
// Bosses get tougher with more players (for Wi-Fi games later).
const bossTeam = () => 1 + 0.6 * Math.max(0, G.players.length - 1);

function nearestPlayer(x, y) {
  let best = null, bd = 1e9;
  for (const p of G.players) { if (p.dead) continue; const d = dist2(x, y, p.x, p.y); if (d < bd) { bd = d; best = p; } }
  return best;
}
function wakeZombie(z) {
  if (z.state !== 'idle') return;
  z.state = 'chase';
  if (Math.random() < 0.5) Sound.zombie(z, 'screech');
  if (z.T.boss) bossWakes(z);
}
// A loud noise (a gunshot) wakes the zombies that could hear it (by walking distance on the path map).
function makeNoise(x, y, range) {
  const i = cellAt(x, y);
  for (const z of G.zombies) {
    if (z.state !== 'idle') continue;
    const d2 = dist2(x, y, z.x, z.y);
    if (d2 > range * range) continue;
    if (d2 < 36 || (G.flow && G.flow[cellAt(z.x, z.y)] < range * 1.2) || canSee(x, y, z.x, z.y)) wakeZombie(z);
  }
  return i;
}

// Is any player looking at this spot? (mannequins only move when nobody is)
function anyoneLooks(z) {
  for (const p of G.players) {
    if (p.dead) continue;
    const d = Math.hypot(z.x - p.x, z.y - p.y);
    if (d > 22) continue;
    const off = Math.abs(angDiff(p.a, Math.atan2(z.y - p.y, z.x - p.x)));
    if (off < FOV / 2 + 0.12 + Math.atan2(z.T.r, d) && canSee(p.x, p.y, z.x, z.y)) return true;
  }
  return false;
}

function updateZombies(dt) {
  const D = diff();
  // a grid of who's where, to keep zombies from stacking up
  const M = G.map, grid = G.zgrid = G.zgrid && G.zgrid.length === M.w * M.h ? G.zgrid : new Array(M.w * M.h);
  for (let i = 0; i < grid.length; i++) if (grid[i]) grid[i].length = 0;
  for (const z of G.zombies) {
    if (z.state === 'dead') continue;
    const i = cellAt(z.x, z.y); if (i < 0) continue;
    (grid[i] || (grid[i] = [])).push(z);
  }
  G.flowT -= dt;
  if (G.flowT <= 0) { G.flowT = 0.25; buildFlow(); }

  for (const z of G.zombies) {
    const T = z.T;
    z.flash = Math.max(0, z.flash - dt * 5);
    if (M.anyRaised) { if (T.fly) z.gz = groundAt(z.x, z.y, T.r); else fallStep(z, T.r, dt); }   // pushed off a ledge (bats just follow the floor)
    if (z.state === 'dead') {
      const was = z.deadT, end = ZFALL.hold + ZFALL.time; z.deadT += dt;
      if (was < end && z.deadT >= end && topples(z)) { Sound.play('thud', z); goo(z.x, z.y, (z.gz || 0) + 0.05, 5); }   // it hits the floor (js/items.js)
      continue;
    }
    z.hurtT = Math.max(0, z.hurtT - dt);
    z.atkT = Math.max(0, z.atkT - dt);
    z.cd -= dt; z.rage = Math.max(0, z.rage - dt);
    if (z.slowT > 0) z.slowT -= dt;
    if (z.danceT > 0) z.danceT -= dt;
    if (z.dazed > 0) { z.dazed -= dt; if (Math.random() < dt * 6) addPart(z.x + rand(-0.15, 0.15), z.y + rand(-0.15, 0.15), (z.z || 0) + (z.art ? z.art.hw : 0.7) + 0.05, rand(-0.5, 0.5), rand(-0.5, 0.5), 0.2, 0.03, 0xff40f0ff, 0, true); }   // little stars
    if (z.burn > 0) {
      z.burn -= dt;
      if (Math.random() < dt * 12) addPart(z.x + rand(-0.15, 0.15), z.y + rand(-0.15, 0.15), z.z + rand(0.1, 0.5), 0, 0, rand(0.4, 0.8), rand(0.3, 0.6), pick([0xff2a8cff, 0xff1ac8ff, 0xff40f0ff]), 0.05, true);
      hurtZombie(z, 12 * dt, null, { fire: true, quiet: true });
      if (z.state === 'dead') continue;
      // the fire spreads to zombies touching this one (the flamethrower's special)
      if (z.burn > 0.6 && Math.random() < dt * 3) for (const o of G.zombies) if (o !== z && o.state !== 'dead' && !(o.burn > 0) && !o.T.fly && dist2(o.x, o.y, z.x, z.y) < 0.8 * 0.8) o.burn = 1.8;
    }
    // knock-back slides (also while stunned: a shotgun blast throws them back)
    if (z.kx || z.ky) {
      moveBody(z, z.kx * dt, z.ky * dt, T.r);
      const f = Math.pow(0.02, dt); z.kx *= f; z.ky *= f;
      if (Math.abs(z.kx) + Math.abs(z.ky) < 0.05) z.kx = z.ky = 0;
    }
    if (z.stun > 0) { z.stun -= dt; continue; }
    if (z.feed) { feedStep(z, dt); continue; }   // crouched over a player who went down (js/death.js)
    const p = nearestPlayer(z.x, z.y);
    if (!p) { z.step += dt * 2; continue; }
    const dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy);
    // look around now and then (staggered, so it isn't every zombie every frame)
    z.think -= dt;
    if (z.think <= 0) {
      z.think = 0.2 + Math.random() * 0.15;
      z.sees = d < WAKE_SEE && canSee(z.x, z.y, p.x, p.y);
      if (z.state === 'idle' && z.sees && (d < 6 || Math.abs(angDiff(z.a, Math.atan2(dy, dx))) < 1.6 || T.boss)) wakeZombie(z);
    }
    if (z.state === 'hang') {   // a spider waiting on the ceiling
      if (d < 2.6) { z.state = 'drop'; Sound.zombie(z, 'screech'); }
      continue;
    }
    if (z.state === 'drop') {
      z.z = Math.max(0, z.z - dt * 2.2);
      if (z.z <= 0) z.state = 'chase';
      continue;
    }
    // groans
    z.groan -= dt;
    if (z.groan <= 0) { z.groan = rand(4, 11); if (d < 14) Sound.zombie(z, 'groan'); }
    if (z.state === 'idle') {
      // shuffle about a little
      z.step += dt * 0.6;
      z.wander += rand(-1, 1) * dt;
      if (!T.statue && Math.random() < 0.6) moveBody(z, Math.cos(z.wander) * 0.12 * dt, Math.sin(z.wander) * 0.12 * dt, T.r);
      continue;
    }
    // ---- chasing ----
    if (T.statue && anyoneLooks(z)) { z.frozen = true; continue; }   // a mannequin you're looking at can't move
    z.frozen = false;
    if (T.boss) { if (bossAI(z, p, d, dt)) { separate(z, grid); continue; } }   // a boss's trick is all in bossAI
    else if (specialAI(z, p, d, dt)) { separate(z, grid); continue; }   // (calling both charged the Road Hulk's timer twice)
    // bite
    const level = Math.abs((p.gz || 0) - (z.gz || 0)) < 0.55 || T.fly;   // a ledge too high to bite up (or down)
    if (d < T.r + p.r + REACH && level) {
      z.a = Math.atan2(dy, dx);
      if (z.cd <= 0) {
        z.cd = T.atkCd || (T.boss ? 1.5 : 1.0); z.atkT = T.boss ? 0.5 : 0.35; z.bitPending = T.boss ? 0.4 : 0.16;   // a boss lunges slowly enough to step back from
        Sound.zombie(z, 'attack');
      }
    }
    if (z.bitPending > 0) {
      z.bitPending -= dt;
      if (z.bitPending <= 0) {
        z.bitPending = 0;
        if (Math.hypot(p.x - z.x, p.y - z.y) < T.r + p.r + REACH + 0.15 && (Math.abs((p.gz || 0) - (z.gz || 0)) < 0.55 || T.fly)) {
          hurtPlayer(p, T.dmg * D.dmg, z);
          if (T.boss || T.heavy) { const a = Math.atan2(p.y - z.y, p.x - z.x); p.kx += Math.cos(a) * 5; p.ky += Math.sin(a) * 5; }   // knocked back out of reach
          if (T.boss) z.atkT = 0.75;   // and the boss stops for a moment: time to get away
        }
      }
    }
    if (z.atkT > 0.12) continue;   // stands still while biting
    // walk: straight at you if it can see you, else along the path map
    let tx = p.x, ty = p.y;
    if (!(z.sees && d < 9 && Math.abs((p.gz || 0) - (z.gz || 0)) <= STEP && straightOk(z, p))) {   // (to get up to you on a ledge: round by the stairs)
      const s = flowStep(z.x, z.y);
      if (s) {
        tx = s.x; ty = s.y;
        const di = cellAt(tx, ty);
        if (di >= 0 && G.map.kind[di] === K_DOOR && G.map.door[di].open < 0.9) tryDoor(di, z, true);
      }
    }
    let sp = T.speed * D.speed * (z.slowT > 0 ? z.slowK : 1) * (z.rage > 0 ? 1.6 : 1) * (G.map.water[cellAt(z.x, z.y)] && T.body !== 'gator' ? 0.75 : 1) * (z.burn > 0 ? 1.15 : 1);
    if (T.body === 'gator' && G.map.water[cellAt(z.x, z.y)]) sp *= 1.5;
    const ang = Math.atan2(ty - z.y, tx - z.x);
    z.a = angLerp(z.a, ang, Math.min(1, dt * 8));
    let mvx = Math.cos(z.a), mvy = Math.sin(z.a);
    if (T.fly) {   // bats flutter about
      z.wander += dt * rand(3, 6);
      mvx += Math.cos(z.wander) * 0.7; mvy += Math.sin(z.wander) * 0.7;
      z.z = T.fly + Math.sin(G.time * 5 + z.id) * 0.12;
    }
    if (d > T.r + p.r + 0.1) moveBody(z, mvx * sp * dt, mvy * sp * dt, T.r);
    z.step += dt * sp * 2.2;
    separate(z, grid);
  }
  // corpses: keep at most 160
  if (G.zombies.length > 260) {
    let dead = 0;
    for (const z of G.zombies) if (z.state === 'dead') dead++;
    if (dead > 160) {
      let drop = dead - 160;
      G.zombies = G.zombies.filter(z => !(z.state === 'dead' && drop-- > 0));
    }
  }
}
function angLerp(a, b, t) { return a + angDiff(a, b) * t; }
// Ledges (1.0): walking straight at you only if the way there stays on its floor, a stair up or down at a time (not
// off the side of a stair, not up a ledge).
function straightOk(z, p) {
  if (!G.map.anyRaised) return true;
  const d = Math.hypot(p.x - z.x, p.y - z.y), n = Math.ceil(Math.min(d, 3) / 0.25);
  let last = z.gz || 0;
  for (let k = 1; k <= n; k++) {
    const f = floorAt(z.x + (p.x - z.x) * k * 0.25 / d, z.y + (p.y - z.y) * k * 0.25 / d);
    if (Math.abs(f - last) > STEP) return false;
    last = f;
  }
  return true;
}

// Keep zombies from walking through each other (and through players).
function separate(z, grid) {
  const cx = z.x | 0, cy = z.y | 0, M = G.map;
  for (let yy = cy - 1; yy <= cy + 1; yy++) for (let xx = cx - 1; xx <= cx + 1; xx++) {
    if (xx < 0 || yy < 0 || xx >= M.w || yy >= M.h) continue;
    const l = grid[yy * M.w + xx]; if (!l) continue;
    for (const o of l) {
      if (o === z || o.state === 'dead' || (o.z > 0.3) !== (z.z > 0.3) || Math.abs((o.gz || 0) - (z.gz || 0)) > 0.5) continue;
      const ex = z.x - o.x, ey = z.y - o.y, d = Math.hypot(ex, ey), min = (z.T.r + o.T.r) * 0.85;
      if (d >= min || d < 1e-4) continue;
      const push = (min - d) * 0.5, wz = o.T.boss ? 1 : z.T.boss ? 0 : 0.5;
      moveBody(z, ex / d * push * (1 - wz) * 2, ey / d * push * (1 - wz) * 2, z.T.r);
    }
  }
  for (const p of G.players) {
    if (p.dead || Math.abs((p.gz || 0) - (z.gz || 0)) > 0.5) continue;
    const ex = z.x - p.x, ey = z.y - p.y, d = Math.hypot(ex, ey), min = z.T.r + p.r;
    if (d < min && d > 1e-4) moveBody(z, ex / d * (min - d), ey / d * (min - d), z.T.r);
  }
}

// ---- Zombies with tricks (returns true when it did its own moving this frame) ----
function specialAI(z, p, d, dt) {
  const T = z.T;
  if (T.charge) return chargeAI(z, p, d, dt, T.charge);
  if (T.spit && z.sees && d > 2.2 && d < T.spit[1] && z.cd <= 0) {
    z.cd = T.spit[0] * rand(0.8, 1.2); z.atkT = 0.4; z.a = Math.atan2(p.y - z.y, p.x - z.x);
    enemyShot(z, p, 'acid', T.spit[2] * diff().dmg, 6.5, 0, 0.35);
    Sound.play('acid', z);
    return true;
  }
  if (T.scream && z.sees && d < 10 && z.timer <= 0) {
    z.timer = T.scream[0]; z.atkT = 0.9;
    Sound.play('scream', z);
    for (const o of G.zombies) if (o !== z && o.state !== 'dead' && dist2(o.x, o.y, z.x, z.y) < T.scream[1] * T.scream[1]) { o.rage = 8; wakeZombie(o); }
    toast('A SCREAMER! THE ZOMBIES GO WILD!', '#ff5a5a');
    return true;
  }
  if (T.scream) z.timer -= dt;
  if (T.bomb) {
    if (z.fuse > 0) {
      z.fuse -= dt; z.atkT = 0.3;
      if (z.fuse <= 0) bombieBlast(z);
      return true;
    }
    if (d < T.r + p.r + 0.6) { z.fuse = 0.55; Sound.play('fuse', z); return true; }
  }
  return false;
}
// Charge (brutes, gators, some bosses): [min distance, max distance, speed, time, cool-down]
function chargeAI(z, p, d, dt, C) {
  if (z.charging > 0) {
    z.charging -= dt;
    const sp = C[2] * diff().speed, ox = z.x, oy = z.y;
    moveBody(z, Math.cos(z.chargeA) * sp * dt, Math.sin(z.chargeA) * sp * dt, z.T.r);
    z.step += dt * 9;
    const moved = Math.hypot(z.x - ox, z.y - oy);
    for (const q of G.players) {
      if (q.dead || z.chargeHit === q || Math.abs((q.gz || 0) - (z.gz || 0)) > 0.55) continue;   // (up on a ledge: it runs past below)
      if (Math.hypot(q.x - z.x, q.y - z.y) < z.T.r + q.r + 0.15) {
        z.chargeHit = q;
        hurtPlayer(q, z.T.dmg * 1.3 * diff().dmg, z);
        q.kx += Math.cos(z.chargeA) * 7; q.ky += Math.sin(z.chargeA) * 7;
        z.charging = Math.min(z.charging, 0.1);
      }
    }
    if (moved < sp * dt * 0.3) {   // hit a wall: dizzy for a moment
      z.charging = 0; z.stun = z.T.boss ? 1.2 : 0.8; shake(z.T.boss ? 0.5 : 0.25);
      Sound.play('thud', z);
    }
    return true;
  }
  z.timer -= dt;
  if (z.sees && z.timer <= 0 && d > C[0] && d < C[1] && Math.abs((p.gz || 0) - (z.gz || 0)) <= STEP && straightOk(z, p)) {
    z.timer = C[4] * rand(0.8, 1.2);
    z.charging = C[3]; z.chargeHit = null; z.chargeA = Math.atan2(p.y - z.y, p.x - z.x); z.a = z.chargeA;
    z.spec = 0.4;
    Sound.zombie(z, 'screech');
    return true;
  }
  return false;
}

// ---- Bosses ----
// Bosses added in other files (js/bosses_a.js, js/bosses_b.js) put their stats in ZTYPES (Object.assign), their head
// in HEADS, and their trick here: BOSS_AI[type] = (z, p, d, dt, mad) => true when it moved the boss itself this frame.
const BOSS_AI = table({});
// What zombies' shots look like and do. size = world units, bright = glows in the dark, spin = turns as it flies,
// hit(s, p) after it hits a player, wall(s) when it hits a wall or the floor. enemyShot() returns the shot, so a boss
// can give it gravity (s.grav: it falls), a bigger r, a longer life ...
const ENEMY_SHOTS = table({
  acid: { size: 0.22, bright: true },
  syringe: { size: 0.42, bright: true },
});
function bossWakes(z) {
  G.boss = z;
  Sound.zombie(z, 'roar');
  banner(z.T.name, 'BOSS FIGHT!');
  if (z.T.hint) bossTip(z.T.hint);
  shake(0.6);
}
function bossAI(z, p, d, dt) {
  const T = z.T, D = diff();
  z.spec = Math.max(0, (z.spec || 0) - dt);
  z.timer -= dt; z.timer2 = (z.timer2 ?? 6) - dt;
  const mad = z.hp < z.maxHp * 0.5;   // angrier below half health
  if (own(BOSS_AI, z.type)) return !!BOSS_AI[z.type](z, p, d, dt, mad);
  switch (z.type) {
    case 'nurse':   // made fairer (the owner found the fight unfair): a clear wind-up, then slow syringes thrown
      // straight at where you are, so a step sideways dodges them
      if (z.wind > 0) {
        z.wind -= dt; z.spec = 0.2; z.a = Math.atan2(p.y - z.y, p.x - z.x);
        if (z.wind <= 0) {
          z.atkT = 0.3;
          const n = mad ? 4 : 3;
          for (let k = 0; k < n; k++) enemyShot(z, p, 'syringe', 8 * D.dmg, 5, (k - (n - 1) / 2) * 0.2, 0);
          Sound.play('toss', z);
        }
        return true;   // she stands still while she aims
      }
      if (z.sees && z.timer <= 0 && d > 1.8 && d < 11) {
        z.timer = (mad ? 2.8 : 3.8) * rand(0.85, 1.15); z.wind = 0.75;
        Sound.play('windup', z);
        return true;
      }
      return false;
    case 'roadhulk': case 'conductor':
      if (z.type === 'conductor' && z.timer2 <= 0 && z.sees) {
        z.timer2 = mad ? 8 : 11; z.spec = 0.8;
        Sound.play('whistle', z); Sound.play('wave');
        summon(z, 'runner', mad ? 5 : 3);
        toast('THE CONDUCTOR CALLS MORE ZOMBIES!', '#ff5a5a');
      }
      return chargeAI(z, p, d, dt, T.charge);
    case 'mascot': {
      if (z.hop > 0) {
        z.hop -= dt;
        const k = 1 - z.hop / z.hopT;
        z.x = lerp(z.hx0, z.hx1, k); z.y = lerp(z.hy0, z.hy1, k);
        pushOut(z, T.r);
        z.z = Math.sin(k * Math.PI) * 0.3; z.spec = 0.2;   // its jump picture is already in the air
        if (z.hop <= 0) {
          z.z = 0; shake(0.7); Sound.play('stomp', z);
          for (const q of G.players) if (!q.dead && Math.hypot(q.x - z.x, q.y - z.y) < 2.4) { hurtPlayer(q, 22 * D.dmg, z); const a = Math.atan2(q.y - z.y, q.x - z.x); q.kx += Math.cos(a) * 6; q.ky += Math.sin(a) * 6; }
          ring(z.x, z.y, 2.4, 0xff9fd6ff);
        }
        return true;
      }
      if (z.sees && z.timer <= 0 && d > 1.5 && d < 10) {
        z.timer = mad ? 2 : 3; z.hop = z.hopT = 0.9;
        const k = Math.min(1, (d - 0.6) / d);
        z.hx0 = z.x; z.hy0 = z.y; z.hx1 = z.x + (p.x - z.x) * k; z.hy1 = z.y + (p.y - z.y) * k;
        Sound.play('jump', z);
        return true;
      }
      return false;
    }
    case 'ratking':
      if (z.timer <= 0 && z.sees) {
        z.timer = mad ? 5 : 7; z.spec = 0.8;
        Sound.zombie(z, 'screech');
        summon(z, 'rat', mad ? 8 : 5);
      }
      return false;
    case 'patientzero':
      if (z.sees && z.timer <= 0 && d > 2) {
        z.timer = (mad ? 2.2 : 3.2); z.spec = 0.5; z.atkT = 0.3;
        const n = mad ? 7 : 5;
        for (let k = 0; k < n; k++) enemyShot(z, p, 'acid', 12 * D.dmg, 6.5, (k - (n - 1) / 2) * 0.13, 0.2);
        Sound.play('acid', z);
      }
      if (z.timer2 <= 0) {
        z.timer2 = mad ? 9 : 13; z.spec = 0.8;
        Sound.zombie(z, 'roar');
        summon(z, pick(['runner', 'brute', 'spitter', 'walker', 'bombie']), mad ? 4 : 3);
      }
      return chargeAI(z, p, d, dt, T.charge);
  }
  return false;
}
// A boss calls helpers: they come out of the walls near it.
function summon(z, type, n) {
  for (let k = 0; k < n; k++) {
    for (let tries = 0; tries < 12; tries++) {
      const a = rand(Math.PI * 2), r = rand(1.5, 4), x = z.x + Math.cos(a) * r, y = z.y + Math.sin(a) * r;
      const i = cellAt(x, y);
      if (i < 0 || G.map.kind[i] !== K_OPEN || !canSee(z.x, z.y, x, y)) continue;
      const m = spawnZombie(type, x, y, { awake: true });
      if (m) { G.killGoal += brood(type); poof(x, y); }
      break;
    }
  }
}

// ---- Getting hurt ----
// from = { x, y } (where the hit came from) or null. o.blast / o.fire / o.laser go round shields.
// Returns 'shield' if a riot shield stopped it.
function hurtZombie(z, dmg, from, o = {}) {
  if (z.state === 'dead' || dmg <= 0) return false;
  if (z.state === 'hang' || z.state === 'drop') { z.state = 'drop'; }
  if (z.shield > 0 && from && !o.blast && !o.fire && !o.cuts && !o.head && !o.ap) {   // a headshot goes over the shield
    const toHit = Math.atan2(from.y - z.y, from.x - z.x);
    if (Math.abs(angDiff(z.a, toHit)) < 1.15) {
      z.shield -= dmg;
      if (!o.quiet) Sound.play('clang', z);
      if (z.shield <= 0) { z.shield = 0; toast('SHIELD SMASHED!', '#9fd8ff'); Sound.play('crack', z); }
      else if (from === G.me) zombieBlocked(z);
      wakeZombie(z);
      return 'shield';
    }
  }
  const had = z.hp;
  z.hp -= dmg;
  // the bar over its head and a number popping off it (js/hud.js), on the screen of whoever hit it
  const who = from && from.ammo ? from : from && from.owner && from.owner.ammo ? from.owner : o.by && o.by.ammo ? o.by : null;
  if (who) hitShown(who, z, Math.min(dmg, Math.max(0, had)), !!o.head, z.hp <= 0); else z.barT = G.time;
  if (!o.quiet) { z.flash = 1; z.hurtT = 0.15; if (Math.random() < 0.5) Sound.zombie(z, 'hit'); }
  if (from && !z.T.boss && !o.quiet) {
    const a = Math.atan2(z.y - from.y, z.x - from.x), k = (o.knock || 1) * Math.min(4, dmg / 25) / (z.T.heavy ? 3 : 1);
    z.kx += Math.cos(a) * k; z.ky += Math.sin(a) * k;
  }
  if (z.state === 'idle') wakeZombie(z);
  if (z.hp <= 0) { o.killer = who; if (from) z.fallA = Math.atan2(z.y - from.y, z.x - from.x); killZombie(z, o); }   // it falls away from the shot
  return true;
}
// A bullet hole where a shot hit it (hitscan): side = how far right of its middle the bullet went (in cells, as the
// shooter saw it), h = the height it hit. Kept in walk0 pixels for holedZombiePic (js/items.js); at most ZHOLES.
const ZHOLES = 28;
function zombieHole(z, side, h) {
  const A = z.art; if (!A || !A.frames.walk0) return;
  const H = z.holes || (z.holes = []); if (H.length >= ZHOLES) return;
  const W = A.frames.walk0, px = W.h / A.hw;   // pixels per cell
  H.push({ x: clamp(side * px + rand(-1.5, 1.5), -W.w * 0.42, W.w * 0.42), y: clamp((h - (z.gz || 0) - (z.z || 0)) * px + rand(-1.5, 1.5), 2, W.h - 2), drip: Math.random() < 0.5 });
}
// A Wi-Fi guest only hears how many holes there are: it puts them over the body the same way every time.
function seedHoles(z, n) {
  const A = z.art; if (!A || !A.frames.walk0) return;
  const H = z.holes || (z.holes = []), W = A.frames.walk0;
  while (H.length < n) {
    const k = H.length, r = i => { const v = Math.sin((z.id * 13.37 + k * 7.13 + i * 3.1) * 12.9898) * 43758.5453; return v - Math.floor(v); };
    H.push({ x: (r(1) - 0.5) * W.w * 0.5, y: W.h * (0.35 + r(2) * 0.5), drip: r(3) < 0.5 });
  }
  if (H.length > n) H.length = n;
}
function hitShown(who, z, dmg, head, kill) {
  if (who === G.me) zombieHit(z, dmg, head, kill);
  else { z.barT = G.time; if (who.remote && typeof NetGame !== 'undefined') NetGame.say(who.id, 'dmg', [z.id, Math.round(dmg * 10) / 10, (head ? 1 : 0) + (kill ? 2 : 0)]); }
}
function killZombie(z, o = {}) {
  if (z.state === 'dead') return;
  z.state = 'dead'; z.deadT = 0; z.burn = 0; z.z = z.T.fly ? 0 : 0; z.kx *= 0.5; z.ky *= 0.5;
  G.kills++;
  Sound.zombie(z, 'die');
  gooBurst(z.x, z.y, z.T.boss ? 40 : z.T.small ? 6 : 14, z.T.r);
  dropCoins(z.x, z.y, z.T.coins, o.killer);   // they fly to whoever got it
  dropLoot(z);
  if (!z.T.boss && (o.gib || o.dust)) {
    z.gone = true;
    if (o.gib) { goo(z.x, z.y, (z.gz || 0) + 0.4, 26); for (let k = 0; k < 10; k++) addPart(z.x, z.y, (z.gz || 0) + rand(0.2, 0.6), rand(-3, 3), rand(-3, 3), rand(1, 3), rand(0.05, 0.1), pick([0xff2a8a3a, 0xff1a6a2a, 0xff4ac05a]), 0.9); }
    else for (let k = 0; k < 30; k++) addPart(z.x + rand(-0.2, 0.2), z.y + rand(-0.2, 0.2), rand(0.05, (z.art ? z.art.hw : 0.7)), rand(-0.3, 0.3), rand(-0.3, 0.3), rand(0.2, 0.8), rand(0.02, 0.04), pick([0xffd0f8ff, 0xff60e0ff, 0xffffffff, 0xff3ab0ff]), -0.05, true);
  }
  const T = z.T;
  if (T.pop) { Sound.play('splat', z); explode(z.x, z.y, T.pop[0] * diff().dmg, T.pop[1], { gas: true, by: null }); }
  if (T.bomb) setTimeout(() => { if (G.zombies.includes(z)) bombieBlast(z); }, 120);
  if (T.split) for (let k = 0; k < T.split[1]; k++) { const b = spawnZombie(T.split[0], z.x + rand(-0.3, 0.3), z.y + rand(-0.3, 0.3), { awake: true }); if (b) pushOut(b, b.T.r); }
  if (T.boss) bossDown(z);
}
function bombieBlast(z) {
  if (z.blown) return;
  z.blown = true;
  if (z.state !== 'dead') { z.state = 'dead'; G.kills++; dropCoins(z.x, z.y, z.T.coins); }
  explode(z.x, z.y, z.T.bomb[0], z.T.bomb[1], { by: null, playerMul: 0.3 * diff().dmg });   // flattens the crowd, hurts you less
}
function bossDown(z) {
  G.bossAlive = G.zombies.some(o => o !== z && o.T.boss && o.state !== 'dead');
  if (G.boss === z) G.boss = null;
  shake(1); flashScreen('#ffffff', 0.6);
  banner(z.T.name + ' IS DOWN!', 'THE EXIT IS OPEN!');
  G.guideT = 0; G.bossDownAt = G.playT;
  if (levelStory()) save.tips.exit = 1; else tip('exit');
  Sound.play('levelup');
  for (let k = 0; k < 4; k++) setTimeout(() => { if (G.level) explode(z.x + rand(-0.6, 0.6), z.y + rand(-0.6, 0.6), 0, 1.2, { by: null, quiet: k > 0 }); }, k * 220);
}

// A zombie throws or spits something at player p. spread = angle offset for a fan of shots.
// lead = how much it aims ahead of where you're running (0 = straight at you, so stepping aside dodges it).
function enemyShot(z, p, kind, dmg, speed, spread = 0, lead = 0.6) {
  const d = Math.hypot(p.x - z.x, p.y - z.y), ahead = d / speed * lead;
  const tx = p.x + (p.vx || 0) * ahead, ty = p.y + (p.vy || 0) * ahead;
  const a = Math.atan2(ty - z.y, tx - z.x) + spread;
  const z0 = (z.gz || 0) + (z.T.boss ? 0.55 : 0.45), vz = G.map.anyRaised ? ((p.gz || 0) + 0.4 - z0) / Math.max(0.3, d / speed) : 0;   // up at you on a ledge
  const s = { kind, x: z.x + Math.cos(a) * (z.T.r + 0.1), y: z.y + Math.sin(a) * (z.T.r + 0.1), z: z0, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, vz, dmg, enemy: true, life: 4, r: 0.15 };
  G.shots.push(s);
  return s;
}
