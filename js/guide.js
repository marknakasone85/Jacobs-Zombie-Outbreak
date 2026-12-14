'use strict';
// Telling the player what to do and where to go (the owner: "instructions and stuff pop up on the screen... so they
// know what the objective is, where to go"). Three parts:
//   1. The objective (`G.goal`): find the next keycard you can reach, then beat the boss, then get to the exit.
//      Shown at the top under the kill counter, with an arrow that points along the way to it (not straight
//      through walls), and as a route (a line) on the minimap and the big map. HELP ARROW in the pause menu hides it.
//   2. Tips (`tip(id)`): short help that pops up the first time something happens (`TIPS`), in the words of the
//      controls you're using (keys, touch or controller). Each shows once per browser; TIPS in the pause menu turns
//      them off, and turning them back on shows them all again.
//   3. The mission list in the pause menu (`missionHTML`).

// ---- 1. The objective and the way to it ----
// Can the player walk through cell i (with the keycards they have)? Exits only when they're the goal.
function walkable(i, p, allowSolid) {
  const M = G.map, k = M.kind[i];
  if (k === K_WALL) return false;
  if (k === K_DOOR) {
    const d = M.door[i];
    if (d.exit) return false;
    if (d.secret) return d.found || d.open > 0.5;
    if (d.lock && !p.keys[d.lock]) return false;
    return true;
  }
  if (!allowSolid && i !== G.guideHere) { const s = G.solid[i]; if (s) for (const o of s) if ((o.r || 0) > 0.05) return false; }   // round desks, cars, lamp posts...
  return true;
}
// Steps from every cell to the target cell (-1 = can't get there). Breadth-first, 4 directions.
function guideField(target, p, allowSolid) {
  const M = G.map, n = M.w * M.h, dist = guideField.buf && guideField.buf.length === n ? guideField.buf : (guideField.buf = new Int32Array(n));
  dist.fill(-1);
  const q = guideField.q && guideField.q.length === n ? guideField.q : (guideField.q = new Int32Array(n));
  let h = 0, t = 0;
  dist[target] = 0; q[t++] = target;
  while (h < t) {
    const i = q[h++], x = i % M.w, y = (i / M.w) | 0, d = dist[i] + 1;
    for (const j of [x > 0 ? i - 1 : -1, x < M.w - 1 ? i + 1 : -1, y > 0 ? i - M.w : -1, y < M.h - 1 ? i + M.w : -1]) {
      if (j < 0 || dist[j] >= 0 || !walkable(j, p, allowSolid)) continue;
      if (M.anyRaised && M.fh[i] > M.fh[j] + STEP) continue;   // (from j you'd have to climb a ledge to get to i)
      dist[j] = d; q[t++] = j;
    }
  }
  return dist;
}
// What to do next: the nearest keycard you can get to, then the boss, then the exit.
function findGoal(p) {
  const M = G.map, here = cellAt(p.x, p.y);
  if (here < 0) return null;
  const from = guideField(here, p, true);   // how far everything is from you (through solid things too)
  const fight = G.boss && G.boss.state !== 'dead' ? G.boss : null;   // a boss fight going on: that comes first
  if (fight) { const c = cellAt(fight.x, fight.y); if (from[c] >= 0) return { cell: c, x: fight.x, y: fight.y, kind: 'boss', text: 'BEAT ' + fight.T.name, col: '#ff6a5a' }; }
  let best = null;
  for (const it of G.items) {
    if (!it.I || !it.I.key || p.keys[it.I.key]) continue;
    const c = cellAt(it.x, it.y), d = from[c];
    if (d >= 0 && (!best || d < best.d)) best = { d, cell: c, x: it.x, y: it.y, kind: 'key', key: it.I.key, text: 'FIND THE ' + it.I.key.toUpperCase() + ' KEYCARD', col: KEY_COLS[it.I.key] };
  }
  if (best) return best;
  const boss = G.zombies.find(z => z.T.boss && z.state !== 'dead');
  if (boss) {
    const c = cellAt(boss.x, boss.y);
    if (from[c] >= 0) return { cell: c, x: boss.x, y: boss.y, kind: 'boss', text: (boss.sees || G.boss === boss ? 'BEAT ' : 'FIND AND BEAT ') + boss.T.name, col: '#ff6a5a' };
  }
  if (!G.bossAlive) {
    const ex = G.doors.find(d => d.exit);
    if (ex) { const S = levelStory(); return { cell: ex.i, x: ex.x + 0.5, y: ex.y + 0.5, kind: 'exit', text: S ? S.exit : 'GET TO THE EXIT', col: '#7CFC4A' }; }
  }
  return { cell: -1, kind: 'explore', text: 'LOOK AROUND: FIND A WAY ON', col: '#d8e0f0' };
}
// Every 0.3 s: the goal, the steps to it and a point to aim the arrow at (as far along the way as you can see).
function updateGuide(dt) {
  const p = G.me;
  G.guideT = (G.guideT || 0) - dt;
  if (G.guideT > 0 || !p || p.dead) return;
  G.guideT = 0.3;
  const g = findGoal(p);
  const old = G.goal;
  G.goal = g;
  if (!g) return;
  if (old && old.text !== g.text && G.playT > 1) Sound.play('ping');
  if (g.cell < 0) { g.steps = -1; return; }
  const here = cellAt(p.x, p.y), M = G.map;
  G.guideHere = here;
  let field = guideField(g.cell, p, false);
  if (field[here] < 0) field = guideField(g.cell, p, true);
  g.steps = field[here];
  // the route: follow the steps downhill from where you are
  const route = [];
  let i = here;
  for (let k = 0; k < 400 && i >= 0 && field[i] > 0; k++) {
    const x = i % M.w, y = (i / M.w) | 0;
    let nx = -1;
    for (const j of [i - 1, i + 1, i - M.w, i + M.w]) if (j >= 0 && j < field.length && field[j] >= 0 && field[j] < field[i] && (nx < 0 || field[j] < field[nx])
      && (!M.anyRaised || M.fh[j] <= M.fh[i] + STEP)) nx = j;   // (not up the side of a ledge: a roof next to you is near the goal but only by the stairs)
    if (nx < 0) break;
    route.push(nx);
    i = nx;
  }
  g.route = route;
  // aim at the farthest point along the route you can see from here (up to 10 steps), or the next step
  let ax = g.x, ay = g.y;
  if (route.length) {
    const c0 = route[0];
    ax = (c0 % M.w) + 0.5; ay = ((c0 / M.w) | 0) + 0.5;
    for (let k = Math.min(route.length - 1, 10); k >= 1; k--) {
      const c = route[k], cx = (c % M.w) + 0.5, cy = ((c / M.w) | 0) + 0.5;
      if (clearWalk(p, cx, cy)) { ax = cx; ay = cy; break; }
    }
    if (g.steps <= 2) { ax = g.x; ay = g.y; }
  }
  g.ax = ax; g.ay = ay;
}

// Can you walk straight from where you are to (x, y)? (No walls, closed doors or desks and cars in the way.)
function clearWalk(p, x, y) {
  if (!canSee(p.x, p.y, x, y)) return false;
  const d = Math.hypot(x - p.x, y - p.y), n = Math.ceil(d / 0.2), here = cellAt(p.x, p.y);
  let lastF = p.gz || 0;
  for (let k = 1; k <= n; k++) {
    const f = k / n, cx = p.x + (x - p.x) * f, cy = p.y + (y - p.y) * f;
    if (G.map.anyRaised) { const fl = floorAt(cx, cy); if (fl > lastF + STEP) return false; lastF = fl; }   // a ledge in the way
    for (const [ox, oy] of [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]]) {   // your body is that wide
      const c = cellAt(cx + ox, cy + oy);
      if (c !== here && !walkable(c, p, false)) return false;
      const sol = G.solid[c];   // things in your own cell: don't walk into them either
      if (sol) for (const o of sol) if (segDist(p.x, p.y, x, y, o.x, o.y) < (o.r || 0) + p.r) return false;
    }
  }
  return true;
}
// How close the line from (ax, ay) to (bx, by) passes to the point (px, py).
function segDist(ax, ay, bx, by, px, py) {
  const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy, t = l ? clamp(((px - ax) * vx + (py - ay) * vy) / l, 0, 1) : 0;
  return Math.hypot(ax + vx * t - px, ay + vy * t - py);
}

// The objective under the kill counter: an arrow pointing the way, the words, and how far.
function drawGoal(c, p) {
  const g = G.goal;
  if (!g || p.dead) return;
  const show = save.guide !== false;
  c.font = `13px ${FONT}`;
  const tw = c.measureText(g.text).width, far = show && g.steps > 0 ? `${g.steps * 2} m` : '';
  c.font = `10px ${FONT}`;
  const fw = far ? c.measureText(far).width + 10 : 0;
  const w = tw + fw + (show && g.ax !== undefined ? 52 : 26), x0 = W / 2 - w / 2, y0 = 44;
  fillRR(c, x0, y0, w, 30, 10, 'rgba(8,10,14,0.66)');
  let tx = x0 + 13;
  if (show && g.ax !== undefined) {
    const rel = Math.atan2(g.ay - p.y, g.ax - p.x) - p.a;   // 0 = straight ahead
    const ax = x0 + 20, ay = y0 + 15, pulse = 1 + Math.sin(G.time * 6) * 0.08;
    circle(c, ax, ay, 12, 'rgba(255,255,255,0.08)');
    c.save(); c.translate(ax, ay); c.rotate(rel); c.scale(pulse, pulse);
    c.fillStyle = g.col; c.strokeStyle = 'rgba(0,0,0,0.8)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(10, 0); c.lineTo(-6, -8); c.lineTo(-2, 0); c.lineTo(-6, 8); c.closePath(); c.stroke(); c.fill();
    c.restore();
    tx = x0 + 38;
  }
  text(c, g.text, tx, y0 + 15, { size: 13, color: g.col, align: 'left', font: FONT });
  if (far) text(c, far, tx + tw + 10, y0 + 16, { size: 10, color: '#8a94aa', align: 'left', font: FONT });
}
// The route on the minimap (dots) and where the goal is (a pulsing ring, or a pointer on the rim when it's far).
function drawGoalOnMinimap(c, p, mx, my, R, S) {
  const g = G.goal, M = G.map;
  if (!g || save.guide === false || g.cell < 0) return;
  c.save();
  c.beginPath(); c.arc(mx, my, R, 0, Math.PI * 2); c.clip();
  c.translate(mx, my); c.rotate(-p.a - Math.PI / 2);
  // the route: a thin line (1.0.4; it was dots, which looked like zombies when the goal was the red keycard)
  if (g.route && g.route.length) {
    c.strokeStyle = g.col; c.globalAlpha = 0.8; c.lineWidth = 1.6; c.lineJoin = 'round'; c.beginPath(); c.moveTo(0, 0);
    for (const i of g.route) c.lineTo(((i % M.w) + 0.5 - p.x) * S, (((i / M.w) | 0) + 0.5 - p.y) * S);
    c.stroke(); c.globalAlpha = 1;
  }
  const gx = (g.x - p.x) * S, gy = (g.y - p.y) * S, d = Math.hypot(gx, gy);
  if (d < R - 6) {
    c.strokeStyle = g.col; c.lineWidth = 2.5;
    c.beginPath(); c.arc(gx, gy, 5 + Math.sin(G.time * 6) * 1.5, 0, Math.PI * 2); c.stroke();
  }
  c.restore();
  if (d >= R - 6) {   // on the rim, towards the goal
    const a = Math.atan2(g.y - p.y, g.x - p.x) - p.a - Math.PI / 2, ex = mx + Math.cos(a) * (R - 7), ey = my + Math.sin(a) * (R - 7);
    c.save(); c.translate(ex, ey); c.rotate(a);
    c.fillStyle = g.col; c.strokeStyle = '#000'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(7, 0); c.lineTo(-4, -5.5); c.lineTo(-4, 5.5); c.closePath(); c.stroke(); c.fill();
    c.restore();
  }
}
function drawGoalOnBigMap(c, ox, oy, S) {
  const g = G.goal, M = G.map;
  if (!g || save.guide === false || g.cell < 0) return;
  if (g.route && g.route.length) {   // a line, as on the minimap
    c.strokeStyle = g.col; c.globalAlpha = 0.85; c.lineWidth = 2; c.lineJoin = 'round'; c.beginPath();
    g.route.forEach((i, k) => { const x = ox + ((i % M.w) + 0.5) * S, y = oy + (((i / M.w) | 0) + 0.5) * S; if (k) c.lineTo(x, y); else c.moveTo(x, y); });
    c.stroke(); c.globalAlpha = 1;
  }
  c.strokeStyle = g.col; c.lineWidth = 3;
  c.beginPath(); c.arc(ox + g.x * S, oy + g.y * S, S * 0.9 + Math.sin(G.time * 6) * 2, 0, Math.PI * 2); c.stroke();
  text(c, g.text, W / 2, oy + M.h * S + 22, { size: 13, color: g.col });
}

// ---- 2. Tips ----
// A string, or { keys, touch, pad } for different controls (null = no tip for those controls).
const TIPS = table({
  move: { keys: 'W A S D TO MOVE · MOUSE TO LOOK · CLICK TO SHOOT', touch: 'LEFT THUMB MOVES · DRAG ON THE RIGHT TO LOOK · HOLD FIRE TO SHOOT', pad: 'LEFT STICK MOVES · RIGHT STICK LOOKS · RT SHOOTS' },
  goal: 'THE ARROW AT THE TOP SHOWS WHAT TO DO NEXT AND WHICH WAY TO GO',
  door: { keys: 'WALK INTO DOORS TO OPEN THEM (OR PRESS E)', touch: 'WALK INTO DOORS TO OPEN THEM', pad: 'WALK INTO DOORS TO OPEN THEM (OR PRESS X)' },
  locked: 'A COLOURED DOOR NEEDS THE KEYCARD OF THE SAME COLOUR. FOLLOW THE ARROW TO FIND IT',
  key: 'GOT IT! NOW THE DOORS OF THAT COLOUR OPEN FOR YOU',
  lowammo: 'RUNNING LOW ON AMMO! GRAB AMMO BOXES, BREAK CRATES AND SEARCH DESKS AND CARS',
  empty: { keys: 'OUT OF AMMO! YOUR MACHETE AND BRASS KNUCKLES NEVER RUN OUT: PRESS 1', touch: 'OUT OF AMMO! YOUR MACHETE NEVER RUNS OUT: TAP GUN TO PICK IT', pad: 'OUT OF AMMO! YOUR MACHETE NEVER RUNS OUT: LB / RB TO PICK IT' },
  crate: 'CRATES AND TRASH CANS BREAK: HIT OR SHOOT THEM. SOME HAVE AMMO INSIDE',
  search: { keys: 'STAND NEXT TO DESKS, CARS AND MACHINES AND PRESS E TO SEARCH THEM', touch: 'STAND NEXT TO DESKS, CARS AND MACHINES AND TAP USE TO SEARCH THEM', pad: 'STAND NEXT TO DESKS, CARS AND MACHINES AND PRESS X TO SEARCH THEM' },
  barrel: 'RED BARRELS BLOW UP WHEN YOU SHOOT THEM: WAIT FOR ZOMBIES TO GET CLOSE. GREEN ONES LET OUT ZOMBIE GAS',
  nade: { keys: 'LOTS OF ZOMBIES! PRESS G (OR RIGHT-CLICK) TO THROW A GRENADE', touch: 'LOTS OF ZOMBIES! TAP NADE TO THROW A GRENADE', pad: 'LOTS OF ZOMBIES! LT THROWS A GRENADE' },
  weapons: { keys: 'CHANGE WEAPONS WITH Q, THE MOUSE WHEEL OR THE NUMBERS ON THE WEAPON BAR (BOTTOM RIGHT)', touch: 'TAP A GUN ON THE WEAPON BAR, OR GUN, TO CHANGE WEAPONS', pad: 'LB / RB CHANGE WEAPONS' },
  run: { keys: 'HOLD SHIFT TO RUN', touch: null, pad: 'PRESS THE LEFT STICK IN TO RUN' },
  map: { keys: 'PRESS M FOR THE BIG MAP (THE LINE SHOWS THE WAY)', touch: 'TAP MAP FOR THE BIG MAP (THE LINE SHOWS THE WAY)', pad: 'Y SHOWS THE BIG MAP (THE LINE SHOWS THE WAY)' },
  boss: 'A BOSS! KEEP MOVING AND KEEP SHOOTING. GRENADES AND BARRELS HELP',
  exit: 'THE EXIT IS OPEN! FOLLOW THE ARROW TO IT',
  health: 'LOW HEALTH! THE GREEN-CROSS PACKS HEAL YOU. THE MAP SHOWS WHERE YOU\'VE BEEN',
  coins: 'COINS BUY GUNS, AMMO AND ARMOR IN THE SHOP BETWEEN LEVELS. YOU CAN SELL THINGS BACK THERE TOO',
  secret: 'A SECRET! SOME WALLS THAT LOOK A LITTLE DIFFERENT SLIDE OPEN WHEN YOU WALK INTO THEM',
  melee: 'MELEE HITS EVERY ZOMBIE IN FRONT OF YOU. GET CLOSE, HIT, STEP BACK',
  sensor: { keys: 'YOUR ZOMBIE SENSOR: THE MAP SHOWS EVERYTHING NEAR YOU, EVEN BEHIND WALLS. PRESS M TO SEE WHAT THE MARKS MEAN', touch: 'YOUR ZOMBIE SENSOR: THE MAP SHOWS EVERYTHING NEAR YOU, EVEN BEHIND WALLS. TAP MAP TO SEE WHAT THE MARKS MEAN', pad: 'YOUR ZOMBIE SENSOR: THE MAP SHOWS EVERYTHING NEAR YOU, EVEN BEHIND WALLS. Y SHOWS WHAT THE MARKS MEAN' },
  aim: { keys: 'MOVE THE MOUSE UP AND DOWN TO AIM. HIT THE HEAD FOR DOUBLE DAMAGE, AND AIM LOW FOR CRAWLERS AND RATS', touch: 'DRAG UP AND DOWN TO AIM. HIT THE HEAD FOR DOUBLE DAMAGE', pad: 'THE RIGHT STICK AIMS UP AND DOWN TOO. HIT THE HEAD FOR DOUBLE DAMAGE' },
});
const TIP_SEEN_BY = table({ broke: 'crate', searched: 'search' });   // doing it yourself means you know it
const URGENT = ['empty', 'health', 'boss', 'bosshint', 'exit', 'locked'];
function tipText(id) {
  const t = TIPS[id];
  if (typeof t === 'string') return t;
  const kind = touch.on || lastInput === 'touch' ? 'touch' : lastInput === 'pad' ? 'pad' : 'keys';
  return t[kind];
}
// Show tip `id` (once per browser), now if it's urgent, or after the one on screen.
function tip(id) {
  if (own(TIP_SEEN_BY, id)) id = TIP_SEEN_BY[id];
  if (!own(TIPS, id) || save.tips[id] || save.tipsOff || G.state !== 'play') return;
  const msg = tipText(id);
  if (!msg) return;
  save.tips[id] = 1; writeSave();
  const t = { id, msg, t: 0 };
  if (URGENT.includes(id) || !G.tip) { if (G.tip && !URGENT.includes(G.tip.id)) G.tipQ.unshift(G.tip); G.tip = t; Sound.play('ping'); }
  else if (G.tipQ.length < 4) G.tipQ.push(t);
}
// How to beat a boss: shown every time one wakes up (not just once), unless tips are off.
function bossTip(msg) {
  if (save.tipsOff) return;
  if (G.tip && !URGENT.includes(G.tip.id)) G.tipQ.unshift(G.tip);
  G.tip = { id: 'bosshint', msg: 'BOSS: ' + msg, t: 0 };
  save.tips.boss = 1;   // this says more than the general boss tip
}
// COMMANDER on the radio during a level (js/story.js): shown in the tip box with RADIO, always (TIPS: OFF too).
function radioSay(msg) {
  if (!msg) return;
  const t = { id: 'radio', radio: true, msg, t: 0 };
  if (!G.tip || G.tip.t > 2) { if (G.tip && !URGENT.includes(G.tip.id)) G.tipQ.unshift(G.tip); G.tip = t; Sound.play('radio'); }
  else G.tipQ.unshift(t);
}
// A one-off note in the tip box (a new weapon's special), shown even with tips off.
function noteSay(msg) {
  const t = { id: 'note', msg, t: 0 };
  if (!G.tip || G.tip.t > 2) { if (G.tip && !URGENT.includes(G.tip.id)) G.tipQ.unshift(G.tip); G.tip = t; Sound.play('ping'); }
  else G.tipQ.unshift(t);
}
const TIP_TIME = 7;
function updateTips(dt) {
  if (G.tip) { G.tip.t += dt; if (G.tip.t > TIP_TIME) G.tip = null; }
  updateStory();
  if (!G.tip && G.tipQ.length) { G.tip = G.tipQ.shift(); G.tip.t = 0; Sound.play('ping'); }
  // things to explain when they first happen
  const p = G.me, L = G.look, T = G.playT;
  if (!p || p.dead) return;
  if (T > 1.5 && !p.car) tip('move');
  if (T > 9) tip('goal');
  if (T > 16 && !save.aimAuto) tip('aim');
  if (L) { if (L.kind === 'door' && L.name === 'DOOR') tip('door'); else if (L.kind === 'break') tip('crate'); else if (L.kind === 'search') tip('search'); else if (L.kind === 'barrel') tip('barrel'); }
  if (G.boss && G.boss.state !== 'dead') tip('boss');
  if (p.hp < 35) tip('health');
  if (T > 40 && !p.car) tip('run');
  if (T > 70) tip('map');
  if (p.owned.filter(id => !WEAPONS[id].melee).length >= 2) tip('weapons');
  if (WEAPONS[p.weapon].melee && T > 3) tip('melee');
  if (G.secretsFound) tip('secret');
  if (p.coins > (G.levelSnap ? G.levelSnap.coins : 0)) tip('coins');
  if (p.grenades > 0 && T > 5) {
    let near = 0;
    for (const z of G.zombies) if (z.state === 'chase' && dist2(z.x, z.y, p.x, p.y) < 36) near++;
    if (near >= 4) tip('nade');
  }
}
function drawTip(c) {
  const t = G.tip;
  if (!t) return;
  const a = clamp(Math.min(t.t * 5, (TIP_TIME - t.t) * 2), 0, 1), y = H - 108;
  const col = t.radio ? '#ffd23f' : '#7CFC4A', label = t.radio ? 'RADIO' : 'TIP';
  c.globalAlpha = a;
  c.font = `13px ${FONT}`;
  const lines = wrapTip(c, t.msg, 560), w = Math.max(...lines.map(l => c.measureText(l).width)) + 76, h = 18 + lines.length * 19;
  fillRR(c, W / 2 - w / 2, y - h, w, h, 12, t.radio ? 'rgba(20,16,6,0.86)' : 'rgba(10,16,10,0.82)');
  c.strokeStyle = t.radio ? 'rgba(255,210,63,0.75)' : 'rgba(124,252,74,0.7)'; c.lineWidth = 2; rr(c, W / 2 - w / 2, y - h, w, h, 12); c.stroke();
  circle(c, W / 2 - w / 2 + 26, y - h / 2, 17, col);
  text(c, label, W / 2 - w / 2 + 26, y - h / 2 + 1, { size: t.radio ? 8 : 10, color: '#1a1404', font: FONT });
  lines.forEach((l, i) => text(c, l, W / 2 + 20, y - h + 18 + i * 19, { size: 13, color: t.radio ? '#fff3c8' : '#e8fbe0', font: FONT }));
  c.globalAlpha = 1;
}
function wrapTip(c, msg, max) {
  const out = []; let line = '';
  for (const w of msg.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (c.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

// ---- 3. The mission list (pause menu) ----
// The keycards in the order you need them: each time the nearest one you can reach with the keys before it.
function keyOrder(p) {
  const fake = { keys: {} }, start = cellAt(p.x, p.y), all = G.items.filter(it => it.I && it.I.key), order = [];
  G.guideHere = start;
  for (let n = 0; n < all.length; n++) {
    const f = guideField(start, fake, true);
    let best = null;
    for (const it of all) { if (fake.keys[it.I.key]) continue; const d = f[cellAt(it.x, it.y)]; if (d >= 0 && (!best || d < best.d)) best = { d, k: it.I.key }; }
    if (!best) break;
    fake.keys[best.k] = true; order.push(best.k);
  }
  for (const it of all) if (!order.includes(it.I.key)) order.push(it.I.key);
  return order;
}
function missionHTML() {
  const p = G.me, L = G.level;
  if (!p || !L) return '';
  const keysInLevel = [...new Set(G.levelKeys || [])];
  const row = (done, txt, col) => `<div class="mrow${done ? ' done' : ''}"><span class="tick">${done ? '✓' : ''}</span><span style="color:${col}">${esc(txt)}</span></div>`;
  let h = keysInLevel.map(k => row(!!p.keys[k], 'Find the ' + k + ' keycard', KEY_COLS[k])).join('');
  h += row(!G.bossAlive, 'Beat ' + (L.bossName || 'the boss'), '#ff8a8a');
  h += row(false, 'Get to the exit', '#7CFC4A');
  return h;
}
