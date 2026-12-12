'use strict';
// Jacob's Zombie Outbreak (Part 3) - the inside of the pickup truck on The Highway, seen from the driver's seat.
//
// drawCarView(c, s) draws on the 480x270 weapon layer, first (on the cleared layer), before the gun: js/gunart.js
// draws the right hand and the gun on top at the bottom right. s = { t (seconds), speed (cells/s, negative =
// reversing), steer (-1 left .. 1 right), hp (0..1), flash (0..1, a gunshot), look (radians the view is turned from
// the truck's heading, + = right), hand (optional: false = no left hand on the wheel, e.g. while a two-handed gun's own
// left hand holds it) }.
//
// How it works: the cab is pixel art made once by a tiny rasteriser (polygons filled at pixel centres, a few
// hand-picked shades per material with a little ordered dithering, a dark ink line where one part sits in front of
// another, and a dark outline), so its pixels are as chunky and crisp as the gun's. It is cached in canvases:
//   back:  the hood (seen through the windscreen),
//   front: the dashboard, the gauges' faces, the radio, the windscreen pillars, the sun visor, the rear-view mirror,
//          and past each pillar (only seen when you look sideways) the door sill and the side mirror,
//   roof:  the roof lining along the top of the screen (it is all round you, so it doesn't slide),
//   wheel: the steering wheel with the left gloved hand and the hoodie sleeve, one picture per steering step,
//   cracks: three stages of cracked glass in the windscreen's corners.
// Each frame only adds the live bits: the speedometer and rev needles, the lit warning lights, street lights
// gliding over the hood and through the mirror, and the warm glow of a gunshot.
// Looking sideways (|look| > 0.5) slides the whole cab the other way, squeezing and fading it, so you see out of the
// side window; past about 1.4 rad it is gone.
// Top-level name: drawCarView only; everything else lives in drawCarView.kit's closure.

function drawCarView(c, s) { drawCarView.kit(c, s || {}); }

drawCarView.kit = (() => {
  const PAD = 112;                       // the cab pictures reach this far past each side of the screen
  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const hsh = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const angDif = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  // ---- Colours: ramps from shadow to shine, 0xAABBGGRR like the game's Pics ---------------------------------------
  const col = h => { const n = parseInt(h.slice(1), 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >>> 16)) >>> 0; };
  const ramp = (...hs) => hs.map(col);
  const C = {
    ink: col('#08080d'),
    plastic: ramp('#07080b', '#0d0f14', '#14171d', '#1b1f28', '#242a35', '#313845', '#465062'),
    cloth: ramp('#121218', '#1a1a22', '#23232d', '#2d2d39', '#393946', '#484857'),
    hood: ramp('#230406', '#3a0709', '#560b0d', '#741210', '#931a16', '#b2281f', '#d6513a', '#ff9878'),
    rubber: ramp('#09090b', '#0f0f12', '#16161a', '#1e1e23', '#28282e', '#35353d', '#4b4b55', '#6a6a76'),
    chrome: ramp('#2c3038', '#454b55', '#646c79', '#8a94a2', '#b2bcc8', '#d8dfe8', '#ffffff'),
    glove: ramp('#0d0b0a', '#171413', '#211d1b', '#2c2725', '#3a3330', '#4a423e', '#5c534e'),
    skin: ramp('#6e4329', '#8c5a3a', '#a9724d', '#c38b61', '#d8a479', '#e9bf94', '#f9dcb8'),
    navy: ramp('#080c18', '#0e1527', '#151f38', '#1d2a4a', '#27375f', '#344777', '#526aa0'),
    rib: ramp('#0a0f1d', '#111a30', '#1a2643', '#233357', '#2e416c', '#3c5285', '#5a74aa'),
    glass: ramp('#05070c', '#0a0f19', '#101828', '#18233a', '#24324f', '#3a4d70', '#7d93b8'),
    face: col('#040508'),
    tick: col('#8ff3ff'), tickDim: col('#2c8299'), tickRed: col('#ff4636'),
    teal: col('#3ff0c8'), tealDim: col('#167a66'), tealBg: col('#0b3a31'),
    crack: col('#d6e8ff'), crackDim: col('#7f93ad'),
  };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
  // a shade from a ramp at a fractional index, dithered between neighbours (D) or rounded (F)
  const D = (r, v, x, y) => r[cl(Math.floor(v + BAYER[(y & 3) * 4 + (x & 3)]), 0, r.length - 1)];
  const F = (r, v) => r[cl(Math.round(v), 0, r.length - 1)];

  // ---- A tiny rasteriser: a Uint32 picture in layer coordinates, with a part id per pixel --------------------------
  function Buf(x0, y0, w, h) {
    this.x0 = x0; this.y0 = y0; this.w = w; this.h = h;
    this.px = new Uint32Array(w * h); this.id = new Uint8Array(w * h); this.pid = 1;
  }
  Buf.prototype = {
    part() { if (this.pid < 255) this.pid++; return this; },
    put(x, y, v) {
      const bx = x - this.x0, by = y - this.y0;
      if (!v || bx < 0 || by < 0 || bx >= this.w || by >= this.h) return;
      const i = by * this.w + bx; this.px[i] = v; this.id[i] = this.pid;
    },
    get(x, y) {
      const bx = x - this.x0, by = y - this.y0;
      return bx < 0 || by < 0 || bx >= this.w || by >= this.h ? 0 : this.px[by * this.w + bx];
    },
    // a polygon [x0, y0, x1, y1, ...] filled at pixel centres; v = a colour or fn(x, y) -> colour (0 = leave it)
    poly(pts, v) {
      const n = pts.length >> 1, fn = typeof v === 'function', xs = [];
      let ya = Infinity, yb = -Infinity;
      for (let i = 1; i < pts.length; i += 2) { ya = Math.min(ya, pts[i]); yb = Math.max(yb, pts[i]); }
      ya = Math.max(this.y0, Math.floor(ya)); yb = Math.min(this.y0 + this.h - 1, Math.ceil(yb));
      for (let y = ya; y <= yb; y++) {
        const yc = y + 0.5; xs.length = 0;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const yi = pts[2 * i + 1], yj = pts[2 * j + 1];
          if ((yi <= yc) !== (yj <= yc)) xs.push(pts[2 * i] + (yc - yi) * (pts[2 * j] - pts[2 * i]) / (yj - yi));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = Math.max(this.x0, Math.ceil(xs[k] - 0.5)), xb = Math.min(this.x0 + this.w - 1, Math.floor(xs[k + 1] - 0.5));
          for (let x = xa; x <= xb; x++) this.put(x, y, fn ? v(x, y) : v);
        }
      }
      return this;
    },
    // ink: a dark line on a part wherever a part drawn later touches it; outline: a dark line round everything
    ink(v = C.ink) {
      const { w, h, px, id } = this, s = id.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, a = s[i];
        if (a && ((x > 0 && s[i - 1] > a) || (x < w - 1 && s[i + 1] > a) || (y > 0 && s[i - w] > a) || (y < h - 1 && s[i + w] > a))) px[i] = v;
      }
      return this;
    },
    outline(v = C.ink) {
      const { w, h, px } = this, s = px.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!s[i] && ((x > 0 && s[i - 1]) || (x < w - 1 && s[i + 1]) || (y > 0 && s[i - w]) || (y < h - 1 && s[i + w]))) px[i] = v;
      }
      return this;
    },
    // a canvas cropped to what was drawn: { cv, x, y } (x, y = its top left in layer coordinates)
    bake() {
      const { w, h, px } = this;
      let xa = w, ya = h, xb = -1, yb = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[y * w + x]) { if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y; }
      if (xb < 0) return null;
      const cw = xb - xa + 1, ch = yb - ya + 1, cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d'), d = cx.createImageData(cw, ch), o = new Uint32Array(d.data.buffer);
      for (let y = 0; y < ch; y++) o.set(px.subarray((y + ya) * w + xa, (y + ya) * w + xa + cw), y * cw);
      cx.putImageData(d, 0, 0);
      return { cv, x: this.x0 + xa, y: this.y0 + ya };
    },
  };
  // shapes as point lists
  function ellP(cx, cy, rx, ry, rot = 0, n = 20) {
    const p = [], cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
      p.push(cx + x * cr - y * sr, cy + x * sr + y * cr);
    }
    return p;
  }
  function rrP(x0, y0, x1, y1, r) {
    const p = [], cs = [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]];
    for (const [cx, cy, a0] of cs) for (let i = 0; i <= 3; i++) { const a = a0 + i / 3 * Math.PI / 2; p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    return p;
  }
  // a capsule from a to b, radius r
  function capP(ax, ay, bx, by, r, n = 6) {
    const a = Math.atan2(by - ay, bx - ax), p = [];
    for (let i = 0; i <= n; i++) { const t = a + Math.PI / 2 + i / n * Math.PI; p.push(ax + Math.cos(t) * r, ay + Math.sin(t) * r); }
    for (let i = 0; i <= n; i++) { const t = a - Math.PI / 2 + i / n * Math.PI; p.push(bx + Math.cos(t) * r, by + Math.sin(t) * r); }
    return p;
  }
  const mirX = pts => pts.map((v, i) => (i % 2 ? v : 480 - v));

  // ---- Layout (layer pixels; the screen's middle is x 240) -------------------------------------------------------
  const HOOD_Y = 183;                                     // the hood's front edge
  const DASH = x => 214 + 5 * ((x - 240) / 240) ** 2;     // where the windscreen meets the top of the dashboard
  const WX = 173, WY = 262, RX = 80, RY = 64, TH = 5;     // the steering wheel: centre, rim radii, half thickness
  const ROT = 80 * Math.PI / 180;                         // the wheel turns this far at full steer
  const STEPS = 32;                                       // wheel pictures from full left to full right
  const SPD = [143, 233, 15], TACH = [203, 233, 12];      // the speedometer and rev counter: centre x, y, radius
  const A0 = 0.75 * Math.PI, SWEEP = 1.5 * Math.PI;       // the dials run from bottom left, over the top, to bottom right
  const LIGHTS = { beam: [173, 210], turnL: [161, 210], turnR: [185, 210], engine: [173, 222], back: [173, 231] };
  const MIRROR = [198, 8, 282, 28];                       // the rear-view mirror's housing
  const SHOULDER = [26, 366];                             // the left arm comes from here (off screen)
  const L2 = [-0.55, -0.83];                              // the light comes from the top left
  const L3 = (() => { const v = [-0.45, -0.66, 0.6], l = Math.hypot(...v); return v.map(x => x / l); })();

  // ---- The hood ----------------------------------------------------------------------------------------------------
  const HOOD_FRONT = [62, 194, 70, 189, 80, 186, 104, 185, 204, 184.5, 211, HOOD_Y, 269, HOOD_Y, 276, 184.5, 376, 185, 400, 186, 410, 189, 418, 194];
  const frontY = x => {   // the hood's front edge at x
    const p = HOOD_FRONT;
    if (x <= p[0]) return p[1];
    for (let i = 0; i + 2 < p.length; i += 2) if (x <= p[i + 2]) return p[i + 1] + (p[i + 3] - p[i + 1]) * (x - p[i]) / (p[i + 2] - p[i]);
    return p[p.length - 1];
  };
  function makeBack() {
    const B = new Buf(-PAD, 170, 480 + PAD * 2, 70);
    const creaseL = y => 106 - (y - 185) * 2.7, creaseR = y => 374 + (y - 185) * 2.7;
    const domeL = y => 211 - (y - HOOD_Y) * 0.85, domeR = y => 269 + (y - HOOD_Y) * 0.85;
    const pts = [...HOOD_FRONT, 470, 204, 500, 212, 500, 236, -20, 236, -20, 212, 10, 204];
    B.poly(pts, (x, y) => {
      const e = y + 0.5 - frontY(x + 0.5);                      // rows below the front edge
      let v = 4.1 - (y - HOOD_Y) * 0.075;                      // brighter at the front: it reflects the sky
      if (e < 1.2) return F(C.hood, 7);
      if (e < 2.4) return F(C.hood, 5);
      if (e < 3.4) return F(C.hood, 3);
      const cL = creaseL(y), cR = creaseR(y), dL = domeL(y), dR = domeR(y);
      if (x < cL - 1 || x > cR + 1) v -= 0.8;                  // the fenders, turned a little away
      else if (Math.abs(x - cL) <= 1) return F(C.hood, x < cL ? 2 : 6);
      else if (Math.abs(x - cR) <= 1) return F(C.hood, x > cR ? 2 : 5);
      else if (x >= dL && x <= dR) {                           // the raised middle
        if (x < dL + 2) return F(C.hood, 6);
        if (x > dR - 2) return F(C.hood, 2);
        v += 0.45;
      }
      const s = x + (y - HOOD_Y) * 1.9;                        // soft streaks of shine
      if (s > 128 && s < 150) v += 1.3 * (1 - Math.abs(s - 139) / 11);
      if (s > 160 && s < 165) v += 0.9;
      const s2 = x - (y - HOOD_Y) * 1.6;
      if (s2 > 330 && s2 < 344) v += 0.8 * (1 - Math.abs(s2 - 337) / 7);
      return D(C.hood, v, x, y);
    });
    B.outline();
    // the rows of hood that can catch a passing street light: [y, first x, last x]
    const rows = [];
    for (let y = HOOD_Y + 2; y < 214; y++) {
      let a = 9999, b = -9999;
      for (let x = 30; x < 450; x++) if (B.get(x, y) && B.get(x, y) !== C.ink) { a = Math.min(a, x); b = Math.max(b, x); }
      if (b > a) rows.push([y, a, b]);
    }
    return { pic: B.bake(), rows };
  }

  // ---- The front: dashboard, gauges, radio, pillars, sun visor, mirrors ---------------------------------------------
  function dial(B, cx, cy, r, max, redFrom) {
    B.part().poly(ellP(cx, cy, r + 1.5, r + 1.5, 0, 28), (x, y) => {           // the chrome ring
      const a = Math.atan2(y + 0.5 - cy, x + 0.5 - cx), k = Math.cos(a - Math.atan2(L2[1], L2[0]));
      return D(C.chrome, 1.6 + k * 2.4, x, y);
    });
    B.part().poly(ellP(cx, cy, r - 0.5, r - 0.5, 0, 28), (x, y) => ((y + 0.5 - cy) / r < -0.55 ? F(C.plastic, 1) : C.face));
    for (let i = 0; i <= max * 2; i++) {                                       // the marks: the big ones glow
      const a = A0 + SWEEP * i / (max * 2), big = i % 2 === 0, red = i / 2 >= redFrom;
      const c0 = red ? C.tickRed : big ? C.tick : C.tickDim;
      const r0 = big ? r - 4.6 : r - 3.2;
      for (let q = r0; q <= r - 2; q += 0.7) B.put(Math.floor(cx + Math.cos(a) * q), Math.floor(cy + Math.sin(a) * q), c0);
    }
  }
  function makeFront() {
    const B = new Buf(-PAD, 0, 480 + PAD * 2, 270);
    // the dashboard: the gap at the glass, its top (seen at a slant), the near edge, then its face
    const dashTop = [];
    for (let x = -14; x <= 494; x += 8) dashTop.push(x, DASH(x));
    B.poly([...dashTop, 494, 270, -14, 270], (x, y) => {
      const r = y + 0.5 - DASH(x + 0.5);
      if (r < 1.6) return F(C.plastic, 0);
      if (r < 11) {
        if (r > 2.6 && r < 4.2 && ((x > 70 && x < 190) || (x > 290 && x < 410)) && x % 6 < 4) return F(C.plastic, 0);   // defroster slots
        return D(C.plastic, 2.3 + r * 0.11, x, y);
      }
      if (r < 12.2) return F(C.plastic, 5);
      if (r < 13.6) return F(C.plastic, 1);
      return D(C.plastic, 2.2 - (r - 14) * 0.035, x, y);
    });
    // the door sills past the pillars (seen when you look out of a side window)
    const sill = [-10, 222, -PAD - 4, 262, -PAD - 4, 274, -10, 274];
    for (const pts of [sill, mirX(sill)]) {
      B.part().poly(pts, (x, y) => {
        const top = 222 + (Math.abs(x - 240) - 250) * (40 / (PAD - 6)), r = y + 0.5 - top;
        return r < 1.5 ? F(C.plastic, 5) : r < 3 ? F(C.plastic, 3) : D(C.plastic, 2 - r * 0.02, x, y);
      });
    }
    // the binnacle over the gauges, and the dark panel they sit in
    const arch = [94, DASH(94) + 2, 100, 207, 110, 201, 128, 197, 173, 195, 218, 197, 236, 201, 246, 207, 252, DASH(252) + 2];
    B.part().poly(arch, (x, y) => (y < 199 + Math.abs(x - 173) * 0.05 ? F(C.plastic, 4) : D(C.plastic, 2.6 - (y - 195) * 0.05, x, y)));
    const lip = [104, 270, 104, 214, 112, 207, 130, 203, 173, 201.5, 216, 203, 234, 207, 242, 214, 242, 270];
    B.part().poly(lip, (x, y) => (y < 204 + Math.abs(x - 173) * 0.06 ? F(C.plastic, 3) : F(C.plastic, 0)));
    dial(B, SPD[0], SPD[1], SPD[2], 10, 8);
    dial(B, TACH[0], TACH[1], TACH[2], 7, 6);
    for (const k in LIGHTS) { const [x, y] = LIGHTS[k]; B.part().poly(rrP(x - 3, y - 2, x + 3, y + 2, 1), F(C.plastic, 1)); }   // unlit lenses
    // the radio in the middle (a lit display, buttons, two knobs; no words)
    B.part().poly(rrP(254, 223, 308, 259, 3), (x, y) => D(C.plastic, 3.4 - (y - 223) * 0.04, x, y));
    B.part().poly([261, 228, 301, 228, 301, 238, 261, 238], (x, y) => ((y === 232 || y === 233) && x > 264 && x < 298 && x % 5 !== 0 ? C.teal : (x + y) % 7 === 0 ? C.tealDim : C.tealBg));
    for (let i = 0; i < 4; i++) B.part().poly([269 + i * 6, 244, 273 + i * 6, 244, 273 + i * 6, 248, 269 + i * 6, 248], F(C.plastic, 5));
    for (const kx of [262, 300]) B.part().poly(ellP(kx, 251, 4, 4, 0, 14), (x, y) => D(C.chrome, 2.6 + ((x - kx) * L2[0] + (y - 251) * L2[1]) * 0.6, x, y));
    // air vents and the glovebox
    for (const [x0, x1] of [[34, 70], [324, 356], [404, 440]]) {
      B.part().poly(rrP(x0, 226, x1, 240, 2), F(C.plastic, 4));
      B.part().poly([x0 + 2, 228, x1 - 2, 228, x1 - 2, 238, x0 + 2, 238], (x, y) => ((y - 228) % 3 === 2 ? F(C.plastic, 3) : F(C.plastic, 0)));
    }
    B.part().poly(rrP(362, 246, 468, 274, 4), (x, y) => D(C.plastic, 2.5 - (y - 246) * 0.03, x, y));
    B.part().poly(rrP(408, 249, 428, 253, 1), F(C.chrome, 2));
    // side mirrors outside the side windows, on arms from the pillars
    const arm = [-12, 213, -40, 203, -42, 208, -12, 220];
    for (const m of [false, true]) {
      const X = m ? mirX : p => p;
      B.part().poly(X(arm), F(C.plastic, 3));
      B.part().poly(X(rrP(-82, 186, -38, 214, 6)), (x, y) => D(C.plastic, 3 - (y - 186) * 0.06, x, y));
      B.part().poly(X(rrP(-78, 189, -42, 211, 4)), (x, y) => {
        const s = (m ? 480 - x : x) + (y - 189) * 1.2;
        if (s > -62 && s < -56) return F(C.glass, 6);
        return D(C.glass, y < 199 ? 3.4 : 2.2 - (y - 199) * 0.06, x, y);
      });
    }
    // the windscreen pillars: lit along the edge that faces into the cab
    const pillar = [-12, 225, 26, 216, 58, -2, 28, -2];
    for (const m of [false, true]) {
      B.part().poly(m ? mirX(pillar) : pillar, (x, y) => {
        const t = cl(y / 216, 0, 1), xo = 28 + (-12 - 28) * t, xi = 58 + (26 - 58) * t;
        const xx = m ? 480 - x - 0.5 : x + 0.5, f = (xx - xo) / (xi - xo);
        if (f > 0.9) return F(C.plastic, 5);
        if (f > 0.82) return F(C.plastic, 4);
        return D(C.plastic, 1 + f * 2.1 + (1 - t) * 0.2, x, y);
      });
    }
    // a sun visor folded up on the driver's side (the roof lining itself is drawn on top of everything, see makeRoof)
    B.part().poly([64, -1, 214, -1, 210, 12, 70, 12], (x, y) => (y >= 10 ? F(C.cloth, 1) : D(C.cloth, 4.2 - y * 0.22, x, y)));
    // the rear-view mirror: its stalk, the housing, and the glass showing the back window
    B.part().poly([237, -1, 243, -1, 243, 10, 237, 10], F(C.plastic, 3));
    const [m0, m1, m2, m3] = MIRROR;
    B.part().poly(rrP(m0, m1, m2, m3, 5), (x, y) => (y < m1 + 1.5 ? F(C.plastic, 5) : D(C.plastic, 3.3 - (y - m1) * 0.09, x, y)));
    B.part().poly(rrP(m0 + 3, m1 + 3, m2 - 3, m3 - 3, 3), (x, y) => {
      const s = x + (y - m1) * 1.4;
      if (s > 214 && s < 219) return F(C.glass, 6);
      const inWin = x > m0 + 10 && x < m2 - 10 && y > m1 + 4 && y < m3 - 5;
      if (!inWin) return F(C.glass, 1);                                         // the cab's back wall round the window
      return y < m1 + 11 ? D(C.glass, 2.6 + (y - m1 - 5) * 0.3, x, y) : y < m1 + 12 ? F(C.glass, 5) : F(C.glass, 2);
    });
    B.ink().outline();
    return B.bake();
  }

  // the roof lining along the top: it is all round you, so it doesn't slide when you look sideways
  function makeRoof() {
    const B = new Buf(0, 0, 480, 10);
    B.poly([-1, -1, 481, -1, 481, 8, -1, 8], (x, y) => (y === 7 ? F(C.cloth, 1) : D(C.cloth, 3.2 - y * 0.3, x, y)));
    return B.bake();
  }

  // ---- Cracks in the windscreen's corners -------------------------------------------------------------------------
  const inGlass = (x, y) => {
    if (y < 10 || y > DASH(x) - 1) return false;
    const t = y / 216, xl = 58 + (26 - 58) * t + 1, xr = 480 - xl;
    if (x < xl || x > xr) return false;
    return !(x >= MIRROR[0] - 1 && x <= MIRROR[2] + 1 && y <= MIRROR[3] + 1);
  };
  function crackAt(B, cx, cy, seed, size, dir) {
    let s = seed;
    const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    const put = (x, y, v) => { x = Math.floor(x); y = Math.floor(y); if (inGlass(x, y)) B.put(x, y, v); };
    const line = (x0, y0, x1, y1, v) => {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= n; i++) put(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, v);
    };
    const rays = 9, ends = [];
    for (let i = 0; i < rays; i++) {
      // the rays fan out mostly away from the corner (dir)
      const a = dir + (i / rays - 0.5) * Math.PI * 1.7 + (rnd() - 0.5) * 0.35, len = size * (0.45 + rnd() * 0.75);
      let x = cx, y = cy, aa = a;
      const pts = [[x, y]];
      for (let k = 0; k < 4; k++) {
        aa += (rnd() - 0.5) * 0.5;
        const nx = x + Math.cos(aa) * len / 4, ny = y + Math.sin(aa) * len / 4;
        line(x + 1, y + 1, nx + 1, ny + 1, C.crackDim);
        line(x, y, nx, ny, C.crack);
        x = nx; y = ny; pts.push([x, y]);
      }
      ends.push(pts);
    }
    for (const ring of [1, 2]) {                                                // the web between the rays
      for (let i = 0; i < rays - 1; i++) {
        if (rnd() < 0.3) continue;
        const a = ends[i][ring], b = ends[i + 1][ring];
        line(a[0], a[1], b[0] + (rnd() - 0.5) * 2, b[1] + (rnd() - 0.5) * 2, ring === 1 ? C.crack : C.crackDim);
      }
    }
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= 4) put(cx + x, cy + y, (x + y) & 1 ? C.crack : C.crackDim);   // the chipped spot
  }
  function makeCracks(level) {
    const B = new Buf(0, 0, 480, 230);
    crackAt(B, 404, 24, 7, 46, 2.4);                     // top right
    if (level >= 2) crackAt(B, 54, 200, 31, 42, -0.7);   // bottom left
    if (level >= 3) { crackAt(B, 80, 22, 77, 38, 0.6); crackAt(B, 426, 196, 113, 30, -2.4); }
    return B.bake();
  }

  // ---- The steering wheel, the left hand and the sleeve, for one steering step -------------------------------------
  function makeWheel(k, hand) {
    const rot = (k / STEPS * 2 - 1) * ROT, cr = Math.cos(rot), sr = Math.sin(rot);
    const B = new Buf(-24, 176, 300, 94);
    // spokes and hub, then the rim (the rim covers the spokes' ends)
    const ID_SPOKE = 2, ID_HUB = 3, ID_RIM = 4;
    for (let y = Math.floor(WY - RY - TH - 2); y < 270; y++) {
      for (let x = Math.floor(WX - RX - TH - 2); x <= WX + RX + TH + 2; x++) {
        const dx = x + 0.5 - WX, dy = y + 0.5 - WY, nu = dx / RX, nv = dy / RY, r = Math.hypot(nu, nv);
        if (r < 1e-6) continue;
        const d = (r - 1) * Math.hypot(dx, dy) / r;             // pixels out from the rim's centre line
        if (Math.abs(d) <= TH) {
          const q = d / TH, len = Math.hypot(dx, dy), rx = dx / len, ry = dy / len, z = Math.sqrt(1 - q * q);
          const diff = Math.max(0, q * rx * L3[0] + q * ry * L3[1] + z * L3[2]);
          const v = diff > 0.95 ? 7 : 0.4 + diff * 5.6;
          const wa = Math.atan2(nv, nu) - rot;                   // where on the wheel: a light band marks the top
          B.pid = ID_RIM;
          B.put(x, y, Math.abs(angDif(wa, -Math.PI / 2)) < 0.075 ? D(C.chrome, v * 0.75, x, y) : D(C.rubber, v, x, y));
          continue;
        }
        if (d > 0) continue;
        const pu = nu * cr + nv * sr, pv = -nu * sr + nv * cr;   // in the wheel's own turned frame
        if (pu * pu + pv * pv < 0.09) {                          // the hub, with the horn pad
          const hz = Math.sqrt(Math.max(0, 1 - (nu * nu + nv * nv) / 0.09));
          let v = 0.8 + Math.max(0, nu / 0.3 * L3[0] + nv / 0.3 * L3[1] + hz * L3[2]) * 4.2;
          if (Math.abs(pu) < 0.2 && Math.abs(pv) < 0.15) {
            v = Math.abs(pu) > 0.17 || Math.abs(pv) > 0.12 ? v + 0.9 : v - 0.7;
            if (Math.abs(pv) < 0.035 && Math.abs(pu) < 0.12) v -= 0.8;
          }
          B.pid = ID_HUB; B.put(x, y, D(C.plastic, v, x, y));
          continue;
        }
        const spokeH = Math.abs(pv) < 0.1 && Math.abs(pu) > 0.2, spokeV = pv > 0.2 && Math.abs(pu) < 0.11;
        if (!spokeH && !spokeV) continue;
        const q = spokeH ? pv / 0.1 : pu / 0.11;
        let v = 2.7;
        if (Math.abs(q) > 0.55) {                                 // the bevelled edges catch the light or not
          const n0 = spokeH ? [0, Math.sign(q)] : [Math.sign(q), 0];
          v = 2.4 + ((n0[0] * cr - n0[1] * sr) * L2[0] + (n0[0] * sr + n0[1] * cr) * L2[1]) * 2;
        }
        B.pid = ID_SPOKE; B.put(x, y, D(C.plastic, v, x, y));
      }
    }
    B.pid = ID_RIM;
    if (!hand) return B.ink().outline().bake();
    // the left hand grips the rim at about ten o'clock and follows the wheel part of the way
    const phi = -2.36 + rot * 0.55, G = [WX + RX * Math.cos(phi), WY + RY * Math.sin(phi)];
    const tl = Math.hypot(RX * Math.sin(phi), RY * Math.cos(phi)), T = [-RX * Math.sin(phi) / tl, RY * Math.cos(phi) / tl];
    const nl = Math.hypot(RY * Math.cos(phi), RX * Math.sin(phi)), N = [RY * Math.cos(phi) / nl, RX * Math.sin(phi) / nl];
    const HS = 1.25, at = (t, n) => [G[0] + (T[0] * t + N[0] * n) * HS, G[1] + (T[1] * t + N[1] * n) * HS];   // hand units -> pixels
    const local = pts => { const o = []; for (let i = 0; i < pts.length; i += 2) o.push(...at(pts[i], pts[i + 1])); return o; };
    const lit = (cx, cy, size, x, y) => ((x + 0.5 - cx) * L2[0] + (y + 0.5 - cy) * L2[1]) / size;   // + towards the light
    const tang = Math.atan2(T[1], T[0]);
    // the sleeve from the wrist to the shoulder, with the knitted cuff
    const W = at(-1, 13.5), W2 = [W[0] + 2, W[1] + 6];
    const ax = SHOULDER[0] - W2[0], ay = SHOULDER[1] - W2[1], al = Math.hypot(ax, ay), dA = [ax / al, ay / al], pA = [-dA[1], dA[0]];
    const sideK = (pA[0] * L2[0] + pA[1] * L2[1]) > 0 ? 1 : -1;
    const C0 = [W2[0] + dA[0] * 5, W2[1] + dA[1] * 5];
    const grow = 31 / al;                                         // the sleeve widens towards the elbow
    B.part().poly([C0[0] + pA[0] * 11, C0[1] + pA[1] * 11, SHOULDER[0] + pA[0] * 42, SHOULDER[1] + pA[1] * 42,
      SHOULDER[0] - pA[0] * 42, SHOULDER[1] - pA[1] * 42, C0[0] - pA[0] * 11, C0[1] - pA[1] * 11], (x, y) => {
      const across = (x + 0.5 - C0[0]) * pA[0] + (y + 0.5 - C0[1]) * pA[1];
      const along = (x + 0.5 - C0[0]) * dA[0] + (y + 0.5 - C0[1]) * dA[1];
      const f = across / (11 + along * grow), side = f * sideK;   // -1 .. 1 across the sleeve, + = towards the light
      let v = 3.2 + side * 1.7 - along * 0.012;
      if (Math.abs(f) > 0.86) v -= 1.3;
      if (side > 0.55 && side < 0.75) v += 0.8;                  // a fold catching the light
      return D(C.navy, v, x, y);
    });
    B.part().poly([W2[0] + pA[0] * 9.5, W2[1] + pA[1] * 9.5, C0[0] + pA[0] * 11, C0[1] + pA[1] * 11, C0[0] - pA[0] * 11, C0[1] - pA[1] * 11,
      W2[0] - pA[0] * 9.5, W2[1] - pA[1] * 9.5], (x, y) => {
      const across = (x + 0.5 - W2[0]) * pA[0] + (y + 0.5 - W2[1]) * pA[1], side = across / 10 * sideK;
      return Math.round(across + 20) % 3 === 0 ? F(C.rib, 1.5 + side) : D(C.rib, 3.4 + side * 1.4, x, y);
    });
    // the glove: the wrist, the back of the hand over the rim, fingers with knuckles, bare fingertips inside the rim
    B.part().poly([...at(-8, 9), W2[0] + pA[0] * 8.5, W2[1] + pA[1] * 8.5, W2[0] - pA[0] * 8.5, W2[1] - pA[1] * 8.5, ...at(8, 9)],
      (x, y) => D(C.glove, 2.4 + lit(W[0], W[1], 10, x, y) * 1.2, x, y));
    const hc = at(0, 4);
    B.part().poly(local([-11.5, -4, 11.5, -4, 12.5, 2, 11, 8, 6, 12, -6, 12, -11, 8, -12.5, 2]), (x, y) => D(C.glove, 3 + lit(hc[0], hc[1], 15, x, y) * 1.6, x, y));
    for (let i = 0; i < 4; i++) {
      const t = -8.4 + i * 5.6, [kx, ky] = at(t, -1), [fx, fy] = at(t, -8.4);
      B.part().poly(local([t - 3.3, -0.4, t + 3.3, -0.4, t + 3.0, -6.8, t - 3.0, -6.8]), (x, y) => D(C.glove, 2.6 + lit(kx, ky, 4, x, y) * 1.4, x, y));
      B.part().poly(ellP(kx, ky, 3.1 * HS, 2.4 * HS, tang, 12), (x, y) => D(C.glove, 4.4 + lit(kx, ky, 3.5, x, y) * 1.4, x, y));
      B.part().poly(ellP(fx, fy, 2.7 * HS, 2.2 * HS, tang, 12), (x, y) => D(C.skin, 3.4 + lit(fx, fy, 3, x, y) * 1.4, x, y));
    }
    // the thumb along the inside of the rim, pointing round the wheel
    const t0 = at(10, -3), t1 = at(17, -6.5), t2 = at(20.5, -8);
    B.part().poly(capP(t0[0], t0[1], t1[0], t1[1], 3 * HS), (x, y) => D(C.glove, 3.2 + lit(t0[0], t0[1], 5, x, y) * 1.3, x, y));
    B.part().poly(capP(t1[0], t1[1], t2[0], t2[1], 2.4 * HS), (x, y) => D(C.skin, 3.6 + lit(t1[0], t1[1], 3, x, y) * 1.3, x, y));
    // a strap with a shiny stud on the back of the glove
    const s0 = at(-7, 9.5), s1 = at(7, 9.5), st = at(0, 9.5);
    B.part().poly(capP(s0[0], s0[1], s1[0], s1[1], 1.6 * HS), F(C.glove, 5));
    B.part().poly(ellP(st[0], st[1], 1.6, 1.6, 0, 8), F(C.chrome, 4));
    B.ink().outline();
    return B.bake();
  }

  // ---- Small lit pictures for the warning lights -------------------------------------------------------------------
  function makeLights() {
    const mk = draw => { const B = new Buf(-4, -3, 9, 7); draw(B); return B.bake(); };
    const arrow = dir => B => {
      for (let y = -2; y <= 2; y++) for (let x = -3; x <= 3; x++) {
        const xx = x * dir;
        if ((xx <= -1 && Math.abs(y) <= xx + 3) || (xx > -1 && y === 0)) B.put(x, y, y === 0 && xx < 2 ? col('#c8ffd0') : col('#2fd34a'));
      }
    };
    const engine = (c1, c2) => B => {
      for (let y = -2; y <= 2; y++) for (let x = -3; x <= 3; x++) if (!(y === -2 && (x < -1 || x > 1)) && !(x === 3 && Math.abs(y) === 2)) B.put(x, y, c1);
      B.put(0, 0, c2);
    };
    return {
      turnL: mk(arrow(1)), turnR: mk(arrow(-1)),
      beam: mk(B => {                                              // a headlamp with three rays
        for (let y = -2; y <= 2; y++) for (let x = -3; x <= 0; x++) if (x * x / 9 + y * y / 4 <= 1.1) B.put(x, y, x === -1 && y === 0 ? col('#d8e6ff') : col('#3a7bff'));
        for (const y of [-2, 0, 2]) { B.put(2, y, col('#3a7bff')); B.put(3, y, col('#3a7bff')); }
      }),
      engine: mk(engine(col('#ffb21f'), col('#5a3400'))),
      engineRed: mk(engine(col('#ff3a2a'), col('#5a0800'))),
      back: mk(B => {                                              // reversing: a white arrow pointing down (back)
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if ((y <= 0 && x === 0) || (y >= 0 && Math.abs(x) <= 2 - y)) B.put(x, y, col('#f2f6ff'));
      }),
    };
  }

  // ---- The cache: made the first time the truck is drawn; the wheel steps are also made in the background ---------
  let K = null, warmIdx = 0, warmTimer = 0;
  const wheels = [new Array(STEPS + 1).fill(undefined), new Array(STEPS + 1).fill(undefined)];   // [no hand, hand]
  const wheel = (k, h) => (wheels[h][k] === undefined ? (wheels[h][k] = makeWheel(k, h)) : wheels[h][k]);
  function warm() {
    warmTimer = 0;
    const t0 = performance.now();
    while (warmIdx <= STEPS && performance.now() - t0 < 4) wheel(warmIdx++, 1);
    if (warmIdx <= STEPS) warmTimer = setTimeout(warm, 30);
  }
  function kit() {
    if (K) return K;
    const back = makeBack();
    K = { back: back.pic, rows: back.rows, front: makeFront(), roof: makeRoof(), lights: makeLights(), cracks: [null, null, null, null] };
    if (!warmTimer) warmTimer = setTimeout(warm, 30);
    return K;
  }

  // street lights sliding over the hood and through the mirror need the distance driven, not just the time
  let lastT = null, odo = 0;

  const blit = (c, p, dx = 0, dy = 0) => { if (p) c.drawImage(p.cv, p.x + dx, p.y + dy); };
  function needle(c, cx, cy, a, len) {
    const ca = Math.cos(a), sa = Math.sin(a);
    c.fillStyle = '#ff5a1f';
    for (let q = -2; q <= len; q += 0.75) if (q < -0.5 || q > 1.5) c.fillRect(Math.floor(cx + ca * q), Math.floor(cy + sa * q), 1, 1);
    c.fillStyle = '#ffb37a';
    for (let q = 2; q <= len * 0.55; q += 0.75) c.fillRect(Math.floor(cx + ca * q - 0.5 * sa), Math.floor(cy + sa * q + 0.5 * ca), 1, 1);
    c.fillStyle = '#9aa3ae'; c.fillRect(Math.floor(cx) - 1, Math.floor(cy) - 1, 3, 3);
    c.fillStyle = '#e8edf3'; c.fillRect(Math.floor(cx) - 1, Math.floor(cy) - 1, 1, 1);
  }

  return function draw(c, s) {
    const t = num(s.t), speed = cl(num(s.speed), -30, 30), steer = cl(num(s.steer), -1, 1), hp = cl(num(s.hp, 1), 0, 1);
    const flash = cl(num(s.flash), 0, 1);
    let look = num(s.look); look = Math.atan2(Math.sin(look), Math.cos(look));
    const dt = lastT === null ? 0 : cl(t - lastT, 0, 0.1);
    lastT = t; odo = (odo + speed * dt) % 7000;
    // looking sideways: the cab slides the other way, squeezes and fades, then it's gone
    const al = Math.abs(look), sg = look < 0 ? -1 : 1;
    let u = cl((al - 0.5) / 0.9, 0, 1); u = u * u * (3 - 2 * u);
    if (u >= 1) return;
    const k = kit();
    const sx = 1 - 0.3 * u, dx = Math.round(-sg * (Math.min(al, 0.5) * 40 + u * 560));
    const fade = 1 - cl((u - 0.7) / 0.3, 0, 1), amp = cl(Math.abs(speed) / 9, 0, 1);
    c.save();
    c.imageSmoothingEnabled = false;
    if (fade < 1) c.globalAlpha *= fade;
    if (u > 0) { c.translate(240 * (1 - sx) + dx, 0); c.scale(sx, 1); } else c.translate(dx, 0);
    const a0 = c.globalAlpha;
    // the hood, and a street light's reflection gliding over it towards you
    blit(c, k.back);
    if (amp > 0.05 && k.rows.length) {
      const ph = ((odo / 7) % 1 + 1) % 1, i = Math.floor(ph * k.rows.length);
      c.fillStyle = '#ffd9a6';
      for (let j = 0; j < 3; j++) {
        const r = k.rows[i + j - 1];
        if (!r) continue;
        c.globalAlpha = a0 * (j === 1 ? 0.34 : 0.16) * Math.min(1, amp * 2.5) * (1 - ph * 0.6);
        c.fillRect(r[1], r[0], r[2] - r[1] + 1, 1);
      }
      c.globalAlpha = a0;
    }
    // cracked glass when the driver is hurt
    const lvl = hp < 0.12 ? 3 : hp < 0.25 ? 2 : hp < 0.4 ? 1 : 0;
    if (lvl) {
      if (!k.cracks[lvl]) k.cracks[lvl] = makeCracks(lvl);
      c.globalAlpha = a0 * 0.78; blit(c, k.cracks[lvl]); c.globalAlpha = a0;
    }
    blit(c, k.front);
    // street lights going by in the rear-view mirror (towards the middle as they fall behind)
    if (amp > 0.05) {
      c.fillStyle = '#ffe6b0';
      for (let j = 0; j < 2; j++) {
        const ph = (((odo / 7 + j * 0.5) % 1) + 1) % 1, side = j ? 1 : -1;
        const x = Math.round(240 + side * (30 - ph * 26)), y = MIRROR[1] + 10;
        c.globalAlpha = a0 * (1 - ph) * Math.min(1, amp * 2);
        c.fillRect(x - (ph < 0.5 ? 1 : 0), y, ph < 0.5 ? 2 : 1, ph < 0.4 ? 2 : 1);
      }
      c.globalAlpha = a0;
    }
    // the needles: speed, and the revs climbing through the gears
    const sp = Math.abs(speed), wob = amp * (hsh(Math.floor(t * 30)) - 0.5) * 0.05;
    needle(c, SPD[0], SPD[1], A0 + SWEEP * cl(sp / 10, 0, 1) + wob, SPD[2] - 3);
    const rev = sp < 0.15 ? 0.12 + 0.015 * Math.sin(t * 40) : 0.2 + 0.62 * ((sp % 2.6) / 2.6) + Math.min(sp, 2.6) * 0.04;
    needle(c, TACH[0], TACH[1], A0 + SWEEP * cl(rev, 0, 1) + wob, TACH[2] - 3);
    // the lights: headlamps on, the turn arrow while steering hard, the engine warning when hurt, reversing
    const blink = (t % 0.7) < 0.38, L = k.lights;
    blit(c, L.beam, LIGHTS.beam[0], LIGHTS.beam[1]);
    if (steer < -0.55 && blink) blit(c, L.turnL, LIGHTS.turnL[0], LIGHTS.turnL[1]);
    if (steer > 0.55 && blink) blit(c, L.turnR, LIGHTS.turnR[0], LIGHTS.turnR[1]);
    if (hp < 0.2 ? (t % 0.5) < 0.3 : hp < 0.4) blit(c, hp < 0.2 ? L.engineRed : L.engine, LIGHTS.engine[0], LIGHTS.engine[1]);
    if (speed < -0.2) blit(c, L.back, LIGHTS.back[0], LIGHTS.back[1]);
    // the wheel (with the left hand): a step for the steering, shaking a little at speed
    const f = Math.floor(t * 22);
    const jx = Math.round((hsh(f) - 0.5) * 2.6 * amp), jy = Math.round((hsh(f + 3.7) - 0.5) * 2.2 * amp);
    const ks = cl(Math.round((steer + 1) / 2 * STEPS + (hsh(f + 9.1) - 0.5) * 1.4 * amp), 0, STEPS);
    blit(c, wheel(ks, s.hand === false ? 0 : 1), jx, jy);
    c.restore();
    c.save();
    if (fade < 1) c.globalAlpha *= fade;
    blit(c, k.roof);
    c.restore();
    // a gunshot lights up the cab (only what is already drawn on this layer)
    if (flash > 0.02) {
      c.save();
      c.globalCompositeOperation = 'source-atop';
      const g = c.createRadialGradient(330, 150, 10, 330, 150, 230);
      g.addColorStop(0, `rgba(255,190,110,${(0.32 * flash).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,150,70,0)');
      c.fillStyle = g; c.fillRect(0, 0, 480, 270);
      c.restore();
    }
  };
})();
