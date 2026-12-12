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
  if (p.dead) {
    c.fillStyle = `rgba(120,0,0,${Math.min(0.55, p.deadT * 0.4)})`; c.fillRect(0, 0, W, H);
    if (isNet() && G.players.some(q => !q.dead)) {   // a Wi-Fi game: back next to a teammate in a moment (js/netgame.js)
      text(c, 'KNOCKED OUT!', W / 2, H / 2 - 30, { size: 44, font: SPOOKY, color: '#ff5a5a', stroke: '#000', lw: 6 });
      text(c, `BACK IN ${Math.max(1, Math.ceil(NET_RESPAWN - p.deadT))}...`, W / 2, H / 2 + 22, { size: 24, color: '#fff', stroke: '#000', lw: 5 });
      return;
    }
    text(c, 'THE ZOMBIES GOT YOU!', W / 2, H / 2 - 20, { size: 44, font: SPOOKY, color: '#ff5a5a', stroke: '#000', lw: 6 });
    return;
  }
  // where a hit came from
  if (p.hitT > 0) {
    const rel = angDiff(p.a, p.hitFrom);
    c.save(); c.translate(W / 2, H / 2); c.rotate(rel);
    c.globalAlpha = Math.min(1, p.hitT * 1.5); c.fillStyle = '#ff2a2a';
    c.beginPath(); c.moveTo(-34, -150); c.lineTo(34, -150); c.lineTo(0, -178); c.closePath(); c.fill();
    c.restore(); c.globalAlpha = 1;
  }
  // crosshair (red when a zombie is in it)
  const cx = W / 2, cy = H / 2, on = G.aimOn;
  c.strokeStyle = on ? '#ff4040' : 'rgba(255,255,255,0.85)'; c.lineWidth = 2;
  const gap = 5 + p.kick * 6;
  c.beginPath();
  c.moveTo(cx - gap - 7, cy); c.lineTo(cx - gap, cy); c.moveTo(cx + gap, cy); c.lineTo(cx + gap + 7, cy);
  c.moveTo(cx, cy - gap - 7); c.lineTo(cx, cy - gap); c.moveTo(cx, cy + gap); c.lineTo(cx, cy + gap + 7);
  c.stroke();
  circle(c, cx, cy, 1.5, on ? '#ff4040' : '#fff');
  if (on === 'head') { c.strokeStyle = '#ffd23f'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, gap + 11, 0, Math.PI * 2); c.stroke(); }   // on a head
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
  // keycards
  let kx = bx + 214;
  for (const k of ['red', 'blue', 'yellow']) {
    if (!p.keys[k]) continue;
    fillRR(c, kx, by + 8 + (k === 'blue' ? 13 : k === 'yellow' ? 26 : 0), 22, 11, 3, KEY_COLS[k]);
  }

  // weapon and ammo (bottom right)
  const wp = WEAPONS[p.nextWeapon || p.weapon];
  const rx = touchUI ? 410 : W - 268, ry = H - 64;
  fillRR(c, rx, ry, 250, 52, 12, 'rgba(8,10,14,0.62)');
  if (typeof drawGunIcon === 'function') drawGunIcon(c, p.nextWeapon || p.weapon, rx + 8, ry + 8, 86, 36);
  text(c, wp.name.toUpperCase(), rx + 166, ry + 14, { size: 10, color: '#b8c2d8', font: FONT });
  if (wp.ammo) {
    const A = AMMO[wp.ammo], n = p.ammo[wp.ammo], low = n <= A.max * 0.06, blink = low && Math.sin(G.time * 9) > 0;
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

  // level name, kill counter, coins (top)
  text(c, L.name.toUpperCase(), touchUI ? 70 : 18, 22, { size: 13, align: 'left', color: '#d8e0f0', stroke: 'rgba(0,0,0,0.7)', lw: 4 });
  const left = G.zombies.filter(z => z.state !== 'dead').length;
  fillRR(c, W / 2 - 74, 8, 148, 30, 10, 'rgba(8,10,14,0.62)');
  drawSkull(c, W / 2 - 52, 23, 9);
  text(c, `${G.kills} / ${G.killGoal}`, W / 2 + 10, 24, { size: 15, color: '#e8eef8' });
  if (left === 0 && !G.allDead) { G.allDead = true; toast('EVERY ZOMBIE IS GONE!', '#7CFC4A'); }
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
  if (touchUI) drawTouch(c);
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
function drawMinimap(c, p, mx, my, R) {
  const M = G.map, S = 7;
  c.save();
  c.beginPath(); c.arc(mx, my, R, 0, Math.PI * 2); c.fillStyle = 'rgba(6,10,8,0.7)'; c.fill(); c.clip();
  c.translate(mx, my); c.rotate(-p.a - Math.PI / 2);
  const span = Math.ceil(R / S) + 1, pcx = p.x | 0, pcy = p.y | 0;
  for (let y = pcy - span; y <= pcy + span; y++) for (let x = pcx - span; x <= pcx + span; x++) {
    if (x < 0 || y < 0 || x >= M.w || y >= M.h) continue;
    const i = y * M.w + x;
    if (!M.seen[i] && !(M.kind[i] && seenNear(i))) continue;
    const k = M.kind[i];
    let col = null;
    if (k === K_WALL) col = '#8fa89a';
    else if (k === K_DOOR) { const d = M.door[i]; col = d.exit ? (G.bossAlive ? '#ff5a5a' : '#7CFC4A') : d.lock ? KEY_COLS[d.lock] : d.secret ? '#8fa89a' : '#c9a35a'; }
    else if (M.water[i]) col = 'rgba(70,110,90,0.5)';
    else if (M.out[i]) col = 'rgba(60,70,90,0.35)';
    if (!col) continue;
    c.fillStyle = col; c.fillRect((x - p.x) * S, (y - p.y) * S, S + 0.5, S + 0.5);
  }
  for (const it of G.items) if (it.I && it.I.key && M.seen[cellAt(it.x, it.y)]) circle(c, (it.x - p.x) * S, (it.y - p.y) * S, 3.5, KEY_COLS[it.I.key]);
  for (const z of G.zombies) {
    if (z.state === 'dead' || z.state === 'idle' || z.state === 'hang') continue;
    if (Math.abs(z.x - p.x) > span || Math.abs(z.y - p.y) > span) continue;
    circle(c, (z.x - p.x) * S, (z.y - p.y) * S, z.T.boss ? 4 : 2, z.T.boss ? '#ff2a2a' : '#ff6a5a');
  }
  // Wi-Fi friends: a dot in their colour (P2 blue, P3 yellow, P4 purple)
  for (const q of G.players) {
    if (q === p || q.dead || Math.abs(q.x - p.x) > span || Math.abs(q.y - p.y) > span) continue;
    circle(c, (q.x - p.x) * S, (q.y - p.y) * S, 4.5, '#000'); circle(c, (q.x - p.x) * S, (q.y - p.y) * S, 3.2, ['#ff7a59', '#5ab0ff', '#ffd23f', '#c78bff'][q.id & 3]);
  }
  c.restore();
  drawGoalOnMinimap(c, p, mx, my, R, S);
  // you: an arrow pointing up
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(mx, my - 6); c.lineTo(mx + 4.5, my + 5); c.lineTo(mx, my + 2.5); c.lineTo(mx - 4.5, my + 5); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2; c.beginPath(); c.arc(mx, my, R, 0, Math.PI * 2); c.stroke();
}
// walls next to a seen floor count as seen
function seenNear(i) { const M = G.map, w = M.w; return M.seen[i - 1] || M.seen[i + 1] || M.seen[i - w] || M.seen[i + w]; }
// The big map (press M twice): the whole level you've explored, north up.
function drawBigMap(c, p) {
  const M = G.map, S = Math.floor(Math.min(480 / M.h, 760 / M.w)), ox = (W - M.w * S) / 2, oy = (H - M.h * S) / 2;
  c.fillStyle = 'rgba(4,8,6,0.82)'; c.fillRect(ox - 10, oy - 10, M.w * S + 20, M.h * S + 20);
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    const i = y * M.w + x;
    if (!M.seen[i] && !(M.kind[i] && seenNear(i))) continue;
    const k = M.kind[i];
    let col = k === K_WALL ? '#8fa89a' : M.water[i] ? '#3a5a48' : M.out[i] ? '#2a3240' : '#1c2620';
    if (k === K_DOOR) { const d = M.door[i]; col = d.exit ? (G.bossAlive ? '#ff5a5a' : '#7CFC4A') : d.lock ? KEY_COLS[d.lock] : d.secret ? '#8fa89a' : '#c9a35a'; }
    c.fillStyle = col; c.fillRect(ox + x * S, oy + y * S, S, S);
  }
  for (const it of G.items) if (it.I && it.I.key && M.seen[cellAt(it.x, it.y)]) circle(c, ox + it.x * S, oy + it.y * S, S * 0.6, KEY_COLS[it.I.key]);
  drawGoalOnBigMap(c, ox, oy, S);
  for (const q of G.players) if (q !== p && !q.dead) { circle(c, ox + q.x * S, oy + q.y * S, S * 0.85, '#000'); circle(c, ox + q.x * S, oy + q.y * S, S * 0.6, ['#ff7a59', '#5ab0ff', '#ffd23f', '#c78bff'][q.id & 3]); }   // Wi-Fi friends
  c.save(); c.translate(ox + p.x * S, oy + p.y * S); c.rotate(p.a + Math.PI / 2);
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -S * 1.1); c.lineTo(S * 0.8, S * 0.9); c.lineTo(0, S * 0.4); c.lineTo(-S * 0.8, S * 0.9); c.closePath(); c.fill();
  c.restore();
  text(c, 'MAP  (M to close)', W / 2, oy - 22, { size: 13, color: '#b8c8bc' });
}

function drawTouch(c) {
  c.save();
  for (const k in TBTN) {
    if (TBTN[k].when && !TBTN[k].when()) continue;
    const b = TBTN[k], down = (k === 'fire' && touch.fire) || touch.btns[k] > 0;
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
    const px = FOCAL / s.d * k, w = clamp(clamp(Math.sqrt(z.T.hp) * 0.06, 0.4, 1.4) * px, 26, 150), h = clamp(0.045 * px, 4, 9);   // walker 0.46 wide, brute 1.27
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
