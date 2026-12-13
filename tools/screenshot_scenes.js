'use strict';
// Scenes for the README pictures (tools/take_screenshots.py loads this after the game, with #scene in the address).
// Each one starts a level, finds a spot with a long view, puts zombies in front of you and fires a gun.
(function () {
  const scene = location.hash.slice(1);
  if (!scene) return;
  const byId = id => LEVELS.findIndex(L => L.id === id);
  // the spot (and direction) with the longest clear view, preferring outdoors when asked
  function bestSpot(outdoors) {
    const M = G.map, rnd = seeded(5);
    let best = null, bs = -1;
    for (let k = 0; k < 600; k++) {
      const x = 1 + Math.floor(rnd() * (M.w - 2)), y = 1 + Math.floor(rnd() * (M.h - 2)), i = y * M.w + x;
      if (M.kind[i] !== K_OPEN || (outdoors && !M.out[i]) || M.fh[i] > 0) continue;   // (on the ground: ledges have their own scene)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const d = rayDist(x + 0.5, y + 0.5, Math.cos(a), Math.sin(a), 20);
        const side = Math.min(rayDist(x + 0.5, y + 0.5, Math.cos(a + 0.5), Math.sin(a + 0.5), 20), rayDist(x + 0.5, y + 0.5, Math.cos(a - 0.5), Math.sin(a - 0.5), 20));
        const s = Math.min(d, 14) + side * 0.6;
        if (s > bs) { bs = s; best = { x: x + 0.5, y: y + 0.5, a }; }
      }
    }
    return best;
  }
  function setup(lv, gun, types, o = {}) {
    save.tipsOff = true; save.keysOff = true;
    startLevel(lv); hideAll(); G.state = 'play'; G.godMode = true; G.banner = null;
    const p = G.me, s = bestSpot(o.outdoors);
    if (s) { p.x = s.x; p.y = s.y; p.a = s.a; p.gz = p.viewZ = groundAt(p.x, p.y, p.r); }
    if (!p.owned.includes(gun)) p.owned.push(gun);
    p.weapon = gun; for (const k in p.ammo) p.ammo[k] = AMMO[k].max;
    for (const z of G.zombies) if (!z.T.boss) { z.x = -50; }
    types.forEach((t, k) => {
      const d = 2.6 + (k % 5) * 1.3 + rand(0.4), side = ((k * 7) % 5 - 2) * 0.75 + rand(-0.2, 0.2);
      const x = p.x + Math.cos(p.a) * d - Math.sin(p.a) * side, y = p.y + Math.sin(p.a) * d + Math.cos(p.a) * side;
      if (!cellFree(cellAt(x, y))) return;
      const z = spawnZombie(t, x, y, { awake: true }); if (z) { z.a = p.a + Math.PI; z.cd = 9; }
    });
    for (let i = 0; i < 20; i++) step(1 / 60);
    mouseDown = true;
    for (let i = 0; i < (o.fire || 14); i++) step(1 / 60);
    mouseDown = false;
    G.banner = null; G.look = null;   // no big banner or crosshair label in these pictures
    window.step = () => {};   // freeze the moment
  }
  // Up high (1.0): the roof edge with the longest view down onto open ground, zombies below, aiming down at them.
  function ledgeSpot(min) {
    const M = G.map;
    let best = null, bs = -1;
    for (let i = 0; i < M.fh.length; i++) {
      if (M.kind[i] !== K_OPEN || M.fh[i] < min) continue;
      const x = i % M.w + 0.5, y = Math.floor(i / M.w) + 0.5;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
        const ahead = cellAt(x + Math.cos(a) * 1.2, y + Math.sin(a) * 1.2);
        if (ahead < 0 || M.kind[ahead] !== K_OPEN || M.fh[ahead] > 0) continue;   // the edge right in front
        const d = rayDist(x, y, Math.cos(a), Math.sin(a), 20);
        if (d > bs) { bs = d; best = { x, y, a }; }
      }
    }
    return best;
  }
  function crowd(p, types, d0, step) {
    types.forEach((t, k) => {
      const d = d0 + (k % 5) * step + rand(0.4), side = ((k * 7) % 5 - 2) * 0.8 + rand(-0.2, 0.2);
      const x = p.x + Math.cos(p.a) * d - Math.sin(p.a) * side, y = p.y + Math.sin(p.a) * d + Math.cos(p.a) * side;
      if (!cellFree(cellAt(x, y)) || floorAt(x, y) > 0) return;
      const z = spawnZombie(t, x, y, { awake: true }); if (z) { z.a = p.a + Math.PI; z.cd = 9; }
    });
  }
  function aimDown(p) {   // at the chest of the nearest one in front
    let best = null, bd = 1e9;
    for (const z of G.zombies) { if (z.state === 'dead' || z.x < 0) continue; const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < bd && Math.abs(angDiff(p.a, Math.atan2(z.y - p.y, z.x - p.x))) < 0.4) { bd = d; best = z; } }
    if (best) { const b = zBody(best); p.pitch = Math.atan(((b.lo + b.hi) / 2 - eyeOf(p)) / bd); }
  }
  const scenes = {
    highground: () => {   // Downtown's rooftops: shooting down into the plaza
      save.tipsOff = true; save.keysOff = true;
      startLevel(byId('downtown')); hideAll(); G.state = 'play'; G.godMode = true; G.banner = null;
      const p = G.me, s = ledgeSpot(1);
      if (s) { p.x = s.x - Math.cos(s.a) * 0.55; p.y = s.y - Math.sin(s.a) * 0.55; p.a = s.a; p.gz = p.viewZ = groundAt(p.x, p.y, p.r); }   // a step back from the edge
      p.owned.push('smg'); p.weapon = 'smg'; for (const k in p.ammo) p.ammo[k] = AMMO[k].max;
      save.aimAuto = true;   // looking straight ahead (the roof edge and the drop in front), the aim help aims down
      for (const z of G.zombies) if (!z.T.boss) z.x = -50;
      crowd(p, ['walker', 'runner', 'walker', 'riot', 'walker', 'dog', 'walker', 'walker'], 3.2, 1.4);
      for (let i = 0; i < 20; i++) step(1 / 60);
      mouseDown = true; for (let i = 0; i < 10; i++) step(1 / 60); mouseDown = false;
      G.banner = null; G.look = null; window.step = () => {};
    },
    turret: () => {   // Army Bunker: on the mounted gun in the tower, the horde coming through the yard
      save.tipsOff = true; save.keysOff = true;
      startLevel(byId('bunker')); hideAll(); G.state = 'play'; G.godMode = true; G.banner = null;
      const p = G.me, t = G.turrets[0];
      p.x = t.x - Math.cos(t.a) * 0.62; p.y = t.y - Math.sin(t.a) * 0.62; p.gz = p.viewZ = t.d.gz; p.a = t.a;
      turretUse(p); G.banner = null; G.tip = null; G.tipQ = [];
      for (const z of G.zombies) if (!z.T.boss) z.x = -50;
      G.horde = null;
      crowd(p, ['walker', 'runner', 'walker', 'brute', 'walker', 'runner', 'walker', 'walker', 'runner', 'walker'], 4, 1.6);
      for (let i = 0; i < 20; i++) step(1 / 60);
      aimDown(p);
      mouseDown = true; for (let i = 0; i < 40; i++) { aimDown(p); step(1 / 60); } mouseDown = false;
      t.heat = Math.max(t.heat, 0.4); t.flash = 1;
      for (const m of G.toasts) m.t = 9; G.tip = null; G.tipQ = [];
      G.banner = null; G.look = null; window.step = () => {};
    },
    hospital: () => setup(byId('hospital'), 'shotgun', ['walker', 'walker', 'crawler', 'bloater', 'walker', 'runner', 'walker']),
    downtown: () => setup(byId('downtown'), 'smg', ['walker', 'riot', 'dog', 'bombie', 'walker', 'spitter', 'walker', 'runner'], { outdoors: true, fire: 10 }),
    subway: () => setup(byId('subway'), 'autoshotgun', ['rat', 'rat', 'rat', 'screamer', 'walker', 'bat', 'runner', 'rat']),
    mall: () => setup(byId('mall'), 'rifle', ['mannequin', 'mannequin', 'brute', 'walker', 'mannequin', 'walker'], { outdoors: true }),
    sewers: () => setup(byId('sewers'), 'flamer', ['slime', 'gator', 'rat', 'spider', 'walker', 'blob', 'rat'], { fire: 24 }),
    police: () => setup(byId('police'), 'rifle', ['walker', 'riot', 'dog', 'walker', 'walker', 'runner'], { fire: 10 }),
    school: () => setup(byId('school'), 'shotgun', ['walker', 'walker', 'crawler', 'spitter', 'walker'], { fire: 12 }),
    stadium: () => {   // up in the stands (1.0), looking down on the field: THE LINEBACKER and his team coming
      save.tipsOff = true; save.keysOff = true;
      startLevel(byId('stadium')); hideAll(); G.state = 'play'; G.godMode = true; G.banner = null;
      const M = G.map, p = G.me;
      let best = null, bs = -1;
      for (let i = 0; i < M.fh.length; i++) {
        if (M.kind[i] !== K_OPEN || M.fh[i] < 0.75 || M.fh[i] > 1.25) continue;
        const x = i % M.w + 0.5, y = Math.floor(i / M.w) + 0.5;
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          if (floorAt(x + Math.cos(a) * 3, y + Math.sin(a) * 3) > 0.01) continue;   // the field in front, below
          const d = rayDist(x, y, Math.cos(a), Math.sin(a), 20);
          if (d > bs) { bs = d; best = { x, y, a }; }
        }
      }
      if (best) { p.x = best.x; p.y = best.y; p.a = best.a; p.gz = p.viewZ = groundAt(p.x, p.y, p.r); }
      p.owned.push('autoshotgun'); p.weapon = 'autoshotgun'; for (const k in p.ammo) p.ammo[k] = AMMO[k].max;
      save.aimAuto = true;
      for (const z of G.zombies) if (!z.T.boss) z.x = -50;
      const boss = G.zombies.find(z => z.T.boss);
      if (boss) { boss.x = p.x + Math.cos(p.a) * 7.5; boss.y = p.y + Math.sin(p.a) * 7.5; boss.gz = floorAt(boss.x, boss.y); boss.a = p.a + Math.PI; }
      crowd(p, ['walker', 'runner', 'walker', 'brute', 'walker', 'walker'], 3.5, 1.3);
      for (let i = 0; i < 20; i++) step(1 / 60);
      mouseDown = true; for (let i = 0; i < 12; i++) step(1 / 60); mouseDown = false;
      G.banner = null; G.look = null; window.step = () => {};
    },
    power: () => setup(byId('power'), 'laser', ['walker', 'slime', 'walker', 'spider', 'brute', 'walker'], { fire: 3 }),
    airport: () => setup(byId('airport'), 'rocket', ['walker', 'walker', 'dog', 'brute', 'walker', 'mannequin', 'walker'], { fire: 14 }),
    bunker: () => setup(byId('bunker'), 'minigun', ['walker', 'riot', 'walker', 'mannequin', 'brute', 'walker', 'runner'], { fire: 16 }),
    highway: () => {   // driving: the dashboard, a crowd on the road ahead, the health bars of the ones just hit
      save.tipsOff = true;
      startLevel(byId('highway')); hideAll(); G.state = 'play'; G.godMode = true; G.banner = null;
      const p = G.me, s = bestSpot(true);
      if (s) { p.x = s.x; p.y = s.y; p.car.a = s.a; p.a = s.a; }
      for (const z of G.zombies) if (!z.T.boss) z.x = -50;
      ['walker', 'walker', 'runner', 'brute', 'walker', 'walker', 'dog', 'walker'].forEach((t, k) => {
        const d = 4.2 + (k % 4) * 1.5 + rand(0.4), side = ((k * 3) % 5 - 2) * 0.8 + rand(-0.2, 0.2);
        const x = p.x + Math.cos(p.a) * d - Math.sin(p.a) * side, y = p.y + Math.sin(p.a) * d + Math.cos(p.a) * side;
        if (cellFree(cellAt(x, y))) { const z = spawnZombie(t, x, y, { awake: true }); if (z) { z.a = p.a + Math.PI; z.cd = 9; z.T = Object.assign({}, z.T, { speed: 0.2 }); } }
      });
      p.weapon = 'magnum'; if (!p.owned.includes('magnum')) p.owned.push('magnum'); p.ammo.bullets = 200;
      p.car.v = 0; p.car.steer = 0;   // standing still while it's set up (the speedometer shows speed at the end)
      for (let i = 0; i < 10; i++) step(1 / 60);
      const zs = G.zombies.filter(z => z.x > 0 && z.state !== 'dead').sort((u, v) => Math.hypot(u.x - p.x, u.y - p.y) - Math.hypot(v.x - p.x, v.y - p.y));
      for (const z of zs.slice(0, 3)) { hurtZombie(z, z.maxHp * 0.45, p, {}); }
      for (let i = 0; i < 30; i++) { step(1 / 60); p.car.v = 0; }   // the hit flash fades, the bars stay
      mouseDown = true; for (let i = 0; i < 3; i++) { step(1 / 60); p.car.v = 0; } mouseDown = false;
      p.car.v = 6.5; p.car.steer = 0.2;
      G.banner = null; G.look = null; G.tip = null; G.tipQ = [];
      window.step = () => {};
    },
    lab: () => setup(byId('lab'), 'rocket', ['walker', 'brute', 'walker', 'spitter', 'bombie', 'walker', 'runner', 'walker'], { outdoors: true, fire: 18 }),
    boss: () => {
      const lv = byId('hospital');
      setup(lv, 'minigun', ['walker', 'walker'], { fire: 2 });
      const p = G.me, b = G.zombies.find(z => z.T.boss);
      if (b) { b.x = p.x + Math.cos(p.a) * 3.2; b.y = p.y + Math.sin(p.a) * 3.2; b.state = 'chase'; G.boss = b; b.hp = b.maxHp * 0.62; b.spec = 0.5; G.guideT = 0; updateGuide(0); }
      window.step = () => {};
    },
    // the help: the objective and its arrow, the route on the minimap, what's under the crosshair, a tip
    help: () => {
      save.tipsOff = true;
      startLevel(byId('hospital')); hideAll(); G.state = 'play'; G.godMode = true; G.banner = null;
      const p = G.me, crate = G.decor.find(d => d.name === 'crate' && Math.hypot(d.x - p.x, d.y - p.y) < 12) || G.decor.find(d => d.name === 'crate');
      for (let a = 0; a < 6.28; a += 0.1) {
        const x = crate.x + Math.cos(a) * 2.2, y = crate.y + Math.sin(a) * 2.2, c = cellAt(x, y);
        if (cellFree(c) && !(G.solid[c] && G.solid[c].length) && canSee(x, y, crate.x, crate.y)) { p.x = x; p.y = y; p.a = a + Math.PI + 0.04; break; }
      }
      for (let i = 0; i < 30; i++) step(1 / 60);
      G.tip = { id: 'crate', msg: TIPS.crate, t: 1 };
      window.step = () => {};
    },
    map: () => { save.beaten = [0, 1]; startMap(2, null); G.mapT = 6; G.mapChar = 70; window.step = () => {}; },
    shop: () => { save.player.coins = 820; save.player.owned.push('bat', 'shotgun'); save.player.up = { hp: 2, plate: 1, dmg: 0, bag: 0 }; save.player.maxHp = 150; save.player.armor = 25; G.state = 'title'; G.shopTab = 'up'; showShop(null); },   // the upgrades tab (v0.10)
  };
  addEventListener('load', () => setTimeout(() => { try { (scenes[scene] || (() => {}))(); } catch (e) { document.title = 'ERROR ' + e; } }, 50));
})();
