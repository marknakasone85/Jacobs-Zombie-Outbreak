'use strict';
// Jacob's Zombie Outbreak (Part 3 of Jacob's Zombie Survival): shared constants and helpers.
// Every picture and sound is made in code; there are no image or sound files.

const VERSION = '1.0.4';
const W = 960, H = 540;            // the HUD and menus are drawn at 960x540 (16:9), then scaled to fit
const RES = 2;                     // canvas pixels per HUD pixel (keeps text sharp)
// The 3D view is drawn at this size, then scaled up: chunky retro pixels. Computers get a sharper 640x360 (v0.4);
// phones and tablets keep 480x270, which is lighter work. Both scale up by whole pixels on the 1920x1080 canvas.
const HI_RES = !(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
const RW = HI_RES ? 640 : 480, RH = HI_RES ? 360 : 270;
const VS = RH / 270;               // view pixels per pixel of the old 480x270 view (for sizes in pixels)
const FONT = "'Bungee', 'Arial Black', Impact, sans-serif";
const SPOOKY = "'Creepster', 'Bungee', Impact, sans-serif";
const BODY = "'Rubik', 'Trebuchet MS', Arial, sans-serif";

const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const randi = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
function seeded(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16), f = v => clamp(Math.round(v * (1 + amt)), 0, 255);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
// A look-up table with no prototype, so a name like "constructor" or "__proto__" finds nothing.
const table = obj => Object.assign(Object.create(null), obj);
const own = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);

// ---- Pictures --------------------------------------------------------------
// The 3D view is drawn pixel by pixel, so every wall, floor, zombie and item is a "Pic":
//   { w, h, px: Uint32Array(w * h) }  pixels row by row (px[y * w + x]), each 0xAABBGGRR
//   (the order ImageData uses on every little-endian machine). 0 = see-through.
// makePic(w, h, draw) gives draw(ctx, w, h) a blank canvas of that size and turns the result into a Pic.
// Pixels less than half opaque become see-through; the rest become fully opaque.
function makePic(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  draw(c, w, h);
  return picFromCanvas(cv);
}
function picFromCanvas(cv) {
  const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h);
  const px = new Uint32Array(d.data.buffer.slice(0));
  for (let i = 0; i < px.length; i++) px[i] = (px[i] >>> 24) < 128 ? 0 : (px[i] | 0xff000000) >>> 0;
  return { w, h, px };
}
// A Pic as a canvas again (icons in menus, test sheets).
function picCanvas(p) {
  const cv = document.createElement('canvas'); cv.width = p.w; cv.height = p.h;
  const c = cv.getContext('2d'), d = c.createImageData(p.w, p.h);
  new Uint32Array(d.data.buffer).set(p.px);
  c.putImageData(d, 0, 0);
  return cv;
}
const rgba32 = (r, g, b) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;

// ---- Drawing helpers (canvas 2D) -------------------------------------------
function rr(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function fillRR(c, x, y, w, h, r, col) { c.fillStyle = col; rr(c, x, y, w, h, r); c.fill(); }
function circle(c, x, y, r, col) { if (col) c.fillStyle = col; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); c.fill(); }
function poly(c, pts, col) {
  if (col) c.fillStyle = col;
  c.beginPath(); c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath(); c.fill();
}
function text(c, str, x, y, o = {}) {
  c.font = `${o.size || 16}px ${o.font || FONT}`;
  c.textAlign = o.align || 'center'; c.textBaseline = o.base || 'middle';
  if (o.stroke) { c.lineJoin = 'round'; c.lineWidth = o.lw || 4; c.strokeStyle = o.stroke; c.strokeText(str, x, y); }
  c.fillStyle = o.color || '#fff'; c.fillText(str, x, y);
}
function heartPath(c, x, y, s) {   // x, y = top middle, s = size
  c.beginPath(); c.moveTo(x, y + s * 0.3);
  c.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  c.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.75, x, y + s);
  c.bezierCurveTo(x, y + s * 0.75, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  c.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
  c.closePath();
}
function drawCoin(c, x, y, r, squash = 1) {
  c.save(); c.translate(x, y); c.scale(Math.max(0.15, squash), 1);
  circle(c, 0, 0, r, '#b07c12');
  circle(c, 0, 0, r - Math.max(1, r * 0.15), '#ffcf3a');
  c.fillStyle = '#d59f1c'; c.fillRect(-r * 0.16, -r * 0.5, r * 0.32, r);
  circle(c, -r * 0.35, -r * 0.35, r * 0.24, '#fff6c8');
  c.restore();
}
