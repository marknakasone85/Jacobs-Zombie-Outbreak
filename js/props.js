'use strict';
// Things in the levels you can do something with (the owner asked how you interact with objects: it wasn't clear).
//   - Break: crates, trash cans, computers, chairs, plants... Hit them, shoot them or blow them up. Crates often
//     have ammo, coins or health inside; the others now and then.
//   - Search: desks, cars, lockers, vending machines... Walk up and press E (X on a controller, USE on a phone).
//     Each can be searched once; about two in three have something.
//   - The label under the crosshair (`lookAt`) says what the thing in front of you is and what to do with it.
// A decoration's `name` (from the level's decor table) is looked up in PROPS.

const PROPS = table({
  crate:      { name: 'CRATE', hp: 35, loot: 0.7, bits: [0xff2e6a9c, 0xff2a5a86, 0xff4a8ac0, 0xff1a3a5a] },
  trashcan:   { name: 'TRASH CAN', hp: 30, loot: 0.4, bits: [0xff5a6a6a, 0xff3a4646, 0xff7a8a8a, 0xff2a6a3a] },
  computer:   { name: 'COMPUTER', hp: 25, loot: 0.15, bits: [0xffc8d0d0, 0xff3a3a3a, 0xffffd080, 0xff202020], spark: true },
  chair:      { name: 'CHAIR', hp: 20, loot: 0.05, bits: [0xff3a3a3a, 0xff606060, 0xff2a2a6a] },
  plant:      { name: 'PLANT', hp: 15, loot: 0.08, bits: [0xff2a8a3a, 0xff1a5a2a, 0xff2a4a7a, 0xff3aa04a] },
  cone:       { name: 'CONE', hp: 10, loot: 0, bits: [0xff1a6aff, 0xffffffff, 0xff0a4ad0] },
  cafe_table: { name: 'TABLE', hp: 25, loot: 0.05, bits: [0xff3a5a7a, 0xff2a3a4a, 0xffd0d0d0] },
  ivstand:    { name: 'DRIP STAND', hp: 15, loot: 0.05, bits: [0xffd0d0d0, 0xff9a9a9a, 0xff60d0ff] },
  school_desk: { name: 'SCHOOL DESK', hp: 25, loot: 0.15, bits: [0xff3a6aa8, 0xff2a4a7a, 0xff9a9a9a, 0xff5a8ac8] },
  water_cooler: { name: 'WATER COOLER', hp: 15, loot: 0.05, bits: [0xffffd0a0, 0xffe0e0e0, 0xffc08040] },
  luggage:    { name: 'LUGGAGE', hp: 30, loot: 0.5, bits: [0xff2a3a8a, 0xff3a2a2a, 0xff6a8a2a, 0xff2a2a2a] },
  ammo_crate: { name: 'AMMO CRATE', hp: 40, loot: 0.9, ammoOnly: true, bits: [0xff2a5a3a, 0xff3a6a4a, 0xff1a3a2a, 0xff40c0ff] },
  locker:     { name: 'LOCKER', search: true },
  filing_cabinet: { name: 'FILING CABINET', search: true },
  bunk_bed:   { name: 'BUNK BED', search: true, armed: true },
  luggage_cart: { name: 'LUGGAGE CART', search: true },
  forklift:   { name: 'FORKLIFT', search: true },
  desk:       { name: 'DESK', search: true },
  vending:    { name: 'VENDING MACHINE', search: true },
  dumpster:   { name: 'DUMPSTER', search: true },
  car:        { name: 'CAR', search: true },
  car_blue:   { name: 'CAR', search: true },
  police:     { name: 'POLICE CAR', search: true, armed: true },
  jeep:       { name: 'ARMY JEEP', search: true, armed: true },
  kiosk:      { name: 'KIOSK', search: true },
  bed:        { name: 'BED', search: true },
  cart:       { name: 'SHOPPING CART', search: true },
  sandbags:   { name: 'SANDBAGS', search: true, armed: true },
});
const propOf = d => (d && d.name && own(PROPS, d.name) ? PROPS[d.name] : null);
const SEARCH_REACH = 1.5, SEARCH_TIME = 0.7;

// Set up when a level loads (from placeThings' decorations).
function setupProps() {
  for (const d of G.decor) {
    const P = propOf(d);
    if (!P) continue;
    d.prop = P;
    if (P.hp) { d.hp = P.hp; d.hitR = Math.max(0.22, d.r || 0.25); }
  }
}

// ---- Breaking ----
function hitProp(d, dmg, by) {
  if (d.broken || !d.prop || !d.prop.hp) return;
  d.hp -= dmg;
  d.flash = 1;
  if (d.hp > 0) { Sound.play('bonk', d); return; }
  breakProp(d, by);
}
function breakProp(d, by) {
  if (d.broken) return;
  d.broken = true;
  if (d.r) removeSolid(d);
  G.decor = G.decor.filter(o => o !== d);
  const P = d.prop, h = (d.pic ? d.pic.h * d.scale : 0.5);
  Sound.play('smash', d);
  for (let k = 0; k < 16; k++) addPart(d.x + rand(-0.15, 0.15), d.y + rand(-0.15, 0.15), rand(0.05, h), rand(-2.2, 2.2), rand(-2.2, 2.2), rand(0.6, 2.4), rand(0.03, 0.07), pick(P.bits), 0.8);
  if (P.spark) sparks(d.x, d.y, h * 0.6, 8);
  G.fx.push({ x: d.x, y: d.y, z: 0.02, pic: 'puff', life: 0.5, t: 0, size: 0.3 });   // a little dust
  makeNoise(d.x, d.y, 6);
  if (G.me && by === G.me) { G.broke = (G.broke || 0) + 1; if (typeof tip === 'function') tip('broke'); }
  if (Math.random() < P.loot) propLoot(d.x, d.y, P.ammoOnly, by);
}
// What falls out of a crate: ammo for your guns, coins, a health pack or grenades.
function propLoot(x, y, ammoOnly, by) {
  const p = by && by.ammo ? by : nearestPlayer(x, y) || G.me;
  const r = ammoOnly ? 0 : Math.random(), kinds = p ? ammoKinds(p) : [];
  if (r < 0.45 && kinds.length) { const k = pick(kinds); dropAmmo(x, y, k, AMMO[k].drop * (ammoOnly ? 3 : 2)); }
  else if (r < 0.72) dropCoins(x, y, rand(5, 12), p);   // they fly to whoever broke it
  else if (r < 0.9) addItem('h', x, y);
  else addItem('n', x, y);
}
// Bullets, melee and blasts: the nearest breakable thing along a shot (for hitscan), or everything in reach.
function propsOnRay(px, py, dx, dy, maxT, s = 0, z0 = EYE) {
  let best = null, bt = maxT;
  for (const d of G.decor) {
    if (!d.hp || d.broken) continue;
    const rx = d.x - px, ry = d.y - py, t = rx * dx + ry * dy;
    const dz = z0 + s * t - (d.gz || 0);
    if (t <= 0 || t >= bt || dz > d.pic.h * d.scale + 0.03 || dz < -0.05) continue;   // over the top of it (or under it)
    if (Math.abs(rx * dy - ry * dx) < d.hitR) { best = d; bt = t; }
  }
  return best ? { d: best, t: bt } : null;
}
function blastProps(x, y, radius, by) {
  for (const d of G.decor.slice()) if (d.hp && !d.broken && Math.hypot(d.x - x, d.y - y) < radius + d.hitR) breakProp(d, by);
}

// ---- Searching ----
function startSearch(p, d) {
  if (p.search || !d || !d.prop || !d.prop.search) return false;
  if (d.searched) { toast('ALREADY SEARCHED', '#9aa4b8'); Sound.play('nope'); return true; }
  p.search = { d, t: 0 };
  Sound.play('rummage', d);
  return true;
}
function updateSearch(p, dt) {
  const s = p.search;
  if (!s) return;
  if (p.dead || Math.hypot(s.d.x - p.x, s.d.y - p.y) > SEARCH_REACH + (s.d.r || 0) + 0.4) { p.search = null; return; }
  s.t += dt;
  if (s.t < SEARCH_TIME) return;
  p.search = null;
  s.d.searched = true;
  if (p === G.me && typeof tip === 'function') tip('searched');
  const found = searchFind(p, s.d.prop);
  if (found) { toast('FOUND ' + found + '!', '#7CFC4A'); Sound.play('pickup'); flashScreen('#7CFC4A', 0.15); }
  else { toast('NOTHING HERE', '#9aa4b8'); Sound.play('nope'); }
}
// Two in three searches find something. Police cars, jeeps and sandbags have bullets more often.
function searchFind(p, P) {
  if (Math.random() > (P.armed ? 0.85 : 0.65)) return '';
  const kinds = ammoKinds(p).filter(k => p.ammo[k] < ammoMax(p, k)), r = Math.random();
  if ((r < 0.5 || P.armed) && kinds.length) {
    const k = P.armed && kinds.includes('bullets') ? 'bullets' : pick(kinds), n = AMMO[k].drop * 2;
    p.ammo[k] = Math.min(ammoMax(p, k), p.ammo[k] + n);
    return n + ' ' + AMMO[k].name;
  }
  if (r < 0.75) { const n = Math.round(rand(6, 15)); gainCoins(p, n); return n + ' COINS'; }
  if (r < 0.9 && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + 20); return '20 HEALTH'; }
  if (p.grenades < nadeMax(p)) { p.grenades++; return 'A GRENADE'; }
  const n = Math.round(rand(6, 15)); gainCoins(p, n); return n + ' COINS';
}

// ---- What's under the crosshair ----
// Returns { name, what, col, kind, d } for the thing you're looking at, or null. Checked 10 times a second.
function lookAt(p) {
  const dx = Math.cos(p.a), dy = Math.sin(p.a), wall = rayDist(p.x, p.y, dx, dy, 12);
  let best = null, bt = wall + 0.01;
  const take = (t, o) => { if (t < bt) { bt = t; best = o; } };
  for (const z of G.zombies) {   // a zombie in the way: no label
    if (z.state === 'dead' || z.state === 'hang') continue;
    const rx = z.x - p.x, ry = z.y - p.y, t = rx * dx + ry * dy;
    if (t > 0 && Math.abs(rx * dy - ry * dx) < z.T.r) take(t, null);
  }
  for (const d of G.decor) {
    if (!d.prop) continue;
    const rx = d.x - p.x, ry = d.y - p.y, t = rx * dx + ry * dy, r = Math.max(0.3, d.r || 0.3);
    if (t <= 0 || Math.abs(rx * dy - ry * dx) > r) continue;
    const P = d.prop;
    if (P.hp && t < 5) take(t, { kind: 'break', d, name: P.name, what: 'HIT IT OR SHOOT IT TO BREAK IT', col: '#ffd23f' });
    else if (P.search && t < SEARCH_REACH + r + 1.2) take(t, d.searched ? { kind: 'searched', d, name: P.name, what: 'ALREADY SEARCHED', col: '#9aa4b8' }
      : { kind: 'search', d, name: P.name, what: (t < SEARCH_REACH + r ? '' : 'GO CLOSER, THEN ') + useKey() + ' TO SEARCH IT', col: '#7CFC4A', near: t < SEARCH_REACH + r });
  }
  if (!p.mount) for (const tu of G.turrets || []) {   // a mounted gun (js/turret.js)
    const rx = tu.x - p.x, ry = tu.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0 || t > 7 || Math.abs(rx * dy - ry * dx) > 0.4) continue;
    const near = Math.hypot(rx, ry) < TURRET.reach;
    take(t, tu.user >= 0 ? { kind: 'turret', name: 'MOUNTED GUN', what: 'A FRIEND IS ON IT', col: '#9aa4b8' }
      : { kind: 'turret', name: 'MOUNTED GUN', what: (near ? '' : 'GO CLOSER, THEN ') + useKey() + ' TO GET ON IT', col: '#7CFC4A', near });
  }
  for (const b of G.barrels) {
    if (b.gone) continue;
    const rx = b.x - p.x, ry = b.y - p.y, t = rx * dx + ry * dy;
    if (t > 0 && t < 9 && Math.abs(rx * dy - ry * dx) < b.r + 0.05)
      take(t, b.kind === 'toxic' ? { kind: 'barrel', name: 'TOXIC BARREL', what: 'SHOOT IT: THE GAS HURTS ZOMBIES, NOT YOU', col: '#7CFC4A' }
        : { kind: 'barrel', name: 'EXPLOSIVE BARREL', what: 'SHOOT IT WHEN ZOMBIES ARE NEAR. STAND BACK!', col: '#ff7a59' });
  }
  for (const it of G.items) {
    const rx = it.x - p.x, ry = it.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0 || t > 3.5 || Math.abs(rx * dy - ry * dx) > 0.3) continue;
    const name = it.wpn ? WEAPONS[it.wpn].name.toUpperCase() : it.I.key ? it.I.key.toUpperCase() + ' KEYCARD' : it.I.ammo ? AMMO[it.I.ammo].name : it.I.heal ? 'HEALTH' : it.I.armor ? 'ARMOR' : it.I.nades ? 'GRENADES' : '';
    if (name) take(t, { kind: 'item', name, what: 'WALK OVER IT TO PICK IT UP', col: '#d8e0f0' });
  }
  // doors: the cell the ray reaches first
  if (wall < 3 && wall < bt) {
    const i = cellAt(p.x + dx * (wall + 0.05), p.y + dy * (wall + 0.05)), d = i >= 0 && G.map.kind[i] === K_DOOR ? G.map.door[i] : null;
    if (d && !d.secret && d.open < 0.5) {
      if (d.exit) return G.bossAlive ? { kind: 'door', name: 'EXIT', what: 'BEAT ' + (G.level.bossName || 'THE BOSS') + ' FIRST', col: '#ff5a5a' }
        : { kind: 'door', name: 'EXIT', what: 'WALK IN TO ESCAPE!', col: '#7CFC4A' };
      if (d.lock) { const has = p.keys[d.lock], c = KEY_COLS[d.lock]; return { kind: 'door', name: d.lock.toUpperCase() + ' DOOR', what: has ? 'YOU HAVE THE KEYCARD: WALK IN' : 'FIND THE ' + d.lock.toUpperCase() + ' KEYCARD', col: c }; }
      return { kind: 'door', name: 'DOOR', what: touch.on ? 'WALK INTO IT TO OPEN IT' : 'WALK INTO IT OR ' + useKey(), col: '#c9a35a' };
    }
  }
  return best;
}
const useKey = () => (lastInput === 'touch' || touch.on ? 'TAP USE' : lastInput === 'pad' ? 'PRESS X' : 'PRESS E');
// E / X / USE: search the thing in front of you, or open the door in front of you.
function useThing(p) {
  const L = p === G.me ? G.look : lookAt(p);   // (a Wi-Fi friend: what they look at, not what the host looks at)
  if (L && L.kind === 'search' && L.near) return startSearch(p, L.d);
  if (L && L.kind === 'searched') return startSearch(p, L.d);
  return false;
}

function drawLookLabel(c, p) {
  const L = G.look;
  if (p.search) {   // a ring filling up while you search
    const f = clamp(p.search.t / SEARCH_TIME, 0, 1);
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 6; c.beginPath(); c.arc(W / 2, H / 2, 22, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#7CFC4A'; c.lineWidth = 4; c.beginPath(); c.arc(W / 2, H / 2, 22, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); c.stroke();
    text(c, 'SEARCHING...', W / 2, H / 2 + 46, { size: 13, color: '#7CFC4A', stroke: 'rgba(0,0,0,0.85)', lw: 5 });
    return;
  }
  if (!L) return;
  const y = H / 2 + 44;
  c.font = `14px ${FONT}`;
  const w1 = c.measureText(L.name).width;
  c.font = `11px ${FONT}`;
  const w2 = c.measureText(L.what).width, w = Math.max(w1, w2) + 24;
  fillRR(c, W / 2 - w / 2, y - 12, w, 38, 8, 'rgba(8,10,14,0.55)');
  text(c, L.name, W / 2, y, { size: 14, color: L.col, font: FONT });
  text(c, L.what, W / 2, y + 16, { size: 11, color: '#e8eef8', font: FONT });
}
