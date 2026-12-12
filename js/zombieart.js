'use strict';
// Jacob's Zombie Outbreak: the zombie and boss pictures (front-view billboards), all drawn in code.
//   ZART[type] = { hw, frames: { walk0, walk1, attack, hurt, dead, ...extras } }   (filled by makeZombieArt())
//   hw = the world height of walk0. Every frame of a type has the same pixels per world unit as walk0, the feet
//   on the bottom row and the body centred, so the engine can draw any frame in walk0's place.
// The pictures are pixel art made with a tiny painter of its own: crisp shapes shaded from 5-colour ramps (lit
// from above), each part outlined in a dark tint of its colour, and a dark outline round the whole figure.
// Then makePic turns them into Pics. Only ZART and makeZombieArt are top-level names: everything else is inside.

const ZART = {};
// Other files (js/bosses_a.js, js/bosses_b.js) add zombies and bosses here: ZART_EXTRA.push(kit => { ZART.x = ... }).
// They run at the end of makeZombieArt with `kit` = this file's painter and parts (see the end of makeZombieArt).
const ZART_EXTRA = [];

function makeZombieArt() {
  const PI = Math.PI;

  // ---- Colours ---------------------------------------------------------------------------------------------
  // K('#rrggbb') = one pixel colour (0xAABBGGRR). RP('#rrggbb') = a ramp of 5 shades, light to dark (the middle
  // one is the colour itself; lights lean warm, darks lean cool), with .ol = the outline colour for that part.
  const hexRGB = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mixRGB = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
  const U32 = c => (0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
  const KC = new Map(), RC = new Map();
  function K(h) { let v = KC.get(h); if (v === undefined) { v = U32(hexRGB(h)); KC.set(h, v); } return v; }
  const HI = [255, 246, 204], LO = [24, 16, 48], INK = [10, 6, 16];
  function RP(h) {
    let r = RC.get(h); if (r) return r;
    const b = hexRGB(h);
    r = [mixRGB(b, HI, 0.42), mixRGB(b, HI, 0.18), b, mixRGB(b, LO, 0.3), mixRGB(b, LO, 0.56)].map(U32);
    r.ol = U32(mixRGB(b, INK, 0.78));
    RC.set(h, r); return r;
  }
  const lum = c => ((c & 255) * 3 + ((c >>> 8) & 255) * 5 + ((c >>> 16) & 255) * 2) / 10;

  // ---- The painter ----------------------------------------------------------------------------------------
  // T = the picture being drawn { w, h, px }. Shapes are given in "design" units: XF maps them to pixels
  // (x, y = offset, s = scale, f = 1 or -1 to mirror), so one drawing can be placed, scaled or mirrored.
  // BIAS darkens (-) or lightens (+) the shading. REMAP: only recolour pixels that have one ramp's colours to
  // another's (patterns, stains, rips that keep the shading). CLIP: a box (in pixels) shapes are cut to.
  // GROUP: shapes drawn inside grp() share one outline (a limb in two pieces has no line at the joint).
  let T = null, XF = { x: 0, y: 0, s: 1, f: 1 }, BIAS = 0, REMAP = null, CLIP = null, GROUP = null;
  const LX = -0.36, LY = -0.74, LZ = 0.57;                 // the light: from above, a little from the left
  const shadeIdx = I => { const k = Math.floor((0.95 - I) * 3.45); return k < 0 ? 0 : k > 4 ? 4 : k; };
  const tx = v => XF.x + v * XF.s * XF.f, ty = v => XF.y + v * XF.s;

  function put(x, y, c) {
    if (x < 0 || y < 0 || x >= T.w || y >= T.h) return;
    const i = y * T.w + x;
    if (REMAP) { const m = REMAP.get(T.px[i]); if (m !== undefined) T.px[i] = m; return; }
    T.px[i] = c;
  }
  // fn(x, y) -> brightness (about -1..1) inside the shape, NaN outside. paint = a ramp or one colour.
  function shape(x0, y0, x1, y1, fn, paint, ol) {
    const X0 = Math.floor(x0) - 1, Y0 = Math.floor(y0) - 1, X1 = Math.ceil(x1) + 1, Y1 = Math.ceil(y1) + 1;
    const bw = X1 - X0 + 1, bh = Y1 - Y0 + 1, m = new Float32Array(bw * bh), cl = CLIP;
    for (let j = 0; j < bh; j++) {
      const py = Y0 + j + 0.5;
      for (let i = 0; i < bw; i++) {
        const px = X0 + i + 0.5;
        m[j * bw + i] = cl && (px < cl[0] || px > cl[2] || py < cl[1] || py > cl[3]) ? NaN : fn(px, py);
      }
    }
    const ramp = typeof paint === 'number' ? null : paint;
    if (ol === undefined) ol = ramp ? ramp.ol : 0;
    const it = { X0, Y0, bw, bh, m, ramp, paint, ol, bias: BIAS };
    if (GROUP) GROUP.push(it); else { outlineOf(it); fillOf(it); }
  }
  function outlineOf(it) {
    if (!it.ol || REMAP) return;
    const { X0, Y0, bw, bh, m, ol } = it;
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const k = j * bw + i; if (m[k] === m[k]) continue;
      if ((i > 0 && m[k - 1] === m[k - 1]) || (i < bw - 1 && m[k + 1] === m[k + 1]) ||
          (j > 0 && m[k - bw] === m[k - bw]) || (j < bh - 1 && m[k + bw] === m[k + bw])) put(X0 + i, Y0 + j, ol);
    }
  }
  function fillOf(it) {
    const { X0, Y0, bw, bh, m, ramp, paint, bias } = it;
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const v = m[j * bw + i]; if (v !== v) continue;
      put(X0 + i, Y0 + j, ramp ? ramp[shadeIdx(v + bias)] : paint);
    }
  }
  function grp(fn) { const prev = GROUP, g = GROUP = []; fn(); GROUP = prev; for (const it of g) outlineOf(it); for (const it of g) fillOf(it); }
  function dim(b, fn) { BIAS += b; fn(); BIAS -= b; }
  function remap(from, to, fn) {
    const mp = new Map(); for (let i = 0; i < 5; i++) mp.set(from[i], typeof to === 'number' ? to : to[i]);
    const prev = REMAP; REMAP = mp; fn(); REMAP = prev;
  }
  function clip(x0, y0, x1, y1, fn) {
    const a = [tx(x0), ty(y0), tx(x1), ty(y1)], prev = CLIP;
    CLIP = [Math.min(a[0], a[2]), Math.min(a[1], a[3]), Math.max(a[0], a[2]), Math.max(a[1], a[3])];
    fn(); CLIP = prev;
  }
  function at(x, y, s, fn, flip) {
    const prev = XF;
    XF = { x: tx(x), y: ty(y), s: prev.s * s, f: prev.f * (flip ? -1 : 1) };
    fn(); XF = prev;
  }
  // a pillow: flat in the middle, rounded at the edges, lighter at the top
  function pillow(u, v) {
    const nx = u * u * u * Math.abs(u), ny = v * v * v * Math.abs(v), nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    return nx * LX + ny * LY + nz * LZ - 0.3 - v * 0.3;
  }
  // Ellipse (a shaded ball)
  function E(cx, cy, rx, ry, p, ol) {
    cx = tx(cx); cy = ty(cy); rx *= XF.s; ry *= XF.s;
    shape(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => {
      const u = (x - cx) / rx, v = (y - cy) / ry, d = u * u + v * v;
      return d > 1 ? NaN : u * LX + v * LY + Math.sqrt(1 - d) * LZ;
    }, p, ol);
  }
  // Limb: a capsule from a to b, radius ra to rb (a shaded tube)
  function L(ax, ay, bx, by, ra, rb, p, ol) {
    ax = tx(ax); ay = ty(ay); bx = tx(bx); by = ty(by); ra *= XF.s; rb *= XF.s;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-6, rm = Math.max(ra, rb);
    shape(Math.min(ax, bx) - rm, Math.min(ay, by) - rm, Math.max(ax, bx) + rm, Math.max(ay, by) + rm, (x, y) => {
      let t = ((x - ax) * dx + (y - ay) * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ax - dx * t, ey = y - ay - dy * t, r = ra + (rb - ra) * t, d2 = ex * ex + ey * ey;
      if (d2 > r * r) return NaN;
      return (ex * LX + ey * LY) / r + Math.sqrt(1 - d2 / (r * r)) * LZ;
    }, p, ol);
  }
  // Box with rounded corners (pillow shading)
  function B(x, y, w, h, r, p, ol) {
    const xa = tx(x), xb = tx(x + w); x = Math.min(xa, xb); y = ty(y); w *= XF.s; h *= XF.s; r *= XF.s;
    const cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2;
    shape(x, y, x + w, y + h, (px, py) => {
      const ax = Math.abs(px - cx), ay = Math.abs(py - cy);
      if (ax > hw || ay > hh) return NaN;
      const qx = ax - (hw - r), qy = ay - (hh - r);
      if (qx > 0 && qy > 0 && qx * qx + qy * qy > r * r) return NaN;
      return pillow((px - cx) / hw, (py - cy) / hh);
    }, p, ol);
  }
  // Polygon [x0, y0, x1, y1, ...] (pillow shading over its box)
  function P(pts, p, ol) {
    const q = pts.map((v, i) => (i & 1 ? ty(v) : tx(v))), n = q.length;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2 || 1, hh = (y1 - y0) / 2 || 1;
    shape(x0, y0, x1, y1, (px, py) => {
      let ins = false;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const yi = q[i + 1], yj = q[j + 1];
        if ((yi > py) !== (yj > py) && px < (q[j] - q[i]) * (py - yi) / (yj - yi) + q[i]) ins = !ins;
      }
      return ins ? pillow((px - cx) / hw, (py - cy) / hh) : NaN;
    }, p, ol);
  }
  // Flat pixels: a rectangle, one pixel, a 1-pixel line
  function R(x, y, w, h, c) {
    let xa = Math.round(tx(x)), xb = Math.round(tx(x + w));
    if (xa > xb) { const t = xa; xa = xb; xb = t; }
    const ya = Math.round(ty(y)), yb = Math.max(ya + 1, Math.round(ty(y + h)));
    xb = Math.max(xa + 1, xb);
    for (let j = ya; j < yb; j++) for (let i = xa; i < xb; i++) put(i, j, c);
  }
  const D = (x, y, c) => R(x, y, 1, 1, c);
  function ln(x0, y0, x1, y1, c) {
    let xa = Math.round(tx(x0)), ya = Math.round(ty(y0));
    const xb = Math.round(tx(x1)), yb = Math.round(ty(y1));
    const dx = Math.abs(xb - xa), dy = -Math.abs(yb - ya), sx = xa < xb ? 1 : -1, sy = ya < yb ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 400; n++) {
      put(xa, ya, c);
      if (xa === xb && ya === yb) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; xa += sx; }
      if (e2 <= dx) { err += dx; ya += sy; }
    }
  }
  // An arc of single pixels (sound rings, cracks): centre, radius, from angle a0 to a1
  function arc(cx, cy, r, a0, a1, c) {
    const steps = Math.max(4, Math.ceil(Math.abs(a1 - a0) * r * XF.s * 1.5));
    for (let i = 0; i <= steps; i++) { const a = a0 + (a1 - a0) * i / steps; D(cx + Math.cos(a) * r - 0.5, cy + Math.sin(a) * r - 0.5, c); }
  }

  // The dark outline round the whole figure (only where a part has no dark edge of its own yet)
  const OLC = K('#140e18');
  function finish() {
    const { w, h, px } = T, add = [];
    const needs = c => c !== 0 && lum(c) > 66;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (px[i]) continue;
      if ((x > 0 && needs(px[i - 1])) || (x < w - 1 && needs(px[i + 1])) || (y > 0 && needs(px[i - w])) || (y < h - 1 && needs(px[i + w]))) add.push(i);
    }
    for (const i of add) px[i] = OLC;
  }
  // free = true for frames that are not standing on the floor (flying, jumping, hanging)
  function pic(w, h, fn, free) {
    return makePic(w, h, c => {
      T = { w, h, px: new Uint32Array(w * h) }; XF = { x: 0, y: 0, s: 1, f: 1 }; BIAS = 0; REMAP = null; CLIP = null; GROUP = null;
      fn(w, h);
      finish();
      if (!free) {                                                                   // feet on the bottom row
        let last = h - 1;
        while (last > 0 && !T.px.subarray(last * w, last * w + w).some(v => v)) last--;
        const d = h - 1 - last;
        if (d > 0 && d < 6) { T.px.copyWithin(d * w, 0, (h - d) * w); T.px.fill(0, 0, d * w); }
      }
      const id = c.createImageData(w, h);
      new Uint32Array(id.data.buffer).set(T.px);
      c.putImageData(id, 0, 0);
    });
  }
  // Draw a design that is dw units wide into a picture w wide, centred (and s times bigger)
  const centred = (w, dw, s, fn) => at((w - dw * s) / 2, 0, s, fn);

  // ---- Shared bits ----------------------------------------------------------------------------------------
  const EYES = {
    y: [K('#ffd83a'), K('#fffbd6')], r: [K('#ff3b2a'), K('#ffd8c4')], o: [K('#ff9426'), K('#ffe8b8')],
    g: [K('#8cff4a'), K('#f0ffd4')], c: [K('#58f2ff'), K('#eaffff')], p: [K('#ff4ad8'), K('#ffdcf6')],
    l: [K('#d4ff3a'), K('#f8ffd8')],
  };
  const MOUTH = K('#2a0c16'), TEETH = K('#efe6c6'), TONGUE = K('#c04e62'), CLAW = K('#2a1c16'), WHITE = K('#f4f4ee');
  const GOO = RP('#5cc23a'), GOOL = K('#c4f58a'), GOOD = K('#2e7a22'), STAIN = RP('#6aa848');
  const SPARK = [K('#fff6c0'), K('#ffd23a'), K('#ff8a1e'), K('#e8401e')];

  // A green goo puddle (dead frames), with a shine and a few drops round it
  function puddle(cx, cy, rx, ry) {
    dim(-0.1, () => E(cx, cy, rx, ry, GOO));
    E(cx - rx - 2.5, cy + 0.6, 2.4, 1.3, GOO); E(cx + rx + 2.2, cy - 0.2, 2, 1.1, GOO);
    R(cx - rx * 0.55, cy - ry * 0.45, 4, 1, GOOL); R(cx + rx * 0.3, cy - ry * 0.3, 3, 1, GOOL);
  }
  // Goo drops flying off a hit (hurt frames)
  function splat(x, y, s = 1) {
    E(x, y, 2.6 * s, 2.2 * s, GOO);
    E(x + 4.5 * s, y - 3.5 * s, 1.5 * s, 1.4 * s, GOO); E(x + 6.5 * s, y + 1 * s, 1.4 * s, 1.3 * s, GOO);
    E(x - 1 * s, y - 5 * s, 1.4 * s, 1.3 * s, GOO);
    D(x - 1 * s, y - 1 * s, GOOL);
  }
  // A goo stain on clothes (keeps the cloth's shading)
  function stain(from, x, y, s = 1) {
    remap(from, STAIN, () => { E(x, y, 2.6 * s, 1.8 * s, 0); E(x + 2 * s, y + 1 * s, 1.8 * s, 1.5 * s, 0); E(x - 1.6 * s, y + 1.4 * s, 1.2 * s, 1 * s, 0); R(x + 1 * s, y + 2 * s, 1, 2 * s, 0); });
  }
  // A little burning spark (fuses)
  function spark(x, y) {
    R(x - 2, y, 5, 1, SPARK[2]); R(x, y - 2, 1, 5, SPARK[2]);
    D(x - 1, y - 1, SPARK[3]); D(x + 1, y + 1, SPARK[3]); D(x + 1, y - 1, SPARK[1]); D(x - 1, y + 1, SPARK[1]);
    R(x - 1, y, 3, 1, SPARK[1]); R(x, y - 1, 1, 3, SPARK[1]); D(x, y, SPARK[0]);
  }
  // A hand: palm + 3 fingers pointing at angle ang. kind: 'open', 'claw' (spread, dark claws) or 'fist'.
  function hand(x, y, ang, s, P_, kind) {
    const spread = kind === 'claw' ? 0.62 : 0.5, len = kind === 'claw' ? 5.2 : 4.6;
    grp(() => {
      E(x, y, 2.9 * s, 2.7 * s, P_);
      if (kind !== 'fist') for (let i = -1; i <= 1; i++) {
        const a = ang + i * spread;
        L(x + Math.cos(a) * 1.5 * s, y + Math.sin(a) * 1.5 * s, x + Math.cos(a) * len * s, y + Math.sin(a) * len * s, 1.15 * s, 0.85 * s, P_);
      }
    });
    if (kind === 'fist') { R(x - 2 * s, y + 0.5 * s, 4 * s, 1, P_[3]); D(x - 0.5, y - 1.5 * s, P_[0]); }
    if (kind === 'claw') for (let i = -1; i <= 1; i++) {
      const a = ang + i * spread;
      D(x + Math.cos(a) * (len + 1.2) * s - 0.5, y + Math.sin(a) * (len + 1.2) * s - 0.5, CLAW);
    }
  }

  // A zombie face on a 16 x 19 head centred at (hx, hy).
  // eyes: glow, wide, squeeze, x, none, tiny. mouth: slack, open, ow, scream, huge, grin, tongue, spit, none.
  function face(hx, hy, sk, eye, eyes, mouth) {
    const dk = sk[4], md = sk[3];
    if (eyes === 'squeeze') {
      R(hx - 6, hy, 4, 1, OLC); D(hx - 6, hy - 1, md); D(hx - 3, hy + 1, md);
      R(hx + 2, hy, 4, 1, OLC); D(hx + 5, hy - 1, md); D(hx + 2, hy + 1, md);
      R(hx - 6, hy - 3, 3, 1, dk); R(hx + 3, hy - 3, 3, 1, dk);
    } else if (eyes === 'x') {
      for (const ox of [-6, 2]) { D(hx + ox, hy - 1, OLC); D(hx + ox + 2, hy - 1, OLC); D(hx + ox + 1, hy, OLC); D(hx + ox, hy + 1, OLC); D(hx + ox + 2, hy + 1, OLC); }
    } else if (eyes === 'tiny') {
      R(hx - 5, hy - 1, 2, 2, md); R(hx + 3, hy - 1, 2, 2, md); D(hx - 5, hy, eye[0]); D(hx + 4, hy, eye[0]);
    } else if (eyes !== 'none') {
      const big = eyes === 'wide' ? 1 : 0;
      R(hx - 6, hy - 1 - big, 4, 3 + big, dk); R(hx + 2, hy - 1 - big, 4, 3 + big, dk);
      R(hx - 5, hy - 1 - big, 2, 2 + big, eye[0]); R(hx + 3, hy - 1 - big, 2, 2 + big, eye[0]);
      D(hx - 5, hy - 1 - big, eye[1]); D(hx + 3, hy - 1 - big, eye[1]);
      if (!big) { R(hx - 6, hy - 3, 2, 1, dk); R(hx - 4, hy - 2, 2, 1, dk); R(hx + 4, hy - 3, 2, 1, dk); R(hx + 2, hy - 2, 2, 1, dk); }
      else { R(hx - 6, hy - 4, 4, 1, dk); R(hx + 2, hy - 4, 4, 1, dk); }
    }
    if (mouth === 'none') return;
    D(hx - 1, hy + 3, dk); D(hx, hy + 3, dk);                                  // nose
    D(hx - 6, hy + 3, md); D(hx + 5, hy + 3, md);                              // sunken cheeks
    switch (mouth) {
      case 'slack': R(hx - 3, hy + 5, 6, 2, MOUTH); D(hx - 2, hy + 5, TEETH); D(hx + 1, hy + 5, TEETH); R(hx - 2, hy + 7, 4, 1, md); break;
      case 'grin': R(hx - 5, hy + 5, 10, 2, MOUTH); D(hx - 6, hy + 4, MOUTH); D(hx + 5, hy + 4, MOUTH);
        for (let i = -4; i < 4; i += 2) D(hx + i, hy + 5, TEETH); for (let i = -3; i < 4; i += 2) D(hx + i, hy + 6, TEETH); break;
      case 'ow': R(hx - 2, hy + 4, 4, 4, MOUTH); R(hx - 3, hy + 5, 6, 2, MOUTH); D(hx - 1, hy + 4, TEETH); D(hx, hy + 4, TEETH); break;
      case 'tongue': R(hx - 3, hy + 5, 6, 2, MOUTH); D(hx - 2, hy + 5, TEETH); R(hx, hy + 6, 2, 3, TONGUE); D(hx, hy + 8, K('#8a3040')); break;
      case 'scream': R(hx - 2, hy + 3, 4, 7, MOUTH); R(hx - 3, hy + 4, 6, 5, MOUTH); D(hx - 2, hy + 3, TEETH); D(hx + 1, hy + 3, TEETH); R(hx - 1, hy + 8, 2, 1, TONGUE); break;
      case 'huge': R(hx - 3, hy + 2, 6, 12, MOUTH); R(hx - 4, hy + 3, 8, 10, MOUTH);
        D(hx - 3, hy + 3, TEETH); D(hx + 2, hy + 3, TEETH); D(hx - 1, hy + 2, TEETH); D(hx, hy + 2, TEETH);
        D(hx - 3, hy + 12, TEETH); D(hx + 2, hy + 12, TEETH); R(hx - 2, hy + 10, 4, 2, TONGUE); R(hx - 2, hy + 6, 4, 2, K('#3e1220')); break;
      case 'spit': case 'open': default:
        R(hx - 3, hy + 4, 6, 7, MOUTH); R(hx - 4, hy + 5, 8, 5, MOUTH);
        D(hx - 3, hy + 4, TEETH); D(hx - 1, hy + 4, TEETH); D(hx, hy + 4, TEETH); D(hx + 2, hy + 4, TEETH);
        D(hx - 2, hy + 10, TEETH); D(hx + 1, hy + 10, TEETH); R(hx - 2, hy + 8, 4, 2, TONGUE);
        if (mouth === 'spit') { R(hx - 2, hy + 9, 4, 2, GOO[1]); R(hx - 1, hy + 11, 2, 3, GOO[2]); D(hx - 1, hy + 14, GOO[3]); }
    }
  }

  // ==== Humanoid zombies: a design 60 units wide and 84 tall, middle at x 30, feet on y 84 =================
  // A person is a set of clothes and extras (o) drawn on one shared body, in one of the poses below.
  const HPOSE = {
    walk0: { aL: 'hang', aR: 'reach', lift: 1, tilt: -1, bob: 0, eyes: 'glow', mouth: 'slack' },
    walk1: { aL: 'reach', aR: 'hang', lift: -1, tilt: 1, bob: -1, eyes: 'glow', mouth: 'slack' },
    attack: { aL: 'claw', aR: 'claw', lift: 0, wide: 2, tilt: 0, bob: 1, headY: 1, eyes: 'wide', mouth: 'open' },
    hurt: { aL: 'fling', aR: 'fling', lift: 0, wide: 1, tilt: 2, bob: 0, headY: -1, eyes: 'squeeze', mouth: 'ow', splat: true },
  };
  // [elbow x, y, wrist x, y, hand x, y, finger angle (for the right arm), hand size, hand kind]
  // x = from the middle (outwards), y = from the shoulder line
  const ARMS = {
    hang: [16, 14, 16.5, 22.5, 16.6, 26, PI / 2, 1, 'open'],
    reach: [18.5, 7, 19.2, 10, 19.4, 13.5, PI / 2 - 0.15, 1.2, 'open'],
    claw: [21, 3, 23.5, -2, 24, -5.5, -PI / 2 + 0.45, 1.25, 'claw'],
    fling: [20, 9, 24, 13, 26.5, 14.5, 0.3, 1.1, 'claw'],
    up: [17.5, -6, 16, -14, 15.5, -17, -PI / 2, 1.1, 'open'],
    pumpUp: [18.5, 12, 13, 9.5, 11, 7.5, 0, 1.05, 'fist'],
    pumpDown: [17.5, 12, 19, 19.5, 19.5, 23, 0, 1.05, 'fist'],
    straight: [15.5, 12, 15.8, 21.5, 16, 25, PI / 2, 1, 'open'],
    stiffReach: [16.5, 6, 17, 8, 17.2, 10.5, PI / 2, 1.2, 'open'],
    shield: [16, 12, 10, 15, 8, 16, 0, 1, 'fist'],
    back: [18, 13, 21, 20, 22.5, 23, PI / 2 - 0.6, 1.1, 'claw'],
  };

  function human(o, f) {
    const p = Object.assign({ f }, HPOSE[f], o.pose ? o.pose(f) : null);
    const cx = 30, th = o.thin || 1, bob = p.bob, lean = o.lean || 0;
    const top = 25 + bob + lean, hx = cx + p.tilt, hy = 14 + bob + lean + (p.headY || 0);
    const X = {
      o, p, f, cx, th, bob, top, hx, hy,
      sk: RP(o.skin), sh: RP(o.shirt), pa: RP(o.pants || o.shirt), sho: RP(o.shoes || '#3a302c'),
      coat: o.coat ? RP(o.coat) : null, hnd: RP(o.gloves || o.skin),
    };
    if (o.hairStyle === 'long' || o.hairStyle === 'stringy') longHairBack(X);
    if (o.back) o.back(X);
    const order = p.lift === -1 ? [-1, 1] : [1, -1];
    for (const sd of order) leg(X, sd, p.lift === sd);
    if (o.dress) gown(X); else B(cx - 10 * th, 45 + bob, 20 * th, 9, 3, o.bare ? X.sk : X.pa);
    dim(-0.35, () => B(cx - 3 + (hx - cx) * 0.5, hy + 5, 6, top - hy - 2, 1, X.sk));      // neck
    if (!o.dress) torso(X);
    if (o.coat) coatPanels(X);
    if (o.camo) camo(X);
    if (o.chest) o.chest(X);
    head(X);
    if (o.afterHead) o.afterHead(X);
    if (p.f === 'hurt' && p.splat) splat(cx + 4, top + 9);
    arm(X, -1, p.aL); arm(X, 1, p.aR);
    if (o.front) o.front(X);
  }

  function leg(X, sd, lifted) {
    const { o, p, cx, th, bob } = X;
    const wide = p.wide || 0, up = o.stride || 3;
    const hipx = cx + sd * 5 * th, hipy = 49 + bob;
    let kx = cx + sd * (5.5 + wide) * th, ky = 64, ax = cx + sd * (6 + wide) * th, ay = 78;
    if (lifted) { kx = cx + sd * 3.6 * th; ky = 62 - up * 0.6; ax = cx + sd * 4 * th; ay = 78 - up; }
    if (o.stiff) { kx = (hipx + ax) / 2; ky = (hipy + ay) / 2; }
    const lp = o.bare ? X.sk : X.pa;
    dim(lifted ? -0.3 : 0, () => {
      grp(() => { L(hipx, hipy, kx, ky, 4.4 * th, 3.9 * th, lp); L(kx, ky, ax, ay, 3.9 * th, 3.1 * th, lp); });
      if (o.legStripe) remap(lp, RP(o.legStripe), () => { L(hipx + sd * 3.4 * th, hipy, kx + sd * 3.2 * th, ky, 0.7, 0.7, 0); L(kx + sd * 3.2 * th, ky, ax + sd * 2.6 * th, ay, 0.7, 0.7, 0); });
      if (o.rips && !lifted && sd === -1) remap(lp, X.sk, () => { E(kx, ky + 1, 2.2, 1.6, 0); });
      if (o.joints) ln(kx - 3, ky, kx + 3, ky, X.sk[4]);
      if (o.boots) grp(() => L(kx + (ax - kx) * 0.4, ky + (ay - ky) * 0.4, ax, ay, 3.8 * th, 3.5 * th, X.sho));
      if (o.bands) remap(o.boots ? X.sho : lp, RP(o.bands), () => R(ax - 5, ay - 9, 10, 2, 0));
      if (o.cuffs) remap(lp, RP(o.cuffs), () => R(ax - 5, ay - 2, 10, 2, 0));
      E(ax + sd * 0.4, ay + 2.4, 4.4 * th + 0.2, 2.4, X.sho);
      if (o.shoeTrim) R(ax - 3 * th, ay + 3.5, 6 * th, 1, K(o.shoeTrim));
    });
  }

  function torso(X) {
    const { o, cx, th, top, sk, sh } = X;
    const tw = 13 * th, b = top + 26;
    if (!o.neat) dim(-0.1, () => B(cx - 9 * th, top + 17, 18 * th, 9, 3, sk));        // the belly through the torn hem
    const hem = o.neat ? [cx + 11 * th, b, cx - 11 * th, b]
      : [cx + 11 * th, b - 1, cx + 7 * th, b + 1, cx + 4 * th, b - 3, cx + 1 * th, b, cx - 3 * th, b - 3, cx - 6 * th, b + 1, cx - 11 * th, b - 1];
    P([cx - 10 * th, top, cx + 10 * th, top, cx + tw + 1, top + 3, cx + tw, top + 13, ...hem, cx - tw, top + 13, cx - tw - 1, top + 3], sh);
    if (o.ribs) remap(sk, OLC, () => { for (let i = 0; i < 3; i++) { R(cx - 7 * th, top + 19 + i * 2, 4, 1, 0); R(cx + 3 * th, top + 19 + i * 2, 4, 1, 0); } });
    if (o.rips) remap(sh, sk, () => { P([cx + 6, top + 8, cx + 9, top + 7, cx + 8, top + 12, cx + 6.5, top + 11], 0); });
    if (o.overalls) {                                                            // bib, straps and buttons
      B(cx - 11 * th, top + 18, 22 * th, 9, 2, X.pa);
      B(cx - 7 * th, top + 6, 14 * th, 17, 2, X.pa);
      L(cx - 6 * th, top + 7, cx - 8.5 * th, top, 1.3, 1.3, X.pa); L(cx + 6 * th, top + 7, cx + 8.5 * th, top, 1.3, 1.3, X.pa);
      D(cx - 5, top + 8, K('#d8d8d0')); D(cx + 4, top + 8, K('#d8d8d0'));
      B(cx - 3, top + 11, 6, 5, 1, RP(o.pants), 0); R(cx - 3, top + 11, 6, 1, X.pa[4]);
      if (o.bands) remap(X.pa, RP(o.bands), () => R(cx - 7 * th, top + 18, 14 * th, 2, 0));
    }
    if (o.neck === 'v') dim(-0.4, () => P([cx - 4, top - 0.5, cx + 4, top - 0.5, cx, top + 6], sk));
    else if (o.neck === 'collar') {
      const cr = RP(o.collar || '#eeeeea');
      dim(-0.4, () => P([cx - 3.5, top - 0.5, cx + 3.5, top - 0.5, cx, top + 4], sk));
      P([cx - 5.5, top - 1, cx - 0.5, top + 3.5, cx - 3, top + 4.5, cx - 6.5, top + 1.5], cr);
      P([cx + 5.5, top - 1, cx + 0.5, top + 3.5, cx + 3, top + 4.5, cx + 6.5, top + 1.5], cr);
    } else if (o.neck !== 'none' && !o.hood) dim(-0.45, () => E(cx, top + 0.3, 4.2, 2.3, sk));
    if (o.tie) { const tr = RP(o.tie); P([cx - 1.4, top + 3, cx + 1.4, top + 3, cx + 2.4, top + 14, cx, top + 17, cx - 2.4, top + 14], tr); B(cx - 2, top + 1.5, 4, 3, 1, tr); }
    if (o.zip) { R(cx, top + 2, 1, 24, sh[4]); R(cx - 1, top + 6, 3, 2, K('#c8c8c0')); }
    if (o.belt) { R(cx - 11 * th, b - 2, 22 * th, 2, K(o.belt)); R(cx - 2, b - 2, 3, 2, K('#d8d0a0')); }
    if (o.pocket) { B(cx + 3, top + 6, 6, 5, 1, sh, sh[4]); D(cx + 4, top + 5, K('#e83a3a')); D(cx + 6, top + 5, K('#3a6ae8')); }
    if (o.lanyard) { ln(cx - 4, top + 1, cx - 1, top + 11, K('#b83030')); ln(cx + 4, top + 1, cx + 1, top + 11, K('#b83030')); B(cx - 2.5, top + 11, 5, 6, 0.5, RP('#f2f2ec')); R(cx - 2, top + 12, 4, 1, K('#3a6ad8')); R(cx - 1, top + 14, 2, 1, K('#888888')); }
    if (o.stetho) {
      const tb = K('#2a2a30');
      ln(cx - 5, top, cx - 6, top + 8, tb); ln(cx - 6, top + 8, cx - 3, top + 13, tb); ln(cx + 5, top, cx + 6, top + 5, tb);
      ln(cx - 3, top + 13, cx + 1, top + 14, tb); E(cx + 2, top + 14, 1.8, 1.8, RP('#c8ccd4'));
    }
    if (o.radio) { B(cx - 10, top + 3, 4, 5, 1, RP('#22242a')); R(cx - 9, top + 1, 1, 2, K('#22242a')); D(cx - 8, top + 4, K('#ff4030')); }
    if (o.armour) {                                                              // riot padding
      const ar = RP(o.armour);
      B(cx - 9 * th, top + 4, 18 * th, 12, 3, ar); R(cx - 1, top + 5, 2, 10, ar[4]);
      B(cx - 8 * th, top + 17, 16 * th, 6, 2, ar);
    }
  }

  function gown(X) {
    const { o, cx, top, sk, sh } = X, b = o.dressLen || 66;
    const x = v => cx + v * X.th;
    P([x(-10), top, x(10), top, x(14), top + 3, x(13), top + 14, x(14.5), b - 1, x(10), b + 1, x(6), b - 1, x(2), b + 1.5,
      x(-2), b - 0.5, x(-6), b + 1, x(-10), b - 1, x(-14.5), b, x(-13), top + 14, x(-14), top + 3], sh);
    if (o.dots) remap(sh, RP(o.dots), () => { for (let y = top + 3, r = 0; y < b; y += 4, r++) for (let x = cx - 13 + (r & 1) * 2; x < cx + 14; x += 4) R(x, y, 1, 1, 0); });
    dim(-0.4, () => P([cx - 3.5, top - 0.5, cx + 3.5, top - 0.5, cx, top + 4], sk));
    if (o.dots) stain(sh, cx - 6, top + 20, 0.8);                                     // a goo stain
  }

  function coatPanels(X) {
    const { o, cx, th, top, coat } = X;
    for (const sd of [-1, 1]) {
      const x = v => cx + sd * v * th;
      P([x(10), top - 1, x(4), top + 1, x(5), top + 10, x(3.5), top + 27, x(4.5), 69, x(9), 70, x(14.5), 68, x(14.5), top + 14, x(14.5), top + 3], coat);
    }
    R(cx - 10 * th, top + 9, 5, 1, coat[3]);                                     // breast pocket
    if (o.pens) { D(cx - 9 * th, top + 8, K('#3a6ae8')); D(cx - 7 * th, top + 8, K('#e83a3a')); }
    stain(coat, cx + 9 * th, top + 31, 0.7);
  }

  function camo(X) {
    const { o, cx, top } = X, rnd = seeded(7 + top);
    const c1 = RP(o.camo[0]), c2 = RP(o.camo[1]);
    for (const [from] of [[X.sh], [X.pa]]) {
      remap(from, c1, () => { for (let i = 0; i < 16; i++) E(cx - 18 + rnd() * 36, top + rnd() * 56, 1.6 + rnd() * 2, 1.1 + rnd() * 1.4, 0); });
      remap(from, c2, () => { for (let i = 0; i < 12; i++) E(cx - 18 + rnd() * 36, top + rnd() * 56, 1.2 + rnd() * 1.6, 1 + rnd(), 0); });
    }
  }

  function longHairBack(X) {
    const { o, hx, hy } = X, hr = RP(o.hair);
    const len = o.hairStyle === 'stringy' ? 20 : 15;
    P([hx - 9, hy - 5, hx + 9, hy - 5, hx + 10.5, hy + len - 3, hx + 8, hy + len, hx + 5, hy + len - 2, hx + 1, hy + len + 1,
      hx - 3, hy + len - 2, hx - 7, hy + len, hx - 10.5, hy + len - 3], hr);
  }

  function hair(X) {
    const { o, hx, hy } = X, hr = RP(o.hair), st = o.hairStyle || 'messy';
    if (st === 'wild') {
      for (const sd of [-1, 1]) at(hx, hy, 1, () => P([6, -7, 12.5, -9, 9.5, -5, 13, -3, 9.5, -2, 12, 1, 8, 0], hr), sd < 0);
      P([hx - 6, hy - 8, hx - 4, hy - 11.5, hx - 1, hy - 9.5, hx + 2, hy - 11.8, hx + 4, hy - 9, hx + 7, hy - 11, hx + 7, hy - 6], hr);
    }
    if (st === 'bun') E(hx + 3.5, hy - 8.8, 3.8, 3, hr);
    if (st === 'neat') {
      P([hx - 8.6, hy - 2, hx - 8.4, hy - 6, hx - 5, hy - 9.6, hx, hy - 10.4, hx + 5, hy - 9.8, hx + 8.4, hy - 6, hx + 8.6, hy - 2,
        hx + 7.5, hy - 4.5, hx + 2, hy - 6.5, hx - 1, hy - 5, hx - 6, hy - 5, hx - 7.5, hy - 3.5], hr);
      return;
    }
    if (st === 'stringy') {
      P([hx - 9, hy - 1, hx - 8.6, hy - 6, hx - 5, hy - 9.8, hx, hy - 10.4, hx + 5, hy - 9.8, hx + 8.6, hy - 6, hx + 9, hy - 1,
        hx + 7, hy - 5, hx + 3, hy - 6.5, hx - 2, hy - 6, hx - 7, hy - 4.5], hr);
      for (const sd of [-1, 1]) { L(hx + sd * 8, hy - 3, hx + sd * 8.5, hy + 9, 1.3, 1, hr); L(hx + sd * 6.5, hy - 5, hx + sd * 7, hy + 4, 0.9, 0.8, hr); }
      return;
    }
    P([hx - 8.6, hy - 1.5, hx - 8.6, hy - 5.5, hx - 6, hy - 9, hx - 2, hy - 10.6, hx + 3, hy - 10.4, hx + 7, hy - 8, hx + 8.6, hy - 4, hx + 8.4, hy - 1,
      hx + 7, hy - 4, hx + 5, hy - 5.5, hx + 3, hy - 3.8, hx + 1, hy - 6, hx - 2, hy - 4.2, hx - 4, hy - 6.2, hx - 6, hy - 3.6], hr);
    if (st === 'long') for (const sd of [-1, 1]) L(hx + sd * 8.2, hy - 4, hx + sd * 9, hy + 8, 1.6, 1.3, hr);
  }

  function head(X) {
    const { o, p, hx, hy, sk } = X;
    if (o.hood) return hoodHead(X);
    if (o.hoodie) dim(-0.1, () => E(hx, hy, 10.5, 11.5, X.sh));
    if (p.mouth === 'open' || p.mouth === 'spit') E(hx, hy + 8, 6, 4.5, sk);
    if (p.mouth === 'huge') E(hx, hy + 9, 6.5, 6.5, sk);
    if (!o.hoodie && !o.noEars) { E(hx - 8, hy + 1, 1.8, 2.6, sk); E(hx + 8, hy + 1, 1.8, 2.6, sk); }
    E(hx, hy, 8, 9.5, sk);
    if (o.hair) hair(X);
    if (o.hoodie) {
      clip(hx - 12, hy - 13, hx + 12, hy - 4.5, () => E(hx, hy - 1.5, 9.6, 9.5, X.sh));
      R(hx - 7, hy - 5, 14, 1, X.sh[4]); ln(hx - 4, hy + 9, hx - 4, hy + 14, WHITE); ln(hx + 3, hy + 9, hx + 3, hy + 13, WHITE);
    }
    if (o.bandage) remap(sk, RP('#eeeae0'), () => { R(hx - 9, hy - 7, 18, 3, 0); }), D(hx + 4, hy - 6, GOO[2]);
    if (o.faceFn) o.faceFn(X); else face(hx, hy, sk, EYES[o.eye || 'y'], p.eyes, p.mouth);
    if (o.stitches) { const sc = sk[4]; ln(hx + 2, hy - 8, hx + 6, hy - 4, sc); D(hx + 3, hy - 5, sc); D(hx + 5, hy - 7, sc); }
    if (o.goggles) {
      const gl = RP('#7fd8ee'), e = EYES[o.eye || 'y'];
      remap(sk, K('#3a3a40'), () => R(hx - 9, hy - 1, 18, 2, 0)); remap(RP(o.hair || o.skin), K('#3a3a40'), () => R(hx - 13, hy - 1, 26, 2, 0));
      for (const sd of [-1, 1]) { E(hx - 0.5 + sd * 4, hy - 0.5, 3.4, 3, gl, K('#2a2a30')); R(hx - 0.5 + sd * 4 - 1, hy - 1, 2, 2, e[0]); D(hx - 0.5 + sd * 4 - 1, hy - 1, e[1]); D(hx - 0.5 + sd * 4 - 2.5, hy - 2.5, WHITE); }
    }
    if (o.cap) {
      const cr = RP(o.cap);
      P([hx - 10, hy - 11.6, hx + 10, hy - 11.6, hx + 9, hy - 5, hx - 9, hy - 5], cr);
      R(hx - 9, hy - 7, 18, 1, cr[4]);
      P([hx - 9, hy - 5.5, hx + 9, hy - 5.5, hx + 10, hy - 3, hx - 10, hy - 3], RP('#1a1a1e'));
      B(hx - 1.5, hy - 10, 3, 2.5, 0.5, RP('#c8ccd4'));
    }
    if (o.helmet) {
      const hr = RP(o.helmet);
      clip(hx - 14, hy - 16, hx + 14, hy - 2.5, () => E(hx, hy - 2.5, 10.5, 9.4, hr));
      R(hx - 10, hy - 3.5, 21, 1, hr[4]);
      if (o.visor) { B(hx - 9, hy - 8, 18, 4, 1.5, RP(o.visor)); R(hx - 6, hy - 7, 4, 1, WHITE); }
      if (o.strap) { ln(hx - 8, hy - 2, hx - 5, hy + 9, K('#2a2418')); ln(hx + 8, hy - 2, hx + 5, hy + 9, K('#2a2418')); }
    }
    if (o.hardhat) {
      const hr = RP(o.hardhat);
      clip(hx - 14, hy - 17, hx + 14, hy - 4, () => E(hx, hy - 4, 9.4, 7.8, hr));
      E(hx, hy - 4, 12, 1.9, hr);
      remap(hr, RP('#fff0a0'), () => R(hx - 1, hy - 12, 2, 7, 0));
      E(hx, hy - 7.5, 1.8, 1.6, RP('#fff8d0'));
    }
  }

  function hoodHead(X) {
    const { o, p, hx, hy, sk } = X;
    E(hx, hy, 10.5, 11.5, X.sh);
    B(hx - 7, hy - 6, 14, 12, 3.5, RP('#1e3036'));
    clip(hx - 6, hy - 5, hx + 6, hy + 5, () => dim(-0.55, () => E(hx, hy + 1, 7, 9, sk, 0)));
    face(hx, hy - 1, sk, EYES[o.eye || 'y'], p.eyes, 'none');
    ln(hx - 5, hy - 5, hx - 2, hy - 2, K('#9ad0d8')); D(hx + 4, hy - 5, K('#9ad0d8'));       // glass shine
    B(hx - 3.5, hy + 5, 7, 5, 1.5, RP('#2c2c30'));                                         // the mask
    E(hx - 5.5, hy + 8, 2.4, 2.4, RP('#3c3c44')); E(hx + 5.5, hy + 8, 2.4, 2.4, RP('#3c3c44'));
    R(hx - 2, hy + 7, 4, 1, K('#55555e'));
  }

  function arm(X, sd, pose) {
    const { o, cx, th, top } = X, A = ARMS[pose];
    if (!A) return;
    const sx = cx + sd * 12.5 * th, sy = top + 4;
    const ex = cx + sd * A[0] * th, ey = top + A[1], wx = cx + sd * A[2] * th, wy = top + A[3];
    const hx = cx + sd * A[4] * th, hy = top + A[5], ang = sd > 0 ? A[6] : PI - A[6];
    const long = o.sleeves === 'long' || o.coat, sleeve = o.coat ? X.coat : X.sh;
    if (o.sleeves === 'none' || (!long && !o.dress)) L(sx, sy, ex, ey, 3.4 * th, 3.1 * th, X.sk);
    L(ex, ey, wx, wy, 3.1 * th, 2.6 * th, long ? sleeve : X.sk);
    if (o.sleeves !== 'none') {
      if (long) L(sx, sy, ex, ey, 3.7 * th, 3.3 * th, sleeve);
      else L(sx, sy, sx + (ex - sx) * 0.55, sy + (ey - sy) * 0.55, 4 * th, 3.8 * th, sleeve);
    }
    if (o.armStripe && long) remap(sleeve, RP(o.armStripe), () => { L(sx + sd * 3, sy, ex + sd * 3, ey, 0.6, 0.6, 0); L(ex + sd * 2.6, ey, wx + sd * 2.2, wy, 0.6, 0.6, 0); });
    if (o.pads) E(sx + sd * 0.5, sy - 0.5, 4.6, 3.6, RP(o.pads));
    if (o.joints) { ln(ex - 2.5, ey, ex + 2.5, ey, X.sk[4]); ln(wx - 2.5, wy, wx + 2.5, wy, X.sk[4]); }
    if (o.wristband && sd === -1) { const t = 0.8; R(ex + (wx - ex) * t - 2.5, ey + (wy - ey) * t - 0.5, 5, 2, WHITE); }
    hand(hx, hy, ang, A[7], X.hnd, A[8]);
    if (o.tag && sd === -1) { ln(hx, hy + 2, hx - 1, hy + 6, K('#cfcfcf')); B(hx - 3, hy + 6, 4, 3, 0.5, RP('#f4f0e0')); D(hx - 2, hy + 7, K('#c83a3a')); }
    if (o.bag && sd === (o.bagSide || -1)) {
      const br = RP(o.bag);
      ln(hx - 2, hy - 1, hx - 2.5, hy + 3, br[4]); ln(hx + 2, hy - 1, hx + 2.5, hy + 3, br[4]);
      B(hx - 5.5, hy + 3, 11, 12, 1.5, br); R(hx - 4, hy + 6, 8, 1, br[1]); R(hx - 3, hy + 8, 6, 2, K('#f2e6a0'));
    }
  }

  // Dead: lying on the floor (head at the left, turned to us), in a goo puddle. 88 x 26.
  function humanDead(o) {
    const sk = RP(o.skin), sh = RP(o.shirt), pa = RP(o.pants || o.shirt), sho = RP(o.shoes || '#3a302c');
    const lp = o.bare ? sk : pa, coat = o.coat ? RP(o.coat) : null;
    puddle(44, 22, 38, 3.8);
    dim(-0.3, () => { grp(() => L(56, 15, 77, 12, 4.1, 3.3, lp)); if (o.boots) L(70, 13, 77, 12, 3.6, 3.4, sho); E(80, 9.8, 2.6, 4.1, sho); });
    grp(() => L(56, 19, 78, 19.5, 4.3, 3.4, lp)); if (o.boots) L(71, 19, 78, 19.5, 3.8, 3.5, sho);
    if (o.legStripe) remap(lp, RP(o.legStripe), () => L(57, 22.5, 77, 22.5, 0.6, 0.6, 0));
    E(81.5, 17.5, 2.7, 4.3, sho);
    if (o.dress) P([20, 11, 52, 10, 66, 13, 67, 22, 50, 24, 20, 23], sh);
    else B(20, 10.5, 38, 13, 5, o.overalls ? pa : sh);
    if (o.coat) { P([20, 9.5, 40, 9.5, 62, 12, 64, 21, 40, 23.5, 20, 23.5], coat); B(26, 13, 18, 4, 1.5, sh, sh[4]); }
    if (o.armour) B(26, 11.5, 22, 9, 3, RP(o.armour));
    if (o.tie) L(28, 15, 42, 15, 1.4, 1.8, RP(o.tie));
    if (o.deadChest) o.deadChest();
    const sl = o.coat ? coat : sh, long = o.sleeves === 'long' || o.coat;
    L(27, 10.5, 36, 7.5, 3.3, 3, long ? sl : sk); L(36, 7.5, 43, 10.5, 2.9, 2.6, long ? sl : sk);
    if (!long && o.sleeves !== 'none') L(27, 10.5, 31, 9, 3.8, 3.7, sl);
    hand(45.5, 11.5, 0.5, 0.9, RP(o.gloves || o.skin), 'open');
    const X = { o, p: { f: 'dead', eyes: 'x', mouth: o.hood ? 'none' : 'tongue' }, f: 'dead', cx: 14, th: 1, bob: 0, top: 26, hx: 14, hy: 14, sk, sh, pa, sho, coat };
    if (o.hairStyle === 'long' || o.hairStyle === 'stringy') E(10, 18, 7, 6, RP(o.hair));
    head(X);
    L(26, 21, 46, 23, 3, 2.6, long ? sl : sk); hand(49, 22.5, 0.2, 0.9, RP(o.gloves || o.skin), 'open');
    if (o.deadFront) o.deadFront();
  }

  // All the frames of a humanoid: walk 60 wide, attack 72, hurt 66, dead 88 x 26.
  function humanFrames(o) {
    const fr = {
      walk0: pic(60, 84, () => human(o, 'walk0')),
      walk1: pic(60, 84, () => human(o, 'walk1')),
      attack: pic(72, 84, () => at(6, 0, 1, () => human(o, 'attack'))),
      hurt: pic(72, 84, () => at(6, 0, 1, () => human(o, 'hurt'))),
      dead: pic(88, 26, () => humanDead(o)),
    };
    return fr;
  }

  // ---- Walker skins ------------------------------------------------------------------------------------------
  const SKINS = {
    civilian: { skin: '#8fae76', shirt: '#c0563c', pants: '#41619a', shoes: '#dcd8cc', shoeTrim: '#8a8a8a', hair: '#4a3324', sleeves: 'short', rips: true, stitches: true },
    patient: { skin: '#a6ba9e', shirt: '#a4cadc', dots: '#6f9fbc', dress: true, bare: true, shoes: '#a6ba9e', sleeves: 'short', bandage: true, wristband: true, neat: true, eye: 'y' },
    doctor: { skin: '#8aa98c', shirt: '#8fb4dc', tie: '#2f4f8f', coat: '#e8eeec', pants: '#585c66', shoes: '#2a2626', hair: '#2e2622', hairStyle: 'neat', sleeves: 'long', stetho: true, neck: 'collar', collar: '#8fb4dc', neat: true },
    nurse: { skin: '#90b08a', shirt: '#4aa2cc', pants: '#4aa2cc', shoes: '#ecece8', hair: '#6a4026', hairStyle: 'bun', neck: 'v', sleeves: 'short', pocket: true, neat: true },
    cop: { skin: '#86a676', shirt: '#33508f', pants: '#1f2b4b', shoes: '#1c1a1a', sleeves: 'short', cap: '#1f2b4b', belt: '#18181a', radio: true, neat: true, neck: 'collar', collar: '#33508f', eye: 'r' },
    worker: { skin: '#94ad7c', shirt: '#d8e4f0', tie: '#bc302a', pants: '#3e4048', shoes: '#1e1c1c', hair: '#5a3a22', hairStyle: 'neat', sleeves: 'long', neck: 'collar', collar: '#eef4fa', lanyard: true },
    shopper: { skin: '#8aa996', shirt: '#8c50a8', pants: '#44679e', shoes: '#e4e0e0', hair: '#d8b45a', hairStyle: 'long', sleeves: 'long', zip: true, bag: '#ec6ea4', neat: true,
      pose: f => f === 'walk0' ? { aL: 'hang', aR: 'reach' } : f === 'walk1' ? { aL: 'hang', aR: 'hang' } : f === 'attack' ? { aL: 'hang' } : null },
    soldier: { skin: '#7f9e6a', shirt: '#66743f', pants: '#66743f', shoes: '#2c2618', boots: true, camo: ['#3f4b27', '#8f8a55'], helmet: '#526036', strap: true, sleeves: 'long', belt: '#3a3420', neat: true, eye: 'o' },
    scientist: { skin: '#93ae95', shirt: '#6a4a9a', coat: '#f2f6f4', pants: '#3a3a44', shoes: '#2a2626', hair: '#e0e0dc', hairStyle: 'wild', goggles: true, sleeves: 'long', pens: true, neat: true, eye: 'g' },
    hazmat: { skin: '#8fae76', shirt: '#e8c42a', pants: '#e8c42a', shoes: '#262626', boots: true, gloves: '#2a2a2a', hood: true, sleeves: 'long', neat: true, bands: '#7a7a7a', eye: 'y' },
    sewerman: { skin: '#86a06c', shirt: '#3e4c50', pants: '#e2762a', overalls: true, shoes: '#2e4a2a', boots: true, hardhat: '#f2c21e', sleeves: 'long', bands: '#eef0a8', neat: true, gloves: '#3a3a30' },
  };
  for (const k in SKINS) ZART['walker_' + k] = { hw: 0.72, frames: humanFrames(SKINS[k]) };
  ZART.walker = ZART.walker_civilian;


  // ---- Runner: lean and fast, red tracksuit with the hood up, leaning forward, arms pumping ---------------------
  const RUNNER = {
    skin: '#a9c27a', shirt: '#c8302a', pants: '#b62a26', shoes: '#f0f0ea', shoeTrim: '#c8302a', sleeves: 'long', thin: 0.88, eye: 'r',
    hoodie: true, lean: 3, legStripe: '#f2f2ea', armStripe: '#f2f2ea', zip: true, neat: true, stride: 9, neck: 'none',
    pose: f => f === 'walk0' ? { aL: 'pumpUp', aR: 'pumpDown', tilt: -1 } : f === 'walk1' ? { aL: 'pumpDown', aR: 'pumpUp', tilt: 1, bob: -2 } : null,
  };

  // ---- Spitter: swollen green throat and cheeks; spits goo ----------------------------------------------------
  const SAC = RP('#a8e04c'), SACL = K('#f4ffc4'), VEIN = K('#3f8a2a');
  const SPITTER = {
    skin: '#7fa79a', shirt: '#7c7a66', pants: '#4a3e30', shoes: '#2e2a26', hair: '#2e3a2a', eye: 'g', sleeves: 'none', rips: true, neck: 'none',
    pose: f => f === 'attack' ? { mouth: 'spit', aL: 'back', aR: 'back', headY: -1 } : null,
    chest: X => {                                                                   // the swollen throat
      const { hx, hy, p } = X, big = p.f === 'attack' ? 1.15 : p.f === 'hurt' ? 0.85 : 1;
      E(hx, hy + 12.5, 7.5 * big, 5.5 * big, SAC);
      D(hx - 4, hy + 12, SACL); D(hx + 3, hy + 15, SACL); D(hx + 5, hy + 11, SACL);
      ln(hx - 6, hy + 13, hx - 2, hy + 16, VEIN); ln(hx + 1, hy + 10, hx + 4, hy + 13, VEIN);
    },
    afterHead: X => {
      const { hx, hy, p } = X, big = p.f === 'attack' ? 1.2 : 1;
      const ch = RP('#9cc882');
      E(hx - 7, hy + 4, 2.6 * big, 3 * big, ch, 0); E(hx + 7, hy + 4, 2.6 * big, 3 * big, ch, 0);   // puffed cheeks
      D(hx - 7, hy + 3, SACL); D(hx + 6, hy + 5, SACL);
      if (p.f === 'attack') {                                                        // a goo ball on its way
        E(hx, hy + 16, 4.2, 3.8, GOO); D(hx - 2, hy + 14, GOOL); D(hx - 1, hy + 14, GOOL);
        E(hx - 6, hy + 19, 1.5, 1.5, GOO); E(hx + 6, hy + 20, 1.3, 1.3, GOO); E(hx + 3, hy + 22, 1.1, 1.1, GOO);
      }
    },
  };

  // ---- Bomb carrier: red bomb sticks with a lit fuse strapped to its chest; arms up to attack -----------------
  function bombSticks(x, y, s, sparkUp) {
    const red = RP('#dc3a2c'), tape = K('#26221e');
    for (let i = 0; i < 4; i++) { B(x - 9 * s + i * 4.5 * s, y, 4.5 * s, 15 * s, 1.6 * s, red); R(x - 8 * s + i * 4.5 * s, y, 2.5 * s, 1, K('#f6c8a8')); }
    R(x - 10 * s, y + 3 * s, 20 * s, 2 * s, tape); R(x - 10 * s, y + 11 * s, 20 * s, 2 * s, tape);
    const fx = x + 4.5 * s, fy = y;
    ln(fx, fy, fx + 1 * s, fy - 3 * s, K('#3a3428')); ln(fx + 1 * s, fy - 3 * s, fx + 4 * s, fy - 5 * s, K('#3a3428'));
    spark(fx + 5 * s, fy - 6 * s - (sparkUp ? 1 : 0));
  }
  const BOMBIE = {
    skin: '#8fb573', shirt: '#6a5e3e', pants: '#4a4a52', shoes: '#2a2622', hair: '#2a2018', eye: 'o', sleeves: 'short', rips: true,
    pose: f => f === 'attack' ? { aL: 'up', aR: 'up', mouth: 'grin', eyes: 'wide', headY: 0 } : null,
    chest: X => {
      const { cx, top, p } = X, strap = RP('#4a3622');
      L(cx - 10, top + 0.5, cx - 7, top + 8, 1.2, 1.2, strap); L(cx + 10, top + 0.5, cx + 7, top + 8, 1.2, 1.2, strap);
      bombSticks(cx, top + 6, 1, p.f === 'walk1');
    },
    afterHead: X => {                                                                // a red spotted bandana
      const { hx, hy, sk } = X, rd = RP('#cc3030');
      remap(sk, rd, () => R(hx - 9, hy - 7, 18, 3, 0)); remap(RP('#2a2018'), rd, () => R(hx - 9, hy - 7, 18, 3, 0));
      P([hx + 7, hy - 7, hx + 12.5, hy - 9, hx + 11.5, hy - 6, hx + 13, hy - 3.5, hx + 8, hy - 4.5], rd);
      for (let i = -7; i < 8; i += 4) D(hx + i, hy - 6, K('#f4e8e0'));
    },
  };

  // ---- Riot zombie: helmet, padding, and a big dark riot shield with a little window ---------------------------
  const RIOT = {
    skin: '#86a676', shirt: '#2e3648', pants: '#262c3a', shoes: '#141416', boots: true, sleeves: 'long', gloves: '#1c1c1e', helmet: '#262e40',
    visor: '#a4c4d4', armour: '#3c465c', pads: '#3c465c', neat: true, eye: 'r', neck: 'none', belt: '#141416',
    deadFront: () => { P([50, 21, 84, 19, 87, 24, 52, 26], RP('#4c535c')); B(60, 20.5, 10, 2, 0.5, RP('#8eaabc'), 0); },
  };
  function riotShield(X) {
    const { cx, top, p } = X, f = p.f;
    let mx = cx + (f === 'walk0' ? -1 : f === 'walk1' ? 1 : 0), my = top + 27, w = 30, h = 45, a = 0;
    if (f === 'attack') { w = 34; h = 47; my = top + 23; }
    if (f === 'hurt') { mx += 9; my += 3; a = 0.32; }
    const q = (u, v) => [mx + u * Math.cos(a) - v * Math.sin(a), my + u * Math.sin(a) + v * Math.cos(a)];
    const quad = (u0, v0, u1, v1) => [...q(u0, v0), ...q(u1, v0), ...q(u1, v1), ...q(u0, v1)];
    P(quad(-w / 2, -h / 2, w / 2, h / 2), RP('#3c434c'));
    P(quad(-w / 2 + 2, -h / 2 + 2, w / 2 - 2, h / 2 - 2), RP('#566069'), 0);
    P(quad(-w / 2 + 5, -h / 2 + 4, w / 2 - 5, -h / 2 + 13), RP('#86a4b6'));                  // the window
    const g1 = q(-w / 2 + 8, -h / 2 + 11), g2 = q(-w / 2 + 13, -h / 2 + 6);
    ln(g1[0], g1[1], g2[0], g2[1], K('#e4f4ff'));
    for (const [u, v] of [[-w / 2 + 4, h / 2 - 4], [w / 2 - 5, h / 2 - 4], [-w / 2 + 4, 0], [w / 2 - 5, 0]]) { const b = q(u, v); D(b[0], b[1], K('#a8b0b8')); }
    const s1 = q(-4, 6), s2 = q(3, 12); ln(s1[0], s1[1], s2[0], s2[1], K('#78828c'));
    const s3 = q(5, -2), s4 = q(9, 3); ln(s3[0], s3[1], s4[0], s4[1], K('#78828c'));
  }
  const RIOT_S = Object.assign({}, RIOT, {
    pose: f => f === 'attack' ? { aL: 'shield', aR: 'claw' } : f === 'hurt' ? { aL: 'fling', aR: 'shield' } : { aL: 'shield', aR: 'shield' },
    front: riotShield,
  });

  // ---- Screamer: thin, stringy hair, long torn dress, mouth wide open; screams with sound rings ---------------
  const SCREAMER = {
    skin: '#a6bab6', shirt: '#5e4e6e', pants: '#2a2a32', shoes: '#1e1e22', thin: 0.8, hair: '#d8dce0', hairStyle: 'stringy', eye: 'c',
    sleeves: 'long', dress: true, dressLen: 73, neat: true,
    pose: f => f === 'attack' ? { mouth: 'huge', eyes: 'wide', aL: 'back', aR: 'back', headY: -1 } : f === 'hurt' ? null : { mouth: 'scream' },
    front: X => {
      if (X.p.f !== 'attack') return;
      const { hx, hy } = X, c1 = K('#e0fdff'), c2 = K('#8ee8f4');
      for (const [r, c, a] of [[13, c1, 0.75], [17.5, c2, 0.6]]) { arc(hx, hy + 5, r, -a, a, c); arc(hx, hy + 5, r, PI - a, PI + a, c); }
    },
  };

  // ---- Mannequin: smooth beige plastic, blank face, stiff; a creepy cracked smile when it attacks -------------
  const MANNEQUIN = {
    skin: '#e8d0a8', shirt: '#e8d0a8', pants: '#e8d0a8', shoes: '#e8d0a8', sleeves: 'none', neat: true, neck: 'none', stiff: true,
    noEars: true, joints: true, tag: true,
    pose: f => f === 'walk0' ? { aL: 'straight', aR: 'stiffReach', tilt: -2 } : f === 'walk1' ? { aL: 'stiffReach', aR: 'straight', tilt: 2, bob: 0 }
      : f === 'hurt' ? { aL: 'straight', aR: 'fling', tilt: 3 } : null,
    chest: X => {
      const { cx, top, sk, p } = X;
      R(cx - 10, top + 21, 20, 1, sk[3]);                                           // the waist seam
      R(cx - 4, top + 5, 2, 1, sk[3]); R(cx + 2, top + 5, 2, 1, sk[3]);
      if (p.f === 'hurt') { ln(cx - 6, top + 3, cx - 2, top + 9, OLC); ln(cx - 2, top + 9, cx - 4, top + 14, OLC); ln(cx - 4, top + 14, cx + 1, top + 19, OLC); }
    },
    faceFn: X => {
      const { hx, hy, sk, p } = X, f = p.f;
      R(hx - 5, hy - 1, 2, 1, sk[3]); R(hx + 3, hy - 1, 2, 1, sk[3]);              // eye dents
      D(hx - 1, hy + 2, sk[0]); R(hx - 1, hy + 4, 2, 1, sk[3]);                     // a nose
      if (f === 'attack') {
        D(hx - 5, hy - 1, EYES.r[0]); D(hx + 4, hy - 1, EYES.r[0]);
        R(hx - 5, hy + 6, 10, 1, MOUTH); R(hx - 4, hy + 7, 8, 1, MOUTH); D(hx - 6, hy + 5, MOUTH); D(hx + 5, hy + 5, MOUTH); D(hx - 7, hy + 4, MOUTH); D(hx + 6, hy + 4, MOUTH);
        for (let i = -4; i < 4; i += 2) D(hx + i, hy + 6, TEETH);
        ln(hx - 7, hy + 4, hx - 8, hy + 1, OLC); ln(hx - 8, hy + 1, hx - 6, hy - 2, OLC);
        ln(hx + 6, hy + 4, hx + 7, hy + 2, OLC); ln(hx + 7, hy + 2, hx + 6, hy - 1, OLC); ln(hx + 6, hy - 1, hx + 7, hy - 4, OLC);
      }
      if (f === 'hurt' || f === 'dead') {
        ln(hx - 1, hy - 9, hx + 1, hy - 5, OLC); ln(hx + 1, hy - 5, hx - 2, hy - 2, OLC); ln(hx - 2, hy - 2, hx + 1, hy + 3, OLC); ln(hx + 1, hy - 5, hx + 4, hy - 4, OLC);
        E(hx + 6, hy - 6, 2.2, 1.8, RP('#4a3a2a'), 0); D(hx + 5, hy - 7, K('#2a2018'));
      }
    },
    afterHead: X => { const { hx, hy } = X, br = RP('#c83a3a'); E(hx - 1, hy - 8, 9.5, 3.2, br); D(hx - 1, hy - 12, br[3]); },
  };

  // ==== Crawler: on its belly, crawling at you (feet up behind its back). 80 x 36, hw 0.3 =====================
  const CR = { sk: RP('#8ca88c'), sh: RP('#6c6a82'), pa: RP('#4c4a3c'), sho: RP('#3a302c'), hr: RP('#3a3a30') };
  function crawler(f) {
    const cx = 40, { sk, sh, pa, sho, hr } = CR, atk = f === 'attack', hurt = f === 'hurt', w0 = f === 'walk0';
    dim(-0.4, () => B(cx - 7.5, 2, 15, 6, 2, pa));                                   // the hips, far behind (its legs are flat on the floor)
    dim(-0.15, () => P([cx - 7.5, 6, cx + 7.5, 6, cx + 15, 15, cx + 16, 21, cx - 16, 21, cx - 15, 15], sh));   // the back, going away
    remap(sh, sk, () => P([cx - 5, 8, cx + 4, 7.5, cx + 2, 13, cx - 1, 11, cx - 3, 14], 0));
    for (let i = 0; i < 3; i++) D(cx - 1, 8.5 + i * 2, sk[3]);
    for (const sd of [-1, 1]) {
      const fwd = !atk && !hurt && (sd === -1) === w0;
      let ex, ey, hx, hy, s, ang;
      if (atk) { ex = cx + sd * 22; ey = 15; hx = cx + sd * 15; hy = 27.5; s = 1.35; ang = PI / 2 - sd * 0.35; }
      else if (hurt) { ex = cx + sd * 25; ey = 14; hx = cx + sd * 31; hy = 27; s = 1.1; ang = sd > 0 ? 0.9 : PI - 0.9; }
      else if (fwd) { ex = cx + sd * 22; ey = 19; hx = cx + sd * 18; hy = 28; s = 1.25; ang = PI / 2 + sd * 0.15; }
      else { ex = cx + sd * 25; ey = 14; hx = cx + sd * 27; hy = 27; s = 1; ang = PI / 2 - sd * 0.35; }
      dim(fwd || atk ? 0 : -0.15, () => {
        L(ex, ey, hx, hy - 2.5 * s, 3.1, 2.7, sk);
        L(cx + sd * 12, 17, ex, ey, 3.5, 3.1, sk);
        E(cx + sd * 12.5, 17, 4.4, 3.8, sh);                                          // a torn sleeve
        hand(hx, hy, ang, s, sk, atk || hurt ? 'claw' : 'open');
      });
    }
    const hx = cx + (hurt ? 2 : 0), hy = atk ? 19 : hurt ? 17 : 22;
    const X = { o: { hair: '#3a3a30', hairStyle: 'messy' }, hx, hy };
    if (atk) E(hx, hy + 8, 6, 4.5, sk);
    E(hx - 8, hy + 1, 1.8, 2.6, sk); E(hx + 8, hy + 1, 1.8, 2.6, sk);
    E(hx, hy, 8, 9.5, sk);
    hair(X);
    face(hx, hy, sk, EYES.r, atk ? 'wide' : hurt ? 'squeeze' : 'glow', atk ? 'open' : hurt ? 'ow' : 'slack');
    if (!atk && !hurt) { R(hx + 1, hy + 7, 1, 3, GOO[2]); D(hx + 1, hy + 10, GOO[3]); }
    if (hurt) splat(hx + 9, hy - 5);
  }

  function crawlerDead() {
    const { sk, sh, pa, sho, hr } = CR;
    puddle(42, 16, 36, 3.4);
    dim(-0.3, () => B(35, 3, 14, 5, 2, pa));
    E(42, 10.5, 15, 5.5, sh);
    for (const sd of [-1, 1]) { L(42 + sd * 11, 12, 42 + sd * 23, 14, 3.2, 2.8, sh); L(42 + sd * 23, 14, 42 + sd * 31, 15.5, 2.8, 2.4, sk); hand(42 + sd * 34, 16, sd > 0 ? 0.2 : PI - 0.2, 0.9, sk, 'open'); }
    E(42, 14, 7.5, 5.5, sk);
    P([34.5, 14, 35, 11, 38, 8.6, 42, 8.2, 46, 8.6, 49, 11, 49.5, 14, 46, 12.5, 43, 13.5, 40, 12.5, 37, 13.5], hr);
    ln(39, 16, 45, 16, sk[4]); D(41, 15, sk[4]); D(43, 17, sk[4]);
  }

  // ==== Brute: huge and muscled, tiny head, fists like hams. 96 x 106, hw 0.92 =================================
  // The Road Hulk is this body 1.4 times bigger, with its gear (o = colours and extra drawing).
  const BRUTE = { sk: '#5f8f4e', pa: '#4c3a2a', sho: '#2c2420', eye: 'o', shackle: true, rope: '#a08a5a', scar: true };
  function bigFist(x, y, s, sk, up, wrap) {
    B(x - 7 * s, y - 6 * s, 14 * s, 12 * s, 4 * s, sk);
    for (let i = -1; i <= 1; i++) R(x + i * 3.5 * s - 0.5, up ? y - 5.5 * s : y + 1 * s, 1, 4 * s, sk[4]);
    R(x - 5 * s, y - 2 * s, 3 * s, 1, sk[1]);
    if (wrap) remap(sk, RP(wrap), () => R(x - 8 * s, up ? y + 2 * s : y - 5 * s, 16 * s, 3 * s, 0));
  }
  function brute(f, o) {
    const cx = 48, sk = RP(o.sk), pa = RP(o.pa), sho = RP(o.sho), mt = RP('#8a8e96');
    const w0 = f === 'walk0', w1 = f === 'walk1', atk = f === 'attack', hurt = f === 'hurt', chg = f === 'special';
    const bob = w1 ? -1 : atk ? 2 : hurt ? -1 : chg ? 7 : 0, tilt = w0 ? -2 : w1 ? 2 : hurt ? 3 : 0;
    const lift = w0 ? 1 : w1 ? -1 : chg ? -1 : 0, wide = atk ? 3 : chg ? 4 : 0;
    for (const sd of lift === -1 ? [-1, 1] : [1, -1]) {
      const up = lift === sd, hpx = cx + sd * 11, hpy = 72 + bob;
      const kx = cx + sd * (up ? 10 : 14 + wide), ky = up ? 86 : 89, ax = cx + sd * (up ? 11 : 14 + wide), ay = up ? 98 : 101;
      dim(up ? -0.3 : 0, () => {
        grp(() => { L(hpx, hpy, kx, ky, 8.6, 7.4, sk); L(kx, ky, ax, ay, 7.4, 6.2, sk); });
        if (o.longPants) grp(() => { L(hpx, hpy, kx, ky, 9.2, 8, pa); L(kx, ky, ax, ay - 4, 8, 7.2, pa); });
        else {
          grp(() => L(hpx, hpy, hpx + (kx - hpx) * 0.8, hpy + (ky - hpy) * 0.8, 9.4, 8.8, pa));
          remap(pa, sk, () => { const hx = hpx + (kx - hpx) * 0.8, hy = hpy + (ky - hpy) * 0.8; P([hx - 6, hy + 9, hx - 3, hy + 5, hx, hy + 9, hx + 3, hy + 5.5, hx + 6, hy + 9], 0); });
        }
        if (o.kneePad) { E(kx, ky - 1, 6, 5, mt); D(kx - 2, ky - 3, K('#e8ecf0')); }
        if (o.boots) { B(ax - 8, ay - 9, 16, 12, 3, sho); R(ax - 8, ay - 6, 16, 1, K('#8a8e96')); D(ax + 3, ay - 6, K('#d8dce0')); }
        B(ax - 8, ay - 2, 16, 6, 2.5, sho); R(ax - 7, ay + 2, 14, 1, K('#5a4a3a'));
      });
    }
    B(cx - 21, 63 + bob, 42, 14, 5, pa);
    if (o.rope) { R(cx - 20, 65 + bob, 40, 2, K(o.rope)); D(cx + 6, 67 + bob, K(o.rope)); D(cx + 7, 68 + bob, K(o.rope)); }
    const t = 28 + bob + (chg ? 3 : 0), hx = cx + tilt, hy = 17 + (o.headY || 0) + bob + (hurt ? -2 : 0) + (atk ? 1 : 0) + (chg ? 10 : 0);
    P([cx - 9, 15 + bob, cx + 9, 15 + bob, cx + 22, t + 2, cx + 33, t + 7, cx + 31, t + 22, cx + 22, t + 40, cx - 22, t + 40, cx - 31, t + 22, cx - 33, t + 7, cx - 22, t + 2], sk);
    E(cx - 10, t + 12, 11, 7.5, sk); E(cx + 10, t + 12, 11, 7.5, sk);              // chest
    R(cx - 1, t + 21, 2, 15, sk[3]); R(cx - 8, t + 26, 16, 1, sk[3]); R(cx - 7, t + 31, 14, 1, sk[3]);
    if (o.scar) { ln(cx - 15, t + 4, cx + 3, t + 19, sk[4]); for (let i = 0; i < 4; i++) { const u = cx - 13 + i * 4.5, v = t + 6 + i * 3.8; ln(u - 1, v + 1.5, u + 1, v - 1.5, K('#2a3a22')); } }
    if (o.torso) o.torso({ cx, t, bob, sk, f });
    const arms = atk ? ['up', 'up'] : hurt ? ['fling', 'fling'] : chg ? ['charge', 'charge'] : w0 ? ['back', 'fwd'] : ['fwd', 'back'];
    const drawHead = () => {
      const [rx, ry] = o.headR || [9, 10];
      if (!chg) { E(hx - rx, hy + 1, 1.8, 2.6, sk); E(hx + rx, hy + 1, 1.8, 2.6, sk); }
      E(hx, hy, rx, ry, sk);
      if (o.head) o.head({ hx, hy, rx, ry, sk, f });
      else { R(hx - 7, hy - 3, 14, 1, sk[4]); D(hx - 1, hy - 8, sk[4]); ln(hx + 2, hy - 9, hx + 6, hy - 5, sk[4]); }
      const fs = o.faceS || 1, fy = chg ? hy + 4 : hy + 1;
      at(hx, fy, fs, () => face(0, 0, sk, EYES[o.eye], atk ? 'wide' : hurt ? 'squeeze' : 'glow', atk ? 'open' : hurt ? 'ow' : chg ? 'grin' : 'slack'));
      if (!atk && !hurt && !chg) at(hx, fy, fs, () => { D(-3, 4, TEETH); D(2, 4, TEETH); D(-3, 3, TEETH); D(2, 3, TEETH); });
      if (o.afterHead) o.afterHead({ hx, hy, rx, ry, sk, f, fy, fs });
    };
    if (chg) drawHead();                                                             // charging: head down between the shoulders
    for (const sd of [-1, 1]) {
      const pose = arms[sd < 0 ? 0 : 1], sx = cx + sd * 29, sy = t + 8 - (chg ? 5 : 0);
      let ex, ey, wx, wy, fs = 1;
      if (pose === 'fwd') { ex = cx + sd * 38; ey = t + 25; wx = cx + sd * 34; wy = t + 41; fs = 1.15; }
      else if (pose === 'back') { ex = cx + sd * 39; ey = t + 23; wx = cx + sd * 40; wy = t + 39; fs = 0.95; }
      else if (pose === 'up') { ex = cx + sd * 38; ey = t - 4; wx = cx + sd * 22; wy = t - 15; fs = 1.1; }
      else if (pose === 'charge') { ex = cx + sd * 38; ey = t + 22; wx = cx + sd * 17; wy = t + 33; fs = 1.25; }
      else { ex = cx + sd * 42; ey = t + 17; wx = cx + sd * 50; wy = t + 24; }
      dim(pose === 'back' ? -0.2 : 0, () => {
        grp(() => { L(sx, sy, ex, ey, 9, 7.6, sk); L(ex, ey, wx, wy, 8, 8.6, sk); });
        E(sx + sd, sy - 1, 9.5, 8.5, sk);
        if (o.shoulder) o.shoulder(sx + sd, sy - 1, sd);
        if (o.shackle && sd > 0) { B(wx - 8, wy - 2, 16, 4, 1, mt); for (let i = 0; i < 3; i++) E(wx + 6 + i * 1.5, wy + 3 + i * 3.5, 1.4, 1.9, mt); }
        const up = pose === 'up';
        bigFist(up ? wx - sd : wx, up ? wy - 6 * fs : wy + 6 * fs, fs, sk, up, o.wrap);
      });
    }
    if (!chg) drawHead();
    if (hurt) splat(cx + 8, t + 12, 1.4);
  }
  function bruteDead(o) {
    const sk = RP(o.sk), pa = RP(o.pa), sho = RP(o.sho), mt = RP('#8a8e96');
    puddle(66, 31, 58, 4.4);
    dim(-0.3, () => { grp(() => L(82, 21, 110, 19, 8, 6.5, sk)); grp(() => L(82, 21, 98, 20, 8.8, 8.2, pa)); B(108, 9, 7, 14, 2.5, sho); });
    grp(() => L(82, 27, 112, 28, 8.4, 6.8, sk)); grp(() => L(82, 27, 99, 28, 9.2, 8.6, pa)); B(111, 18, 8, 15, 2.5, sho);
    B(26, 13, 60, 22, 9, sk); E(46, 19, 10, 6, sk); E(64, 19, 10, 6, sk); R(38, 28, 38, 1, sk[3]);
    B(78, 15, 12, 20, 4, pa); if (o.rope) R(81, 15, 2, 20, K(o.rope));
    if (o.deadDeco) o.deadDeco();
    E(9, 22, 1.8, 2.6, sk); E(27, 22, 1.8, 2.6, sk); E(18, 21, 9, 10, sk);
    if (o.head) o.head({ hx: 18, hy: 21, rx: 9, ry: 10, sk, f: 'dead' });
    face(18, 22, sk, EYES[o.eye], 'x', 'tongue');
    grp(() => L(36, 31, 60, 33, 8, 7, sk)); bigFist(64, 32, 0.85, sk, false, o.wrap);
    if (o.shackle) B(54, 29, 4, 8, 1, mt);
  }

  // ==== Bloater: a huge round belly on little legs. 96 x 90, hw 0.78 ===========================================
  const BL = { sk: RP('#a8b84a'), sh: RP('#6c5c3c'), pa: RP('#4a4038'), sho: RP('#2e2620'), pus: RP('#e4ec80'), vein: K('#5e7a24') };
  function pustule(x, y, r) { E(x, y, r, r * 0.9, BL.pus); D(x - r * 0.4, y - r * 0.4, K('#ffffe0')); }
  function bloater(f) {
    const cx = 48, { sk, sh, pa, sho, vein } = BL, w0 = f === 'walk0', w1 = f === 'walk1', atk = f === 'attack', hurt = f === 'hurt';
    const bob = w1 ? -1 : 0, tilt = w0 ? -2 : w1 ? 2 : hurt ? 3 : 0, lift = w0 ? 1 : w1 ? -1 : 0;
    for (const sd of lift === -1 ? [-1, 1] : [1, -1]) {
      const up = lift === sd, ax = cx + sd * (up ? 13 : 15), ay = up ? 82 : 84.5;
      dim(up ? -0.3 : 0, () => { grp(() => L(cx + sd * 13, 72, ax, ay, 7, 5.5, pa)); E(ax + sd, ay + 1.9, 6.5, 2.5, sho); });
    }
    const by = 52 + bob + (atk ? -1 : 0), brx = atk ? 36 : hurt ? 33 : 34, bry = atk ? 30 : 29;
    const armP = atk ? 'up' : hurt ? 'fling' : 'side';
    const drawArm = (sd, behind) => {
      const sx = cx + sd * 25, sy = 32 + bob, hi = (sd === -1) === w0 ? -3 : 0;
      let ex = cx + sd * 37, ey = 38 + hi + bob, hx = cx + sd * 41, hy = 47 + hi + bob, ang = PI / 2 - sd * 0.3, kind = 'open';
      if (armP === 'up') { ex = cx + sd * 36; ey = 22; hx = cx + sd * 35; hy = 10; ang = -PI / 2 + sd * 0.4; kind = 'claw'; }
      if (armP === 'fling') { ex = cx + sd * 38; ey = 30; hx = cx + sd * 44; hy = 34; ang = sd > 0 ? 0.2 : PI - 0.2; kind = 'claw'; }
      if (behind !== (armP === 'up')) return;
      L(ex, ey, hx, hy, 3.8, 3.4, sk); L(sx, sy, ex, ey, 4.6, 4.2, sk); E(sx + sd * 2, sy, 5, 4.4, sh);
      hand(hx, hy, ang, 1.1, sk, kind);
    };
    drawArm(-1, true); drawArm(1, true);
    E(cx, by, brx, bry, sk);
    remap(sk, sh, () => P([cx - 40, by - 32, cx + 40, by - 32, cx + 40, by - 15, cx + 30, by - 11, cx + 21, by - 15, cx + 12, by - 10, cx + 3, by - 14,
      cx - 6, by - 10, cx - 15, by - 14, cx - 24, by - 10, cx - 31, by - 13, cx - 40, by - 15], 0));
    if (hurt) remap(sk, RP('#8a9a3a'), () => E(cx - 8, by + 4, 9, 7, 0));
    E(cx + 2, by + 9, 2.6, 2, RP('#5a6a22'));                                      // belly button
    ln(cx - 22, by - 2, cx - 14, by + 6, vein); ln(cx - 14, by + 6, cx - 15, by + 14, vein); ln(cx - 14, by + 6, cx - 8, by + 9, vein);
    ln(cx + 18, by + 2, cx + 24, by + 12, vein); ln(cx + 24, by + 12, cx + 22, by + 19, vein); ln(cx + 24, by + 12, cx + 29, by + 14, vein);
    pustule(cx - 18, by + 13, 2.6); pustule(cx + 13, by - 3, 2.2); pustule(cx + 22, by + 20, 1.8); pustule(cx - 26, by - 2, 1.8); pustule(cx - 5, by + 21, 2);
    if (hurt) { splat(cx - 8, by + 2, 1.3); }
    drawArm(-1, false); drawArm(1, false);
    const hx = cx + tilt, hy = 16 + bob + (hurt ? -2 : 0) + (atk ? 1 : 0);
    E(hx, 26 + bob, 12, 4.6, sk);                                                  // double chin
    E(hx - 8, hy + 1, 1.8, 2.6, sk); E(hx + 8, hy + 1, 1.8, 2.6, sk);
    if (atk) E(hx, hy + 8, 6, 4.5, sk);
    E(hx, hy, 8.5, 9.5, sk);
    R(hx - 4, hy - 9, 2, 1, K('#3a3a22')); R(hx + 1, hy - 9.5, 3, 1, K('#3a3a22')); D(hx - 1, hy - 10, K('#3a3a22'));
    face(hx, hy, sk, EYES.l, atk ? 'wide' : hurt ? 'squeeze' : 'glow', atk ? 'open' : hurt ? 'ow' : 'slack');
    if (atk) { R(hx - 2, hy + 11, 4, 5, GOO[1]); R(hx - 1, hy + 16, 3, 4, GOO[2]); E(hx + 1, hy + 21, 3, 2, GOO); D(hx - 1, hy + 12, GOOL); }
    else if (!hurt) { R(hx + 1, hy + 7, 1, 4, GOO[2]); D(hx + 1, hy + 11, GOO[3]); }
  }
  function bloaterDead() {
    const { sk, sh, pa, sho } = BL;
    puddle(56, 24, 48, 5);
    E(20, 25, 5, 2.2, GOO); E(96, 22, 4, 2, GOO);
    P([22, 24, 28, 15, 44, 11, 66, 11, 84, 15, 92, 22, 88, 27, 26, 27], sk);
    remap(sk, sh, () => P([40, 8, 62, 8, 64, 16, 56, 14, 50, 17, 44, 14, 38, 16], 0));
    ln(36, 20, 50, 22, sk[4]); ln(56, 19, 74, 21, sk[4]); ln(44, 16, 52, 18, sk[3]);
    pustule(70, 16, 2.2); pustule(34, 19, 1.8);
    B(86, 12, 7, 10, 2.5, sho); B(93, 15, 7, 10, 2.5, sho);
    E(15, 16, 1.8, 2.6, sk); E(31, 16, 1.8, 2.6, sk); E(23, 15, 8.5, 9.5, sk);
    face(23, 15, sk, EYES.l, 'x', 'tongue');
    for (const [x, y] of [[8, 22], [104, 25], [60, 6], [76, 7]]) E(x, y, 1.6, 1.4, GOO);
  }

  // ---- register the humanoid specials, crawler, brute and bloater -----------------------------------------
  ZART.runner = { hw: 0.72, frames: humanFrames(RUNNER) };
  ZART.spitter = { hw: 0.72, frames: humanFrames(SPITTER) };
  ZART.bombie = { hw: 0.72, frames: humanFrames(BOMBIE) };
  ZART.screamer = { hw: 0.72, frames: humanFrames(SCREAMER) };
  ZART.mannequin = { hw: 0.72, frames: humanFrames(MANNEQUIN) };
  {
    const s = humanFrames(RIOT_S);
    ZART.riot = { hw: 0.72, frames: Object.assign(s, {
      walk0_ns: pic(60, 84, () => human(RIOT, 'walk0')), walk1_ns: pic(60, 84, () => human(RIOT, 'walk1')),
      attack_ns: pic(72, 84, () => at(6, 0, 1, () => human(RIOT, 'attack'))), hurt_ns: pic(72, 84, () => at(6, 0, 1, () => human(RIOT, 'hurt'))),
    }) };
  }
  ZART.crawler = { hw: 0.3, frames: {
    walk0: pic(80, 36, () => crawler('walk0')), walk1: pic(80, 36, () => crawler('walk1')),
    attack: pic(80, 36, () => crawler('attack')), hurt: pic(80, 36, () => crawler('hurt')), dead: pic(84, 20, crawlerDead),
  } };
  ZART.brute = { hw: 0.92, frames: {
    walk0: pic(102, 106, () => at(3, 0, 1, () => brute('walk0', BRUTE))), walk1: pic(102, 106, () => at(3, 0, 1, () => brute('walk1', BRUTE))),
    attack: pic(104, 106, () => at(4, 0, 1, () => brute('attack', BRUTE))), hurt: pic(124, 106, () => at(14, 0, 1, () => brute('hurt', BRUTE))),
    dead: pic(132, 38, () => bruteDead(BRUTE)),
  } };
  ZART.bloater = { hw: 0.78, frames: {
    walk0: pic(96, 90, () => bloater('walk0')), walk1: pic(96, 90, () => bloater('walk1')),
    attack: pic(100, 90, () => at(2, 0, 1, () => bloater('attack'))), hurt: pic(104, 90, () => at(4, 0, 1, () => bloater('hurt'))),
    dead: pic(112, 30, bloaterDead),
  } };


  // ==== Zombie dog (front view): 56 x 42, hw 0.36 =================================================================
  const DG = { fur: RP('#7c7262'), furL: RP('#a09480'), skin: RP('#8fb07a'), nose: RP('#26201e'), collar: RP('#c83030') };
  function dog(f) {
    const cx = 28, { fur, furL, skin, nose, collar } = DG, w0 = f === 'walk0', w1 = f === 'walk1', atk = f === 'attack', hurt = f === 'hurt';
    const bob = w1 ? -1 : atk ? 2 : 0, tilt = hurt ? 3 : w0 ? -1 : w1 ? 1 : 0;
    dim(-0.3, () => {                                                                // the back going away behind the head, the tail up
      const tw = w0 ? 1 : 0;
      grp(() => { L(cx + 3, 7 + bob, cx + 9, 3 + tw, 1.9, 1.5, fur); L(cx + 9, 3 + tw, cx + 13, 1.5 + tw * 2, 1.5, 1.1, fur); });
      P([cx - 11, 22 + bob, cx + 11, 22 + bob, cx + 8.5, 8 + bob, cx - 8.5, 8 + bob], fur);
      E(cx, 8.5 + bob, 8.5, 4.5, fur);
      for (const sd of [-1, 1]) {                                                    // hind legs, behind
        const up = !atk && ((sd === -1) === w1);
        L(cx + sd * 9.5, 24 + bob, cx + sd * 10, up ? 34 : 36, 2.4, 1.9, fur); E(cx + sd * 10.3, up ? 35 : 37.2, 2.6, 1.5, fur);
      }
    });
    for (let i = 0; i < 4; i++) D(cx, 10 + i * 3 + bob, fur[0]);
    E(cx, 26 + bob, 9, 8.5, fur);                                                     // chest
    remap(fur, skin, () => E(cx - 4, 28 + bob, 3, 4, 0));
    for (let i = 0; i < 3; i++) R(cx - 6, 26 + bob + i * 2, 4, 1, skin[4]);
    for (const sd of [-1, 1]) {                                                       // front legs
      const up = !atk && !hurt && ((sd === -1) === w0);
      if (atk) {
        L(cx + sd * 6, 29, cx + sd * 12, 37.5, 2.9, 2.4, fur); E(cx + sd * 13, 39.2, 3.4, 1.6, furL);
        for (let k = -1; k <= 1; k++) D(cx + sd * 13 + k * 1.8 - 0.5, 40, CLAW);
      } else dim(up ? -0.25 : 0, () => {
        L(cx + sd * 5.5, 29 + bob, cx + sd * 6, up ? 36.5 : 38.5, 2.7, 2.2, fur);
        E(cx + sd * 6.3, up ? 37.5 : 39.3, 3, 1.5, furL); R(cx + sd * 6.3 - 0.5, up ? 37.5 : 39, 1, 2, fur[4]);
      });
    }
    const s = atk ? 1.12 : 1, hx = cx + tilt, hy = (atk ? 15 : hurt ? 12 : 13) + bob;
    B(hx - 8, hy + 6, 16, 3, 1, collar); B(hx - 1.5, hy + 8, 3, 3, 1, RP('#e8c040'));
    P([hx - 9, hy - 1, hx - 8.5, hy - 11, hx - 6.6, hy - 8.4, hx - 5.6, hy - 10, hx - 3, hy - 5], fur);   // ears (one torn)
    P([hx + 3, hy - 5, hx + 8, hy - 11.5, hx + 9, hy - 1], fur);
    D(hx - 7, hy - 6, fur[4]); D(hx + 7, hy - 6, fur[4]); D(hx + 7, hy - 7, fur[4]);
    E(hx, hy, 9 * s, 7.5 * s, fur);
    remap(fur, skin, () => E(hx + 4.5, hy - 4, 2.6, 1.8, 0));
    E(hx, hy + 4.5 * s, 5.2 * s, 4 * s, furL);                                        // muzzle
    if (atk) {
      E(hx, hy + 8, 4.6, 3.8, RP('#3a0c16'), 0); R(hx - 2, hy + 9, 4, 2, TONGUE);
      D(hx - 3, hy + 5, TEETH); D(hx + 2, hy + 5, TEETH); D(hx - 3, hy + 6, TEETH); D(hx + 2, hy + 6, TEETH); D(hx - 2, hy + 11, TEETH); D(hx + 1, hy + 11, TEETH);
    } else { R(hx - 3, hy + 6, 6, 1, MOUTH); D(hx - 3, hy + 7, TEETH); D(hx + 2, hy + 7, TEETH); }
    E(hx, hy + 2, 2.4, 1.6, nose); D(hx - 1, hy + 1, K('#7a7070'));
    if (hurt) { R(hx - 6, hy - 2, 3, 1, OLC); R(hx + 3, hy - 2, 3, 1, OLC); splat(hx + 9, hy - 3, 0.9); }
    else { const e = EYES.r; R(hx - 6, hy - 3, 3, 3, fur[4]); R(hx + 3, hy - 3, 3, 3, fur[4]); R(hx - 5, hy - 2, 2, 2, e[0]); R(hx + 3, hy - 2, 2, 2, e[0]); D(hx - 5, hy - 2, e[1]); D(hx + 3, hy - 2, e[1]); }
  }

  function dogDead() {
    const { fur, furL, skin, nose, collar } = DG;
    puddle(32, 17.5, 26, 3);
    dim(-0.2, () => { L(38, 11, 52, 6, 2.4, 2, fur); L(44, 11, 58, 8, 2.4, 2, fur); });
    L(46, 10, 60, 13, 1.8, 1.2, fur);
    E(34, 12, 15, 6, fur); remap(fur, skin, () => E(32, 10, 4, 2.5, 0)); for (let i = 0; i < 3; i++) R(30 + i * 2, 9, 1, 3, skin[4]);
    L(28, 15, 40, 18.5, 2.4, 2, fur); L(36, 15, 48, 18, 2.4, 2, fur);
    P([7, 5, 9, -1, 12, 4], fur); E(12, 10, 8, 7, fur); E(6, 13, 4.6, 3.6, furL); E(3, 12, 1.8, 1.4, nose);
    B(17, 8, 3, 8, 1, collar);
    D(10, 8, OLC); D(12, 8, OLC); D(11, 9, OLC); D(10, 10, OLC); D(12, 10, OLC);
    R(5, 15, 3, 3, TONGUE);
  }

  // ==== Zombie rat: 28 x 16, hw 0.14 ===========================================================================
  const RT = { fur: RP('#6e625c'), furL: RP('#8c807a'), pink: RP('#e2a2a4') };
  function rat(f) {
    const cx = 14, { fur, furL, pink } = RT, w0 = f === 'walk0', atk = f === 'attack', hurt = f === 'hurt';
    const hy = atk ? 8 : hurt ? 8 : 9, tilt = hurt ? 1 : 0;
    // tail, curling up behind at the side
    grp(() => { L(cx + 5, 10, cx + 10, w0 ? 7 : 9, 1.1, 0.9, pink); L(cx + 10, w0 ? 7 : 9, cx + 11.5, w0 ? 2 : 4, 0.9, 0.6, pink); });
    E(cx, atk ? 8 : 9, 8, 5, fur);                                                    // body
    for (const sd of [-1, 1]) {                                                       // feet
      const up = !atk && ((sd === -1) === w0);
      E(cx + sd * 4, up ? 13 : 13.8, 1.8, 1, pink);
      if (atk) E(cx + sd * 4, 9.5, 1.5, 1.3, pink);
    }
    const hx = cx + tilt;
    E(hx - 5, hy - 4, 2.6, 2.6, fur); E(hx + 5, hy - 4, 2.6, 2.6, fur);                 // ears
    D(hx - 5, hy - 4, pink[1]); D(hx + 4, hy - 4, pink[1]);
    E(hx, hy, 5.5, 4.2, furL);
    E(hx, hy + 2.6, 2.6, 1.6, furL, 0);
    R(hx - 1, hy + 2, 2, 1, pink[2]);                                                   // nose
    const wk = K('#c8c8c0');
    ln(hx - 3, hy + 2, hx - 7, hy + 1, wk); ln(hx + 2, hy + 2, hx + 6, hy + 1, wk); ln(hx - 3, hy + 3, hx - 7, hy + 4, wk); ln(hx + 2, hy + 3, hx + 6, hy + 4, wk);
    if (atk) { R(hx - 2, hy + 3, 4, 3, MOUTH); D(hx - 1, hy + 3, TEETH); D(hx, hy + 3, TEETH); }
    else { D(hx - 1, hy + 3, TEETH); D(hx, hy + 3, TEETH); }
    if (hurt) { D(hx - 3, hy - 1, OLC); D(hx - 2, hy - 1, OLC); D(hx + 1, hy - 1, OLC); D(hx + 2, hy - 1, OLC); }
    else { D(hx - 3, hy - 1, EYES.r[0]); D(hx + 2, hy - 1, EYES.r[0]); }
  }
  function ratDead() {
    const { fur, furL, pink } = RT;
    E(15, 10, 11, 1.8, GOO);
    L(22, 8, 29, 9, 0.8, 0.6, pink);
    E(14, 7, 8, 4, fur); E(12, 5.5, 4, 2, furL, 0);
    for (const x of [10, 13, 16, 19]) L(x, 4, x - 1, 1, 0.8, 0.7, pink);
    E(6, 7, 3.6, 3.2, furL); E(4, 4, 1.8, 1.8, fur); D(2, 8, pink[2]); D(6, 6, OLC);
  }

  // ==== Zombie bat: wings spread, 48 x 24, hw 0.2 ===============================================================
  const BT = { fur: RP('#3e3040'), wing: RP('#56466a'), bone: K('#7a6a8e'), skin: RP('#8a7a8e') };
  function bat(f) {
    const cx = 24, { fur, wing, bone } = BT, up = f === 'walk0', atk = f === 'attack', hurt = f === 'hurt';
    for (const sd of [-1, 1]) {
      const x = v => cx + sd * v;
      let pts, wr, tip;
      if (atk) { wr = [x(13), 5]; tip = [x(18), 18]; pts = [x(3), 9, wr[0], wr[1], tip[0], tip[1], x(14), 16, x(11), 19, x(7), 16, x(3), 15]; }
      else if (hurt) { wr = [x(11), sd < 0 ? 4 : 13]; tip = [x(20), sd < 0 ? 2 : 19]; pts = [x(3), 10, wr[0], wr[1], tip[0], tip[1], x(16), sd < 0 ? 9 : 17, x(11), sd < 0 ? 11 : 17, x(6), 15, x(3), 14]; }
      else if (up) { wr = [x(11), 3]; tip = [x(22), 1.5]; pts = [x(3), 9, wr[0], wr[1], tip[0], tip[1], x(20), 7, x(16.5), 5.5, x(13), 10, x(9), 8, x(5), 13, x(3), 13]; }
      else { wr = [x(12), 14]; tip = [x(22), 21.5]; pts = [x(3), 9, wr[0], wr[1], tip[0], tip[1], x(19), 18, x(15.5), 19, x(12), 16, x(8), 17, x(4), 14]; }
      P(pts, wing);
      ln(x(3), 9.5, wr[0], wr[1], bone); ln(wr[0], wr[1], tip[0], tip[1], bone);
      const mid = [pts[pts.length - 6], pts[pts.length - 5]]; ln(wr[0], wr[1], mid[0], mid[1], bone);
      D(wr[0] - 0.5, wr[1] - 1, CLAW);
    }
    const hy = atk ? 9 : 8;
    E(cx, 13, 4, 5.5, fur);                                                            // body
    D(cx - 2, 18, CLAW); D(cx + 1, 18, CLAW);
    P([cx - 5, hy - 1, cx - 4.5, hy - 7, cx - 1.5, hy - 3], fur); P([cx + 5, hy - 1, cx + 4.5, hy - 7, cx + 1.5, hy - 3], fur);
    E(cx, hy, 4.5, 3.8, fur);
    if (hurt) { R(cx - 3, hy - 1, 2, 1, OLC); R(cx + 1, hy - 1, 2, 1, OLC); }
    else { R(cx - 3, hy - 1, 2, 1, EYES.r[0]); R(cx + 1, hy - 1, 2, 1, EYES.r[0]); D(cx - 3, hy - 1, EYES.r[1]); }
    if (atk) { R(cx - 2, hy + 1, 4, 3, MOUTH); D(cx - 2, hy + 1, TEETH); D(cx + 1, hy + 1, TEETH); }
    else { D(cx - 2, hy + 2, TEETH); D(cx + 1, hy + 2, TEETH); }
  }
  function batDead() {
    const { fur, wing, bone } = BT;
    E(24, 11, 18, 2, GOO);
    for (const sd of [-1, 1]) { const x = v => 24 + sd * v; P([x(3), 7, x(12), 4, x(22), 8, x(18), 10, x(14), 9, x(10), 11, x(5), 11], wing); ln(x(3), 7, x(12), 4, bone); ln(x(12), 4, x(22), 8, bone); }
    E(24, 8, 4.5, 3.5, fur); E(24, 5, 3.5, 3, fur);
    D(22, 4, OLC); D(26, 4, OLC); D(23, 7, TEETH); D(25, 7, TEETH);
  }

  // ==== Spider: big and hairy, 56 x 34, hw 0.3 (+ hang: upside down on its thread, 56 x 110) ====================
  const SP = { body: RP('#3c2c34'), leg: RP('#5a4450'), mark: RP('#7ad84a'), fang: RP('#d8e8b0') };
  function spiderLegs(f, cx, flip) {
    const { leg } = SP, atk = f === 'attack', hurt = f === 'hurt', hang = f === 'hang';
    const L4 = [[11.5, 14, 15, 33], [14.5, 8.5, 22, 32], [19.5, 8.5, 27.5, 29], [23.5, 12, 30.5, 24]];   // [knee x, y, foot x, y] from the middle
    for (let i = 3; i >= 0; i--) for (const sd of [-1, 1]) {
      let [kx, ky, fx, fy] = L4[i];
      const lift = (f === 'walk0' && (i + (sd > 0 ? 1 : 0)) % 2 === 0) || (f === 'walk1' && (i + (sd > 0 ? 1 : 0)) % 2 === 1);
      if (lift) { fy -= 3; ky -= 1.5; }
      if (atk && i === 0) { kx = 17; ky = 4.5; fx = 23; fy = 2.5; }
      if (atk && i === 1) { kx = 21; ky = 4; fx = 27; fy = 12; }
      if (hurt) { kx *= 0.8; fx = kx - 2; fy = ky + 12; }
      if (hang) { kx *= 0.85; ky = 8 + i * 2; fx = kx * 0.55; fy = -4 + i * 3; }
      const by = hang ? 0 : 20 + i * 0.8;
      dim(-0.2 * i, () => {
        grp(() => { L(cx + sd * 5, by, cx + sd * kx, ky, 1.7, 1.4, leg); L(cx + sd * kx, ky, cx + sd * fx, fy, 1.4, 0.8, leg); });
        const mx = (kx + fx) / 2, my = (ky + fy) / 2;
        D(cx + sd * (kx + 1.5), ky - 1, leg[4]); D(cx + sd * (mx + 1.8), my, leg[4]); D(cx + sd * kx, ky - 1.5, leg[1]);
      });
    }
  }
  function spiderBody(f, cx, hang) {
    const { body, mark, fang } = SP, atk = f === 'attack', hurt = f === 'hurt';
    const ay = hang ? -9 : atk ? 15 : 13, hy = hang ? 6 : 22.5;
    E(cx, ay, 12, 9, body);                                                            // abdomen
    remap(body, mark, () => { L(cx - 6, ay - 5, cx, ay + 1, 1, 1, 0); L(cx + 6, ay - 5, cx, ay + 1, 1, 1, 0); E(cx - 7, ay + 3, 1.4, 1.4, 0); E(cx + 7, ay + 3, 1.4, 1.4, 0); E(cx, ay - 6, 1.4, 1.4, 0); });   // glowing green spots and a V
    D(cx - 5, ay - 6, body[0]); D(cx - 6, ay - 5, body[0]);
    E(cx, hy, 8.5, 6.5, body);                                                          // head
    const e = EYES.r, ey = hy - 3;
    if (hurt) { R(cx - 4, ey, 3, 1, OLC); R(cx + 1, ey, 3, 1, OLC); }
    else {
      R(cx - 4, ey, 2, 2, e[0]); R(cx + 2, ey, 2, 2, e[0]); D(cx - 4, ey, e[1]); D(cx + 2, ey, e[1]);
      D(cx - 6, ey - 1, e[0]); D(cx + 5, ey - 1, e[0]); D(cx - 1, ey - 2, e[0]); D(cx, ey - 2, e[0]);
    }
    const fy = hy + 5, dir = 1, sp = atk ? 1.5 : 0;
    E(cx - 3 - sp, fy, 2.6, 2.8, body); E(cx + 3 + sp, fy, 2.6, 2.8, body);             // jaws
    L(cx - 3 - sp, fy + dir * 2, cx - 2 - sp * 0.5, fy + dir * 5, 1, 0.6, fang); L(cx + 3 + sp, fy + dir * 2, cx + 2 + sp * 0.5, fy + dir * 5, 1, 0.6, fang);
  }
  function spider(f) { spiderLegs(f, 32); spiderBody(f, 32); }
  function spiderHang() {
    const cx = 32;
    R(cx, 0, 1, 80, K('#eeeef4'));
    at(0, 92, 1, () => { spiderLegs('hang', cx); spiderBody('hang', cx, true); });
  }
  function spiderDead() {
    const { body, leg, mark } = SP;
    E(28, 21, 24, 2.6, GOO);
    for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) grp(() => { L(28 + sd * 6, 14, 28 + sd * (10 + i * 3), 5 + i, 1.8, 1.5, leg); L(28 + sd * (10 + i * 3), 5 + i, 28 + sd * (7 + i * 3), 2.5 + i * 0.6, 1.5, 1, leg); });
    E(28, 16, 12, 6, body); remap(body, mark, () => { E(24, 15, 1.6, 1.4, 0); E(32, 15, 1.6, 1.4, 0); });
    E(16, 18, 6, 4.5, body); D(13, 17, OLC); D(15, 17, OLC); D(14, 18, OLC);
  }

  // ==== Slime (56 x 46, hw 0.4) and blob (the same drawing smaller, 32 x 26, hw 0.2) ============================
  const SL = { goo: RP('#5ccf40'), eye: RP('#f2f6d8'), core: RP('#3c9a2c') };
  function slime(f) {
    const cx = 28, { goo, eye, core } = SL, atk = f === 'attack', hurt = f === 'hurt', w0 = f === 'walk0';
    const [rx, ry, cy] = atk ? [20, 21, 24] : hurt ? [26, 12, 33] : w0 ? [25, 15.5, 30] : [22, 18, 27];
    const top = cy - ry;
    E(cx - Math.min(rx, 22) - 2, 43.4, 2.4, 1.4, goo); E(cx + Math.min(rx, 22) + 1.5, 43.6, 2.2, 1.2, goo);
    clip(-10, -10, 70, 44.6, () => E(cx, cy, rx, ry, goo));
    if (atk) for (const sd of [-1, 1]) grp(() => { L(cx + sd * 14, cy + 2, cx + sd * 24, cy - 8, 4, 2.6, goo); });
    clip(-10, -10, 70, 44.6, () => dim(-0.25, () => E(cx + 2, cy + ry * 0.35, rx * 0.55, ry * 0.45, core, 0)));
    // things floating inside: bubbles and a lost sneaker
    for (const [u, v, r] of [[-0.55, 0.35, 1.6], [0.6, 0.25, 1.2], [0.3, 0.6, 1.1], [-0.25, 0.65, 0.9]]) E(cx + u * rx, cy + v * ry, r, r, RP('#a8f080'), K('#3c9a2c'));
    if (!atk) at(cx + rx * 0.35, cy + ry * 0.5, 0.8, () => { B(-3, -1.5, 6, 3, 1.4, RP('#c8c0d8'), K('#3c9a2c')); R(-3, 1, 6, 1, K('#3c9a2c')); });
    R(cx - rx * 0.6, top + ry * 0.35, 3, 1, K('#eaffd8')); R(cx - rx * 0.62, top + ry * 0.35 + 1, 1, 2, K('#eaffd8')); D(cx - rx * 0.4, top + ry * 0.25, K('#eaffd8'));
    const ey = top + (atk ? 9 : hurt ? 5 : 7), ex = atk ? 6 : 7.5;
    if (hurt) { R(cx - ex - 3, ey, 6, 1, OLC); R(cx + ex - 3, ey, 6, 1, OLC); D(cx - ex - 3, ey - 1, OLC); D(cx + ex + 2, ey - 1, OLC); }
    else for (const sd of [-1, 1]) {
      E(cx + sd * ex, ey, 4.6, 5, eye); const e = atk ? EYES.r : EYES.y;
      R(cx + sd * ex - 1, ey - 1 + (atk ? 0 : 1), 3, 3, K('#2a0c16')); R(cx + sd * ex - 1 + (sd > 0 ? 0 : 1), ey + (atk ? 0 : 1), 1, 1, e[0]);
    }
    const my = ey + (atk ? 8 : 7), mw = atk ? 7 : 6;
    if (atk) { E(cx, my + 3, mw, 5, RP('#2a0c16'), K('#1e6a18')); for (let i = -5; i <= 4; i += 3) D(cx + i, my - 1, TEETH); R(cx - 3, my + 5, 6, 2, TONGUE); }
    else if (hurt) R(cx - 3, my - 2, 6, 2, MOUTH);
    else { R(cx - mw, my, mw * 2, 2, MOUTH); D(cx - mw - 1, my - 1, MOUTH); D(cx + mw, my - 1, MOUTH); D(cx - 3, my, TEETH); D(cx + 2, my, TEETH); }
    if (hurt) { E(cx - 22, 18, 2, 2, goo); E(cx + 24, 20, 1.6, 1.6, goo); E(cx + 18, 16, 1.4, 1.4, goo); }
  }
  function slimeDead() {
    const { goo, eye } = SL;
    E(28, 9, 25, 4.4, goo); E(6, 11, 2.4, 1.3, goo); E(50, 10.5, 2, 1.2, goo);
    R(12, 7, 5, 1, K('#eaffd8'));
    for (const sd of [-1, 1]) { E(28 + sd * 7, 6, 3.4, 3.2, eye); R(28 + sd * 7 - 1, 6, 2, 2, K('#2a0c16')); }
  }

  // ==== Zombie gator (front view, low and wide): 96 x 40, hw 0.3 ==============================================
  const GT = { sk: RP('#4f6e3a'), skL: RP('#6f8e4e'), belly: RP('#cccaa2'), mouth: RP('#a03848') };
  function gator(f) {
    const cx = 48, { sk, skL, belly, mouth } = GT, w0 = f === 'walk0', atk = f === 'attack', hurt = f === 'hurt';
    const g = atk ? 8 : 0, tilt = hurt ? 5 : 0;
    dim(-0.3, () => {                                                                // tail curling round behind, back legs
      grp(() => { L(cx + 18, 15 + g, cx + 34, 9 + g, 5.5, 4, sk); L(cx + 34, 9 + g, cx + 44, 12 + g, 4, 1.5, sk); });
      for (const sd of [-1, 1]) { L(cx + sd * 22, 17 + g, cx + sd * 34, 22 + g, 3.4, 2.8, sk); E(cx + sd * 37, 25 + g, 4, 2, sk); }
    });
    E(cx, 17 + g, 24, 7, sk);                                                         // the low back with a ridge of spikes
    for (let i = -3; i <= 3; i++) P([cx + i * 6 - 2.2, 12.5 + g, cx + i * 6, 7 + g + Math.abs(i) * 0.9, cx + i * 6 + 2.2, 12.5 + g], skL);
    for (const sd of [-1, 1]) {                                                       // front legs, elbows out
      const up = !atk && ((sd === -1) === w0), fy = up ? 34.5 : 36.8;
      dim(up ? -0.2 : 0, () => {
        grp(() => { L(cx + sd * 15, 25 + g, cx + sd * 28, 22 + g, 4.4, 3.8, sk); L(cx + sd * 28, 22 + g, cx + sd * 33, fy + g - 1.5, 3.8, 3.2, sk); });
        E(cx + sd * 34, fy + g, 5, 2, sk);
        for (let k = 0; k < 3; k++) D(cx + sd * (31.5 + k * 2.4) - 0.5, fy + g + 1.5, K('#e8e0c0'));
      });
    }
    const hx = cx + tilt, hy = 24 + g, eyeAt = (x, y) => {
      E(x, y, 4.6, 4, sk);
      if (hurt) R(x - 2, y - 1, 4, 1, OLC);
      else { R(x - 2, y - 2, 4, 3, EYES.y[0]); R(x - 0.5, y - 2, 1, 3, OLC); D(x - 2, y - 2, EYES.y[1]); }
    };
    if (atk) {
      E(hx, hy + 11, 13, 3.5, belly);                                                 // lower jaw
      E(hx, hy + 3, 12.5, 9, mouth, K('#3a0c16'));                                   // inside the mouth
      R(hx - 4, hy + 5, 8, 3, TONGUE);
      for (let i = -10; i <= 9; i += 3) { D(hx + i, hy + 8, TEETH); D(hx + i + 1, hy + 9, TEETH); }
      for (const sd of [-1, 1]) eyeAt(hx + sd * 15, hy - 6);
      P([hx - 13, hy - 1, hx - 10, hy - 20, hx - 5, hy - 29, hx + 5, hy - 29, hx + 10, hy - 20, hx + 13, hy - 1, hx + 9, hy - 4, hx, hy - 5, hx - 9, hy - 4], sk);   // the upper jaw, up
      for (let i = -11; i <= 10; i += 3) { D(hx + i, hy - 3 - (Math.abs(i) < 9 ? 1 : 0), TEETH); D(hx + i + 1, hy - 2 - (Math.abs(i) < 9 ? 1 : 0), TEETH); }
      R(hx - 3, hy - 27, 2, 1, OLC); R(hx + 1, hy - 27, 2, 1, OLC);
      remap(sk, skL, () => P([hx - 4, hy - 26, hx + 4, hy - 26, hx + 6, hy - 14, hx - 6, hy - 14], 0));
    } else {
      E(hx, hy - 1, 17, 7, sk);                                                       // the back of the head
      for (const sd of [-1, 1]) eyeAt(hx + sd * 9.5, hy - 6);
      E(hx, hy + 6, 14, 7, skL);                                                      // the snout, coming at you
      E(hx, hy + 1.5, 5, 2.2, sk); D(hx - 2, hy + 1, OLC); D(hx + 1, hy + 1, OLC);
      E(hx, hy + 11.5, 12, 3, belly);
      R(hx - 13, hy + 9, 26, 1, OLC);
      for (let i = -12; i <= 11; i += 3) { D(hx + i, hy + 10, TEETH); D(hx + i + 1, hy + 8, TEETH); }
      remap(skL, RP('#9ab07a'), () => E(hx + 8, hy + 4, 3, 2, 0));
      if (hurt) splat(hx - 16, hy - 8, 1.1);
    }
  }

  function gatorDead() {
    const { sk, skL, belly } = GT;
    puddle(50, 21.5, 42, 3);
    grp(() => { L(70, 15, 88, 14, 5, 3, sk); L(88, 14, 97, 18, 3, 1.4, sk); });
    for (const x of [32, 44, 58, 68]) L(x, 13, x + 2, 3, 2.8, 2.2, sk);
    E(52, 15, 22, 6.5, sk); E(52, 13, 19, 4.5, belly);
    for (let i = 0; i < 5; i++) R(38 + i * 6, 10, 1, 6, belly[3]);
    E(20, 16, 14, 5, sk); E(19, 18.5, 12, 2.4, belly);
    R(8, 17, 22, 1, OLC); for (let i = 8; i < 30; i += 3) D(i, 18, TEETH);
    E(24, 12, 3, 2.4, sk); D(23, 11, OLC); D(25, 11, OLC); D(24, 12, OLC); D(23, 13, OLC); D(25, 13, OLC);
  }

  ZART.dog = { hw: 0.36, frames: {
    walk0: pic(56, 42, () => dog('walk0')), walk1: pic(56, 42, () => dog('walk1')), attack: pic(60, 42, () => at(2, 0, 1, () => dog('attack'))),
    hurt: pic(56, 42, () => dog('hurt')), dead: pic(64, 22, dogDead),
  } };
  ZART.rat = { hw: 0.14, frames: {
    walk0: pic(28, 16, () => rat('walk0')), walk1: pic(28, 16, () => rat('walk1')), attack: pic(28, 16, () => rat('attack')),
    hurt: pic(28, 16, () => rat('hurt')), dead: pic(32, 13, ratDead),
  } };
  ZART.bat = { hw: 0.2, frames: {
    walk0: pic(48, 24, () => bat('walk0'), true), walk1: pic(48, 24, () => bat('walk1'), true), attack: pic(48, 24, () => bat('attack'), true),
    hurt: pic(48, 24, () => bat('hurt'), true), dead: pic(48, 14, batDead),
  } };
  ZART.spider = { hw: 0.3, frames: {
    walk0: pic(64, 34, () => spider('walk0')), walk1: pic(64, 34, () => spider('walk1')), attack: pic(64, 34, () => spider('attack')),
    hurt: pic(64, 34, () => spider('hurt')), dead: pic(64, 24, () => at(4, 0, 1, spiderDead)), hang: pic(64, 110, spiderHang, true),
  } };
  const slimeFrames = (w, h, s) => ({
    walk0: pic(w, h, () => centred(w, 56, s, () => slime('walk0'))), walk1: pic(w, h, () => centred(w, 56, s, () => slime('walk1'))),
    attack: pic(w, h, () => centred(w, 56, s, () => slime('attack'))), hurt: pic(w, h, () => centred(w, 56, s, () => slime('hurt'))),
    dead: pic(w, Math.round(14 * s), () => centred(w, 56, s, slimeDead)),
  });
  ZART.slime = { hw: 0.4, frames: slimeFrames(56, 46, 1) };
  ZART.blob = { hw: 0.2, frames: slimeFrames(32, 26, 26 / 46) };
  ZART.gator = { hw: 0.3, frames: {
    walk0: pic(96, 40, () => gator('walk0')), walk1: pic(96, 40, () => gator('walk1')), attack: pic(96, 48, () => gator('attack')),
    hurt: pic(100, 40, () => at(2, 0, 1, () => gator('hurt'))), dead: pic(100, 26, gatorDead),
  } };


  // ==== Bosses ===============================================================================================
  // hw 0.95 (they must stay under the ceiling). Each has walk0, walk1, attack, hurt, dead and a 'special' frame.
  // The nurse, the conductor and patient zero share one big body (bigMan): a design 130 wide, feet on y 150.
  const BPOSE = {
    walk0: { aL: 'hang', aR: 'reach', lift: 1, tilt: -2, bob: 0, eyes: 'glow', mouth: 'slack' },
    walk1: { aL: 'reach', aR: 'hang', lift: -1, tilt: 2, bob: -2, eyes: 'glow', mouth: 'slack' },
    attack: { aL: 'claw', aR: 'claw', lift: 0, wide: 3, tilt: 0, bob: 2, headY: 3, eyes: 'wide', mouth: 'open' },
    hurt: { aL: 'fling', aR: 'fling', lift: 0, wide: 2, tilt: 4, bob: -1, headY: -2, eyes: 'squeeze', mouth: 'ow' },
    special: { aL: 'claw', aR: 'up', lift: 0, wide: 3, tilt: 0, bob: 0, eyes: 'wide', mouth: 'open' },
  };
  // [elbow x, y, wrist x, y, hand x, y, finger angle (right arm), hand size, kind]: x from the middle, y from the shoulder line
  const BARMS = {
    hang: [40, 32, 41, 50, 41.5, 57, PI / 2, 1.8, 'open'],
    reach: [45, 20, 47, 28, 47, 35, PI / 2 - 0.15, 2.1, 'open'],
    claw: [48, 4, 52, -8, 53, -15, -PI / 2 + 0.45, 2.2, 'claw'],
    fling: [48, 18, 56, 26, 61, 28, 0.3, 1.9, 'claw'],
    up: [43, -14, 38, -30, 37, -36, -PI / 2, 1.9, 'fist'],
    hold: [42, 36, 46, 26, 46, 23, 0, 1.9, 'fist'],
    stab: [45, -2, 38, -18, 36, -23, 0, 1.9, 'fist'],
    whistle: [40, 26, 24, 4, 16, -4, PI, 1.7, 'fist'],
  };
  function bigMan(o, f) {
    const p = Object.assign({ f }, BPOSE[f], o.pose ? o.pose(f) : null);
    const cx = 65, bob = p.bob, hunch = o.hunch || 0;
    const sk = RP(o.skin), sh = RP(o.shirt), pa = RP(o.pants || o.shirt), sho = RP(o.shoes || '#2a2626');
    const top = 48 + bob + hunch, hx = cx + p.tilt, hy = 30 + bob + (p.headY || 0) + hunch * 1.6;
    const X = { o, p, f, cx, bob, top, hx, hy, sk, sh, pa, sho };
    if (o.back) o.back(X);
    for (const sd of p.lift === -1 ? [-1, 1] : [1, -1]) {
      const up = p.lift === sd, w = p.wide || 0, hpx = cx + sd * 14, hpy = 104 + bob;
      const kx = cx + sd * (up ? 13 : 16 + w), ky = up ? 120 : 124, ax = cx + sd * (up ? 14 : 16 + w), ay = up ? 134 : 139;
      const lp = o.bare ? sk : RP(o.legs || o.pants || o.shirt);
      dim(up ? -0.3 : 0, () => {
        grp(() => { L(hpx, hpy, kx, ky, 9.5, 8.2, lp); L(kx, ky, ax, ay, 8.2, 6.6, lp); });
        if (o.legDeco) o.legDeco(X, sd, hpx, hpy, kx, ky, ax, ay);
        if (o.feet) o.feet(X, sd, ax, ay); else { B(ax - 10 + sd, ay, 20, 10, 4, sho); R(ax - 9 + sd, ay + 7, 18, 1, sho[4]); }
      });
    }
    if (o.skirt) o.skirt(X); else B(cx - 25, 94 + bob, 50, 16, 6, pa);
    dim(-0.35, () => B(hx - 9 + (cx - hx) * 0.5, hy + 10, 18, Math.max(6, top - hy - 6), 4, sk));
    if (o.torso) o.torso(X);
    else P([cx - 22, top - 2, cx + 22, top - 2, cx + 33, top + 4, cx + 34, top + 22, cx + 32, top + 44, cx + 27, top + 54,
      cx - 27, top + 54, cx - 32, top + 44, cx - 34, top + 22, cx - 33, top + 4], sh);
    if (o.belly) E(cx, top + 38, 33, 19, sh);
    if (o.chest) o.chest(X);
    if (o.headBack) o.headBack(X);
    const hs = o.headS || 1;
    if (!o.noEars) { E(hx - 15 * hs, hy + 2 * hs, 3 * hs, 4.5 * hs, sk); E(hx + 15 * hs, hy + 2 * hs, 3 * hs, 4.5 * hs, sk); }
    if (p.mouth === 'open' || p.mouth === 'huge') E(hx, hy + 14 * hs, 10 * hs, 7 * hs, sk);
    E(hx, hy, 15 * hs, 17 * hs, sk);
    if (o.headDeco) o.headDeco(X);
    at(hx, hy + hs, 1.8 * hs, () => face(0, 0, sk, EYES[o.eye || 'r'], p.eyes, p.mouth));
    if (o.afterHead) o.afterHead(X);
    for (const sd of [-1, 1]) bigArm(X, sd, sd < 0 ? p.aL : p.aR);
    if (o.front) o.front(X);
    if (f === 'hurt') splat(cx + 10, top + 14, 2);
  }
  function bigArm(X, sd, pose) {
    const { o, cx, top, sk, sh } = X, A = BARMS[pose];
    if (!A) return;
    const big = o.hugeArm === sd ? 1.55 : 1, k = big > 1 ? 1.1 : 1, sx = cx + sd * 30, sy = top + 7;
    const ex = cx + sd * A[0] * k, ey = top + A[1], wx = cx + sd * A[2] * k, wy = top + A[3];
    const hx = cx + sd * A[4] * k, hy = top + A[5], ang = sd > 0 ? A[6] : PI - A[6];
    const long = o.sleeves === 'long', arm = long ? sh : sk;
    grp(() => { L(sx, sy, ex, ey, 9 * big, 8 * big, arm); L(ex, ey, wx, wy, 8 * big, 7.4 * big, arm); });
    if (o.sleeves === 'short' && (!o.sleeveSide || o.sleeveSide === sd)) E(sx + sd, sy + 1, 11, 10, sh);
    if (o.cuffs && long) remap(sh, RP(o.cuffs), () => { const a = 0.16, b = 0.26; L(wx + (ex - wx) * a, wy + (ey - wy) * a, wx + (ex - wx) * b, wy + (ey - wy) * b, 8.6, 8.6, 0); });
    if (o.armDeco) o.armDeco(X, sd, pose, { sx, sy, ex, ey, wx, wy, hx, hy, big });
    if (o.prop) o.prop(X, sd, pose, hx, hy);
    at(hx, hy, A[7] * big, () => hand(0, 0, ang, 1, RP(o.gloves || o.skin), A[8]));
    if (o.propFront) o.propFront(X, sd, pose, hx, hy, ang, A[7] * big);
  }
  // A ring (tyres, glasses): ellipse minus a smaller one; front = hide the top of the ring (it goes behind)
  function ring(cx, cy, rx, ry, th, p, ol, front) {
    cx = tx(cx); cy = ty(cy); rx *= XF.s; ry *= XF.s; th *= XF.s;
    shape(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => {
      const u = (x - cx) / rx, v = (y - cy) / ry, ui = (x - cx) / (rx - th), vi = (y - cy) / (ry - th);
      if (u * u + v * v > 1 || ui * ui + vi * vi < 1) return NaN;
      if (front && y < cy && Math.abs(x - cx) < rx - th * 1.3) return NaN;
      return -v * 0.5 - u * 0.2 + 0.25;
    }, p, ol);
  }
  // A syringe from the plunger end (x0, y0) to the needle tip (x1, y1)
  function syringe(x0, y0, x1, y1, s = 1) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
    const pt = t => [x0 + ux * l * t, y0 + uy * l * t];
    const seg = (t0, t1, w0, w1, pp, ol) => { const a = pt(t0), b = pt(t1); P([a[0] + nx * w0, a[1] + ny * w0, b[0] + nx * w1, b[1] + ny * w1, b[0] - nx * w1, b[1] - ny * w1, a[0] - nx * w0, a[1] - ny * w0], pp, ol); };
    const metal = RP('#b4bcc8'), glass = RP('#d4eaf2'), liq = RP('#7ae04a');
    seg(0.05, 0.25, 2 * s, 2 * s, metal);
    seg(0, 0.05, 8 * s, 8 * s, metal);
    seg(0.22, 0.27, 11 * s, 11 * s, metal);
    seg(0.27, 0.76, 6.5 * s, 6.5 * s, glass);
    seg(0.47, 0.75, 5.5 * s, 5.5 * s, liq, 0);
    for (let i = 0; i < 5; i++) { const a = pt(0.32 + i * 0.085); ln(a[0] + nx * 5 * s, a[1] + ny * 5 * s, a[0] + nx * 1.5 * s, a[1] + ny * 1.5 * s, K('#5a6a7a')); }
    const g0 = pt(0.3), g1 = pt(0.72); ln(g0[0] - nx * 4 * s, g0[1] - ny * 4 * s, g1[0] - nx * 4 * s, g1[1] - ny * 4 * s, WHITE);
    seg(0.76, 0.81, 3.5 * s, 1.8 * s, metal);
    const n0 = pt(0.81); ln(n0[0], n0[1], x1, y1, K('#e8eef6')); ln(n0[0] + nx, n0[1] + ny, x1 + nx * 0.5, y1 + ny * 0.5, K('#8a94a0'));
    E(x1, y1, 1.6, 1.6, GOO);
  }

  // ---- THE HEAD NURSE: a giant zombie nurse with a huge syringe ---------------------------------------------
  const NURSE = {
    skin: '#9ab49a', shirt: '#e2a4ba', legs: '#ece6dc', shoes: '#f2f0ea', eye: 'r', sleeves: 'short',
    pose: f => f === 'special' ? { aL: 'fling', aR: 'up', headY: -2 } : f === 'attack' ? { aL: 'claw', aR: 'stab' } : f === 'hurt' ? { aR: 'hold' } : { aR: 'hold' },
    skirt: X => {
      const { cx, bob } = X, dr = X.sh, ap = RP('#f4f2ee');
      P([cx - 30, 92 + bob, cx + 30, 92 + bob, cx + 38, 120, cx + 32, 122, cx + 26, 119, cx + 18, 123, cx + 8, 120, cx, 123,
        cx - 8, 120, cx - 18, 123, cx - 26, 119, cx - 32, 122, cx - 38, 120], dr);
      P([cx - 17, 94 + bob, cx + 17, 94 + bob, cx + 21, 116, cx + 12, 118, cx + 4, 115, cx - 6, 118, cx - 14, 115, cx - 21, 116], ap);
      B(cx + 4, 100 + bob, 11, 8, 1, ap, ap[4]);
      stain(ap, cx - 9, 106, 1.3);
    },
    chest: X => {
      const { cx, top } = X, ap = RP('#f4f2ee'), belt = RP('#b04a70');
      B(cx - 14, top + 10, 28, 24, 4, ap);
      L(cx - 12, top + 11, cx - 16, top, 2, 2, ap); L(cx + 12, top + 11, cx + 16, top, 2, 2, ap);
      B(cx - 11, top + 14, 9, 5, 1, RP('#ffffff'), K('#9a9aa0'));                // a blank name badge
      B(cx - 31, top + 48, 62, 6, 2, belt); B(cx - 4, top + 47, 8, 8, 1.5, RP('#e8d080'));
      P([cx - 10, top - 3, cx, top + 4, cx - 3, top + 8, cx - 13, top + 2], ap); P([cx + 10, top - 3, cx, top + 4, cx + 3, top + 8, cx + 13, top + 2], ap);
    },
    headBack: X => { const { hx, hy } = X, hr = RP('#a49cc6'); E(hx, hy - 12, 17, 13, hr); E(hx - 15, hy - 3, 5.5, 10, hr); E(hx + 15, hy - 3, 5.5, 10, hr); },
    headDeco: X => {
      const { hx, hy } = X, hr = RP('#a49cc6');
      P([hx - 16, hy - 2, hx - 15, hy - 10, hx - 8, hy - 15, hx + 2, hy - 16, hx + 10, hy - 14, hx + 16, hy - 8, hx + 16, hy - 2, hx + 12, hy - 8, hx + 6, hy - 10, hx, hy - 9, hx - 7, hy - 11, hx - 12, hy - 7], hr);
      const cp = RP('#f6f6f2');
      P([hx - 11, hy - 25, hx + 11, hy - 25, hx + 14, hy - 14, hx - 14, hy - 14], cp);
      R(hx - 13, hy - 18, 26, 2, K('#d86a92'));
    },
    afterHead: X => {
      const { hx, hy, p } = X, fr = RP('#d0303c');
      for (const sd of [-1, 1]) { ring(hx + sd * 7.5, hy, 7, 5.5, 1.8, fr, OLC); P([hx + sd * 12, hy - 6, hx + sd * 16, hy - 8, hx + sd * 14, hy - 3], fr); }
      R(hx - 1, hy - 1, 2, 1, fr[2]); D(hx - 11, hy - 3, WHITE); D(hx + 4, hy - 3, WHITE);
      const lip = K('#c0304a');
      at(hx, hy + 1, 1.8, () => { if (p.mouth === 'slack') { R(-3, 4, 6, 1, lip); R(-2, 7, 4, 1, lip); } else if (p.mouth === 'open') { R(-3, 3, 6, 1, lip); R(-2, 11, 4, 1, lip); } });
      ln(hx + 9, hy + 6, hx + 13, hy + 12, OLC); for (let i = 0; i < 3; i++) ln(hx + 9 + i * 1.6, hy + 9 + i * 2 - 1.5, hx + 12 + i * 1.6, hy + 8 + i * 2 - 1.5, OLC);
    },
    prop: (X, sd, pose, hx, hy) => {
      if (sd < 0) return;
      if (pose === 'hold') syringe(hx, hy + 30, hx + 1, hy - 40);
      else if (pose === 'stab') syringe(hx, hy - 26, hx - 1, hy + 44);
      else if (pose === 'up') syringe(hx + 26, hy + 2, hx - 52, hy - 4);
    },
  };

  // ---- THE CONDUCTOR: a huge subway conductor: navy uniform, cap, moustache, whistle and a red lantern ------
  const GOLD = RP('#e0b040');
  const CONDUCTOR = {
    skin: '#8aa88e', shirt: '#22305a', pants: '#1e2a4e', shoes: '#18181a', eye: 'r', sleeves: 'long', cuffs: '#d8b040', belly: true,
    pose: f => f === 'special' ? { aL: 'hang', aR: 'whistle', eyes: 'wide', mouth: 'none', tilt: 0 } : f === 'attack' ? { aL: 'claw', aR: 'claw' }
      : f === 'walk0' ? { aL: 'hang', aR: 'reach' } : f === 'walk1' ? { aL: 'hang', aR: 'hang' } : null,
    legDeco: (X, sd, hpx, hpy, kx, ky, ax, ay) => remap(RP('#1e2a4e'), GOLD, () => { L(hpx + sd * 8.5, hpy, kx + sd * 7.5, ky, 0.8, 0.8, 0); L(kx + sd * 7.5, ky, ax + sd * 6, ay, 0.8, 0.8, 0); }),
    chest: X => {
      const { cx, top, sh } = X;
      dim(-0.3, () => { P([cx - 7, top - 3, cx + 7, top - 3, cx, top + 10], RP('#eeeeea')); });
      P([cx - 2, top + 2, cx + 2, top + 2, cx + 3, top + 12, cx, top + 15, cx - 3, top + 12], RP('#b8303a'));
      P([cx - 18, top - 2, cx - 7, top - 2, cx - 1, top + 14, cx - 10, top + 20], sh); P([cx + 18, top - 2, cx + 7, top - 2, cx + 1, top + 14, cx + 10, top + 20], sh);
      for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) E(cx + sd * 9, top + 22 + i * 9, 2.2, 2.2, GOLD);
      for (let i = 0; i < 7; i++) D(cx - 18 + i * 2.5, top + 20 + Math.sin(i / 6 * PI) * 5, K('#d8dce4'));
      R(cx + 15, top + 12, 9, 1, sh[4]);
    },
    afterHead: X => {
      const { hx, hy, p, sk } = X, nv = RP('#1e2a4e'), gr = RP('#d4d2cc');
      if (p.f === 'special') {                                                     // puffed cheeks + the whistle
        E(hx - 11, hy + 9, 6.5, 6, sk); E(hx + 11, hy + 9, 6.5, 6, sk);
        B(hx - 2, hy + 10, 14, 6, 2.5, RP('#c8ccd4')); E(hx + 9, hy + 13, 3.5, 3.5, RP('#c8ccd4')); D(hx, hy + 11, WHITE);
        const sl = K('#fff4b0');
        for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
          const y = hy - 12 + i * 10, x0 = hx + sd * (24 + i % 2 * 2);
          ln(x0, y, x0 + sd * 4, y - 2, sl); ln(x0 + sd * 4, y - 2, x0 + sd * 8, y + 1, sl); ln(x0 + sd * 8, y + 1, x0 + sd * 12, y - 1, sl);
        }
      }
      P([hx - 15, hy + 8, hx - 4, hy + 4, hx, hy + 6, hx + 4, hy + 4, hx + 15, hy + 8, hx + 13, hy + 13, hx + 6, hy + 10, hx, hy + 12, hx - 6, hy + 10, hx - 13, hy + 13], gr);
      P([hx - 17, hy - 25, hx + 17, hy - 25, hx + 16, hy - 12, hx - 16, hy - 12], nv);
      R(hx - 16, hy - 16, 32, 3, GOLD[2]); R(hx - 16, hy - 16, 32, 1, GOLD[1]);
      P([hx - 16, hy - 12.5, hx + 16, hy - 12.5, hx + 18, hy - 8, hx - 18, hy - 8], RP('#141418'));
      E(hx, hy - 21, 2.5, 2.5, GOLD);
    },
    prop: (X, sd, pose, hx, hy) => {                                              // the red lantern, hanging from the left hand
      if (sd > 0) return;
      const ly = pose === 'claw' ? hy - 4 : hy + 6, lx = hx + (X.f === 'walk1' ? 2 : 0), mt = RP('#3a3a40');
      ring(lx, ly, 5, 6, 1.6, mt, OLC);
      B(lx - 7, ly + 4, 14, 4, 1.5, mt);
      B(lx - 6, ly + 8, 12, 15, 2, RP('#ff5a3a'));
      R(lx - 2, ly + 11, 4, 8, K('#ffe8a0')); D(lx - 1, ly + 13, WHITE);
      for (const u of [-6, 5]) R(lx + u, ly + 8, 1, 15, mt[3]);
      B(lx - 7, ly + 23, 14, 4, 1.5, mt);
    },
  };

  // ---- PATIENT ZERO: the final boss. Towering, torn gown, glowing green veins, one huge arm ------------------
  const VEINC = K('#8cff4a'), VEIND = K('#4ac02a');
  const PZ = {
    skin: '#90a89a', shirt: '#9cc4d4', bare: true, eye: 'g', hugeArm: 1, hunch: 5, sleeves: 'short', sleeveSide: -1, headS: 1.12,
    torso: X => {
      const { cx, top, sh, sk } = X;
      P([cx - 15, top - 10, cx + 17, top - 12, cx + 36, top + 3, cx - 33, top + 3], sk);                 // hunched shoulders
      P([cx - 21, top - 2, cx + 24, top - 2, cx + 36, top + 4, cx + 35, top + 20, cx + 28, top + 40, cx + 25, top + 54,
        cx - 24, top + 54, cx - 27, top + 40, cx - 32, top + 20, cx - 31, top + 4], sh);
      E(cx + 27, top - 5, 13, 11, sk);                                                                 // a mutated growth
      ln(cx + 18, top - 10, cx + 30, top - 2, VEINC); ln(cx + 30, top - 2, cx + 36, top - 8, VEIND); ln(cx + 24, top - 13, cx + 27, top - 6, VEIND);
      pustule2(cx + 32, top - 10, 3.2); pustule2(cx + 22, top - 3, 2.2);
    },
    propFront: (X, sd, pose, hx, hy, ang, s) => {
      if (sd < 0) return;
      for (let i = -1; i <= 1; i++) {
        const a = ang + i * 0.5, r0 = 4.4 * s, r1 = 7.6 * s, bx = hx + Math.cos(a) * r0, by = hy + Math.sin(a) * r0, nx = -Math.sin(a) * 1.6, ny = Math.cos(a) * 1.6;
        P([bx + nx, by + ny, bx - nx, by - ny, hx + Math.cos(a) * r1, hy + Math.sin(a) * r1], RP('#ece4cc'));
      }
    },
    pose: f => f === 'special' ? { aL: 'fling', aR: 'claw', mouth: 'huge', eyes: 'wide', headY: -5, tilt: 0 } : f === 'attack' ? { aL: 'reach', aR: 'claw' } : null,
    skirt: X => {
      const { cx, bob, sh } = X;
      P([cx - 30, 92 + bob, cx + 30, 92 + bob, cx + 34, 112, cx + 27, 118, cx + 22, 112, cx + 14, 121, cx + 8, 113, cx, 117, cx - 9, 111, cx - 16, 119, cx - 23, 112, cx - 30, 116, cx - 34, 110], sh);
      remap(sh, RP('#6f9fbc'), () => { for (let y = 95, r = 0; y < 120; y += 5, r++) for (let x = cx - 32 + (r & 1) * 3; x < cx + 33; x += 6) R(x, y, 1, 1, 0); });
    },
    chest: X => {
      const { cx, top, sh, sk } = X;
      remap(sh, RP('#6f9fbc'), () => { for (let y = top + 2, r = 0; y < top + 54; y += 5, r++) for (let x = cx - 32 + (r & 1) * 3; x < cx + 33; x += 6) R(x, y, 1, 1, 0); });
      remap(sh, sk, () => P([cx + 8, top - 3, cx + 34, top - 3, cx + 34, top + 20, cx + 24, top + 14, cx + 18, top + 22, cx + 14, top + 8], 0));   // torn off one shoulder
      remap(sh, sk, () => P([cx - 16, top + 28, cx - 12, top + 31, cx - 8, top + 27, cx - 5, top + 33, cx - 7, top + 40, cx - 10, top + 36, cx - 13, top + 42, cx - 15, top + 35], 0));
      for (const [x0, x1] of [[-18, -22], [-4, -6], [12, 16]]) remap(sh, sh[3], () => ln(cx + x0, top + 6, cx + x1, top + 52, 0));
      ln(cx + 20, top + 2, cx + 26, top + 12, VEINC); ln(cx + 26, top + 12, cx + 24, top + 18, VEINC); ln(cx + 26, top + 12, cx + 31, top + 15, VEIND);
      ln(cx - 11, top + 30, cx - 9, top + 38, VEINC);
      pustule2(cx + 28, top + 4, 3);
    },
    headDeco: X => {
      const { hx, hy, sk } = X;
      E(hx + 7, hy - 9, 10, 9, sk);                                                 // a bulging, mutated skull
      ln(hx + 2, hy - 15, hx + 12, hy - 4, VEINC); ln(hx + 8, hy - 10, hx + 14, hy - 13, VEIND); ln(hx - 10, hy - 6, hx - 6, hy - 14, VEIND);
      ln(hx - 13, hy - 4, hx - 3, hy - 14, OLC); for (let i = 0; i < 4; i++) { const u = hx - 12 + i * 2.6, v = hy - 5 - i * 2.6; ln(u - 1.5, v - 1.5, u + 1.5, v + 1.5, OLC); }
    },
    afterHead: X => {
      const { hx, hy, p } = X;
      ln(hx - 4, hy + 14, hx - 6, hy + 21, VEINC); ln(hx + 5, hy + 14, hx + 8, hy + 20, VEIND);
      if (p.mouth === 'slack') { R(hx - 6, hy + 10, 2, 3, TEETH); R(hx + 4, hy + 10, 2, 3, TEETH); }
    },
    feet: (X, sd, ax, ay) => {
      const sk = X.sk;
      B(ax - 10 + sd * 2, ay + 1, 20, 9, 4, sk);
      for (let i = 0; i < 4; i++) { E(ax - 6 + sd * 2 + i * 4, ay + 8, 2, 1.6, sk); D(ax - 6.5 + sd * 2 + i * 4, ay + 9, CLAW); }
    },
    legDeco: (X, sd, hpx, hpy, kx, ky, ax, ay) => { ln(kx - sd * 2, ky - 4, kx + sd * 1, ky + 8, VEINC); ln(kx + sd * 1, ky + 8, ax - sd * 2, ay - 2, VEIND); },
    armDeco: (X, sd, pose, a) => {
      if (sd < 0) { const t = 0.75; R(a.ex + (a.wx - a.ex) * t - 4, a.ey + (a.wy - a.ey) * t - 1, 9, 3, WHITE); ln(a.wx, a.wy, a.wx - 4, a.wy + 22, K('#c8e4ec')); return; }
      ln(a.sx + 4, a.sy + 2, a.ex + 4, a.ey - 2, VEINC); ln(a.ex + 2, a.ey, a.wx + 3, a.wy, VEINC); ln(a.ex - 4, a.ey + 2, a.wx - 6, a.wy - 2, VEIND);
      for (let i = 0; i < 3; i++) { const t = 0.25 + i * 0.25, x = a.sx + (a.ex - a.sx) * t, y = a.sy + (a.ey - a.sy) * t; P([x - 3, y - 10, x + 3, y - 10, x + 1, y - 18], RP('#e8e0c8')); }
      pustule2(a.ex - 6, a.ey + 6, 3.2); pustule2(a.ex + 7, a.ey - 6, 2.4); pustule2(a.wx - 2, a.wy - 8, 2.6);
    },
  };
  function pustule2(x, y, r) { E(x, y, r, r, RP('#a8ff6a'), K('#2e7a22')); D(x - r * 0.4, y - r * 0.4, K('#f4fff0')); }
  // a green glow round the whole figure (patient zero's roar): 2 rings of light just outside the silhouette
  function aura() {
    const { w, h, px } = T, c1 = K('#8cff4a'), c2 = K('#3ec42a');
    for (const [c, every] of [[c1, 1], [c2, 2]]) {
      const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (px[i]) continue;
        if ((x > 0 && px[i - 1]) || (x < w - 1 && px[i + 1]) || (y > 0 && px[i - w]) || (y < h - 1 && px[i + w])) if (every === 1 || (x + y) % 2 === 0) add.push(i);
      }
      for (const i of add) px[i] = c;
    }
  }

  // ---- THE ROAD HULK: the brute's body 1.4 times bigger, light green, with road-warrior gear ---------------
  const HULK = {
    sk: '#9ad06a', pa: '#3e2e24', sho: '#241c18', eye: 'r', longPants: true, kneePad: true, boots: true, wrap: '#d0ccc0', headR: [11, 12], faceS: 1.25, headY: 4,
    shoulder: (x, y, sd) => {
      const mt = RP('#6a6e76'), sp = RP('#d8dce4');
      clip(x - 14, y - 14, x + 14, y + 3, () => E(x, y + 2, 12, 11, mt));
      R(x - 12, y + 1, 24, 2, mt[4]);
      for (const [u, v] of [[-7, -5], [0, -9], [7, -5]]) P([x + u - 2.2, y + v + 2, x + u + 2.2, y + v + 2, x + u + sd * 1.5, y + v - 6], sp);
    },
    torso: ({ cx, t }) => {
      const ty_ = RP('#26221e');
      ring(cx, t + 38, 34, 9, 7, ty_, undefined, true);                             // a tyre round the waist
      for (let i = -5; i <= 5; i++) { const x = cx + i * 5.5, y = t + 38 + Math.sqrt(Math.max(0, 1 - (i * 5.5 / 34) ** 2)) * 6; R(x, y - 1, 2, 3, K('#4a443e')); }
      for (let i = 0; i < 9; i++) ring(cx - 24 + i * 5.5, t + 4 + i * 3.6, 2.4, 1.8, 1, RP('#9aa0a8'), OLC);   // a chain across the chest
    },
    head: ({ hx, hy, rx, ry, sk, f }) => {
      const mh = RP('#e0402c');
      if (f === 'special') { for (let i = 0; i < 5; i++) P([hx - 3, hy - 10 + i * 3.6, hx + 3, hy - 10 + i * 3.6, hx, hy - 15 + i * 3.6], mh); }
      else P([hx - 3.5, hy - ry + 3, hx - 5, hy - ry - 3, hx - 2.5, hy - ry - 1.5, hx - 1.5, hy - ry - 5.5, hx, hy - ry - 3, hx + 1.5, hy - ry - 5.5, hx + 2.5, hy - ry - 1.5, hx + 5, hy - ry - 3, hx + 3.5, hy - ry + 3], mh);
      ln(hx - 8, hy - 7, hx - 4, hy - 2, sk[4]);
    },
    afterHead: ({ hx, fy, fs }) => {
      at(hx, fy, fs, () => {
        R(-9, -1, 18, 2, K('#2a2620'));
        for (const sd of [-1, 1]) { E(sd * 4 - 0.5, -0.5, 3.4, 3, RP('#ff7a2e'), K('#2a2620')); D(sd * 4 - 2, -2, K('#fff0c0')); }
      });
    },
    deadDeco: () => { ring(80, 25, 9, 12, 4, RP('#26221e'), undefined); },
  };

  // ---- THE MEGA MASCOT: a giant goofy bunny costume, ripped, a zombie peeking out of its mouth -------------
  const MS = { fur: RP('#e8a6cc'), white: RP('#f6f0f2'), pink: RP('#ff7aa8'), glove: RP('#f8f8f2'), skin: RP('#8fae76'), dark: RP('#2a1420'), tooth: RP('#f8f4e4'), stuff: K('#fffbf0') };
  function fluff(x, y, n) { for (let i = 0; i < n; i++) E(x + (i % 3 - 1) * 2.6, y + Math.floor(i / 3) * 2.2 - (i % 2), 1.8, 1.6, RP('#fff8ee'), K('#c8b8c0')); }
  function mGlove(x, y, ang, claws) {
    const { glove } = MS;
    E(x - Math.cos(ang) * 7, y - Math.sin(ang) * 7, 6, 6, glove);
    grp(() => {
      E(x, y, 8, 7.5, glove);
      for (let i = -1; i <= 1; i++) { const a = ang + i * 0.5; L(x + Math.cos(a) * 4, y + Math.sin(a) * 4, x + Math.cos(a) * 11, y + Math.sin(a) * 11, 3.2, 3, glove); }
      const a = ang - 1.3; L(x, y, x + Math.cos(a) * 9, y + Math.sin(a) * 9, 2.8, 2.6, glove);
    });
    for (let i = -1; i <= 1; i++) { const a = ang + i * 0.5; ln(x + Math.cos(a) * 6, y + Math.sin(a) * 6, x + Math.cos(a) * 8, y + Math.sin(a) * 8, glove[3]); }
    if (claws) for (let i = -1; i <= 1; i++) { const a = ang + i * 0.5; P([x + Math.cos(a) * 12 - 1.2, y + Math.sin(a) * 12, x + Math.cos(a) * 12 + 1.2, y + Math.sin(a) * 12, x + Math.cos(a) * 17, y + Math.sin(a) * 17], RP('#3a2a24')); }
  }
  function mascot(f) {
    const cx = 65, { fur, white, pink, skin, dark, tooth } = MS;
    const w0 = f === 'walk0', w1 = f === 'walk1', atk = f === 'attack', hurt = f === 'hurt', jump = f === 'special';
    const oy = (jump ? -14 : 0) + (w1 ? -2 : atk ? 2 : 0), tilt = w0 ? -2 : w1 ? 2 : hurt ? 5 : 0;
    for (const sd of [-1, 1]) {                                                    // legs and big feet
      const lifted = (w0 && sd === 1) || (w1 && sd === -1);
      dim(lifted ? -0.25 : 0, () => {
        if (jump) { L(cx + sd * 15, 110 + oy, cx + sd * 26, 116 + oy, 12, 11, fur); E(cx + sd * 28, 124 + oy, 13, 6, fur); E(cx + sd * 28, 126 + oy, 7, 3, pink, 0); }
        else {
          const fy = lifted ? 139 : 143;
          L(cx + sd * 15, 110 + oy, cx + sd * 18, fy - 4, 12, 11, fur);
          E(cx + sd * 19, fy, 15, 6, fur); E(cx + sd * 19, fy + 1.5, 8, 3, pink, 0);
        }
      });
    }
    E(cx, 92 + oy, 38, 32, fur);                                                   // body + white belly
    E(cx, 98 + oy, 25, 22, white);
    remap(white, skin, () => P([cx + 6, 88 + oy, cx + 16, 92 + oy, cx + 12, 98 + oy, cx + 18, 104 + oy, cx + 8, 108 + oy, cx + 10, 100 + oy, cx + 4, 96 + oy], 0));
    fluff(cx + 6, 87 + oy, 3); fluff(cx + 9, 107 + oy, 3);
    stain(fur, cx - 26, 104 + oy, 1.6);
    remap(fur, skin, () => P([cx - 34, 84 + oy, cx - 28, 80 + oy, cx - 26, 90 + oy, cx - 32, 92 + oy], 0)); fluff(cx - 30, 79 + oy, 2);
    // arms with big white gloves
    const AP = atk ? ['claw', 'claw'] : hurt ? ['fling', 'fling'] : jump ? ['up', 'up'] : w0 ? ['wave', 'hang'] : ['hang', 'wave'];
    for (const sd of [-1, 1]) {
      const pose = AP[sd < 0 ? 0 : 1], sx = cx + sd * 30, sy = 72 + oy;
      let ex, ey, gx, gy, ang;
      if (pose === 'hang') { ex = cx + sd * 44; ey = 90 + oy; gx = cx + sd * 46; gy = 108 + oy; ang = PI / 2; }
      else if (pose === 'wave') { ex = cx + sd * 48; ey = 66 + oy; gx = cx + sd * 52; gy = 48 + oy; ang = -PI / 2 + sd * 0.25; }
      else if (pose === 'claw') { ex = cx + sd * 48; ey = 64 + oy; gx = cx + sd * 54; gy = 50 + oy; ang = -PI / 2 + sd * 0.6; }
      else if (pose === 'up') { ex = cx + sd * 44; ey = 56 + oy; gx = cx + sd * 50; gy = 38 + oy; ang = -PI / 2 + sd * 0.5; }
      else { ex = cx + sd * 50; ey = 76 + oy; gx = cx + sd * 60; gy = 82 + oy; ang = sd > 0 ? 0.3 : PI - 0.3; }
      grp(() => { L(sx, sy, ex, ey, 10, 9, fur); L(ex, ey, gx, gy, 9, 8, fur); });
      mGlove(gx, gy, ang, atk);
    }
    // bow tie
    const bt = RP('#e03a3a');
    P([cx - 15, 66 + oy, cx, 72 + oy, cx - 15, 78 + oy], bt); P([cx + 15, 66 + oy, cx, 72 + oy, cx + 15, 78 + oy], bt); B(cx - 4, 68 + oy, 8, 8, 2, bt);
    for (const [u, v] of [[-11, 70], [-10, 75], [11, 70], [10, 75]]) D(cx + u, v + oy, K('#ffe04a'));
    // the head: ears, big plastic eyes (one hanging out), buck teeth, and a zombie peeking out of the mouth
    const hx = cx + tilt, hy = 46 + oy + (hurt ? -2 : 0);
    if (jump) {
      for (const sd of [-1, 1]) grp(() => { L(hx + sd * 16, hy - 18, hx + sd * 32, hy - 22, 7.5, 6.5, fur); L(hx + sd * 32, hy - 22, hx + sd * 46, hy - 14, 6.5, 5, fur); });
    } else {
      grp(() => L(hx - 13, hy - 22, hx - 18, hy - 37, 8, 6.5, fur)); L(hx - 13.5, hy - 25, hx - 17.5, hy - 35, 3.6, 2.8, pink, 0);
      grp(() => { L(hx + 12, hy - 22, hx + 20, hy - 36, 8, 7, fur); L(hx + 20, hy - 36, hx + 35, hy - 30, 7, 5.5, fur); });
      fluff(hx + 37, hy - 30, 3);
    }
    E(hx, hy, 32, 27, fur);
    remap(fur, skin, () => P([hx + 18, hy - 22, hx + 26, hy - 18, hx + 22, hy - 12, hx + 16, hy - 15], 0)); fluff(hx + 21, hy - 24, 2);
    E(hx - 10, hy + 10, 9, 7, white); E(hx + 10, hy + 10, 9, 7, white);
    E(hx - 22, hy + 6, 4.5, 3, RP('#ff9ab8'), 0); E(hx + 22, hy + 6, 4.5, 3, RP('#ff9ab8'), 0);
    E(hx - 12, hy - 7, 8, 9, white);
    if (hurt) { R(hx - 17, hy - 7, 10, 2, OLC); } else { E(hx - 10.5, hy - 5, 4, 5, RP('#1a1418')); D(hx - 12, hy - 8, WHITE); D(hx - 11, hy - 8, WHITE); }
    E(hx + 12, hy - 7, 6.5, 7.5, dark, OLC);                                       // the empty socket
    const ex = hx + 17 + (w0 ? -1 : w1 ? 1 : hurt ? 4 : 0), ey = hy + 14 + (jump ? -6 : 0);
    ln(hx + 13, hy - 4, ex, ey - 7, K('#3a2a30'));
    E(ex, ey, 6.5, 7, white); E(ex + 1, ey + 2, 3.2, 3.6, RP('#1a1418')); D(ex - 2, ey - 3, WHITE);
    E(hx, hy + 4, 5.5, 3.6, pink);
    B(hx - 6, hy + 10, 12, 9, 2, tooth); R(hx, hy + 11, 1, 8, tooth[3]);
    E(hx, hy + 22, 13, 5.5, dark, OLC);                                            // the mouth hole...
    clip(hx - 12, hy + 17, hx + 12, hy + 27, () => E(hx, hy + 24, 10, 7, skin, 0));  // ...with the zombie inside
    const ze = EYES.y;
    R(hx - 6, hy + 20, 3, 2, OLC); R(hx + 3, hy + 20, 3, 2, OLC); R(hx - 5, hy + 20, 2, 1, ze[0]); R(hx + 3, hy + 20, 2, 1, ze[0]);
    if (atk || jump) { R(hx - 3, hy + 23, 6, 3, MOUTH); D(hx - 2, hy + 23, TEETH); D(hx + 1, hy + 23, TEETH); }
    else { R(hx - 3, hy + 24, 6, 1, MOUTH); D(hx - 2, hy + 24, TEETH); D(hx + 1, hy + 24, TEETH); }
    if (hurt) { splat(hx + 26, hy + 30, 1.6); fluff(hx - 40, hy + 14, 3); fluff(hx + 42, hy + 40, 2); }
  }
  function mascotDead() {
    const { fur, white, pink, skin, dark, tooth } = MS;
    puddle(86, 44, 72, 4.6);
    E(130, 38, 30, 11, fur); E(132, 37, 18, 7, white);                              // the flat body
    fluff(118, 30, 3); fluff(146, 33, 3);
    E(160, 34, 7, 10, fur); E(162, 26, 6, 9, fur);                                 // feet up
    grp(() => L(112, 40, 96, 46, 8, 7, fur)); E(90, 46, 7, 4, MS.glove);
    grp(() => { L(30, 24, 8, 12, 7, 6, fur); }); grp(() => { L(44, 20, 40, 8, 7, 6, fur); });
    E(46, 32, 30, 15, fur);
    E(36, 28, 6, 7, white); R(33, 28, 6, 1, OLC); D(35, 26, OLC); D(37, 30, OLC);
    E(56, 28, 5, 6, dark, OLC);
    E(46, 36, 4.5, 3, pink); B(41, 39, 10, 6, 1.5, tooth);
    E(70, 40, 6, 5, white); E(71, 41, 2.6, 3, RP('#1a1418'));
    fluff(78, 30, 6);
  }

  // ---- THE RAT KING: a giant rat with a crown, a ragged red cape and a cheese sceptre -----------------------
  const RK = { fur: RP('#6e625c'), belly: RP('#a39488'), pink: RP('#e8a4a8'), cape: RP('#b42a2a'), ermine: RP('#f2efe8'), gold: RP('#f0c030'), tooth: RP('#f2e6b0'), cheese: RP('#ffd23a') };
  function crown(x, y, tiltY) {
    const { gold } = RK;
    for (let i = 0; i < 5; i++) { const u = x - 12 + i * 6, v = y - 2 + tiltY * (i - 2) * 0.5; P([u - 3, v + 2, u + 3, v + 2, u, v - 8], gold); E(u, v - 8, 1.8, 1.8, gold); }
    P([x - 15, y - 1 - tiltY, x + 15, y - 1 + tiltY, x + 15, y + 6 + tiltY, x - 15, y + 6 - tiltY], gold);
    E(x - 8, y + 2.5 - tiltY * 0.5, 2, 2, RP('#e83040')); E(x, y + 2.5, 2.2, 2.2, RP('#3a7ae8')); E(x + 8, y + 2.5 + tiltY * 0.5, 2, 2, RP('#3ad86a'));
  }
  function ratking(f) {
    const cx = 65, { fur, belly, pink, cape, ermine, gold, tooth, cheese } = RK;
    const w0 = f === 'walk0', w1 = f === 'walk1', atk = f === 'attack', hurt = f === 'hurt', rear = f === 'special';
    const bob = w1 ? -2 : atk ? 4 : rear ? -6 : 0, tilt = w0 ? -2 : w1 ? 2 : hurt ? 5 : 0;
    grp(() => { L(cx + 18, 116, cx + 40, 126, 5, 4.2, pink); L(cx + 40, 126, cx + 54, 138, 4.2, 3.2, pink); L(cx + 54, 138, cx + 46, 146, 3.2, 2.4, pink); L(cx + 46, 146, cx + 36, 144, 2.4, 1.5, pink); });
    for (let i = 0; i < 5; i++) { const t = i / 4; R(cx + 22 + t * 30, 118 + t * 18, 1, 3, pink[3]); }
    P([cx - 30, 58 + bob, cx + 30, 58 + bob, cx + 44, 100, cx + 48, 136, cx + 40, 142, cx + 33, 137, cx + 24, 143, cx + 14, 138, cx, 142,
      cx - 14, 138, cx - 24, 143, cx - 33, 137, cx - 40, 142, cx - 48, 136, cx - 44, 100], cape);
    remap(cape, RP('#7a1a20'), () => P([cx - 40, 120, cx - 36, 112, cx - 31, 124], 0));
    for (const sd of [-1, 1]) {                                                    // hind legs and long pink feet
      const lifted = (w0 && sd === 1) || (w1 && sd === -1), fy = rear ? 141 : lifted ? 140 : 144;
      dim(lifted ? -0.25 : 0, () => {
        E(cx + sd * 17, 114 + bob * 0.6, 12, 15, fur);
        L(cx + sd * 18, 124 + bob * 0.5, cx + sd * 19, fy - 5, 4.5, 3.5, fur);
        if (rear) { L(cx + sd * 19, fy - 6, cx + sd * 21, fy + 3, 4, 3, pink); E(cx + sd * 21, fy + 4, 4, 2.5, pink); }
        else { E(cx + sd * 21, fy, 10, 4.5, pink); for (let k = -1; k <= 1; k++) D(cx + sd * 21 + k * 4, fy + 3, CLAW); }
      });
    }
    E(cx, 92 + bob, 27, 31, fur); E(cx, 99 + bob, 18, 22, belly);
    remap(fur, RP('#8fae76'), () => P([cx - 27, 86 + bob, cx - 20, 82 + bob, cx - 17, 96 + bob, cx - 24, 102 + bob], 0));
    for (let i = 0; i < 3; i++) R(cx - 25, 88 + bob + i * 4, 6, 1, RP('#8fae76')[4]);
    remap(belly, RP('#8fae76'), () => E(cx + 7, 110 + bob, 4, 3, 0));
    E(cx, 63 + bob, 31, 9, ermine);                                                // ermine collar
    for (let i = 0; i < 7; i++) R(cx - 23 + i * 7.5, 62 + bob + (i % 2) * 3, 2, 2, K('#1a1a1a'));
    // arms; the right paw holds the cheese sceptre
    const AP = atk ? ['claw', 'claw'] : hurt ? ['fling', 'hold'] : rear ? ['up', 'up'] : w0 ? ['hang', 'hold'] : ['reach', 'hold'];
    for (const sd of [-1, 1]) {
      const pose = AP[sd < 0 ? 0 : 1], sx = cx + sd * 25, sy = 72 + bob;
      let ex, ey, px_, py_, ang, s = 1.6;
      if (pose === 'hang') { ex = cx + sd * 35; ey = 88 + bob; px_ = cx + sd * 34; py_ = 102 + bob; ang = PI / 2; }
      else if (pose === 'reach') { ex = cx + sd * 38; ey = 80 + bob; px_ = cx + sd * 40; py_ = 88 + bob; ang = PI / 2 - 0.2; s = 1.9; }
      else if (pose === 'hold') { ex = cx + sd * 36; ey = 92 + bob; px_ = cx + sd * 40; py_ = 92 + bob; ang = 0; }
      else if (pose === 'claw') { ex = cx + sd * 42; ey = 70 + bob; px_ = cx + sd * 48; py_ = 58 + bob; ang = -PI / 2 + 0.5; s = 1.9; }
      else if (pose === 'up') { ex = cx + sd * 38; ey = 56 + bob; px_ = cx + sd * 42; py_ = 40 + bob; ang = -PI / 2 + 0.4; s = 1.8; }
      else { ex = cx + sd * 44; ey = 80 + bob; px_ = cx + sd * 52; py_ = 84 + bob; ang = 0.3; }
      if (sd < 0) ang = PI - ang;
      if (pose === 'hold') {                                                       // the sceptre
        const top = atk ? 40 : 52;
        L(px_ + 1, top + bob + 10, px_ + 1, 132 + bob * 0.3, 1.8, 1.8, gold);
        P([px_ - 9, top + 12 + bob, px_ + 11, top + 12 + bob, px_ + 11, top - 2 + bob, px_ - 9, top + 7 + bob], cheese);
        E(px_ - 2, top + 9 + bob, 1.6, 1.4, cheese[3], 0); E(px_ + 6, top + 4 + bob, 2, 1.8, cheese[3], 0); E(px_ + 4, top + 10 + bob, 1.2, 1.2, cheese[3], 0);
      }
      grp(() => { L(sx, sy, ex, ey, 6, 5, fur); L(ex, ey, px_, py_, 5, 4, fur); });
      at(px_, py_, s, () => hand(0, 0, ang, 1, pink, pose === 'hold' ? 'fist' : 'claw'));
    }
    // the head
    const hx = cx + tilt, hy = 40 + bob + (atk ? 4 : 0) + (hurt ? -4 : 0);
    for (const sd of [-1, 1]) { E(hx + sd * 21, hy - 15, 11, 11, fur); E(hx + sd * 21, hy - 14, 7, 7, pink, 0); }
    E(hx, hy, 21, 18, fur);
    const op = atk || rear;
    E(hx, hy + 11, 12, op ? 11 : 9, belly);
    if (op) { E(hx, hy + 15, 8, 7, RP('#3a0c16'), 0); R(hx - 3, hy + 17, 6, 3, TONGUE); B(hx - 5, hy + 7, 10, 7, 1.5, tooth); R(hx, hy + 8, 1, 6, tooth[3]); D(hx - 4, hy + 20, TEETH); D(hx + 3, hy + 20, TEETH); }
    else { B(hx - 4, hy + 12, 8, 9, 1.5, tooth); R(hx, hy + 13, 1, 8, tooth[3]); R(hx - 8, hy + 11, 16, 1, fur[4]); }
    E(hx, hy + 4.5, 4.5, 3.2, pink); D(hx - 2, hy + 3, WHITE);
    const wk = K('#dcd8d0');
    for (const sd of [-1, 1]) { ln(hx + sd * 8, hy + 8, hx + sd * 27, hy + 3, wk); ln(hx + sd * 8, hy + 10, hx + sd * 28, hy + 10, wk); ln(hx + sd * 8, hy + 12, hx + sd * 26, hy + 17, wk); }
    if (hurt) { R(hx - 13, hy - 4, 7, 2, OLC); R(hx + 6, hy - 4, 7, 2, OLC); }
    else for (const sd of [-1, 1]) {
      const e = EYES.r, ex = hx + sd * 9;
      R(ex - 3.5, hy - 8, 7, 7, fur[4]); R(ex - 2.5, hy - 7, 5, 5, e[0]); R(ex - 2.5, hy - 7, 2, 2, e[1]); D(ex - 0.5, hy - 5, K('#ffd23a'));
      ln(ex - sd * 1 - 3, hy - 10 + (sd > 0 ? 0 : 0), ex + sd * 4, hy - 8, fur[4]);
    }
    if (rear) { const sl = K('#fff4b0'); for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) ln(hx + sd * (30 + i * 2), hy - 6 + i * 7, hx + sd * (37 + i * 2), hy - 9 + i * 7, sl); }
    D(hx - 25, hy - 18, OLC); D(hx - 24, hy - 17, OLC); D(hx - 26, hy - 17, OLC);          // a bite out of one ear
    if (!op) { R(hx + 3, hy + 21, 1, 4, GOO[2]); D(hx + 3, hy + 25, GOO[3]); }
    if (hurt) crown(hx + 12, hy - 18, 3); else crown(hx, hy - 21, rear ? -1 : 0);
    if (hurt) splat(hx - 14, hy + 30, 1.6);
  }
  function ratkingDead() {
    const { fur, belly, pink, cape, gold } = RK;
    puddle(84, 44, 72, 4.6);
    P([28, 30, 140, 26, 158, 40, 30, 46], cape);
    grp(() => { L(130, 36, 150, 30, 4, 3, pink); L(150, 30, 166, 38, 3, 1.6, pink); });
    for (const x of [120, 134]) { L(x, 32, x + 4, 14, 5, 4, fur); E(x + 5, 11, 4, 6, pink); }
    E(92, 34, 34, 11, fur); E(94, 30, 24, 6, belly);
    L(70, 26, 76, 10, 4.5, 3.5, fur); at(77, 8, 1.4, () => hand(0, 0, -PI / 2, 1, pink, 'claw'));
    E(40, 18, 9, 9, fur); E(40, 19, 5.5, 5.5, pink, 0);
    E(40, 32, 18, 14, fur); E(24, 36, 9, 7, belly); E(16, 35, 3, 2.4, pink); B(20, 40, 7, 6, 1, RK.tooth);
    D(36, 28, OLC); D(38, 28, OLC); D(37, 29, OLC); D(36, 30, OLC); D(38, 30, OLC);
    at(0, 0, 1, () => crown(66, 42, 1));
  }

  // ---- register the bosses --------------------------------------------------------------------------------
  const BOSS_HW = 0.95;
  function bigFrames(o, widths, deadO) {
    const fr = {};
    for (const f of ['walk0', 'walk1', 'attack', 'hurt', 'special']) {
      const w = widths[f] || 130;
      fr[f] = pic(w, 150, () => at((w - 130) / 2, 0, 1, () => bigMan(o, f)));
    }
    fr.dead = pic(170, 50, () => at(0, 0, 1.9, () => humanDead(deadO)));
    return fr;
  }
  ZART.nurse = { hw: BOSS_HW, frames: bigFrames(NURSE, { walk0: 130, walk1: 130, attack: 140, hurt: 150, special: 160 },
    { skin: NURSE.skin, shirt: NURSE.shirt, pants: NURSE.legs, shoes: NURSE.shoes, dress: true, hair: '#a49cc6', hairStyle: 'bun', sleeves: 'short',
      deadFront: () => { at(0, 0, 1 / 1.9, () => { syringe(116, 40, 163, 31, 0.8); }); } }) };
  ZART.conductor = { hw: BOSS_HW, frames: bigFrames(CONDUCTOR, { attack: 140, hurt: 150, special: 160 },
    { skin: CONDUCTOR.skin, shirt: CONDUCTOR.shirt, pants: CONDUCTOR.pants, shoes: CONDUCTOR.shoes, sleeves: 'long', cap: '#1e2a4e', neat: true,
      deadFront: () => { at(0, 0, 1 / 1.9, () => { B(150, 34, 12, 14, 2, RP('#ff5a3a')); B(149, 30, 14, 4, 1, RP('#3a3a40')); }); } }) };
  {
    const fr = {}, ws = { walk0: 160, walk1: 160, attack: 180, hurt: 196, special: 190 };
    for (const f of ['walk0', 'walk1', 'attack', 'hurt', 'special']) {
      const w = ws[f];
      fr[f] = pic(w, 165, () => { at((w - 130 * 1.1) / 2, 0, 1.1, () => bigMan(PZ, f)); if (f === 'special') aura(); });
    }
    fr.dead = pic(180, 54, () => at(0, 0, 2.05, () => humanDead({ skin: PZ.skin, shirt: PZ.shirt, dress: true, bare: true, shoes: PZ.skin, dots: '#6f9fbc', sleeves: 'short', eye: 'g' })));
    ZART.patientzero = { hw: BOSS_HW, frames: fr };
  }
  ZART.roadhulk = { hw: BOSS_HW, frames: {
    walk0: pic(142, 148, () => at(4, 0, 1.4, () => brute('walk0', HULK))), walk1: pic(142, 148, () => at(4, 0, 1.4, () => brute('walk1', HULK))),
    attack: pic(146, 148, () => at(6, 0, 1.4, () => brute('attack', HULK))), hurt: pic(176, 148, () => at(20.8, 0, 1.4, () => brute('hurt', HULK))),
    special: pic(140, 148, () => at(3, 0, 1.4, () => brute('special', HULK))), dead: pic(184, 54, () => at(0, 0, 1.4, () => bruteDead(HULK))),
  } };
  ZART.mascot = { hw: BOSS_HW, frames: {
    walk0: pic(140, 150, () => at(5, 0, 1, () => mascot('walk0'))), walk1: pic(140, 150, () => at(5, 0, 1, () => mascot('walk1'))),
    attack: pic(150, 150, () => at(10, 0, 1, () => mascot('attack'))), hurt: pic(160, 150, () => at(15, 0, 1, () => mascot('hurt'))),
    special: pic(140, 150, () => at(5, 0, 1, () => mascot('special')), true), dead: pic(180, 52, mascotDead),
  } };
  ZART.ratking = { hw: BOSS_HW, frames: {
    walk0: pic(136, 150, () => at(3, 0, 1, () => ratking('walk0'))), walk1: pic(136, 150, () => at(3, 0, 1, () => ratking('walk1'))),
    attack: pic(136, 150, () => at(3, 0, 1, () => ratking('attack'))), hurt: pic(140, 150, () => at(5, 0, 1, () => ratking('hurt'))),
    special: pic(136, 150, () => at(3, 0, 1, () => ratking('special'))), dead: pic(172, 52, ratkingDead),
  } };

  // the painter and the parts, for the extra art in other files (ZART_EXTRA)
  const kit = { K, RP, lum, put, shape, grp, dim, remap, clip, at, pillow, E, L, B, P, R, D, ln, arc, pic, centred, puddle,
    splat, stain, spark, hand, face, human, humanFrames, humanDead, bombSticks, riotShield, bigFist, brute, bruteDead,
    bigMan, bigFrames, aura, BOSS_HW, SKINS, setT: t => { T = t; } };
  for (const f of ZART_EXTRA) { try { f(kit); } catch (e) { console.error('extra zombie art', e); } }
  return ZART;
}
