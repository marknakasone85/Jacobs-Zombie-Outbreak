'use strict';
// Light and shadow (v0.4, the owner asked for "slightly better graphics" in the Doom-like style).
// Every spot of the floor (a grid of LIGHT_SUB x LIGHT_SUB samples per cell) gets a colour of light, worked out once
// when a level loads:
//   - indoors the level's `ambient` (0.15 dark .. 0.6 bright, default 0.35), outdoors the light of its sky;
//   - plus every light source that can see that spot (walls cast shadows), fading with distance.
// Light sources are decorations (LIGHTS) and wall textures (WALL_LIGHTS: they light the cells in front of them).
// Flickering ones (fire, a red emergency light, a broken lamp) change a little every frame (updateLights).
// The 3D view multiplies walls, floors, ceilings and sprites by the light where they are (js/render.js `View`);
// pixels drawn with a channel above 249 (eyes, signs, flames) still glow in the dark.
// G.lightMap = Uint16Array, 3 per sample (r, g, b; 256 = full light), G.lightW = samples per row.

const LIGHT_SUB = 4;
// col = colour, r = reach in cells, k = strength (1 = an ordinary lamp), flicker = 'fire' | 'spin' | 'buzz'
const LIGHTS = table({
  lamp_hang: { col: '#ffd9a0', r: 4.5, k: 1 },
  ceil_lamp: { col: '#e6eeff', r: 5, k: 1.05, fluo: true },
  emergency_light: { col: '#ff3424', r: 4.5, k: 1, flicker: 'spin' },
  fire_barrel: { col: '#ff9a40', r: 4.2, k: 1.05, flicker: 'fire' },
  floodlight: { col: '#f2f4ff', r: 11, k: 1.45 },
  streetlamp: { col: '#ffbf6a', r: 6.5, k: 1.1 },
  computer: { col: '#8ac8ff', r: 2, k: 0.4 },
  vending: { col: '#d8ecff', r: 2.6, k: 0.55 },
  specimen: { col: '#7cff8a', r: 3, k: 0.7 },
  slime_puddle: { col: '#8aff6a', r: 1.6, k: 0.35 },
  barrel_toxic: { col: '#8aff6a', r: 2, k: 0.4 },
  kiosk: { col: '#ffe0b0', r: 2.4, k: 0.45 },
});
const WALL_LIGHTS = table({
  wall_light: { col: '#ffd9a0', r: 4, k: 0.95 },
  tunnel_light: { col: '#f0f4ff', r: 3.5, k: 0.85 },
  exit_sign: { col: '#5aff7a', r: 3, k: 0.6 },
  scoreboard: { col: '#f4f4ff', r: 7, k: 1.1 },
  control_panel: { col: '#6af0ff', r: 3, k: 0.6 },
  departures: { col: '#f0f4ff', r: 3.5, k: 0.7 },
  bunker_panel: { col: '#7aff8a', r: 3, k: 0.55 },
  lab_computer: { col: '#8ac8ff', r: 3, k: 0.6 },
  lab_tank: { col: '#7cff8a', r: 3, k: 0.6 },
  hosp_sign: { col: '#7cff9a', r: 2.5, k: 0.5 },
  subway_sign: { col: '#e8f0ff', r: 2.5, k: 0.5 },
  shop_front: { col: '#ffd9a0', r: 2.5, k: 0.5 },
  shop_front2: { col: '#ffd9a0', r: 2.5, k: 0.5 },
  store_food: { col: '#ffe0a0', r: 2.5, k: 0.45 },
  hosp_window: { col: '#8aa8ff', r: 2, k: 0.28 },
  window_dark: { col: '#8aa8ff', r: 2, k: 0.25 },
  terminal_glass: { col: '#9ab0ff', r: 2.5, k: 0.35 },
  mall_glass: { col: '#9ab0ff', r: 2, k: 0.25 },
  lab_window: { col: '#9ad8ff', r: 2, k: 0.3 },
  facade_glass: { col: '#9ab0ff', r: 1.8, k: 0.2 },
});
// The light from the sky, outdoors (a level can set outLight: 0..1.5 to change how bright).
const SKY_LIGHT = table({ night: { col: '#8a9ac8', k: 0.62 }, dusk: { col: '#ffbe8a', k: 0.85 } });
const AMBIENT_COL = '#d4dae6';   // indoor light without a lamp: a little cool

const lightRGB = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255); };

// Work out the light for the level that just loaded (buildWorld calls this after placeThings).
function buildLights(L) {
  const M = G.map, S = LIGHT_SUB, LW = M.w * S, LH = M.h * S, n = LW * LH;
  const acc = new Float32Array(n * 3);
  // the base: ambient indoors, the sky outdoors
  const amb = clamp(L.ambient ?? 0.35, 0.05, 1), ac = lightRGB(L.ambientCol || AMBIENT_COL);
  const sky = SKY_LIGHT[L.sky || 'night'] || SKY_LIGHT.night, sc = lightRGB(sky.col), sk = clamp(L.outLight ?? sky.k, 0, 1.5);
  for (let sy = 0; sy < LH; sy++) for (let sx = 0; sx < LW; sx++) {
    const c = ((sy / S) | 0) * M.w + ((sx / S) | 0), o = (sy * LW + sx) * 3;
    if (M.out[c]) { acc[o] = sc[0] * sk; acc[o + 1] = sc[1] * sk; acc[o + 2] = sc[2] * sk; }
    else { acc[o] = ac[0] * amb; acc[o + 1] = ac[1] * amb; acc[o + 2] = ac[2] * amb; }
  }
  // the light sources
  const src = [];
  for (const d of G.decor) if (d.name && own(LIGHTS, d.name)) src.push(Object.assign({ x: d.x, y: d.y }, LIGHTS[d.name]));
  for (const b of G.barrels) if (b.kind === 'toxic') src.push(Object.assign({ x: b.x, y: b.y }, LIGHTS.barrel_toxic));
  const wallLight = [];
  for (const name in WALL_LIGHTS) if (own(TEX_ID, name)) wallLight[TEX_ID[name]] = WALL_LIGHTS[name];
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    const i = y * M.w + x;
    if (M.kind[i] !== K_WALL) continue;
    const W = wallLight[M.tex[i]];
    if (!W) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {   // each face that opens onto floor
      if (x + dx < 0 || y + dy < 0 || x + dx >= M.w || y + dy >= M.h || M.kind[i + dy * M.w + dx] === K_WALL) continue;
      src.push(Object.assign({ x: x + 0.5 + dx * 0.56, y: y + 0.5 + dy * 0.56 }, W));
    }
  }
  // a few fluorescent ceiling lamps are broken and buzz on and off
  const rnd = seeded(M.w * 131 + M.h * 7 + String(L.id || '').length * 17);
  for (const s of src) if (s.fluo && rnd() < 0.15) s.flicker = 'buzz';
  G.flickers = [];
  for (const s of src) {
    const col = lightRGB(s.col), r = s.r, k = s.k, flick = !!s.flicker;
    const x0 = Math.max(0, Math.floor((s.x - r) * S)), x1 = Math.min(LW - 1, Math.ceil((s.x + r) * S));
    const y0 = Math.max(0, Math.floor((s.y - r) * S)), y1 = Math.min(LH - 1, Math.ceil((s.y + r) * S));
    const bw = x1 - x0 + 1, part = flick ? new Float32Array(bw * (y1 - y0 + 1) * 3) : null;
    for (let sy = y0; sy <= y1; sy++) for (let sx = x0; sx <= x1; sx++) {
      const px = (sx + 0.5) / S, py = (sy + 0.5) / S, d = Math.hypot(px - s.x, py - s.y);
      if (d >= r) continue;
      if (M.kind[(py | 0) * M.w + (px | 0)] === K_WALL) continue;
      if (d > 0.35 && !canSee(s.x, s.y, px, py)) continue;
      const f = 1 - (d / r) * (d / r), v = k * f * f;
      if (flick) { const o = ((sy - y0) * bw + (sx - x0)) * 3; part[o] = col[0] * v; part[o + 1] = col[1] * v; part[o + 2] = col[2] * v; }
      else { const o = (sy * LW + sx) * 3; acc[o] += col[0] * v; acc[o + 1] += col[1] * v; acc[o + 2] += col[2] * v; }
    }
    if (flick) G.flickers.push({ kind: s.flicker, x0, y0, x1, y1, bw, part, phase: rnd() * 10, f: 1 });
  }
  // door cells: the light on either side of the panel
  for (const d of G.doors) {
    const nb = d.axis === 'x' ? [d.i - 1, d.i + 1] : [d.i - M.w, d.i + M.w];
    const ok = nb.filter(j => j >= 0 && j < M.w * M.h && M.kind[j] !== K_WALL);
    if (!ok.length) continue;
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (const j of ok) { const jx = (j % M.w) * S + S / 2, jy = ((j / M.w) | 0) * S + S / 2; sum += acc[(jy * LW + jx) * 3 + ch]; }
      for (let sy = d.y * S; sy < (d.y + 1) * S; sy++) for (let sx = d.x * S; sx < (d.x + 1) * S; sx++) {
        const o = (sy * LW + sx) * 3 + ch;
        acc[o] = Math.max(acc[o], sum / ok.length);
      }
    }
  }
  // soft shadow along the foot of every wall (the two rows of samples next to it)
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    const i = y * M.w + x;
    if (M.kind[i] === K_WALL) continue;
    const wallAt = (dx, dy) => { const xx = x + dx, yy = y + dy; return xx < 0 || yy < 0 || xx >= M.w || yy >= M.h || M.kind[yy * M.w + xx] === K_WALL; };
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      let k = 1;
      const edge = (near, d) => { if (near) k *= d === 0 ? 0.8 : d === 1 ? 0.92 : 1; };
      edge(wallAt(-1, 0), sx); edge(wallAt(1, 0), S - 1 - sx); edge(wallAt(0, -1), sy); edge(wallAt(0, 1), S - 1 - sy);
      if (k === 1) continue;
      const o = ((y * S + sy) * LW + x * S + sx) * 3;
      acc[o] *= k; acc[o + 1] *= k; acc[o + 2] *= k;
    }
  }
  const base = new Uint16Array(n * 3);
  for (let i = 0; i < n * 3; i++) base[i] = Math.min(1023, Math.round(acc[i] * 256));
  G.lightBase = base; G.lightMap = base.slice(); G.lightW = LW; G.lightH = LH;
}

// A light that comes and goes (a flare from the flare gun): its part is worked out now, then it flickers like the
// others and fades out at the end of its life (seconds).
function addTempLight(x, y, col, r, k, life, kind = 'fire') {
  if (!G.lightMap || !G.flickers) return;
  const M = G.map, S = LIGHT_SUB, LW = G.lightW, LH = G.lightH, c = lightRGB(col);
  const x0 = Math.max(0, Math.floor((x - r) * S)), x1 = Math.min(LW - 1, Math.ceil((x + r) * S));
  const y0 = Math.max(0, Math.floor((y - r) * S)), y1 = Math.min(LH - 1, Math.ceil((y + r) * S));
  const bw = x1 - x0 + 1, part = new Float32Array(bw * (y1 - y0 + 1) * 3);
  for (let sy = y0; sy <= y1; sy++) for (let sx = x0; sx <= x1; sx++) {
    const px = (sx + 0.5) / S, py = (sy + 0.5) / S, d = Math.hypot(px - x, py - y);
    if (d >= r || M.kind[(py | 0) * M.w + (px | 0)] === K_WALL || (d > 0.35 && !canSee(x, y, px, py))) continue;
    const f = 1 - (d / r) * (d / r), v = k * f * f, o = ((sy - y0) * bw + (sx - x0)) * 3;
    part[o] = c[0] * v; part[o + 1] = c[1] * v; part[o + 2] = c[2] * v;
  }
  G.flickers.push({ kind, x0, y0, x1, y1, bw, part, phase: Math.random() * 10, f: 1, life, temp: true });
}
// Flickering lights, every frame.
function updateLights(t) {
  const F = G.flickers;
  const dt = Math.min(0.1, Math.max(0, t - (G.lightT ?? t))); G.lightT = t;
  if (!F || !F.length) return;
  const base = G.lightBase, cur = G.lightMap, LW = G.lightW;
  for (const q of F) {   // back to the steady light in each flickering box
    for (let sy = q.y0; sy <= q.y1; sy++) { const a = (sy * LW + q.x0) * 3, b = (sy * LW + q.x1) * 3 + 3; cur.set(base.subarray(a, b), a); }
    const u = t + q.phase;
    q.f = q.kind === 'fire' ? 0.72 + 0.18 * Math.sin(u * 13) + 0.1 * Math.sin(u * 31.7)
      : q.kind === 'spin' ? 0.2 + 0.8 * Math.pow(Math.max(0, Math.sin(u * 4.2)), 2)
      : (Math.sin(u * 1.3) > 0.82 && Math.sin(u * 37) > 0) ? 0.15 : 1;   // buzz: on, with short drop-outs
    if (q.temp) { q.life -= dt; q.f *= clamp(q.life / 1.5, 0, 1); }   // a flare fades at the end
  }
  for (const q of F) {
    for (let sy = q.y0; sy <= q.y1; sy++) for (let sx = q.x0; sx <= q.x1; sx++) {
      const p = ((sy - q.y0) * q.bw + (sx - q.x0)) * 3;
      if (!q.part[p] && !q.part[p + 1] && !q.part[p + 2]) continue;
      const o = (sy * LW + sx) * 3, k = q.f * 256;
      cur[o] = Math.min(1023, cur[o] + q.part[p] * k);
      cur[o + 1] = Math.min(1023, cur[o + 1] + q.part[p + 1] * k);
      cur[o + 2] = Math.min(1023, cur[o + 2] + q.part[p + 2] * k);
    }
  }
  if (F.some(q => q.temp && q.life <= -0.2)) G.flickers = F.filter(q => !(q.temp && q.life <= -0.2));   // its box was reset this frame
}
// The sample under a point in the world: its index in G.lightMap (the red one; green and blue follow), or -1.
function lightAt(x, y) {
  const S = LIGHT_SUB, sx = (x * S) | 0, sy = (y * S) | 0;
  if (!G.lightMap || sx < 0 || sy < 0 || sx >= G.lightW || sy >= G.lightH) return -1;
  return (sy * G.lightW + sx) * 3;
}
