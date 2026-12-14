'use strict';
// Everything drawn on top of the 3D view, at 960x540: the weapon in your hands (on the low-res view), health,
// armor, ammo, coins, the kill counter, keycards, the boss bar, the minimap, messages and the touch buttons.

// ---- Messages ----
function toast(msg, col = '#fff') {
  const last = G.toasts[G.toasts.length - 1];
  if (last && last.msg === msg) { last.t = 0; return; }
  G.toasts.push({ msg, col, t: 0 });
  if (G.toasts.length > 3) G.toasts.shift();
}
function banner(title, sub = '') { G.banner = { title, sub, t: 0 }; }
function flashScreen(col, a) { G.flashCol = col; G.flashA = Math.max(G.flashA || 0, a); }
function shake(a) { G.shake = Math.max(G.shake, a); }

// ---- The weapon in your hands (drawn on the low-res view so it matches the pixels) ----
function drawHands(vc, p) {
  if (p.dead) return;
  const lower = p.switchT > 0 ? (1 - Math.abs(p.switchT - 0.15) / 0.15) * 120 : 0;
  const bx = Math.sin(p.bob) * 7 * p.bobAmt, by = Math.abs(Math.cos(p.bob)) * 6 * p.bobAmt;
  vc.save();
  vc.imageSmoothingEnabled = false;
  if (p.jabT >= 0 && typeof drawGunView === 'function') {   // the quick punch: the gun dips, the brass-knuckle fist goes out
    vc.translate(bx, by + 80 * Math.sin(Math.min(1, p.jabT) * Math.PI));
    gunView(vc, p);
    vc.restore(); vc.save();
    try { drawGunView(vc, 'knuckles', { t: G.time, swing: p.jabT }); } catch (e) { /* no fist */ }
    vc.restore();
    return;
  }
  if (p.throwT >= 0) {
    vc.translate(bx, by + 90 * Math.min(1, p.throwT * 4));
    gunView(vc, p);
    vc.restore(); vc.save();
    if (typeof drawThrowHand === 'function') drawThrowHand(vc, p.throwT);
    vc.restore();
    return;
  }
  vc.translate(Math.round(bx), Math.round(by + lower));
  gunView(vc, p);
  vc.restore();
}
function gunView(vc, p) {
  const s = { t: G.time, kick: p.kick, flash: p.flash, swing: p.swing, spin: p.spin };
  if (typeof drawGunView === 'function') { try { drawGunView(vc, p.weapon, s); return; } catch (e) { /* fall back below */ } }
  vc.fillStyle = '#333'; vc.fillRect(220, 200 + p.kick * 8, 40, 70);
  if (p.flash > 0) { vc.fillStyle = '#ffe680'; vc.fillRect(228, 185, 24, 16); }
}

// ---- The HUD ----
function drawHUD(c, p) {
  const L = G.level, touchUI = touch.on;
  // hurt: red edges; low health: a slow red pulse
  const pain = Math.max(p.hurtT * 2, p.hp < 30 && !p.dead ? 0.25 + Math.sin(G.time * 5) * 0.12 : 0);
  if (pain > 0) {
    const g = c.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
    g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(200,0,0,${Math.min(0.75, pain)})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  drawZombieBars(c);
  drawDmgNums(c);
  drawFriendTags(c);
  if (G.flashA > 0) { c.globalAlpha = Math.min(0.6, G.flashA); c.fillStyle = G.flashCol; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
  if (p.dead) { drawDeathOverlay(c, p); return; }   // the death scene (js/death.js)
  // where a hit came from
  if (p.hitT > 0) {
    const rel = angDiff(p.a, p.hitFrom);
    c.save(); c.translate(W / 2, H / 2); c.rotate(rel);
    c.globalAlpha = Math.min(1, p.hitT * 1.5); c.fillStyle = '#ff2a2a';
    c.beginPath(); c.moveTo(-34, -150); c.lineTo(34, -150); c.lineTo(0, -178); c.closePath(); c.fill();
    c.restore(); c.globalAlpha = 1;
  }
  // crosshair (red when a zombie is in it); the scope has its own
  const cx = W / 2, cy = H / 2, on = G.aimOn, scoped = SCOPED.has(p.weapon) && p.aimK > 0.6;
  if (!scoped) {
    c.strokeStyle = on ? '#ff4040' : 'rgba(255,255,255,0.85)'; c.lineWidth = 2;
  const gap = 5 + p.kick * 6;
  c.beginPath();
  c.moveTo(cx - gap - 7, cy); c.lineTo(cx - gap, cy); c.moveTo(cx + gap, cy); c.lineTo(cx + gap + 7, cy);
  c.moveTo(cx, cy - gap - 7); c.lineTo(cx, cy - gap); c.moveTo(cx, cy + gap); c.lineTo(cx, cy + gap + 7);
  c.stroke();
  circle(c, cx, cy, 1.5, on ? '#ff4040' : '#fff');
  if (on === 'head') { c.strokeStyle = '#ffd23f'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, gap + 11, 0, Math.PI * 2); c.stroke(); }   // on a head
  }
  if (G.hitMark > 0) {   // a shot landed (gold on the head)
    c.strokeStyle = G.hitHead ? '#ffd23f' : G.hitKill ? '#ff3030' : '#ffffff'; c.lineWidth = G.hitKill || G.hitHead ? 3 : 2;
    c.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.moveTo(cx + sx * 8, cy + sy * 8); c.lineTo(cx + sx * 15, cy + sy * 15); }
    c.stroke();
  }

  if (G.headPop > 0) {   // HEADSHOT! (a kill with a hit on the head)
    const k = G.headPop, s = 1 + Math.max(0, k - 0.75) * 2;
    c.globalAlpha = Math.min(1, k * 2.5);
    c.save(); c.translate(cx, cy - 46); c.scale(s, s);
    text(c, 'HEADSHOT!', 0, 0, { size: 20, font: FONT, color: '#ffd23f', stroke: '#000', lw: 5 });
    c.restore(); c.globalAlpha = 1;
  }
  drawLookLabel(c, p);

  // health and armor (bottom left)
  const bx = touchUI ? 150 : 18, by = H - 64;
  fillRR(c, bx, by, 250, 52, 12, 'rgba(8,10,14,0.62)');
  c.fillStyle = '#ff4a5a'; heartPath(c, bx + 26, by + 9, 22); c.fill();
  text(c, Math.ceil(p.hp), bx + 72, by + 22, { size: 24, color: p.hp < 30 ? '#ff6a6a' : '#fff', align: 'center' });
  bar(c, bx + 50, by + 38, 48, 6, p.hp / p.maxHp, '#ff4a5a');
  drawShieldIcon(c, bx + 128, by + 21, 13);
  text(c, Math.ceil(p.armor), bx + 176, by + 22, { size: 24, color: p.armor > 0 ? '#9fd0ff' : '#6a7890' });
  bar(c, bx + 152, by + 38, 48, 6, p.armor / MAX_ARMOR, '#5ab0ff');

  // weapon and ammo (bottom right)
  const wp = WEAPONS[p.nextWeapon || p.weapon];
  const rx = touchUI ? 410 : W - 268, ry = H - 64;
  fillRR(c, rx, ry, 250, 52, 12, 'rgba(8,10,14,0.62)');
  if (typeof drawGunIcon === 'function') drawGunIcon(c, p.nextWeapon || p.weapon, rx + 8, ry + 8, 86, 36);
  text(c, wp.name.toUpperCase(), rx + 166, ry + 14, { size: 10, color: '#b8c2d8', font: FONT });
  if (wp.ammo) {
    const A = AMMO[wp.ammo], n = p.ammo[wp.ammo], low = n <= ammoMax(p, wp.ammo) * 0.06, blink = low && Math.sin(G.time * 9) > 0;
    text(c, n, rx + 150, ry + 35, { size: 22, color: !n ? '#ff5a5a' : blink ? '#ff9a3a' : A.col });
    text(c, n ? (low ? 'LOW!' : A.name) : 'EMPTY', rx + 214, ry + 36, { size: 9, color: low || !n ? '#ff7a59' : '#8a94aa' });
  } else text(c, wp.melee ? 'MELEE' : '∞', rx + 166, ry + 35, { size: wp.melee ? 16 : 26, color: '#d8e0f0' });
  // grenades (on phones the count is on the NADE button)
  const gx = rx - 64;
  if (!touchUI) {
  fillRR(c, gx, ry, 56, 52, 12, 'rgba(8,10,14,0.62)');
  if (typeof drawGunIcon === 'function') drawGunIcon(c, 'grenade', gx + 6, ry + 6, 26, 26);
  text(c, p.grenades, gx + 40, ry + 20, { size: 16, color: p.grenades ? '#7CFC4A' : '#666' });
  text(c, 'G', gx + 28, ry + 42, { size: 9, color: '#8a94aa' });
  }

  // level name, your keycards, kill counter, coins (top)
  const nx = touchUI ? 70 : 18;
  text(c, L.name.toUpperCase(), nx, 22, { size: 13, align: 'left', color: '#d8e0f0', stroke: 'rgba(0,0,0,0.7)', lw: 4 });
  drawKeycards(c, p, nx + c.measureText(L.name.toUpperCase()).width + 16, 22);
  const left = G.zombies.filter(z => z.state !== 'dead').length;
  fillRR(c, W / 2 - 74, 8, 148, 30, 10, 'rgba(8,10,14,0.62)');
  drawSkull(c, W / 2 - 52, 23, 9);
  text(c, `${G.kills} / ${G.killGoal}`, W / 2 + 10, 24, { size: 15, color: '#e8eef8' });
  if (left === 0 && !G.allDead && !(G.horde && G.horde.list.length)) { G.allDead = true; toast('EVERY ZOMBIE IS GONE!', '#7CFC4A'); }   // (not with a horde still to come)
  drawGoal(c, p);
  const coinsX = touchUI ? W - 170 : W - 20;
  drawCoin(c, coinsX - 92, 24, 11, 1);
  text(c, p.coins, coinsX, 24, { size: 18, align: 'right', color: p.coinFlash > 0 ? '#fff6c8' : '#ffd23f', stroke: 'rgba(0,0,0,0.7)', lw: 4 });

  // the boss
  if (G.boss && G.boss.state !== 'dead') {
    const z = G.boss, bw = 420, x0 = W / 2 - bw / 2, y0 = 92;
    text(c, z.T.name, W / 2, y0, { size: 14, font: FONT, color: '#ff8a8a', stroke: '#000', lw: 4 });
    fillRR(c, x0, y0 + 10, bw, 12, 6, 'rgba(0,0,0,0.6)');
    fillRR(c, x0 + 2, y0 + 12, (bw - 4) * clamp(z.hp / z.maxHp, 0, 1), 8, 4, '#e8323a');
  }
  // minimap
  if (G.showMap === 1) drawMinimap(c, p, touchUI ? 92 : W - 92, touchUI ? 142 : 126, touchUI ? 58 : 70);
  if (G.showMap === 2) drawBigMap(c, p);

  // messages
  G.toasts.forEach((m, i) => {
    const a = clamp(3 - m.t, 0, 1);
    c.globalAlpha = a;
    text(c, m.msg, W / 2, 98 + i * 26 + (G.boss ? 40 : 0), { size: 15, color: m.col, stroke: 'rgba(0,0,0,0.85)', lw: 5 });
    c.globalAlpha = 1;
  });
  if (G.banner) {
    const b = G.banner, a = clamp(Math.min(b.t * 4, 3.2 - b.t), 0, 1), s = 1 + Math.max(0, 0.25 - b.t) * 1.5;
    c.globalAlpha = a;
    c.save(); c.translate(W / 2, H * 0.32); c.scale(s, s);
    text(c, b.title, 0, 0, { size: 38, font: SPOOKY, color: '#ffd23f', stroke: '#000', lw: 7 });
    if (b.sub) text(c, b.sub, 0, 36, { size: 15, color: '#fff', stroke: '#000', lw: 5 });
    c.restore(); c.globalAlpha = 1;
  }
  drawTip(c);
  if (p.mount) drawTurretHud(c, p); else drawWeaponBar(c, p);   // on a mounted gun: its heat instead (js/turret.js)
  drawKeyGuide(c, p);
  if (touchUI) drawTouch(c);
}
// Your keycards, next to the place's name (1.0.4, the owner: "some indicator of what color keys you have, maybe in the
// top left, just so you know"): the ones you have in their colour, the ones still to find in this level as outlines.
function drawKeycards(c, p, x, y) {
  const want = ['red', 'blue', 'yellow'].filter(k => p.keys[k] || (G.levelKeys || []).includes(k));
  for (const k of want) {
    const has = !!p.keys[k], col = KEY_COLS[k];
    fillRR(c, x - 1, y - 9, 28, 18, 4, 'rgba(0,0,0,0.6)');
    if (has) {
      fillRR(c, x, y - 8, 26, 16, 3, col);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 3, y - 4, 20, 3);   // the stripe
      c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(x + 4, y + 2, 7, 3);   // the chip
    } else {
      c.strokeStyle = col; c.globalAlpha = 0.75; c.lineWidth = 1.5; c.setLineDash([3, 2]);
      c.beginPath(); c.roundRect ? c.roundRect(x + 0.75, y - 7.25, 24.5, 14.5, 3) : c.rect(x + 0.75, y - 7.25, 24.5, 14.5); c.stroke();
      c.setLineDash([]); c.globalAlpha = 1;
    }
    x += 32;
  }
}
function bar(c, x, y, w, h, f, col) { fillRR(c, x, y, w, h, h / 2, 'rgba(255,255,255,0.12)'); if (f > 0) fillRR(c, x, y, Math.max(h, w * clamp(f, 0, 1)), h, h / 2, col); }
function drawShieldIcon(c, x, y, s) {
  c.fillStyle = '#5ab0ff';
  c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y - s * 0.6); c.lineTo(x + s * 0.8, y + s * 0.4); c.lineTo(x, y + s); c.lineTo(x - s * 0.8, y + s * 0.4); c.lineTo(x - s, y - s * 0.6); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.moveTo(x, y - s * 0.7); c.lineTo(x + s * 0.6, y - s * 0.45); c.lineTo(x, y + s * 0.2); c.closePath(); c.fill();
}
function drawSkull(c, x, y, r) {
  circle(c, x, y - r * 0.15, r, '#e8eef8');
  c.fillStyle = '#e8eef8'; c.fillRect(x - r * 0.55, y + r * 0.4, r * 1.1, r * 0.6);
  circle(c, x - r * 0.38, y - r * 0.1, r * 0.28, '#10141c'); circle(c, x + r * 0.38, y - r * 0.1, r * 0.28, '#10141c');
}

// A small round map that turns with you (forward = up).
// The minimap, turned so that up is the way you face. Zombies are red dots (awake ones only, unless you have the
// sensor). Keycards are little keys (1.0.4: a red keycard used to be a red dot, like the zombies, and confused people).
function drawMinimap(c, p, mx, my, R) {
  const M = G.map, sens = hasSensor(), S = sens ? 5.5 : 7;   // the sensor sees further: a little zoomed out
  c.save();
  c.beginPath(); c.arc(mx, my, R, 0, Math.PI * 2); c.fillStyle = sens ? 'rgba(4,14,8,0.74)' : 'rgba(6,10,8,0.7)'; c.fill(); c.clip();
  c.translate(mx, my); c.rotate(-p.a - Math.PI / 2);
  const span = Math.ceil(R / S) + 1, pcx = p.x | 0, pcy = p.y | 0;
  for (let y = pcy - span; y <= pcy + span; y++) for (let x = pcx - span; x <= pcx + span; x++) {
    if (x < 0 || y < 0 || x >= M.w || y >= M.h) continue;
    const i = y * M.w + x;
    let dim = false;   // the sensor shows the walls near you that you haven't seen yet, fainter
    if (!M.seen[i] && !(M.kind[i] && seenNear(i))) { if (!sens || !M.kind[i]) continue; dim = true; }
    const k = M.kind[i];
    let col = null;
    if (k === K_WALL) col = '#8fa89a';
    else if (k === K_DOOR) { const d = M.door[i]; col = d.exit ? (G.bossAlive ? '#ff5a5a' : '#7CFC4A') : d.lock ? KEY_COLS[d.lock] : d.secret ? '#8fa89a' : '#c9a35a'; }
    else if (M.fh[i] > 0) col = `rgba(150,170,200,${0.25 + Math.min(1, M.fh[i]) * 0.3})`;   // a ledge or a stair (lighter = higher)
    else if (M.water[i]) col = 'rgba(70,110,90,0.5)';
    else if (M.out[i]) col = 'rgba(60,70,90,0.35)';
    if (!col) continue;
    if (dim) c.globalAlpha = 0.38;
    c.fillStyle = col; c.fillRect((x - p.x) * S, (y - p.y) * S, S + 0.5, S + 0.5);
    if (dim) c.globalAlpha = 1;
  }
  if (sens) {   // the sweep going round (it doesn't move anything: the sensor sees everything all the time)
    const a = G.time * 2.4;
    c.fillStyle = 'rgba(80,255,120,0.07)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R * 1.5, a - 0.7, a); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(120,255,150,0.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R * 1.5, Math.sin(a) * R * 1.5); c.stroke();
  }
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.gone || Math.abs(z.x - p.x) > span || Math.abs(z.y - p.y) > span) continue;
    const awake = z.state !== 'idle' && z.state !== 'hang';
    if (!awake && !sens) continue;
    mapZombie(c, (z.x - p.x) * S, (z.y - p.y) * S, z, awake, sens);
  }
  // Wi-Fi friends: a dot in their colour (P2 blue, P3 yellow, P4 purple)
  for (const q of G.players) {
    if (q === p || q.dead || Math.abs(q.x - p.x) > span || Math.abs(q.y - p.y) > span) continue;
    circle(c, (q.x - p.x) * S, (q.y - p.y) * S, 4.5, '#000'); circle(c, (q.x - p.x) * S, (q.y - p.y) * S, 3.2, ['#ff7a59', '#5ab0ff', '#ffd23f', '#c78bff'][q.id & 3]);
  }
  c.restore();
  // things drawn upright (keys, the sensor's icons): placed where the turned map puts them
  const rot = -p.a - Math.PI / 2, cr = Math.cos(rot), sr = Math.sin(rot);
  const at = (x, y) => { const dx = (x - p.x) * S, dy = (y - p.y) * S; return [mx + dx * cr - dy * sr, my + dx * sr + dy * cr]; };
  const inside = (q, r = 0) => Math.hypot(q[0] - mx, q[1] - my) < R - 3 - r;
  c.save(); c.beginPath(); c.arc(mx, my, R, 0, Math.PI * 2); c.clip();
  if (sens) sensorMarks(c, p, at, q => inside(q));
  for (const it of G.items) if (it.I && it.I.key && (sens || M.seen[cellAt(it.x, it.y)])) { const q = at(it.x, it.y); if (inside(q, 4)) mapKey(c, q[0], q[1], KEY_COLS[it.I.key]); }
  c.restore();
  drawGoalOnMinimap(c, p, mx, my, R, S);
  // you: an arrow pointing up
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(mx, my - 6); c.lineTo(mx + 4.5, my + 5); c.lineTo(mx, my + 2.5); c.lineTo(mx - 4.5, my + 5); c.closePath(); c.fill();
  c.strokeStyle = sens ? 'rgba(90,255,130,0.5)' : 'rgba(255,255,255,0.25)'; c.lineWidth = 2; c.beginPath(); c.arc(mx, my, R, 0, Math.PI * 2); c.stroke();
  if (sens) { text(c, 'SENSOR', mx, my + R - 8, { size: 9, color: 'rgba(140,255,170,0.85)', stroke: '#000', lw: 3 }); if (!save.tips.sensor) tip('sensor'); }
}

// ---- The Zombie Sensor (1.0.4; the upgrade is in UPGRADES, js/game.js; bought in the shop from level 3) ----
// The map shows everything near you, where it really is, even behind walls and in rooms you haven't been to: every
// zombie (asleep ones as rings), keycards, health, armor, ammo, grenades, coins, guns (a hidden gun too), things you
// can still search, and secret walls (a gold ?). Only on this device: a Wi-Fi friend's sensor is their own upgrade,
// drawn from the zombies and items the host sends anyway.
const hasSensor = () => upLevel(save.player, 'sensor') > 0;
const SENSOR_BIG = 15;   // how far it reaches on the big map (cells)
// A zombie's dot: bigger for big ones and bosses (a pulsing ring), a ring when it's asleep (only the sensor shows those).
function mapZombie(c, x, y, z, awake, sens) {
  const r = z.T.boss ? 4.2 : z.T.heavy ? 3 : z.T.small ? 1.6 : 2.2;
  if (z.T.boss) { c.strokeStyle = `rgba(255,60,60,${0.5 + 0.4 * Math.sin(G.time * 7)})`; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, r + 3.5, 0, Math.PI * 2); c.stroke(); }
  if (!awake) { c.strokeStyle = 'rgba(255,110,95,0.85)'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); return; }
  if (sens) circle(c, x, y, r + 0.9, 'rgba(0,0,0,0.75)');
  circle(c, x, y, r, z.T.boss ? '#ff2a2a' : '#ff6a5a');
}
// A keycard on the map: a little key in its colour with a black edge, never a plain dot.
function mapKey(c, x, y, col) {
  c.save(); c.translate(Math.round(x), Math.round(y));
  c.fillStyle = '#000'; c.beginPath(); c.arc(-3, 0, 4.4, 0, Math.PI * 2); c.fill(); c.fillRect(-1, -2.4, 10, 6.4);
  c.fillStyle = col; c.beginPath(); c.arc(-3, 0, 3.1, 0, Math.PI * 2); c.fill();
  c.fillRect(-0.5, -1.1, 8.4, 2.2); c.fillRect(4.6, 1, 1.6, 2.4); c.fillRect(6.9, 1, 1.6, 1.8);
  c.fillStyle = '#000'; c.beginPath(); c.arc(-3, 0, 1.15, 0, Math.PI * 2); c.fill();
  c.restore();
}
// The sensor's icons, upright, at at(x, y) (screen), if ok(spot).
function sensorMarks(c, p, at, ok, k = 1) {
  const M = G.map;
  for (const d of G.decor) {   // things you can still search (desks, cars, lockers...): a brown box
    if (!d.prop || !d.prop.search || d.searched) continue;
    const q = at(d.x, d.y); if (!ok(q)) continue;
    c.strokeStyle = '#000'; c.lineWidth = 3; c.strokeRect(q[0] - 2.5 * k, q[1] - 2.5 * k, 5 * k, 5 * k);
    c.strokeStyle = '#c99a5a'; c.lineWidth = 1.4; c.strokeRect(q[0] - 2.5 * k, q[1] - 2.5 * k, 5 * k, 5 * k);
  }
  for (const d of G.doors) {   // secret walls not found yet: a gold ?
    if (!d.secret || d.found || d.open > 0.5) continue;
    const q = at(d.x + 0.5, d.y + 0.5); if (!ok(q)) continue;
    text(c, '?', q[0], q[1], { size: 11 * k, color: '#ffd23f', stroke: '#000', lw: 3 });
  }
  for (const it of G.items) {
    const I = it.I || {}; if (I.key) continue;   // (keys: mapKey)
    const q = at(it.x, it.y); if (!ok(q)) continue;
    const x = q[0], y = q[1];
    if (it.wpn) { star(c, x, y, 4.2 * k, '#000'); star(c, x, y, 3 * k, '#ffffff'); }   // a gun
    else if (I.heal) { c.fillStyle = '#000'; c.fillRect(x - 3.5 * k, y - 1.6 * k, 7 * k, 3.2 * k); c.fillRect(x - 1.6 * k, y - 3.5 * k, 3.2 * k, 7 * k); c.fillStyle = '#3aff6a'; c.fillRect(x - 2.6 * k, y - 0.8 * k, 5.2 * k, 1.6 * k); c.fillRect(x - 0.8 * k, y - 2.6 * k, 1.6 * k, 5.2 * k); }
    else if (I.armor) box(c, x, y, 2.2 * k, '#4aa8ff');
    else if (I.ammo) box(c, x, y, 1.8 * k, '#ffd23f');
    else if (I.nades) box(c, x, y, 1.8 * k, '#8aa83a');
    else if (I.coins) box(c, x, y, I.coins >= 25 ? 1.8 * k : 1.1 * k, '#ffb020');
  }
}
function box(c, x, y, r, col) { c.fillStyle = '#000'; c.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2); c.fillStyle = col; c.fillRect(x - r, y - r, r * 2, r * 2); }
function star(c, x, y, r, col) {
  c.fillStyle = col; c.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, rr = i & 1 ? r * 0.42 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fill();
}
// walls next to a seen floor count as seen
function seenNear(i) { const M = G.map, w = M.w; return M.seen[i - 1] || M.seen[i + 1] || M.seen[i - w] || M.seen[i + w]; }
// The big map (press M twice): the whole level you've explored, north up.
function drawBigMap(c, p) {
  const M = G.map, S = Math.floor(Math.min(480 / M.h, 760 / M.w)), ox = (W - M.w * S) / 2, oy = (H - M.h * S) / 2;
  const sens = hasSensor(), near = q => Math.hypot(q[0] - (ox + p.x * S), q[1] - (oy + p.y * S)) < SENSOR_BIG * S;
  c.fillStyle = 'rgba(4,8,6,0.82)'; c.fillRect(ox - 10, oy - 10, M.w * S + 20, M.h * S + 20);
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    const i = y * M.w + x;
    let dim = false;   // the sensor: walls near you that you haven't seen yet, fainter
    if (!M.seen[i] && !(M.kind[i] && seenNear(i))) { if (!sens || !M.kind[i] || (x + 0.5 - p.x) ** 2 + (y + 0.5 - p.y) ** 2 > SENSOR_BIG * SENSOR_BIG) continue; dim = true; }
    const k = M.kind[i];
    let col = k === K_WALL ? '#8fa89a' : M.fh[i] > 0 && k === K_OPEN ? `rgb(${60 + M.fh[i] * 40 | 0},${70 + M.fh[i] * 40 | 0},${90 + M.fh[i] * 45 | 0})` : M.water[i] ? '#3a5a48' : M.out[i] ? '#2a3240' : '#1c2620';
    if (k === K_DOOR) { const d = M.door[i]; col = d.exit ? (G.bossAlive ? '#ff5a5a' : '#7CFC4A') : d.lock ? KEY_COLS[d.lock] : d.secret ? '#8fa89a' : '#c9a35a'; }
    if (dim) c.globalAlpha = 0.38;
    c.fillStyle = col; c.fillRect(ox + x * S, oy + y * S, S, S);
    if (dim) c.globalAlpha = 1;
  }
  if (sens) {   // the sensor: everything within SENSOR_BIG cells (the green ring)
    c.strokeStyle = 'rgba(90,255,130,0.45)'; c.lineWidth = 1.5; c.beginPath(); c.arc(ox + p.x * S, oy + p.y * S, SENSOR_BIG * S, 0, Math.PI * 2); c.stroke();
    sensorMarks(c, p, (x, y) => [ox + x * S, oy + y * S], near, Math.min(1.4, Math.max(0.9, S / 8)));
  }
  drawGoalOnBigMap(c, ox, oy, S);
  if (sens) for (const z of G.zombies) {
    if (z.state === 'dead' || z.gone) continue;
    const q = [ox + z.x * S, oy + z.y * S]; if (!near(q)) continue;
    mapZombie(c, q[0], q[1], z, z.state !== 'idle' && z.state !== 'hang', true);
  }
  for (const it of G.items) if (it.I && it.I.key && (M.seen[cellAt(it.x, it.y)] || (sens && near([ox + it.x * S, oy + it.y * S])))) mapKey(c, ox + it.x * S, oy + it.y * S, KEY_COLS[it.I.key]);
  for (const q of G.players) if (q !== p && !q.dead) { circle(c, ox + q.x * S, oy + q.y * S, S * 0.85, '#000'); circle(c, ox + q.x * S, oy + q.y * S, S * 0.6, ['#ff7a59', '#5ab0ff', '#ffd23f', '#c78bff'][q.id & 3]); }   // Wi-Fi friends
  c.save(); c.translate(ox + p.x * S, oy + p.y * S); c.rotate(p.a + Math.PI / 2);
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -S * 1.1); c.lineTo(S * 0.8, S * 0.9); c.lineTo(0, S * 0.4); c.lineTo(-S * 0.8, S * 0.9); c.closePath(); c.fill();
  c.restore();
  text(c, 'MAP  (M to close)', ox - 10, oy - 22, { size: 13, color: '#b8c8bc', align: 'left' });   // (left: the zombie counter is in the middle)
  if (sens) sensorLegend(c, W / 2, oy + 4);
}
// What the sensor's marks mean (under the big map).
function sensorLegend(c, cx, y) {
  const parts = [['zombie', (x) => circle(c, x, y, 3, '#ff6a5a')], ['asleep', (x) => { c.strokeStyle = '#ff6e5f'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.stroke(); }],
    ['keycard', (x) => mapKey(c, x + 2, y, KEY_COLS.red)], ['health', (x) => { c.fillStyle = '#3aff6a'; c.fillRect(x - 3, y - 1, 6, 2); c.fillRect(x - 1, y - 3, 2, 6); }],
    ['ammo', (x) => box(c, x, y, 2, '#ffd23f')], ['armor', (x) => box(c, x, y, 2.2, '#4aa8ff')], ['gun', (x) => star(c, x, y, 4, '#fff')],
    ['search me', (x) => { c.strokeStyle = '#c99a5a'; c.lineWidth = 1.4; c.strokeRect(x - 2.5, y - 2.5, 5, 5); }], ['secret wall', (x) => text(c, '?', x, y, { size: 11, color: '#ffd23f', stroke: '#000', lw: 3 })]];
  c.font = '11px ' + FONT;
  const ws = parts.map(([t]) => c.measureText(t).width + 24), total = ws.reduce((a, b) => a + b, 0);
  let x = cx - total / 2 + 26;
  c.fillStyle = 'rgba(0,0,0,0.72)'; c.fillRect(x - 70, y - 10, total + 80, 20);
  text(c, 'SENSOR:', x - 34, y, { size: 11, color: '#8cffaa' });
  parts.forEach(([t, draw], i) => { draw(x + 6); text(c, t, x + 14, y, { size: 11, color: '#b8c8bc', align: 'left' }); x += ws[i]; });
}

function drawTouch(c) {
  c.save();
  for (const k in TBTN) {
    if (TBTN[k].when && !TBTN[k].when()) continue;
    const b = TBTN[k], down = (k === 'fire' && touch.fire) || touch.btns[k] > 0 || (k === 'aim' && G.aimLock);
    c.globalAlpha = down ? 0.75 : 0.42;
    circle(c, b.x, b.y, b.r, k === 'fire' ? '#c0392b' : '#24303a');
    c.globalAlpha = down ? 1 : 0.85;
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 2; c.beginPath(); c.arc(b.x, b.y, b.r, 0, Math.PI * 2); c.stroke();
    text(c, b.label, b.x, b.y + (k === 'nade' ? -6 : 1), { size: k === 'fire' ? 18 : 11, color: '#fff' });
    if (k === 'nade' && G.me) text(c, G.me.grenades, b.x, b.y + 11, { size: 13, color: G.me.grenades ? '#7CFC4A' : '#888' });
  }
  if (touch.stick) {
    const s = touch.stick, dx = s.x - s.ox, dy = s.y - s.oy, d = Math.hypot(dx, dy), m = Math.min(60, d), kx = d ? s.ox + dx / d * m : s.ox, ky = d ? s.oy + dy / d * m : s.oy;
    c.globalAlpha = 0.35; circle(c, s.ox, s.oy, 62, '#24303a');
    c.globalAlpha = 0.7; circle(c, kx, ky, 26, '#d8e0f0');
  } else {
    c.globalAlpha = 0.25; circle(c, 130, 420, 62, '#24303a');
    c.globalAlpha = 0.5; text(c, 'MOVE', 130, 420, { size: 11 });
  }
  c.restore();
}

// ---- Health bars and damage numbers over zombies (v0.7, the owner: "health bars over the zombies and flags for
// hits... the damage to show that they were shot. Because they all seem to be about the same strength") ----
// A zombie you hit shows a bar over its head for a few seconds. Tougher kinds get a longer bar (a walker's is short,
// a brute's long), and the part you just shot off stays white for a moment. Every hit pops a number off it: white on
// the body, gold on the head, red for the hit that finished it. Hits close together add up into one number (the
// minigun). Bosses have the big bar at the top instead. HEALTH BARS: OFF in the pause menu hides both.
const BAR_TIME = 3;
function zombieHit(z, dmg, head, kill) {
  z.barT = G.time;
  if (!G.dmgNums) G.dmgNums = [];
  const last = G.dmgNums.find(d => d.zid === z.id && G.time - d.t0 < 0.3 && d.head === !!head);
  if (last) { last.n += dmg; last.t0 = G.time; last.kill = last.kill || !!kill; last.x = z.x; last.y = z.y; return; }
  if (G.dmgNums.length > 40) G.dmgNums.shift();
  G.dmgNums.push({ zid: z.id, x: z.x + rand(-0.12, 0.12), y: z.y + rand(-0.12, 0.12), h: zBody(z).hi + 0.12, n: dmg, head: !!head, kill: !!kill, t0: G.time, block: false });
}
function zombieBlocked(z) {   // a riot shield stopped it
  if (!G.dmgNums) G.dmgNums = [];
  if (G.dmgNums.some(d => d.zid === z.id && d.block && G.time - d.t0 < 0.4)) return;
  G.dmgNums.push({ zid: z.id, x: z.x, y: z.y, h: zBody(z).hi + 0.12, n: 0, block: true, t0: G.time });
}
function drawZombieBars(c) {
  if (!save.bars || typeof View.project !== 'function') return;
  const k = W / RW;
  for (const z of G.zombies) {
    if (!z.barT || z.state === 'dead' || z.gone || z.T.boss || G.time - z.barT > BAR_TIME) continue;
    const b = zBody(z), s = View.project(z.x, z.y, b.hi + 0.08);
    if (!s) continue;
    const frac = clamp(z.hp / z.maxHp, 0, 1);
    z.barShow = z.barShow === undefined || z.barShow < frac ? frac : approach(z.barShow, frac, 1 / 60 * 1.2);
    const px = View.focal() / s.d * k, w = clamp(clamp(Math.sqrt(z.T.hp) * 0.06, 0.4, 1.4) * px, 26, 150), h = clamp(0.045 * px, 4, 9);   // walker 0.46 wide, brute 1.27
    const x = s.x * k - w / 2, y = s.y * k - h - 2;
    c.globalAlpha = clamp((BAR_TIME - (G.time - z.barT)) / 0.6, 0, 1) * clamp(5.5 - s.d * 0.25, 0.35, 1);
    c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(x - 1.5, y - 1.5, w + 3, h + 3);
    c.fillStyle = '#ffffff'; c.fillRect(x, y, w * z.barShow, h);
    c.fillStyle = frac > 0.6 ? '#7CFC4A' : frac > 0.3 ? '#FFD23F' : '#ff4a3a'; c.fillRect(x, y, w * frac, h);
    c.globalAlpha = 1;
  }
}
function drawDmgNums(c) {
  if (!G.dmgNums || !G.dmgNums.length) return;
  G.dmgNums = G.dmgNums.filter(d => G.time - d.t0 < 0.9);
  if (!save.bars || typeof View.project !== 'function') return;
  const k = W / RW;
  for (const d of G.dmgNums) {
    const t = G.time - d.t0, s = View.project(d.x, d.y, d.h + t * 0.45, false);
    if (!s) continue;
    const pop = t < 0.08 ? 1 + (0.08 - t) * 5 : 1;
    const size = clamp(24 * 2 / s.d, 12, 30) * (d.kill ? 1.25 : 1) * pop;
    c.globalAlpha = clamp((0.9 - t) / 0.3, 0, 1);
    const str = d.block ? 'BLOCKED' : String(Math.max(1, Math.round(d.n)));
    text(c, str, s.x * k, s.y * k, { size: d.block ? size * 0.7 : size, font: "'Bungee', sans-serif", color: d.block ? '#9fd8ff' : d.kill ? '#ff7a59' : d.head ? '#ffd23f' : '#ffffff', stroke: '#000', lw: Math.max(3, size / 6) });
  }
  c.globalAlpha = 1;
}
// Wi-Fi friends: a little P2 / P3 / P4 tag over their heads (hidden behind walls)
function drawFriendTags(c) {
  if (G.players.length < 2 || typeof View.project !== 'function') return;
  const k = W / RW;
  for (const q of G.players) {
    if (q === G.me || q.dead || q.ride) continue;
    const s = View.project(q.x, q.y, 0.86);
    if (!s || s.d > 18) continue;
    const size = clamp(15 * 2.5 / s.d, 10, 16), x = s.x * k, y = s.y * k - size;
    c.globalAlpha = clamp(1.4 - s.d / 16, 0.45, 1);
    fillRR(c, x - size * 1.1, y - size * 0.62, size * 2.2, size * 1.24, size * 0.3, ['#ff7a59', '#5ab0ff', '#ffd23f', '#c78bff'][q.id & 3]);
    text(c, 'P' + (q.id + 1), x, y + 1, { size, font: "'Bungee', sans-serif", color: '#10101a' });
    c.globalAlpha = 1;
  }
}

// ---- Looking through a scope (the rifle and the laser while aiming: js/weapons.js SCOPED) ----
function drawScope(c, a) {
  const R = H * 0.44, cx = W / 2, cy = H / 2;
  c.save();
  c.globalAlpha = clamp(a, 0, 1);
  c.fillStyle = '#020304';
  c.beginPath(); c.rect(0, 0, W, H); c.arc(cx, cy, R, 0, Math.PI * 2, true); c.fill();   // black all round the lens
  c.strokeStyle = '#1a1e22'; c.lineWidth = 10; c.beginPath(); c.arc(cx, cy, R - 4, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = 'rgba(160,200,255,0.18)'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, R - 16, Math.PI * 1.1, Math.PI * 1.45); c.stroke();   // a glint on the glass
  // the crosshair: thick outside, thin in the middle, little marks for aiming lower
  c.strokeStyle = '#05070a'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx - R * 0.35, cy); c.moveTo(cx + R * 0.35, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy + R); c.lineTo(cx, cy + R * 0.35); c.moveTo(cx, cy - R); c.lineTo(cx, cy - R * 0.35); c.stroke();
  c.strokeStyle = G.aimOn ? '#ff3030' : '#05070a'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(cx - R * 0.35, cy); c.lineTo(cx + R * 0.35, cy); c.moveTo(cx, cy - R * 0.35); c.lineTo(cx, cy + R * 0.35); c.stroke();
  for (let k = 1; k <= 3; k++) { c.beginPath(); c.moveTo(cx - 6, cy + k * R * 0.09); c.lineTo(cx + 6, cy + k * R * 0.09); c.stroke(); }
  if (G.aimOn === 'head') { c.strokeStyle = '#ffd23f'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 14, 0, Math.PI * 2); c.stroke(); }
  c.restore();
}

// ---- The weapon bar: every gun you carry in its own box, with its number key (v0.10, the owner: "you should be able
// to carry a few guns. It's not really clear how you switch between them. That should also be somewhere on the
// screen", then "each gun its own key") ----
// The boxes come from weaponSlots (js/weapons.js): 1 = melee (press again for the next one), then each gun. The one
// in your hands is gold. Keys: the number on the box (0 = the tenth), Q / mouse wheel = next; controller LB / RB;
// on a phone, tap a box.
const WBAR = { w: 50, h: 34, gap: 4 };
const slotKey = i => (i < 9 ? String(i + 1) : i === 9 ? '0' : '');
function weaponBarRect(n) {
  // phones: between the health panel and the NADE button (x 410-680); computers: left of the right edge
  const room = touch.on ? 270 : 560, w = clamp(Math.floor((room + WBAR.gap) / Math.max(n, 1) - WBAR.gap), 22, touch.on ? 40 : WBAR.w), total = n * (w + WBAR.gap) - WBAR.gap;
  return { x: touch.on ? 410 : W - 18 - total, y: H - 64 - WBAR.h - 8, w, h: WBAR.h, total };
}
function gunIconCanvas(id) {
  const C = gunIconCanvas.cache || (gunIconCanvas.cache = {});
  if (!C[id] && typeof drawGunIcon === 'function') {
    const cv = document.createElement('canvas'); cv.width = 72; cv.height = 30;
    const g = cv.getContext('2d'); g.shadowColor = 'rgba(255,255,255,0.85)'; g.shadowBlur = 2;   // a light edge so dark guns show on the bar
    try { drawGunIcon(g, id, 2, 2, 68, 26); } catch (e) { /* no icon */ }
    C[id] = cv;
  }
  return C[id];
}
function drawWeaponBar(c, p) {
  if (p.dead) return;
  const boxes = weaponSlots(p), R = weaponBarRect(boxes.length), cur = p.nextWeapon || p.weapon;
  const fresh = Math.max(0, 1.5 - (G.time - (G.swapT || -9)));
  c.save();
  boxes.forEach((b, i) => {
    const x = R.x + i * (R.w + WBAR.gap), y = R.y, here = b.ids.includes(cur), off = b.melee && (p.car || p.ride);
    const id = here ? cur : b.ids[b.ids.length - 1], wp = WEAPONS[id];
    c.globalAlpha = off ? 0.3 : here ? 0.95 : 0.75;
    fillRR(c, x, y, R.w, R.h, 6, here ? 'rgba(120,104,36,0.9)' : 'rgba(58,66,80,0.72)');
    if (here) { c.strokeStyle = '#ffd23f'; c.lineWidth = 2; rr(c, x, y, R.w, R.h, 6); c.stroke(); }
    const ic = gunIconCanvas(id);
    if (ic) c.drawImage(ic, x + 2, y + 9, R.w - 4, (R.w - 4) * 30 / 72);
    if (wp.ammo && !p.ammo[wp.ammo]) { c.globalAlpha = 0.85; text(c, 'EMPTY', x + R.w / 2, y + R.h - 5, { size: 7, color: '#ff6a5a' }); }
    if (b.ids.length > 1) text(c, '×' + b.ids.length, x + R.w - 8, y + R.h - 7, { size: 8, color: '#e8eef8', stroke: 'rgba(0,0,0,0.8)', lw: 3 });
    c.globalAlpha = off ? 0.4 : 1;
    const k = slotKey(i);
    if (k) text(c, k, x + 6, y + 7, { size: 9, color: here ? '#ffd23f' : '#d8e0f0', stroke: 'rgba(0,0,0,0.8)', lw: 3 });
  });
  const last = slotKey(Math.min(boxes.length, 10) - 1);
  const how = touch.on ? 'TAP A GUN TO PICK IT' : lastInput === 'pad' ? 'LB / RB: CHANGE GUN' : `Q, MOUSE WHEEL OR ${boxes.length > 1 ? '1-' + last : '1'}: CHANGE GUN`;
  c.globalAlpha = G.tip ? 0 : 0.55 + 0.45 * Math.min(1, fresh);   // not over a tip
  text(c, how, R.x + R.total / 2, R.y - 8, { size: 9, color: '#d8e0f0', stroke: 'rgba(0,0,0,0.8)', lw: 3 });
  c.restore();
}
// A tap on the weapon bar (phones): which box (1..), or 0.
function weaponBarHit(x, y) {
  const n = G.me ? weaponSlots(G.me).length : 0, R = weaponBarRect(n);
  if (!n || y < R.y - 6 || y > R.y + R.h + 6 || x < R.x || x > R.x + R.total) return 0;
  return Math.min(n, Math.floor((x - R.x) / (R.w + WBAR.gap)) + 1);
}

// ---- The keys and what they do, down the left side (H hides it; KEYS: OFF in the pause menu too) ----
function keyGuide(p) {
  if (lastInput === 'pad') return [
    [['LEFT STICK'], p.car ? 'drive and steer' : 'move'], [['RIGHT STICK'], 'look and aim'], [['RT'], 'shoot'], [['R STICK CLICK'], 'zoom in and aim'],
    [['LB', 'RB'], 'change gun'], [['LT'], 'grenade'], [['B'], 'punch'], [['X'], 'open, search'], [['L STICK CLICK'], 'run'], [['Y'], 'map'], [['START'], 'menu'],
  ];
  return [
    ...(p.car ? [[['W', 'S'], 'drive, brake'], [['A', 'D'], 'steer']] : [[['W', 'A', 'S', 'D'], 'move']]),
    [['MOUSE'], 'look and aim'], [['CLICK'], 'shoot'], [['Z'], 'hold: zoom in and aim'], [['Q', 'WHEEL'], 'next gun'], [['1-9', '0'], 'the gun with that number'],
    [['G', 'RIGHT-CLICK'], 'grenade'], [['F'], 'punch'], [['E'], 'open, search, punch'], ...(p.car ? [] : [[['SHIFT'], 'run']]), [['M'], 'map'], [['ESC'], 'menu'], [['H'], 'hide these keys'],
  ];
}
function drawKeyGuide(c, p) {
  if (save.keysOff || touch.on || p.dead || G.showMap === 2) return;
  const rows = keyGuide(p), x0 = 18, y0 = 48, lh = 17;
  c.save();
  fillRR(c, x0 - 8, y0 - 12, 214, rows.length * lh + 10, 10, 'rgba(8,10,14,0.42)');
  c.font = `9px ${FONT}`;
  rows.forEach(([ks, what], i) => {
    let x = x0;
    const y = y0 + i * lh;
    ks.forEach((k, j) => {
      if (j) { text(c, '/', x + 3, y, { size: 9, color: '#8a94aa' }); x += 9; }
      c.font = `9px ${FONT}`;
      const w = Math.max(16, c.measureText(k).width + 10);
      fillRR(c, x, y - 7, w, 14, 4, 'rgba(255,255,255,0.12)');
      text(c, k, x + w / 2, y + 1, { size: 9, color: '#ffd23f' });
      x += w + 2;
    });
    text(c, what, x + 6, y + 1, { size: 10, align: 'left', color: '#d8e0f0', font: "'Rubik', sans-serif" });
  });
  c.restore();
}
