'use strict';
// The death scene (v0.9, the owner: "when you die by the zombies... you get on the ground... you show like you died,
// and then the blood pours down, it zooms out, and then you show them eating the player for a few seconds").
// p.deadT counts from the moment you go down:
//   0 - 0.9 s   you fall: the view drops to the floor and tips over (deathCam)
//   0.25 - 3 s  blood runs down the screen (drawDeathOverlay), and fades as the camera leaves your eyes
//   2 - 3.6 s   the camera pulls back and up over your body, then slowly circles it
//   from ~0.4 s the zombies close by crowd round your body and feed (chooseFeeders, feedStep); a pool of blood grows
//   7.2 s       THE ZOMBIES GOT YOU! (any key, click or tap after 1.5 s skips). In a Wi-Fi game you're back next to a
//               teammate at NET_RESPAWN (6 s) instead, and only the zombies right next to you stop to feed.
// The player's blood is red (the owner asked for blood; the zombies' goo stays green).
const DEATH = { fall: 0.9, pull: 2.0, pullTime: 1.6, end: 7.2, skip: 1.5, feeders: 3 };

// Things picked once per death: which way you tip over, where the camera pulls back to, the drips on the screen.
function deathSetup(p) {
  const rnd = seeded(Math.floor((p.x * 131 + p.y * 71 + G.time * 7) * 1000) & 0x7fffffff);
  // pull back where there's room, best behind where you were looking
  let best = p.a + Math.PI, bs = -1e9;
  for (let k = 0; k < 24; k++) {
    const a = p.a + Math.PI + (k / 24) * Math.PI * 2;
    const room = Math.min(2.6, rayDist(p.x, p.y, Math.cos(a), Math.sin(a), 3));
    const s = room - 0.25 * Math.abs(angDiff(p.a + Math.PI, a));
    if (s > bs) { bs = s; best = a; }
  }
  const drips = [];
  for (let k = 0; k < 15; k++) {
    drips.push({ x: Math.floor((k + rnd() * 0.8) * W / 15 / 4) * 4, w: 8 + Math.floor(rnd() * 3) * 4, v: 60 + rnd() * 170, acc: 30 + rnd() * 120,
      delay: 0.15 + rnd() * 0.9, max: H * (0.35 + rnd() * 0.75), wob: rnd() * 10 });
  }
  const splats = [];
  for (let k = 0; k < 4; k++) {
    const cx = rnd() < 0.5 ? 30 + rnd() * W * 0.22 : W - 30 - rnd() * W * 0.22, cy = 40 + rnd() * H * 0.5, r = 22 + rnd() * 30, blobs = [];
    for (let j = 0; j < 9; j++) { const a = rnd() * Math.PI * 2, d = rnd() * r * (j < 4 ? 0.5 : 1.3); blobs.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, r: j < 4 ? r * (0.45 + rnd() * 0.35) : 3 + rnd() * 7 }); }
    splats.push({ blobs, d: rnd() * 0.2 });
  }
  return { side: rnd() < 0.5 ? -1 : 1, ang: best, drips, splats, seed: rnd() * 10 };
}

// Where the camera is while you're down: { x, y, a, hz, eye, roll }.
function deathCam(p) {
  const t = p.deadT, D = p.death || (p.death = deathSetup(p));
  const fall = clamp(t / DEATH.fall, 0, 1), ease = fall * fall;   // falling faster and faster
  let x = p.x, y = p.y, a = p.a, eye = EYE + (0.1 - EYE) * ease;
  let roll = D.side * 0.38 * Math.sin(fall * Math.PI / 2);
  let hz = RH / 2 + ease * 26 * VS + (t > DEATH.fall ? Math.sin(t * 2.2) * 2 * VS : 0);   // looking up from the floor, breathing
  const u = clamp((t - DEATH.pull) / DEATH.pullTime, 0, 1), k = u * u * (3 - 2 * u);
  G.deathDist = 0;
  if (k > 0) {
    const orbit = D.ang + Math.sin((t - DEATH.pull) * 0.35) * 0.5;
    const room = Math.max(0.25, rayDist(p.x, p.y, Math.cos(orbit), Math.sin(orbit), 3) - 0.3);
    const dist = Math.min(2.4 * k, room);
    G.deathDist = dist;
    x = p.x + Math.cos(orbit) * dist; y = p.y + Math.sin(orbit) * dist;
    eye = 0.1 + (0.82 - 0.1) * k;
    a = p.a + angDiff(p.a, Math.atan2(p.y - y, p.x - x)) * k;   // turning from where you looked to your body
    roll *= 1 - k;
    const need = RH * 0.6 - (eye - 0.06) * FOCAL / Math.max(dist, 0.3);   // your body a little below the middle
    hz += (need - hz) * k;
  }
  return { x, y, a, hz: clamp(hz, -RH * 0.4, RH * 1.2), eye, roll };
}

// On the HUD: the blood running down, a dark red edge, the words.
function drawDeathOverlay(c, p) {
  const t = p.deadT, D = p.death || (p.death = deathSetup(p));
  const edge = clamp(t * 1.5, 0, 1) * (0.6 - 0.3 * clamp((t - 2) / 1.5, 0, 1));
  const g = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85);
  g.addColorStop(0, 'rgba(90,0,0,0)'); g.addColorStop(1, `rgba(110,0,6,${edge})`);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const fade = 1 - clamp((t - 2.2) / 0.9, 0, 1);
  if (fade > 0 && t > 0.25) drawBlood(c, D, t - 0.25, fade);
  if (isNet() && G.players.some(q => !q.dead)) {   // a Wi-Fi game: back in a moment (js/netgame.js)
    if (t > 0.8) {
      c.globalAlpha = clamp((t - 0.8) * 2, 0, 1);
      text(c, 'KNOCKED OUT!', W / 2, H * 0.78, { size: 40, font: SPOOKY, color: '#ff5a5a', stroke: '#000', lw: 6 });
      text(c, `BACK IN ${Math.max(1, Math.ceil(NET_RESPAWN - t))}...`, W / 2, H * 0.78 + 40, { size: 22, color: '#fff', stroke: '#000', lw: 5 });
      c.globalAlpha = 1;
    }
    return;
  }
  if (t > 3.2) {
    c.globalAlpha = clamp((t - 3.2) * 1.5, 0, 1);
    text(c, 'THE ZOMBIES GOT YOU!', W / 2, H * 0.17, { size: 50, font: SPOOKY, color: '#ff4a4a', stroke: '#000', lw: 7 });
    c.globalAlpha = 1;
  }
  if (t > DEATH.skip + 1) text(c, touch.on ? 'TAP TO GO ON' : 'PRESS ANY KEY', W / 2, H - 26, { size: 15, color: 'rgba(255,255,255,0.75)', stroke: '#000', lw: 4 });
}
// Blood on your eyes: splats where you were hit, a sheet creeping down from the top with an uneven edge, and drips
// running down from it that wobble, get thinner and end in a drop (chunky, on 4 px steps like the rest of the game).
function drawBlood(c, D, t, fade) {
  c.save();
  c.globalAlpha = 0.9 * fade;
  const dark = '#5a030a', mid = '#880912', light = '#b3141e', snap = v => Math.floor(v / 4) * 4;
  for (const s of D.splats) {
    const g = clamp((t - s.d) * 7, 0, 1);
    if (g <= 0) continue;
    for (const b of s.blobs) circle(c, snap(b.x), snap(b.y), b.r * g + 2, dark);
    for (const b of s.blobs) circle(c, snap(b.x), snap(b.y), b.r * g, mid);
  }
  // the sheet: its edge is uneven and moves down slowly
  const sheet = Math.min(H * 0.2, t * 70), edge = x => snap(sheet * (0.55 + 0.3 * Math.sin(x * 0.021 + D.seed) + 0.15 * Math.sin(x * 0.067 + D.seed * 2)));
  for (let x = 0; x < W; x += 8) {
    const h = edge(x);
    if (h <= 0) continue;
    c.fillStyle = mid; c.fillRect(x, 0, 8, h);
    c.fillStyle = dark; c.fillRect(x, h, 8, 4);
  }
  for (const d of D.drips) {
    const tt = t - d.delay;
    if (tt <= 0) continue;
    const top = edge(d.x), len = Math.min(d.max, tt * d.v + tt * tt * d.acc);
    // the drip in 4 px slices: it wobbles a little and gets thinner towards the end
    let x = d.x, w = d.w;
    for (let y = top; y < top + len; y += 4) {
      const f = (y - top) / Math.max(len, 1);
      w = Math.max(4, snap(d.w * (1 - f * 0.45)));
      x = d.x + snap(Math.sin(y * 0.035 + d.wob) * 3 + 2);
      c.fillStyle = mid; c.fillRect(x, y, w, 4);
      c.fillStyle = dark; c.fillRect(x + w - 4, y, 4, 4);
      if (w > 4) { c.fillStyle = light; c.fillRect(x, y, 4, 4); }
    }
    const end = top + len;
    circle(c, x + w / 2, snap(end), w * 0.75 + 2, dark);   // the drop at the end
    circle(c, x + w / 2, snap(end) - 1, w * 0.75, mid);
  }
  c.restore();
}

// ---- The zombies feed (the host's game, or one player alone) ----
// Zombies close to a body that went down walk to it and crouch round it, biting (z.feed). Alone: up to 3 (if none
// were near, 2 walkers come out of the dark); in a Wi-Fi game only the ones right there (up to 2), and they let go
// when that player is back. You can still shoot them while they feed.
function updateDeaths(dt) {
  for (const p of G.players) {
    if (!p.dead) { if (p.feeders) releaseFeeders(p); continue; }
    if (!p.thud && p.deadT > DEATH.fall * 0.85) { p.thud = true; const was = G.curP; G.curP = p; Sound.play('thud'); G.curP = was; }
    if (!p.feeders && p.deadT > 0.4) chooseFeeders(p);
    if (p.feeders && p.feeders.some(z => z.feed && z.feed.at && z.state !== 'dead')) {
      if (Math.random() < dt * 10) addPart(p.x + rand(-0.2, 0.2), p.y + rand(-0.2, 0.2), rand(0.05, 0.25), rand(-1.2, 1.2), rand(-1.2, 1.2), rand(0.4, 1.4), rand(0.025, 0.05), pick([0xff1008a0, 0xff0a0670, 0xff2a20c8]), 0.8);
      p.chompT = (p.chompT || 0) - dt;
      if (p.chompT <= 0) { p.chompT = rand(0.22, 0.45); Sound.play(Math.random() < 0.6 ? 'splat' : 'chop', p); }
    }
  }
}
function chooseFeeders(p) {
  const net = isNet(), max = net ? 2 : DEATH.feeders, reach = net ? 4 : 12;
  const ok = z => z.state !== 'dead' && z.state !== 'hang' && z.state !== 'drop' && !z.T.boss && !z.T.fly && !z.feed && !z.gone;
  const near = G.zombies.filter(z => ok(z) && dist2(z.x, z.y, p.x, p.y) < reach * reach && Math.abs((z.gz || 0) - (p.gz || 0)) < 0.55)   // (not from below a ledge).sort((u, v) => dist2(u.x, u.y, p.x, p.y) - dist2(v.x, v.y, p.x, p.y)).slice(0, max);
  if (!net && near.length < 2) {   // nobody near (a spitter or a blast got you): some come out of the dark
    for (let k = 0; k < 24 && near.length < 2; k++) {
      const a = rand(Math.PI * 2), d = rand(2.5, 4.5), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      const o = { x, y, gz: p.gz || 0 }; pushOut(o, 0.3);
      if (Math.hypot(o.x - x, o.y - y) > 0.01 || !cellFree(cellAt(x, y)) || Math.abs(floorAt(x, y) - (p.gz || 0)) > 0.3 || !canSee(p.x, p.y, x, y)) continue;
      const z = spawnZombie('walker', x, y, { awake: true });
      if (z) near.push(z);
    }
  }
  p.feeders = near;
  near.forEach((z, k) => { z.feed = { p, ang: (k / near.length) * Math.PI * 2 + rand(-0.3, 0.3), at: false, t: rand(0.5) }; if (z.state === 'idle') z.state = 'chase'; });
}
function releaseFeeders(p) {
  for (const z of p.feeders) if (z.feed && z.feed.p === p) z.feed = null;
  p.feeders = null; p.thud = false; p.death = null;
}
// One feeding zombie (called from updateZombies instead of its usual chasing).
function feedStep(z, dt) {
  const f = z.feed, p = f.p;
  if (!p.dead || !G.players.includes(p)) { z.feed = null; return; }
  const r = z.T.r + 0.08, tx = p.x + Math.cos(f.ang) * r, ty = p.y + Math.sin(f.ang) * r;
  const dx = tx - z.x, dy = ty - z.y, d = Math.hypot(dx, dy);
  z.a = Math.atan2(p.y - z.y, p.x - z.x);
  if (d > 0.1) {
    const sp = Math.min(d, (z.T.speed || 1) * 1.5 * dt);
    moveBody(z, dx / d * sp, dy / d * sp, z.T.r * 0.6);
    z.step += dt * 4; f.at = false;
  } else {
    f.at = true; f.t += dt;
    z.atkT = (f.t % 0.6) < 0.28 ? 0.2 : 0;   // biting, again and again
    if (Math.random() < dt * 0.7) Sound.zombie(z, Math.random() < 0.5 ? 'attack' : 'groan');
  }
}
// A pool of blood under a body (a flat red puddle; it spreads for a few seconds).
function bloodPic() {
  return bloodPic.pic || (bloodPic.pic = makePic(40, 10, c => {
    c.fillStyle = '#4a0208'; c.beginPath(); c.ellipse(20, 5.5, 19, 4.5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#7a0610'; c.beginPath(); c.ellipse(19, 5, 15, 3.4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#9e0c18'; c.beginPath(); c.ellipse(15, 4.4, 7, 1.6, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#7a0610'; c.beginPath(); c.ellipse(34, 6.5, 4, 1.8, 0, 0, Math.PI * 2); c.fill();
  }));
}
