'use strict';
// The game: states, the main loop, saving, starting and finishing levels, the menus and the shop.
//
// States: 'title' (menus over a slowly turning view of the hospital), 'map' (the journey map + radio),
// 'play', 'pause', 'over' (the zombies got you), 'win' (level clear), 'shop', 'ending'.

const SAVE_KEY = 'jacob-zombie-outbreak.v1';
const G = {
  state: 'boot', time: 0, players: [], me: null, zombies: [], items: [], decor: [], barrels: [], shots: [], parts: [],
  fx: [], coins: [], clouds: [], decals: [], toasts: [], drawList: [], solid: [], doors: [], showMap: 1,
  shake: 0, light: 0, flashA: 0, zid: 0, kills: 0, killGoal: 0, lv: 0, level: null, map: null,
};

// ---- Saving ----
const newPlayerSave = () => ({ owned: STARTER.slice(), had: STARTER.slice(), ammo: { bullets: PISTOL_MIN, shells: 0, rockets: 0, fuel: 0, cells: 0 }, grenades: 3, coins: 0, armor: 0, maxHp: 100, weapon: 'pistol', up: { hp: 0, plate: 0, dmg: 0, bag: 0, sensor: 0 } });
const int = (v, d) => (Number.isFinite(+v) ? Math.floor(+v) : d);
// Saves count levels by their place in LEVELS. When levels were added in between, older saves are moved by the ids
// of the order they were made with (s.lvv: none = 1, the first six (v0.1 - v0.3); 2 = twelve (v0.4 - v0.6)).
const OLD_ORDERS = {
  1: ['hospital', 'downtown', 'subway', 'mall', 'sewers', 'lab'],
  2: ['hospital', 'downtown', 'police', 'subway', 'school', 'mall', 'stadium', 'sewers', 'power', 'airport', 'bunker', 'lab'],
};
function migrateLevels(s) {
  if (!s || typeof s !== 'object' || s.lvv === LEVEL_LAYOUT) return s;
  const OLD = OLD_ORDERS[s.lvv] || OLD_ORDERS[1];
  const to = i => (Number.isInteger(i) && i >= 0 && i < OLD.length ? LEVELS.findIndex(L => L.id === OLD[i]) : -1);
  const out = Object.assign({}, s);
  out.beaten = Array.isArray(s.beaten) ? s.beaten.map(to).filter(i => i >= 0) : [];
  const furthest = to(clamp(int(s.unlocked, 1), 1, OLD.length) - 1);   // everything up to the furthest open level is open
  out.unlocked = furthest + 1;
  out.best = {};
  if (s.best && typeof s.best === 'object') for (const k in s.best) { const j = to(+k); if (j >= 0) out.best[j] = s.best[k]; }
  out.wins = {};
  if (s.wins && typeof s.wins === 'object') for (const k in s.wins) { const j = to(+k); if (j >= 0) out.wins[j] = s.wins[k]; }
  return out;
}
function cleanSave(s) {
  s = migrateLevels(s);
  const o = { v: 1, lvv: LEVEL_LAYOUT, unlocked: 1, beaten: [], diff: 'normal', muted: false, sens: 1, showMap: 1, guide: true, tipsOff: false, aimAuto: false, bars: true, keysOff: false, music: true, musicV: 2, tips: {}, player: newPlayerSave(), best: {}, wins: {} };
  if (!s || typeof s !== 'object') return o;
  o.unlocked = clamp(int(s.unlocked, 1), 1, LEVELS.length);
  o.beaten = Array.isArray(s.beaten) ? [...new Set(s.beaten.filter(i => Number.isInteger(i) && i >= 0 && i < LEVELS.length))] : [];
  o.diff = typeof s.diff === 'string' && own(DIFFS, s.diff) ? s.diff : 'normal';
  o.muted = !!s.muted; o.sens = clamp(+s.sens || 1, 0.3, 3); o.showMap = s.showMap === 0 ? 0 : 1;
  o.guide = s.guide !== false; o.tipsOff = s.tipsOff === true; o.aimAuto = s.aimAuto === true; o.bars = s.bars !== false; o.keysOff = s.keysOff === true;
  // background music (js/audio.js). It was off unless switched on; 1.0.4 made it change with the danger and switched it
  // on once for everyone (musicV 2), the owner: "background music that changes, like when you're getting around harder parts"
  o.music = s.musicV === 2 ? s.music === true : true;
  if (s.tips && typeof s.tips === 'object') for (const id in TIPS) if (own(s.tips, id) && s.tips[id]) o.tips[id] = 1;
  const P = s.player && typeof s.player === 'object' ? s.player : {};
  if (Array.isArray(P.owned)) o.player.owned = [...new Set([...STARTER, ...P.owned.filter(id => typeof id === 'string' && own(WEAPONS, id))])];
  o.player.had = [...new Set([...o.player.owned, ...(Array.isArray(P.had) ? P.had.filter(id => typeof id === 'string' && own(WEAPONS, id)) : [])])];
  // upgrades (v0.10); saves from before had only the Health Boost (150) and Mega Health (200)
  const U = P.up && typeof P.up === 'object' && !Array.isArray(P.up) ? P.up : null;
  for (const u of UPGRADES) o.player.up[u.id] = clamp(int(U ? U[u.id] : 0, 0), 0, u.prices.length);
  if (!U) o.player.up.hp = P.maxHp === 200 ? 4 : P.maxHp === 150 ? 2 : 0;
  for (const k in AMMO) o.player.ammo[k] = clamp(int(P.ammo && P.ammo[k], k === 'bullets' ? PISTOL_MIN : 0), 0, ammoMax(o.player, k));
  o.player.grenades = clamp(int(P.grenades, 3), 0, nadeMax(o.player));
  o.player.coins = clamp(int(P.coins, 0), 0, 1e7);
  o.player.armor = clamp(int(P.armor, 0), 0, MAX_ARMOR);
  o.player.maxHp = 100 + 25 * o.player.up.hp;
  o.player.weapon = typeof P.weapon === 'string' && o.player.owned.includes(P.weapon) ? P.weapon : 'pistol';
  // which difficulties each level was beaten on (1.0.2): a number per level, one bit per difficulty (DIFF_IDS)
  if (s.wins && typeof s.wins === 'object') for (let i = 0; i < LEVELS.length; i++) {
    const v = int(own(s.wins, String(i)) ? s.wins[i] : 0, 0), m = v > 0 && v <= 15 ? v : 0;   // 1..15, nothing else
    if (m) { o.wins[i] = m; if (!o.beaten.includes(i)) o.beaten.push(i); o.unlocked = Math.max(o.unlocked, Math.min(LEVELS.length, i + 2)); }
  }
  if (s.best && typeof s.best === 'object') for (let i = 0; i < LEVELS.length; i++) { const b = s.best[i]; if (b && typeof b === 'object') o.best[i] = { kills: clamp(int(b.kills, 0), 0, 1e5), time: clamp(+b.time || 0, 0, 1e6), secrets: clamp(int(b.secrets, 0), 0, 99) }; }
  return o;
}
// The difficulties in order: a level's record in save.wins has bit k set when it was beaten on DIFF_IDS[k].
const DIFF_IDS = ['easy', 'normal', 'hard', 'insane'];
const DIFF_COLS = { easy: '#7CFC4A', normal: '#5ab0ff', hard: '#ff9a3a', insane: '#ff4a5a' };
const wonOn = (i, d) => !!((save.wins[i] || 0) & (1 << DIFF_IDS.indexOf(d)));
// Level i was beaten on difficulty d (null = an older Wi-Fi host that doesn't say): it opens the next level and goes in
// the record. Returns true the first time it's beaten on that difficulty.
function recordWin(i, d) {
  if (!save.beaten.includes(i)) save.beaten.push(i);
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, i + 2));
  const k = DIFF_IDS.indexOf(d);
  if (k < 0 || wonOn(i, d)) return false;
  save.wins[i] = (save.wins[i] || 0) | (1 << k);
  return true;
}
// The difficulty being played: the host's in a Wi-Fi game (a friend's own setting doesn't count there).
const playDiff = () => (isNet() && Net.isGuest ? NetGame.hostDiff || 'normal' : save.diff);
function loadSave() { try { return cleanSave(JSON.parse(localStorage.getItem(SAVE_KEY))); } catch (e) { return cleanSave(null); } }
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private browsing: no saving */ } }
let save = cleanSave(null);

// ---- Start-up ----
function boot() {
  save = loadSave();
  G.canvas = document.getElementById('game');
  G.canvas.width = W * RES; G.canvas.height = H * RES;
  G.ctx = G.canvas.getContext('2d');
  const t0 = performance.now();
  try { if (typeof makeTextures === 'function') makeTextures(); } catch (e) { console.error('textures', e); }
  try { if (typeof makeZombieArt === 'function') makeZombieArt(); } catch (e) { console.error('zombie art', e); }
  G.bootMs = Math.round(performance.now() - t0);
  View.init();
  setupInput(G.canvas);
  G.canvas.addEventListener('click', () => { if (G.state === 'map' || G.state === 'ending') G.mapPress = true; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play' && !G.testing) pauseGame(); });   // G.testing: for tests in a hidden window
  G.showMap = save.showMap;
  setupMenus();
  showTitle();
  requestAnimationFrame(loop);
}
function onAnyKey(e) {
  if (['ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight', 'AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'Tab'].includes(e.code)) return;
  if (G.state === 'map' || G.state === 'ending') G.mapPress = true;
  Sound.init();
}

// ---- The loop ----
let lastT = 0;
function loop(t) {
  requestAnimationFrame(loop);   // first, so a hiccup below never stops the game
  const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000) || 0); lastT = t;
  try { step(dt); render(); } catch (e) { console.error(e); }
  finally { Sound.endFrame(); if (typeof netLastStep !== 'undefined') netLastStep = performance.now(); }
}
function step(dt) {
  if (isNet() && Net.isGuest) { NetGame.guestStep(dt); NetGame.sendInput(dt); return; }   // a Wi-Fi friend (js/netgame.js)
  stepGame(dt);
  if (isNet() && Net.isHost) NetGame.hostTick(dt);
}
function stepGame(dt) {
  G.time += dt;
  if (G.state === 'play') return updatePlay(dt);
  readInput(dt);
  if (G.state === 'map') return updateMap(dt);
  if (G.state === 'ending') return updateEnding(dt);
  while (actionQ.length) {
    const a = actionQ.shift();
    if (a === 'pause' && G.state === 'pause') resumeGame();
  }
  if (G.state === 'title' && G.attract) G.attract.a += dt * 0.12;
}
function updatePlay(dt) {
  readInput(dt);
  const p = G.me;
  while (actionQ.length) {
    const a = actionQ.shift();
    if (p.dead && !isNet()) { if (p.deadT > DEATH.skip) G.deathSkip = true; continue; }   // a key after 1.5 s skips the death scene (js/death.js)
    if (a === 'pause') { pauseGame(); if (G.state !== 'play') return; continue; }
    if (a === 'map') { G.showMap = (G.showMap + 1) % 3; if (G.showMap < 2) { save.showMap = G.showMap; writeSave(); } }
    else if (a === 'center') p.pitch = 0;
    else if (a === 'aim') G.aimLock = !G.aimLock;
    else if (a === 'keys') { save.keysOff = !save.keysOff; writeSave(); }
    else playerAction(p, a);
  }
  // everyone in the game: this computer's player, and Wi-Fi friends (their buttons come from js/netgame.js)
  for (const q of G.players) {
    if (q.remote) for (const a of q.acts.splice(0, 8)) playerAction(q, a);
    G.curP = q; updatePlayer(q, dt); G.curP = null;
    if (G.state !== 'play') return;
  }
  updateDeaths(dt);   // the death scene: zombies feed (js/death.js)
  if (p.dead && !isNet()) {   // alone: THE ZOMBIES GOT YOU! when the scene is over, or sooner with any key
    if (!INP.fire) G.deathFireUp = true;   // the fire button only skips once it's been let go (you were shooting as you went down)
    else if (G.deathFireUp && p.deadT > DEATH.skip) G.deathSkip = true;
    if (p.deadT >= DEATH.end || G.deathSkip) { showOver(); return; }
  }
  if (G.state !== 'play') return;
  updateDoors(dt);
  updateZombies(dt);
  updateTurrets(dt);   // mounted guns and the horde (js/turret.js)
  updateShots(dt);
  updateTracers(dt);
  updateFlares(dt);
  updateLights(G.time);
  updateGuide(dt);
  updateTips(dt);
  updateCoins(dt);
  updateClouds(dt);
  updateParts(dt);
  G.waterFrame = G.waterIds[Math.floor(G.time * 5) & 3];
  for (const m of G.toasts) m.t += dt;
  G.toasts = G.toasts.filter(m => m.t < 3);
  if (G.banner) { G.banner.t += dt; if (G.banner.t > 3.2) G.banner = null; }
  G.shake = Math.max(0, G.shake - dt * 2.5);
  G.light = Math.max(0, G.light - dt * 7);
  G.flashA = Math.max(0, G.flashA - dt * 1.5);
  G.hitMark = Math.max(0, (G.hitMark || 0) - dt);
  G.headPop = Math.max(0, (G.headPop || 0) - dt * 1.4);
  G.playT += dt;
  G.aimT = (G.aimT || 0) - dt;
  if (G.aimT <= 0) { G.aimT = 0.08; G.aimOn = onTarget(p); G.look = p.dead ? null : lookAt(p); }
}
// A button press for player p: a grenade, the next gun, open or search, a weapon slot.
function playerAction(p, a) {
  if (p.dead || typeof a !== 'string') return;
  if (a === 'nade') startThrow(p);
  else if (a === 'next') cycleWeapon(p, 1);
  else if (a === 'prev') cycleWeapon(p, -1);
  else if (a === 'use') useOrPunch(p);
  else if (a === 'punch') quickPunch(p);   // (js/weapons.js)
  else if (/^slot([1-9]|10)$/.test(a)) slotWeapon(p, +a.slice(4));
}
// E (X on a controller, USE on a touch screen): get on or off a mounted gun (js/turret.js), search what you're
// looking at, open the door in front of you, and (1.0.4) punch when there's nothing to use or a zombie is in your face.
function useOrPunch(p) {
  if (usePunches(p)) { quickPunch(p); return; }
  if (!turretUse(p) && !useThing(p)) p.wantUse = true;
}
// Would E punch? (Also asked on a Wi-Fi friend's own screen, so their punch shows at once; the host does the hit.)
function usePunches(p) {
  if (p.dead || p.mount || p.car || p.ride) return false;
  if (G.turrets && G.turrets.some(t => t.user < 0 && Math.hypot(t.x - p.x, t.y - p.y) < TURRET.reach && Math.abs((t.d.gz || 0) - (p.gz || 0)) < 0.5)) return false;
  if (punchable(p)) return true;
  const L = p === G.me ? G.look : lookAt(p);
  if (L && ((L.kind === 'search' && L.near) || L.kind === 'searched')) return false;
  return doorAhead(p.x, p.y, p.a, p.r + 0.45) < 0;
}
// Is a zombie right under the crosshair? 'head', 'body' or false.
function onTarget(p) {
  const EYE = eyeOf(p), dx = Math.cos(p.a), dy = Math.sin(p.a), sl = Math.tan(p.pitch || 0), end = shotEnd(p.x, p.y, dx, dy, sl, EYE).t;
  let best = null, bt = end;
  for (const z of G.zombies) {
    if (z.state === 'dead') continue;
    const rx = z.x - p.x, ry = z.y - p.y, t = rx * dx + ry * dy;
    if (t <= 0 || t >= bt || Math.abs(rx * dy - ry * dx) >= z.T.r) continue;
    const h = EYE + sl * t, b = zBody(z);
    if (h < b.lo || h > b.hi) continue;
    bt = t; best = b.head !== null && h >= b.head ? 'head' : 'body';
  }
  return best || false;
}
// ---- Drawing ----
// Guns held with both hands: in the truck the dashboard then draws the steering wheel without the left hand.
const TWO_HANDED = new Set(['shotgun', 'smg', 'rifle', 'autoshotgun', 'flamer', 'rocket', 'minigun', 'laser']);
function render() {
  const c = G.ctx;
  c.setTransform(RES, 0, 0, RES, 0, 0);
  c.imageSmoothingEnabled = false;
  if (G.state === 'map') return drawMap(c);
  if (G.state === 'ending') return drawEnding(c);
  const live = G.me && G.map && ['play', 'pause', 'over', 'win'].includes(G.state);
  if (!live && !G.attract) { c.fillStyle = '#05070a'; c.fillRect(0, 0, W, H); return; }
  const p = G.me, title = !live;
  const sh = G.shake;
  G.zoomNow = !title && !p.dead ? zoomOf(p) : 1;   // aiming zooms in (js/weapons.js ZOOM)
  const dc = !title && p.dead ? deathCam(p) : null;   // the death scene (js/death.js)
  const cam = dc ? { x: dc.x, y: dc.y, a: dc.a + (sh ? rand(-1, 1) * sh * 0.01 : 0), hz: dc.hz, eye: dc.eye + (p.gz || 0), flash: 0 } : title
    ? { x: G.attract.x, y: G.attract.y, a: G.attract.a, hz: RH / 2, flash: 0 }
    : { x: p.x, y: p.y, a: p.a + (sh ? rand(-1, 1) * sh * 0.015 : 0), zoom: G.zoomNow, eye: (p.viewZ ?? p.gz ?? 0) + EYE, hz: RH / 2 + Math.tan(p.pitch || 0) * FOCAL * G.zoomNow + (Math.sin(p.bob * 2) * 1.6 * p.bobAmt + (sh ? rand(-1, 1) * sh * 5 : 0) - (p.dead ? Math.min(1, p.deadT * 1.5) * 50 : 0)) * VS, flash: G.light };
  buildDrawList();
  View.draw(cam);
  if (dc && Math.abs(dc.roll) > 0.002) {   // tipped over on the floor
    c.save(); c.translate(W / 2, H / 2); c.rotate(dc.roll); const k = 1 + Math.abs(dc.roll) * 0.55; c.scale(k, k);
    c.drawImage(View.canvas(), -W / 2, -H / 2, W, H); c.restore();
  } else c.drawImage(View.canvas(), 0, 0, W, H);
  if (title) { c.fillStyle = 'rgba(4,6,10,0.45)'; c.fillRect(0, 0, W, H); return; }
  // the weapon in your hands: its own 480x270 layer (js/gunart.js draws at that size), shaded by the light you stand in
  if (p.dead) return drawHUD(c, p);   // no weapon in your hands while you're down
  if (SCOPED.has(p.weapon) && p.aimK > 0.6) { drawScope(c, (p.aimK - 0.6) / 0.4); return drawHUD(c, p); }   // looking through the scope
  const gl = gunLayer();
  gl.clearRect(0, 0, 480, 270);
  if (p.car && !p.dead && typeof drawCarView === 'function') { try { drawCarView(gl, { t: G.time, speed: p.car.v, steer: p.car.steer, hp: p.hp / p.maxHp, flash: p.flash, look: p.car.look, hand: !TWO_HANDED.has(p.weapon) }); } catch (e) { /* no dashboard */ } }
  if (p.mount) drawTurretView(gl, p); else drawHands(gl, p);   // on a mounted gun (js/turret.js)
  shadeHands(gl, p);
  c.drawImage(gl.canvas, 0, 0, W, H);
  drawHUD(c, p);
}
function gunLayer() {
  if (!gunLayer.c) { const cv = document.createElement('canvas'); cv.width = 480; cv.height = 270; gunLayer.c = cv.getContext('2d'); }
  return gunLayer.c;
}
// Darker in the dark, a little of the light's colour (red under an emergency light), bright when the gun fires.
function shadeHands(gl, p) {
  const li = lightAt(p.x, p.y);
  if (li < 0) return;
  const M = G.lightMap, r = M[li] / 256, g = M[li + 1] / 256, b = M[li + 2] / 256, lum = (r * 3 + g * 5 + b * 2) / 10;
  const k = 1 - Math.max(p.flash || 0, G.light * 0.8 || 0);
  const dark = clamp(0.95 - lum, 0, 0.55) * k;
  gl.save(); gl.globalCompositeOperation = 'source-atop';
  if (dark > 0.01) { gl.fillStyle = `rgba(0,0,0,${dark.toFixed(3)})`; gl.fillRect(0, 0, 480, 270); }
  const top = Math.max(r, g, b, 0.01), tint = clamp((top - Math.min(r, g, b)) / top, 0, 1) * 0.22 * k;
  if (tint > 0.02) { gl.fillStyle = `rgba(${Math.round(r / top * 255)},${Math.round(g / top * 255)},${Math.round(b / top * 255)},${tint.toFixed(3)})`; gl.fillRect(0, 0, 480, 270); }
  gl.restore();
}

// ---- Levels ----
function resetWorld() {
  Object.assign(G, {
    zombies: [], items: [], decor: [], barrels: [], shots: [], parts: [], fx: [], coins: [], clouds: [], decals: [], toasts: [], tracers: [], holes: [], look: null, broke: 0, dmgNums: [], deathSkip: false, zoomNow: 1, deathFireUp: false, deathDist: 0,
    banner: null, goal: null, headshots: 0, headPop: 0, saidStart: false, saidBoss: false, saidDrive: false, bossDownAt: undefined, flares: [], tip: null, tipQ: [], guideT: 0, kills: 0, killGoal: 0, boss: null, bossAlive: false, secretsFound: 0, secretsTotal: 0, flow: null, flowT: 0,
    shake: 0, light: 0, flashA: 0, zid: 0, allDead: false, drawList: [], zgrid: null, playT: 0, runCoins: 0,
  });
}
function buildWorld(i) {
  resetWorld();
  const L = LEVELS[i];
  G.lv = i; G.level = L;
  const { map, things, start } = loadMap(L);
  G.map = map;
  G.doors = map.door.filter(Boolean);
  G.solid = new Array(map.w * map.h);
  G.waterIds = [0, 1, 2, 3].map(k => texId('water' + k));
  G.waterFrame = G.waterIds[0];
  G.secretsTotal = G.doors.filter(d => d.secret).length;
  // walls that are taller outdoors (building fronts): L.tall = { wall char: height }
  //   or { wall char: [height, texture of the upper floors] }
  G.tallH = new Float32Array(4096).fill(1); G.tallUp = []; G.maxTall = 1;
  if (L.tall) for (const ch in L.tall) {
    if (!L.walls || !own(L.walls, ch)) continue;
    const v = L.tall[ch], hgt = clamp(+(Array.isArray(v) ? v[0] : v) || 1, 1, 4), id = texId(L.walls[ch]);
    if (id >= 4096) continue;
    G.tallH[id] = hgt; G.maxTall = Math.max(G.maxTall, hgt);
    if (Array.isArray(v) && typeof v[1] === 'string') G.tallUp[id] = texId(v[1]);
  }
  return { L, things, start };
}
function startLevel(i) {
  G.firstOn = false;   // set when this level is beaten on this difficulty for the first time (levelDone)
  hideAll();
  const { L, things, start } = buildWorld(i);
  G.attract = null;
  const p = makePlayer(0);
  p.x = start.x; p.y = start.y; p.a = start.a; p.gz = p.viewZ = groundAt(p.x, p.y, p.r);
  p.ammo.bullets = Math.max(p.ammo.bullets, PISTOL_MIN);   // never start a level with an empty pistol
  const wp = WEAPONS[p.weapon];
  if (wp.ammo && !p.ammo[wp.ammo]) p.weapon = 'pistol';
  if (L.vehicle === 'truck') enterTruck(p);   // a driving level (js/vehicle.js)
  G.players = [p]; G.me = p;
  G.levelSnap = JSON.parse(JSON.stringify(save.player));
  placeThings(L, things, start);
  setupProps();
  numberDecor();   // so Wi-Fi friends know which props are broken (js/netgame.js)
  if (isNet() && Net.isHost) NetGame.addFriends();
  buildLights(L);
  G.levelKeys = keyOrder(p);
  G.killGoal = G.zombies.reduce((n, z) => n + brood(z.type), 0);
  setupHorde(L);   // a horde that comes later is counted now (js/turret.js)
  buildFlow();
  G.state = 'play';
  banner(L.name.toUpperCase(), L.sub || '');
  Sound.init(); Sound.play('wave');
  if (!touch.on) lockPointer(G.canvas);
}
// The title screen shows the first level slowly turning round, zombies standing about.
function startAttract() {
  try {
    const { L, things, start } = buildWorld(0);
    G.players = []; G.me = null;
    placeThings(L, things);
    buildLights(L);
    G.attract = { x: start.x, y: start.y, a: start.a };
  } catch (e) { G.map = null; }
}
function levelDone() {
  if (G.state !== 'play') return;
  const p = G.me, i = G.lv;
  G.state = 'win';
  Sound.play('levelup');
  save.player = { owned: p.owned.slice(), had: [...new Set([...(save.player.had || []), ...p.owned])], ammo: Object.assign({}, p.ammo), grenades: p.grenades, coins: p.coins, armor: p.armor, maxHp: p.maxHp, weapon: p.weapon, up: Object.assign({}, p.up) };
  G.firstOn = recordWin(i, save.diff);   // and which difficulty it was beaten on
  const b = save.best[i] || { kills: 0, time: 0, secrets: 0 };
  save.best[i] = { kills: Math.max(b.kills, G.kills), time: b.time ? Math.min(b.time, G.playT) : G.playT, secrets: Math.max(b.secrets, G.secretsFound) };
  writeSave();
  if (isNet() && Net.isHost) NetGame.levelWon(i);
  unlockPointer();
  showWin(false);
}
// Died or quit: you keep the coins you picked up, everything else goes back to how it was at the start.
function keepCoins() {
  if (!G.levelSnap) return;
  save.player = keepGear(G.levelSnap, G.me);
  save.player.coins = G.levelSnap.coins + (G.runCoins || 0);
  writeSave();
}
function pauseGame() {
  if (G.state !== 'play') return;
  if (isNet()) { for (const k in keys) keys[k] = false; mouseDown = false; openNetMenu(); return; }   // Wi-Fi games never pause: a menu, the game goes on
  G.state = 'pause';
  unlockPointer();
  for (const k in keys) keys[k] = false; mouseDown = false;
  show('pause');
  renderPause();
}
function resumeGame() {
  if (G.state !== 'pause') return;
  hideAll();
  G.state = 'play';
  if (!touch.on) lockPointer(G.canvas);
}
// What you keep when a level is lost (you died, restarted or quit; 1.0.3, the owner: "if you're accumulating weapons
// and ammo, you should definitely hold on to those"): every gun you found, and your ammo, grenades and armor as they
// are now, but never less than you started the level with. start = the profile at the level start, p = the player.
function keepGear(start, p) {
  const out = JSON.parse(JSON.stringify(start));
  if (!p || !Array.isArray(p.owned)) return out;
  out.owned = [...new Set([...out.owned, ...p.owned.filter(id => typeof id === 'string' && own(WEAPONS, id))])];
  out.had = [...new Set([...(out.had || []), ...out.owned])];
  for (const k in AMMO) out.ammo[k] = Math.max(out.ammo[k] || 0, Math.min(ammoMax(out, k), (p.ammo && +p.ammo[k]) || 0));
  out.grenades = Math.max(out.grenades || 0, Math.min(nadeMax(out), +p.grenades || 0));
  out.armor = Math.max(out.armor || 0, Math.min(MAX_ARMOR, +p.armor || 0));
  if (out.owned.includes(p.weapon)) out.weapon = p.weapon;
  return out;
}
function showOver() {
  if (G.state !== 'play') return;
  G.state = 'over';
  keepCoins();
  unlockPointer();
  $('overStats').textContent = `${G.kills} zombies beaten. You keep the ${G.runCoins} coins you picked up, and every gun and all the ammo you found.`;
  show('over');
}
// The next level to play: the first one you haven't beaten.
function nextLevel() { for (let i = 0; i < save.unlocked; i++) if (!save.beaten.includes(i)) return i; return save.unlocked - 1; }
// Go to level i: the journey map (with the radio), then the shop (not before the first level), then play.
function goTo(i) {
  startMap(i, () => (i > 0 || save.player.coins > 0 ? showShop(() => startLevel(i)) : startLevel(i)));
}

// ---- Menus (HTML on top of the canvas) ----
const $ = id => document.getElementById(id);
const OVERLAYS = ['title', 'levels', 'shop', 'pause', 'over', 'win', 'howto', 'wifi', 'lobby', 'netmenu'];
function hideAll() { for (const id of OVERLAYS) $(id).classList.remove('show'); }
function show(id) { hideAll(); $(id).classList.add('show'); }
function esc(s) { return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }

function setupMenus() {
  $('verLine').textContent = `PART 3 OF JACOB'S ZOMBIE SURVIVAL  ·  VERSION ${VERSION}`;
  $('playBtn').onclick = () => { Sound.init(); Sound.play('click'); goTo(nextLevel()); };
  $('levelsBtn').onclick = () => { Sound.play('click'); renderLevels(); show('levels'); };
  $('shopBtn').onclick = () => { Sound.play('click'); showShop(() => showTitle()); };
  $('howBtn').onclick = () => { Sound.play('click'); show('howto'); };
  $('howBack').onclick = () => showTitle();
  $('levelsBack').onclick = () => showTitle();
  $('soundBtn').onclick = () => { Sound.init(); Sound.setMuted(!save.muted); renderTitle(); };
  $('resetBtn').onclick = () => {
    const b = $('resetBtn');
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Press again to wipe ALL progress'; setTimeout(() => { b.classList.remove('armed'); b.textContent = 'Reset progress'; }, 3500); return; }
    save = cleanSave({ diff: save.diff, muted: save.muted, sens: save.sens, music: save.music, musicV: 2 }); writeSave();
    b.classList.remove('armed'); b.textContent = 'Reset progress';
    renderTitle();
  };
  document.querySelectorAll('#diffRow button').forEach(btn => btn.onclick = () => { save.diff = btn.dataset.d; writeSave(); renderTitle(); Sound.play('click'); });
  $('resumeBtn').onclick = () => resumeGame();
  $('restartBtn').onclick = () => { keepCoins(); startLevel(G.lv); };
  $('quitBtn').onclick = () => { keepCoins(); showTitle(); };
  $('sens').oninput = e => { save.sens = clamp(+e.target.value, 0.3, 3); writeSave(); };
  $('pauseSound').onclick = () => { Sound.init(); Sound.setMuted(!save.muted); renderPause(); };
  $('aimBtn').onclick = () => { save.aimAuto = !save.aimAuto; writeSave(); renderPause(); Sound.play('click'); };   // AUTO: like the old games, it aims up and down for you (no headshots)
  $('keysBtn').onclick = () => { save.keysOff = !save.keysOff; writeSave(); renderPause(); Sound.play('click'); };
  // MUSIC: ON/OFF in the pause menu and the Wi-Fi menu (each device plays its own; js/audio.js starts and stops it)
  $('musicBtn').onclick = $('nmMusic').onclick = () => { Sound.init(); save.music = !save.music; writeSave(); musicLabels(); Sound.play('click'); };
  musicLabels();
  $('barsBtn').onclick = () => { save.bars = !save.bars; writeSave(); renderPause(); Sound.play('click'); };
  $('guideBtn').onclick = () => { save.guide = !save.guide; writeSave(); renderPause(); Sound.play('click'); };
  $('tipsBtn').onclick = () => { save.tipsOff = !save.tipsOff; if (!save.tipsOff) save.tips = {}; writeSave(); renderPause(); Sound.play('click'); };   // back on = every tip shows again
  $('tryBtn').onclick = () => startLevel(G.lv);
  $('overQuit').onclick = () => (isNet() ? (Net.isHost ? NetGame.toLobby() : leaveWifi()) : showTitle());
  $('winGo').onclick = () => {
    Sound.play('click');
    if (G.winFinal) return isNet() ? NetGame.toLobby() : showTitle();
    if (G.lv >= LEVELS.length - 1) startEnding(); else goTo(G.lv + 1);
  };
  $('winTitle').onclick = () => showTitle();
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { G.shopTab = b.dataset.t; renderShop(); Sound.play('click'); });
  $('shopGo').onclick = () => {
    Sound.play('click');
    if (isNet() && Net.isGuest) { NetGame.ready = !NetGame.ready; NetGame.sendProf(); renderShopNet(true); return; }   // a Wi-Fi friend: READY, the host starts
    const f = G.shopNext; G.shopNext = null; if (f) f(); else showTitle();
  };
  setupNetMenus();
}
function showTitle() {
  G.state = 'title';
  unlockPointer();
  startAttract();
  renderTitle();
  show('title');
}
function renderTitle() {
  const n = nextLevel(), started = save.beaten.length > 0 || save.player.coins > 0;
  $('playBtn').textContent = started ? `PLAY: ${LEVELS[n].name.toUpperCase()}` : 'START THE MISSION';
  document.querySelectorAll('#diffRow button').forEach(b => b.classList.toggle('active', b.dataset.d === save.diff));
  $('soundBtn').textContent = save.muted ? 'SOUND: OFF' : 'SOUND: ON';
  $('titleCoins').textContent = save.player.coins;
}
function renderLevels() {
  diffRow($('lvDiffRow'), () => { renderLevels(); renderTitle(); });
  $('lvTally').innerHTML = DIFF_IDS.map(d => `<span style="color:${DIFF_COLS[d]}">${DIFFS[d].name} ${LEVELS.filter((L, i) => wonOn(i, d)).length}/${LEVELS.length}</span>`).join(' · ');
  $('levelList').innerHTML = LEVELS.map((L, i) => {
    const open = i < save.unlocked, done = save.beaten.includes(i), b = save.best[i];
    const zt = ZTYPES[L.boss];
    return `<button class="lvl${open ? '' : ' locked'}${done ? ' done' : ''}" data-i="${i}" ${open ? '' : 'disabled'}>
      <span class="ln">${i + 1}</span><span class="lt">${esc(L.name)}</span><span class="ls">${open ? esc(L.sub || '') : 'Locked: beat the level before it'}</span>
      ${open && zt ? `<span class="lb">BOSS: ${esc(zt.name)}</span>` : ''}${done ? `<span class="lk">✓ ${b ? b.kills : 0} zombies · ${b ? b.secrets : 0} secrets</span>` : ''}${open ? winBadges(i) : ''}</button>`;
  }).join('') + (save.beaten.includes(LEVELS.length - 1) ? '<div class="theend">THE END: You got the cure!</div>' : '');
  document.querySelectorAll('#levelList .lvl').forEach(b => b.onclick = () => { const i = +b.dataset.i; if (i < save.unlocked) { Sound.play('click'); goTo(i); } });
}
// A level's record: EASY NORMAL HARD INSANE, lit in their colour where it was beaten on that difficulty; the one you
// are about to play on is outlined. Levels beaten before 1.0.2 didn't save the difficulty.
function winBadges(i, d = save.diff) {
  const old = save.beaten.includes(i) && !save.wins[i];
  return `<span class="dbs">${DIFF_IDS.map(k => `<span class="db${wonOn(i, k) ? ' on' : ''}${k === d ? ' cur' : ''}" style="--dc:${DIFF_COLS[k]}">${wonOn(i, k) ? '✓ ' : ''}${DIFFS[k].name}</span>`).join('')}${old ? '<span class="dbold">beaten before difficulties were saved</span>' : ''}</span>`;
}
// The EASY / NORMAL / HARD / INSANE buttons in a row (title screen, levels screen, Wi-Fi lobby).
function diffRow(box, after) {
  if (!box) return;
  if (!box.firstChild) box.innerHTML = DIFF_IDS.map(d => `<button data-d="${d}">${DIFFS[d].name}</button>`).join('');
  box.querySelectorAll('button').forEach(b => {
    b.classList.toggle('active', b.dataset.d === save.diff);
    b.onclick = () => { save.diff = b.dataset.d; writeSave(); Sound.play('click'); after(); };
  });
}
function renderPause() {
  $('sens').value = save.sens;
  $('pauseSound').textContent = save.muted ? 'SOUND: OFF' : 'SOUND: ON';
  const p = G.me;
  const ups = p ? UPGRADES.filter(u => upLevel(p, u.id)).map(u => u.text(upLevel(p, u.id)).replace('Start with ', '')).join(', ') : '';
  $('pauseInfo').textContent = (G.level ? `${G.level.name}  ·  ${G.kills} / ${G.killGoal} zombies  ·  secrets ${G.secretsFound} / ${G.secretsTotal}` : '') + (ups ? `  ·  UPGRADES: ${ups}` : '');
  if (p) $('pauseKeys').innerHTML = ['red', 'blue', 'yellow'].filter(k => p.keys[k]).map(k => `<span class="key" style="background:${KEY_COLS[k]}"></span>`).join('') || '<span class="sub">No keycards yet</span>';
  $('pauseMission').innerHTML = missionHTML();
  $('guideBtn').textContent = save.guide ? 'HELP ARROW: ON' : 'HELP ARROW: OFF';
  $('tipsBtn').textContent = save.tipsOff ? 'TIPS: OFF' : 'TIPS: ON';
  $('aimBtn').textContent = save.aimAuto ? 'AIM UP/DOWN: AUTO' : 'AIM UP/DOWN: YOU';
  $('barsBtn').textContent = save.bars ? 'HEALTH BARS: ON' : 'HEALTH BARS: OFF';
  $('keysBtn').textContent = save.keysOff ? 'KEYS ON SCREEN: OFF' : 'KEYS ON SCREEN: ON';
  musicLabels();
}
function musicLabels() { for (const id of ['musicBtn', 'nmMusic']) $(id).textContent = save.music ? 'MUSIC: ON' : 'MUSIC: OFF'; }
function showWin(final) {
  G.winFinal = final;
  const i = G.lv, L = LEVELS[i];
  $('winHead').textContent = final ? 'THE END' : 'LEVEL CLEAR!';
  const nextL = LEVELS[i + 1];
  $('winSub').textContent = final ? 'You found the cure and saved everyone. Thanks for playing!' : `You escaped ${L.name}!` + (nextL ? ` Next stop: ${nextL.name}.` : ' Now get the cure out!');
  const mins = Math.floor(G.playT / 60), secs = Math.floor(G.playT % 60);
  const dd = playDiff(), dname = (DIFFS[dd] || DIFFS.normal).name;
  if (!final) $('winSub').textContent += G.firstOn ? ` First win on ${dname}!` : ` Beaten on ${dname}.`;
  $('winStats').innerHTML = final ? '<div class="credits">Game by <b>Jacob</b> (age 9), with his Dad<br>Made with Claude Code<br>Part 3 of Jacob\'s Zombie Survival<br><br>THE END... FOR NOW</div>' :
    `<div class="stat"><b>${G.kills} / ${G.killGoal}</b><span>zombies</span></div><div class="stat"><b>${G.secretsFound} / ${G.secretsTotal}</b><span>secrets</span></div><div class="stat"><b>${G.headshots}</b><span>headshots</span></div><div class="stat"><b>${G.runCoins}</b><span>coins found</span></div><div class="stat"><b>${mins}:${String(secs).padStart(2, '0')}</b><span>time</span></div><div class="stat"><b style="color:${DIFF_COLS[dd] || '#fff'}">${dname}</b><span>difficulty</span></div>`;
  $('winGo').textContent = final ? 'BACK TO THE TITLE' : i >= LEVELS.length - 1 ? 'GET TO THE HELICOPTER!' : 'ON TO THE NEXT PLACE ▶';
  $('winTitle').style.display = final || isNet() ? 'none' : '';
  if (isNet()) {   // a Wi-Fi game: the host goes on, friends wait for them
    $('winGo').style.display = Net.isGuest ? 'none' : '';
    if (Net.isGuest) $('winSub').textContent += ' Waiting for the host...';
    else if (final) $('winGo').textContent = 'BACK TO THE LOBBY';
  } else $('winGo').style.display = '';
  show('win');
}

// ---- The shop ----
// Buying and selling (the owner asked for a sell button: "exchange gear without costing a lot of coins").
// Guns and the health upgrades sell back for what they cost, so you can swap them freely. A gun's starting ammo comes
// only the first time you get it (`had`), so buying and selling again can't make ammo. Ammo and grenades sell back
// for half price (you also find them for free); armor gets used up, so it can't be sold. Starter weapons can't be sold.
const GEAR = [
  { id: 'bullets', name: 'Bullets x50', note: 'Pistol, SMG, rifle, minigun', price: 25, icon: 'bullets', ammo: 'bullets', n: 50 },
  { id: 'shells', name: 'Shells x12', note: 'Shotguns', price: 25, icon: 'shells', ammo: 'shells', n: 12 },
  { id: 'fuel', name: 'Fuel x80', note: 'Flamethrower', price: 40, icon: 'fuel', ammo: 'fuel', n: 80 },
  { id: 'rockets', name: 'Rockets x6', note: 'Rocket launcher', price: 60, icon: 'rockets', ammo: 'rockets', n: 6 },
  { id: 'cells', name: 'Cells x30', note: 'Laser cannon', price: 60, icon: 'cells', ammo: 'cells', n: 30 },
  { id: 'nades', name: 'Grenades x3', note: 'Press G to throw', price: 40, icon: 'grenades', nades: 3 },
  { id: 'armor', name: 'Armor vest', note: 'Full armor (100) right now. It wears out as it protects you', price: 50, icon: 'armor' },
];
// Upgrades that last the whole game (v0.10, the owner: "make sure the player has some way to increase levels as time
// goes on in the game"): each has levels, bought one at a time; the top level sells back for what it cost, so you can
// change your mind. Health Boost and Mega Health (v0.5) became Max Health levels 2 and 4. About 3,900 coins for all
// of them (and 80 for the Zombie Sensor, 1.0.4): a player who follows the arrow earns ~2,500 in the whole game, one who explores much more (and guns cost
// coins too), so there's always something to save up for.
const UPGRADES = [
  { id: 'hp', name: 'Max Health', icon: 'medkit', prices: [120, 250, 400, 600], text: l => `${100 + 25 * l} health`, note: 'You start every level with this much health' },
  { id: 'plate', name: 'Armor Plating', icon: 'armor', prices: [100, 200, 350, 500], text: l => (l ? `Start with ${25 * l} armor` : 'No armor at the start'), note: 'You start every level with at least this much armor' },
  { id: 'dmg', name: 'Damage', icon: 'ex1', prices: [150, 300, 500], text: l => (l ? `+${10 * l}% damage` : 'Normal damage'), note: 'Every weapon hits harder, even fists and rockets' },
  { id: 'bag', name: 'Ammo Bag', icon: 'bullets', prices: [120, 300], text: l => (l ? `${100 + 25 * l}% ammo, ${GRENADE.max + 3 * l} grenades` : 'Normal amounts'), note: 'Carry more ammo of every kind and more grenades' },
  // 1.0.4, the owner: "an upgraded sensor... when you get to like level 3, and it shouldn't cost that much, but when you
  // have that sensor, you can really detect everything around you" (drawn by js/hud.js). from = the level (by its
  // place in LEVELS) you must have reached before it's for sale.
  { id: 'sensor', name: 'Zombie Sensor', icon: 'sensor', prices: [80], from: 2, text: l => (l ? 'Sensor on your map' : 'No sensor'), note: 'Your map shows everything near you, even through walls: zombies (asleep too), keycards, health, ammo, guns, things to search, secret walls' },
];
const upOpen = u => !u.from || save.unlocked > u.from;   // reached that level yet?
const upgradeAffordable = P => UPGRADES.some(u => upOpen(u) && upLevel(P, u.id) < u.prices.length && P.coins >= u.prices[upLevel(P, u.id)]);
// Can you buy it now? ('' = yes, else why not)
function gearBlock(P, g) {
  if (g.ammo) return P.ammo[g.ammo] >= ammoMax(P, g.ammo) ? 'FULL' : '';
  if (g.nades) return P.grenades >= nadeMax(P) ? 'FULL' : '';
  return P.armor >= MAX_ARMOR ? 'FULL' : '';
}
// What you'd get for selling it: { n (how many go), coins } or null.
function gearSell(P, g) {
  if (g.ammo) { const n = Math.min(g.n, P.ammo[g.ammo]), coins = Math.floor(g.price / 2 * n / g.n); return coins > 0 ? { n, coins } : null; }
  if (g.nades) { const n = Math.min(g.nades, P.grenades), coins = Math.floor(g.price / 2 * n / g.nades); return coins > 0 ? { n, coins } : null; }
  return null;
}
function shopMsg(msg) { $('shopMsg').textContent = msg; }
function showShop(next) {
  G.state = 'shop'; G.shopNext = next; G.shopTab = G.shopTab || 'guns';
  unlockPointer();
  shopMsg(upgradeAffordable(save.player) ? 'New: ARMOR AND UPGRADES makes you stronger for the whole game (more health, armor, damage, ammo).' : 'Buy what you need. Changed your mind? Sell it back: guns and upgrades give all their coins back.');
  renderShop();
  show('shop');
}
function renderShop() {
  const P = save.player;
  if (isNet() && Net.isGuest) NetGame.sendProf();
  $('shopCoins').textContent = P.coins;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.t === G.shopTab));
  const grid = $('shopGrid');
  if (G.shopTab === 'guns') {
    const maxD = 170;
    grid.innerHTML = WEAPON_ORDER.map(id => {
      const wp = WEAPONS[id], owned = P.owned.includes(id), starter = STARTER.includes(id), dps = (wp.dmg * (wp.pellets || 1)) / wp.cd;
      const ammo = wp.ammo ? AMMO[wp.ammo].name.toLowerCase() : 'melee: never runs out';
      const btn = !owned ? `<button class="btn small gold" data-buy="${id}" ${P.coins < wp.price ? 'disabled' : ''}>BUY ${wp.price}</button>`
        : starter ? '<button class="btn small alt" disabled>ALWAYS YOURS</button>'
        : `<button class="btn small sell" data-sell="${id}">SELL +${wp.price}</button>`;
      return `<div class="card${owned ? ' owned' : ''}"><canvas class="gi" data-id="${id}" width="320" height="140"></canvas>
        <div class="cn">${esc(wp.name)}</div><div class="cs">${ammo}</div>${wp.special ? `<div class="cs special">★ ${esc(wp.special)}</div>` : ''}<div class="cs have">${owned ? '✓ You have it' : ''}</div>
        <div class="bars"><i>Damage</i><b><u style="width:${Math.min(100, Math.sqrt(wp.dmg * (wp.pellets || 1) / maxD) * 100)}%"></u></b><i>Speed</i><b><u style="width:${Math.min(100, Math.sqrt(dps / 400) * 100)}%"></u></b></div>
        ${btn}</div>`;
    }).join('');
  } else if (G.shopTab === 'gear') {
    grid.innerHTML = GEAR.filter(g => g.id !== 'armor').map(g => gearCard(P, g)).join('');
  } else {   // ARMOR AND UPGRADES
    grid.innerHTML = gearCard(P, GEAR.find(g => g.id === 'armor')) + UPGRADES.map(u => {
      const l = upLevel(P, u.id), max = u.prices.length, top = l >= max, price = top ? 0 : u.prices[l];
      const pips = u.prices.map((_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
      const buy = top ? `<button class="btn small alt" disabled>${max > 1 ? 'MAXED OUT' : 'YOU HAVE IT'}</button>`
        : !upOpen(u) ? `<button class="btn small alt" disabled>LEVEL ${u.from + 1}</button>`
        : `<button class="btn small gold" data-up="${u.id}" ${P.coins < price ? 'disabled' : ''}>BUY ${price}</button>`;
      const sell = `<button class="btn small sell" data-usell="${u.id}" ${l ? '' : 'disabled'}>${l ? `SELL +${u.prices[l - 1]}` : 'SELL'}</button>`;
      return `<div class="card up${l ? ' owned' : ''}"><canvas class="si" data-spr="${u.icon}" width="160" height="110"></canvas>
        <div class="cn">${esc(u.name)}</div><div class="pips">${pips}</div><div class="cs have">${l ? '✓ ' : ''}${esc(u.text(l))}</div>
        <div class="cs">${top ? (max > 1 ? 'The best there is!' : '') : !upOpen(u) ? `For sale once you reach level ${u.from + 1}: ${esc(LEVELS[u.from].name)}` : 'Next: ' + esc(u.text(l + 1))}</div><div class="cs">${esc(u.note)}</div>
        <div class="btns">${buy}${sell}</div></div>`;
    }).join('');
  }
  document.querySelector('.tabs button[data-t="up"]').classList.toggle('glow', G.shopTab !== 'up' && upgradeAffordable(P));
  grid.querySelectorAll('canvas.gi').forEach(cv => { const c = cv.getContext('2d'); if (typeof drawGunIcon === 'function') drawGunIcon(c, cv.dataset.id, 10, 10, 300, 120); });
  grid.querySelectorAll('canvas.si').forEach(cv => {
    const c = cv.getContext('2d'), pic = sprPic(cv.dataset.spr), pc = picCanvas(pic);
    const k = Math.min(140 / pic.w, 90 / pic.h); c.imageSmoothingEnabled = false;
    c.drawImage(pc, (160 - pic.w * k) / 2, (110 - pic.h * k) / 2, pic.w * k, pic.h * k);
  });
  grid.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => buyWeapon(b.dataset.buy));
  grid.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => sellWeapon(b.dataset.sell));
  grid.querySelectorAll('[data-gear]').forEach(b => b.onclick = () => buyGear(b.dataset.gear));
  grid.querySelectorAll('[data-gsell]').forEach(b => b.onclick = () => sellGear(b.dataset.gsell));
  grid.querySelectorAll('[data-up]').forEach(b => b.onclick = () => buyUpgrade(b.dataset.up));
  grid.querySelectorAll('[data-usell]').forEach(b => b.onclick = () => sellUpgrade(b.dataset.usell));
}
// A card for ammo, grenades or the armor vest.
function gearCard(P, g) {
  const block = gearBlock(P, g), sell = gearSell(P, g);
  let n = '';
  if (g.ammo) n = `You have ${P.ammo[g.ammo]} / ${ammoMax(P, g.ammo)}`;
  if (g.nades) n = `You have ${P.grenades} / ${nadeMax(P)}`;
  if (g.id === 'armor') n = `You have ${P.armor} / ${MAX_ARMOR}`;
  const buy = `<button class="btn small ${block ? 'alt' : 'gold'}" data-gear="${g.id}" ${block || P.coins < g.price ? 'disabled' : ''}>${block || `BUY ${g.price}`}</button>`;
  const sellBtn = g.id === 'armor' ? '' : `<button class="btn small sell" data-gsell="${g.id}" ${sell ? '' : 'disabled'}>${sell ? `SELL +${sell.coins}` : 'SELL'}</button>`;
  return `<div class="card"><canvas class="si" data-spr="${g.icon}" width="160" height="110"></canvas>
    <div class="cn">${esc(g.name)}</div><div class="cs">${esc(g.note)}</div><div class="cs have">${esc(n)}</div>
    <div class="btns">${buy}${sellBtn}</div></div>`;
}
function buyUpgrade(id) {
  const P = save.player, u = UPGRADES.find(x => x.id === id), l = upLevel(P, id);
  if (!u || !upOpen(u) || l >= u.prices.length || P.coins < u.prices[l]) return Sound.play('nope');
  P.coins -= u.prices[l]; P.up[id] = l + 1;
  if (id === 'hp') P.maxHp = 100 + 25 * P.up.hp;
  if (id === 'plate') P.armor = Math.max(P.armor, 25 * P.up.plate);
  shopMsg(id === 'sensor' ? 'ZOMBIE SENSOR! Your map now shows everything near you, even through walls.' : `${u.name} level ${l + 1}: ${u.text(l + 1)}!`);
  writeSave(); Sound.play('levelup'); renderShop();
}
function sellUpgrade(id) {
  const P = save.player, u = UPGRADES.find(x => x.id === id), l = upLevel(P, id);
  if (!u || l <= 0) return Sound.play('nope');
  P.up[id] = l - 1; P.coins += u.prices[l - 1];
  if (id === 'hp') P.maxHp = 100 + 25 * P.up.hp;
  if (id === 'bag') { for (const k in AMMO) P.ammo[k] = Math.min(P.ammo[k], ammoMax(P, k)); P.grenades = Math.min(P.grenades, nadeMax(P)); }
  shopMsg(`You sold ${u.name}${u.prices.length > 1 ? ' level ' + l : ''}: +${u.prices[l - 1]} coins.`);
  writeSave(); Sound.play('coin'); renderShop();
}
function buyWeapon(id) {
  const P = save.player, wp = own(WEAPONS, id) ? WEAPONS[id] : null;
  if (!wp || P.owned.includes(id) || P.coins < wp.price) return Sound.play('nope');
  P.coins -= wp.price; P.owned.push(id); P.weapon = id;
  const first = !P.had.includes(id);
  if (first) { P.had.push(id); if (wp.ammo) P.ammo[wp.ammo] = Math.min(ammoMax(P, wp.ammo), P.ammo[wp.ammo] + AMMO[wp.ammo].give); }
  shopMsg(`You bought the ${wp.name}${first && wp.ammo ? ` (with ${AMMO[wp.ammo].give} ${AMMO[wp.ammo].name.toLowerCase()})` : ''}.` + (wp.special ? ` ${wp.special.split(':')[0]}!` : ''));
  writeSave(); Sound.play('buy'); renderShop();
}
function sellWeapon(id) {
  const P = save.player, wp = own(WEAPONS, id) ? WEAPONS[id] : null;
  if (!wp || !P.owned.includes(id) || STARTER.includes(id)) return Sound.play('nope');
  P.owned = P.owned.filter(o => o !== id);
  P.coins += wp.price;
  if (P.weapon === id) P.weapon = 'pistol';
  shopMsg(`You sold the ${wp.name}: +${wp.price} coins. Your ammo stays with you.`);
  writeSave(); Sound.play('coin'); renderShop();
}
function buyGear(gid) {
  const P = save.player, g = GEAR.find(x => x.id === gid);
  if (!g || P.coins < g.price || gearBlock(P, g)) return Sound.play('nope');
  if (g.ammo) P.ammo[g.ammo] = Math.min(ammoMax(P, g.ammo), P.ammo[g.ammo] + g.n);
  else if (g.nades) P.grenades = Math.min(nadeMax(P), P.grenades + g.nades);
  else P.armor = MAX_ARMOR;
  P.coins -= g.price;
  shopMsg(`You bought ${g.name}.`);
  writeSave(); Sound.play('buy'); renderShop();
}
function sellGear(gid) {
  const P = save.player, g = GEAR.find(x => x.id === gid), sell = g && gearSell(P, g);
  if (!sell) return Sound.play('nope');
  if (g.ammo) P.ammo[g.ammo] -= sell.n;
  else if (g.nades) P.grenades -= sell.n;
  P.coins += sell.coins;
  shopMsg(`You sold ${sell.n} ${g.ammo ? AMMO[g.ammo].name.toLowerCase() : 'grenades'}: +${sell.coins} coins.`);
  writeSave(); Sound.play('coin'); renderShop();
}

// ---- The public web page: put it on a phone's home screen, play with no internet ----
// Only on the GitHub Pages site (https, a real website name, not inside a frame like the Claude Artifact): it adds
// the app manifest and icons and starts sw.js, which keeps a copy of the game for playing offline. A double-clicked
// copy, this computer's test server and the Artifact never do this.
function onPublicWebsite() {
  const h = location.hostname;
  if (!h || h === 'localhost' || /\.(local|localhost|lan|home|internal|test)$/.test(h)) return false;
  return !(/^[\d.]+$/.test(h) || h.includes(':'));   // an IP address is a home network or this computer
}
function setupApp() {
  if (location.protocol !== 'https:' || !onPublicWebsite() || window.top !== window || !('serviceWorker' in navigator)) return;
  const add = (tag, attrs) => document.head.appendChild(Object.assign(document.createElement(tag), attrs));
  add('link', { rel: 'manifest', href: 'manifest.webmanifest' });
  add('link', { rel: 'icon', href: 'icons/icon-32.png', type: 'image/png' });
  add('link', { rel: 'apple-touch-icon', href: 'icons/apple-touch-icon.png' });
  add('meta', { name: 'apple-mobile-web-app-title', content: 'Zombie Outbreak' });
  add('meta', { name: 'theme-color', content: '#05070a' });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

window.addEventListener('load', () => { try { setupApp(); } catch (e) { /* the game works without it */ } boot(); });
