'use strict';
// Jacob's Zombie Outbreak (Part 3 of Jacob's Zombie Survival): the wall, floor and ceiling textures, the two
// skies, and the item, decoration and effect sprites. Everything is drawn in code when makeTextures() runs.
// Top-level names (the art contract in CLAUDE.md): TEX, SKY, SPR, SPR_INFO, makeTextures. Every helper lives
// inside the closure below, so nothing here can replace a function in another file.
//
// TEX[name]   64x64 opaque Pic. px[ty * 64 + tx]: tx runs left->right along a wall, ty from the top (the
//             ceiling end). Walls tile side by side (left/right edges match); floors and ceilings tile on all
//             four edges (one copy per world cell).
// SKY[name]   1024x160 opaque Pic that wraps left-right (360 degrees); the bottom row is the horizon.
// SPR[name]   Pic with a see-through background and a 1px dark outline (pixels less than half opaque are
//             see-through). The bottom row is where it stands.
// SPR_INFO[name] = { h, r, hang, flat }: h = height in world units (the picture's height is scaled to it),
//             r = collision radius (0 = walk through), hang = touches the ceiling, flat = lies on the floor.
// Random details use seeded() with a number made from each picture's name, so every picture looks the same
// every time (and adding a new picture never changes the others).

const TEX = Object.create(null);
const SKY = Object.create(null);
const SPR = Object.create(null);
const SPR_INFO = Object.create(null);

const makeTextures = (function () {
  const N = 64;                       // texture size
  const PPU = 110;                    // sprite pixels per world unit (sets SPR_INFO.h when not given)

  // ---- Canvas and colour helpers ----------------------------------------------------------------------
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function newCtx(w, h) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    return cv.getContext('2d', { willReadFrequently: true });
  }
  const R = (c, x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const P = (c, x, y, col) => { c.fillStyle = col; c.fillRect(x, y, 1, 1); };
  const pickR = (r, a) => a[Math.floor(r() * a.length)];
  function rgbOf(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) {
    const A = rgbOf(a), B = rgbOf(b), f = i => Math.round(A[i] + (B[i] - A[i]) * t);
    return `rgb(${f(0)},${f(1)},${f(2)})`;
  }
  function rgba(hex, a) { const [r, g, b] = rgbOf(hex); return `rgba(${r},${g},${b},${a})`; }
  const sh = (hex, amt) => shade(hex, amt);           // util.js: lighter (+) or darker (-)
  function vgrad(c, x, y, w, h, stops) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    for (const [t, col] of stops) g.addColorStop(t, col);
    c.fillStyle = g; c.fillRect(x, y, w, h);
  }
  function hgrad(c, x, y, w, h, stops) {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    for (const [t, col] of stops) g.addColorStop(t, col);
    c.fillStyle = g; c.fillRect(x, y, w, h);
  }
  function radial(c, cx, cy, r0, r1, stops) {
    const g = c.createRadialGradient(cx, cy, r0, cx, cy, r1);
    for (const [t, col] of stops) g.addColorStop(t, col);
    c.fillStyle = g; c.fillRect(cx - r1, cy - r1, r1 * 2, r1 * 2);
  }
  // Draw f() three times, shifted one tile left and right (and up/down), so shapes that cross an edge wrap.
  function wrapX(c, f, span = N) { for (const o of [-span, 0, span]) { c.save(); c.translate(o, 0); f(); c.restore(); } }
  function wrapXY(c, f, span = N) {
    for (const oy of [-span, 0, span]) for (const ox of [-span, 0, span]) { c.save(); c.translate(ox, oy); f(); c.restore(); }
  }
  // Crisp (not smoothed) shapes, so pixel art stays sharp.
  function oval(c, cx, cy, rx, ry, col) {
    if (col) c.fillStyle = col;
    for (let y = Math.floor(cy - ry); y < cy + ry; y++) {
      const dy = (y + 0.5 - cy) / ry; if (dy <= -1 || dy >= 1) continue;
      const hw = rx * Math.sqrt(1 - dy * dy), xa = Math.round(cx - hw), xb = Math.round(cx + hw);
      if (xb > xa) c.fillRect(xa, y, xb - xa, 1);
    }
  }
  const disc = (c, cx, cy, rad, col) => oval(c, cx, cy, rad, rad, col);
  function line(c, x0, y0, x1, y1, col, t = 1) {
    if (col) c.fillStyle = col;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    const o = (t - 1) / 2;
    for (let i = 0; i <= n; i++) c.fillRect(Math.round(x0 + (x1 - x0) * i / n - o), Math.round(y0 + (y1 - y0) * i / n - o), t, t);
  }
  function box(c, x, y, w, h, col, lt, dk) {
    R(c, x, y, w, h, col);
    if (lt) { R(c, x, y, w, 1, lt); R(c, x, y, 1, h, lt); }
    if (dk) { R(c, x, y + h - 1, w, 1, dk); R(c, x + w - 1, y, 1, h, dk); }
  }
  function rivet(c, x, y, lt = '#c9ced4', dk = '#2b2e33') { P(c, x, y, lt); P(c, x + 1, y, mixRivet); P(c, x, y + 1, mixRivet); P(c, x + 1, y + 1, dk); }
  const mixRivet = '#7e848b';
  function star(c, cx, cy, ro, ri, n, col, rot = -Math.PI / 2) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, rad = i & 1 ? ri : ro; pts.push(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
    poly(c, pts, col);
  }
  // Diagonal stripes (hazard paint). period in pixels; dir 1 or -1 picks the slant.
  function stripes(c, x, y, w, h, a, b, period = 8, dir = 1) {
    R(c, x, y, w, h, a); c.fillStyle = b;
    const half = period / 2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = ((((x + i) * dir + y + j) % period) + period) % period;
      if (k >= half) c.fillRect(x + i, y + j, 1, 1);
    }
  }
  // Smooth value noise that tiles on both edges (0..1), for stains and blotches.
  function noiseMap(r, cells, w = N, h = N) {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = r();
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const fy = y / h * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const ya = (y0 % cells) * cells, yb = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < w; x++) {
        const fx = x / w * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const xa = x0 % cells, xb = (x0 + 1) % cells;
        const a = g[ya + xa], b = g[ya + xb], c2 = g[yb + xa], d = g[yb + xb];
        out[y * w + x] = (a + (b - a) * sx) * (1 - sy) + (c2 + (d - c2) * sx) * sy;
      }
    }
    return out;
  }
  // A 1D list of n smooth random values that wraps (for drips, skylines).
  function wrapNoise1(r, n, smooth = 2) {
    let a = Array.from({ length: n }, () => r());
    for (let s = 0; s < smooth; s++) a = a.map((v, i) => (a[(i + n - 1) % n] + v * 2 + a[(i + 1) % n]) / 4);
    return a;
  }
  // Scatter n blotches of colour (alpha) across a tile, wrapping.
  function speckle(c, r, n, cols, x0 = 0, y0 = 0, w = N, h = N, size = 1) {
    for (let i = 0; i < n; i++) R(c, x0 + Math.floor(r() * w), y0 + Math.floor(r() * h), size, size, pickR(r, cols));
  }
  // Vertical streaks (water stains, rust) from y0 down.
  function streaks(c, r, n, col, y0 = 0, y1 = N, maxA = 0.18) {
    for (let i = 0; i < n; i++) {
      const x = Math.floor(r() * N), len = 6 + r() * (y1 - y0), a = 0.05 + r() * maxA, w = r() < 0.3 ? 2 : 1;
      const g = c.createLinearGradient(0, y0, 0, y0 + len);
      g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
      c.fillStyle = g; c.fillRect(x, y0, w, len);
      if (x + w > N) c.fillRect(x - N, y0, w, len);
    }
  }

  // ---- A small 5x7 pixel font for signs (bold = each pixel 1 wider) ------------------------------------
  const GLYPH = Object.assign(Object.create(null), {
    A: '0e11111f111111', B: '1e11111e11111e', C: '0e11101010110e', D: '1e11111111111e', E: '1f10101e10101f',
    F: '1f10101e101010', G: '0e11101711110f', H: '1111111f111111', I: '0e04040404040e', J: '0702020202120c',
    K: '11121418141211', L: '1010101010101f', M: '111b1515111111', N: '11111915131111', O: '0e11111111110e',
    P: '1e11111e101010', Q: '0e11111115120d', R: '1e11111e141211', S: '0f10100e01011e', T: '1f040404040404',
    U: '1111111111110e', V: '11111111110a04', W: '1111111515150a', X: '11110a040a1111', Y: '11110a04040404',
    Z: '1f01020408101f', 0: '0e11131519110e', 1: '040c040404040e', 2: '0e11010204081f', 3: '1f02040201110e',
    4: '02060a121f0202', 5: '1f101e0101110e', 6: '0608101e11110e', 7: '1f010204080808', 8: '0e11110e11110e',
    9: '0e11110f01020c', '-': '0000001f000000', '!': '04040404040004', '.': '00000000000c0c', '+': '0004041f040400',
    '>': '08040201020408', '<': '02040810080402', ' ': '00000000000000',
  });
  function textW(str, s = 1, bold = 0, gap = 1) {
    let w = 0;
    for (const ch of str) w += ch === ' ' ? (3 + gap) * s : (5 + gap) * s + bold;
    return w - gap * s;
  }
  function ptext(c, str, x, y, col, s = 1, bold = 0, gap = 1) {
    c.fillStyle = col;
    let cx = x;
    for (const ch of str) {
      if (ch === ' ') { cx += (3 + gap) * s; continue; }
      const g = GLYPH[ch] || GLYPH['-'];
      for (let row = 0; row < 7; row++) {
        const bits = parseInt(g.substr(row * 2, 2), 16);
        for (let k = 0; k < 5; k++) if (bits & (16 >> k)) c.fillRect(cx + k * s, y + row * s, s + bold, s);
      }
      cx += (5 + gap) * s + bold;
    }
  }
  // Centred text, with an optional shadow colour drawn 1px down-right first.
  function ctext(c, str, cx, y, col, s = 1, bold = 0, shadow = null, gap = 1) {
    const x = Math.round(cx - textW(str, s, bold, gap) / 2);
    if (shadow) ptext(c, str, x + 1, y + 1, shadow, s, bold, gap);
    ptext(c, str, x, y, col, s, bold, gap);
  }

  // ---- Turning a canvas into a Pic ---------------------------------------------------------------------
  // Textures: a little per-pixel grain and soft tileable blotches, then every pixel made fully opaque.
  function texPic(c, r, o) {
    const w = c.canvas.width, h = c.canvas.height;
    const img = c.getImageData(0, 0, w, h), a = img.data;
    const g = o.grain != null ? o.grain : 0.05;
    const nm = o.blot ? noiseMap(r, o.blot, w, h) : null, nm2 = o.blot ? noiseMap(r, o.blot * 2, w, h) : null;
    const amp = o.blotAmp != null ? o.blotAmp : 0.16;
    for (let i = 0, p = 0; i < a.length; i += 4, p++) {
      let m = 1 + (r() - 0.5) * 2 * g;
      if (nm) m *= 1 - amp * (nm[p] * 0.65 + nm2[p] * 0.35);
      a[i] = a[i] * m; a[i + 1] = a[i + 1] * m; a[i + 2] = a[i + 2] * m; a[i + 3] = 255;
    }
    return { w, h, px: new Uint32Array(a.buffer) };
  }
  // Sprites: a dark outline on the outside of the shape (holes inside, like a cart's wire mesh, stay clear).
  // dark = how bright the outline is compared with the pixel next to it (0.25 = a dark shade of that colour).
  function outline(p, dark = 0.28) {
    const { w, h, px } = p, n = w * h, ext = new Uint8Array(n), st = [];
    const push = i => { if (!ext[i] && px[i] === 0) { ext[i] = 1; st.push(i); } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (st.length) {
      const i = st.pop(), x = i % w;
      if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < n - w) push(i + w);
    }
    const src = px.slice();
    for (let i = 0; i < n; i++) {
      if (!ext[i]) continue;
      const x = i % w;
      const j = x > 0 && src[i - 1] ? i - 1 : x < w - 1 && src[i + 1] ? i + 1 : i >= w && src[i - w] ? i - w : i < n - w && src[i + w] ? i + w : -1;
      if (j < 0) continue;
      const v = src[j], f = dark;
      px[i] = (0xff000000 | (Math.round(((v >>> 16) & 255) * f) << 16) | (Math.round(((v >>> 8) & 255) * f) << 8) | Math.round((v & 255) * f)) >>> 0;
    }
  }
  // Add see-through-safe sparkle/glow pixels to a finished Pic (they only go where it is see-through).
  function pset(p, x, y, hex) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
    const i = y * p.w + x; if (p.px[i]) return;
    const [r, g, b] = rgbOf(hex); p.px[i] = rgba32(r, g, b);
  }
  // A dithered halo: every other see-through pixel in a ring gets the colour (reads as a glow when scaled up).
  function ditherGlow(p, cx, cy, r0, r1, hex, every = 2) {
    for (let y = Math.floor(cy - r1); y <= cy + r1; y++) for (let x = Math.floor(cx - r1); x <= cx + r1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d < r0 || d > r1) continue;
      if (every === 2 ? ((x + y) & 1) === 0 : ((x & 1) === 0 && (y & 1) === 0)) pset(p, x, y, hex);
    }
  }
  function sparkle(p, x, y, hex, s = 1) {
    pset(p, x, y, '#ffffff');
    for (let k = 1; k <= s; k++) { pset(p, x - k, y, hex); pset(p, x + k, y, hex); pset(p, x, y - k, hex); pset(p, x, y + k, hex); }
  }

  // ---- The lists of pictures (filled below, drawn by makeTextures) -------------------------------------
  const TEX_DEFS = [];   // [name, opts, draw(c, r)]
  const SKY_DEFS = [];   // [name, draw(c, r, w, h)]
  const SPR_DEFS = [];   // [name, w, h, info, draw(c, r, w, h), opts]
  const tex = (name, o, f) => TEX_DEFS.push([name, o || {}, f]);
  const spr = (name, w, h, info, f, o) => SPR_DEFS.push([name, w, h, info || {}, f, o || {}]);

  // Rows of blocks (bricks, tiles, panels) across the full width, wrapping at the edges.
  // o: cols (list), mortar, offset (fraction of a block each odd row is shifted), vary, lt/dk (bevel amounts),
  //    chips (chance of a chipped pixel), each(x, y, w, h, colour, row, k) to add details.
  function blocks(c, r, y0, y1, bw, bh, o) {
    R(c, 0, y0, N, y1 - y0, o.mortar);
    const m = o.gap != null ? o.gap : 1;
    let row = 0;
    for (let y = y0; y < y1; y += bh, row++) {
      const off = Math.round(((row & 1) ? (o.offset || 0) : 0) * bw + (o.shift ? o.shift(row) : 0));
      const hh = Math.min(bh, y1 - y) - m;
      for (let k = 0; k < Math.round(N / bw); k++) {
        const bx = ((off + k * bw) % N + N) % N, base = sh(o.checker ? o.checker[(row + k) & 1] : pickR(r, o.cols), (r() - 0.5) * (o.vary != null ? o.vary : 0.14));
        const chipX = Math.floor(r() * (bw - m)), chipY = Math.floor(r() * hh), chip = r() < (o.chips || 0);
        const draw = () => {
          R(c, bx, y, bw - m, hh, base);
          if (o.lt !== 0) R(c, bx, y, bw - m, 1, sh(rgbHex(base), o.lt || 0.14));
          if (o.dk !== 0 && hh > 2) R(c, bx, y + hh - 1, bw - m, 1, sh(rgbHex(base), -(o.dk || 0.18)));
          if (o.side) R(c, bx + bw - m - 1, y, 1, hh, sh(rgbHex(base), -o.side));
          if (chip) R(c, bx + chipX, y + chipY, 2, 1, sh(rgbHex(base), -0.3));
          if (o.each) o.each(bx, y, bw - m, hh, base, row, k);
        };
        draw();
        if (bx + bw > N) { c.save(); c.translate(-N, 0); draw(); c.restore(); }
      }
    }
  }
  function rgbHex(s) {                    // 'rgb(r,g,b)' or '#rrggbb' -> '#rrggbb'
    if (s[0] === '#') return s;
    const m = s.match(/\d+/g).map(Number);
    return '#' + ((1 << 24) | (m[0] << 16) | (m[1] << 8) | m[2]).toString(16).slice(1);
  }
  const brickCols = ['#8a7a66', '#7e6e5b', '#968572', '#73644f'];
  const redBrick = ['#8e3b2c', '#7c3327', '#9c4535', '#6e2c22'];

  // ==== WALLS =============================================================================================
  // ---- Doors --------------------------------------------------------------------------------------------
  function doorBase(c, r, key) {   // key = [light, mid, dark] for the keycard doors
    vgrad(c, 0, 0, N, N, [[0, '#80868f'], [1, '#5c626a']]);
    for (let x = 6; x < 58; x++) { const t = Math.abs(x - 31.5) / 26; c.fillStyle = `rgba(16,20,26,${0.25 * t * t})`; c.fillRect(x, 0, 1, N); }
    // pressed panels
    const panel = (x, y, w, h) => { R(c, x, y, w, 1, '#3d4248'); R(c, x, y, 1, h, '#3d4248'); R(c, x, y + h - 1, w, 1, '#a4abb3'); R(c, x + w - 1, y, 1, h, '#a4abb3'); };
    panel(11, 28, 42, 22);
    R(c, 6, 0, 52, 4, '#3a3e45'); R(c, 6, 4, 52, 1, '#9aa1a9');               // header
    // safety window with wire glass
    R(c, 21, 8, 22, 16, '#2a2e34'); R(c, 22, 9, 20, 14, '#959ca5');
    vgrad(c, 24, 11, 16, 10, [[0, '#46698a'], [1, '#132130']]);
    c.fillStyle = 'rgba(255,255,255,0.13)';
    for (let y = 12; y < 21; y += 3) for (let x = 25; x < 40; x += 3) c.fillRect(x, y, 1, 1);
    line(c, 26, 19, 30, 12, 'rgba(255,255,255,0.35)'); line(c, 29, 20, 34, 12, 'rgba(255,255,255,0.2)');
    // kick plate with tread
    R(c, 6, 53, 52, 11, '#4a4f57'); R(c, 6, 53, 52, 1, '#a0a7af'); R(c, 6, 54, 52, 1, '#2c3036');
    for (let y = 56; y < 63; y += 3) for (let x = 8 + ((y / 3) & 1) * 2; x < 56; x += 4) { P(c, x, y, '#7d838b'); P(c, x + 1, y + 1, '#33373d'); }
    // handle recess
    R(c, 47, 40, 6, 11, '#25282d'); R(c, 48, 41, 4, 9, '#454a52'); R(c, 47, 50, 6, 1, '#aab1b9');
    // hazard edges
    stripes(c, 0, 0, 6, N, '#e6b31f', '#1d1b18', 8, 1);
    stripes(c, 58, 0, 6, N, '#e6b31f', '#1d1b18', 8, -1);
    R(c, 6, 0, 1, N, '#22252a'); R(c, 57, 0, 1, N, '#22252a'); R(c, 7, 0, 1, N, '#a3aab2');
    for (let y = 8; y < 52; y += 8) { rivet(c, 9, y); rivet(c, 54, y); }
    if (key) {
      const [lt, mid, dk] = key;
      R(c, 7, 30, 50, 12, mid); R(c, 7, 30, 50, 2, lt); R(c, 7, 40, 50, 2, dk);
      c.fillStyle = rgba(rgbHex(dk), 0.55);
      for (let i = 0; i < 4; i++) { const x = 12 + i * 11; poly(c, [x, 33, x + 4, 33, x + 8, 36, x + 4, 39, x, 39, x + 4, 36]); }
      // the keycard reader with its glowing light
      radial(c, 49, 15, 1, 11, [[0, rgba(rgbHex(lt), 0.55)], [1, rgba(rgbHex(lt), 0)]]);
      R(c, 44, 8, 11, 17, '#1d2024'); R(c, 45, 9, 9, 15, '#3a3f46');
      R(c, 46, 10, 7, 5, mid); R(c, 47, 11, 5, 3, lt); R(c, 48, 11, 2, 1, '#ffffff');
      R(c, 46, 18, 7, 1, '#0b0c0e'); R(c, 46, 19, 7, 1, '#62676f');
      R(c, 46, 21, 2, 1, mid); R(c, 49, 21, 2, 1, '#5b6068');
    }
  }
  tex('door', { grain: 0.035, blot: 4, blotAmp: 0.12 }, (c, r) => doorBase(c, r, null));
  tex('door_red', { grain: 0.035, blot: 4, blotAmp: 0.12 }, (c, r) => doorBase(c, r, ['#ff6a5a', '#d8302a', '#861a16']));
  tex('door_blue', { grain: 0.035, blot: 4, blotAmp: 0.12 }, (c, r) => doorBase(c, r, ['#7ac4ff', '#2a74e0', '#163f86']));
  tex('door_yellow', { grain: 0.035, blot: 4, blotAmp: 0.12 }, (c, r) => doorBase(c, r, ['#fff27a', '#f0c21e', '#9a7408']));

  tex('door_track', { grain: 0.04, blot: 4 }, (c, r) => {
    vgrad(c, 0, 0, N, N, [[0, '#4d525a'], [1, '#3a3e45']]);
    for (let y = 15; y < N; y += 16) { R(c, 0, y, N, 1, '#262a2f'); R(c, 0, y + 1, N, 1, '#686e76'); }
    for (let y = 4; y < N; y += 16) { rivet(c, 4, y); rivet(c, 58, y); }
    R(c, 17, 0, 30, N, '#252830');
    R(c, 18, 0, 28, N, '#737a83'); R(c, 18, 0, 2, N, '#a2a9b2'); R(c, 44, 0, 2, N, '#30343a');
    R(c, 27, 0, 10, N, '#17191c'); R(c, 27, 0, 1, N, '#08090a'); R(c, 36, 0, 1, N, '#5c626a');
    R(c, 29, 0, 1, N, '#24272b');
    for (let y = 3; y < 52; y += 8) { rivet(c, 22, y); rivet(c, 40, y); }
    stripes(c, 18, 54, 9, 10, '#e6b31f', '#1d1b18', 8, 1); stripes(c, 37, 54, 9, 10, '#e6b31f', '#1d1b18', 8, -1);
    R(c, 18, 53, 28, 1, '#1a1c20');
    streaks(c, r, 6, '#20160c', 0, N, 0.15);
  });

  function exitDoor(c, r, locked) {
    const lt = locked ? '#ff8a7a' : '#8dffa0', mid = locked ? '#e0332a' : '#22c24a', dk = locked ? '#6e0f0c' : '#0b5a1c';
    blocks(c, r, 0, N, 16, 8, { cols: ['#4a4e55', '#454950', '#50545b'], mortar: '#2c2f34', offset: 0.5, vary: 0.08 });
    radial(c, 32, 12, 4, 34, [[0, rgba(rgbHex(mid), 0.55)], [1, rgba(rgbHex(mid), 0)]]);
    // the sign
    R(c, 5, 2, 54, 20, '#121417'); R(c, 6, 3, 52, 18, dk); R(c, 7, 4, 50, 16, mid);
    R(c, 7, 4, 50, 1, lt); R(c, 7, 4, 1, 16, lt);
    ctext(c, 'EXIT', 32, 5, '#ffffff', 2, 0, dk);
    R(c, 9, 2, 2, 1, '#8a9099'); R(c, 53, 2, 2, 1, '#8a9099');
    // the door
    R(c, 10, 24, 44, 40, '#1b1d21'); R(c, 11, 25, 42, 39, '#7b818a'); R(c, 11, 25, 42, 1, '#a9b0b8');
    R(c, 14, 28, 36, 36, '#5a6069'); R(c, 31, 28, 2, 36, '#2a2d32');
    vgrad(c, 14, 28, 36, 14, [[0, rgba(rgbHex(mid), 0.35)], [1, rgba(rgbHex(mid), 0)]]);
    for (const x of [17, 35]) { R(c, x, 31, 11, 9, '#2a2e34'); vgrad(c, x + 1, 32, 9, 7, [[0, '#3c5a74'], [1, '#121d28']]); line(c, x + 2, 37, x + 5, 33, 'rgba(255,255,255,0.3)'); }
    R(c, 15, 45, 15, 3, '#c9ced4'); R(c, 15, 47, 15, 1, '#3a3e44'); R(c, 34, 45, 15, 3, '#c9ced4'); R(c, 34, 47, 15, 1, '#3a3e44');
    R(c, 14, 58, 36, 6, '#4a4f56');
    if (locked) {
      for (const y of [36, 51]) {
        R(c, 9, y, 46, 5, '#5a0d0b'); R(c, 10, y, 44, 4, '#d22a22'); R(c, 10, y, 44, 1, '#ff7a6a');
        rivet(c, 11, y + 1); rivet(c, 51, y + 1);
      }
      // padlock
      c.fillStyle = '#20232a'; for (let a = 0; a <= 20; a++) { const t = Math.PI + a / 20 * Math.PI; c.fillRect(Math.round(32 + Math.cos(t) * 5) - 1, Math.round(44 + Math.sin(t) * 5), 3, 2); }
      c.fillStyle = '#b8bec6'; for (let a = 0; a <= 20; a++) { const t = Math.PI + a / 20 * Math.PI; c.fillRect(Math.round(32 + Math.cos(t) * 5), Math.round(44 + Math.sin(t) * 5), 1, 1); }
      R(c, 25, 43, 15, 12, '#3a2a08'); R(c, 26, 44, 13, 10, '#e8b622'); R(c, 26, 44, 13, 2, '#ffe27a'); R(c, 26, 52, 13, 2, '#a87c10');
      R(c, 31, 47, 3, 3, '#3a2a08'); R(c, 32, 50, 1, 2, '#3a2a08');
    }
  }
  tex('exit', { grain: 0.04 }, (c, r) => exitDoor(c, r, false));
  tex('exit_locked', { grain: 0.04 }, (c, r) => exitDoor(c, r, true));

  // ---- Basic walls ---------------------------------------------------------------------------------------
  tex('brick', { grain: 0.05, blot: 4, blotAmp: 0.2 }, (c, r) => {
    blocks(c, r, 0, N, 16, 8, { cols: brickCols, mortar: '#4e4840', offset: 0.5, chips: 0.5 });
    streaks(c, r, 5, '#1e1a16', 0, N, 0.14);
  });
  tex('brick_red', { grain: 0.05, blot: 4, blotAmp: 0.2 }, (c, r) => {
    blocks(c, r, 0, N, 16, 8, { cols: redBrick, mortar: '#4a3a33', offset: 0.5, chips: 0.5 });
    streaks(c, r, 5, '#1e1410', 0, N, 0.14);
  });
  tex('concrete', { grain: 0.06, blot: 4, blotAmp: 0.22 }, (c, r) => {
    vgrad(c, 0, 0, N, N, [[0, '#85878a'], [1, '#727477']]);
    R(c, 0, 0, 1, N, '#4c4e51'); R(c, 1, 0, 1, N, '#9a9c9f');
    R(c, 0, 31, N, 1, '#4c4e51'); R(c, 0, 32, N, 1, '#9a9c9f');
    for (const y of [14, 47]) for (const x of [9, 25, 41, 57]) {
      disc(c, x + 0.5, y + 0.5, 1.6, '#3c3e40'); P(c, x, y + 2, '#a3a5a8');
      c.fillStyle = 'rgba(40,36,30,0.12)'; c.fillRect(x, y + 2, 1, 10 + Math.floor(r() * 10));
    }
    streaks(c, r, 6, '#2c2820', 0, N, 0.12);
    speckle(c, r, 40, ['#5f6164', '#939598']);
  });
  tex('concrete_dark', { grain: 0.07, blot: 3, blotAmp: 0.25 }, (c, r) => {
    vgrad(c, 0, 0, N, N, [[0, '#55585c'], [1, '#45484c']]);
    R(c, 0, 0, 1, N, '#2e3033'); R(c, 1, 0, 1, N, '#64676b');
    R(c, 0, 31, N, 1, '#2e3033'); R(c, 0, 32, N, 1, '#64676b');
    for (const y of [14, 47]) for (const x of [9, 41]) { disc(c, x + 0.5, y + 0.5, 1.6, '#25272a'); P(c, x, y + 2, '#6c6f73'); }
    const pts = [[38, 0], [36, 6], [39, 11], [35, 18], [37, 24], [33, 31]];
    for (let i = 1; i < pts.length; i++) line(c, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], '#222427');
    line(c, 37, 24, 42, 28, '#222427');
    streaks(c, r, 9, '#141a12', 0, N, 0.2);
    vgrad(c, 0, 50, N, 14, [[0, 'rgba(30,40,24,0)'], [1, 'rgba(30,40,24,0.45)']]);
    speckle(c, r, 40, ['#3a3d40', '#686b6f']);
  });
  tex('metal', { grain: 0.04, blot: 4, blotAmp: 0.14 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { cols: ['#6c737a', '#666d74', '#71787f'], mortar: '#2a2e33', vary: 0.06, lt: 0.25, dk: 0.3, side: 0.25 });
    for (const px0 of [0, 32]) for (const py of [0, 32]) {
      for (let i = 4; i < 30; i += 8) { rivet(c, px0 + i, py + 3); rivet(c, px0 + i, py + 27); }
      rivet(c, px0 + 3, py + 15); rivet(c, px0 + 27, py + 15);
    }
    line(c, 10, 40, 22, 46, 'rgba(255,255,255,0.12)'); line(c, 40, 10, 52, 13, 'rgba(255,255,255,0.12)');
    streaks(c, r, 8, '#7a3c14', 2, N, 0.22);
  });
  tex('wood', { grain: 0.05, blot: 4, blotAmp: 0.12 }, (c, r) => {
    const cols = ['#7a5230', '#6e4a2b', '#86593a', '#634126', '#73502f'];
    for (let k = 0; k < 8; k++) {
      const x = k * 8, base = pickR(r, cols);
      R(c, x, 0, 8, N, base); R(c, x, 0, 1, N, sh(base, 0.15)); R(c, x + 7, 0, 1, N, '#2e1d10');
      for (let g = 0; g < 3; g++) {
        let gx = x + 2 + Math.floor(r() * 4); const ph = r() * 6;
        c.fillStyle = sh(base, -0.22);
        for (let y = 0; y < N; y++) { const xx = gx + Math.round(Math.sin(y / 7 + ph) * 0.8); if (xx < x + 7) c.fillRect(xx, y, 1, 1); }
      }
      const j = 8 + Math.floor(r() * 48); R(c, x, j, 7, 1, '#2e1d10'); R(c, x, j + 1, 7, 1, sh(base, 0.1));
      if (r() < 0.6) { const ky = Math.floor(r() * 56) + 4; oval(c, x + 4, ky, 1.6, 2.4, sh(base, -0.35)); P(c, x + 4, ky, sh(base, -0.5)); }
      P(c, x + 3, 3, '#26231f'); P(c, x + 3, 60, '#26231f');
    }
  });
  tex('tile_white', { grain: 0.03, blot: 3, blotAmp: 0.14 }, (c, r) => {
    blocks(c, r, 0, N, 16, 16, { cols: ['#dfe2dc', '#d6dad3', '#e6e8e2'], mortar: '#8e948d', vary: 0.05, lt: 0.06, dk: 0.12, side: 0.08,
      each: (x, y, w, h) => { if (r() < 0.15) line(c, x + 3, y + 2, x + 9, y + 12, '#9aa097'); } });
    vgrad(c, 0, 44, N, 20, [[0, 'rgba(80,70,40,0)'], [1, 'rgba(80,70,40,0.28)']]);
    streaks(c, r, 4, '#5a4a20', 0, N, 0.1);
  });
  tex('crate_wall', { grain: 0.05, blot: 4, blotAmp: 0.12 }, (c, r) => {
    R(c, 0, 0, N, N, '#1e140a');
    for (const cx of [0, 32]) for (const cy of [0, 32]) {
      const base = sh('#9a6a3a', (r() - 0.5) * 0.2), lt = sh(rgbHex(base), 0.2), dk = sh(rgbHex(base), -0.3);
      R(c, cx + 1, cy + 1, 30, 30, sh(rgbHex(base), -0.12));
      for (let i = 0; i < 3; i++) { R(c, cx + 5, cy + 5 + i * 8, 22, 7, sh(rgbHex(base), -0.08 + r() * 0.06)); R(c, cx + 5, cy + 11 + i * 8, 22, 1, dk); }
      line(c, cx + 6, cy + 26, cx + 26, cy + 6, base, 3); line(c, cx + 6, cy + 25, cx + 25, cy + 6, lt, 1);
      R(c, cx + 1, cy + 1, 30, 4, base); R(c, cx + 1, cy + 27, 30, 4, base); R(c, cx + 1, cy + 1, 4, 30, base); R(c, cx + 27, cy + 1, 4, 30, base);
      R(c, cx + 1, cy + 1, 30, 1, lt); R(c, cx + 1, cy + 1, 1, 30, lt); R(c, cx + 1, cy + 30, 30, 1, dk); R(c, cx + 30, cy + 1, 1, 30, dk);
      R(c, cx + 5, cy + 5, 22, 1, dk); R(c, cx + 5, cy + 26, 22, 1, lt);
      for (const [nx, ny] of [[3, 3], [28, 3], [3, 28], [28, 28]]) P(c, cx + nx, cy + ny, '#2a2420');
    }
  });

  // ---- Hospital ------------------------------------------------------------------------------------------
  function hospLower(c, r, y0 = 40) {       // handrail, pale green tiles and the skirting
    blocks(c, r, y0 + 2, 60, 8, 6, { cols: ['#a6ccb0', '#9ec6a8', '#aed2b6'], mortar: '#7a9c84', vary: 0.05, lt: 0.08, dk: 0.1 });
    R(c, 0, 60, N, 4, '#2f5a4b'); R(c, 0, 60, N, 1, '#4f8270');
    R(c, 0, y0 - 4, N, 3, '#3f8f86'); R(c, 0, y0 - 4, N, 1, '#6cc0b6'); R(c, 0, y0 - 2, N, 1, '#2a6a62');
    R(c, 0, y0 - 1, N, 3, '#c8ccd0'); R(c, 0, y0 - 1, N, 1, '#f0f3f5'); R(c, 0, y0 + 1, N, 1, '#7d8389');
    for (const x of [12, 44]) { R(c, x, y0 + 2, 3, 3, '#8d939a'); P(c, x + 1, y0 + 2, '#c8ccd0'); }
  }
  function hospUpper(c, y1 = 36, col = '#ddd6b8') {
    vgrad(c, 0, 0, N, y1, [[0, sh(col, -0.06)], [1, col]]);
  }
  tex('hosp_wall', { grain: 0.03, blot: 4, blotAmp: 0.12 }, (c, r) => {
    hospUpper(c); hospLower(c, r);
    speckle(c, r, 18, ['#c8c0a0', '#e8e2c8'], 0, 0, N, 34);
    streaks(c, r, 3, '#6a5a30', 0, 34, 0.08);
  });
  tex('hosp_ward', { grain: 0.03, blot: 4, blotAmp: 0.1 }, (c, r) => {
    vgrad(c, 0, 0, N, 40, [[0, '#93aecb'], [1, '#a6bfd8']]);
    R(c, 0, 0, N, 3, '#7891ad');
    R(c, 0, 36, N, 3, '#5a7aa3'); R(c, 0, 36, N, 1, '#8fb0d8');
    vgrad(c, 0, 39, N, 21, [[0, '#7894b8'], [1, '#6a86aa']]);
    for (let x = 0; x < N; x += 16) { R(c, x, 39, 1, 21, '#5d7899'); R(c, x + 1, 39, 1, 21, '#88a3c4'); }
    R(c, 0, 60, N, 4, '#2c3e58'); R(c, 0, 60, N, 1, '#4b6283');
    // bed-head panel: lamp, oxygen outlets, a call button
    R(c, 14, 14, 36, 13, '#d9e2ea'); R(c, 14, 14, 36, 1, '#ffffff'); R(c, 14, 26, 36, 1, '#8b99a8');
    R(c, 17, 17, 10, 4, '#fff6cc'); R(c, 17, 21, 10, 1, '#b9ad80');
    disc(c, 33.5, 20.5, 2.5, '#2e8a4c'); P(c, 33, 19, '#9cf0b4'); disc(c, 40.5, 20.5, 2.5, '#2f6fd8'); P(c, 40, 19, '#a8cfff');
    R(c, 45, 18, 3, 3, '#e0a020'); P(c, 45, 18, '#fff0a0');
  });
  tex('hosp_window', { grain: 0.03 }, (c, r) => {
    hospUpper(c); hospLower(c, r);
    R(c, 7, 4, 50, 30, '#8b9097'); R(c, 8, 5, 48, 28, '#e8ebee');
    vgrad(c, 10, 7, 44, 24, [[0, '#071026'], [0.7, '#14244a'], [1, '#2a2a4a']]);
    for (let i = 0; i < 14; i++) P(c, 10 + Math.floor(r() * 44), 7 + Math.floor(r() * 14), r() < 0.5 ? '#ffffff' : '#9fb0e0');
    disc(c, 45, 13, 4, '#f4f0d0'); disc(c, 47, 12, 3.5, '#0c1730');
    for (let x = 10; x < 54; x += 4) { const hh = 3 + Math.floor(r() * 7); R(c, x, 31 - hh, 4, hh, '#05070d'); if (r() < 0.5) P(c, x + 1, 31 - hh + 2, '#f0b050'); }
    R(c, 31, 5, 2, 28, '#e8ebee'); R(c, 8, 18, 48, 2, '#e8ebee'); R(c, 31, 5, 1, 28, '#ffffff');
    line(c, 13, 16, 18, 8, 'rgba(255,255,255,0.16)', 2); line(c, 36, 30, 44, 21, 'rgba(255,255,255,0.12)', 2);
    R(c, 5, 33, 54, 3, '#f0f1ee'); R(c, 5, 35, 54, 1, '#9a9c98');
  });
  tex('hosp_sign', { grain: 0.03 }, (c, r) => {
    hospUpper(c); hospLower(c, r);
    radial(c, 32, 16, 4, 34, [[0, 'rgba(255,90,80,0.35)'], [1, 'rgba(255,90,80,0)']]);
    R(c, 6, 2, 52, 29, '#2a1214'); R(c, 7, 3, 50, 27, '#d22c2a'); R(c, 7, 3, 50, 2, '#ff6a5e'); R(c, 7, 28, 50, 2, '#8a1414');
    ctext(c, 'ER', 32, 6, '#ffffff', 3, 0, '#7a1010');
    R(c, 9, 0, 1, 2, '#6a7078'); R(c, 54, 0, 1, 2, '#6a7078');
  });
  tex('hosp_curtain', { grain: 0.03 }, (c, r) => {
    R(c, 0, 0, N, N, '#0f1416');
    for (let x = 0; x < N; x++) {
      const f = Math.sin(x / 16 * Math.PI * 2), base = mix('#5e9fa3', '#a9dcda', 0.5 + f * 0.45);
      c.fillStyle = base; c.fillRect(x, 8, 1, 48);
    }
    c.fillStyle = 'rgba(255,255,255,0.10)';
    for (let y = 10; y < 54; y += 6) for (let x = (y / 6 & 1) * 4; x < N; x += 8) c.fillRect(x, y, 2, 2);
    for (let x = 0; x < N; x++) { const f = Math.sin(x / 16 * Math.PI * 2); c.fillStyle = mix('#dfe8ea', '#ffffff', 0.5 + f * 0.4); c.fillRect(x, 3, 1, 6); }
    c.fillStyle = 'rgba(60,80,90,0.35)'; for (let x = 0; x < N; x += 2) c.fillRect(x, 3 + (x & 2 ? 1 : 0), 1, 1);
    R(c, 0, 0, N, 3, '#9aa2aa'); R(c, 0, 0, N, 1, '#d8dde2'); R(c, 0, 2, N, 1, '#5a6068');
    for (let x = 4; x < N; x += 8) { R(c, x, 2, 2, 3, '#e0e4e8'); P(c, x + 1, 4, '#6a7078'); }
    for (let x = 0; x < N; x++) { const f = Math.sin(x / 16 * Math.PI * 2); c.fillStyle = mix('#3f7478', '#76b0b0', 0.5 + f * 0.45); c.fillRect(x, 54, 1, 3); }
    vgrad(c, 0, 57, N, 7, [[0, '#1a2224'], [1, '#2c3436']]);
  });
  tex('hosp_cabinet', { grain: 0.03 }, (c, r) => {
    R(c, 0, 0, N, N, '#283038');
    R(c, 0, 0, 3, N, '#9ba3ab'); R(c, 61, 0, 3, N, '#9ba3ab'); R(c, 0, 0, 1, N, '#d0d6dc'); R(c, 63, 0, 1, N, '#5a6168');
    R(c, 31, 0, 2, N, '#8a929a');
    for (const y of [0, 20, 40]) {
      vgrad(c, 3, y + 2, 58, 16, [[0, '#20272e'], [1, '#36404a']]);
      for (const [x0, x1] of [[4, 30], [34, 60]]) {
        let x = x0;
        while (x < x1 - 3) {
          const k = r(), w = k < 0.5 ? 7 + Math.floor(r() * 5) : 4;
          if (x + w > x1) break;
          if (k < 0.5) {   // a supply box
            const hh = 8 + Math.floor(r() * 7), col = pickR(r, ['#eef0ee', '#e4ecf2', '#f2eee0']), tag = pickR(r, ['#2e9a52', '#2f6fd8', '#e08a20', '#2a9ab8']);
            box(c, x, y + 18 - hh, w, hh, col, '#ffffff', '#8a9098'); R(c, x + 1, y + 18 - hh + 2, w - 2, 2, tag);
          } else {          // a bottle
            const hh = 9 + Math.floor(r() * 4), col = pickR(r, ['#8a5a22', '#3a7ad8', '#e8e8f0', '#5ab060']);
            R(c, x, y + 18 - hh + 3, 4, hh - 3, col); R(c, x + 1, y + 18 - hh, 2, 3, col); R(c, x, y + 18 - hh - 1, 4, 2, '#e8e8e8');
            P(c, x, y + 18 - hh + 4, '#ffffff'); R(c, x, y + 18 - hh + 6, 4, 2, '#f4f4f4');
          }
          x += w + 1;
        }
      }
      R(c, 3, y + 18, 58, 2, '#b9c0c8'); R(c, 3, y + 18, 58, 1, '#e8ecf0'); R(c, 3, y + 19, 58, 1, '#6a727a');
    }
    R(c, 3, 60, 58, 4, '#1a1f24');
  });

  // ---- City outdoors -------------------------------------------------------------------------------------
  function cityWindow(c, r, x, y, w, h, lit, frame = '#d8d0bc') {
    R(c, x - 1, y - 1, w + 2, h + 2, '#1c1a18');
    if (lit) {
      vgrad(c, x, y, w, h, [[0, '#ffe7a0'], [1, '#e0953e']]);
      R(c, x, y, w, 2, '#fff6d0');
      R(c, x, y, 3, h, pickR(r, ['#b8462e', '#2e6ab8', '#4a9a52'])); R(c, x + w - 3, y, 3, h, pickR(r, ['#b8462e', '#2e6ab8', '#4a9a52']));
      R(c, x + 4, y + h - 5, w - 8, 5, 'rgba(70,40,20,0.5)');
    } else {
      vgrad(c, x, y, w, h, [[0, '#2a3c56'], [1, '#101826']]);
      line(c, x + 2, y + h - 3, x + Math.min(w - 2, 8), y + 2, 'rgba(255,255,255,0.18)', 1);
      if (r() < 0.5) { line(c, x + w - 3, y + 2, x + w - 7, y + 8, '#8090a8'); line(c, x + w - 5, y + 5, x + w - 2, y + 9, '#8090a8'); }
    }
    R(c, x + (w >> 1) - 1, y, 2, h, frame); R(c, x, y + (h >> 1) - 1, w, 2, frame);
    R(c, x - 2, y - 3, w + 4, 2, sh(frame, -0.1)); R(c, x - 2, y + h + 1, w + 4, 3, frame); R(c, x - 2, y + h + 3, w + 4, 1, '#3a342c');
  }
  tex('facade_brick', { grain: 0.05, blot: 4, blotAmp: 0.18 }, (c, r) => {
    blocks(c, r, 0, 54, 8, 4, { cols: redBrick, mortar: '#5a4038', offset: 0.5, vary: 0.18, lt: 0.1, dk: 0 });
    cityWindow(c, r, 6, 10, 20, 28, true); cityWindow(c, r, 38, 10, 20, 28, false);
    R(c, 0, 54, N, 10, '#7d776c'); R(c, 0, 54, N, 1, '#a39d90'); R(c, 0, 63, N, 1, '#3e3a34');
    for (let x = 0; x < N; x += 16) R(c, x, 55, 1, 8, '#5a554c');
    streaks(c, r, 6, '#1a1410', 0, N, 0.16);
  });
  tex('facade_stone', { grain: 0.05, blot: 4, blotAmp: 0.15 }, (c, r) => {
    blocks(c, r, 6, N, 32, 12, { cols: ['#b4a88e', '#aa9e84', '#bcb096'], mortar: '#7a6e58', offset: 0.5, vary: 0.08, chips: 0.6 });
    R(c, 0, 0, N, 6, '#c8bca2'); R(c, 0, 5, N, 1, '#6a604c');
    for (let x = 1; x < N; x += 4) R(c, x, 1, 2, 3, '#a89c80');
    // tall arched window
    const x = 20, w = 24;
    R(c, x - 3, 12, w + 6, 42, '#d8ccb2'); disc(c, 32, 22, 15, '#d8ccb2');
    R(c, x - 1, 22, w + 2, 30, '#1c1a18'); disc(c, 32, 22, 13, '#1c1a18');
    c.save(); c.beginPath(); c.rect(x, 9, w, 42); c.clip();
    disc(c, 32, 22, 12, '#ffd98a'); vgrad(c, x, 22, w, 29, [[0, '#ffd98a'], [1, '#d88a38']]);
    R(c, x, 26, 4, 25, '#7a2e3a'); R(c, x + w - 4, 26, 4, 25, '#7a2e3a');
    R(c, 26, 40, 12, 11, 'rgba(60,30,10,0.45)');
    c.restore();
    R(c, 31, 10, 2, 41, '#d8ccb2'); R(c, x, 30, w, 2, '#d8ccb2');
    R(c, x - 4, 51, w + 8, 3, '#e0d4ba'); R(c, x - 4, 54, w + 8, 1, '#5a5040');
    R(c, 30, 8, 4, 4, '#e8dcc2'); R(c, 30, 11, 4, 1, '#7a6e58');
    streaks(c, r, 6, '#2a2418', 6, N, 0.14);
  });
  tex('facade_glass', { grain: 0.03 }, (c, r) => {
    R(c, 0, 0, N, N, '#262c33');
    for (let ry = 0; ry < 4; ry++) {
      R(c, 0, ry * 16 + 12, N, 4, '#3c434c'); R(c, 0, ry * 16 + 12, N, 1, '#5a626c');
      for (let cx = 0; cx < 4; cx++) {
        const x = cx * 16 + 1, y = ry * 16, lit = r() < 0.28;
        if (lit) {
          vgrad(c, x, y, 14, 12, [[0, '#f2ecb8'], [1, '#c8b46a']]); R(c, x, y, 14, 1, '#ffffff');
          R(c, x + 2 + Math.floor(r() * 6), y + 8, 5, 4, 'rgba(60,50,30,0.55)');
        } else vgrad(c, x, y, 14, 12, [[0, '#4a7a9c'], [1, '#1a3048']]);
      }
    }
    for (let x = 0; x < N; x += 16) { R(c, x, 0, 1, N, '#1a1e23'); R(c, x + 15, 0, 1, N, '#4c545e'); }
    c.fillStyle = 'rgba(255,255,255,0.13)';
    wrapX(c, () => { poly(c, [20, 0, 34, 0, 0, 34, 0, 20]); poly(c, [64, 6, 70, 6, 12, 64, 6, 64]); });
  });
  function awning(c, y, a, b, h = 10) {
    for (let k = 0; k < 8; k++) R(c, k * 8, y, 8, h, k & 1 ? b : a);
    R(c, 0, y, N, 2, 'rgba(0,0,0,0.25)');
    for (let k = 0; k < 8; k++) disc(c, k * 8 + 4, y + h - 1, 4, k & 1 ? b : a);
    for (let k = 0; k < 8; k++) { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(k * 8, y + h - 2, 8, 1); }
  }
  function shopGlass(c, x, y, w, h, top = '#2a4a52', bot = '#0e1a1e') {
    vgrad(c, x, y, w, h, [[0, top], [1, bot]]);
  }
  function glassShine(c, y0, y1) {
    c.save(); c.beginPath(); c.rect(0, y0, N, y1 - y0); c.clip();
    c.fillStyle = 'rgba(255,255,255,0.14)';
    wrapX(c, () => { poly(c, [10, y0, 22, y0, 2, y1, -10, y1]); poly(c, [40, y0, 44, y0, 24, y1, 20, y1]); });
    c.restore();
  }
  tex('shop_front', { grain: 0.04 }, (c, r) => {
    R(c, 0, 0, N, 13, '#2a1a12'); R(c, 3, 1, 58, 11, '#a8231e'); R(c, 3, 1, 58, 1, '#e05a48');
    ctext(c, 'PIZZA', 32, 3, '#ffd23a', 1, 1, '#4a0c08');
    awning(c, 13, '#d83a2e', '#f2ede2');
    shopGlass(c, 2, 25, 60, 29, '#5a4030', '#1e140e');
    R(c, 4, 44, 56, 10, '#8a5a32'); R(c, 4, 44, 56, 1, '#c08850');
    // a big pizza on a stand and a menu
    disc(c, 22, 37, 9, '#c8852e'); disc(c, 22, 37, 7.5, '#f0c040');
    for (const [dx, dy] of [[-3, -3], [3, -2], [0, 2], [-4, 3], [4, 4], [1, -5]]) disc(c, 22 + dx, 37 + dy, 1.4, '#c0281e');
    line(c, 22, 37, 22, 29, '#b87a2a'); line(c, 22, 37, 29, 41, '#b87a2a');
    R(c, 38, 28, 18, 14, '#1a1a1a'); R(c, 39, 29, 16, 12, '#2e3a2e');
    for (let i = 0; i < 4; i++) { R(c, 41, 31 + i * 3, 7 + Math.floor(r() * 4), 1, '#e8e8d0'); R(c, 51, 31 + i * 3, 2, 1, '#ffd23a'); }
    glassShine(c, 25, 54);
    R(c, 0, 23, N, 2, '#3a3a3a'); R(c, 0, 23, 2, 31, '#2a2a2a'); R(c, 62, 23, 2, 31, '#2a2a2a'); R(c, 31, 25, 2, 29, '#2a2a2a');
    R(c, 0, 54, N, 10, '#5a5450'); R(c, 0, 54, N, 1, '#8a8480'); R(c, 0, 63, N, 1, '#2a2622');
  });
  tex('shop_front2', { grain: 0.04 }, (c, r) => {
    R(c, 0, 0, N, 13, '#14281e'); R(c, 3, 1, 58, 11, '#e8dcc0'); R(c, 3, 1, 58, 1, '#ffffff');
    ctext(c, 'CAFE', 32, 3, '#1f6a3c', 1, 1, '#a89870');
    awning(c, 13, '#2a8a4a', '#f2ede2');
    shopGlass(c, 2, 25, 60, 29, '#6a5038', '#21160e');
    R(c, 4, 45, 56, 9, '#e8e0d0'); R(c, 4, 45, 56, 1, '#ffffff'); R(c, 4, 53, 56, 1, '#8a8070');
    // cakes and cups on the counter
    const cake = (x, col) => { R(c, x, 39, 9, 6, col); R(c, x, 38, 9, 2, '#fff4f0'); disc(c, x + 4.5, 37, 1.5, '#e0282e'); R(c, x - 1, 45, 11, 1, '#c8c8c8'); };
    cake(7, '#d88aa8'); cake(21, '#8a4a2a');
    for (const x of [38, 46, 54]) { R(c, x, 40, 6, 5, '#ffffff'); R(c, x + 6, 41, 2, 2, '#ffffff'); R(c, x, 40, 6, 1, '#5a3418'); P(c, x + 2, 37, 'rgba(255,255,255,0.5)'); P(c, x + 3, 35, 'rgba(255,255,255,0.5)'); }
    R(c, 6, 27, 52, 4, '#3a2a1e'); for (let x = 8; x < 56; x += 6) disc(c, x + 2, 30, 2, '#ffd88a');
    glassShine(c, 25, 54);
    R(c, 0, 23, N, 2, '#2e2a26'); R(c, 0, 23, 2, 31, '#2a2622'); R(c, 62, 23, 2, 31, '#2a2622'); R(c, 31, 25, 2, 20, '#2a2622');
    R(c, 0, 54, N, 10, '#3e4a44'); R(c, 0, 54, N, 1, '#6a7a72'); R(c, 0, 63, N, 1, '#1a201c');
  });
  tex('fence', { grain: 0.04 }, (c, r) => {
    vgrad(c, 0, 0, N, N, [[0, '#0b0f1a'], [0.6, '#161b28'], [1, '#202430']]);
    // dark buildings behind
    const hs = wrapNoise1(r, 8, 1);
    for (let k = 0; k < 8; k++) { const hh = 22 + Math.floor(hs[k] * 30); R(c, k * 8, 60 - hh, 8, hh, '#080a10'); if (r() < 0.6) P(c, k * 8 + 2 + Math.floor(r() * 4), 60 - hh + 4 + Math.floor(r() * 8), '#e0a040'); }
    R(c, 0, 58, N, 6, '#26292e'); R(c, 0, 58, N, 1, '#3a3e44');
    // chain-link mesh
    for (let y = 9; y < 59; y++) for (let x = 0; x < N; x++) {
      const a = ((x + y) & 7) === 0, b = ((x - y) & 7) === 0;
      if (a || b) P(c, x, y, a && b ? '#c4cad0' : (a ? '#8a9096' : '#6a7076'));
    }
    R(c, 0, 6, N, 3, '#a2a8ae'); R(c, 0, 6, N, 1, '#dce0e4'); R(c, 0, 8, N, 1, '#4a4e54');
    R(c, 0, 56, N, 2, '#7a8086');
    // post on the tile edge
    for (const x of [-2, 62]) { R(c, x, 3, 4, 56, '#7c8288'); R(c, x + 1, 3, 1, 56, '#c8ced4'); R(c, x + 3, 3, 1, 56, '#3a3e44'); R(c, x - 1, 2, 6, 2, '#5a6066'); }
    // barbed wire
    for (const y of [1, 4]) for (let x = 0; x < N; x++) P(c, x, y + ((x >> 2) & 1), '#7a8088');
    for (let x = 3; x < N; x += 8) { P(c, x, 0, '#9aa0a8'); P(c, x + 1, 2, '#9aa0a8'); P(c, x - 1, 2, '#9aa0a8'); }
  });
  tex('graffiti', { grain: 0.05, blot: 4, blotAmp: 0.15 }, (c, r) => {
    blocks(c, r, 0, N, 16, 8, { cols: ['#8a7e70', '#827668', '#928676'], mortar: '#5a5248', offset: 0.5, chips: 0.4 });
    const drip = (x, y, col, n) => { for (let i = 0; i < n; i++) { const dx = x + Math.floor(r() * 10) - 5; R(c, dx, y, 1, 3 + Math.floor(r() * 8), col); } };
    // a swoosh behind everything
    c.lineWidth = 4; c.strokeStyle = '#3ad0e8'; c.beginPath(); c.moveTo(4, 50); c.quadraticCurveTo(30, 62, 60, 44); c.stroke();
    c.lineWidth = 1.2; c.strokeStyle = '#1a5a7a'; c.beginPath(); c.moveTo(4, 47); c.quadraticCurveTo(30, 59, 60, 41); c.stroke();
    // star
    star(c, 18, 22, 14, 6, 5, '#a0186a'); star(c, 18, 22, 12, 5, 5, '#ffd23a'); star(c, 17, 21, 6, 2.5, 5, '#fff4a8');
    drip(18, 32, '#ffd23a', 3);
    // smiley
    disc(c, 46, 34, 12, '#1a5a2a'); disc(c, 46, 34, 11, '#4ae07a');
    R(c, 41, 28, 3, 5, '#14301a'); R(c, 48, 28, 3, 5, '#14301a');
    c.fillStyle = '#14301a'; for (let a = 0.2; a < Math.PI - 0.2; a += 0.12) c.fillRect(Math.round(46 + Math.cos(a) * 7), Math.round(36 + Math.sin(a) * 5), 2, 2);
    drip(46, 45, '#4ae07a', 3);
    // heart
    c.fillStyle = '#8a1450'; heartPath(c, 13, 43, 13); c.fill();
    c.fillStyle = '#ff5ab0'; heartPath(c, 13, 44, 11); c.fill(); P(c, 10, 47, '#ffd0e8'); P(c, 11, 46, '#ffd0e8');
    drip(13, 55, '#ff5ab0', 2);
    speckle(c, r, 30, ['#ffd23a', '#4ae07a', '#ff5ab0', '#3ad0e8'], 2, 4, 60, 56);
  });
  tex('store_shelves', { grain: 0.03 }, (c, r) => {
    R(c, 0, 0, N, N, '#2c2a28');
    const shelfY = [14, 30, 46, 62];
    for (const sy of shelfY) {
      vgrad(c, 0, sy - 14, N, 14, [[0, '#1e1c1a'], [1, '#3a3632']]);
      for (const [x0, x1] of [[3, 31], [34, 62]]) {
        let x = x0;
        while (x < x1) {
          const k = r(); let w;
          const col = pickR(r, ['#e8452e', '#f0c02a', '#2e7ad8', '#3ab05a', '#e87ab0', '#f08a2a', '#8a4ad0', '#e8e8e0']);
          if (k < 0.4) { w = 5; if (x + w > x1) break; R(c, x, sy - 8, w, 8, col); R(c, x, sy - 8, w, 1, '#d8dce0'); R(c, x, sy - 5, w, 2, '#ffffff'); }
          else if (k < 0.75) { w = 7 + Math.floor(r() * 3); if (x + w > x1) break; const hh = 10 + Math.floor(r() * 3); box(c, x, sy - hh, w, hh, col, sh(col, 0.25), sh(col, -0.3)); R(c, x + 1, sy - hh + 3, w - 2, 3, '#ffffff'); disc(c, x + w / 2, sy - hh + 8, 1.5, sh(col, -0.4)); }
          else { w = 4; if (x + w > x1) break; const hh = 11 + Math.floor(r() * 2); R(c, x, sy - hh + 4, 4, hh - 4, col); R(c, x + 1, sy - hh, 2, 4, col); R(c, x + 1, sy - hh - 1, 2, 1, '#202020'); P(c, x, sy - hh + 5, '#ffffff'); }
          x += w + 1;
        }
      }
      R(c, 0, sy, N, 2, '#b8bec4'); R(c, 0, sy, N, 1, '#e4e8ec');
      for (let x = 5; x < N; x += 12) R(c, x, sy, 4, 2, '#f8f0a0');
    }
    R(c, 0, 0, 2, N, '#8a9096'); R(c, 62, 0, 2, N, '#6a7076'); R(c, 31, 0, 3, N, '#7a8086'); R(c, 32, 0, 1, N, '#a8aeb4');
    R(c, 0, 0, N, 1, '#4a4846');
  });

  // ---- Subway --------------------------------------------------------------------------------------------
  function subwayTiles(c, r, band = '#1f6b4a') {
    blocks(c, r, 0, 58, 8, 4, { cols: ['#e2e2d8', '#dadad0', '#e8e8de'], mortar: '#9a9a90', offset: 0.5, vary: 0.06, lt: 0.06, dk: 0.08 });
    R(c, 0, 22, N, 8, band); R(c, 0, 22, N, 1, sh(band, 0.4)); R(c, 0, 29, N, 1, sh(band, -0.4));
    for (let x = 0; x < N; x += 8) R(c, x, 23, 1, 6, sh(band, -0.25));
    R(c, 0, 33, N, 2, band);
    vgrad(c, 0, 38, N, 20, [[0, 'rgba(90,70,40,0)'], [1, 'rgba(90,70,40,0.35)']]);
    R(c, 0, 58, N, 6, '#3a3e3a'); R(c, 0, 58, N, 1, '#5a605a');
    streaks(c, r, 5, '#4a3a20', 0, 58, 0.1);
  }
  tex('subway_tile', { grain: 0.03, blot: 4, blotAmp: 0.12 }, (c, r) => subwayTiles(c, r));
  tex('subway_sign', { grain: 0.03, blot: 4, blotAmp: 0.1 }, (c, r) => {
    subwayTiles(c, r);
    R(c, 2, 15, 60, 19, '#08090a'); R(c, 3, 16, 58, 17, '#16181b'); R(c, 4, 17, 56, 1, '#e8e8e8'); R(c, 4, 31, 56, 1, '#e8e8e8');
    ctext(c, 'MAPLE ST', 32, 21, '#ffffff', 1, 1);
    P(c, 4, 16, '#8a9098'); P(c, 59, 16, '#8a9098'); P(c, 4, 32, '#8a9098'); P(c, 59, 32, '#8a9098');
  });
  tex('subway_ad', { grain: 0.03, blot: 4, blotAmp: 0.1 }, (c, r) => {
    subwayTiles(c, r, '#7a2a3a');
    R(c, 4, 4, 56, 46, '#2a2e33'); R(c, 5, 5, 54, 44, '#5a6068'); R(c, 6, 6, 52, 42, '#1c1f23');
    vgrad(c, 7, 7, 50, 24, [[0, '#2f8ff0'], [1, '#a8e4ff']]);
    disc(c, 45, 17, 5, '#ffe14a'); disc(c, 45, 17, 3.5, '#fff6b0');
    c.fillStyle = '#ffe14a'; for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; c.fillRect(Math.round(45 + Math.cos(t) * 7.5), Math.round(17 + Math.sin(t) * 7.5), 1, 1); }
    vgrad(c, 7, 31, 50, 6, [[0, '#1a6fc0'], [1, '#2a9ae0']]);
    for (let x = 8; x < 56; x += 5) P(c, x + ((x / 5) & 1), 33, '#e8f8ff');
    vgrad(c, 7, 37, 50, 11, [[0, '#f6dc94'], [1, '#e2b862']]);
    // palm tree
    c.lineWidth = 2; c.strokeStyle = '#7a4a22'; c.beginPath(); c.moveTo(15, 44); c.quadraticCurveTo(13, 30, 18, 20); c.stroke();
    for (const [dx, dy] of [[-8, 2], [8, 3], [-5, -4], [6, -3], [0, 5]]) { c.strokeStyle = '#2e9a3a'; c.lineWidth = 2; c.beginPath(); c.moveTo(18, 20); c.quadraticCurveTo(18 + dx * 0.6, 20 + dy - 3, 18 + dx, 20 + dy + 2); c.stroke(); }
    // beach ball
    disc(c, 38, 42, 3.5, '#ffffff'); R(c, 35, 41, 7, 2, '#e8302a'); R(c, 37, 39, 2, 7, '#2a6ae0');
    ctext(c, 'SUMMER', 32, 9, '#ffffff', 1, 0, '#1a4a8a');
    // a torn corner
    poly(c, [52, 48, 58, 48, 58, 42], '#e8e4d8'); poly(c, [52, 48, 58, 42, 54, 44], '#b8b4a8');
  });
  function trainBody(c) {
    vgrad(c, 0, 0, N, N, [[0, '#a8afb6'], [0.5, '#c0c6cc'], [1, '#8e959c']]);
    vgrad(c, 0, 0, N, 5, [[0, '#3a3e44'], [1, '#7a8088']]);
    for (let x = 0; x < N; x += 4) { R(c, x, 41, 1, 14, '#7a8188'); R(c, x + 1, 41, 1, 14, '#d4dade'); }
    R(c, 0, 34, N, 5, '#e8732a'); R(c, 0, 34, N, 1, '#ffb070'); R(c, 0, 38, N, 1, '#8a3a10');
    R(c, 0, 40, N, 1, '#5a6068');
    vgrad(c, 0, 55, N, 9, [[0, '#2a2c30'], [1, '#141518']]);
  }
  function trainWindow(c, x, y, w, h) {
    R(c, x - 1, y - 1, w + 2, h + 2, '#16181b');
    vgrad(c, x, y, w, h, [[0, '#fff2b8'], [1, '#d8c078']]);
    R(c, x, y, w, 3, '#e8d4a0'); R(c, x + 2, y + 1, w - 4, 1, '#c84a3a');
    R(c, x, y + 4, w, 1, '#8a8a80');
    R(c, x + (w >> 1), y + 4, 1, h - 4, '#d0d4d8');
    R(c, x, y + h - 7, w, 7, '#2f5aa8'); R(c, x, y + h - 7, w, 1, '#5a84d0');
    line(c, x + 2, y + h - 2, x + 8, y + 2, 'rgba(255,255,255,0.25)', 2);
    P(c, x - 1, y - 1, '#5a6068'); P(c, x + w, y - 1, '#5a6068');
  }
  tex('train', { grain: 0.03 }, (c, r) => {
    trainBody(c);
    trainWindow(c, 5, 9, 22, 21); trainWindow(c, 37, 9, 22, 21);
    ptext(c, '3047', 39, 45, '#3a3e44');
    for (const x of [16, 48]) { disc(c, x, 64, 7, '#0e0f11'); disc(c, x, 64, 3, '#4a4e54'); }
  });
  tex('train_door', { grain: 0.03 }, (c, r) => {
    trainBody(c);
    R(c, 5, 5, 54, 52, '#1a1c1f');
    for (const x of [6, 33]) {
      vgrad(c, x, 6, 25, 50, [[0, '#b8bfc6'], [1, '#9aa1a8']]);
      R(c, x, 34, 25, 5, '#e8732a'); R(c, x, 34, 25, 1, '#ffb070');
      trainWindow(c, x + 4, 10, 17, 21);
      R(c, x, 6, 25, 1, '#e0e4e8');
    }
    R(c, 31, 6, 2, 50, '#0c0d0f');
    R(c, 5, 56, 54, 3, '#3a3e44'); stripes(c, 5, 59, 54, 3, '#f0c020', '#1a1a1a', 6);
    R(c, 28, 1, 8, 3, '#2a2c30'); R(c, 29, 2, 6, 1, '#ffa020');
  });
  function tunnelStones(c, r) {
    R(c, 0, 0, N, N, '#1a1816');
    let y = 0;
    while (y < N) {
      const hh = Math.min(N - y, 8 + Math.floor(r() * 5));
      let x = Math.floor(r() * 16);
      const start = x;
      while (x < start + N) {
        let w = 10 + Math.floor(r() * 12);
        if (x + w > start + N - 6) w = start + N - x;
        const col = sh(pickR(r, ['#4a463f', '#433f38', '#524c44', '#3c3832']), (r() - 0.5) * 0.2);
        const xx = x % N;
        const draw = () => { R(c, xx, y, w - 1, hh - 1, col); R(c, xx, y, w - 1, 1, sh(rgbHex(col), 0.18)); R(c, xx, y + hh - 2, w - 1, 1, sh(rgbHex(col), -0.25)); };
        draw(); if (xx + w > N) { c.save(); c.translate(-N, 0); draw(); c.restore(); }
        x += w;
      }
      y += hh;
    }
    vgrad(c, 0, 0, N, 26, [[0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']]);
    streaks(c, r, 8, '#0a1410', 10, N, 0.25);
    // cables with brackets
    for (const [y0, col] of [[16, '#111214'], [19, '#1a1410']]) { R(c, 0, y0, N, 2, col); R(c, 0, y0, N, 1, '#3a3a3a'); }
    for (let x = 6; x < N; x += 16) { R(c, x, 15, 2, 7, '#6a6a62'); P(c, x, 15, '#9a9a90'); }
  }
  tex('tunnel', { grain: 0.06, blot: 4, blotAmp: 0.2 }, (c, r) => tunnelStones(c, r));
  tex('tunnel_light', { grain: 0.05 }, (c, r) => {
    tunnelStones(c, r);
    radial(c, 32, 36, 2, 30, [[0, 'rgba(255,214,130,0.75)'], [0.4, 'rgba(255,180,90,0.3)'], [1, 'rgba(255,180,90,0)']]);
    R(c, 31, 21, 2, 7, '#2a2a28');
    R(c, 25, 27, 14, 4, '#3a3c40'); R(c, 25, 27, 14, 1, '#6a6e74');
    oval(c, 32, 37, 6, 7, '#ffd060'); oval(c, 32, 36, 4, 5, '#fff6c8'); disc(c, 31, 34, 1.5, '#ffffff');
    c.fillStyle = '#1e1e1e';
    for (const x of [27, 32, 37]) c.fillRect(x, 30, 1, 14);
    R(c, 26, 33, 13, 1, '#1e1e1e'); R(c, 26, 39, 13, 1, '#1e1e1e'); R(c, 28, 43, 9, 2, '#2a2a2a');
  });

  // ---- Shopping mall --------------------------------------------------------------------------------------
  tex('mall_wall', { grain: 0.025, blot: 4, blotAmp: 0.1 }, (c, r) => {
    vgrad(c, 0, 0, N, 40, [[0, '#efe4cc'], [1, '#e2d4b6']]);
    for (const x of [0, 32]) { R(c, x, 0, 1, 40, '#c4b494'); R(c, x + 1, 0, 1, 40, '#fff8e8'); }
    for (let x = 4; x < N; x += 32) { R(c, x + 4, 8, 16, 22, 'rgba(255,255,255,0.12)'); R(c, x + 4, 8, 16, 1, '#c8b898'); R(c, x + 4, 29, 16, 1, '#fff8e8'); }
    R(c, 0, 38, N, 6, '#2f8f8a'); R(c, 0, 38, N, 1, '#e0b85a'); R(c, 0, 43, N, 1, '#a07a2a'); R(c, 0, 39, N, 1, '#5ab8b2');
    for (let x = 0; x < N; x += 8) { poly(c, [x + 4, 39, x + 7, 41, x + 4, 43, x + 1, 41], '#e0b85a'); }
    vgrad(c, 0, 44, N, 15, [[0, '#cbb894'], [1, '#bba682']]);
    R(c, 0, 59, N, 5, '#5a4430'); R(c, 0, 59, N, 1, '#8a6a48');
  });
  function storeFront(c, r, sign, signBg, signFg, scale, draw) {
    R(c, 0, 0, N, 18, '#3a3634'); R(c, 2, 1, 60, 16, signBg); R(c, 2, 1, 60, 1, sh(signBg, 0.35)); R(c, 2, 16, 60, 1, sh(signBg, -0.4));
    ctext(c, sign, 32, scale === 2 ? 2 : 5, signFg, scale, scale === 2 ? 0 : 1, sh(signBg, -0.55));
    R(c, 0, 18, N, 2, '#c8ccd0'); R(c, 0, 18, N, 1, '#f0f2f4');
    vgrad(c, 2, 20, 60, 36, [[0, '#fff4dc'], [1, '#d8c8a8']]);
    draw();
    glassShine(c, 20, 56);
    R(c, 0, 20, 2, 36, '#a8aeb4'); R(c, 62, 20, 2, 36, '#a8aeb4'); R(c, 0, 20, 1, 36, '#e0e4e8');
    R(c, 0, 56, N, 8, '#9aa0a6'); R(c, 0, 56, N, 1, '#e0e4e8'); R(c, 0, 63, N, 1, '#4a4e54');
  }
  tex('store_clothes', { grain: 0.03 }, (c, r) => storeFront(c, r, 'CLOTHES', '#5a2a6a', '#ffb0e0', 1, () => {
    R(c, 4, 24, 56, 1, '#9aa0a8'); R(c, 4, 23, 56, 1, '#e0e4e8');
    let x = 6;
    for (const col of ['#e84a5a', '#3a8ae8', '#f0c03a', '#4ab86a', '#e87ab8', '#8a5ad8']) {
      R(c, x + 3, 25, 1, 2, '#6a6e74');
      poly(c, [x, 28, x + 3, 27, x + 4, 27, x + 7, 28, x + 8, 31, x + 6, 31, x + 6, 39, x + 1, 39, x + 1, 31, -1 + x, 31], col);
      R(c, x + 1, 28, 6, 1, sh(col, 0.3)); R(c, x + 3, 28, 2, 1, sh(col, -0.3));
      x += 9;
    }
    for (const [xx, col] of [[8, '#3a5ab8'], [22, '#e8e0d0'], [40, '#c84a3a'], [52, '#2a2a3a']]) for (let k = 0; k < 3; k++) { R(c, xx, 52 - k * 3, 9, 3, sh(col, k * 0.08)); R(c, xx, 52 - k * 3, 9, 1, sh(col, 0.3)); }
    R(c, 4, 55, 56, 1, '#8a7a60');
  }));
  tex('store_toys', { grain: 0.03 }, (c, r) => storeFront(c, r, '', '#f0c020', '#e8302a', 2, () => {
    [['T', '#2a6ae0'], ['O', '#e8302a'], ['Y', '#2a9a3a'], ['S', '#d8287a']].forEach(([ch, col], i) => { ptext(c, ch, 9 + i * 12, 2, col, 2); });
    R(c, 4, 47, 56, 9, '#e8302a'); R(c, 4, 47, 56, 1, '#ff8a7a');
    // teddy
    disc(c, 14, 40, 6, '#a8682a'); disc(c, 14, 31, 5, '#a8682a'); disc(c, 10, 27, 2, '#a8682a'); disc(c, 18, 27, 2, '#a8682a');
    disc(c, 14, 41, 3.5, '#d8a060'); disc(c, 14, 33, 2, '#d8a060'); P(c, 12, 30, '#1a1010'); P(c, 16, 30, '#1a1010'); P(c, 14, 32, '#1a1010');
    // ball
    disc(c, 30, 42, 5, '#ffffff'); R(c, 25, 41, 10, 2, '#e8302a'); R(c, 29, 37, 2, 10, '#2a6ae0'); P(c, 28, 39, '#ffffff');
    // rocket
    R(c, 41, 28, 6, 16, '#f4f4f4'); poly(c, [41, 28, 44, 22, 47, 28], '#e8302a'); poly(c, [41, 39, 37, 46, 41, 44], '#e8302a'); poly(c, [47, 39, 51, 46, 47, 44], '#e8302a');
    disc(c, 44, 32, 1.6, '#3a8ae8'); R(c, 42, 44, 4, 2, '#ffb020');
    // blocks
    for (const [x, y, col, ch] of [[52, 39, '#2ab04a', 'A'], [52, 31, '#2a6ae0', 'B'], [56, 40, '#f0c020', 'C']]) { box(c, x, y, 8, 8, col, sh(col, 0.3), sh(col, -0.3)); ptext(c, ch, x + 2, y + 1, '#ffffff', 1, 0, 1); }
  }));
  tex('store_food', { grain: 0.03 }, (c, r) => storeFront(c, r, 'FOOD', '#e8302a', '#ffe14a', 2, () => {
    for (const x of [5, 24, 43]) { R(c, x, 22, 16, 16, '#1e2024'); R(c, x + 1, 23, 14, 14, '#2a2e34'); }
    // burger
    oval(c, 13, 28, 6, 3, '#d8902a'); R(c, 7, 30, 12, 2, '#3ab04a'); R(c, 7, 32, 12, 2, '#6a3418'); R(c, 8, 34, 10, 2, '#d8902a'); P(c, 11, 27, '#fff0c0'); P(c, 15, 27, '#fff0c0');
    // fries
    for (let i = 0; i < 6; i++) R(c, 27 + i * 2, 25 + (i & 1), 1, 6, '#ffd84a');
    poly(c, [26, 30, 38, 30, 36, 36, 28, 36], '#e8302a');
    // drink
    poly(c, [47, 27, 55, 27, 54, 36, 48, 36], '#3a8ae8'); R(c, 47, 27, 8, 1, '#ffffff'); line(c, 52, 27, 54, 23, '#ffffff');
    R(c, 3, 42, 58, 14, '#f4f0e8'); R(c, 3, 42, 58, 2, '#e8302a'); for (let x = 3; x < 61; x += 6) R(c, x, 46, 3, 10, '#e8e0d4');
    R(c, 3, 44, 58, 1, '#ffffff');
  }));
  tex('mall_glass', { grain: 0.02 }, (c, r) => {
    vgrad(c, 0, 0, N, N, [[0, '#2a3a44'], [1, '#141c22']]);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    for (const x of [6, 22, 40]) c.fillRect(x, 24 + Math.floor(r() * 8), 10, 34);
    for (const x of [8, 26, 44]) { R(c, x, 30, 8, 1, 'rgba(120,150,160,0.35)'); R(c, x, 40, 8, 1, 'rgba(120,150,160,0.35)'); }
    c.fillStyle = 'rgba(190,230,240,0.16)';
    wrapX(c, () => { poly(c, [8, 0, 18, 0, -6, 64, -16, 64]); poly(c, [24, 0, 28, 0, 4, 64, 0, 64]); poly(c, [44, 0, 52, 0, 28, 64, 20, 64]); });
    for (const [x, y] of [[12, 8], [44, 10], [28, 6]]) { P(c, x, y, '#ffffff'); P(c, x + 1, y, 'rgba(255,255,255,0.6)'); }
    R(c, 0, 0, N, 4, '#b8bec4'); R(c, 0, 0, N, 1, '#eef0f2'); R(c, 0, 3, N, 1, '#6a7076');
    R(c, 0, 58, N, 6, '#9aa0a6'); R(c, 0, 58, N, 1, '#e0e4e8'); R(c, 0, 63, N, 1, '#4a4e54');
    for (const x of [0, 31]) { R(c, x, 4, 2, 54, '#a8aeb4'); R(c, x, 4, 1, 54, '#e4e8ec'); }
    R(c, 63, 4, 1, 54, '#5a6066');
  });
  tex('mall_pillar', { grain: 0.025 }, (c, r) => {
    vgrad(c, 0, 0, N, N, [[0, '#e6dac0'], [1, '#d6c8a8']]);
    R(c, 0, 59, N, 5, '#5a4430');
    // marble shaft
    for (let x = 12; x < 52; x++) { const t = (x - 12) / 39, b = 0.72 + Math.sin(t * Math.PI) * 0.28 - (t > 0.6 ? (t - 0.6) * 0.35 : 0); c.fillStyle = mix('#7a7468', '#f4f0e8', b); c.fillRect(x, 8, 1, 48); }
    c.strokeStyle = 'rgba(120,112,100,0.55)'; c.lineWidth = 1;
    for (let i = 0; i < 5; i++) { c.beginPath(); let x = 14 + r() * 36, y = 8; c.moveTo(x, y); while (y < 56) { x += (r() - 0.5) * 6; y += 4 + r() * 5; c.lineTo(Math.max(13, Math.min(50, x)), Math.min(56, y)); } c.stroke(); }
    for (let x = 16; x < 50; x += 6) R(c, x, 10, 1, 44, 'rgba(90,84,74,0.12)');
    // brass capital and base
    for (const [y, h] of [[0, 8], [56, 8]]) {
      R(c, 9, y, 46, h, '#a07a2a');
      for (let x = 9; x < 55; x++) { const t = (x - 9) / 45; c.fillStyle = mix('#6a4a14', '#f0cc6a', 0.4 + Math.sin(t * Math.PI) * 0.6); c.fillRect(x, y + 1, 1, h - 2); }
      R(c, 9, y + (y ? 0 : h - 1), 46, 1, '#4a3410'); R(c, 9, y + 3, 46, 1, 'rgba(255,240,180,0.5)');
    }
    R(c, 11, 8, 1, 48, '#5a5448'); R(c, 52, 8, 1, 48, '#5a5448');
  });

  // ---- Sewer ---------------------------------------------------------------------------------------------
  function sewerBricks(c, r) {
    blocks(c, r, 0, N, 16, 8, { cols: ['#4f553b', '#5a5c3f', '#474d36', '#545a44'], mortar: '#23271b', offset: 0.5, chips: 0.6, lt: 0.2,
      each: (x, y, w) => { if (r() < 0.5) P(c, x + 2 + Math.floor(r() * (w - 4)), y + 1, '#a8b48a'); } });
    const nm = noiseMap(r, 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (nm[y * N + x] > 0.62) { c.fillStyle = `rgba(70,120,36,${Math.min(0.75, (nm[y * N + x] - 0.62) * 3)})`; c.fillRect(x, y, 1, 1); }
    streaks(c, r, 10, '#0e120a', 0, N, 0.3);
    vgrad(c, 0, 50, N, 14, [[0, 'rgba(20,26,10,0)'], [1, 'rgba(20,26,10,0.55)']]);
    R(c, 0, 52, N, 1, 'rgba(120,160,60,0.55)'); R(c, 0, 53, N, 1, 'rgba(60,80,20,0.4)');
  }
  tex('sewer_brick', { grain: 0.06, blot: 4, blotAmp: 0.18 }, (c, r) => sewerBricks(c, r));
  tex('sewer_slime', { grain: 0.04 }, (c, r) => {
    sewerBricks(c, r);
    const len = wrapNoise1(r, N, 2), extra = Array.from({ length: N }, () => (r() < 0.08 ? 10 + r() * 30 : 0));
    for (let x = 0; x < N; x++) {
      const L = Math.round(5 + len[x] * 22 + extra[x]);
      vgrad(c, x, 0, 1, L, [[0, '#4ab02a'], [1, '#86e04a']]);
      if (extra[x]) { disc(c, x + 0.5, L, 1.6, '#86e04a'); P(c, x, L - 1, '#d4ff9a'); }
    }
    for (let x = 0; x < N; x++) {
      const L = Math.round(5 + len[x] * 22);
      const L2 = Math.round(5 + len[(x + 1) % N] * 22);
      if (L2 < L) P(c, x, L - 1, '#2a6a14');
      if (r() < 0.15) P(c, x, Math.floor(r() * L), '#c4ff8a');
    }
    R(c, 0, 0, N, 2, '#2e7a18');
  });
  tex('sewer_pipe', { grain: 0.05 }, (c, r) => {
    sewerBricks(c, r);
    disc(c, 32, 33, 24, '#1a1e14');
    disc(c, 32, 33, 23, '#7c8076'); disc(c, 32, 32, 22, '#9a9e92'); disc(c, 32, 33, 21, '#7c8076');
    disc(c, 32, 33, 17, '#3a3e34');
    radial(c, 32, 33, 2, 17, [[0, '#020302'], [0.7, '#0c100a'], [1, '#1e2418']]);
    for (let a = 0; a < 10; a++) { const t = a / 10 * Math.PI * 2; rivet(c, Math.round(32 + Math.cos(t) * 19.5), Math.round(33 + Math.sin(t) * 19.5)); }
    // sludge pouring out
    poly(c, [24, 46, 40, 46, 42, 64, 22, 64], '#5e6b2a');
    vgrad(c, 22, 46, 20, 18, [[0, 'rgba(160,190,70,0.3)'], [1, 'rgba(160,190,70,0)']]);
    for (const x of [26, 30, 35, 38]) R(c, x, 47 + Math.floor(r() * 4), 1, 12, '#9aae4a');
    oval(c, 32, 63, 14, 3, '#6e7c32');
    R(c, 24, 46, 16, 2, '#7e8c3a');
  });
  tex('sewer_grate', { grain: 0.05 }, (c, r) => {
    sewerBricks(c, r);
    R(c, 4, 6, 56, 52, '#2e241a');
    vgrad(c, 8, 10, 48, 44, [[0, '#030503'], [0.7, '#081008'], [1, '#18301a']]);
    // glowing eyes in the dark
    for (const ex of [25, 35]) { R(c, ex - 1, 29, 4, 3, '#8a5a00'); R(c, ex, 29, 2, 2, '#ffe14a'); P(c, ex, 29, '#ffffff'); }
    for (let x = 9; x < 56; x += 6) { R(c, x, 10, 3, 44, '#6b5a48'); R(c, x, 10, 1, 44, '#9a8468'); R(c, x + 2, 10, 1, 44, '#3a3028'); }
    for (const y of [20, 41]) { R(c, 8, y, 48, 3, '#6b5a48'); R(c, 8, y, 48, 1, '#9a8468'); R(c, 8, y + 2, 48, 1, '#3a3028'); }
    R(c, 4, 6, 56, 4, '#7a6450'); R(c, 4, 54, 56, 4, '#5a4a3a'); R(c, 4, 6, 4, 52, '#6a5644'); R(c, 56, 6, 4, 52, '#4a3c2e');
    R(c, 4, 6, 56, 1, '#a88c6c');
    for (const [x, y] of [[6, 8], [57, 8], [6, 55], [57, 55]]) rivet(c, x, y, '#c8a880', '#2a2018');
    streaks(c, r, 6, '#7a3a10', 56, N, 0.35);
  });

  // ---- Army base and the secret lab ---------------------------------------------------------------------
  tex('army_wall', { grain: 0.06, blot: 4, blotAmp: 0.2 }, (c, r) => {
    blocks(c, r, 0, N, 32, 16, { cols: ['#5f6642', '#646b46', '#596040'], mortar: '#3c4130', offset: 0.5, vary: 0.08, chips: 0.8 });
    R(c, 0, 44, N, 5, '#c9b04a'); R(c, 0, 44, N, 1, '#e0c868');
    for (let i = 0; i < 40; i++) P(c, Math.floor(r() * N), 44 + Math.floor(r() * 5), '#61683f');
    ptext(c, '07', 17, 12, '#d9d3a8', 3, 0, 3);
    R(c, 23, 12, 1, 21, '#5f6642'); R(c, 41, 12, 1, 21, '#5f6642');
    for (let i = 0; i < 26; i++) P(c, 17 + Math.floor(r() * 33), 12 + Math.floor(r() * 21), '#61683f');
    streaks(c, r, 6, '#1e2010', 0, N, 0.18);
  });
  tex('sandbag_wall', { grain: 0.06 }, (c, r) => {
    R(c, 0, 0, N, N, '#2e281c');
    const hs = [11, 10, 11, 10, 11, 11], ws = [22, 21, 21];
    let y = 0;
    hs.forEach((hh, row) => {
      let x = (row * 11) % N;
      ws.forEach(w => {
        const col = pickR(r, ['#a8946a', '#9c8860', '#b09c72', '#94825c']), xx = x;
        const draw = () => {
          fillRR(c, xx, y, w - 1, hh - 1, 4, col);
          c.fillStyle = sh(col, 0.18); rr(c, xx + 2, y + 1, w - 5, 3, 2); c.fill();
          R(c, xx + 3, y + hh - 3, w - 7, 1, sh(col, -0.25));
          R(c, xx + 4, y + 2, 1, hh - 5, sh(col, -0.3)); for (let k = y + 3; k < y + hh - 3; k += 2) P(c, xx + 5, k, sh(col, -0.15));
        };
        draw(); if (xx + w > N) { c.save(); c.translate(-N, 0); draw(); c.restore(); }
        x = (x + w) % N;
      });
      y += hh;
    });
    speckle(c, r, 60, ['#6a5a3a', '#c8b48a']);
  });
  tex('lab_panel', { grain: 0.02, blot: 4, blotAmp: 0.06 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { cols: ['#d4d9de', '#cfd4da', '#d8dde2'], mortar: '#7e868e', vary: 0.03, lt: 0.12, dk: 0.16, side: 0.1,
      each: (x, y) => { for (const [dx, dy] of [[3, 3], [27, 3], [3, 27], [27, 27]]) { P(c, x + dx, y + dy, '#8a929a'); P(c, x + dx + 1, y + dy + 1, '#ffffff'); } } });
    R(c, 0, 42, N, 5, 'rgba(95,224,255,0.25)'); R(c, 0, 43, N, 3, '#3ab8e0'); R(c, 0, 44, N, 1, '#bff4ff');
    for (const x0 of [6, 38]) for (let y = 52; y < 60; y += 2) R(c, x0, y, 20, 1, '#6a727a');
  });
  tex('lab_hazard', { grain: 0.04, blot: 4, blotAmp: 0.15 }, (c, r) => {
    stripes(c, 0, 0, N, N, '#f2c418', '#1b1a17', 16, 1);
    R(c, 0, 0, N, 5, '#5a6068'); R(c, 0, 4, N, 1, '#2a2e33'); R(c, 0, 0, N, 1, '#9aa0a8');
    R(c, 0, 59, N, 5, '#5a6068'); R(c, 0, 59, N, 1, '#9aa0a8');
    for (let x = 4; x < N; x += 16) { rivet(c, x, 1); rivet(c, x, 61); }
    for (let i = 0; i < 7; i++) { const x = r() * 60, y = 8 + r() * 44; line(c, x, y, x + 3 + r() * 6, y + (r() - 0.5) * 3, 'rgba(255,255,255,0.3)'); }
    streaks(c, r, 6, '#2a1a08', 5, N, 0.22);
  });
  tex('lab_computer', { grain: 0.03 }, (c, r) => {
    R(c, 0, 0, N, N, '#2b3036'); R(c, 0, 0, N, 1, '#4a5058');
    for (const x of [2, 33]) {
      R(c, x, 3, 29, 23, '#16191d'); R(c, x + 1, 4, 27, 21, '#4a5158'); R(c, x + 1, 4, 27, 1, '#6a727a');
      R(c, x + 3, 6, 23, 16, '#03140a');
      R(c, x + 2, 23, 25, 1, '#2a3036'); P(c, x + 24, 23, '#3aff6a');
    }
    // left: a graph
    c.fillStyle = 'rgba(60,255,120,0.18)'; for (let x = 5; x < 28; x += 4) c.fillRect(x, 6, 1, 16); for (let y = 8; y < 22; y += 4) c.fillRect(5, y, 23, 1);
    c.fillStyle = '#5cff8a'; for (let x = 5; x < 28; x++) c.fillRect(x, Math.round(14 + Math.sin(x / 2.6) * 4 + Math.sin(x * 1.3) * 1.2), 1, 1);
    // right: lines of text and a cursor
    for (let y = 7; y < 21; y += 2) { const w = 4 + Math.floor(r() * 17); R(c, 37, y, w, 1, r() < 0.2 ? '#ffd23a' : '#4ad8ff'); }
    R(c, 37, 20, 2, 1, '#ffffff');
    c.fillStyle = 'rgba(255,255,255,0.08)'; poly(c, [6, 6, 12, 6, 6, 14]); poly(c, [37, 6, 43, 6, 37, 14]);
    // control desk with lights, dials and switches
    vgrad(c, 0, 28, N, 24, [[0, '#646c75'], [1, '#4c535b']]); R(c, 0, 28, N, 1, '#9aa2aa');
    const ledCols = ['#ff3a3a', '#3aff6a', '#ffd23a', '#3a9aff', '#3aff6a'];
    for (let y = 31; y < 38; y += 3) for (let x = 3; x < 30; x += 3) { const on = r() < 0.6, col = pickR(r, ledCols); R(c, x, y, 2, 2, on ? col : sh(col, -0.7)); if (on) P(c, x, y, '#ffffff'); }
    for (const x of [38, 49]) { disc(c, x, 35, 4, '#1e2226'); disc(c, x, 35, 3, '#c8ced4'); line(c, x, 35, x + 2, 33, '#e8302a'); }
    for (let x = 4; x < 60; x += 5) { R(c, x, 42, 3, 6, '#22262a'); R(c, x + 1, 42 + (r() < 0.5 ? 0 : 3), 1, 3, '#e8e8e8'); }
    for (let x = 56; x < 62; x += 3) R(c, x, 31, 2, 2, r() < 0.5 ? '#ff3a3a' : '#3aff6a');
    R(c, 0, 52, N, 12, '#22262b');
    for (let y = 54; y < 62; y += 2) R(c, 4, y, 56, 1, '#121417');
  });
  tex('lab_tank', { grain: 0.03 }, (c, r) => {
    R(c, 0, 0, N, N, '#30363d');
    for (const x of [1, 58]) { R(c, x, 0, 5, N, '#4a6a5a'); R(c, x + 1, 0, 1, N, '#7aa08a'); R(c, x + 4, 0, 1, N, '#2a3a32'); for (let y = 6; y < N; y += 20) R(c, x - 1, y, 7, 3, '#5a6068'); }
    // glowing liquid
    for (let x = 8; x < 56; x++) { const t = Math.sin((x - 8) / 47 * Math.PI); c.fillStyle = mix('#14602a', '#6dff8a', t * 0.85); c.fillRect(x, 8, 1, 47); }
    vgrad(c, 8, 8, 48, 6, [[0, 'rgba(10,40,20,0.6)'], [1, 'rgba(10,40,20,0)']]);
    // the dark shape floating inside
    const S = '#0c2e16';
    disc(c, 32, 23, 6, S); oval(c, 32, 38, 9, 12, S); oval(c, 24, 34, 3, 9, S); oval(c, 40, 34, 3, 9, S);
    oval(c, 28, 51, 3, 5, S); oval(c, 36, 51, 3, 5, S);
    R(c, 29, 22, 2, 1, '#f4ff9a'); R(c, 34, 22, 2, 1, '#f4ff9a');
    for (let i = 0; i < 10; i++) { const x = 12 + r() * 40, y = 12 + r() * 40, s = r() < 0.3 ? 2 : 1; c.fillStyle = 'rgba(220,255,220,0.7)'; c.fillRect(Math.round(x), Math.round(y), s, s); }
    R(c, 11, 10, 2, 43, 'rgba(255,255,255,0.35)'); R(c, 50, 10, 1, 43, 'rgba(255,255,255,0.2)');
    R(c, 8, 8, 1, 47, '#a8ffc0'); R(c, 55, 8, 1, 47, '#0c3a1a');
    // caps
    for (const [y, h] of [[0, 8], [55, 9]]) {
      R(c, 6, y, 52, h, '#7d858d'); R(c, 6, y + (y ? 0 : 0), 52, 1, '#c0c6cc'); R(c, 6, y + h - 1, 52, 1, '#3a4046');
      for (let x = 10; x < 56; x += 9) rivet(c, x, y + (h >> 1) - 1);
    }
    R(c, 28, 59, 8, 2, '#22262a'); P(c, 30, 59, '#3aff6a'); P(c, 33, 59, '#ff3a3a');
  });
  tex('lab_window', { grain: 0.02 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { cols: ['#d4d9de', '#cfd4da'], mortar: '#7e868e', vary: 0.03, lt: 0.12, dk: 0.16 });
    R(c, 2, 7, 60, 34, '#3c434b'); R(c, 4, 9, 56, 30, '#1e2328'); R(c, 2, 7, 60, 1, '#8a929a');
    vgrad(c, 5, 10, 54, 28, [[0, '#06100e'], [0.6, '#0c2a1e'], [1, '#1e5a3a']]);
    // equipment in the dark room
    for (const x of [10, 44]) { R(c, x, 18, 10, 20, '#2a6a44'); R(c, x + 1, 19, 8, 18, '#4ac07a'); R(c, x + 2, 19, 2, 18, '#9af0b8'); R(c, x, 16, 10, 3, '#3a4048'); }
    R(c, 24, 30, 16, 8, '#0a1410'); R(c, 26, 26, 6, 4, '#0a1410'); R(c, 27, 27, 4, 2, '#3a9aff');
    c.fillStyle = 'rgba(255,255,255,0.14)'; poly(c, [8, 10, 18, 10, 8, 26]); poly(c, [40, 38, 54, 10, 58, 10, 44, 38]);
    R(c, 0, 41, N, 3, '#b8bec4'); R(c, 0, 41, N, 1, '#eef0f2');
    R(c, 26, 48, 12, 8, '#5a626a'); R(c, 27, 49, 10, 6, '#2a3036'); for (let y = 50; y < 55; y += 2) R(c, 28, y, 8, 1, '#5a626a'); P(c, 36, 49, '#ff3a3a');
  });

  // ==== FLOORS (tile on all four edges) ===================================================================
  tex('hosp_floor', { grain: 0.04, blot: 3, blotAmp: 0.1 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { checker: ['#bcc8c0', '#a9b8ae'], mortar: '#86938a', vary: 0.03, lt: 0.06, dk: 0.06 });
    speckle(c, r, 260, ['#8e9a92', '#d6e0d8', '#7a8a80', '#c8d4cc']);
    c.strokeStyle = 'rgba(40,40,40,0.12)'; c.lineWidth = 1;
    wrapXY(c, () => { c.beginPath(); c.arc(20, 44, 9, 0.2, 1.6); c.stroke(); c.beginPath(); c.arc(50, 14, 6, 3, 4.4); c.stroke(); });
  });
  tex('floor_tile', { grain: 0.04, blot: 3, blotAmp: 0.14 }, (c, r) => {
    blocks(c, r, 0, N, 16, 16, { checker: ['#a39a88', '#7e7566'], mortar: '#4e483e', vary: 0.06, lt: 0.12, dk: 0.16, side: 0.1, chips: 0.25 });
  });
  tex('concrete_floor', { grain: 0.07, blot: 4, blotAmp: 0.25 }, (c, r) => {
    R(c, 0, 0, N, N, '#727370');
    speckle(c, r, 120, ['#5e5f5c', '#868784', '#676864']);
    R(c, 0, 0, N, 1, '#4a4b48'); R(c, 0, 0, 1, N, '#4a4b48'); R(c, 0, 1, N, 1, '#878885'); R(c, 1, 0, 1, N, '#878885');
    const crack = [[10, 30], [16, 33], [21, 31], [27, 36], [31, 35], [36, 41]];
    for (let i = 1; i < crack.length; i++) line(c, crack[i - 1][0], crack[i - 1][1], crack[i][0], crack[i][1], '#3e3f3c');
    line(c, 27, 36, 26, 42, '#3e3f3c');
    oval(c, 46, 18, 7, 4, 'rgba(30,28,24,0.25)');
  });
  tex('asphalt', { grain: 0.14, blot: 4, blotAmp: 0.18 }, (c, r) => {
    R(c, 0, 0, N, N, '#3d3e41');
    speckle(c, r, 260, ['#2a2b2d', '#55565a', '#4a4b4e', '#626266']);
    speckle(c, r, 30, ['#7a7a7e'], 0, 0, N, N, 1);
    const cr = (pts) => { for (let i = 1; i < pts.length; i++) line(c, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], '#232426'); };
    wrapXY(c, () => { cr([[40, 50], [46, 56], [52, 58], [58, 66], [62, 70]]); cr([[5, 12], [9, 16], [8, 22], [13, 27]]); });
    c.fillStyle = 'rgba(20,18,22,0.35)'; wrapXY(c, () => oval(c, 24, 40, 9, 5));
  });
  tex('sidewalk', { grain: 0.05, blot: 4, blotAmp: 0.15 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { cols: ['#a3a09a', '#9a978f', '#aaa7a0'], mortar: '#6c6964', vary: 0.05, lt: 0.1, dk: 0.12 });
    speckle(c, r, 160, ['#8a8780', '#b8b5ae']);
    for (const [x, y] of [[10, 12], [44, 40], [22, 52]]) { disc(c, x, y, 1.6, '#55524c'); P(c, x - 1, y - 1, '#77746e'); }
  });
  tex('grass', { grain: 0.06, blot: 3, blotAmp: 0.22 }, (c, r) => {
    R(c, 0, 0, N, N, '#3c6a2a');
    const cols = ['#4f8a34', '#2f5a20', '#62a040', '#35632a', '#6ab048'];
    for (let i = 0; i < 700; i++) {
      const x = Math.floor(r() * N), y = Math.floor(r() * N), L = 2 + Math.floor(r() * 3), col = pickR(r, cols);
      c.fillStyle = col; for (let j = 0; j < L; j++) c.fillRect(x, (y + j) % N, 1, 1);
    }
    for (let i = 0; i < 6; i++) { const x = Math.floor(r() * N), y = Math.floor(r() * N); P(c, x, y, r() < 0.5 ? '#f8f0a0' : '#ffffff'); P(c, (x + 1) % N, y, '#f8e060'); }
  });
  tex('dirt', { grain: 0.08, blot: 4, blotAmp: 0.28 }, (c, r) => {
    R(c, 0, 0, N, N, '#6b4f33');
    speckle(c, r, 220, ['#5a4128', '#7e5e3e', '#4e3822', '#8a6a48']);
    for (let i = 0; i < 18; i++) {
      const x = r() * N, y = r() * N, s = 1 + r() * 1.6, col = pickR(r, ['#8a8478', '#7a6a58', '#9a9488']);
      wrapXY(c, () => { disc(c, x, y + 0.6, s, '#3a2a18'); disc(c, x, y, s, col); P(c, Math.round(x - s / 2), Math.round(y - s / 2), '#c8c0b0'); });
    }
  });
  tex('carpet', { grain: 0.1, blot: 3, blotAmp: 0.12 }, (c, r) => {
    R(c, 0, 0, N, N, '#2e4876');
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (((x + y) & 15) === 0 || ((x - y) & 15) === 0) P(c, x, y, '#4a68a0');
    }
    for (let y = 0; y < N; y += 16) for (let x = 8; x < N; x += 16) R(c, x - 1, y + 7, 2, 2, '#c8a040');
    for (let y = 8; y < N; y += 16) for (let x = 0; x < N; x += 16) R(c, x === 0 ? 63 : x - 1, y - 1, x === 0 ? 1 : 2, 2, '#c8a040');
    for (let y = 8; y < N; y += 16) P(c, 0, y - 1, '#c8a040');
  });
  tex('carpet_red', { grain: 0.1, blot: 3, blotAmp: 0.12 }, (c, r) => {
    R(c, 0, 0, N, N, '#7a1e24');
    for (let y = 0; y < N; y += 16) for (let x = 0; x < N; x += 16) {
      R(c, x, y, 16, 1, '#5a1418'); R(c, x, y, 1, 16, '#5a1418');
      const cx = x + 8, cy = y + 8;
      R(c, cx - 1, cy - 4, 2, 8, '#c89a3a'); R(c, cx - 4, cy - 1, 8, 2, '#c89a3a');
      R(c, cx - 1, cy - 1, 2, 2, '#f0d070');
      for (const [dx, dy] of [[-3, -3], [2, -3], [-3, 2], [2, 2]]) R(c, cx + dx, cy + dy, 1, 1, '#a02a30');
    }
  });
  tex('mall_floor', { grain: 0.03, blot: 3, blotAmp: 0.08 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { checker: ['#ece4d0', '#dcd2bc'], mortar: '#a89c84', vary: 0.03, lt: 0.08, dk: 0.06 });
    c.strokeStyle = 'rgba(150,140,120,0.35)'; c.lineWidth = 1;
    for (let i = 0; i < 4; i++) { const x0 = r() * 64, y0 = r() * 64; wrapXY(c, () => { c.beginPath(); c.moveTo(x0, y0); c.bezierCurveTo(x0 + 6, y0 + 4, x0 + 3, y0 + 10, x0 + 12, y0 + 14); c.stroke(); }); }
    wrapXY(c, () => { for (const [x, y] of [[0, 0], [32, 32], [0, 64], [64, 0], [64, 64]]) { poly(c, [x, y - 5, x + 5, y, x, y + 5, x - 5, y], '#2a7a7a'); poly(c, [x, y - 3, x + 3, y, x, y + 3, x - 3, y], '#4ab0a8'); } });
    wrapXY(c, () => { for (const [x, y] of [[32, 0], [0, 32], [64, 32], [32, 64]]) { poly(c, [x, y - 3, x + 3, y, x, y + 3, x - 3, y], '#c8a04a'); } });
  });
  tex('platform', { grain: 0.06, blot: 4, blotAmp: 0.16 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { cols: ['#8c8c87', '#86867f', '#92928b'], mortar: '#5a5a56', vary: 0.04, lt: 0.08, dk: 0.1 });
    speckle(c, r, 200, ['#6e6e6a', '#a8a8a2', '#7a7a74']);
    for (const [x, y] of [[14, 20], [48, 46], [40, 10]]) { disc(c, x, y, 1.6, '#4a4a46'); }
  });
  tex('rails', { grain: 0.06 }, (c, r) => {
    R(c, 0, 0, N, N, '#4a4540');
    for (let i = 0; i < 380; i++) { const x = Math.floor(r() * 63), y = Math.floor(r() * N), col = pickR(r, ['#5e5850', '#3a3530', '#6e6a62', '#544c42']); R(c, x, y, 2, 2, col); P(c, x, y, sh(col, 0.25)); }
    for (let y = 2; y < N; y += 16) {
      R(c, 3, y, 58, 9, '#4e3420'); R(c, 3, y, 58, 1, '#7a5634'); R(c, 3, y + 8, 58, 1, '#2a1a0e');
      for (let x = 5; x < 60; x += 7) R(c, x, y + 3 + (x & 1) * 2, 4, 1, '#3e2816');
      for (const x of [10, 42]) { R(c, x, y + 1, 12, 7, '#36363a'); P(c, x + 1, y + 2, '#6a6a70'); P(c, x + 10, y + 5, '#6a6a70'); }
    }
    for (const x of [13, 45]) {
      R(c, x, 0, 6, N, '#2a2a2e'); R(c, x + 1, 0, 4, N, '#5a5e64'); R(c, x + 2, 0, 2, N, '#c8ced6'); R(c, x + 4, 0, 1, N, '#8a9098');
    }
  });
  tex('sewer_floor', { grain: 0.07, blot: 4, blotAmp: 0.25 }, (c, r) => {
    blocks(c, r, 0, N, 32, 16, { cols: ['#3e4234', '#454a38', '#383c2e'], mortar: '#1a1c14', offset: 0.5, vary: 0.1, lt: 0.15, dk: 0.2, chips: 0.6 });
    const nm = noiseMap(r, 4);
    for (let i = 0; i < N * N; i++) if (nm[i] > 0.6) { c.fillStyle = `rgba(80,110,40,${(nm[i] - 0.6) * 1.6})`; c.fillRect(i & 63, i >> 6, 1, 1); }
    c.fillStyle = 'rgba(160,190,150,0.25)';
    for (let i = 0; i < 26; i++) c.fillRect(Math.floor(r() * N), Math.floor(r() * N), 2 + Math.floor(r() * 3), 1);
  });
  tex('metal_floor', { grain: 0.04, blot: 4, blotAmp: 0.14 }, (c, r) => {
    R(c, 0, 0, N, N, '#666c72');
    for (let y = 0; y < N; y += 8) for (let x = 0; x < N; x += 8) {
      const a = ((x + y) >> 3) & 1;
      if (a) { line(c, x + 2, y + 5, x + 5, y + 2, '#9aa0a6'); line(c, x + 3, y + 6, x + 6, y + 3, '#3a3e44'); }
      else { line(c, x + 2, y + 2, x + 5, y + 5, '#9aa0a6'); line(c, x + 3, y + 1, x + 6, y + 4, '#3a3e44'); }
    }
    R(c, 0, 0, N, 1, '#2e3236'); R(c, 0, 0, 1, N, '#2e3236'); R(c, 0, 1, N, 1, '#8a9096'); R(c, 1, 0, 1, N, '#8a9096');
    for (const [x, y] of [[3, 3], [59, 3], [3, 59], [59, 59]]) rivet(c, x, y);
  });
  tex('lab_floor', { grain: 0.02, blot: 3, blotAmp: 0.06 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { checker: ['#d8dce0', '#c6ccd2'], mortar: '#8c949c', vary: 0.02, lt: 0.08, dk: 0.08 });
    speckle(c, r, 90, ['#b8bec4', '#e8ecf0']);
  });
  tex('wood_floor', { grain: 0.05, blot: 4, blotAmp: 0.12 }, (c, r) => {
    const cols = ['#8a5a32', '#7a4e2a', '#96643a', '#6e4626'];
    for (let y = 0; y < N; y += 8) {
      let x = Math.floor(r() * 32); const start = x;
      while (x < start + N) {
        let w = 18 + Math.floor(r() * 22); if (x + w > start + N - 8) w = start + N - x;
        const col = pickR(r, cols), xx = x % N, ph = r() * 10;
        const draw = () => {
          R(c, xx, y, w, 8, col); R(c, xx, y, w, 1, sh(col, 0.15)); R(c, xx, y + 7, w, 1, '#3a2412'); R(c, xx, y, 1, 8, '#3a2412');
          c.fillStyle = sh(col, -0.18);
          for (let k = 0; k < w; k++) { const gy = 3 + Math.round(Math.sin((k + ph) / 5) * 1.2); c.fillRect(xx + k, y + gy, 1, 1); }
          P(c, xx + 2, y + 3, '#2a1a0c'); P(c, xx + w - 3, y + 3, '#2a1a0c');
        };
        draw(); if (xx + w > N) { c.save(); c.translate(-N, 0); draw(); c.restore(); }
        x += w;
      }
    }
  });
  // Dirty sewer water: 4 frames of ripples (integer wave numbers, so it tiles and loops).
  function water(c, f) {
    const img = c.createImageData(N, N), d = img.data, rr2 = seeded(9091), murk = noiseMap(rr2, 4), murk2 = noiseMap(rr2, 8);
    const pal = [[24, 28, 14], [40, 44, 22], [50, 54, 27], [60, 64, 31], [80, 88, 42], [108, 116, 60], [150, 158, 96]];
    const ph = f / 4 * Math.PI * 2, T = Math.PI * 2 / N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x * T, v = y * T, m = murk[y * N + x] * 0.7 + murk2[y * N + x] * 0.3;
      const s = Math.sin(u + v * 3 + ph) + Math.sin(u * 3 - v - ph) * 0.45 + Math.sin(u * 2 + v * 5 + ph * 2) * 0.3 + (m - 0.5) * 1.2;
      let k = 1 + Math.floor(m * 2.99);                                    // still murk: 1..3
      if (((x * 7 + y * 3) & 3) === 0 && m > 0.62) k = 2;                   // a little dither in the murk
      const a = Math.abs(s - 0.9), b = Math.abs(s + 0.6);                  // thin wavy ripple lines
      if (a < 0.1) k = 5; else if (a < 0.22) k = 4; else if (s > 1.9) k = 6; else if (b < 0.05) k = Math.max(0, k - 1);
      const col = pal[k], i = (y * N + x) * 4;
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    const bob = Math.round(Math.sin(ph));
    for (const [x, y, col] of [[12, 18, '#6a5a2a'], [44, 40, '#5a6a2a'], [28, 54, '#7a6a3a'], [54, 8, '#4a5a22']]) {
      R(c, x, y + bob, 3, 2, col); P(c, x, y + bob, sh(col, 0.4));
    }
  }
  for (let f = 0; f < 4; f++) tex('water' + f, { grain: 0.02 }, (c) => water(c, f));

  // ==== CEILINGS ==========================================================================================
  tex('ceil_tiles', { grain: 0.04, blot: 4, blotAmp: 0.1 }, (c, r) => {
    R(c, 0, 0, N, N, '#cdcabe');
    for (let i = 0; i < 260; i++) { const x = Math.floor(r() * N), y = Math.floor(r() * N); P(c, x, y, r() < 0.7 ? '#a8a598' : '#e4e1d6'); }
    // light panel in one of the four tiles
    R(c, 2, 2, 30, 30, '#eef4ff');
    c.fillStyle = '#c4d0e4'; for (let k = 4; k < 32; k += 4) { c.fillRect(k, 2, 1, 30); c.fillRect(2, k, 30, 1); }
    R(c, 2, 2, 30, 1, '#ffffff'); R(c, 2, 31, 30, 1, '#9aa4b4');
    // a water stain
    c.strokeStyle = 'rgba(120,90,40,0.35)'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(48, 47, 8, 6, 0.3, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(150,120,60,0.15)'; c.beginPath(); c.ellipse(48, 47, 7, 5, 0.3, 0, Math.PI * 2); c.fill();
    // T-bar grid
    for (const k of [0, 32]) { R(c, 0, k, N, 2, '#ecebe6'); R(c, 0, k + 1, N, 1, '#9a978c'); R(c, k, 0, 2, N, '#ecebe6'); R(c, k + 1, 0, 1, N, '#9a978c'); }
  });
  tex('ceil_concrete', { grain: 0.07, blot: 4, blotAmp: 0.25 }, (c, r) => {
    R(c, 0, 0, N, N, '#626466');
    for (let y = 0; y < N; y += 8) R(c, 0, y, N, 1, 'rgba(40,40,40,0.35)');
    speckle(c, r, 120, ['#525456', '#76787a']);
    R(c, 0, 0, N, 1, '#3e4042'); R(c, 0, 0, 1, N, '#3e4042');
    for (const [x, y] of [[16, 20], [48, 20], [16, 52], [48, 52]]) { disc(c, x, y, 1.6, '#2e3032'); P(c, x, y + 2, '#808284'); }
  });
  tex('ceil_pipes', { grain: 0.04, blot: 4, blotAmp: 0.15 }, (c, r) => {
    R(c, 0, 0, N, N, '#2a2d30');
    for (let x = 0; x < N; x += 8) { R(c, x, 0, 4, N, '#33373b'); R(c, x, 0, 1, N, '#41464b'); }
    const pipe = (y, h, col) => {
      for (let j = 0; j < h; j++) { const t = Math.sin((j + 0.5) / h * Math.PI); c.fillStyle = mix(rgbHex(sh(col, -0.6)), col, t); c.fillRect(0, y + j, N, 1); }
      R(c, 0, y + 1, N, 1, 'rgba(255,255,255,0.25)');
      for (const x of [0, 32]) { R(c, x, y - 1, 4, h + 2, sh(col, -0.15)); R(c, x, y - 1, 1, h + 2, sh(col, 0.2)); }
    };
    pipe(8, 12, '#4a8a62'); pipe(34, 8, '#a85a2a'); pipe(52, 4, '#8a9098');
    for (const x of [16, 48]) { R(c, x, 6, 2, 16, '#1a1c1e'); R(c, x, 32, 2, 12, '#1a1c1e'); }
    streaks(c, r, 5, '#7a3a10', 42, N, 0.25);
  });
  tex('ceil_mall', { grain: 0.025, blot: 4, blotAmp: 0.08 }, (c, r) => {
    R(c, 0, 0, N, N, '#efe6d2');
    R(c, 0, 0, N, 1, '#c8bca2'); R(c, 0, 0, 1, N, '#c8bca2'); R(c, 0, 1, N, 1, '#fffaee'); R(c, 1, 0, 1, N, '#fffaee');
    radial(c, 32, 32, 4, 22, [[0, 'rgba(255,240,190,0.7)'], [1, 'rgba(255,240,190,0)']]);
    disc(c, 32, 32, 9, '#9a9284'); disc(c, 32, 32, 8, '#d8d0c0'); disc(c, 32, 32, 6, '#fff6d8'); disc(c, 31, 31, 3.5, '#ffffff');
    for (const x of [8, 52]) { R(c, x, 8, 6, 4, '#c8c0ae'); for (let k = 0; k < 6; k += 2) R(c, x + k, 9, 1, 2, '#8a8270'); }
  });
  tex('ceil_lab', { grain: 0.02, blot: 4, blotAmp: 0.05 }, (c, r) => {
    blocks(c, r, 0, N, 32, 32, { cols: ['#dfe3e7', '#d9dde2'], mortar: '#9aa2aa', vary: 0.02, lt: 0.08, dk: 0.1 });
    R(c, 0, 24, N, 16, 'rgba(200,240,255,0.25)');
    R(c, 0, 26, N, 12, '#aab2ba'); R(c, 0, 27, N, 10, '#e8f6ff'); R(c, 0, 29, N, 6, '#ffffff');
    for (let x = 0; x < N; x += 4) R(c, x, 27, 1, 10, 'rgba(160,190,210,0.4)');
  });
  tex('sewer_ceil', { grain: 0.06, blot: 4, blotAmp: 0.2 }, (c, r) => {
    blocks(c, r, 0, N, 16, 8, { cols: ['#3a3e2e', '#34382a', '#404432'], mortar: '#181a12', offset: 0.5, chips: 0.5, lt: 0.12 });
    const nm = noiseMap(r, 4);
    for (let i = 0; i < N * N; i++) if (nm[i] > 0.58) { c.fillStyle = `rgba(80,130,40,${Math.min(0.8, (nm[i] - 0.58) * 3)})`; c.fillRect(i & 63, i >> 6, 1, 1); }
    for (let i = 0; i < 14; i++) { const x = Math.floor(r() * N), y = Math.floor(r() * N); P(c, x, y, '#a8d0c8'); P(c, x, (y + 1) % N, '#6a9a90'); }
  });

  // ==== SKIES (1024 x 160, wrap left-right, bottom row = horizon) ========================================
  const SW = 1024, SH = 160;
  function skyWrap(c, f) { for (const o of [-SW, 0, SW]) { c.save(); c.translate(o, 0); f(); c.restore(); } }
  SKY_DEFS.push(['night', (c, r) => {
    vgrad(c, 0, 0, SW, SH, [[0, '#03050c'], [0.4, '#0a1028'], [0.68, '#1c1a3c'], [0.84, '#4a2236'], [0.94, '#9a3a1e'], [1, '#d8601e']]);
    // stars
    for (let i = 0; i < 520; i++) {
      const x = Math.floor(r() * SW), y = Math.floor(Math.pow(r(), 1.4) * 118), b = r();
      const col = b > 0.85 ? '#ffffff' : b > 0.5 ? '#c8d4ff' : '#6a78a8';
      P(c, x, y, col);
      if (b > 0.97) { P(c, (x + 1) % SW, y, '#8a98c8'); P(c, (x + SW - 1) % SW, y, '#8a98c8'); P(c, x, y - 1, '#8a98c8'); P(c, x, y + 1, '#8a98c8'); }
    }
    // the moon
    const mx = 700, my = 44;
    radial(c, mx, my, 18, 70, [[0, 'rgba(200,210,255,0.22)'], [1, 'rgba(200,210,255,0)']]);
    disc(c, mx, my, 24, '#d8d2b4'); disc(c, mx - 2, my - 1, 22, '#f2ecd0');
    for (const [dx, dy, s] of [[-8, -6, 5], [6, 4, 6], [-4, 10, 3.5], [9, -9, 3], [-12, 5, 2.5], [2, -14, 2.5]]) { disc(c, mx + dx, my + dy, s, '#d6ceae'); disc(c, mx + dx + 0.6, my + dy + 0.6, s - 1, '#e2dcbc'); }
    c.fillStyle = 'rgba(14,18,40,0.6)'; oval(c, mx + 18, my + 30, 44, 2); oval(c, mx - 24, my + 35, 34, 1.5);
    // wispy clouds
    for (let i = 0; i < 12; i++) {
      const x = r() * SW, y = 30 + r() * 70, w = 40 + r() * 90;
      if (y < 76 && Math.abs(x - mx) < w + 26) continue;          // keep the moon's face clear
      skyWrap(c, () => { c.fillStyle = 'rgba(30,28,60,0.45)'; oval(c, x, y, w, 2.5 + r() * 2); c.fillStyle = 'rgba(90,60,80,0.25)'; oval(c, x + 6, y + 2, w * 0.7, 1.5); });
    }
    // smoke plumes from fires in the city
    for (const px of [120, 330, 560, 905]) {
      skyWrap(c, () => {
        for (let k = 0; k < 16; k++) {
          const t = k / 15, x = px + t * t * 70 + Math.sin(k) * 4, y = 140 - t * 110, s = 8 + t * 18;
          c.fillStyle = `rgba(${Math.round(60 - t * 30)},${Math.round(40 - t * 15)},${Math.round(40 - t * 10)},${0.5 - t * 0.3})`;
          oval(c, x, y, s, s * 0.7);
        }
      });
    }
    // the ruined city skyline: far (purple) and near (black) buildings with lit windows and fires
    const layer = (col, minH, maxH, minW, maxW, winCol, winP) => {
      let x = 0;
      while (x < SW) {
        const w = Math.floor(minW + r() * (maxW - minW)), h = Math.floor(minH + r() * (maxH - minH)), ruined = r() < 0.35, ant = r() < 0.2;
        const top = SH - h, cuts = [r(), r(), r()], wins = [];
        for (let wy = top + 4; wy < SH - 4; wy += 5) for (let wx = x + 2; wx < x + w - 3; wx += 4) if (r() < winP) wins.push([wx, wy, pickR(r, winCol)]);
        const fire = r() < 0.12;
        skyWrap(c, () => {
          c.fillStyle = col; c.fillRect(x, top, w, h);
          if (ruined) { poly(c, [x, top, x + w * 0.3, top - 6 * cuts[0], x + w * 0.5, top + 4, x + w * 0.75, top - 8 * cuts[1], x + w, top + 2 + 6 * cuts[2], x + w, top + 12, x, top + 12], col); R(c, x + Math.floor(w * 0.5), top, 3, 4 + Math.floor(cuts[2] * 6), '#000000'); }
          if (ant) { R(c, x + (w >> 1), top - 14, 1, 14, col); P(c, x + (w >> 1), top - 15, '#ff3a2a'); }
          for (const [wx, wy, wc] of wins) R(c, wx, wy, 2, 2, wc);
          if (fire) { const fx = x + (w >> 1); radial(c, fx, top, 1, 14, [[0, 'rgba(255,150,40,0.7)'], [1, 'rgba(255,120,40,0)']]); poly(c, [fx - 5, top + 1, fx - 2, top - 7, fx, top - 3, fx + 2, top - 9, fx + 5, top + 1], '#ff8a1a'); poly(c, [fx - 2, top + 1, fx, top - 4, fx + 2, top + 1], '#ffe060'); }
        });
        x += w + (r() < 0.3 ? Math.floor(r() * 6) : 0);
      }
    };
    layer('#1e1630', 40, 86, 22, 56, ['#5a4040', '#7a5a3a'], 0.06);
    vgrad(c, 0, 110, SW, 50, [[0, 'rgba(255,110,40,0)'], [1, 'rgba(255,110,40,0.35)']]);
    layer('#08070d', 16, 56, 14, 40, ['#f0b040', '#ff8030', '#c89040', '#806030'], 0.1);
    R(c, 0, SH - 3, SW, 3, '#06050a');
  }]);
  SKY_DEFS.push(['dusk', (c, r) => {
    vgrad(c, 0, 0, SW, SH, [[0, '#22113c'], [0.3, '#4e2060'], [0.55, '#a43a5e'], [0.75, '#e86a3c'], [0.9, '#ffa850'], [1, '#ffd070']]);
    // the sun, low and stripy
    const sx = 380, sy = 132;
    radial(c, sx, sy, 20, 110, [[0, 'rgba(255,220,120,0.6)'], [1, 'rgba(255,170,80,0)']]);
    disc(c, sx, sy, 30, '#ffb040'); disc(c, sx, sy - 2, 27, '#ffe27a'); disc(c, sx - 2, sy - 6, 18, '#fff4b8');
    for (let k = 0; k < 6; k++) R(c, sx - 32, sy + 2 + k * 5, 64, 1 + (k >> 1), '#ff9a48');
    // clouds lit from below
    for (let i = 0; i < 16; i++) {
      const x = r() * SW, y = 18 + r() * 80, w = 30 + r() * 80, h = 3 + r() * 4;
      skyWrap(c, () => {
        oval(c, x, y, w, h, '#5a2458'); oval(c, x + w * 0.2, y - h * 0.8, w * 0.5, h * 0.8, '#5a2458');
        oval(c, x + 4, y + h * 0.6, w * 0.85, h * 0.45, y > 60 ? '#ffa070' : '#e8708a');
      });
    }
    // birds
    for (let i = 0; i < 9; i++) { const x = Math.floor(r() * SW), y = 20 + Math.floor(r() * 60); P(c, x - 1, y - 1, '#2a1430'); P(c, x, y, '#2a1430'); P(c, x + 1, y - 1, '#2a1430'); P(c, x - 2, y - 1, '#2a1430'); P(c, x + 2, y - 1, '#2a1430'); }
    const S = '#1a0e22';
    // searchlight beams (behind the towers)
    for (const [tx, ang] of [[90, -0.5], [420, 0.35], [760, -0.25]]) skyWrap(c, () => {
      c.fillStyle = 'rgba(255,245,200,0.16)';
      poly(c, [tx, 108, tx + Math.sin(ang) * 160 - 18, -10, tx + Math.sin(ang) * 160 + 18, -10]);
    });
    // hills
    const hills = wrapNoise1(r, 64, 2);
    c.fillStyle = S;
    for (let x = 0; x < SW; x++) { const f = x / 16, i = Math.floor(f), t = f - i, hgt = 6 + (hills[i % 64] * (1 - t) + hills[(i + 1) % 64] * t) * 14; c.fillRect(x, SH - hgt, 1, hgt); }
    skyWrap(c, () => {
      // hangars
      for (const [hx, hw, hh] of [[200, 90, 30], [640, 70, 24]]) {
        c.fillStyle = S; c.beginPath(); c.ellipse(hx + hw / 2, SH - 4, hw / 2, hh, 0, Math.PI, 0); c.fill();
        for (let k = 1; k < 6; k++) R(c, Math.round(hx + k * hw / 6), SH - 4 - Math.round(hh * Math.sin(k / 6 * Math.PI)) + 2, 1, 4, '#2e1a36');
      }
      // barracks
      for (const [bx, bw] of [[310, 50], [520, 40], [960, 46]]) { R(c, bx, SH - 18, bw, 18, S); poly(c, [bx - 2, SH - 18, bx + bw / 2, SH - 25, bx + bw + 2, SH - 18], S); for (let k = bx + 4; k < bx + bw - 4; k += 7) R(c, k, SH - 13, 3, 3, '#ffb050'); }
      // watch towers
      for (const tx of [90, 420, 760]) {
        line(c, tx - 9, SH - 2, tx - 4, SH - 46, S, 2); line(c, tx + 9, SH - 2, tx + 4, SH - 46, S, 2);
        line(c, tx - 8, SH - 12, tx + 6, SH - 30, S); line(c, tx + 8, SH - 12, tx - 6, SH - 30, S);
        R(c, tx - 9, SH - 56, 18, 11, S); poly(c, [tx - 12, SH - 56, tx, SH - 64, tx + 12, SH - 56], S);
        R(c, tx - 6, SH - 53, 12, 3, '#ffd080'); R(c, tx + 4, SH - 53, 3, 2, '#fff6d0');
      }
      // radar dish
      const rx = 565;
      R(c, rx - 1, SH - 40, 3, 40, S); poly(c, [rx - 8, SH, rx, SH - 20, rx + 8, SH], S);
      c.save(); c.translate(rx, SH - 46); c.rotate(-0.5); c.fillStyle = S; c.beginPath(); c.ellipse(0, 0, 16, 6, 0, 0, Math.PI); c.fill(); c.fillRect(-1, -12, 2, 12); c.restore();
      // water tower, flag, antennas with red lights
      R(c, 878, SH - 54, 24, 16, S); oval(c, 890, SH - 54, 12, 4, S); line(c, 880, SH - 38, 876, SH - 2, S, 2); line(c, 900, SH - 38, 904, SH - 2, S, 2); line(c, 878, SH - 20, 902, SH - 36, S);
      R(c, 470, SH - 50, 1, 50, S); poly(c, [471, SH - 50, 484, SH - 47, 471, SH - 43], S);
      for (const ax of [300, 610, 990]) { R(c, ax, SH - 62, 2, 62, S); line(c, ax - 6, SH - 2, ax, SH - 40, S); line(c, ax + 7, SH - 2, ax + 1, SH - 40, S); R(c, ax, SH - 64, 2, 2, '#ff3a2a'); }
    });
    // the fence along the front
    for (let x = 0; x < SW; x += 8) { R(c, x, SH - 15, 1, 15, S); P(c, x - 1, SH - 16, S); P(c, x + 1, SH - 16, S); }
    for (const y of [SH - 14, SH - 9, SH - 4]) R(c, 0, y, SW, 1, S);
    R(c, 0, SH - 2, SW, 2, S);
  }]);

  // ==== ITEMS (bright, kid-friendly, readable from far away) =============================================
  spr('health', 28, 20, {}, (c) => {
    R(c, 10, 1, 8, 2, '#8a9096'); R(c, 10, 1, 2, 4, '#8a9096'); R(c, 16, 1, 2, 4, '#8a9096');
    R(c, 1, 4, 26, 15, '#e6e9e4'); R(c, 1, 4, 26, 3, '#ffffff'); R(c, 1, 15, 26, 4, '#c2c7c0'); R(c, 24, 4, 3, 15, '#c8ccc6');
    R(c, 1, 7, 26, 1, '#a8aea6');
    R(c, 11, 8, 6, 10, '#127a36'); R(c, 8, 10, 12, 6, '#127a36');
    R(c, 12, 9, 4, 8, '#2fcc5e'); R(c, 9, 11, 10, 4, '#2fcc5e'); R(c, 12, 9, 2, 2, '#b4ffca');
    R(c, 3, 9, 2, 4, '#8a9096'); R(c, 23, 9, 2, 4, '#8a9096');
  });
  spr('medkit', 40, 30, {}, (c) => {
    c.strokeStyle = '#3a3e44'; c.lineWidth = 2; c.beginPath(); c.moveTo(12, 10); c.bezierCurveTo(12, 1, 28, 1, 28, 10); c.stroke();
    fillRR(c, 2, 8, 36, 21, 5, '#e4e8e2'); fillRR(c, 3, 9, 34, 6, 3, '#ffffff'); R(c, 4, 24, 32, 4, '#c0c6be');
    R(c, 2, 12, 36, 2, '#22a04a'); R(c, 4, 12, 32, 1, '#5ae07a');
    P(c, 30, 11, '#c8ccd0'); R(c, 30, 12, 2, 3, '#8a9096');
    R(c, 16, 15, 8, 12, '#127a36'); R(c, 14, 17, 12, 8, '#127a36');
    R(c, 17, 16, 6, 10, '#2fd060'); R(c, 15, 18, 10, 6, '#2fd060'); R(c, 17, 16, 2, 2, '#b4ffca');
    R(c, 5, 16, 6, 9, '#d4d8d2'); R(c, 29, 16, 6, 9, '#d4d8d2');
  });
  spr('armor', 34, 36, {}, (c) => {
    const B = '#2f6fd8', L = '#6aa8ff', D = '#1b3f8a';
    poly(c, [7, 2, 13, 2, 14, 9, 20, 9, 21, 2, 27, 2, 28, 11, 32, 14, 32, 34, 2, 34, 2, 14, 6, 11], B);
    poly(c, [7, 2, 13, 2, 14, 9, 11, 12, 8, 12], L); poly(c, [27, 2, 21, 2, 20, 9, 23, 12, 26, 12], D);
    R(c, 5, 15, 11, 16, '#3a80e8'); R(c, 18, 15, 11, 16, '#2a62c4'); R(c, 5, 15, 11, 1, L); R(c, 18, 15, 11, 1, '#4a8af0');
    R(c, 16, 10, 2, 24, D); R(c, 16, 12, 1, 20, '#9ac4ff');
    R(c, 2, 29, 30, 3, D); R(c, 2, 29, 30, 1, '#4a8af0');
    poly(c, [8, 18, 13, 18, 13, 23, 10.5, 26, 8, 23], '#ffd23a'); P(c, 9, 19, '#fff6c0');
    R(c, 3, 16, 1, 12, L);
  });
  spr('bullets', 30, 20, {}, (c) => {
    R(c, 2, 4, 26, 6, '#2e3420');
    for (let i = 0; i < 7; i++) { const x = 4 + Math.round(i * 3.4); R(c, x, 5, 3, 5, '#d8a83a'); disc(c, x + 1.5, 4.5, 1.6, '#c06a2a'); P(c, x, 5, '#ffe08a'); }
    R(c, 1, 9, 28, 10, '#5a6a32'); R(c, 1, 9, 28, 1, '#8a9a58'); R(c, 1, 17, 28, 2, '#3e4a22'); R(c, 27, 9, 2, 10, '#46542a');
    ptext(c, 'AMMO', 4, 10, '#e8d050');
    R(c, 13, 1, 4, 3, '#3e4a22');
  });
  spr('shells', 30, 20, {}, (c) => {
    // an open box of red shells standing brass-end up, and one lying in front
    R(c, 2, 5, 26, 4, '#5a1410');
    for (let i = 0; i < 5; i++) {
      const x = 4 + i * 5;
      R(c, x, 4, 4, 7, '#d22a22'); R(c, x, 4, 1, 7, '#ff7a6a');
      R(c, x, 2, 4, 3, '#e8b830'); R(c, x, 2, 4, 1, '#fff0a0'); P(c, x + 2, 3, '#8a5a08');
    }
    R(c, 1, 9, 28, 10, '#c8342a'); R(c, 1, 9, 28, 1, '#f06a5a'); R(c, 1, 17, 28, 2, '#7a1a14'); R(c, 26, 9, 3, 10, '#9a2018');
    R(c, 4, 11, 19, 4, '#f4ece0'); R(c, 6, 12, 9, 2, '#d22a22'); R(c, 15, 12, 3, 2, '#e8b830');
    R(c, 9, 15, 13, 4, '#d22a22'); R(c, 9, 15, 13, 1, '#ff8a7a'); R(c, 5, 15, 4, 4, '#e8b830'); R(c, 5, 15, 4, 1, '#fff0a0'); P(c, 6, 17, '#8a5a08');
  });
  spr('rockets', 34, 26, {}, (c) => {
    const rocket = (x, top) => {
      R(c, x - 3, top + 5, 6, 24 - top - 6, '#5a6a3a'); R(c, x - 3, top + 5, 2, 24 - top - 6, '#7e8e56'); R(c, x + 2, top + 5, 1, 24 - top - 6, '#3a4626');
      poly(c, [x - 3, top + 6, x, top, x + 3, top + 6], '#e8502a'); P(c, x - 1, top + 3, '#ffb08a');
      R(c, x - 3, top + 9, 6, 2, '#f0c030');
      poly(c, [x - 3, 18, x - 6, 24, x - 3, 24], '#3e4a26'); poly(c, [x + 3, 18, x + 6, 24, x + 3, 24], '#3e4a26');
      R(c, x - 2, 23, 4, 2, '#2a2a2a');
    };
    rocket(8, 4); rocket(26, 4); rocket(17, 1);
  });
  spr('fuel', 26, 32, {}, (c) => {
    R(c, 7, 1, 11, 2, '#8a1a14'); R(c, 7, 1, 2, 6, '#8a1a14'); R(c, 16, 1, 2, 6, '#8a1a14'); R(c, 11, 1, 3, 6, '#8a1a14');
    R(c, 19, 2, 5, 5, '#e0b020'); R(c, 19, 2, 5, 1, '#fff07a');
    fillRR(c, 2, 6, 22, 25, 3, '#d0302a');
    R(c, 3, 7, 3, 23, '#ff6a5a'); R(c, 20, 7, 3, 23, '#8a1a14');
    line(c, 7, 11, 19, 26, '#a82018', 2); line(c, 19, 11, 7, 26, '#a82018', 2);
    line(c, 7, 10, 19, 25, '#ff7a6a'); line(c, 19, 10, 7, 25, '#ff7a6a');
    R(c, 2, 28, 22, 2, '#7a1a14');
  });
  spr('cells', 28, 22, {}, (c) => {
    R(c, 6, 2, 4, 3, '#c8ced4'); R(c, 18, 2, 4, 3, '#c8ced4');
    R(c, 1, 5, 26, 16, '#2a3038'); R(c, 1, 5, 26, 1, '#5a646e'); R(c, 1, 19, 26, 2, '#181c22');
    for (let i = 0; i < 3; i++) { const x = 4 + i * 7; R(c, x, 7, 5, 11, '#1a8ad0'); R(c, x + 1, 7, 3, 11, '#5ad8ff'); R(c, x + 2, 8, 1, 9, '#e0faff'); }
    poly(c, [24, 8, 21, 13, 23, 13, 21, 18, 26, 12, 24, 12, 26, 8], '#ffe14a');
  }, { after: (p) => ditherGlow(p, 14, 12, 12, 16, '#5ad8ff', 4) });
  spr('grenades', 30, 24, {}, (c) => {
    for (const [x, y] of [[8, 11], [22, 11], [15, 9]]) {
      oval(c, x, y, 5.5, 6, '#2a6a1e'); oval(c, x - 0.5, y - 0.5, 4.5, 5, '#46a830');
      R(c, x - 5, y, 11, 1, '#22561a'); R(c, x, y - 5, 1, 11, '#22561a'); R(c, x - 3, y - 4, 2, 2, '#b8f09a');
      R(c, x - 1, y - 9, 3, 4, '#a8aeb6'); R(c, x + 2, y - 8, 1, 6, '#c8ced4'); P(c, x - 2, y - 9, '#f0d040'); P(c, x - 3, y - 8, '#f0d040');
    }
    R(c, 1, 15, 28, 8, '#8a7040'); R(c, 1, 15, 28, 1, '#c0a060'); R(c, 1, 21, 28, 2, '#4a3a20');
    R(c, 1, 18, 28, 2, '#f0c030'); R(c, 3, 16, 1, 6, '#5a4626'); R(c, 26, 16, 1, 6, '#5a4626');
  });
  function coin(c, sq, flip) {
    const cx = 10, cy = 10;
    if (sq < 0.3) {
      R(c, 8, 1, 4, 18, '#8a5e0c'); R(c, 9, 1, 2, 18, '#ffcf3a'); R(c, 9, 1, 1, 18, '#fff0a0');
      for (let y = 2; y < 18; y += 2) P(c, 8, y, '#5a3a06');
      return;
    }
    const rx = 9 * sq;
    if (sq < 1) oval(c, cx + (flip ? -1.5 : 1.5), cy, rx, 9, '#8a5e0c');
    oval(c, cx, cy, rx, 9, '#b07c12'); oval(c, cx, cy, rx - 1.4 * sq, 7.6, '#ffcf3a');
    oval(c, cx, cy, rx * 0.62, 5.6, '#e8ac24');
    c.save(); c.translate(cx, cy); c.scale(sq, 1); star(c, 0, 0.3, 4.6, 2, 5, '#ffe680'); c.restore();
    oval(c, cx - rx * 0.45 * (flip ? -1 : 1), cy - 4.5, Math.max(1, rx * 0.22), 1.6, '#fff6c8');
  }
  spr('coin0', 20, 20, { h: 0.18 }, (c) => coin(c, 1, false));
  spr('coin1', 20, 20, { h: 0.18 }, (c) => coin(c, 0.55, false));
  spr('coin2', 20, 20, { h: 0.18 }, (c) => coin(c, 0.15, false));
  spr('coin3', 20, 20, { h: 0.18 }, (c) => coin(c, 0.55, true));
  spr('coinpile', 36, 24, {}, (c, r) => {
    const rows = [[22, 8], [19, 7], [16, 6], [13, 4], [10, 3], [7, 1]];
    rows.forEach(([y, n], k) => {
      for (let i = 0; i < n; i++) {
        const x = 18 + (i - (n - 1) / 2) * 4.2 + (r() - 0.5) * 1.5;
        oval(c, x, y + 0.8, 3.6, 1.9, '#8a5e0c'); oval(c, x, y, 3.6, 1.9, '#ffcf3a'); oval(c, x, y, 2.2, 1, '#e8ac24'); P(c, Math.round(x - 2), Math.round(y - 1), '#fff6c8');
      }
    });
    for (const x of [7, 29]) { oval(c, x, 17, 3.6, 4.6, '#b07c12'); oval(c, x, 17, 2.6, 3.6, '#ffcf3a'); P(c, x - 1, 15, '#fff6c8'); }
  }, { after: (p) => { sparkle(p, 6, 5, '#fff0a0'); sparkle(p, 31, 8, '#fff0a0'); sparkle(p, 22, 2, '#fff0a0'); } });
  function keycard(c, lt, mid, dk) {
    R(c, 8, 1, 6, 7, '#b8bec6'); R(c, 9, 2, 4, 2, '#2a2e34'); R(c, 8, 1, 6, 1, '#e8ecf0'); R(c, 13, 1, 1, 7, '#6a7078');
    fillRR(c, 3, 7, 16, 20, 2, mid);
    R(c, 4, 8, 14, 4, lt); R(c, 9, 9, 4, 1, dk);
    R(c, 5, 14, 5, 6, '#f4f4f0'); disc(c, 7.5, 16, 1.5, '#7a8088'); R(c, 6, 18, 3, 2, '#7a8088');
    R(c, 12, 14, 4, 3, '#e8c040'); R(c, 12, 15, 4, 1, '#a88010'); R(c, 13, 14, 1, 3, '#a88010');
    R(c, 4, 22, 14, 2, dk); R(c, 4, 8, 1, 17, lt);
  }
  const keyGlow = (col) => (p) => { ditherGlow(p, 11, 15, 12, 14, col, 4); sparkle(p, 2, 4, col); sparkle(p, 20, 20, col); };
  spr('key_red', 22, 28, {}, (c) => keycard(c, '#ff8a7a', '#e0302a', '#7a1410'), { after: keyGlow('#ff8a7a') });
  spr('key_blue', 22, 28, {}, (c) => keycard(c, '#8ac8ff', '#2a74e0', '#123a7a'), { after: keyGlow('#8ac8ff') });
  spr('key_yellow', 22, 28, {}, (c) => keycard(c, '#fff28a', '#f0c21e', '#8a6a08'), { after: keyGlow('#fff28a') });

  // ==== DECORATIONS =========================================================================================
  function barrelBody(c, lt, mid, dk) {
    for (let x = 2; x < 34; x++) {
      const t = (x - 2) / 31, b = clamp(0.3 + Math.sin(t * Math.PI) * 0.7 - (t > 0.55 ? (t - 0.55) * 0.9 : 0) + (Math.abs(t - 0.3) < 0.06 ? 0.25 : 0), 0, 1);
      c.fillStyle = b > 0.5 ? mix(mid, lt, (b - 0.5) * 2) : mix(dk, mid, b * 2); c.fillRect(x, 6, 1, 40);
    }
    for (const y of [6, 17, 34, 44]) { R(c, 2, y, 32, 2, 'rgba(0,0,0,0.35)'); R(c, 2, y, 32, 1, 'rgba(255,255,255,0.25)'); }
    oval(c, 18, 6, 16, 4, dk); oval(c, 18, 6, 14, 3, mid); oval(c, 18, 6.5, 12, 2.2, sh(dk, 0.2));
    oval(c, 24, 5.5, 2.5, 1.2, '#9aa0a8'); P(c, 23, 5, '#e0e4e8');
    oval(c, 18, 45, 16, 2.5, dk);
  }
  spr('barrel', 36, 48, { r: 0.3 }, (c) => {
    barrelBody(c, '#ff6a50', '#d02a20', '#6a1410');
    poly(c, [18, 20, 27, 26, 18, 32, 9, 26], '#1a1a1a'); poly(c, [18, 21.5, 25.5, 26, 18, 30.5, 10.5, 26], '#ffd23a');
    poly(c, [16, 29, 15, 26, 17, 27, 17, 23, 20, 27, 20, 25, 22, 29], '#1a1a1a');
  });
  spr('barrel_toxic', 36, 48, { r: 0.3 }, (c) => {
    barrelBody(c, '#7ae04a', '#3a9a2a', '#1a4a12');
    disc(c, 18, 26, 6, '#1a1a1a'); disc(c, 18, 26, 5, '#ffd23a');
    for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 3; disc(c, 18 + Math.cos(a) * 2.6, 26 + Math.sin(a) * 2.6, 1.6, '#1a1a1a'); }
    disc(c, 18, 26, 0.9, '#ffd23a');
    // glowing goo over the lid
    oval(c, 14, 5, 7, 2.5, '#8aff4a'); oval(c, 13, 4.5, 4, 1.2, '#d4ffa8');
    for (const [x, L] of [[8, 9], [12, 5], [17, 13], [22, 4]]) { R(c, x, 6, 2, L, '#8aff4a'); disc(c, x + 1, 6 + L, 1.4, '#8aff4a'); P(c, x, 7, '#d4ffa8'); }
  });
  spr('crate', 52, 52, { r: 0.35 }, (c, r) => {
    poly(c, [5, 1, 47, 1, 50, 9, 2, 9], '#c08e58');
    for (let x = 9; x < 46; x += 9) line(c, x, 2, x - 1, 8, '#8a6034');
    R(c, 2, 9, 48, 42, '#8a5e33');
    for (let i = 0; i < 4; i++) { R(c, 7, 14 + i * 9, 38, 8, sh('#9a6a3a', (r() - 0.5) * 0.2)); R(c, 7, 21 + i * 9, 38, 1, '#5a3a1c'); }
    line(c, 8, 45, 44, 15, '#a87a48', 4); line(c, 8, 44, 43, 15, '#c8985e');
    R(c, 2, 9, 48, 5, '#a87a48'); R(c, 2, 46, 48, 5, '#a87a48'); R(c, 2, 9, 5, 42, '#a87a48'); R(c, 45, 9, 5, 42, '#9a6c3c');
    R(c, 2, 9, 48, 1, '#d8a870'); R(c, 2, 50, 48, 1, '#5a3a1c'); R(c, 7, 14, 38, 1, '#5a3a1c');
    for (const [x, y] of [[4, 11], [47, 11], [4, 48], [47, 48]]) P(c, x, y, '#2a2420');
  });
  spr('trashcan', 30, 40, { r: 0.22 }, (c) => {
    poly(c, [3, 11, 27, 11, 25, 38, 5, 38], '#8a9096');
    for (let x = 6; x < 25; x += 4) { line(c, x, 12, x + (x < 15 ? 0.5 : -0.5), 37, '#6a7076'); line(c, x + 1, 12, x + 1, 37, '#b0b6bc'); }
    R(c, 3, 12, 3, 26, 'rgba(255,255,255,0.2)');
    R(c, 5, 36, 20, 2, '#4a4e54');
    oval(c, 15, 7, 13, 3.5, '#3a3a40'); poly(c, [5, 6, 9, 3, 12, 6], '#1a1a1e');
    oval(c, 15, 10, 14, 3, '#9aa0a6'); oval(c, 15, 9, 12, 2, '#c0c6cc'); R(c, 12, 6, 6, 2, '#6a7076');
    poly(c, [20, 8, 27, 4, 25, 9], '#e8d040'); P(c, 26, 5, '#8a6a10');
  });
  spr('plant', 36, 56, { r: 0.2 }, (c) => {
    const leaf = (x, y, len, ang, col, lt) => {
      c.save(); c.translate(x, y); c.rotate(ang);
      c.fillStyle = col; c.beginPath(); c.ellipse(0, -len / 2, len * 0.22, len / 2, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = lt; c.fillRect(-0.5, -len + 2, 1, len - 3);
      c.restore();
    };
    for (const [a, L, col] of [[-1.1, 20, '#24602a'], [1.1, 20, '#24602a'], [-0.7, 26, '#2e7a32'], [0.7, 26, '#2e7a32'], [-0.3, 30, '#3a9a3e'], [0.3, 28, '#3a9a3e'], [0, 24, '#4ab04a']]) leaf(18, 38, L, a, col, '#7ad06a');
    poly(c, [8, 38, 28, 38, 25, 54, 11, 54], '#b85a2a'); R(c, 7, 36, 22, 4, '#d0703a'); R(c, 7, 36, 22, 1, '#f09a5a');
    R(c, 10, 40, 3, 13, '#d0703a'); R(c, 23, 40, 2, 13, '#8a3e1a');
  });
  spr('lamp_hang', 40, 40, { hang: true }, (c) => {
    R(c, 19, 0, 2, 18, '#2a2a2a'); R(c, 19, 0, 1, 18, '#5a5a5a');
    R(c, 17, 15, 6, 3, '#3a3a3a');
    poly(c, [16, 17, 24, 17, 31, 28, 9, 28], '#2e5a3a'); poly(c, [16, 17, 19, 17, 14, 28, 9, 28], '#4a8a5a');
    R(c, 8, 27, 24, 2, '#1e3a26');
    oval(c, 20, 30, 5, 3, '#ffd060'); oval(c, 20, 29.5, 3.5, 2, '#fffbe0');
  }, { after: (p) => {   // a cone of light under the shade
    for (let y = 33; y < 40; y++) { const hw = 5 + (y - 33) * 1.6; for (let x = Math.ceil(20 - hw); x < 20 + hw; x++) if (((x + y) & 1) === 0 && (y < 37 || ((x >> 1) + y) & 1)) pset(p, x, y, '#fff0b0'); }
  } });
  spr('chair', 32, 44, { r: 0.2 }, (c) => {
    fillRR(c, 6, 2, 20, 19, 4, '#2f62b8'); fillRR(c, 7, 3, 18, 16, 3, '#3a7ad8'); R(c, 9, 4, 14, 2, '#6aa0f0');
    R(c, 14, 20, 4, 5, '#9aa0a8');
    poly(c, [5, 24, 27, 24, 29, 30, 3, 30], '#2f62b8'); poly(c, [6, 24, 26, 24, 27, 26, 5, 26], '#5a90e8');
    line(c, 6, 30, 4, 42, '#b8bec6', 2); line(c, 26, 30, 28, 42, '#8a9098', 2); line(c, 11, 30, 12, 41, '#8a9098'); line(c, 21, 30, 20, 41, '#6a7078');
  });
  spr('desk', 70, 44, { r: 0.4 }, (c) => {
    // monitor, papers and a mug on top
    R(c, 11, 1, 20, 14, '#cfcabc'); R(c, 13, 3, 16, 10, '#123a24'); for (let y = 5; y < 12; y += 2) R(c, 15, y, 4 + (y * 3) % 9, 1, '#5aff8a');
    R(c, 18, 15, 6, 2, '#a8a294');
    R(c, 40, 11, 13, 4, '#f4f4f0'); R(c, 41, 10, 12, 1, '#e0e0d8'); R(c, 42, 12, 8, 1, '#9a9a9a');
    R(c, 57, 8, 5, 7, '#e0302a'); R(c, 62, 10, 2, 3, '#e0302a'); R(c, 57, 8, 5, 1, '#ff8a7a');
    poly(c, [3, 16, 67, 16, 69, 21, 1, 21], '#b8824a'); R(c, 1, 20, 68, 1, '#7a5230');
    R(c, 3, 21, 64, 22, '#7a5230'); R(c, 3, 21, 64, 1, '#9a6a3a');
    R(c, 7, 24, 32, 19, '#3a2614'); R(c, 7, 24, 32, 2, '#2a1a0c');
    for (let i = 0; i < 3; i++) { R(c, 43, 24 + i * 6, 21, 5, '#8a5e36'); R(c, 43, 24 + i * 6, 21, 1, '#b08050'); R(c, 51, 26 + i * 6, 5, 1, '#e0d0a0'); }
  });
  spr('vending', 50, 96, { r: 0.35 }, (c) => {
    R(c, 2, 2, 46, 93, '#1e4a9a'); R(c, 2, 2, 3, 93, '#3a6ac8'); R(c, 45, 2, 3, 93, '#12306a');
    R(c, 5, 3, 40, 6, '#bfe8ff'); R(c, 5, 3, 40, 1, '#ffffff');
    R(c, 6, 11, 28, 64, '#0e1620'); vgrad(c, 7, 12, 26, 62, [[0, '#d8ecff'], [1, '#8aa8c8']]);
    const cols = ['#e8302a', '#f0c02a', '#3ab05a', '#e87ab0', '#3a8ae8', '#f08a2a'];
    for (let row = 0; row < 5; row++) {
      const y = 14 + row * 12;
      for (let k = 0; k < 4; k++) { const col = cols[(row * 2 + k) % cols.length]; R(c, 8 + k * 6, y, 5, 8, col); R(c, 8 + k * 6, y, 5, 1, sh(col, 0.4)); R(c, 9 + k * 6, y + 3, 3, 2, '#ffffff'); }
      R(c, 7, y + 9, 26, 1, '#5a6a7a');
    }
    c.fillStyle = 'rgba(255,255,255,0.25)'; poly(c, [8, 12, 14, 12, 8, 30]);
    R(c, 35, 12, 8, 7, '#0a1a0a'); R(c, 36, 14, 6, 2, '#3aff6a');
    for (let y = 22; y < 50; y += 5) for (const x of [35, 39]) { R(c, x, y, 3, 3, '#c8ced4'); P(c, x, y, '#ffffff'); }
    R(c, 37, 54, 3, 6, '#0a0a0a'); R(c, 36, 62, 5, 3, '#c8ced4');
    R(c, 7, 79, 36, 10, '#0a0e14'); R(c, 8, 80, 34, 3, '#2a3a5a');
    R(c, 2, 90, 46, 5, '#12306a');
  });
  spr('bench', 80, 36, { r: 0.35 }, (c) => {
    for (const x of [7, 69]) { R(c, x, 4, 4, 31, '#2a2a2a'); R(c, x, 4, 1, 31, '#5a5a5a'); }
    for (let i = 0; i < 3; i++) { R(c, 3, 4 + i * 5, 74, 4, '#9a6a3a'); R(c, 3, 4 + i * 5, 74, 1, '#c8945a'); R(c, 3, 7 + i * 5, 74, 1, '#6a4422'); }
    poly(c, [2, 19, 78, 19, 79, 26, 1, 26], '#8a5e33');
    for (let i = 0; i < 3; i++) R(c, 1, 20 + i * 2, 78, 1, '#b8844e');
    R(c, 1, 26, 78, 2, '#5a3a1c');
    for (const x of [5, 71]) { R(c, x, 17, 4, 2, '#2a2a2a'); poly(c, [x - 1, 34, x + 1, 28, x + 3, 28, x + 5, 34], '#2a2a2a'); }
  });
  spr('bed', 90, 46, { r: 0.45 }, (c) => {
    // frame
    R(c, 3, 4, 3, 38, '#c8ced4'); R(c, 11, 8, 3, 34, '#c8ced4'); R(c, 3, 4, 11, 2, '#c8ced4'); R(c, 4, 12, 8, 1, '#9aa0a8'); R(c, 4, 18, 8, 1, '#9aa0a8');
    R(c, 3, 4, 1, 38, '#ffffff');
    R(c, 82, 16, 3, 26, '#c8ced4'); R(c, 76, 16, 9, 2, '#c8ced4'); R(c, 76, 16, 2, 14, '#c8ced4');
    R(c, 6, 31, 78, 4, '#9aa0a8'); R(c, 6, 31, 78, 1, '#d8dde2');
    for (const x of [16, 72]) { R(c, x, 35, 2, 5, '#6a7078'); disc(c, x + 1, 41.5, 3, '#2a2a2a'); P(c, x + 1, 41, '#8a8a8a'); }
    // mattress, pillow, blanket
    fillRR(c, 7, 22, 74, 9, 2, '#f2f4f6'); R(c, 7, 29, 74, 2, '#c8ccd0');
    fillRR(c, 9, 15, 20, 9, 4, '#ffffff'); R(c, 11, 21, 16, 2, '#d8dde2');
    fillRR(c, 30, 19, 51, 12, 3, '#6a9ad0'); R(c, 30, 19, 51, 2, '#9ac0e8'); R(c, 30, 27, 51, 2, '#4a7ab0');
    for (const x of [44, 60]) R(c, x, 21, 1, 7, '#4a7ab0');
    R(c, 28, 18, 3, 13, '#ffffff');
    R(c, 34, 13, 34, 2, '#b8bec6'); R(c, 34, 13, 2, 7, '#b8bec6'); R(c, 66, 13, 2, 7, '#b8bec6');
  });
  spr('wheelchair', 44, 46, { r: 0.25 }, (c) => {
    R(c, 6, 2, 6, 3, '#2a2a2a'); R(c, 9, 2, 3, 22, '#8a9098'); R(c, 11, 5, 4, 17, '#2a4a8a'); R(c, 11, 5, 1, 17, '#4a6aaa');
    // big wheel
    disc(c, 20, 30, 15, '#1e1e1e'); disc(c, 20, 30, 13, '#a8aeb4'); disc(c, 20, 30, 12, '#00000000');
    c.save(); c.globalCompositeOperation = 'destination-out'; disc(c, 20, 30, 11.5, '#000'); c.restore();
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; line(c, 20, 30, 20 + Math.cos(a) * 11, 30 + Math.sin(a) * 11, '#c8ced4'); }
    disc(c, 20, 30, 2.5, '#5a6068'); P(c, 19, 29, '#e0e4e8');
    R(c, 12, 19, 22, 4, '#2a4a8a'); R(c, 12, 19, 22, 1, '#5a7aba');
    R(c, 13, 13, 19, 2, '#5a6068'); R(c, 30, 13, 2, 7, '#5a6068');
    line(c, 32, 22, 37, 37, '#8a9098', 2); R(c, 35, 37, 8, 2, '#5a6068');
    line(c, 30, 23, 36, 40, '#8a9098'); disc(c, 37, 42, 3, '#1e1e1e'); P(c, 37, 42, '#8a9098');
  });
  spr('ivstand', 26, 84, { r: 0.12 }, (c) => {
    R(c, 12, 6, 2, 74, '#b8bec6'); R(c, 12, 6, 1, 74, '#ffffff');
    R(c, 4, 5, 18, 2, '#9aa0a8'); R(c, 4, 4, 1, 3, '#9aa0a8'); R(c, 21, 4, 1, 3, '#9aa0a8');
    fillRR(c, 1, 8, 10, 15, 3, '#e0f2f6'); R(c, 2, 14, 8, 8, '#9ad8ec'); R(c, 2, 9, 2, 12, '#ffffff'); R(c, 5, 7, 2, 2, '#c8ced4');
    R(c, 5, 23, 2, 4, '#e0f2f6'); R(c, 5, 25, 2, 1, '#9ad8ec');
    c.strokeStyle = '#d8e8ec'; c.lineWidth = 1; c.beginPath(); c.moveTo(6, 27); c.bezierCurveTo(4, 45, 18, 40, 20, 60); c.stroke();
    R(c, 14, 40, 9, 10, '#e8ecef'); R(c, 15, 41, 7, 4, '#1a3a2a'); R(c, 16, 42, 4, 1, '#5aff8a'); P(c, 20, 47, '#e8302a');
    line(c, 13, 78, 2, 81, '#6a7078', 2); line(c, 13, 78, 24, 81, '#6a7078', 2); line(c, 13, 78, 7, 82, '#8a9098'); line(c, 13, 78, 19, 82, '#8a9098');
    for (const x of [1, 6, 19, 23]) R(c, x, 82, 2, 2, '#1a1a1a');
  });
  function carSide(c, body, lt, dk, police) {
    R(c, 2, 30, 116, 18, body); fillRR(c, 2, 28, 116, 20, 6, body);
    poly(c, [30, 29, 42, 12, 84, 12, 98, 29], body);
    poly(c, [34, 28, 45, 15, 61, 15, 61, 28], '#2a3a4e'); poly(c, [64, 28, 64, 15, 81, 15, 93, 28], '#2a3a4e');
    poly(c, [36, 27, 46, 16, 50, 16, 40, 27], 'rgba(200,230,255,0.35)'); poly(c, [66, 27, 66, 20, 70, 16, 72, 16, 66, 27], 'rgba(200,230,255,0.3)');
    R(c, 61, 14, 3, 15, body);
    R(c, 2, 30, 116, 2, lt); R(c, 42, 12, 42, 1, lt); R(c, 2, 42, 116, 6, dk);
    if (police) {
      R(c, 30, 33, 66, 8, '#1e3f8a'); R(c, 30, 33, 66, 1, '#4a6ac8');
      R(c, 50, 7, 22, 5, '#2a2a2a'); R(c, 51, 7, 10, 4, '#e0302a'); R(c, 61, 7, 10, 4, '#2a6ae0'); R(c, 52, 8, 4, 1, '#ffb0a8'); R(c, 63, 8, 4, 1, '#a8c8ff');
    }
    R(c, 62, 29, 1, 13, dk); R(c, 98, 29, 1, 13, dk); R(c, 30, 29, 1, 13, dk);
    R(c, 52, 33, 5, 1, '#d8dde2'); R(c, 86, 33, 5, 1, '#d8dde2');
    R(c, 113, 31, 5, 5, '#fff4c0'); R(c, 113, 31, 5, 1, '#ffffff'); R(c, 2, 31, 4, 5, '#e02a2a');
    R(c, 0 + 1, 40, 8, 4, '#3a3a3a'); R(c, 111, 40, 8, 4, '#3a3a3a');
    R(c, 94, 24, 4, 3, dk);
    for (const x of [28, 94]) { disc(c, x, 48, 13, '#0e0e10'); }
    for (const x of [28, 94]) { disc(c, x, 48, 11, '#1a1a1c'); disc(c, x, 48, 6, '#9aa0a8'); disc(c, x, 48, 4.5, '#6a7078'); disc(c, x, 48, 2, '#c8ced4'); P(c, x - 3, 45, '#e0e4e8'); }
  }
  spr('car', 120, 60, { r: 0.5 }, (c) => { carSide(c, '#b8342a', '#e8685a', '#7a1a14'); R(c, 70, 36, 4, 3, '#7a4a20'); R(c, 20, 38, 3, 2, '#7a4a20'); });
  spr('car_blue', 120, 60, { r: 0.5 }, (c) => carSide(c, '#2f62c0', '#6a9af0', '#163a7a'));
  spr('police', 120, 60, { r: 0.5 }, (c) => carSide(c, '#e8ecf0', '#ffffff', '#8a9098', true),
    { after: (p) => { ditherGlow(p, 56, 8, 3, 9, '#ff6a5a', 2); ditherGlow(p, 66, 8, 3, 9, '#6a9aff', 2); } });
  spr('hydrant', 24, 34, { r: 0.15 }, (c) => {
    R(c, 10, 2, 4, 3, '#8a1a14');
    oval(c, 12, 8, 6, 4, '#d0302a'); oval(c, 11, 7, 3, 2, '#ff7a6a');
    R(c, 6, 9, 12, 21, '#d0302a'); R(c, 7, 9, 3, 21, '#ff6a5a'); R(c, 16, 9, 2, 21, '#8a1a14');
    R(c, 5, 10, 14, 2, '#a82018');
    R(c, 2, 15, 4, 6, '#d0302a'); R(c, 1, 16, 2, 4, '#e8e0d0'); R(c, 18, 15, 4, 6, '#d0302a'); R(c, 21, 16, 2, 4, '#e8e0d0');
    R(c, 9, 17, 6, 5, '#a82018'); R(c, 10, 18, 4, 3, '#e8e0d0');
    R(c, 4, 29, 16, 4, '#a82018'); R(c, 4, 29, 16, 1, '#ff6a5a');
  });
  spr('streetlamp', 36, 180, { r: 0.12 }, (c) => {
    R(c, 22, 18, 4, 150, '#2a3a32'); R(c, 23, 18, 1, 150, '#5a7a6a');
    poly(c, [18, 179, 30, 179, 28, 160, 20, 160], '#2a3a32'); R(c, 19, 166, 10, 2, '#4a6a5a'); R(c, 20, 160, 1, 19, '#5a7a6a');
    R(c, 20, 100, 8, 3, '#2a3a32');
    c.strokeStyle = '#2a3a32'; c.lineWidth = 3; c.beginPath(); c.moveTo(24, 20); c.quadraticCurveTo(24, 6, 12, 10); c.stroke();
    poly(c, [3, 12, 19, 12, 16, 8, 6, 8], '#1e2a24'); R(c, 2, 12, 18, 2, '#1e2a24');
    oval(c, 11, 15, 7, 2.2, '#ffe080'); oval(c, 11, 14.5, 5, 1.4, '#ffffff');
  }, { after: (p) => { ditherGlow(p, 11, 15, 4, 12, '#ffe8a0', 2); ditherGlow(p, 11, 18, 12, 18, '#ffe8a0', 4); } });
  spr('cone', 22, 30, { r: 0.12 }, (c) => {
    poly(c, [9, 1, 13, 1, 18, 26, 4, 26], '#ff7a1a');
    c.save(); c.beginPath(); c.moveTo(9, 1); c.lineTo(13, 1); c.lineTo(18, 26); c.lineTo(4, 26); c.closePath(); c.clip();
    R(c, 0, 8, 22, 4, '#f4f4f4'); R(c, 0, 16, 22, 4, '#f4f4f4'); R(c, 0, 0, 9, 30, 'rgba(255,255,255,0.2)'); R(c, 14, 0, 8, 30, 'rgba(0,0,0,0.18)');
    c.restore();
    poly(c, [1, 26, 21, 26, 20, 29, 2, 29], '#2a2a2a'); R(c, 2, 26, 18, 1, '#5a5a5a');
  });
  spr('tree', 120, 180, { r: 0.35 }, (c, r) => {
    poly(c, [52, 179, 70, 179, 65, 130, 68, 92, 56, 92, 56, 130], '#5a3a22');
    poly(c, [52, 179, 58, 179, 58, 130, 56, 92, 56, 130], '#7a5232');
    for (let y = 100; y < 176; y += 7) line(c, 59 + (y % 3), y, 61 + (y % 3), y + 4, '#3e2814');
    line(c, 60, 110, 40, 86, '#5a3a22', 4); line(c, 62, 104, 84, 82, '#5a3a22', 4); line(c, 61, 96, 62, 70, '#5a3a22', 4);
    const blobs = [];
    for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()); blobs.push([60 + Math.cos(a) * d * 44, 66 + Math.sin(a) * d * 50, 9 + r() * 10]); }
    for (const [x, y, s] of blobs) disc(c, x, y, s, '#1e4a1e');
    for (const [x, y, s] of blobs) if (y < 96) disc(c, x - 2, y - 3, s * 0.8, '#2e6a2a');
    for (const [x, y, s] of blobs) if (x < 70 && y < 80) disc(c, x - 4, y - 5, s * 0.55, '#4a8a3a');
    for (const [x, y, s] of blobs) if (x < 56 && y < 60) disc(c, x - 5, y - 6, s * 0.3, '#6aaa4a');
  });
  spr('dumpster', 90, 56, { r: 0.45 }, (c) => {
    oval(c, 30, 12, 12, 6, '#1a1a1e'); oval(c, 52, 11, 10, 6, '#22222a'); P(c, 27, 9, '#6a6a7a'); P(c, 50, 8, '#6a6a7a');
    poly(c, [3, 13, 87, 13, 83, 48, 7, 48], '#2e6a3a');
    for (let x = 12; x < 80; x += 12) { R(c, x, 15, 3, 32, '#24542e'); R(c, x, 15, 1, 32, '#4a8a5a'); }
    R(c, 3, 13, 84, 2, '#4a8a5a'); R(c, 7, 44, 76, 4, '#1e4a26');
    poly(c, [1, 13, 45, 13, 45, 4, 3, 9], '#24542e'); R(c, 3, 9, 1, 4, '#4a8a5a');
    R(c, 45, 11, 43, 3, '#24542e'); R(c, 45, 11, 43, 1, '#4a8a5a');
    R(c, 0 + 1, 24, 3, 8, '#5a6068'); R(c, 86, 24, 3, 8, '#5a6068');
    for (const x of [14, 76]) { disc(c, x, 51, 4.5, '#1a1a1a'); P(c, x, 51, '#8a8a8a'); }
    R(c, 20, 30, 5, 4, '#7a4a1a'); R(c, 60, 22, 4, 3, '#7a4a1a');
  });
  spr('turnstile', 50, 52, { r: 0.3 }, (c) => {
    poly(c, [4, 14, 30, 14, 32, 18, 2, 18], '#d8dde2');
    R(c, 2, 18, 30, 32, '#8a9098'); R(c, 2, 18, 30, 1, '#e0e4e8'); R(c, 2, 18, 2, 32, '#b8bec4'); R(c, 29, 18, 3, 32, '#5a6066');
    R(c, 10, 14, 10, 3, '#2a2e34'); R(c, 11, 15, 3, 1, '#3aff6a'); R(c, 16, 15, 2, 1, '#2a6a3a');
    R(c, 7, 24, 18, 10, '#5a6066'); ptext(c, '>', 13, 25, '#3aff6a');
    disc(c, 33, 26, 4, '#5a6066'); disc(c, 33, 26, 2, '#c8ced4');
    R(c, 33, 25, 15, 3, '#d8dde2'); R(c, 33, 25, 15, 1, '#ffffff'); line(c, 33, 27, 42, 38, '#b8bec4', 3); line(c, 33, 25, 37, 18, '#9aa0a8', 3);
    R(c, 2, 48, 30, 2, '#3a3e44');
  });
  spr('column', 50, 110, { r: 0.4 }, (c) => {
    for (let x = 6; x < 44; x++) { const t = (x - 6) / 37, b = clamp(0.3 + Math.sin(t * Math.PI) * 0.7 - (t > 0.6 ? (t - 0.6) * 0.6 : 0), 0, 1); c.fillStyle = mix('#5a5650', '#c8c2b4', b); c.fillRect(x, 8, 1, 94); }
    for (let y = 20; y < 100; y += 16) R(c, 6, y, 38, 1, 'rgba(60,56,50,0.35)');
    line(c, 30, 40, 27, 52, '#5a5650'); line(c, 27, 52, 29, 60, '#5a5650');
    for (const [y, h] of [[1, 8], [101, 8]]) {
      for (let x = 2; x < 48; x++) { const t = (x - 2) / 45, b = clamp(0.3 + Math.sin(t * Math.PI) * 0.7, 0, 1); c.fillStyle = mix('#4a4640', '#d8d2c4', b); c.fillRect(x, y, 1, h); }
      R(c, 2, y, 46, 1, 'rgba(255,255,255,0.4)'); R(c, 2, y + h - 1, 46, 1, 'rgba(0,0,0,0.4)');
    }
  });
  spr('cart', 50, 50, { r: 0.25 }, (c) => {
    c.save(); c.beginPath(); c.moveTo(6, 10); c.lineTo(42, 10); c.lineTo(39, 34); c.lineTo(11, 34); c.closePath(); c.clip();
    c.fillStyle = '#b8bec6';
    for (let x = 6; x < 44; x += 4) c.fillRect(x, 10, 1, 25);
    for (let y = 10; y < 35; y += 4) c.fillRect(6, y, 38, 1);
    c.restore();
    line(c, 6, 10, 42, 10, '#d8dde2', 2); line(c, 6, 10, 11, 34, '#9aa0a8', 2); line(c, 42, 10, 39, 34, '#9aa0a8', 2); line(c, 11, 34, 39, 34, '#9aa0a8', 2);
    line(c, 42, 10, 46, 4, '#9aa0a8', 2); R(c, 43, 2, 6, 3, '#e0302a');
    line(c, 13, 35, 12, 44, '#8a9098', 2); line(c, 37, 35, 39, 44, '#8a9098', 2); line(c, 9, 44, 42, 44, '#8a9098', 2);
    for (const x of [11, 40]) { disc(c, x, 47, 2.6, '#1a1a1a'); P(c, x, 47, '#8a8a8a'); }
  });
  spr('fountain', 100, 60, { r: 0.5 }, (c, r) => {
    R(c, 3, 44, 94, 14, '#b0a898'); for (let x = 3; x < 97; x += 8) R(c, x, 46, 1, 12, '#8a8274'); R(c, 3, 56, 94, 2, '#7a7264');
    oval(c, 50, 44, 47, 11, '#d0c8b8'); oval(c, 50, 44, 43, 8.5, '#2a8ab0'); oval(c, 50, 43, 38, 6, '#3aa8c8');
    for (let i = 0; i < 14; i++) { const a = r() * Math.PI * 2, d = 10 + r() * 24; R(c, Math.round(50 + Math.cos(a) * d), Math.round(43 + Math.sin(a) * d * 0.17), 3, 1, '#8ad8f0'); }
    for (const [x, y] of [[38, 46], [60, 45], [44, 41]]) P(c, x, y, '#ffd23a');
    R(c, 46, 22, 8, 22, '#c8c0b0'); R(c, 46, 22, 2, 22, '#e8e0d0'); R(c, 52, 22, 2, 22, '#8a8274');
    oval(c, 50, 22, 14, 4, '#d8d0c0'); oval(c, 50, 21, 11, 2.5, '#3aa8c8');
    R(c, 49, 3, 2, 18, '#e0f8ff');
    for (const s of [-1, 1]) for (let k = 0; k < 14; k++) { const t = k / 13, x = 50 + s * (2 + t * 32), y = 5 + t * t * 34 - t * 6; R(c, Math.round(x), Math.round(y), 2, 2, k & 1 ? '#bfeaff' : '#ffffff'); }
  });
  spr('palm', 90, 170, { r: 0.25 }, (c) => {
    R(c, 26, 146, 38, 23, '#8a6a4a'); R(c, 24, 144, 42, 5, '#a8865e'); R(c, 24, 144, 42, 1, '#d0b088'); R(c, 26, 160, 38, 1, '#6a4e34');
    for (let i = 0; i < 18; i++) { const t = i / 18, y = 145 - i * 6, x = 45 + Math.sin(t * 2.2) * 5; poly(c, [x - 4.5, y, x + 4.5, y, x + 3.5, y - 6, x - 3.5, y - 6], i & 1 ? '#7a5a3a' : '#8e6a44'); R(c, Math.round(x - 4), y - 1, 8, 1, '#5a3e26'); }
    const crown = [49, 40];
    const frond = (ang, len, col) => {
      c.strokeStyle = col; c.lineWidth = 3.5; c.beginPath(); c.moveTo(crown[0], crown[1]);
      const ex = crown[0] + Math.cos(ang) * len, ey = crown[1] + Math.sin(ang) * len * 0.55 + len * 0.35;
      const mx = crown[0] + Math.cos(ang) * len * 0.5, my = crown[1] + Math.sin(ang) * len * 0.5 - 8;
      c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
      c.lineWidth = 2.5;
      for (let k = 2; k < 13; k++) {
        const t = k / 12, px = (1 - t) * (1 - t) * crown[0] + 2 * (1 - t) * t * mx + t * t * ex, py = (1 - t) * (1 - t) * crown[1] + 2 * (1 - t) * t * my + t * t * ey;
        c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(ang + 1.2) * 7 * (1 - t * 0.5), py + 6); c.moveTo(px, py); c.lineTo(px + Math.cos(ang - 1.2) * 7 * (1 - t * 0.5), py + 6); c.stroke();
      }
    };
    for (const [a, l, col] of [[Math.PI + 0.45, 40, '#1e5a22'], [-0.45, 40, '#1e5a22'], [Math.PI + 0.05, 46, '#2a6e2a'], [0.05, 46, '#2a6e2a'], [Math.PI - 0.5, 38, '#2e7a2e'], [0.5, 38, '#2e7a2e'], [-Math.PI / 2 - 0.7, 34, '#3a9a3a'], [-Math.PI / 2 + 0.7, 34, '#3a9a3a'], [-Math.PI / 2, 26, '#4aaa44']]) frond(a, l, col);
    for (const [x, y] of [[46, 44], [52, 45], [49, 47]]) disc(c, x, y, 3, '#6a4a22');
  });
  spr('kiosk', 80, 90, { r: 0.45 }, (c) => {
    for (const [x, col] of [[20, '#e8302a'], [32, '#3a8ae8'], [44, '#f0c02a'], [58, '#4ab86a'], [26, '#e87ab8']]) {
      const y = x === 26 ? 7 : 9;
      line(c, x, y + 5, 40, 22, '#d8d8d8'); disc(c, x, y, 5, col); P(c, x - 2, y - 2, '#ffffff'); P(c, x, y + 5, col);
    }
    for (let k = 0; k < 8; k++) poly(c, [6 + k * 9, 22, 15 + k * 9, 22, 13 + k * 8.4 + 4, 13, 8 + k * 8.4, 13], k & 1 ? '#f4f4f0' : '#f0c02a');
    R(c, 6, 21, 68, 3, '#c89a1a');
    for (let k = 0; k < 8; k++) disc(c, 10.5 + k * 9, 24, 4.5, k & 1 ? '#f4f4f0' : '#f0c02a');
    R(c, 9, 24, 3, 30, '#9aa0a8'); R(c, 68, 24, 3, 30, '#9aa0a8');
    R(c, 6, 52, 68, 4, '#e8e0d0'); R(c, 6, 52, 68, 1, '#ffffff');
    for (const [x, col] of [[16, '#e87ab8'], [30, '#f0c02a'], [44, '#4ab86a'], [58, '#3a8ae8']]) {
      R(c, x - 5, 40, 10, 12, '#d8eef4'); R(c, x - 5, 38, 10, 2, '#9aa0a8');
      for (let k = 0; k < 6; k++) disc(c, x - 2 + (k % 3) * 2.2, 43 + Math.floor(k / 3) * 4, 1.4, col);
      R(c, x - 4, 41, 1, 10, '#ffffff');
    }
    R(c, 8, 56, 64, 26, '#e8302a'); R(c, 8, 56, 64, 2, '#ff7a6a'); R(c, 8, 80, 64, 2, '#8a1a14');
    ctext(c, 'CANDY', 40, 63, '#ffffff', 1, 1, '#8a1a14');
    for (let x = 12; x < 70; x += 8) disc(c, x, 76, 1.5, '#ffd23a');
    for (const x of [16, 64]) { disc(c, x, 85, 4, '#1a1a1a'); P(c, x, 85, '#8a8a8a'); }
  });
  spr('cafe_table', 50, 46, { r: 0.3 }, (c) => {
    for (const s of [-1, 1]) {
      const bx = s < 0 ? 3 : 44;
      R(c, bx, 10, 3, 20, '#2a2a2a'); R(c, s < 0 ? 3 : 36, 27, 11, 3, '#3a3a3a'); R(c, s < 0 ? 3 : 36, 27, 11, 1, '#6a6a6a');
      line(c, s < 0 ? 4 : 45, 30, s < 0 ? 4 : 45, 44, '#2a2a2a'); line(c, s < 0 ? 12 : 37, 30, s < 0 ? 13 : 36, 44, '#2a2a2a');
    }
    R(c, 23, 20, 4, 21, '#3a3a3a'); R(c, 23, 20, 1, 21, '#7a7a7a'); oval(c, 25, 42, 9, 2.5, '#2a2a2a');
    oval(c, 25, 19, 17, 4.5, '#9a9488'); oval(c, 25, 18, 17, 4, '#ece6da'); oval(c, 22, 17, 9, 2, '#ffffff');
    R(c, 28, 12, 4, 5, '#ffffff'); R(c, 32, 13, 1, 2, '#ffffff'); R(c, 28, 12, 4, 1, '#6a3a1a'); line(c, 20, 16, 21, 11, '#e8302a'); R(c, 18, 13, 4, 4, '#f0c02a');
  });
  spr('slime_puddle', 64, 16, { flat: true, h: 0.12 }, (c, r) => {
    oval(c, 32, 9, 30, 6, '#2a7a1a');
    for (let i = 0; i < 7; i++) oval(c, 6 + r() * 52, 6 + r() * 6, 5 + r() * 5, 2.5 + r() * 2, '#2a7a1a');
    oval(c, 32, 8.5, 26, 4.5, '#4ac02a'); oval(c, 30, 8, 18, 3, '#6ae03a');
    oval(c, 24, 7, 6, 1.2, '#c8ff8a'); P(c, 44, 9, '#c8ff8a');
    for (const [x, y] of [[16, 9], [40, 7], [50, 10]]) { disc(c, x, y, 1.8, '#8af05a'); P(c, x - 1, y - 1, '#ffffff'); }
  });
  spr('tank', 140, 80, { r: 0.5 }, (c) => {
    // antenna, turret and gun
    line(c, 52, 24, 46, 1, '#2a2e22');
    fillRR(c, 42, 22, 56, 21, 7, '#4e5834'); fillRR(c, 44, 23, 52, 6, 4, '#6a7648'); R(c, 42, 38, 56, 5, '#3a4226');
    R(c, 96, 29, 40, 5, '#4e5834'); R(c, 96, 29, 40, 1, '#7a8656'); R(c, 96, 33, 40, 1, '#2e3420');
    R(c, 131, 27, 8, 9, '#3e4628'); R(c, 131, 27, 8, 1, '#6a7648');
    oval(c, 62, 22, 9, 3, '#3a4226'); oval(c, 62, 21, 7, 2, '#5a6640');
    ptext(c, '07', 70, 28, '#c8c090');
    // hull and tracks
    poly(c, [8, 54, 132, 54, 126, 41, 16, 41], '#56603a'); R(c, 16, 41, 110, 2, '#7a8656');
    fillRR(c, 4, 52, 132, 26, 12, '#24261e');
    for (let x = 8; x < 134; x += 5) { R(c, x, 52, 3, 2, '#3a3c30'); R(c, x, 76, 3, 2, '#3a3c30'); }
    for (let k = 0; k < 7; k++) { const x = 18 + k * 17.3; disc(c, x, 65, 8, '#3e4234'); disc(c, x, 65, 6.5, '#5a5e4c'); disc(c, x, 65, 2.5, '#2a2c22'); P(c, x - 3, 62, '#8a8e7a'); }
    R(c, 10, 52, 120, 2, '#56603a');
    for (const [x, y] of [[30, 60], [100, 72], [70, 58]]) R(c, x, y, 6, 3, '#5a4628');
  });
  spr('computer', 44, 56, { r: 0.25 }, (c, r) => {
    R(c, 4, 31, 36, 24, '#bcc2c8'); R(c, 4, 31, 36, 1, '#e8ecf0'); R(c, 38, 31, 2, 24, '#7a8088');
    for (let y = 36; y < 52; y += 3) R(c, 7, y, 14, 1, '#7a8088');
    for (let k = 0; k < 6; k++) R(c, 25 + (k % 3) * 4, 36 + Math.floor(k / 3) * 4, 2, 2, pickR(r, ['#3aff6a', '#ff3a3a', '#ffd23a']));
    R(c, 24, 46, 12, 5, '#2a2e34'); R(c, 25, 47, 4, 1, '#3a9aff');
    poly(c, [2, 31, 42, 31, 40, 27, 4, 27], '#8a9098');
    poly(c, [9, 29, 35, 29, 36, 31, 8, 31], '#e8e4d8'); for (let x = 10; x < 34; x += 2) P(c, x, 30, '#9a968a');
    R(c, 8, 2, 28, 24, '#d8d4c8'); R(c, 8, 2, 28, 1, '#ffffff'); R(c, 34, 2, 2, 24, '#9a968a');
    R(c, 11, 5, 22, 16, '#042010');
    for (let y = 7; y < 19; y += 2) R(c, 13, y, 3 + Math.floor(r() * 16), 1, '#4cff7a');
    R(c, 13, 18, 2, 1, '#ffffff');
    poly(c, [12, 6, 17, 6, 12, 11], 'rgba(255,255,255,0.15)');
    R(c, 18, 22, 8, 2, '#3aff6a'); R(c, 14, 26, 16, 1, '#9a968a');
  });
  // A glass specimen tube from the lab: glowing green liquid, bubbles, and something curled up inside.
  spr('specimen', 40, 96, { r: 0.3 }, (c, r) => {
    R(c, 3, 84, 34, 12, '#3a4048'); R(c, 3, 84, 34, 2, '#6a727c'); R(c, 35, 84, 2, 12, '#22262c');
    R(c, 8, 89, 6, 3, '#ffd23a'); R(c, 16, 89, 6, 3, '#202428'); R(c, 24, 89, 6, 3, '#ffd23a');
    R(c, 5, 10, 30, 74, '#0a3a1a');
    for (let y = 12; y < 84; y++) { const k = y / 84; R(c, 6, y, 28, 1, `rgb(${30 + k * 20},${200 - k * 60},${70 - k * 20})`); }
    R(c, 6, 14, 28, 2, '#5aff8a');
    c.fillStyle = '#0e2a16';   // the thing inside
    c.beginPath(); c.ellipse(20, 52, 8, 14, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(20, 36, 6, 0, Math.PI * 2); c.fill();
    R(c, 12, 60, 4, 12, '#0e2a16'); R(c, 24, 58, 4, 14, '#0e2a16');
    R(c, 17, 35, 2, 2, '#ffff40'); R(c, 22, 35, 2, 2, '#ffff40');   // glowing eyes
    for (let k = 0; k < 9; k++) { const bx = 8 + Math.floor(r() * 24), by = 18 + Math.floor(r() * 62); R(c, bx, by, 2, 2, '#b8ffcc'); }
    R(c, 8, 12, 3, 70, 'rgba(255,255,255,0.35)'); R(c, 29, 12, 2, 70, 'rgba(255,255,255,0.18)');
    R(c, 4, 10, 1, 74, '#1a2a20'); R(c, 35, 10, 1, 74, '#1a2a20');
    R(c, 2, 2, 36, 9, '#3a4048'); R(c, 2, 2, 36, 2, '#7a828c'); R(c, 36, 2, 2, 9, '#22262c');
    R(c, 17, 0, 6, 3, '#555c66');
  });
  // A sewer pump tank: a big riveted metal drum with pipes and a pressure gauge.
  spr('pumptank', 56, 70, { r: 0.4 }, (c, r) => {
    R(c, 6, 8, 44, 58, '#4a5a52');
    for (let x = 6; x < 50; x++) { const k = (x - 6) / 44; const g = Math.round(70 + Math.sin(k * Math.PI) * 50); R(c, x, 10, 1, 54, `rgb(${g - 10},${g + 6},${g - 4})`); }
    R(c, 4, 6, 48, 6, '#3a4640'); R(c, 4, 6, 48, 2, '#7a8a80'); R(c, 4, 62, 48, 6, '#2a332e'); R(c, 4, 62, 48, 1, '#5a6a60');
    for (const y of [24, 44]) { R(c, 6, y, 44, 2, '#2e3832'); for (let x = 9; x < 48; x += 6) R(c, x, y - 2, 2, 2, '#9aaaa0'); }
    for (let k = 0; k < 6; k++) R(c, 8 + Math.floor(r() * 40), 26 + Math.floor(r() * 30), 2, 4 + Math.floor(r() * 6), '#7a4a2a');   // rust drips
    c.fillStyle = '#e8e4d8'; c.beginPath(); c.arc(28, 34, 7, 0, Math.PI * 2); c.fill();   // the gauge
    c.strokeStyle = '#2a2e34'; c.lineWidth = 2; c.beginPath(); c.arc(28, 34, 7, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#e0302a'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(28, 34); c.lineTo(32, 29); c.stroke();
    R(c, 0, 50, 8, 7, '#5a6a62'); R(c, 0, 50, 8, 2, '#8a9a90'); R(c, 48, 16, 8, 7, '#5a6a62'); R(c, 48, 16, 8, 2, '#8a9a90');
    R(c, 22, 0, 12, 8, '#3a4640'); R(c, 20, 0, 16, 2, '#7a8a80');
    R(c, 12, 12, 3, 48, 'rgba(255,255,255,0.12)');
  });
  spr('sandbags', 80, 40, { r: 0.4 }, (c, r) => {
    const bag = (x, y) => {
      const col = pickR(r, ['#a8946a', '#9c8860', '#b09c72', '#94825c']);
      fillRR(c, x, y, 19, 12, 5, col); c.fillStyle = sh(col, 0.2); rr(c, x + 2, y + 1, 15, 4, 2); c.fill();
      R(c, x + 3, y + 10, 13, 1, sh(col, -0.3)); R(c, x + 3, y + 2, 1, 8, sh(col, -0.25));
    };
    for (let i = 0; i < 4; i++) bag(1 + i * 19.5, 27);
    for (let i = 0; i < 3; i++) bag(11 + i * 19.5, 15);
    for (let i = 0; i < 2; i++) bag(21 + i * 19.5, 3);
  });
  spr('jeep', 120, 70, { r: 0.5 }, (c) => {
    const O = '#5a6a3a', L = '#7e8e56', D = '#3a4626';
    disc(c, 9, 42, 9, '#1a1a1a'); disc(c, 9, 42, 5, '#4a4e44');
    poly(c, [28, 34, 32, 14, 76, 14, 78, 34], '#7a7a52'); R(c, 32, 14, 44, 2, '#9a9a6a');
    for (const x of [44, 60]) R(c, x, 15, 1, 19, '#5a5a3a');
    R(c, 36, 19, 18, 9, '#2a3238'); R(c, 56, 19, 16, 9, '#2a3238'); line(c, 38, 26, 42, 20, 'rgba(255,255,255,0.3)');
    R(c, 80, 16, 3, 20, D); R(c, 80, 16, 14, 2, D); R(c, 82, 18, 11, 14, '#3a4a5a'); line(c, 84, 30, 89, 19, 'rgba(255,255,255,0.3)');
    R(c, 4, 34, 112, 20, O); R(c, 4, 34, 112, 2, L); R(c, 4, 50, 112, 4, D);
    R(c, 94, 34, 22, 3, L); R(c, 96, 36, 1, 16, D);
    for (let x = 100; x < 114; x += 3) R(c, x, 40, 1, 8, D);
    disc(c, 113, 39, 2.5, '#fff4c0');
    ptext(c, '07', 54, 39, '#c8c090');
    for (const x of [30, 92]) { disc(c, x, 56, 15, '#0e0e10'); }
    for (const x of [30, 92]) { disc(c, x, 56, 13, '#1e1e1e'); disc(c, x, 56, 7, '#5a6a3a'); disc(c, x, 56, 3, '#2e3420'); P(c, x - 3, 53, '#9aa06a'); }
    R(c, 108, 50, 10, 4, '#2a2a2a');
  });

  // ==== EFFECTS ===========================================================================================
  function blob(c, r, cx, cy, rad, col, rough = 0.22, n = 22) {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = rad * (1 + (r() - 0.5) * 2 * rough); pts.push(cx + Math.cos(a) * d, cy + Math.sin(a) * d); }
    poly(c, pts, col);
  }
  const fx = { outline: 0.45 };
  spr('ex0', 64, 64, { h: 0.9 }, (c, r) => {
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 + r() * 0.3; line(c, 32 + Math.cos(a) * 12, 34 + Math.sin(a) * 12, 32 + Math.cos(a) * (18 + r() * 8), 34 + Math.sin(a) * (18 + r() * 8), '#ffd23a', 2); }
    blob(c, r, 32, 34, 14, '#ff5a1a'); blob(c, r, 32, 34, 10, '#ffb02a'); blob(c, r, 32, 34, 6, '#fff4c0', 0.15);
  }, fx);
  spr('ex1', 64, 64, { h: 0.9 }, (c, r) => {
    for (const [dx, dy, s] of [[-12, 4, 12], [12, 6, 12], [0, -10, 13], [-8, -6, 10], [9, -6, 10]]) blob(c, r, 32 + dx, 34 + dy, s, '#d8401a');
    blob(c, r, 32, 34, 21, '#e84a1a'); blob(c, r, 32, 33, 17, '#ff8a1a'); blob(c, r, 31, 32, 11, '#ffd23a'); blob(c, r, 31, 31, 5.5, '#fffbe0', 0.15);
    for (let k = 0; k < 8; k++) { const a = r() * Math.PI * 2, d = 24 + r() * 6; R(c, Math.round(32 + Math.cos(a) * d), Math.round(34 + Math.sin(a) * d), 2, 2, '#ffd23a'); }
  }, fx);
  spr('ex2', 64, 64, { h: 0.9 }, (c, r) => {
    for (const [dx, dy, s] of [[-14, -8, 11], [12, -12, 12], [0, -18, 10], [-16, 8, 10], [16, 8, 10]]) blob(c, r, 32 + dx, 32 + dy, s, '#5a3a30');
    blob(c, r, 32, 33, 25, '#c8361a'); blob(c, r, 33, 35, 19, '#f0701a'); blob(c, r, 33, 37, 12, '#ffb02a'); blob(c, r, 33, 38, 6, '#ffe680');
    for (const [dx, dy, s] of [[-10, -14, 7], [8, -16, 8], [-18, -2, 6]]) blob(c, r, 32 + dx, 32 + dy, s, '#6a4a3a');
    for (let k = 0; k < 10; k++) { const a = r() * Math.PI * 2, d = 26 + r() * 5; R(c, Math.round(32 + Math.cos(a) * d), Math.round(33 + Math.sin(a) * d), 2, 2, k & 1 ? '#ffb02a' : '#ff5a1a'); }
  }, fx);
  spr('ex3', 64, 64, { h: 0.9 }, (c, r) => {
    for (const [dx, dy, s] of [[-12, 0, 13], [12, -2, 13], [0, -12, 14], [-6, 10, 11], [8, 10, 11], [0, 0, 16]]) blob(c, r, 32 + dx, 32 + dy, s, '#4a4440');
    for (const [dx, dy, s] of [[-12, -3, 8], [10, -6, 9], [-2, -15, 9], [2, -2, 9]]) blob(c, r, 31 + dx, 30 + dy, s, '#6e665e');
    for (const [dx, dy, s] of [[-14, -6, 4], [7, -9, 5], [-4, -18, 5]]) blob(c, r, 31 + dx, 30 + dy, s, '#8e867c');
    for (let k = 0; k < 8; k++) R(c, Math.round(20 + r() * 24), Math.round(24 + r() * 22), 1, 1, '#ff8a2a');
  }, { outline: 0.6 });
  spr('puff', 24, 24, { h: 0.22 }, (c, r) => {
    for (const [x, y, s] of [[9, 13, 6], [15, 12, 6], [12, 8, 5.5], [12, 15, 6]]) disc(c, x, y, s, '#6e6e6e');
    for (const [x, y, s] of [[9, 11, 4], [13, 7, 3.5], [15, 10, 3.5]]) disc(c, x, y, s, '#9a9a9a');
    for (const [x, y, s] of [[8, 10, 2], [12, 6, 1.5]]) disc(c, x, y, s, '#c8c8c8');
  }, { outline: 0.6 });
  spr('spark', 12, 12, { h: 0.1 }, (c) => {
    R(c, 5, 1, 2, 10, '#ffb020'); R(c, 1, 5, 10, 2, '#ffb020');
    for (const [x, y] of [[3, 3], [8, 3], [3, 8], [8, 8]]) P(c, x, y, '#ffd23a');
    R(c, 5, 3, 2, 6, '#ffe680'); R(c, 3, 5, 6, 2, '#ffe680'); R(c, 5, 5, 2, 2, '#ffffff');
  }, { outline: 0.6 });
  spr('goo', 40, 12, { flat: true, h: 0.1 }, (c, r) => {
    oval(c, 20, 6, 15, 4, '#2e8a1a');
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + r() * 0.4; oval(c, 20 + Math.cos(a) * 14, 6 + Math.sin(a) * 3.5, 3 + r() * 2, 1.6 + r(), '#2e8a1a'); }
    for (const [x, y] of [[3, 4], [37, 8], [33, 2], [6, 10]]) disc(c, x, y, 1.2, '#2e8a1a');
    oval(c, 20, 5.5, 11, 2.8, '#5ad02a'); oval(c, 17, 5, 5, 1.2, '#b8ff8a');
  });
  spr('acid', 16, 16, { h: 0.15 }, (c) => {
    disc(c, 8, 8, 6, '#2aa01a'); disc(c, 8, 8, 4.6, '#6aef3a'); disc(c, 7, 7, 2.2, '#e0ffc0'); P(c, 6, 6, '#ffffff');
  }, { outline: 0.4, after: (p) => ditherGlow(p, 8, 8, 6.5, 8, '#8aff5a', 2) });
  spr('rocket', 20, 20, { h: 0.18 }, (c) => {
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; line(c, 10, 10, 10 + Math.cos(a) * 8.5, 10 + Math.sin(a) * 8.5, '#6a7078', 3); }
    disc(c, 10, 10, 5.5, '#3a3e44'); disc(c, 10, 10, 4, '#ff7a1a'); disc(c, 10, 10, 2.6, '#ffd23a'); disc(c, 10, 10, 1.3, '#ffffff');
  }, { outline: 0.35, after: (p) => ditherGlow(p, 10, 10, 6, 9, '#ffb02a', 2) });
  spr('fireball', 24, 24, { h: 0.22 }, (c, r) => {
    for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + (r() - 0.5) * 2.4; blob(c, r, 12 + Math.cos(a) * 6, 12 + Math.sin(a) * 6, 3.5, '#e0401a', 0.3, 10); }
    blob(c, r, 12, 12, 9.5, '#e0401a', 0.2); blob(c, r, 12, 12.5, 7, '#ff9a1a', 0.18); blob(c, r, 12, 13, 4.4, '#ffe060', 0.15); disc(c, 12, 13, 2, '#ffffff');
  }, { outline: 0.45 });
  function flame(c, r) {
    for (let k = 0; k < 7; k++) { const x = 16 + (r() - 0.5) * 14, y = 18 + (r() - 0.5) * 10, s = 5 + r() * 4; blob(c, r, x, y, s, '#d8341a', 0.3, 12); poly(c, [x - s * 0.7, y, x + (r() - 0.5) * 4, y - s * 2.2, x + s * 0.7, y], '#d8341a'); }
    for (let k = 0; k < 5; k++) { const x = 16 + (r() - 0.5) * 10, y = 20 + (r() - 0.5) * 6, s = 3.5 + r() * 3; blob(c, r, x, y, s, '#ff8a1a', 0.3, 12); poly(c, [x - s * 0.6, y, x + (r() - 0.5) * 3, y - s * 1.9, x + s * 0.6, y], '#ff8a1a'); }
    for (let k = 0; k < 3; k++) { const x = 16 + (r() - 0.5) * 6, y = 21 + (r() - 0.5) * 4; blob(c, r, x, y, 2.5 + r() * 1.5, '#ffe060', 0.25, 10); }
    disc(c, 16, 22, 1.5, '#ffffff');
  }
  spr('flame0', 32, 32, { h: 0.32 }, (c, r) => flame(c, r), { outline: 0.45 });
  spr('flame1', 32, 32, { h: 0.32 }, (c, r) => flame(c, r), { outline: 0.45 });
  spr('syringe', 36, 16, { h: 0.15 }, (c) => {
    R(c, 1, 3, 2, 10, '#b8bec6'); R(c, 3, 7, 6, 2, '#9aa0a8');
    R(c, 8, 2, 2, 12, '#c8ced4');
    R(c, 10, 4, 18, 8, '#e4f2f6'); R(c, 15, 5, 13, 6, '#5ae86a'); R(c, 15, 5, 13, 1, '#b8ffc0'); R(c, 10, 5, 4, 1, '#ffffff');
    for (let x = 12; x < 27; x += 3) R(c, x, 4, 1, 2, '#5a6068');
    R(c, 28, 6, 3, 4, '#c8ced4'); R(c, 31, 7, 4, 2, '#e8eef2'); P(c, 35, 7, '#ffffff');
  });
  spr('beam', 10, 10, { h: 0.09 }, (c) => { disc(c, 5, 5, 4.2, '#ff2a2a'); disc(c, 5, 5, 2.8, '#ff9a8a'); disc(c, 5, 5, 1.4, '#ffffff'); }, { outline: 0.5 });
  spr('grenade', 12, 14, { h: 0.13 }, (c) => {
    oval(c, 6, 8.5, 4.6, 5, '#2e6a22'); oval(c, 5.5, 8, 3.4, 3.8, '#4a9a34'); R(c, 2, 8, 9, 1, '#24501a'); R(c, 6, 4, 1, 9, '#24501a'); P(c, 4, 6, '#b8f09a');
    R(c, 5, 1, 3, 3, '#9aa0a8'); R(c, 8, 2, 1, 6, '#c8ced4'); P(c, 3, 1, '#e0c040'); P(c, 4, 2, '#e0c040');
  });

  // ==== makeTextures: draw everything (seeded, so the same every time) ===================================
  return function makeTextures() {
    const t0 = performance.now();
    for (const [name, o, f] of TEX_DEFS) {
      const c = newCtx(N, N), r = seeded(hashStr(name));
      f(c, r); TEX[name] = texPic(c, r, o);
    }
    for (const [name, f] of SKY_DEFS) {
      const c = newCtx(SW, SH), r = seeded(hashStr('sky_' + name));
      f(c, r); SKY[name] = texPic(c, r, { grain: 0.025 });
    }
    for (const [name, w, h, info, f, o] of SPR_DEFS) {
      const c = newCtx(w, h), r = seeded(hashStr(name));
      f(c, r, w, h);
      const p = picFromCanvas(c.canvas);
      if (o.outline !== false) outline(p, o.outline || 0.28);
      if (o.after) o.after(p, r);
      SPR[name] = p;
      SPR_INFO[name] = { h: info.h || Math.round(h / PPU * 1000) / 1000, r: info.r || 0, hang: !!info.hang, flat: !!info.flat };
    }
    return performance.now() - t0;   // milliseconds it took
  };
})();
