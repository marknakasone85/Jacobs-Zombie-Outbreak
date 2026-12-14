'use strict';
// Things lying around: pickups, coins, keycards, weapons, barrels and decorations, set up from a level's map,
// and the list of everything the 3D view draws each frame.

const ITEMS = table({
  h: { spr: 'health', heal: 20 },
  j: { spr: 'medkit', heal: 50 },
  a: { spr: 'armor', armor: 50 },
  b: { spr: 'bullets', ammo: 'bullets' },
  l: { spr: 'shells', ammo: 'shells' },
  p: { spr: 'rockets', ammo: 'rockets' },
  y: { spr: 'fuel', ammo: 'fuel' },
  z: { spr: 'cells', ammo: 'cells' },
  n: { spr: 'grenades', nades: 3 },
  '*': { spr: 'coin0', coins: 5, spin: true },
  $: { spr: 'coinpile', coins: 25 },
  R: { spr: 'key_red', key: 'red' },
  B: { spr: 'key_blue', key: 'blue' },
  Y: { spr: 'key_yellow', key: 'yellow' },
});
const MAX_HP = 100, MAX_ARMOR = 100;
// Upgrades (UPGRADES in js/game.js) on a player or a saved player: P.up = { hp, plate, dmg, bag, sensor } (levels).
const upLevel = (P, id) => (P && P.up && Number.isInteger(P.up[id]) ? P.up[id] : 0);
const ammoMax = (P, k) => Math.round(AMMO[k].max * (1 + 0.25 * upLevel(P, 'bag')));   // the Ammo Bag: +25% a level
const nadeMax = P => GRENADE.max + 3 * upLevel(P, 'bag');

// A picture by name, or a plain placeholder if the art for it is missing.
function sprPic(name) {
  if (typeof SPR !== 'undefined' && own(SPR, name)) return SPR[name];
  sprPic.cache = sprPic.cache || {};
  return sprPic.cache[name] || (sprPic.cache[name] = makePic(16, 16, c => { c.fillStyle = '#c0a'; c.fillRect(2, 2, 12, 12); }));
}
function sprH(name, fallback = 0.3) { return (typeof SPR_INFO !== 'undefined' && own(SPR_INFO, name) && SPR_INFO[name].h) || fallback; }
function sprInfo(name) { return (typeof SPR_INFO !== 'undefined' && own(SPR_INFO, name) && SPR_INFO[name]) || {}; }
// The picture of a weapon lying on the floor (made once from its shop icon).
function weaponPic(id) {
  weaponPic.cache = weaponPic.cache || {};
  if (weaponPic.cache[id]) return weaponPic.cache[id];
  return (weaponPic.cache[id] = makePic(72, 36, c => {
    if (typeof drawGunIcon === 'function') drawGunIcon(c, id, 2, 2, 68, 32);
    else { c.fillStyle = '#888'; c.fillRect(4, 12, 64, 10); }
  }));
}

// Turns the map's things into zombies, items, barrels and decorations.
function placeThings(L, things, start) {
  let wpn = 0;
  G.turrets = [];   // mounted guns (js/turret.js)
  for (const t of things) {
    const { ch, x, y } = t;
    if (own(ZLETTERS, ch)) { spawnZombie(ZLETTERS[ch], x, y); continue; }
    if (ch === '&') { if (L.boss) { const b = spawnZombie(L.boss, x, y); if (b) G.bossAlive = true; } continue; }
    if (own(ITEMS, ch)) { addItem(ch, x, y); continue; }
    if (ch === '^') { const id = (L.weapons || [])[wpn++]; if (id && own(WEAPONS, id)) G.items.push({ x, y, wpn: id, pic: weaponPic(id), scale: 0.3 / 36, z: 0.05, bob: rand(6) }); continue; }
    if (ch === '0' || ch === '9') {
      const name = ch === '0' ? 'barrel' : 'barrel_toxic', info = sprInfo(name), pic = sprPic(name);
      const gz = floorAt(x, y), b = { x, y, z: gz, gz, kind: ch === '0' ? 'boom' : 'toxic', hp: 30, r: info.r || 0.3, pic, scale: (info.h || 0.55) / pic.h };
      G.barrels.push(b); addSolid(b);
      continue;
    }
    const name = L.decor && own(L.decor, ch) ? L.decor[ch] : null;
    if (!name) continue;
    const gun = name === 'turret' && typeof makeTurret === 'function';   // a mounted gun (js/turret.js)
    const info = gun ? TURRET_INFO : sprInfo(name), pic = gun ? turretPic() : sprPic(name), h = info.h || 0.5;
    const gz = floorAt(x, y), d = { x, y, pic, scale: h / pic.h, z: info.hang ? (gz > 0.3 ? gz + 1 - h : 1 - h) : gz, gz, r: info.r || 0, name };   // (gz: up on a ledge)
    G.decor.push(d);
    if (gun) makeTurret(d, L);
    if (d.r) addSolid(d);
  }
  if (start && L.secretGun) placeSecretGun(L, start);
}
// A gun hidden behind a secret wall (L.secretGun, 1.0.3: the owner wanted every gun findable, "could be a hidden
// area"). It goes in the biggest pocket you can only get into through a secret wall, in the free cell furthest in.
function placeSecretGun(L, start) {
  const id = L.secretGun; if (!own(WEAPONS, id)) return null;
  const M = G.map, W = M.w, n = W * M.h, walk = i => M.kind[i] === K_OPEN || M.kind[i] === K_DOOR;
  const near = i => [i - 1, i + 1, i - W, i + W].filter(j => j >= 0 && j < n);
  const open = new Uint8Array(n), s0 = cellAt(start.x, start.y), q = [s0]; open[s0] = 1;   // everywhere you get to without a secret wall
  for (let h = 0; h < q.length; h++) for (const j of near(q[h])) if (!open[j] && walk(j) && !(M.kind[j] === K_DOOR && M.door[j].secret)) { open[j] = 1; q.push(j); }
  const pockets = [];
  for (const d of G.doors) {
    if (!d.secret) continue;
    const dist = new Int16Array(n).fill(-1), qq = [d.i], cells = []; dist[d.i] = 0;
    for (let h = 0; h < qq.length; h++) for (const j of near(qq[h])) if (dist[j] < 0 && !open[j] && walk(j)) { dist[j] = dist[qq[h]] + 1; qq.push(j); if (M.kind[j] === K_OPEN) cells.push(j); }
    if (cells.length) pockets.push({ cells, dist });
  }
  if (!pockets.length) return null;
  pockets.sort((a, b) => b.cells.length - a.cells.length);   // the biggest first; a pocket full of things is skipped
  const used = new Set([...G.items, ...G.decor, ...G.barrels, ...G.zombies].map(o => cellAt(o.x, o.y)));
  let pick = -1, dx = 0;
  for (const P of pockets) {
    for (const c of P.cells) if (!used.has(c) && M.fh[c] <= 0.3 && (pick < 0 || P.dist[c] > P.dist[pick])) pick = c;
    if (pick >= 0) break;
  }
  if (pick < 0) { const P = pockets[0]; pick = P.cells[P.cells.length - 1]; dx = 0.3; }   // every pocket is full: next to what's there
  const it = { x: pick % W + 0.5 + dx, y: Math.floor(pick / W) + 0.5, wpn: id, pic: weaponPic(id), scale: 0.3 / 36, z: 0.05, bob: rand(6), secretGun: true };
  G.items.push(it);
  return it;
}
function addItem(ch, x, y) {
  const I = ITEMS[ch], pic = sprPic(I.spr), h = sprH(I.spr, 0.2);
  G.items.push({ x, y, ch, I, pic, scale: h / pic.h, z: 0, bob: rand(6) });
}

// Zombies sometimes drop a little ammo: cops, soldiers and hazmat zombies often, big ones now and then, others
// rarely. Twice as likely when you're running low, so you're never stuck for long. Bosses drop a pile and a medkit.
const ARMED_SKINS = ['cop', 'soldier', 'hazmat'];
function dropLoot(z) {
  const p = nearestPlayer(z.x, z.y) || G.me;
  if (!p) return;
  const kinds = ammoKinds(p);
  if (z.T.boss) {
    kinds.forEach((k, i) => dropAmmo(z.x + Math.cos(i * 2) * 0.35, z.y + Math.sin(i * 2) * 0.35, k, AMMO[k].pick * 2));
    addItem('j', z.x, z.y);
    addItem('a', z.x + 0.4, z.y - 0.3);
    return;
  }
  // armour: riot zombies' vests often, cops and soldiers now and then (v0.5: the owner wanted more armor)
  const vest = z.type === 'riot' ? 0.5 : ARMED_SKINS.includes(z.skin) ? 0.12 : z.T.hp >= 150 ? 0.15 : 0;
  if (Math.random() < vest) dropArmor(z.x + rand(-0.2, 0.2), z.y + rand(-0.2, 0.2), 25);
  const armed = ARMED_SKINS.includes(z.skin), low = kinds.some(k => p.ammo[k] < ammoMax(p, k) * 0.15);
  let chance = armed ? 0.5 : z.T.hp >= 150 ? 0.45 : z.T.small ? 0.04 : 0.2;
  if (low) chance *= 2;
  if (Math.random() > chance || !kinds.length) return;
  // armed zombies carry bullets; anything else drops the ammo you're lowest on
  const k = armed && kinds.includes('bullets') ? 'bullets' : kinds.sort((a, b) => p.ammo[a] / ammoMax(p, a) - p.ammo[b] / ammoMax(p, b))[0];
  dropAmmo(z.x, z.y, k, AMMO[k].drop * (z.T.hp >= 150 ? 2 : 1));
}
// The kinds of ammo your guns use.
function ammoKinds(p) { const s = new Set(); for (const id of p.owned) { const a = own(WEAPONS, id) && WEAPONS[id].ammo; if (a) s.add(a); } return [...s]; }
function dropArmor(x, y, n) {
  const pic = sprPic('armor'), h = sprH('armor', 0.25) * 0.7;
  G.items.push({ x, y, I: { spr: 'armor', armor: n }, pic, scale: h / pic.h, z: 0, bob: rand(6), drop: true });
}
function dropAmmo(x, y, kind, n) {
  const A = AMMO[kind], pic = sprPic(A.spr), h = sprH(A.spr, 0.2) * 0.8;
  G.items.push({ x, y, I: { spr: A.spr, ammo: kind }, n, pic, scale: h / pic.h, z: 0, bob: rand(6), drop: true });
}

// Coins that fly out of a zombie (or a crate): they pop out, then fly to `to` (whoever killed it or broke it; else the
// nearest player) from anywhere (v0.10, the owner: "if you kill the zombie, you get the coins, it flies to you").
// value = coins; fractions are a chance (a rat drops a coin now and then).
function dropCoins(x, y, value, to) {
  let n = Math.floor(value) + (Math.random() < value % 1 ? 1 : 0);
  if (n <= 0) return;
  const each = n >= 20 ? 5 : 1;
  n = Math.ceil(n / each);
  for (let k = 0; k < n; k++) {
    const a = rand(Math.PI * 2), sp = rand(0.6, 2.2);
    G.coins.push({ x, y, z: floorAt(x, y) + 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(1.2, 2.6), value: each, t: -k * 0.05, spin: rand(4), to: to && to.ammo ? to : null });
  }
}
function updateCoins(dt) {
  attractCoins(dt);
  for (const c of G.coins) {
    c.t += dt; c.spin += dt * 8;
    const p = c.to && !c.to.dead && G.players.includes(c.to) ? c.to : nearestPlayer(c.x, c.y);
    if (p && c.t > (c.home ? 0 : 0.4)) {   // after a little pop: straight to you, faster and faster, over anything in the way
      const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
      if (d < p.r + 0.2) { c.taken = true; gainCoins(p, c.value); continue; }
      const step = Math.min(d, Math.min(18, 3 + Math.max(0, c.t) * 16) * dt);
      c.x += dx / d * step; c.y += dy / d * step; c.z += ((p.gz || 0) + 0.42 - c.z) * Math.min(1, dt * 6);
      continue;
    }
    if (c.t < 0) continue;
    c.vz -= 9 * dt; c.z += c.vz * dt;
    const cf = floorAt(c.x, c.y) + 0.08; if (c.z < cf) { c.z = cf; c.vz *= -0.35; c.vx *= 0.7; c.vy *= 0.7; }
    const ox = c.x, oy = c.y;
    c.x += c.vx * dt; if (!cellFree(cellAt(c.x, c.y))) { c.x = ox; c.vx *= -0.4; }
    c.y += c.vy * dt; if (!cellFree(cellAt(c.x, c.y))) { c.y = oy; c.vy *= -0.4; }
    c.vx *= Math.pow(0.4, dt); c.vy *= Math.pow(0.4, dt);
  }
  G.coins = G.coins.filter(c => !c.taken);
}
// Coins lying on the map come to you once you're close and can see them (COIN_MAGNET cells): no walking onto each one.
const COIN_MAGNET = 4;
function attractCoins(dt) {
  G.coinLookT = (G.coinLookT || 0) - dt;
  if (G.coinLookT > 0) return;
  G.coinLookT = 0.15;
  let any = false;
  for (const it of G.items) {
    if (it.taken || !it.I || !it.I.coins) continue;
    const p = nearestPlayer(it.x, it.y);
    if (!p || dist2(p.x, p.y, it.x, it.y) > COIN_MAGNET * COIN_MAGNET || !canSee(p.x, p.y, it.x, it.y)) continue;
    it.taken = any = true;
    const n = it.I.coins >= 20 ? 5 : 1, each = Math.round(it.I.coins / n);
    for (let k = 0; k < n; k++) G.coins.push({ x: it.x + rand(-0.12, 0.12), y: it.y + rand(-0.12, 0.12), z: (it.gz || 0) + 0.15, vx: 0, vy: 0, vz: 0, value: each, t: -k * 0.07, spin: rand(4), to: p, home: true });
  }
  if (any) G.items = G.items.filter(it => !it.taken);
}
function gainCoins(p, n) {
  p.coins += n; p.coinFlash = 1;
  if (p === G.me) { G.runCoins += n; Sound.play('coin'); }
  else if (p.remote) { const was = G.curP; G.curP = p; Sound.play('coin'); G.curP = was; }   // the coin sound on their device
}

// Walking over things picks them up (not when you don't need them: full health leaves a health pack).
function pickUps(p) {
  for (const it of G.items) {
    if (it.taken || Math.abs(it.x - p.x) > 0.55 || Math.abs(it.y - p.y) > 0.55) continue;
    if (G.map.anyRaised && Math.abs((it.gz ?? (it.gz = floorAt(it.x, it.y))) - (p.gz || 0)) > 0.5) continue;   // up on a ledge (or down below one)
    if (it.wpn) {
      const wp = WEAPONS[it.wpn], first = !p.owned.includes(it.wpn);
      if (first) { p.owned.push(it.wpn); switchWeapon(p, it.wpn); banner(wp.name.toUpperCase() + '!', 'YOU FOUND A NEW WEAPON'); Sound.play('levelup'); if (wp.special && p === G.me) noteSay('NEW WEAPON: ' + wp.special); }
      if (wp.ammo) p.ammo[wp.ammo] = Math.min(ammoMax(p, wp.ammo), p.ammo[wp.ammo] + AMMO[wp.ammo].give);
      if (!first && wp.ammo) toast(wp.name.toUpperCase() + ' AMMO', AMMO[wp.ammo] ? AMMO[wp.ammo].col : '#fff');
      else if (!first) { const c = Math.max(5, Math.round((wp.price || 0) / 4)); gainCoins(p, c); toast(`YOU HAVE A ${wp.name.toUpperCase()}: +${c} COINS`, '#ffd23f'); }   // a second bat or sword
      it.taken = true; Sound.play('pickup'); flashScreen('#ffd23f', 0.25);
      continue;
    }
    const I = it.I;
    if (I.heal) { if (p.hp >= p.maxHp) continue; p.hp = Math.min(p.maxHp, p.hp + I.heal); toast(`+${I.heal} HEALTH`, '#7CFC4A'); Sound.play('heal'); flashScreen('#7CFC4A', 0.25); }
    else if (I.armor) { if (p.armor >= MAX_ARMOR) continue; p.armor = Math.min(MAX_ARMOR, p.armor + I.armor); toast(`+${I.armor} ARMOR`, '#5ab0ff'); Sound.play('armor'); flashScreen('#5ab0ff', 0.25); }
    else if (I.ammo) { const A = AMMO[I.ammo], n = it.n || A.pick, max = ammoMax(p, I.ammo); if (p.ammo[I.ammo] >= max) continue; p.ammo[I.ammo] = Math.min(max, p.ammo[I.ammo] + n); toast(`+${n} ${A.name}`, A.col); Sound.play('pickup'); }
    else if (I.nades) { if (p.grenades >= nadeMax(p)) continue; p.grenades = Math.min(nadeMax(p), p.grenades + I.nades); toast(`+${I.nades} GRENADES`, '#7CFC4A'); Sound.play('pickup'); }
    else if (I.coins) { gainCoins(p, I.coins); if (I.coins > 5) toast(`+${I.coins} COINS`, '#ffd23f'); }
    else if (I.key) {
      for (const q of G.players) q.keys[I.key] = true;
      const was = G.curP; G.curP = null;   // keycards are the whole team's: everyone hears about it
      banner(I.key.toUpperCase() + ' KEYCARD!', 'IT OPENS THE ' + I.key.toUpperCase() + ' DOORS');
      Sound.play('keycard'); flashScreen(KEY_COLS[I.key], 0.35);
      if (typeof hordeKey === 'function') hordeKey(I.key);   // some hordes come when you take the keycard (js/turret.js)
      G.curP = was;
      if (p === G.me) tip('key');
      G.guideT = 0;
      makeNoise(it.x, it.y, 12);   // something heard you...
    }
    it.taken = true;
  }
  G.items = G.items.filter(it => !it.taken);
}

// ---- What the 3D view draws ----
function buildDrawList() {
  const list = G.drawList; list.length = 0;
  for (const d of G.decor) { if (d.flash) d.flash = Math.max(0, d.flash - 0.15); if (d.turret && G.me && G.me.mount === d.turret) continue; list.push(d); }   // (the gun you're on is drawn in your hands)
  for (const h of G.holes) list.push(h);
  tracerLines(list);
  for (const b of G.barrels) if (!b.gone) { b.flash = Math.max(0, (b.flash || 0) - 0.15); list.push(b); }
  for (const g of G.decals) { const pic = sprPic('goo'); list.push({ x: g.x, y: g.y, pic, scale: g.size / pic.w, z: g.z || 0 }); }
  const t = G.time;
  for (const it of G.items) {
    it.z = (it.gz ?? (it.gz = floorAt(it.x, it.y))) + 0.02 + (it.I && it.I.key ? 0.06 + Math.sin(t * 3 + it.bob) * 0.04 : 0);
    if (it.I && it.I.spin) it.pic = sprPic('coin' + (Math.floor(t * 8 + it.bob) & 3));
    it.bright = !!(it.I && it.I.key) || !!it.wpn;
    list.push(it);
  }
  for (const c of G.coins) { const pic = sprPic('coin' + (Math.floor(c.spin) & 3)); list.push({ x: c.x, y: c.y, z: c.z - 0.06, pic, scale: 0.13 / pic.h, bright: true }); }
  for (const z of G.zombies) { const s = zombieSprite(z); if (s) list.push(s); }
  for (const f of G.flares || []) { const pic = flarePic(); list.push({ x: f.x, y: f.y, z: (f.gz ?? (f.gz = floorAt(f.x, f.y))) + 0.02, pic, scale: (0.07 + Math.sin(t * 30 + f.x) * 0.012) / pic.h, bright: true }); }
  for (const s of G.shots) {
    if (s.kind === 'flare') { const pic = flarePic(); list.push({ x: s.x, y: s.y, z: s.z - 0.05, pic, scale: 0.1 / pic.h, bright: true, near: 0.25 }); continue; }
    const name = s.kind === 'flame' ? 'flame' + (Math.floor(s.t * 12) & 1) : s.kind;
    const E = s.enemy && own(ENEMY_SHOTS, s.kind) ? ENEMY_SHOTS[s.kind] : null;
    const pic = sprPic(name), size = E ? E.size || 0.22 : s.kind === 'flame' ? 0.1 + s.t * 0.55 : s.kind === 'grenade' ? 0.12 : s.kind === 'rocket' ? 0.22 : 0.22;
    list.push({ x: s.x, y: s.y, z: s.z - size / 2, pic, scale: size / pic.h, bright: E ? E.bright !== false : s.kind !== 'grenade', near: s.kind === 'flame' ? 0.7 : 0.25, flip: E && E.spin ? (Math.floor(s.t * 10) & 1) === 1 : false });
  }
  for (const f of G.fx) {
    const name = f.anim ? f.pic + Math.min(f.anim - 1, Math.floor(f.t / f.life * f.anim)) : f.pic, pic = sprPic(name);
    const grow = f.pic === 'puff' ? 1 + f.t * 1.2 : 1;
    list.push({ x: f.x, y: f.y, z: f.z + (f.pic === 'puff' ? f.t * 0.25 : 0), pic, scale: f.size * grow / pic.h, bright: f.bright });
  }
  for (const q of G.parts) list.push(q);
  // other players (Wi-Fi games later)
  // the other players in a Wi-Fi game (js/playerart.js; knocked out ones lie on the ground)
  if ((G.players.length > 1 || (G.me && G.me.dead)) && typeof playerSprite === 'function' && G.me) for (const p of G.players) {
    if (G.ghost && p !== G.me) p.gz = groundAt(p.x, p.y, p.r);   // (a guest: the host sends where, the floor is ours to find)
    if (p.dead) { const pic = bloodPic(), sz = 0.35 + 0.85 * clamp(p.deadT / 4, 0, 1); list.push({ x: p.x + 0.05, y: p.y + 0.03, z: p.gz || 0, pic, scale: sz / pic.w, squash: 0.35 }); }   // a pool of blood lying flat (js/death.js)
    if (p.ride || (p === G.me && !(p.dead && (G.deathDist || 0) > 0.25))) continue;   // your own body once the camera pulls back
    const s = playerSprite(p, G.me.x, G.me.y);
    if (s && s.pic) list.push({ x: p.x, y: p.y, z: p.gz || 0, pic: s.pic, scale: s.scale || 0.72 / s.pic.h, flip: !!s.flip });
  }
  return list;
}
// ---- Bullet holes and falling down (1.0.1: the owner found minigun kills "turning them into some like ghost") ----
// Zombies keep their bullet holes (z.holes, js/zombies.js zombieHole) and topple over when they die: a jolt (hold), a
// fall that gets faster (time, to angle), then the lying picture with a little bump (bounce) and a thud.
const ZFALL = { hold: 0.08, time: 0.42, angle: 1.42, bounce: 0.2 };
const topples = z => !z.T.boss && !z.T.fly && !z.T.small && !z.T.body && !!z.art && !!z.art.frames.hurt && !!z.art.frames.dead;   // people-shaped ones (not slimes or gators)
// Which way it falls on this screen: away from the shot that killed it (z.fallA), or its own way when that was
// straight away from you. Fixed the first time, so it doesn't change sides while you walk round it.
function zFallSide(z) {
  if (z.fallSide) return z.fallSide;
  const me = G.me || G.players[0], own = z.id & 1 ? 1 : -1;
  if (!me || !(z.fallA > -9)) return (z.fallSide = own);
  const vx = z.x - me.x, vy = z.y - me.y, d = Math.hypot(vx, vy) || 1, c = (vx * Math.sin(z.fallA) - vy * Math.cos(z.fallA)) / d;
  return (z.fallSide = Math.abs(c) < 0.3 ? own : c > 0 ? 1 : -1);
}
// The picture with its holes stamped on (a copy, made again only when the picture or the number of holes changes).
// Holes are in walk0 pixels: x from the middle (as you saw it), y up from the feet. On the lying picture they go
// along the body (head on the left, so higher holes are further left), in the top half of it (the puddle is below).
const HOLE_COLS = [rgba32(22, 10, 8), rgba32(48, 18, 12), rgba32(52, 96, 30), rgba32(70, 140, 40)];   // hole, its edge, goo, a drip
function holedZombiePic(z, pic, lying, flip) {
  const H = z.holes; if (!H || !H.length || !pic) return pic;
  const c = z.holedPic;
  if (c && c.src === pic && c.n === H.length && c.flip === flip) return c.pic;
  const w = pic.w, h = pic.h, px = pic.px.slice(), W = z.art.frames.walk0;
  const put = (x, y, col) => { if (x >= 0 && y >= 0 && x < w && y < h && px[y * w + x]) px[y * w + x] = col; };
  let top = null;
  if (lying) {   // the top of the body in each column
    top = new Int16Array(w).fill(-1);
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (px[y * w + x]) { top[x] = y; break; }
  }
  for (const o of H) {
    let x, y;
    if (lying) {
      x = Math.round(w * 0.06 + (1 - clamp(o.y / W.h, 0, 1)) * w * 0.86);
      if (x < 0 || x >= w || top[x] < 0) continue;
      y = Math.round(top[x] + 1 + (clamp(o.x / W.w, -0.5, 0.5) + 0.5) * (h - top[x]) * 0.4);
    } else {
      x = Math.round(w / 2 + (flip ? -o.x : o.x)); y = Math.round(h - 1 - o.y);
      for (let k = 0; k < 8 && x >= 0 && x < w && y >= 0 && y < h && !px[y * w + x]; k++) x += x < w / 2 ? 1 : -1;   // onto the body
    }
    if (x < 0 || x >= w || y < 0 || y >= h || !px[y * w + x]) continue;
    put(x - 1, y, HOLE_COLS[2]); put(x + 2, y, HOLE_COLS[2]); put(x, y - 1, HOLE_COLS[1]); put(x + 1, y - 1, HOLE_COLS[2]);
    put(x, y, HOLE_COLS[0]); put(x + 1, y, HOLE_COLS[0]); put(x, y + 1, HOLE_COLS[0]); put(x + 1, y + 1, HOLE_COLS[1]);
    if (!lying) { put(x, y + 2, HOLE_COLS[2]); if (o.drip) put(x, y + 3, HOLE_COLS[3]); }
  }
  const out = { w, h, px };
  z.holedPic = { src: pic, n: H.length, flip, pic: out };
  return out;
}
function zombieSprite(z) {
  if (G.ghost && G.map.anyRaised) z.gz = groundAt(z.x, z.y, z.T.r);   // a Wi-Fi guest works out the floor from where the host says it is
  const A = z.art; if (!A) return { x: z.x, y: z.y, z: (z.gz || 0) + z.z, pic: sprPic('?'), scale: 0.7 / 16, flash: z.flash };
  const F = A.frames, ns = z.T.shield && z.shield <= 0 ? '_ns' : '';
  const fr = n => (ns && F[n + ns]) || F[n] || F.walk0;
  let pic, squash = 1, rot = 0, ox = 0, lift = 0, lying = false, flip = !z.T.boss && (z.id & 1) === 1;
  const dancing = z.danceT > 0 && z.state !== 'dead';
  if (z.state === 'dead') {
    flip = false;
    const end = ZFALL.hold + ZFALL.time;
    if (topples(z) && z.deadT < end) {   // a jolt, then it topples over to one side, faster and faster
      const side = zFallSide(z), e = clamp((z.deadT - ZFALL.hold) / ZFALL.time, 0, 1);
      pic = fr('hurt'); flip = !z.T.boss && (z.id & 1) === 1;
      rot = side * (e * e * ZFALL.angle + (z.deadT < ZFALL.hold ? 0.06 : 0));
      ox = -side * e * e * A.hw * 0.42;   // the feet slide the other way, so it lands where the body will lie
    } else if (!topples(z) && z.deadT < 0.22 && !z.T.fly) { pic = fr('hurt'); squash = 1 - z.deadT / 0.3; }
    else {
      pic = F.dead || F.walk0; lying = true;
      if (topples(z)) {
        flip = zFallSide(z) > 0;   // the lying picture has its head on the left
        const b = (z.deadT - end) / ZFALL.bounce;
        if (b < 1) lift = Math.sin(b * Math.PI) * 0.05 * (1 - b);   // a little bump on the floor
      }
    }
  } else if (dancing) pic = fr('hurt');   // held up by the minigun: the hurt pose, twitching as the bullets hit
  else if (z.state === 'hang' || z.state === 'drop') pic = F.hang || F.walk0;
  else if (z.spec > 0 && F.special) pic = F.special;
  else if (z.atkT > 0 || z.fuse > 0) pic = fr('attack');
  else if (z.hurtT > 0) pic = fr('hurt');
  else pic = fr((Math.floor(z.step) & 1) ? 'walk1' : 'walk0');
  if (z.gone) return null;   // blasted apart or turned to dust
  const scale = A.hw / F.walk0.h;
  if ((z.feed && z.feed.at) || z.feeding) squash = 0.74 + 0.05 * Math.sin(G.time * 9 + z.id);   // crouched low, feeding (js/death.js)
  let zz = z.state === 'dead' ? 0 : z.z;
  if (z.state === 'hang' || z.state === 'drop') zz = 0.68 * (z.state === 'hang' ? 1 : Math.min(1, z.z));   // just under the ceiling, the thread going up
  if (dancing) rot = Math.sin(G.time * 61 + z.id * 1.7) * 0.07 + Math.sin(G.time * 37 + z.id) * 0.04;   // jerking as the bullets land, feet held
  const j = dancing ? 0.012 : 0;
  return { x: z.x + j * Math.cos(G.time * 53 + z.id), y: z.y + j * Math.sin(G.time * 47), z: (z.gz || 0) + zz + lift, pic: lying && !topples(z) ? pic : holedZombiePic(z, pic, lying, flip), scale, squash, rot, ox,
    flash: dancing || z.state === 'dead' ? 0 : z.flash * 0.8, flip };   // (no white flashes under the minigun: they looked like ghosts)
}
