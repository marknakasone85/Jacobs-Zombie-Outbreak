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
      if (M.kind[i] !== K_OPEN || (outdoors && !M.out[i])) continue;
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
    save.tipsOff = true;
    startLevel(lv); hideAll(); G.state = 'play'; G.godMode = true; G.banner = null;
    const p = G.me, s = bestSpot(o.outdoors);
    if (s) { p.x = s.x; p.y = s.y; p.a = s.a; }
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
  const scenes = {
    hospital: () => setup(byId('hospital'), 'shotgun', ['walker', 'walker', 'crawler', 'bloater', 'walker', 'runner', 'walker']),
    downtown: () => setup(byId('downtown'), 'smg', ['walker', 'riot', 'dog', 'bombie', 'walker', 'spitter', 'walker', 'runner'], { outdoors: true, fire: 10 }),
    subway: () => setup(byId('subway'), 'autoshotgun', ['rat', 'rat', 'rat', 'screamer', 'walker', 'bat', 'runner', 'rat']),
    mall: () => setup(byId('mall'), 'rifle', ['mannequin', 'mannequin', 'brute', 'walker', 'mannequin', 'walker'], { outdoors: true }),
    sewers: () => setup(byId('sewers'), 'flamer', ['slime', 'gator', 'rat', 'spider', 'walker', 'blob', 'rat'], { fire: 24 }),
    police: () => setup(byId('police'), 'rifle', ['walker', 'riot', 'dog', 'walker', 'walker', 'runner'], { fire: 10 }),
    school: () => setup(byId('school'), 'shotgun', ['walker', 'walker', 'crawler', 'spitter', 'walker'], { fire: 12 }),
    stadium: () => setup(byId('stadium'), 'autoshotgun', ['walker', 'brute', 'walker', 'runner', 'walker', 'bloater', 'walker'], { outdoors: true, fire: 12 }),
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
