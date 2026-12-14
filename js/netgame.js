'use strict';
// Wi-Fi co-op (v0.8, the owner: "home Wi-Fi, like 1 and 2"): up to 4 friends, each on their own computer, tablet or
// phone, on the same home Wi-Fi. The connection is js/net.js and tools/share_server.py (ported from Part 1).
//
// The host's computer runs the real game: zombies, damage, pickups, doors, the boss. Each friend's own device moves
// and turns their player and animates their own gun straight away (so it feels like playing alone), and sends where
// they are, where they look and which buttons they press about 30 times a second. The host checks the moves (walls
// and doors stop them, no faster than sprinting) and sends everyone a "snapshot" 25 times a second: players,
// zombies, shots, doors, items, plus the effects, sounds and messages since the last one.
//
// Each player keeps their own coins, guns and ammo on their own device: a friend sends theirs when they join (taken
// once per seat, and again only in the shop between levels, never during a level), the host keeps the score during a
// level, and the friend saves what they earned. In the driving level the host drives and friends ride in the back.
//
// Everything a host sends is checked on the friend's device before it is used (see "Checking" at the end): every
// number is made a real number within limits, every name must be a known one, every list has a cap, and nothing from
// a snapshot ever goes into the page as HTML.

const NET_RESPAWN = 6;          // seconds before a knocked-out friend comes back next to a teammate
const NET_SEND = 0.04;          // snapshot every 40 ms in a level (200 ms in the menus)
const NET_IN = 1 / 30;          // a friend sends their moves 30 times a second
const NET_ACTS = new Set(['nade', 'next', 'prev', 'use', 'punch', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7', 'slot8', 'slot9', 'slot10']);
const Z_STATES = ['idle', 'chase', 'dead', 'hang', 'drop'];
const NET_STATES = new Set(['lobby', 'play', 'win', 'over', 'map', 'shop', 'ending']);
const TAKEN_OVER = 'Another window on this computer started hosting, so this window stopped. Use the newest window (only one window can host).';
const plainName = v => (typeof v === 'string' ? v : '');   // an array like ["minigun"] would still find "minigun" in a table
// A friend's coins, guns and ammo, checked exactly like a save from this browser (cleanSave in js/game.js).
const cleanProfile = p => cleanSave({ lvv: LEVEL_LAYOUT, player: p && typeof p === 'object' ? p : {} }).player;
const profileOf = p => ({ owned: p.owned.slice(), had: [...new Set([...(p.had || []), ...p.owned])], ammo: Object.assign({}, p.ammo), grenades: p.grenades, coins: p.coins, armor: p.armor, maxHp: p.maxHp, weapon: p.weapon, up: Object.assign({}, p.up) });
const isNet = () => typeof Net !== 'undefined' && Net.active;

const NetGame = {
  slots: {},     // host: id -> { id, prof, seen, ready, helloed, won: [], wonD: [] }
  hostDiff: 'normal',   // friend: the difficulty the host plays on (snapshot df)
  seq: 0, sendT: 0, keyT: 0, rec: null,
  // friend's side
  lastN: 0, inT: 0, hbT: 0, acts: [], fireLatch: false, tp: -1, lobby: [], ready: false, menu: false, built: -1,

  // ---------------------------------------------------------------- hosting
  async host() {
    await Net.host();
    Net.onMessage = (m, from) => this.hostMessage(m, from);
    this.slots = { 0: { id: 0, prof: save.player, ready: true, won: [], wonD: [] } };
    this.seq = Math.floor(Math.random() * 1000) * 10000;   // friends who were in an older game see the numbers jump
    startHostTicker();
    this.toLobby();
  },
  toLobby() {
    hideAll(); unlockPointer();
    G.state = 'lobby'; G.players = []; G.me = null;
    for (const s of this.guestSlots()) s.ready = false;
    renderLobby(); show('lobby');
  },
  guestSlots() { return Object.values(this.slots).filter(s => s.id !== 0); },
  addSlot(id) {
    if (!this.slots[id]) this.slots[id] = { id, prof: newPlayerSave(), seen: performance.now(), ready: false, won: [], wonD: [] };
    return this.slots[id];
  },
  // A friend's player in the level, next to the host (startLevel) or next to a teammate (joining in the middle).
  makeFriend(s, near) {
    const p = makePlayer(s.id, s.prof);
    Object.assign(p, { remote: true, inp: { fwd: 0, side: 0, turn: 0, look: 0, lookY: 0, pitch: 0, fire: false, run: false }, acts: [], tp: 1, walkT: 0 });
    p.ammo.bullets = Math.max(p.ammo.bullets, PISTOL_MIN);
    const wp = WEAPONS[p.weapon]; if (wp.ammo && !p.ammo[wp.ammo]) p.weapon = 'pistol';
    for (const k in near.keys) p.keys[k] = near.keys[k];   // keycards are the team's
    placeNear(p, near);
    if (G.level.vehicle === 'truck') { p.ride = true; if (WEAPONS[p.weapon].melee) p.weapon = 'pistol'; }
    return p;
  },
  // Host, from startLevel: everyone in the game gets a player.
  addFriends() {
    const me = G.me;
    for (const s of this.guestSlots().sort((a, b) => a.id - b.id)) { s.levelProf = JSON.parse(JSON.stringify(s.prof)); G.players.push(this.makeFriend(s, me)); }
  },
  addMidGame(s) {
    if (G.state !== 'play' || G.players.some(p => p.id === s.id)) return;
    const buddy = G.players.find(p => !p.dead) || G.me;
    if (!buddy) return;
    s.levelProf = JSON.parse(JSON.stringify(s.prof));
    G.players.push(this.makeFriend(s, buddy)); G.players.sort((a, b) => a.id - b.id);
    this.say(-1, 'toast', [`PLAYER ${s.id + 1} JOINED!`, PLAYER_COLS[s.id]]);
  },
  removeGuest(id) {
    delete this.slots[id];
    const p = G.players.find(q => q.id === id);
    if (p) { G.players = G.players.filter(q => q !== p); toast(`PLAYER ${id + 1} LEFT THE GAME`, '#9aa4b8'); }
    if (G.state === 'lobby') renderLobby();
    if (G.state === 'shop') renderShopNet();
  },
  hostMessage(m, from) {
    if (!m || typeof m !== 'object') return;
    if (from === 'server') {
      if (m.t === 'joined' && Number.isInteger(m.id)) { this.addSlot(m.id).seen = performance.now(); if (G.state === 'lobby') renderLobby(); }
      else if (m.t === 'left' && Number.isInteger(m.id)) this.removeGuest(m.id);
      else if (m.t === 'codeLocked') toast('TOO MANY WRONG CODES: PRESS HOST A GAME AGAIN FOR A NEW CODE', '#ff9a3a');   // share_server.py WRONG_CODE_BUDGET
      else if (m.t === 'replaced') leaveWifi(TAKEN_OVER);
      return;
    }
    if (!Number.isInteger(from) || from < 1 || from > 3) return;
    const s = this.addSlot(from);
    s.seen = performance.now();
    const p = G.players.find(q => q.id === from);
    switch (m.t) {
      case 'hello':
        // A friend's coins and guns are taken once, when they arrive. A second hello (a reconnect, or sent on
        // purpose) must never refill health, armor, ammo or grenades in the middle of a level.
        if (!s.helloed) { s.helloed = true; s.prof = cleanProfile(m.prof); }
        if (!p) this.addMidGame(s);
        if (G.state === 'lobby') renderLobby();
        break;
      case 'prof':   // shopping between levels, on their own device
        if (['shop', 'lobby', 'map', 'win'].includes(G.state)) { s.prof = cleanProfile(m.prof); s.ready = !!m.ready; if (G.state === 'shop') renderShopNet(); if (G.state === 'lobby') renderLobby(); }
        break;
      case 'in': {
        if (!p) break;
        const M = G.map;
        if (!p.ride && Number.isFinite(+m.x) && Number.isFinite(+m.y)) p.goal = { x: nNum(m.x, 0, M.w), y: nNum(m.y, 0, M.h) };
        if (Number.isFinite(+m.a)) p.a = ((nNum(m.a, -100, 100) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        p.pitch = nNum(m.pt, -PITCH_MAX, PITCH_MAX);
        p.inp.fire = !!m.f; p.inp.run = !!m.r; p.inp.aim = !!m.z; p.aimAuto = !!m.aa; p.coarseAim = !!m.ca; p.menu = !!m.mn;
        p.pushA = Number.isFinite(+m.ma) && m.ma !== null ? nNum(m.ma, -10, 10) : null;   // pushing that way (into a door)
        for (const a of nList(m.acts, 8, false)) if (typeof a === 'string' && NET_ACTS.has(a) && p.acts.length < 16) p.acts.push(a);
        break;
      }
    }
  },
  // Host, every frame (also while the window is hidden, from the ticker).
  hostTick(dt) {
    Net.maintain(dt, () => {   // our connection came back with the same code: everyone rejoins
      for (const s of this.guestSlots()) delete this.slots[s.id];
      G.players = G.players.filter(p => !p.remote);
      if (G.state === 'lobby') renderLobby();
    }, () => leaveWifi(TAKEN_OVER));
    const now = performance.now();
    for (const s of this.guestSlots()) if (now - s.seen > 25000) this.removeGuest(s.id);   // friends say hello every second
    if (G.state === 'play') this.respawns(dt);
    if (!this.guestSlots().length) { this.take(); return; }
    this.sendT -= dt;
    if (this.sendT > 0 || Net.inflight > 2) return;   // the network is busy: wait instead of skipping (no lost effects)
    this.sendT = G.state === 'play' ? NET_SEND : 0.2;
    Net.send(this.snapshot());
  },
  // Knocked out: back next to a teammate after NET_RESPAWN seconds. Everyone down: the level starts again.
  respawns(dt) {
    const alive = G.players.filter(p => !p.dead);
    if (!alive.length) { if (!G.allDownT) G.allDownT = G.time; if (G.time - G.allDownT > 2.2) netAllDown(); return; }
    G.allDownT = 0;
    for (const p of G.players) {
      if (!p.dead || p.deadT < NET_RESPAWN) continue;
      const buddy = alive.find(q => q.car) || alive[0];
      Object.assign(p, { dead: false, deadT: 0, hp: Math.ceil(p.maxHp * 0.6), hurtT: 0, search: null, kx: 0, ky: 0, tp: (p.tp || 0) + 1 });
      if (!p.car) placeNear(p, buddy);
      if (p === G.me) toast("YOU'RE BACK!", '#7CFC4A');
      else this.say(p.id, 'toast', ["YOU'RE BACK!", '#7CFC4A']);
      Sound.play('heal', p);
    }
  },

  // ---------------------------------------------------------------- what the host sends
  // Effects, sounds and messages are collected as they happen (the wrappers at the end of this file).
  record() { if (!this.rec) this.rec = { au: [], zv: [], ev: [], nl: [] }; return this.rec; },
  take() { const r = this.rec; this.rec = null; return r || { au: [], zv: [], ev: [], nl: [] }; },
  say(target, name, args) { const r = this.record(); if (r.ev.length < 60) r.ev.push([target, name, ...args]); },
  snapshot() {
    const r = this.take(), n = ++this.seq, full = n % 25 === 0;
    const s = { t: 's', n, st: G.state, lv: G.lv, au: r.au, zv: r.zv, ev: r.ev };
    if (G.state === 'map') s.mp = [r2(G.mapT), G.mapTo, G.mapLine || 0, r1(G.mapChar || 0), G.mapDone ? 1 : 0];
    if (G.state === 'lobby') s.lb = Object.values(this.slots).map(sl => [sl.id, sl.prof.coins]);
    if (G.state === 'shop') s.rd = this.guestSlots().filter(sl => sl.ready).map(sl => sl.id);
    s.won = Object.fromEntries(this.guestSlots().filter(sl => sl.won.length).map(sl => [sl.id, sl.won]));
    s.wd = Object.fromEntries(this.guestSlots().filter(sl => sl.wonD.length).map(sl => [sl.id, sl.wonD]));   // [level, difficulty] (1.0.2)
    s.df = DIFF_IDS.indexOf(save.diff);   // the host's difficulty
    if (!G.map || !['play', 'win', 'over'].includes(G.state)) return s;
    s.g = [G.kills, G.killGoal, r2(G.playT), G.bossAlive ? 1 : 0, G.boss && G.boss.state !== 'dead' ? G.boss.id : 0, G.secretsFound, G.headshots || 0, G.bossDownAt === undefined ? -1 : r1(G.bossDownAt)];
    s.ky = ['red', 'blue', 'yellow'].filter(k => G.players.some(p => p.keys[k]));
    s.pl = G.players.map(p => [p.id, r2(p.x), r2(p.y), r3(p.a), r2(p.pitch), Math.ceil(p.hp), p.maxHp, Math.ceil(p.armor), p.dead ? 1 : 0, r1(p.deadT),
      WEAPON_ORDER.indexOf(p.weapon), r2(p.kick), r2(p.flash), r2(p.swing), r2(p.throwT), r2(p.switchT), r2(p.bobAmt), p.coins, p.grenades,
      Object.keys(AMMO).map(k => p.ammo[k] | 0), WEAPON_ORDER.reduce((m, id, i) => m | (p.owned.includes(id) ? 1 << i : 0), 0),
      r2(p.hurtT), r2(p.hitFrom || 0), r2(p.hitT), p.tp || 0, p.car ? [r3(p.car.a), r2(p.car.v), r2(p.car.steer), r2(p.car.look)] : 0, p.ride ? 1 : 0,
      p.search ? r2(p.search.t / SEARCH_TIME) : -1, [r2(p.hm || 0), p.hk ? 1 : 0, p.hh ? 1 : 0, p.hpop || 0], r2(p.spinV || 0),
      (p.inp ? p.inp.fire : INP.fire) && !p.dead ? 1 : 0, r2(p.kx), r2(p.ky), r2(p.vx), r2(p.vy),
      p.mount ? [p.mount.i, r2(p.mount.heat), p.mount.over ? 1 : 0] : 0]);   // 35: on a mounted gun (js/turret.js)
    for (const p of G.players) p.hm = Math.max(0, (p.hm || 0) - 0.05);
    // zombies: only the ones that changed (all of them once a second)
    const zs = [];
    for (const z of G.zombies) {
      const row = [z.id, ZTYPE_IDS.indexOf(z.type), z.skin || '', r2(z.x), r2(z.y), r2(z.z), Math.max(0, Z_STATES.indexOf(z.state)), r1(z.step), r2(z.atkT), r2(z.hurtT), r2(z.spec || 0), r2(z.fuse || 0),
        r2(z.flash), r1(z.deadT), z.gone ? 1 : 0, z.T.shield ? r2(clamp(z.shield / (z.T.shield || 1), 0, 1)) : 1, r2(z.danceT || 0), r2(clamp(z.hp / z.maxHp, 0, 1)), z.burn > 0 ? 1 : 0, z.feed && z.feed.at ? 1 : 0,
        z.holes ? z.holes.length : 0, z.fallA > -9 ? r2(z.fallA) : 9];   // 20: bullet holes, 21: which way it falls (9 = none)
      const sig = row.join(',');
      if (full || z.sig !== sig) { z.sig = sig; zs.push(row); }
    }
    s.zs = zs; if (full) s.zf = 1;
    s.sh = G.shots.map(q => [SHOT_IDS.indexOf(q.kind), r2(q.x), r2(q.y), r2(q.z), r2(q.vx), r2(q.vy), r2(q.vz), r2(q.t || 0), q.enemy ? 1 : 0]).filter(a => a[0] >= 0);
    s.co = G.coins.map(c => [r2(c.x), r2(c.y), r2(c.z)]);
    s.fl = (G.flares || []).map(f => [r2(f.x), r2(f.y), r1(f.t)]);
    s.dr = G.doors.map(d => r2(d.open));
    s.ba = G.barrels.map(b => (b.gone ? 1 : 0) + (b.flash > 0.5 ? 2 : 0));
    // things that change now and then: items on the ground, broken and searched props, secret walls found
    const itemKey = G.items.length + ':' + G.items.reduce((m, it) => m + (it.u || 0), 0), decoKey = G.decor.length + ':' + G.decor.filter(d => d.searched).length;
    if (full || itemKey !== this.itemKey || decoKey !== this.decoKey) {
      this.itemKey = itemKey; this.decoKey = decoKey;
      s.it = G.items.map(it => { if (!it.u) it.u = ++this.uid || (this.uid = 1); const I = it.I || {}; return [it.u, it.wpn ? 1 : it.ch ? 0 : I.armor ? 2 : 3, it.wpn || it.ch || I.ammo || '', r2(it.x), r2(it.y), it.n || I.armor || 0]; });
      const here = new Set(G.decor.map(d => d.n));
      s.dc = [G.baseDecor.filter(d => !here.has(d.n)).map(d => d.n), G.decor.filter(d => d.searched).map(d => d.n), G.doors.map((d, i) => (d.found ? i : -1)).filter(i => i >= 0)];
    }
    // new things since the last snapshot: particles, effects, tracers, bullet holes, goo
    s.np = take(G.parts, q => [r2(q.x), r2(q.y), r2(q.z), r2(q.vx), r2(q.vy), r2(q.vz), r3(q.size), q.col >>> 0, r2(q.grav), q.glow ? 1 : 0, r2(q.life)], 400);
    s.nf = take(G.fx, f => [r2(f.x), r2(f.y), r2(f.z), f.pic, r2(f.life), r2(f.size), (f.bright ? 1 : 0) + (f.tint ? 2 : 0), f.anim || 0, r2(f.t)], 120);
    s.nt = take(G.tracers, q => [r2(q.sx), r2(q.sy), r2(q.sz), r2(q.ex), r2(q.ey), r2(q.ez), q.pellet ? 1 : 0], 80);
    s.nh = take(G.holes, h => [r3(h.x), r3(h.y), r3(h.z)], 60);
    s.nd = take(G.decals, d => [r2(d.x), r2(d.y), r2(d.size)], 30);
    s.nl = r.nl;
    if (G.state !== 'play') s.end = this.endInfo();
    if (G.state === 'win') s.wf = G.winFinal ? 1 : 0;
    return s;
  },
  endInfo() { return [G.kills, G.killGoal, G.secretsFound, G.secretsTotal, G.headshots || 0, r1(G.playT)]; },
  // Host: a level was beaten (levelDone) or lost with everyone down (netAllDown).
  levelWon(i) {
    for (const p of G.players) {
      const s = this.slots[p.id];
      if (!s || s.id === 0) continue;
      s.prof = cleanProfile(profileOf(p));
      if (!s.won.includes(i)) s.won.push(i);   // (for copies from before 1.0.2)
      const k = DIFF_IDS.indexOf(save.diff);
      if (!s.wonD.some(w => w[0] === i && w[1] === k)) s.wonD.push([i, k]);   // which level, on which difficulty
    }
  },
  levelLost() {   // everyone keeps the coins they picked up; guns, ammo and armor go back to how they were at the start
    for (const p of G.players) {
      const s = this.slots[p.id];
      if (!s || s.id === 0 || !s.levelProf) continue;
      s.prof = cleanProfile(Object.assign(keepGear(s.levelProf, profileOf(p)), { coins: p.coins }));   // and the guns and ammo they found (1.0.3)
    }
  },

  // ---------------------------------------------------------------- joining
  async join(code) {
    await Net.join(code);
    Net.onMessage = (m, from) => this.guestMessage(m, from);
    Object.assign(this, { lastN: 0, lobby: [], ready: false, built: -1, tp: -1, acts: [], menu: false });
    G.players = []; G.me = null; G.map = null; G.attract = null; G.state = 'lobby';
    this.sayHello();
    hideAll(); renderLobby(); show('lobby');
  },
  sayHello() { Net.send({ t: 'hello', prof: save.player }, 'host', true); },
  sendProf() { if (Net.isGuest) Net.send({ t: 'prof', prof: save.player, ready: this.ready }, 'host', true); },
  guestMessage(m, from) {
    if (!m || typeof m !== 'object') return;
    if (from === 'server') { if (m.t === 'hostLeft' && !m.rehost) leaveWifi(nStr(m.reason, 120) || 'The host ended the game.'); return; }
    if (m.t === 's') { try { this.apply(m); } catch (e) { console.error('snapshot', e); } }
  },
  // Friend: make the level the host is playing (the map, decorations, barrels, lights; zombies and items come from
  // the snapshots).
  buildLevel(lv) {
    const { L, things, start } = buildWorld(lv);
    G.firstOn = false;
    G.attract = null;
    const me = makePlayer(Net.id, save.player);
    Object.assign(me, { x: start.x, y: start.y, a: start.a, walkT: 0 });
    G.players = [me]; G.me = me;
    placeThings(L, things, start); setupProps(); numberDecor(); buildLights(L);
    G.zombies = []; G.items = []; G.coins = [];
    G.levelKeys = keyOrder(me);
    this.built = lv; this.tp = -1; this.itemCache = new Map(); this.startCoins = me.coins; this.saidRide = false;
    banner(L.name.toUpperCase(), L.sub || '');
    Sound.init(); Sound.play('wave');
  },
  apply(s) {
    // A strange snapshot must never freeze this screen or put HTML into it.
    const n = +s.n;
    if (!Number.isInteger(n)) return;
    if (n <= this.lastN && this.lastN - n < 5000) return;   // an old one that arrived late (a big jump back = a new host game)
    this.lastN = n;
    const before = G.state, st = NET_STATES.has(s.st) ? s.st : G.state;
    const lv = Number.isInteger(s.lv) && s.lv >= 0 && s.lv < LEVELS.length ? s.lv : 0;
    this.sounds(s);
    this.events(s);
    if (st === 'lobby') { this.lobby = nList(s.lb, 4).map(q => [nInt(q[0], 0, 3), nInt(q[1], 0, 1e7)]); }
    if (st === 'map' && Array.isArray(s.mp)) {
      const to = s.mp[1] === -1 ? -1 : Number.isInteger(s.mp[1]) && s.mp[1] >= 0 && s.mp[1] < LEVELS.length ? s.mp[1] : 0;
      if (before !== 'map' || G.mapTo !== to) { hideAll(); startMap(to, null); }
      G.mapT = nNum(s.mp[0], 0, 1e4); G.mapLine = nInt(s.mp[2], 0, 9); G.mapChar = nNum(s.mp[3], 0, 1e4); G.mapDone = !!s.mp[4];
    }
    if (st === 'shop') this.readyIds = nList(s.rd, 3, false).filter(Number.isInteger);
    const won = s.won && typeof s.won === 'object' && own(s.won, String(Net.id)) ? s.won[Net.id] : null;
    for (const i of nList(won, LEVELS.length, false)) if (Number.isInteger(i) && i >= 0 && i < LEVELS.length && !save.beaten.includes(i)) netMarkBeaten(i, null);
    this.hostDiff = pickOf(DIFF_IDS, s.df, 'normal');
    const wd = s.wd && typeof s.wd === 'object' && own(s.wd, String(Net.id)) ? s.wd[Net.id] : null;
    for (const w of nList(wd, LEVELS.length * DIFF_IDS.length)) {   // the levels I beat with them, and on which difficulty
      const i = w[0], d = pickOf(DIFF_IDS, w[1], null);
      if (Number.isInteger(i) && i >= 0 && i < LEVELS.length && d && !wonOn(i, d) && netMarkBeaten(i, d) && i === lv) G.firstOn = true;
    }
    if (['play', 'win', 'over'].includes(st)) {
      if (this.built !== lv || !G.map || G.lv !== lv) this.buildLevel(lv);
      this.world(s);
    }
    G.state = st;
    if (st !== before) this.stateChanged(before, s);
    else if (st === 'lobby') renderLobby(true);
    else if (st === 'shop') renderShopNet(true);
  },
  world(s) {
    const M = G.map, XYM = Math.max(M.w, M.h) + 2;
    const g = nList(s.g, 8, false);
    if (g.length) {
      G.kills = nInt(g[0], 0, 1e5); G.killGoal = nInt(g[1], 0, 1e5); G.playT = nNum(g[2], 0, 1e6); G.bossAlive = !!g[3];
      const bid = nInt(g[4], 0, 1e9); G.boss = bid ? G.zombies.find(z => z.id === bid) || null : null;
      G.secretsFound = nInt(g[5], 0, 99); G.headshots = nInt(g[6], 0, 1e5); G.bossDownAt = +g[7] >= 0 ? nNum(g[7], 0, 1e6) : undefined;
    }
    const keys = new Set(nList(s.ky, 3, false).filter(k => k === 'red' || k === 'blue' || k === 'yellow'));
    // players
    const old = new Map(G.players.map(p => [p.id, p])), seen = new Set(), me = G.me;
    G.players = nList(s.pl, 4).filter(a => Number.isInteger(a[0]) && a[0] >= 0 && a[0] < 4 && !seen.has(a[0]) && seen.add(a[0])).map(a => {
      const mine = a[0] === Net.id, p = mine ? me : old.get(a[0]) || Object.assign(makePlayer(a[0], newPlayerSave()), { walkT: 0, tx: nNum(a[1], 0, XYM), ty: nNum(a[2], 0, XYM) });
      const x = nNum(a[1], 0, XYM), y = nNum(a[2], 0, XYM), tp = nInt(a[24], 0, 1e9), ride = !!a[26];
      p.hp = nNum(a[5], 0, 1e4); p.maxHp = nNum(a[6], 1, 1e4, 100); p.armor = nNum(a[7], 0, 1e4);
      const wasDead = p.dead, hostDeadT = nNum(a[9], 0, 1e4); p.dead = !!a[8];
      if (!p.dead) { p.deadT = 0; p.death = null; } else if (p !== me || !wasDead || Math.abs(hostDeadT - p.deadT) > 0.6) p.deadT = hostDeadT;   // my own runs smoothly here (guestStep)
      p.coins = nInt(a[17], 0, 1e7); p.grenades = nInt(a[18], 0, 99);
      const am = nList(a[19], 5, false); Object.keys(AMMO).forEach((k, i) => { p.ammo[k] = nInt(am[i], 0, ammoMax(p, k)); });
      const mask = nInt(a[20], 0, 2 ** 31); p.owned = WEAPON_ORDER.filter((id, i) => mask & (1 << i));
      p.ride = ride;
      const car = Array.isArray(a[25]) ? a[25] : null;
      p.car = car ? { a: nNum(car[0], -10, 10), v: nNum(car[1], -20, 20), steer: nNum(car[2], -1, 1), look: nNum(car[3], -4, 4) } : null;
      p.firing = !!a[30];
      p.hvx = nNum(a[33], -30, 30); p.hvy = nNum(a[34], -30, 30); p.snapT = G.time;
      const mt = Array.isArray(a[35]) ? a[35] : null, tu = mt && G.turrets ? G.turrets[nInt(mt[0], 0, G.turrets.length - 1)] : null;   // a mounted gun
      if (tu) { if (p.mount && p.mount !== tu) p.mount.user = -1; p.mount = tu; tu.user = p.id; if (mine) { tu.heat = nNum(mt[1], 0, 1); tu.over = !!mt[2]; } }
      else if (p.mount) { p.mount.user = -1; p.mount = null; p.offAsked = false; }
      if (mine) {
        // where I am: my own device moves me; the host's word counts when it puts me somewhere (a new level,
        // coming back after being knocked out), when I ride in the truck, or when we disagree by a lot
        if (ride && tp === this.tp && Math.hypot(x - p.x, y - p.y) < 2) { p.tx = x; p.ty = y; }   // in the truck: glide along (guestStep)
        else if (tp !== this.tp || ride || p.dead || Math.hypot(x - p.x, y - p.y) > 1.6) { p.x = x; p.y = y; p.tx = x; p.ty = y; if (tp !== this.tp) { p.vx = p.vy = 0; } this.tp = tp; }
        const kx = nNum(a[31], -20, 20), ky = nNum(a[32], -20, 20);
        if (Math.hypot(kx, ky) > Math.hypot(p.kx, p.ky) + 0.5) { p.kx = kx; p.ky = ky; }   // knocked back by a blast or a bite
        if (p.hp < (p.lastHp ?? p.hp) && !p.dead) { Sound.play('hurt'); if (typeof padRumble === 'function') padRumble(0.5, 0.3, 120); }
        if (p.dead && !wasDead) { Sound.play('die'); unlockPointer(); }
        p.lastHp = p.hp;
        p.hurtT = Math.max(p.hurtT, nNum(a[21], 0, 2)); p.hitFrom = nNum(a[22], -10, 10); p.hitT = Math.max(p.hitT, nNum(a[23], 0, 2));
        if (!(p.switchT > 0)) p.weapon = pickOf(WEAPON_ORDER, a[10], 'pistol');
        const sr = nNum(a[27], -1, 1); p.search = sr >= 0 ? { t: sr * SEARCH_TIME, d: p.search ? p.search.d : { x: p.x, y: p.y, r: 0 } } : null;
        const hm = nList(a[28], 4, false);
        if (+hm[0] > 0.05) { G.hitMark = Math.max(G.hitMark || 0, nNum(hm[0], 0, 0.3)); G.hitKill = !!hm[1]; G.hitHead = !!hm[2]; }
        const pop = nInt(hm[3], 0, 1e6); if (pop > (p.hpop || 0)) G.headPop = 1; p.hpop = pop;
        for (const k of ['red', 'blue', 'yellow']) { if (keys.has(k) && !p.keys[k]) G.guideT = 0; p.keys[k] = keys.has(k); }
      } else {
        p.tx = x; p.ty = y; p.ta = nNum(a[3], -10, 10); p.pitch = nNum(a[4], -1, 1);
        if (tp !== p.tp || Math.hypot(x - p.x, y - p.y) > 3) { p.x = x; p.y = y; p.a = p.ta; }
        p.tp = tp;
        p.weapon = pickOf(WEAPON_ORDER, a[10], 'pistol'); p.kick = nNum(a[11], 0, 2); p.flash = nNum(a[12], 0, 2);
        p.swing = nNum(a[13], -1, 2); p.throwT = nNum(a[14], -1, 2); p.switchT = nNum(a[15], 0, 2); p.bobAmt = nNum(a[16], 0, 2); p.spinV = nNum(a[29], 0, 1);
        p.keys = { red: keys.has('red'), blue: keys.has('blue'), yellow: keys.has('yellow') };
      }
      return p;
    });
    if (!G.players.includes(me)) G.players.unshift(me);
    // zombies
    if (s.zf) { const ids = new Set(nList(s.zs, 600).map(a => a[0])); G.zombies = G.zombies.filter(z => ids.has(z.id)); }
    const byId = new Map(G.zombies.map(z => [z.id, z]));
    for (const a of nList(s.zs, 600)) {
      const id = nInt(a[0], 0, 1e9);
      let z = byId.get(id);
      const type = pickOf(ZTYPE_IDS, a[1], 'walker'), skin = nStr(a[2], 16);
      if (!z || z.type !== type) {
        z = { id, type, T: ZTYPES[type], skin, art: zombieArt(type, skin), x: nNum(a[3], 0, XYM), y: nNum(a[4], 0, XYM), a: 0, voice: 1, kx: 0, ky: 0, net: true };
        if (byId.has(id)) G.zombies = G.zombies.filter(o => o.id !== id);
        G.zombies.push(z); byId.set(id, z);
      }
      z.tx = nNum(a[3], 0, XYM); z.ty = nNum(a[4], 0, XYM); z.z = nNum(a[5], -1, 4);
      const st = Z_STATES[nInt(a[6], 0, Z_STATES.length - 1)];
      if (st === 'dead' && z.state !== 'dead') { z.x = z.tx; z.y = z.ty; }
      z.state = st; z.step = nNum(a[7], -1e6, 1e6); z.atkT = nNum(a[8], 0, 5); z.hurtT = nNum(a[9], 0, 5); z.spec = nNum(a[10], 0, 60); z.fuse = nNum(a[11], 0, 60);
      z.flash = nNum(a[12], 0, 2); z.deadT = nNum(a[13], 0, 1e5); z.gone = !!a[14];
      z.shield = z.T.shield ? nNum(a[15], 0, 1) * z.T.shield : 0; z.danceT = nNum(a[16], 0, 5);
      const hp = nNum(a[17], 0, 1) * 1000; if (z.hp !== undefined && hp < z.hp - 0.5) z.barT = G.time;
      z.maxHp = 1000; z.hp = hp; z.burn = a[18] ? 1 : 0; z.feeding = !!a[19];   // crouched over a body (js/death.js)
      const nh = nInt(a[20], 0, ZHOLES); if (nh !== (z.holes ? z.holes.length : 0)) seedHoles(z, nh);   // bullet holes and the fall (js/items.js)
      const fa = nNum(a[21], -4, 9, 9); z.fallA = fa > 4 ? undefined : fa;
    }
    // shots, coins, flares, doors, barrels
    G.shots = nList(s.sh, 300).map(a => ({ kind: pickOf(SHOT_IDS, a[0], 'grenade'), x: nNum(a[1], 0, XYM), y: nNum(a[2], 0, XYM), z: nNum(a[3], -2, 8), vx: nNum(a[4], -60, 60), vy: nNum(a[5], -60, 60), vz: nNum(a[6], -60, 60), t: nNum(a[7], 0, 60), enemy: !!a[8] }));
    G.coins = nList(s.co, 200).map(a => ({ x: nNum(a[0], 0, XYM), y: nNum(a[1], 0, XYM), z: nNum(a[2], -1, 4), spin: G.time * 8 }));
    G.flares = nList(s.fl, 6).map(a => ({ x: nNum(a[0], 0, XYM), y: nNum(a[1], 0, XYM), t: nNum(a[2], 0, 60) }));
    const dr = nList(s.dr, G.doors.length, false);
    G.doors.forEach((d, i) => { d.netOpen = nNum(dr[i], 0, 1, d.open); });
    const ba = nList(s.ba, G.barrels.length, false);
    G.barrels.forEach((b, i) => { const f = nInt(ba[i], 0, 3); if (f & 1 && !b.gone) { b.gone = true; removeSolid(b); } if (f & 2) b.flash = 1; });
    // items on the ground, broken and searched props, secret walls
    if (Array.isArray(s.it)) {
      const cache = this.itemCache, next = new Map();
      G.items = nList(s.it, 600).map(a => {
        const u = nInt(a[0], 0, 1e9), kind = nInt(a[1], 0, 3), name = nStr(a[2], 16), key = u + ':' + kind + ':' + name;
        let it = cache.get(key);
        if (!it) it = netItem(kind, name, nNum(a[3], 0, XYM), nNum(a[4], 0, XYM), nInt(a[5], 0, 1000));
        if (it) next.set(key, it);
        return it;
      }).filter(Boolean);
      this.itemCache = next;
    }
    if (Array.isArray(s.dc)) {
      const gone = new Set(nList(s.dc[0], 600, false)), searched = new Set(nList(s.dc[1], 600, false)), found = new Set(nList(s.dc[2], 200, false));
      for (const d of G.baseDecor) {
        if (gone.has(d.n) && !d.broken) { d.broken = true; if (d.r) removeSolid(d); }
        d.searched = searched.has(d.n);
      }
      G.decor = G.decor.filter(d => !d.broken);
      G.doors.forEach((d, i) => { if (found.has(i)) d.found = true; });
    }
    // new things since the last snapshot
    for (const a of nList(s.np, 400)) if (G.parts.length < 900) G.parts.push({ x: nNum(a[0], 0, XYM), y: nNum(a[1], 0, XYM), z: nNum(a[2], -1, 4), vx: nNum(a[3], -40, 40), vy: nNum(a[4], -40, 40), vz: nNum(a[5], -40, 40), size: nNum(a[6], 0.001, 0.5, 0.03), col: nInt(a[7], 0, 0xffffffff) >>> 0, grav: nNum(a[8], -5, 5), glow: !!a[9], life: nNum(a[10], 0.01, 3, 0.5), dot: true });
    for (const a of nList(s.nf, 120)) {
      const pic = nStr(a[3], 24), anim = nInt(a[7], 0, 8);
      if (!pic || !own(SPR, anim ? pic + '0' : pic) || G.fx.length > 300) continue;
      const f = nInt(a[6], 0, 3);
      G.fx.push({ x: nNum(a[0], 0, XYM), y: nNum(a[1], 0, XYM), z: nNum(a[2], -1, 4), pic, life: nNum(a[4], 0.01, 5, 0.5), size: nNum(a[5], 0.01, 3, 0.3), bright: !!(f & 1), tint: !!(f & 2), anim: anim || undefined, t: nNum(a[8], 0, 5) });
    }
    for (const a of nList(s.nt, 80)) {
      if (G.tracers.length > 120) break;
      const t = { sx: nNum(a[0], 0, XYM), sy: nNum(a[1], 0, XYM), sz: nNum(a[2], -1, 4), ex: nNum(a[3], 0, XYM), ey: nNum(a[4], 0, XYM), ez: nNum(a[5], -1, 4), t: 0, pellet: !!a[6], impact: null };
      t.L = Math.max(0.01, Math.hypot(t.ex - t.sx, t.ey - t.sy)); G.tracers.push(t);
    }
    for (const a of nList(s.nh, 60)) { if (G.holes.length > 90) G.holes.shift(); const pic = holePic(); G.holes.push({ x: nNum(a[0], 0, XYM), y: nNum(a[1], 0, XYM), z: nNum(a[2], -1, 4), pic, scale: 0.045 / pic.h }); }
    for (const a of nList(s.nd, 30)) { if (G.decals.length > 120) G.decals.shift(); G.decals.push({ x: nNum(a[0], 0, XYM), y: nNum(a[1], 0, XYM), size: nNum(a[2], 0.05, 3, 0.5) }); }
    for (const a of nList(s.nl, 10)) {
      const col = nStr(a[2], 7), kind = nStr(a[6], 8);
      if (/^#[0-9a-f]{6}$/i.test(col) && ['fire', 'spin', 'buzz'].includes(kind)) addTempLight(nNum(a[0], 0, XYM), nNum(a[1], 0, XYM), col, nNum(a[3], 0.5, 8, 3), nNum(a[4], 0, 2, 1), nNum(a[5], 0.1, 30, 5), kind);
    }
    if (Array.isArray(s.end)) { const e = s.end; G.kills = nInt(e[0], 0, 1e5); G.killGoal = nInt(e[1], 0, 1e5); G.secretsFound = nInt(e[2], 0, 99); G.secretsTotal = nInt(e[3], 0, 99); G.headshots = nInt(e[4], 0, 1e5); G.playT = nNum(e[5], 0, 1e6); }
  },
  // Sounds the host played: each one where it happened, as heard from where I am.
  sounds(s) {
    for (const a of nList(s.au, 120)) {
      const target = nInt(a[3], -1, 3, -1), skip = nInt(a[4], -1, 3, -1);
      if ((target !== -1 && target !== Net.id) || skip === Net.id || typeof a[0] !== 'string') continue;
      const at = a[1] === null || a[1] === undefined ? undefined : { x: nNum(a[1], -1e3, 1e3), y: nNum(a[2], -1e3, 1e3) };
      try { Sound.play(nStr(a[0], 24), at); } catch (e) { /* a sound that can't play is skipped */ }
    }
    for (const a of nList(s.zv, 40)) {
      const type = nStr(a[0], 16), kind = nStr(a[4], 10), sk = nStr(a[5], 16), skin = own(Sound.skins, sk) ? sk : '';   // a walker's outfit: only a known one
      if (!own(ZTYPES, type) || !['groan', 'screech', 'attack', 'die', 'hit', 'roar'].includes(kind)) continue;
      try { Sound.zombie({ type, voice: nNum(a[1], 0.5, 2, 1), x: nNum(a[2], -1e3, 1e3), y: nNum(a[3], -1e3, 1e3), skin }, kind); } catch (e) { /* skipped */ }
    }
  },
  // Messages: for everyone (target -1) or just for me.
  events(s) {
    for (const a of nList(s.ev, 60)) {
      const target = nInt(a[0], -1, 3, -1), name = nStr(a[1], 16);
      if (target !== -1 && target !== Net.id) continue;
      const S = i => nStr(a[i], 200), C = i => netCol(a[i]);
      try {
        if (name === 'toast') LOCAL.toast(S(2).slice(0, 60), C(3));
        else if (name === 'banner') LOCAL.banner(S(2).slice(0, 40), S(3).slice(0, 60));
        else if (name === 'flashScreen') { const c = C(2); if (c) LOCAL.flashScreen(c, nNum(a[3], 0, 1)); }
        else if (name === 'shake') LOCAL.shake(nNum(a[2], 0, 1.5));
        else if (name === 'noteSay') LOCAL.noteSay(S(2));
        else if (name === 'radioSay') LOCAL.radioSay(S(2));
        else if (name === 'bossTip') LOCAL.bossTip(S(2));
        else if (name === 'tip') { const id = S(2); if (own(TIPS, id)) LOCAL.tip(id); }
        else if (name === 'dmg') { const z = G.zombies.find(o => o.id === nInt(a[2], 0, 1e9)); const f = nInt(a[4], 0, 3); if (z) zombieHit(z, nNum(a[3], 0, 1e5), !!(f & 1), !!(f & 2)); }
      } catch (e) { /* one odd message must not stop the rest */ }
    }
  },
  stateChanged(before, s) {
    unlockPointer();
    if (before === 'shop') this.ready = false;
    if (G.state === 'play') { hideAll(); if (!touch.on) lockPointer(G.canvas); }
    else if (G.state === 'lobby') { G.map = null; G.attract = null; this.built = -1; hideAll(); renderLobby(); show('lobby'); }
    else if (G.state === 'shop') { this.ready = false; renderShopNet(); show('shop'); }
    else if (G.state === 'win') { G.runCoins = G.me ? Math.max(0, G.me.coins - (this.startCoins || 0)) : 0; this.saveMine(true); showWin(!!s.wf); }
    else if (G.state === 'over') { G.runCoins = G.me ? Math.max(0, G.me.coins - (this.startCoins || 0)) : 0; this.saveMine(false); showOverNet(); }
    else if (G.state === 'ending') { hideAll(); startEnding(); }
    else if (G.state !== 'map') hideAll();
  },
  // Friend: keep what I earned on my own device (a win: everything; knocked out: the coins).
  saveMine(won) {
    const me = G.me; if (!me) return;
    if (won) save.player = cleanProfile(profileOf(me));
    else save.player = cleanProfile(Object.assign(keepGear(save.player, profileOf(me)), { coins: clamp(me.coins, 0, 1e7) }));   // lost: keep the coins, guns and ammo found
    writeSave();
  },
  // Friend, every frame: my own moves and gun, everyone else smoothly in between snapshots, the effects.
  guestStep(dt) {
    Net.maintain(dt, () => this.sayHello(), () => leaveWifi('The Wi-Fi game ended or has a new code. Ask the host for the code and join again.'));
    G.time += dt;
    readInput(dt);
    const me = G.me, playing = G.state === 'play' && me;
    while (actionQ.length) {
      const a = actionQ.shift();
      if (a === 'pause') { if (playing) openNetMenu(); continue; }
      if (!playing || this.menu) continue;
      if (a === 'map') { G.showMap = (G.showMap + 1) % 3; continue; }
      if (a === 'center') { me.pitch = 0; continue; }
      if (a === 'aim') { G.aimLock = !G.aimLock; continue; }
      if (a === 'keys') { save.keysOff = !save.keysOff; writeSave(); continue; }
      if (!NET_ACTS.has(a) || me.dead) continue;
      if (this.acts.length < 8) this.acts.push(a);
      // my own gun answers at once (the host does the real thing)
      G.ghost = true;
      try {
        if (a === 'next') cycleWeapon(me, 1); else if (a === 'prev') cycleWeapon(me, -1); else if (a.startsWith('slot')) slotWeapon(me, +a.slice(4)); else if (a === 'nade') startThrow(me);
        else if (a === 'punch' || (a === 'use' && usePunches(me))) quickPunch(me);   // the quick punch (1.0.4): my fist goes out, the host hits
      }
      finally { G.ghost = false; }
    }
    if (G.state === 'map') { G.mapT += dt; return; }
    if (G.state === 'ending') { G.endT = (G.endT || 0) + dt; return; }
    if (!playing) { for (const m of G.toasts) m.t += dt; G.toasts = G.toasts.filter(m => m.t < 3); return; }
    if (!me.dead && !this.menu) {
      me.coarseAim = lastInput === 'touch' || lastInput === 'pad'; me.aimAuto = save.aimAuto;
      me.pitch = me.aimAuto ? 0 : clamp(me.pitch - INP.lookY + INP.pitch * PITCH_RATE * dt, -pitchMax(me), PITCH_MAX);
      if (me.ride) {   // in the back of the truck: look all round, the truck takes me along
        me.a = (me.a + INP.look + (INP.turn + (INP.padTurn || 0)) * TURN * dt + Math.PI * 4) % (Math.PI * 2); INP.look = 0;
        me.tx = (me.tx ?? me.x) + (me.hvx || 0) * dt; me.ty = (me.ty ?? me.y) + (me.hvy || 0) * dt;   // where the truck will be by now
        const g = Math.min(1, dt * 12); me.x += (me.tx - me.x) * g; me.y += (me.ty - me.y) * g;
        me.bobAmt = approach(me.bobAmt, 0.3, dt * 4); me.bob += dt * 8;
      } else if (me.mount) {   // on a mounted gun: turn and shoot it here; walking back asks the host to let me off
        if (INP.fwd < -0.5 && !me.offAsked && this.acts.length < 8) { this.acts.push('use'); me.offAsked = true; }
        G.ghost = true; try { mountedStep(me, dt, INP, true); } finally { G.ghost = false; }
      } else { G.ghost = true; try { walk(me, dt, INP); } finally { G.ghost = false; } }
      floorStep(me, dt);
      const ci = cellAt(me.x, me.y); if (ci >= 0) G.map.seen[ci] = 1;
      markSeen(me);
      if (INP.fire) this.fireLatch = true;
      me.aiming = INP.aim;
      G.ghost = true;
      try { updateWeapon(me, dt, INP.fire && !me.search && !me.mount); } finally { G.ghost = false; }
    } else { INP.look = 0; INP.lookY = 0; if (me.dead) me.deadT += dt; }
    INP.lookY = 0;
    me.hurtT = Math.max(0, me.hurtT - dt); me.hitT = Math.max(0, me.hitT - dt); me.coinFlash = Math.max(0, me.coinFlash - dt * 2);
    // everyone else: glide to where the host says they are
    const k = Math.min(1, dt * 14);
    for (const p of G.players) {
      if (p === me) continue;
      const ox = p.x, oy = p.y;
      p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
      p.a += angDiff(p.a, p.ta ?? p.a) * k;
      const moved = Math.hypot(p.x - ox, p.y - oy) / Math.max(dt, 1e-3);
      p.moving = moved > 0.4; p.walkT += dt * moved * 2.4;
      p.flash = Math.max(0, p.flash - dt * 12); p.kick = Math.max(0, p.kick - dt * 6);
      Sound.hold('flame' + p.id, 'flame', p.firing && p.weapon === 'flamer', p);
      Sound.hold('mini' + p.id, 'mini', p.firing && p.weapon === 'minigun' && p.spinV > 0.2, p);
    }
    const driver = G.players.find(p => p.car);
    if (driver) Sound.hold('engine' + driver.id, 'engine', !driver.dead, driver, clamp(Math.abs(driver.car.v) / TRUCK.max, 0, 1));
    for (const z of G.zombies) if (z.tx !== undefined && z.state !== 'dead') { z.x += (z.tx - z.x) * k; z.y += (z.ty - z.y) * k; }
    for (const q of G.shots) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.t += dt; }
    for (const c of G.coins) c.spin += dt * 8;
    for (const f of G.flares) f.t += dt;
    for (const d of G.doors) if (d.netOpen !== undefined) d.open = approach(d.open, d.netOpen, dt * 4);
    updateTracers(dt);
    updateParts(dt);
    updateLights(G.time);
    updateGuide(dt);
    if (G.tip) { G.tip.t += dt; if (G.tip.t > TIP_TIME) G.tip = G.tipQ.shift() || null; }
    for (const m of G.toasts) m.t += dt;
    G.toasts = G.toasts.filter(m => m.t < 3);
    if (G.banner) { G.banner.t += dt; if (G.banner.t > 3.2) G.banner = null; }
    G.waterFrame = G.waterIds[Math.floor(G.time * 5) & 3];
    G.shake = Math.max(0, G.shake - dt * 2.5); G.light = Math.max(0, G.light - dt * 7); G.flashA = Math.max(0, G.flashA - dt * 1.5);
    G.hitMark = Math.max(0, (G.hitMark || 0) - dt); G.headPop = Math.max(0, (G.headPop || 0) - dt * 1.4);
    G.aimT = (G.aimT || 0) - dt;
    if (G.aimT <= 0) { G.aimT = 0.08; G.aimOn = onTarget(me); G.look = me.dead ? null : lookAt(me); }
    if (me.ride && !this.saidRide && G.playT > 1) {
      this.saidRide = true;
      LOCAL.noteSay(touch.on || lastInput === 'touch' ? 'YOU RIDE IN THE BACK OF THE TRUCK! DRAG ON THE RIGHT TO AIM ALL ROUND, HOLD FIRE. PLAYER 1 DRIVES.'
        : 'YOU RIDE IN THE BACK OF THE TRUCK! AIM ALL ROUND AND SHOOT: PLAYER 1 DRIVES.');
    }
  },
  // Friend: send my moves and buttons (30 times a second, and at once when I press something).
  sendInput(dt) {
    this.hbT -= dt;
    if (this.hbT <= 0) {   // a heartbeat, and keep saying hello until the host has me
      this.hbT = 1;
      const listed = G.state === 'lobby' ? this.lobby.some(q => q[0] === Net.id) : G.players.some(p => p.id === Net.id);
      if (!listed) this.sayHello(); else if (G.state !== 'play') Net.send({ t: 'hb' }, 'host');
    }
    const me = G.me;
    if (G.state !== 'play' || !me) { this.acts = []; return; }
    this.inT -= dt;
    if (this.inT > 0 && !this.acts.length) return;
    const ma = Math.hypot(INP.fwd, INP.side) > 0.1 ? Math.atan2(Math.sin(me.a) * INP.fwd + Math.cos(me.a) * INP.side, Math.cos(me.a) * INP.fwd - Math.sin(me.a) * INP.side) : null;
    const m = { t: 'in', x: r3(me.x), y: r3(me.y), a: r3(me.a), pt: r3(me.pitch), f: (this.fireLatch || INP.fire) && !this.menu, r: !!INP.run, z: !!INP.aim, aa: !!save.aimAuto, ca: !!me.coarseAim, mn: this.menu, ma: ma === null ? null : r2(ma), acts: this.acts };
    if (Net.send(m, 'host', this.acts.length > 0)) { this.inT = NET_IN; this.acts = []; this.fireLatch = false; }
  },
};

// ---- Things the host and the friends share --------------------------------------------------------------------
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const ZTYPE_IDS = Object.keys(ZTYPES);
// Every kind of thing that flies: the players' (flare, flame, rocket, grenade) and the zombies' (ENEMY_SHOTS).
const SHOT_IDS = ['flare', 'flame', 'rocket', 'grenade', ...Object.keys(ENEMY_SHOTS)];
const PLAYER_COLS = ['#ff7a59', '#5ab0ff', '#ffd23f', '#c78bff'];
// The new things in a list since the last snapshot (each is sent once).
function take(arr, row, max) {
  const out = [];
  for (const o of arr) if (!o.net) { o.net = 1; if (out.length < max) out.push(row(o)); }
  return out;
}
// Host: a friend walks on their own device and says where they are. Follow it, but only as a real walk would go:
// walls, doors and solid things stop it, no faster than sprinting (a little extra to catch up), knockback still
// pushes. If they're far from where the host has them, the friend's device jumps back (js/netgame.js world()).
function followFriend(p, dt) {
  const g = p.goal, ox = p.x, oy = p.y;
  let mx = 0, my = 0;
  if (g) {
    const dx = g.x - p.x, dy = g.y - p.y, d = Math.hypot(dx, dy), max = SPRINT * 1.35 * dt + 0.01;
    if (d > 0.001 && d < 3) { const k = Math.min(1, max / d); mx = dx * k; my = dy * k; }
  }
  moveBody(p, mx + p.kx * dt, my + p.ky * dt, p.r);
  const f = Math.pow(0.01, dt); p.kx *= f; p.ky *= f;
  const moved = Math.hypot(p.x - ox, p.y - oy) / Math.max(dt, 1e-3);
  p.vx = (p.x - ox) / Math.max(dt, 1e-3); p.vy = (p.y - oy) / Math.max(dt, 1e-3);
  p.bobAmt = approach(p.bobAmt, Math.min(1, moved / WALK), dt * 6); p.bob += dt * moved * 2.4;
  p.moving = moved > 0.4; p.walkT = (p.walkT || 0) + dt * moved * 2.4;
  // walking into a door opens it (the friend's device says which way they push), and E opens the one ahead
  if (p.pushA !== null && p.pushA !== undefined || p.wantUse) {
    const di = doorAhead(p.x, p.y, p.pushA ?? p.a, p.r + 0.45);
    if (di >= 0) bumpDoor(p, di);
    p.wantUse = false;
  }
}
// Put player p on a free spot next to `near` (never inside a wall or a solid thing).
function placeNear(p, near) {
  const free = (x, y) => { const o = { x, y, gz: near.gz || 0 }; pushOut(o, p.r); return Math.hypot(o.x - x, o.y - y) < 0.02 && cellFree(cellAt(x, y)) && Math.abs(floorAt(x, y) - (near.gz || 0)) < 0.3 && !G.players.some(q => q !== p && Math.hypot(q.x - x, q.y - y) < 0.7); };
  for (const d of [0.9, 1.4, 0.6, 2]) for (let k = 0; k < 12; k++) {
    const a = (near.a || 0) + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, x = near.x + Math.cos(a) * d, y = near.y + Math.sin(a) * d;
    if (free(x, y) && canSee(near.x, near.y, x, y)) { p.x = x; p.y = y; p.a = near.a || 0; return; }
  }
  p.x = near.x; p.y = near.y; p.a = near.a || 0;
}
// The decorations in the order the map placed them, numbered, so the host can say which ones are broken.
function numberDecor() { G.decor.forEach((d, k) => { d.n = k; }); G.baseDecor = G.decor.slice(); }
// Friend: an item on the ground from what the host says (kind 0 = a map item by its letter, 1 = a weapon, 2 = armor
// a zombie dropped, 3 = ammo a zombie dropped).
function netItem(kind, name, x, y, n) {
  if (kind === 0 && own(ITEMS, name)) { const I = ITEMS[name], pic = sprPic(I.spr); return { x, y, ch: name, I, pic, scale: sprH(I.spr, 0.2) / pic.h, z: 0, bob: rand(6) }; }
  if (kind === 1 && own(WEAPONS, name)) return { x, y, wpn: name, pic: weaponPic(name), scale: 0.3 / 36, z: 0.05, bob: rand(6) };
  if (kind === 2) { const pic = sprPic('armor'); return { x, y, I: { spr: 'armor', armor: n }, pic, scale: sprH('armor', 0.25) * 0.7 / pic.h, z: 0, bob: rand(6) }; }
  if (kind === 3 && own(AMMO, name)) { const A = AMMO[name], pic = sprPic(A.spr); return { x, y, I: { spr: A.spr, ammo: name }, n, pic, scale: sprH(A.spr, 0.2) * 0.8 / pic.h, z: 0, bob: rand(6) }; }
  return null;
}
// Friend: what the host says the levels I beat with them are (they open on my device too).
function netMarkBeaten(i, d) {
  const first = recordWin(i, d);
  writeSave();
  return first;
}
// Host: everyone is down: the level starts again (each keeps the coins they picked up).
function netAllDown() {
  if (G.state !== 'play') return;
  NetGame.levelLost();
  G.state = 'over';
  keepCoins();
  unlockPointer();
  showOverNet();
}

// ---- Menus ------------------------------------------------------------------------------------------------------
function renderLobby(quiet) {
  const host = Net.isHost;
  const people = host ? Object.values(NetGame.slots).map(s => [s.id, s.prof.coins]) : NetGame.lobby;
  const key = JSON.stringify([host, people, save.unlocked, Net.code, save.diff, NetGame.hostDiff, save.wins]);
  if (quiet && key === renderLobby.key) return;
  renderLobby.key = key;
  $('lobbyHost').style.display = host ? '' : 'none';
  $('lobbyGuest').style.display = host ? 'none' : '';
  $('lCode').textContent = Net.code || '----';
  $('lAddr').textContent = (Net.address || location.origin).replace(/^https?:\/\//, '');
  $('lGuestCode').textContent = Net.code || '';
  $('lPlayers').innerHTML = [0, 1, 2, 3].map(id => {
    const p = people.find(q => q[0] === id);
    if (!p) return `<div class="lp empty"><span class="ptag p${id + 1}">P${id + 1}</span>waiting...</div>`;
    const me = id === (Net.id ?? 0);
    return `<div class="lp"><span class="ptag p${id + 1}">P${id + 1}</span>${id === 0 ? 'Host' : 'Player ' + (id + 1)}${me ? ' (you)' : ''}<span class="lpc"><span class="coin"></span>${Number(p[1]) | 0}</span></div>`;
  }).join('');
  const box = $('lLevels');
  $('lDiffPick').style.display = host ? '' : 'none';
  $('lDiffNote').innerHTML = host ? '' : `The host plays on <b style="color:${DIFF_COLS[NetGame.hostDiff]}">${DIFFS[NetGame.hostDiff].name}</b>. Your wins are saved on that difficulty.`;
  if (host) diffRow($('lDiffRow'), () => renderLobby());
  if (!host) { box.innerHTML = ''; return; }
  box.innerHTML = LEVELS.map((L, i) => {
    const open = i < save.unlocked, done = save.beaten.includes(i);
    return `<button class="lvl${open ? '' : ' locked'}${done ? ' done' : ''}" data-i="${i}" ${open ? '' : 'disabled'}><span class="ln">${i + 1}</span><span class="lt">${esc(L.name)}</span><span class="ls">${open ? esc(L.sub || '') : 'Locked'}</span>${open ? winBadges(i) : ''}</button>`;
  }).join('');
  box.querySelectorAll('.lvl').forEach(b => b.onclick = () => { const i = +b.dataset.i; if (i < save.unlocked) { Sound.init(); Sound.play('click'); goTo(i); } });
}
// The shop between levels in a Wi-Fi game: everyone shops on their own device; friends press READY, the host starts.
function renderShopNet(quiet) {
  if (!Net.active) return;
  const ids = Net.isHost ? NetGame.guestSlots().filter(s => s.ready).map(s => s.id) : NetGame.readyIds || [];
  const total = Net.isHost ? NetGame.guestSlots().length : 0;
  $('shopGo').textContent = Net.isGuest ? (NetGame.ready ? '✓ READY! (THE HOST STARTS)' : "I'M READY") : total ? `GO! (${ids.length} OF ${total} FRIEND${total === 1 ? '' : 'S'} READY)` : 'GO!';
  if (!quiet) renderShop();
}
function showOverNet() {
  $('overStats').textContent = Net.active ? `Everyone is down! ${G.kills} zombies beaten. Everyone keeps the coins they picked up.` : `${G.kills} zombies beaten.`;
  $('tryBtn').style.display = Net.isGuest ? 'none' : '';
  $('tryBtn').textContent = 'TRY AGAIN';
  $('overQuit').textContent = Net.active ? (Net.isHost ? 'BACK TO THE LOBBY' : 'LEAVE THE WI-FI GAME') : 'QUIT';
  show('over');
}
function openNetMenu() {
  NetGame.menu = true; unlockPointer();
  $('nmEnd').textContent = Net.isHost ? 'END THE WI-FI GAME' : 'LEAVE THE WI-FI GAME';
  $('nmLobby').style.display = Net.isHost ? '' : 'none';
  show('netmenu');
}
function closeNetMenu() { NetGame.menu = false; hideAll(); if (!touch.on && G.state === 'play') lockPointer(G.canvas); }
// Leave a Wi-Fi game (or end it, for the host) and go back to the title screen.
function leaveWifi(message) {
  stopHostTicker();
  Net.leave();
  NetGame.slots = {}; NetGame.menu = false; NetGame.rec = null;
  $('shopGo').textContent = 'GO!'; $('tryBtn').style.display = ''; $('overQuit').textContent = 'QUIT'; $('winGo').style.display = '';
  G.players = []; G.me = null;
  showTitle();
  if (message) { renderNetPanel(); show('wifi'); $('netErr').textContent = message; }
}
function renderNetPanel() {
  $('netErr').textContent = '';
  const ok = Net.available();
  $('netHostBtn').disabled = !ok; $('netJoinBtn').disabled = !ok; $('netCode').disabled = !ok;
  $('netHelp').style.display = ok ? 'none' : '';
}
function setupNetMenus() {
  if (!$('wifiBtn')) return;
  $('wifiBtn').style.display = Net.onPublicWebsite() || window.top !== window ? 'none' : '';   // no Wi-Fi games on a website or in the Artifact
  $('wifiBtn').onclick = () => { Sound.init(); Sound.play('click'); renderNetPanel(); show('wifi'); };
  $('netBack').onclick = () => showTitle();
  $('netHostBtn').onclick = async () => {
    Sound.init(); $('netErr').textContent = 'Starting...';
    try { await NetGame.host(); } catch (e) { $('netErr').textContent = e.message; }
  };
  const join = async () => {
    Sound.init();
    const code = $('netCode').value.replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) { $('netErr').textContent = 'Type the 4-digit code from the host\'s screen.'; return; }
    $('netErr').textContent = 'Joining...';
    try { await NetGame.join(code); } catch (e) { $('netErr').textContent = e.message; }
  };
  $('netJoinBtn').onclick = join;
  $('netCode').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') join(); });
  $('lLeave').onclick = () => leaveWifi();
  $('nmBack').onclick = () => closeNetMenu();
  $('nmLobby').onclick = () => { NetGame.menu = false; NetGame.toLobby(); };
  $('nmEnd').onclick = () => leaveWifi();
  $('nmSens').oninput = e => { save.sens = clamp(+e.target.value, 0.3, 3); writeSave(); };
}

// ---- Host: the background ticker ---------------------------------------------------------------------------------
// A hidden browser window stops drawing frames, which would freeze the game for every friend. A tiny timer in a
// Worker (allowed by the page's CSP as blob:) keeps the host's game going while its window is hidden.
let netTicker = null, netLastStep = 0;
function startHostTicker() {
  if (netTicker) return;
  try {
    netTicker = new Worker(URL.createObjectURL(new Blob(['setInterval(function () { postMessage(0); }, 16);'], { type: 'text/javascript' })));
    netTicker.onmessage = () => {
      const now = performance.now();
      if (now - netLastStep < 40) return;
      const dt = Math.min(0.05, (now - netLastStep) / 1000); netLastStep = now;
      try { step(dt); } catch (e) { console.error(e); } finally { Sound.endFrame(); }
    };
  } catch (e) { netTicker = null; }
}
function stopHostTicker() { if (netTicker) { netTicker.terminate(); netTicker = null; } }

// ---- The host collects what happens: sounds, messages and new lights go to the friends ---------------------------
// G.curP = the player whose buttons are being handled right now: a message about them goes only to them (the host's
// own only to the host's screen); anything else (a boss waking up, the radio) goes to everyone.
// G.muteFor = a friend's own gun sounds: their device already played them.
const LOCAL = {};
(function wrapForNet() {
  const route = (name, args) => {
    if (!Net.isHost || G.noRoute) return 'local';
    const p = G.curP;
    if (p && p.remote) { NetGame.say(p.id, name, args); return 'them'; }
    if (!p) NetGame.say(-1, name, args);
    return 'local';
  };
  for (const name of ['toast', 'banner', 'flashScreen', 'shake', 'noteSay', 'radioSay', 'bossTip', 'tip']) {
    const fn = window[name];
    LOCAL[name] = fn;
    window[name] = function (...args) {
      if (G.ghost && name === 'toast') return;   // a friend's own gun: the host tells them
      if (route(name, args.map(v => (typeof v === 'string' || typeof v === 'number' ? v : null))) === 'them') return;
      return fn.apply(this, args);
    };
  }
  const play = Sound.play;
  Sound.play = function (name, at, extra) {
    if (Net.isHost && typeof name === 'string') {
      const p = G.curP, pos = at && typeof at === 'object' && Number.isFinite(at.x);
      const r = NetGame.record();
      const target = !pos && p ? (p.remote ? p.id : null) : -1;   // a sound with no place belongs to someone
      const skip = p && p.remote && G.muteFor === p.id && (!pos || at === p) ? p.id : -1;
      if (target !== null && r.au.length < 120) r.au.push([name, pos ? r2(at.x) : null, pos ? r2(at.y) : null, target, skip]);
      if (p && p.remote && !pos) return;   // their sound, not the host's
    }
    return play.call(this, name, at, extra);
  };
  const zombie = Sound.zombie;
  Sound.zombie = function (z, kind) {
    if (Net.isHost && z && typeof z.type === 'string') { const r = NetGame.record(); if (r.zv.length < 40) r.zv.push([z.type, r2(z.voice || 1), r2(z.x), r2(z.y), kind, z.skin || '']); }
    return zombie.call(this, z, kind);
  };
  const light = window.addTempLight;
  window.addTempLight = function (x, y, col, r, k, life, kind = 'fire') {
    if (Net.isHost) { const R = NetGame.record(); if (R.nl.length < 10) R.nl.push([r2(x), r2(y), col, r, k, life, kind]); }
    return light.call(this, x, y, col, r, k, life, kind);
  };
  // a friend being bitten or blown up: their screen shakes, not everyone's
  const hurt = window.hurtPlayer;
  window.hurtPlayer = function (p, ...rest) { const was = G.curP; G.curP = p; try { return hurt.call(this, p, ...rest); } finally { G.curP = was; } };
})();

// ---- Checking what the host sends (a friend's screen must never freeze, crash or show HTML from a strange snapshot) --
const nNum = (v, lo, hi, d = 0) => { const x = +v; return Number.isFinite(x) ? clamp(x, lo, hi) : clamp(d, lo, hi); };
const nInt = (v, lo, hi, d = 0) => Math.floor(nNum(v, lo, hi, d));
const nStr = (v, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
const pickOf = (arr, i, d) => (Number.isInteger(i) && i >= 0 && i < arr.length ? arr[i] : d);
const nList = (v, max, rows = true) => (Array.isArray(v) ? v.slice(0, max).filter(a => !rows || Array.isArray(a)) : []);
const netCol = v => (typeof v === 'string' && v.length <= 32 && /^(#[0-9a-f]{3,8}|rgba?\([0-9., ]+\))$/i.test(v) ? v : undefined);
