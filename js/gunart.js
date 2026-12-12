'use strict';
// Jacob's Zombie Outbreak (Part 3) - the player's weapons seen in first person, the arm that throws grenades,
// and side-view weapon icons for the shop and the HUD.
//
// How it works: every weapon, hand and sleeve is a small 3D model made of boxes, tubes and extruded outlines
// (units: cm; x right, y up, z into the screen). A tiny software renderer with a depth buffer draws a model once
// into a sprite at the game view's 480x270 scale: flat shading with a few hand-picked colours per material,
// darker "ink" where one part passes in front of another, and a dark outline, so the pixels stay chunky and crisp.
// The sprites are cached: each frame drawGunView only picks one (a recoil step, the pump, a swing step or a barrel
// angle) and draws it, then adds the live bits: muzzle flash, flame jet, laser beam, glow shimmer, swing streak.
// The icons use the same models seen from the side, drawn at 2-3x and shrunk for smooth edges.
// Top-level names: drawGunView, drawThrowHand, drawGunIcon. Everything else lives inside the IIFE.

const [drawGunView, drawThrowHand, drawGunIcon] = (() => {
  // ---- Vectors and 3x4 matrices (rows: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]) ----------------------
  const DEG = Math.PI / 180;
  const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vnorm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const vlerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  function mmul(A, B) {
    const R = new Array(12);
    for (let r = 0; r < 12; r += 4) {
      const a0 = A[r], a1 = A[r + 1], a2 = A[r + 2];
      R[r] = a0 * B[0] + a1 * B[4] + a2 * B[8];
      R[r + 1] = a0 * B[1] + a1 * B[5] + a2 * B[9];
      R[r + 2] = a0 * B[2] + a1 * B[6] + a2 * B[10];
      R[r + 3] = a0 * B[3] + a1 * B[7] + a2 * B[11] + A[r + 3];
    }
    return R;
  }
  const tp = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7],
    M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];
  const mT = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
  const cs = d => [Math.cos(d * DEG), Math.sin(d * DEG)];
  const mPitch = d => { const [c, s] = cs(d); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0]; };   // + = front end up
  const mYaw = d => { const [c, s] = cs(d); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; };     // + = front end right
  const mRoll = d => { const [c, s] = cs(d); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0]; };     // + = top leans right
  const mScale = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
  // A frame at P whose y axis points along D, with its z axis as close to Zh as possible.
  function mAim(P, D, Zh) {
    const y = vnorm(D), x = vnorm(vcross(y, Zh)), z = vcross(x, y);
    return [x[0], y[0], z[0], P[0], x[1], y[1], z[1], P[1], x[2], y[2], z[2], P[2]];
  }
  function minv(M) {
    const a = M[0], b = M[1], c = M[2], d = M[4], e = M[5], f = M[6], g = M[8], h = M[9], i = M[10];
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C);
    const r = [A * k, (c * h - b * i) * k, (b * f - c * e) * k, 0, B * k, (a * i - c * g) * k, (c * d - a * f) * k, 0,
      C * k, (b * g - a * h) * k, (a * e - b * d) * k, 0];
    r[3] = -(r[0] * M[3] + r[1] * M[7] + r[2] * M[11]);
    r[7] = -(r[4] * M[3] + r[5] * M[7] + r[6] * M[11]);
    r[11] = -(r[8] * M[3] + r[9] * M[7] + r[10] * M[11]);
    return r;
  }
  const smooth = t => t * t * (3 - 2 * t);

  // ---- Materials: a ramp of colours from shadow to light; the last one is the shine -----------------------------
  const px32 = h => { const n = parseInt(h.slice(1), 16); return rgba32((n >> 16) & 255, (n >> 8) & 255, n & 255); };
  const mat = (cols, o = {}) => ({ c: cols.map(px32), glow: !!o.glow, edge: o.edge ? px32(o.edge) : 0, hi: o.hi || 0.965, lift: o.lift || 0 });
  const M = {
    steel: mat(['#101319', '#191e26', '#252c37', '#353f4d', '#4b5868', '#677789', '#a9b8cb']),
    dark: mat(['#0b0c0f', '#121418', '#1a1d22', '#23272e', '#2f343c', '#40464f', '#6c7480']),
    poly: mat(['#11141a', '#1a1e26', '#232832', '#2d3440', '#3a4250', '#4c5666', '#7f8a9c']),
    chrome: mat(['#2c3038', '#454b55', '#646c79', '#8a94a2', '#b2bcc8', '#d8dfe8', '#ffffff']),
    wood: mat(['#5a3214', '#76441c', '#935826', '#ad6c31', '#c4843f', '#d9a058', '#f6d295']),
    walnut: mat(['#2a1409', '#3b1d0d', '#4f2813', '#663519', '#7e4422', '#99582e', '#cf9060']),
    tan: mat(['#3a2e1c', '#524128', '#6b5734', '#857042', '#9d8851', '#b8a266', '#e4d49a']),
    red: mat(['#2b0406', '#470709', '#690d0e', '#8f1513', '#b5201a', '#d8392a', '#ff8a70']),
    olive: mat(['#181e0e', '#232c15', '#303c1d', '#3f4e26', '#516432', '#687d42', '#a3b673']),
    green: mat(['#0c1d0b', '#142e12', '#1d4119', '#285722', '#346f2c', '#4a8c3b', '#92d06e']),
    brass: mat(['#3a2506', '#5a3b0a', '#7c5510', '#a07219', '#c69326', '#e6b93f', '#fff3a6']),
    shell: mat(['#3a0608', '#580b0d', '#7a1212', '#9c1b18', '#bf2a20', '#dc4532', '#ff9a80']),
    white: mat(['#4a515d', '#6c7482', '#8f98a6', '#b0b8c4', '#cdd4dd', '#e6eaf0', '#ffffff']),
    hazard: mat(['#3b2c04', '#5a4407', '#7e600b', '#a37f10', '#c89f17', '#e8c22c', '#fff19a']),
    stainless: mat(['#24272c', '#373b42', '#4e535b', '#686e77', '#878d96', '#a9afb7', '#f2f5f8']),   // the magnum
    orange: mat(['#3d1402', '#622104', '#8c3206', '#b5450a', '#d9590f', '#f2721c', '#ffc48c']),   // flare gun plastic
    lens: mat(['#071a30', '#0b2847', '#103a63', '#174f84', '#2468a8', '#3d88cc', '#d4f0ff']),
    rubber: mat(['#09090b', '#0f0f12', '#16161a', '#1e1e23', '#28282e', '#35353d', '#55555f']),
    navy: mat(['#080c18', '#0e1527', '#151f38', '#1d2a4a', '#27375f', '#344777', '#526aa0']),
    rib: mat(['#0a0f1d', '#111a30', '#1a2643', '#233357', '#2e416c', '#3c5285', '#5a74aa']),
    glove: mat(['#0d0b0a', '#171413', '#211d1b', '#2c2725', '#3a3330', '#4a423e', '#5c534e'], { hi: 0.995 }),
    skin: mat(['#6e4329', '#8c5a3a', '#a9724d', '#c38b61', '#d8a479', '#e9bf94', '#f9dcb8']),
    saber: mat(['#62ff6c', '#9cffa0', '#cbffc8', '#ecffe8', '#ffffff'], { glow: true, edge: '#38e84a' }),
    pink: mat(['#ff2a63', '#ff5c86', '#ff8fab', '#ffc0d1', '#ffe6ee'], { glow: true, edge: '#e0154e' }),
    reddot: mat(['#ff3030', '#ff5a5a', '#ff9090', '#ffd0d0'], { glow: true, edge: '#b00000' }),
  };
  const OUTLINE = rgba32(8, 8, 13);

  // ---- Model builder ---------------------------------------------------------------------------------------------
  // A Shape collects polygons in camera space. Each primitive gets its own part id (ink lines appear where parts
  // overlap). push/pop/T/pitch/yaw/roll move the model frame, like a canvas transform.
  function Shape() { this.M = ID; this.st = []; this.polys = []; this.pid = 0; this.marks = Object.create(null); }
  Shape.prototype = {
    push() { this.st.push(this.M); return this; },
    pop() { this.M = this.st.pop(); return this; },
    mul(m) { this.M = mmul(this.M, m); return this; },
    T(x, y, z) { return this.mul(mT(x, y, z)); },
    pitch(d) { return this.mul(mPitch(d)); },
    yaw(d) { return this.mul(mYaw(d)); },
    roll(d) { return this.mul(mRoll(d)); },
    id() { return ++this.pid; },
    at(p) { return tp(this.M, p); },
    mark(name, p) { this.marks[name] = tp(this.M, p); },
    face(pts, m, id, o) {
      const M = this.M, P = { p: pts.map(q => tp(M, q)), m, id };
      if (o && o.tx) { P.tx = o.tx; P.inv = o.inv || (o.inv = minv(M)); }
      this.polys.push(P);
    },
  };
  const BOXF = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  function box(S, x0, y0, z0, x1, y1, z1, m, o = {}) {
    const id = o.id || S.id();
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    for (const f of BOXF) S.face([P[f[0]], P[f[1]], P[f[2]], P[f[3]]], m, id, o);
    return id;
  }
  function frame(a, b, ref) {
    const w = vnorm(vsub(b, a));
    let r = ref || [0, 1, 0];
    if (Math.abs(vdot(r, w)) > 0.97) r = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    const u = vnorm(vcross(r, w));
    return [u, vcross(w, u)];
  }
  // Rings along a->b: prof = [[t, r], ...], t from 0 (a) to 1 (b). o: n sides, rot, ref, sx/sy (squash), mats
  // (one per segment), caps (default on), id, tx (texture).
  function lathe(S, a, b, prof, m, o = {}) {
    const n = o.n || 8, id = o.id || S.id(), [u, v] = frame(a, b, o.ref), d = vsub(b, a);
    const rot = (o.rot === undefined ? Math.PI / n : o.rot), sx = o.sx || 1, sy = o.sy || 1;
    const rings = prof.map(([t, r]) => {
      const c = vadd(a, vmul(d, t)), pts = [];
      for (let k = 0; k < n; k++) {
        const ang = rot + k * 2 * Math.PI / n;
        pts.push(vadd(c, vadd(vmul(u, r * sx * Math.cos(ang)), vmul(v, r * sy * Math.sin(ang)))));
      }
      return pts;
    });
    for (let i = 0; i + 1 < rings.length; i++) {
      if (prof[i][1] <= 0 && prof[i + 1][1] <= 0) continue;
      const A = rings[i], B = rings[i + 1], mm = (o.mats && o.mats[i]) || m;
      for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; S.face([A[k], A[k1], B[k1], B[k]], mm, id, o); }
    }
    if (o.caps !== false) {
      const L = prof.length - 1;
      if (prof[0][1] > 0) S.face(rings[0], o.cap0 || (o.mats && o.mats[0]) || m, id, o);
      if (prof[L][1] > 0) S.face(rings[L], o.cap1 || (o.mats && o.mats[L - 1]) || m, id, o);
    }
    return id;
  }
  const tube = (S, a, b, r0, r1, m, o) => lathe(S, a, b, [[0, r0], [1, r1]], m, o);
  // A finger bone etc.: a 6-sided tube that pokes a little past both ends, so joints look closed.
  function seg(S, a, b, r, m, o = {}) {
    const d = vnorm(vsub(b, a)), e = r * 0.5;
    return tube(S, vsub(a, vmul(d, e)), vadd(b, vmul(d, e)), r, r, m, Object.assign({ n: 6 }, o));
  }
  // An outline extruded straight: axes 'xy' (outline in x,y, pushed along z), 'zy' (outline in z,y, pushed along x)
  // or 'zx' (outline in z,x, pushed along y). Outlines may be concave.
  function ext(S, axes, prof, e0, e1, m, o = {}) {
    const id = o.id || S.id();
    const P = axes === 'xy' ? (u, v, e) => [u, v, e] : axes === 'zy' ? (u, v, e) => [e, v, u] : (u, v, e) => [v, e, u];
    const A = prof.map(q => P(q[0], q[1], e0)), B = prof.map(q => P(q[0], q[1], e1));
    S.face(A, m, id, o); S.face(B, m, id, o);
    for (let i = 0; i < prof.length; i++) {
      const j = (i + 1) % prof.length;
      S.face([A[i], A[j], B[j], B[i]], o.side || m, id, o);
    }
    return id;
  }
  function ring2(cu, cv, ru, rv, n = 8, rot = Math.PI / 8) {
    const pts = [];
    for (let k = 0; k < n; k++) { const a = rot + k * 2 * Math.PI / n; pts.push([cu + ru * Math.cos(a), cv + rv * Math.sin(a)]); }
    return pts;
  }
  // Textures: a function of the point in the part's own frame that returns a shade step (-1 darker, +1 lighter).
  const grainY = (x, y, z) => { const a = Math.atan2(z, x), v = Math.sin(a * 5 + y * 0.11 + 1.4 * Math.sin(y * 0.21 + a * 2)); return v > 0.8 ? -1 : v < -0.93 ? 1 : 0; };
  const grainZ = (x, y, z) => { const v = Math.sin(y * 2.2 + x * 0.7 + 1.5 * Math.sin(z * 0.33 + y)); return v > 0.78 ? -1 : 0; };

  // ---- The renderer --------------------------------------------------------------------------------------------
  // cam = { persp, F (perspective) or S (orthographic scale), cx, cy (buffer pixels of the centre), w, h, L (light),
  //         k (line width in pixels), inkZ (depth step, cm, that draws an ink line between parts), bigZ }
  const GLOW = 1, NEAR = 1.2;
  let RB = null;
  function buffers(w, h) {
    const n = w * h;
    if (!RB || RB.n < n) RB = { n, col: new Uint32Array(n), dep: new Float32Array(n), id: new Int32Array(n), fl: new Uint8Array(n), ge: new Uint32Array(n), out: new Uint32Array(n) };
    RB.col.fill(0, 0, n); RB.dep.fill(-1e30, 0, n); RB.id.fill(0, 0, n); RB.fl.fill(0, 0, n);
    RB.w = w; RB.h = h;
    return RB;
  }
  function clipNear(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ina = a[2] >= NEAR, inb = b[2] >= NEAR;
      if (ina) out.push(a);
      if (ina !== inb) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
    }
    return out;
  }
  const XS = new Float64Array(64);
  function drawPoly(R, cam, P) {
    const pts = cam.persp ? clipNear(P.p) : P.p, n = pts.length;
    if (n < 3) return;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-9) return;
    nx /= nl; ny /= nl; nz /= nl;
    const p0 = pts[0], F = cam.persp ? cam.F : cam.S, cx = cam.cx, cy = cam.cy;
    if (cam.persp ? nx * p0[0] + ny * p0[1] + nz * p0[2] > 0 : nz > 0) { nx = -nx; ny = -ny; nz = -nz; }
    // depth plane w = A*x + B*y + C over buffer pixels (1/z for perspective, -z for orthographic)
    const d = nx * p0[0] + ny * p0[1] + nz * p0[2];
    let A, B, C;
    if (cam.persp) {
      if (Math.abs(d) < 1e-7) return;
      A = nx / (F * d); B = -ny / (F * d); C = (nz - nx * cx / F + ny * cy / F) / d;
    } else {
      if (Math.abs(nz) < 1e-4) return;
      A = nx / (F * nz); B = -ny / (F * nz); C = (-nx * cx / F + ny * cy / F - d) / nz;
    }
    // shade: a step on the material's ramp, or the shine
    const m = P.m, L = cam.L, nc = m.c.length;
    const lam = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    let idx = clamp(Math.floor((0.1 + 0.9 * lam + m.lift + (cam.lift || 0)) * (nc - 1) + 0.3), 0, nc - 2);
    let vx = 0, vy = 0, vz = -1;
    if (cam.persp) { const l = Math.hypot(p0[0], p0[1], p0[2]); vx = -p0[0] / l; vy = -p0[1] / l; vz = -p0[2] / l; }
    const hx = L[0] + vx, hy = L[1] + vy, hz = L[2] + vz, hl = Math.hypot(hx, hy, hz);
    if ((nx * hx + ny * hy + nz * hz) / hl > m.hi) idx = nc - 1;
    if (m.glow) idx = Math.min(idx + 1, nc - 1);
    const col = m.c[idx], glow = m.glow ? GLOW : 0, id = P.id;
    // project
    const sx = new Float64Array(n), sy = new Float64Array(n);
    let minY = 1e9, maxY = -1e9;
    for (let i = 0; i < n; i++) {
      const q = pts[i];
      if (cam.persp) { sx[i] = cx + F * q[0] / q[2]; sy[i] = cy - F * q[1] / q[2]; } else { sx[i] = cx + F * q[0]; sy[i] = cy - F * q[1]; }
      if (sy[i] < minY) minY = sy[i]; if (sy[i] > maxY) maxY = sy[i];
    }
    const W = R.w, y0 = Math.max(0, Math.ceil(minY - 0.5)), y1 = Math.min(R.h - 1, Math.ceil(maxY - 0.5) - 1);
    const col32 = R.col, dep = R.dep, ids = R.id, fl = R.fl, ge = R.ge, tx = P.tx, inv = P.inv;
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5;
      let k = 0;
      for (let i = 0; i < n; i++) {
        const j = i + 1 === n ? 0 : i + 1, ya = sy[i], yb = sy[j];
        if ((ya <= yc) !== (yb <= yc) && k < 64) XS[k++] = sx[i] + (yc - ya) * (sx[j] - sx[i]) / (yb - ya);
      }
      if (k < 2) continue;
      const xs = XS.subarray(0, k).sort();
      for (let s = 0; s + 1 < k; s += 2) {
        const xa = Math.max(0, Math.ceil(xs[s] - 0.5)), xb = Math.min(W - 1, Math.ceil(xs[s + 1] - 0.5) - 1);
        let w = A * (xa + 0.5) + B * yc + C;
        for (let x = xa, i = y * W + xa; x <= xb; x++, i++, w += A) {
          if (w <= dep[i]) continue;
          dep[i] = w; ids[i] = id; fl[i] = glow;
          if (glow) ge[i] = m.edge;
          if (tx) {
            let qx, qy, qz;
            if (cam.persp) { qz = 1 / w; qx = (x + 0.5 - cx) * qz / F; qy = -(yc - cy) * qz / F; } else { qz = -w; qx = (x + 0.5 - cx) / F; qy = -(yc - cy) / F; }
            const lx = inv[0] * qx + inv[1] * qy + inv[2] * qz + inv[3], ly = inv[4] * qx + inv[5] * qy + inv[6] * qz + inv[7], lz = inv[8] * qx + inv[9] * qy + inv[10] * qz + inv[11];
            col32[i] = m.c[idx === nc - 1 ? idx : clamp(idx + tx(lx, ly, lz), 0, nc - 2)];
          } else col32[i] = col;
        }
      }
    }
  }
  const dark = c => (0xff000000 | ((((c >> 16) & 255) * 0.42) << 16) | ((((c >> 8) & 255) * 0.42) << 8) | ((c & 255) * 0.42)) >>> 0;
  // Ink lines between parts (k pixels wide, on the farther part), then a k-pixel outline round everything (dark, or the
  // glow's own edge colour next to glowing parts). Returns the box round everything drawn.
  let OL = null;
  function finish(R, cam) {
    const { w, h, col, dep, id, fl, ge, out } = R, k = cam.k, persp = cam.persp, inkZ = cam.inkZ, bigZ = cam.bigZ;
    out.set(col.subarray(0, w * h));
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) if (col[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      if (!col[i] || (fl[i] & GLOW)) continue;
      const zi = persp ? 1 / dep[i] : -dep[i], me = id[i];
      let ink = false;
      for (let s = 1; s <= k && !ink; s++) {
        for (let d = 0; d < 4; d++) {
          const xx = d === 0 ? x + s : d === 1 ? x - s : x, yy = d === 2 ? y + s : d === 3 ? y - s : y;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (!col[j]) continue;
          const dz = zi - (persp ? 1 / dep[j] : -dep[j]);
          if (dz > bigZ || (dz > inkZ && id[j] !== me)) { ink = true; break; }
        }
      }
      if (ink) out[i] = dark(col[i]);
    }
    // the outline: grow the shape k times (4 and 8 neighbours in turn, for a roundish edge)
    const X0 = Math.max(0, x0 - k), Y0 = Math.max(0, y0 - k), X1 = Math.min(w - 1, x1 + k), Y1 = Math.min(h - 1, y1 + k);
    const rw = X1 - X0 + 1, rh = Y1 - Y0 + 1, n = rw * rh;
    if (!OL || OL.n < n) OL = { n, a: new Uint32Array(n), b: new Uint32Array(n) };
    let A = OL.a, B = OL.b;
    // each cell: 0 = empty, OUTLINE = solid (or dark outline), anything else = a glow edge colour
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
      const i = (Y0 + y) * w + X0 + x;
      A[y * rw + x] = col[i] ? ((fl[i] & GLOW) ? ge[i] || OUTLINE : OUTLINE) : 0;
    }
    for (let pass = 0; pass < k; pass++) {
      B.set(A.subarray(0, n));
      const diag = pass % 2 === 1;
      for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
        const i = y * rw + x;
        if (A[i]) continue;
        let hit = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || (!diag && dx && dy)) continue;
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= rw || yy >= rh) continue;
          const v = A[yy * rw + xx];
          if (v === OUTLINE) hit = OUTLINE; else if (v && !hit) hit = v;
        }
        if (hit) B[i] = hit;
      }
      const t = A; A = B; B = t;
    }
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
      const i = (Y0 + y) * w + X0 + x;
      if (!col[i] && A[y * rw + x]) out[i] = A[y * rw + x];
    }
    return { x0: X0, y0: Y0, x1: X1, y1: Y1 };
  }
  function newCanvas(w, h) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; }
  function toCanvas(R, bb) {
    const w = bb.x1 - bb.x0 + 1, h = bb.y1 - bb.y0 + 1, cv = newCanvas(w, h), c = cv.getContext('2d');
    const img = c.createImageData(w, h), d32 = new Uint32Array(img.data.buffer);
    for (let y = 0; y < h; y++) { const s = (bb.y0 + y) * R.w + bb.x0; d32.set(R.out.subarray(s, s + w), y * w); }
    c.putImageData(img, 0, 0);
    return cv;
  }
  // A soft glow round the glowing parts (drawn with 'lighter').
  function boxBlur(a, w, h, r) {
    const t = new Float32Array(w * h), n = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      let s = 0; const row = y * w;
      for (let x = -r; x <= r; x++) s += a[row + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) { t[row + x] = s / n; s += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) { a[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; }
    }
  }
  function halo(R, bb, r, rgb, gain = 2.2) {
    const pad = r * 3, x0 = Math.max(0, bb.x0 - pad), y0 = Math.max(0, bb.y0 - pad), x1 = Math.min(R.w - 1, bb.x1 + pad), y1 = Math.min(R.h - 1, bb.y1 + pad);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, a = new Float32Array(w * h);
    let any = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (R.fl[(y0 + y) * R.w + x0 + x] & GLOW) { a[y * w + x] = 1; any = true; }
    if (!any) return null;
    for (let p = 0; p < 3; p++) boxBlur(a, w, h, r);
    const cv = newCanvas(w, h), c = cv.getContext('2d'), img = c.createImageData(w, h), d = img.data;
    for (let i = 0; i < w * h; i++) { const v = Math.min(1, a[i] * gain); d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = v * 255; }
    c.putImageData(img, 0, 0);
    return { cv, x: x0, y: y0 };
  }

  // ---- The first-person camera ------------------------------------------------------------------------------------
  const FV = 330;                                        // focal length in view pixels
  const VB = { x: -60, y: -70, w: 600, h: 440 };         // the sprite buffer covers screen x -60..540, y -70..370
  const VIEW_L = vnorm([-0.5, 0.82, -0.42]);             // light from the upper left, a little behind you
  const viewCam = () => ({ persp: true, F: FV, cx: 240 - VB.x, cy: 135 - VB.y, w: VB.w, h: VB.h, L: VIEW_L, k: 1, inkZ: 0.55, bigZ: 3.5 });
  const proj = p => { const z = Math.max(2, p[2]); return [240 + FV * p[0] / z, 135 - FV * p[1] / z]; };
  function sprite(S, hal) {
    const cam = viewCam(), R = buffers(cam.w, cam.h);
    for (const P of S.polys) drawPoly(R, cam, P);
    const bb = finish(R, cam);
    if (!bb) return null;
    const spr = { cv: toCanvas(R, bb), x: bb.x0 + VB.x, y: bb.y0 + VB.y, marks: Object.create(null) };
    for (const k in S.marks) spr.marks[k] = proj(S.marks[k]);
    if (hal) { const g = halo(R, bb, hal.r, hal.rgb); if (g) spr.halo = { cv: g.cv, x: g.x + VB.x, y: g.y + VB.y, a: hal.a }; }
    return spr;
  }
  const CACHE = new Map();
  function cached(key, make) {
    let v = CACHE.get(key);
    if (v === undefined) { v = make() || null; CACHE.set(key, v); }
    return v;
  }
  // The first time a weapon is drawn, its other sprites (recoil steps, swing steps, barrel angles) are made a few
  // at a time in the background, so the first shot or swing doesn't stutter.
  const WARM = [], WARMED = new Set();
  let warmTimer = 0;
  function warmLater(group, jobs) {
    if (WARMED.has(group)) return;
    WARMED.add(group);
    WARM.push(...jobs);
    if (!warmTimer) warmTimer = setTimeout(warmStep, 60);
  }
  function warmStep() {
    warmTimer = 0;
    const t0 = performance.now();
    while (WARM.length && performance.now() - t0 < 6) { const [key, make] = WARM.shift(); cached(key, make); }
    if (WARM.length) warmTimer = setTimeout(warmStep, 40);
  }

  // ---- Hands and sleeves ------------------------------------------------------------------------------------------
  // A right hand in a fist round a grip. Frame: origin = top centre of the grip, the grip runs down -y, its front
  // (where the fingers wrap) is +z, right is +x. g = { w: half width, f: front z, b: back z, trig: index finger
  // on a trigger }. Returns the wrist point.
  const FINGER_Y = [-1.45, -3.5, -5.5, -7.35];
  function fist(S, g) {
    const w = g.w, f = g.f, b = g.b;
    const zA = b - 1.2, zB = f - 0.6, xA = -w - 0.2, xB = w + 1.5;
    // the palm and the back of the hand: a rounded block round the back and right of the grip, narrower at the wrist
    lathe(S, [(xA + xB) / 2, 0.9, (zA + zB) / 2], [(xA + xB) / 2, -8.6, (zA + zB) / 2 - 0.4], [[0, 0.82], [0.1, 1], [0.55, 1], [1, 0.84]], M.glove,
      { n: 10, sx: (zB - zA) / 2, sy: (xB - xA) / 2 });
    // knuckles: a bump for each finger on the front right
    for (const y of FINGER_Y) seg(S, [w + 1.0, y + 0.75, f - 1.3], [w + 1.0, y - 0.75, f - 1.3], 1.15, M.glove, { n: 6 });
    FINGER_Y.forEach((y, i) => {
      const r = i === 3 ? 0.84 : 0.98;
      if (i === 0 && g.trig) {
        seg(S, [w + 0.8, y, f - 1.0], [w * 0.4 + 0.6, y - 0.3, f + 1.4], r, M.glove);
        seg(S, [w * 0.4 + 0.6, y - 0.3, f + 1.4], [-0.1, y - 0.1, f + 2.7], r * 0.94, M.skin);
        return;
      }
      const K = [w + 0.8, y, f - 1.0], P1 = [w * 0.5 + 0.45, y, f + 0.95], P2 = [-w * 0.5 - 0.35, y - 0.15, f + 0.85], P3 = [-w - 0.75, y - 0.35, f - 1.15];
      seg(S, K, P1, r, M.glove); seg(S, P1, P2, r, M.skin, { n: 8 }); seg(S, P2, P3, r * 0.9, M.skin, { n: 8 });
    });
    // a strap round the wrist of the glove
    lathe(S, [(xA + xB) / 2, -6.4, (zA + zB) / 2 - 0.3], [(xA + xB) / 2, -7.6, (zA + zB) / 2 - 0.35], [[0, 1.06], [1, 1.06]], M.rubber,
      { n: 10, sx: (zB - zA) / 2 * 0.92, sy: (xB - xA) / 2 * 0.92 });
    const T0 = [-w * 0.1, 0.4, b + 0.3], T1 = [-w - 0.9, 0.8, b + 2.0], T2 = [-w - 1.0, 1.05, Math.max(f - 0.6, b + 4.6)];
    seg(S, T0, T1, 1.05, M.glove); seg(S, T1, T2, 1.0, M.skin);
    return [(xA + xB) / 2 + 0.2, -7.9, (zA + zB) / 2 - 0.6];
  }
  // The left hand cradling a tube that runs along z (radius R): palm below, fingers up the right side with the
  // tips over the top, thumb along the left side. Returns the wrist point.
  function cradle(S, R) {
    ext(S, 'xy', ring2(-0.4, -R - 0.95, 3.2, 1.75), -4.4, 4.2, M.glove);
    [3.05, 1.05, -0.95, -2.9].forEach((z, i) => {
      const r = i === 3 ? 0.84 : 0.97;
      const K = [1.9, -R - 1.0, z], P1 = [R + 0.85, -R * 0.35 - 0.35, z], P2 = [R + 0.75, R * 0.5, z - 0.1], P3 = [R * 0.3, R + 0.8, z - 0.25];
      seg(S, K, P1, r, M.glove); seg(S, P1, P2, r, M.skin); seg(S, P2, P3, r * 0.92, M.skin);
    });
    seg(S, [-2.3, -R - 0.7, -2.6], [-R - 0.95, -R * 0.2 - 0.4, 0.3], 1.08, M.glove);
    seg(S, [-R - 0.95, -R * 0.2 - 0.4, 0.3], [-R - 0.8, R * 0.35, 3.4], 1.0, M.skin);
    return [-0.6, -R - 1.5, -4.4];
  }
  // A left fist round a grip: the right fist, mirrored.
  function leftFist(S, g) {
    S.push().mul(mScale(-1, 1, 1));
    const wr = fist(S, g);
    const W = S.at(wr);
    S.pop();
    return W;
  }
  // An open right hand (fingers straight forward), same frame as fist().
  function openHand(S, g) {
    const w = g.w, f = g.f, b = g.b, zA = b - 1.0, zB = f - 0.5, xA = -w * 0.55, xB = w + 1.9;
    ext(S, 'zx', ring2((zA + zB) / 2, (xA + xB) / 2, (zB - zA) / 2 / 0.92, (xB - xA) / 2 / 0.92), -8.7, 0.75, M.glove);
    FINGER_Y.forEach((y, i) => {
      const r = i === 3 ? 0.84 : 0.98, K = [w + 0.6, y, f - 1.2], P1 = [w + 0.3, y - 0.1 * i, f + 2.6], P2 = [w - 0.2, y - 0.3 * i, f + 6.2 - (i === 3 ? 1 : 0)];
      seg(S, K, P1, r, M.glove); seg(S, P1, P2, r * 0.95, M.skin);
    });
    seg(S, [-w * 0.2, 0.3, b + 0.4], [-w - 1.6, 1.4, b + 2.4], 1.08, M.glove);
    seg(S, [-w - 1.6, 1.4, b + 2.4], [-w - 2.4, 2.2, b + 5.2], 1.0, M.skin);
    return [(xA + xB) / 2 + 0.2, -7.9, (zA + zB) / 2 - 0.4];
  }
  // A hoodie sleeve from the wrist W to past the elbow E (both in camera space): glove cuff, knitted cuff, sleeve.
  function arm(S, W, E, sc = 1) {
    const keep = S.M; S.M = ID;
    const d = vnorm(vsub(E, W)), p = k => vadd(W, vmul(d, k * sc)), far = vadd(E, vmul(d, 40)), L = Math.hypot(...vsub(far, p(5.2))) / sc;
    tube(S, p(-1.8), p(2.4), 2.3 * sc, 2.6 * sc, M.glove, { n: 8 });
    lathe(S, p(2.0), p(5.6), [[0, 3.15], [0.2, 3.4], [0.4, 3.15], [0.6, 3.4], [0.8, 3.15], [1, 3.35]].map(([t, r]) => [t, r * sc]), M.rib, { n: 10 });
    lathe(S, p(5.2), far, [[0, 3.85 * sc], [3 / L, 4.6 * sc], [12 / L, 5.2 * sc], [1, 6.4 * sc]], M.navy, { n: 10 });
    S.M = keep;
  }

  // ---- The guns ------------------------------------------------------------------------------------------------------
  // Each takes the Shape S (already placed) and o = { hands, er, el (elbows in camera space), pump, empty, spin }.
  // Model space: the gun points along +z, the origin is the top of the pistol grip (where the right hand is).
  const trigGuard = (S, z0, z1, yTop, yBot, m) => { box(S, -0.5, yBot, z0, 0.5, yBot + 0.7, z1, m); box(S, -0.5, yBot, z1 - 0.7, 0.5, yTop, z1, m); };
  // a pistol grip: the outline's top runs from zf (front) to zb (back) at y=0, it slopes back by `back` over `len`
  const gripOutline = (zb, zf, len, back) => [[zb, 0.2], [zf, 0.2], [zf - back * 0.35, -len * 0.3], [zf - back, -len], [zb - back - 0.6, -len], [zb - back * 0.45 - 0.5, -len * 0.4]];
  function handsOn(S, o, gripAt, gripTilt, g, leftFn) {
    if (!o.hands) return;
    S.push().T(...gripAt).pitch(gripTilt);
    const W = S.at(fist(S, g));
    S.pop();
    arm(S, W, o.er, o.sc);
    if (leftFn) { const WL = leftFn(); if (WL) arm(S, WL, o.el, o.sc); }
  }

  function pistol(S, o) {
    box(S, -1.3, -0.3, -2.8, 1.3, 1.0, 14.4, M.poly);                                     // frame
    box(S, -0.95, -1.0, 8.6, 0.95, -0.3, 14.2, M.poly);                                   // rail under the front
    ext(S, 'xy', [[-1.45, 1.0], [1.45, 1.0], [1.45, 3.1], [0.95, 3.75], [-0.95, 3.75], [-1.45, 3.1]], -3.4, 15, M.steel);
    for (let i = 0; i < 5; i++) { const z = -3.0 + i * 0.62; box(S, -1.53, 1.5, z, 1.53, 3.0, z + 0.3, M.dark); }
    box(S, 0.15, 3.05, 2.4, 1.48, 3.8, 6.4, M.dark);                                      // ejection port
    tube(S, [0, 2.25, 14.6], [0, 2.25, 15.25], 0.75, 0.75, M.dark, { n: 8 });            // muzzle
    box(S, -1.35, 3.7, -3.2, -0.38, 4.75, -2.0, M.dark); box(S, 0.38, 3.7, -3.2, 1.35, 4.75, -2.0, M.dark);   // rear sight
    box(S, -1.0, 4.1, -3.27, -0.68, 4.42, -3.19, M.white); box(S, 0.68, 4.1, -3.27, 1.0, 4.42, -3.19, M.white);
    box(S, -0.32, 3.7, 13.4, 0.32, 4.8, 14.5, M.dark); box(S, -0.17, 4.25, 13.33, 0.17, 4.57, 13.41, M.white);
    box(S, -0.6, 1.6, -4.0, 0.6, 2.9, -3.3, M.steel);                                     // hammer
    trigGuard(S, 0.9, 5.8, -0.3, -3.7, M.poly);
    box(S, -0.3, -2.6, 2.4, 0.3, -0.3, 2.9, M.steel);                                    // trigger
    ext(S, 'zy', gripOutline(-3.4, 1.6, 10.8, 2.4), -1.55, 1.55, M.poly);
    box(S, -1.65, -11.4, -5.9, 1.65, -10.6, -0.6, M.steel);                             // magazine base
    S.mark('muzzle', [0, 2.25, 15.3]);
    handsOn(S, o, [0, 0.9, -0.9], -12, { w: 1.6, f: 2.5, b: -2.6, trig: true });
  }

  // A flat moulded loop in the z,y plane (outer curve front to back, inner curve front to back), x from -hw to hw.
  const guardLoop = (S, outer, inner, hw, m) => ext(S, 'zy', outer.concat(inner.slice().reverse()), -hw, hw, m);

  // The .44 Magnum: a big revolver. A heavy barrel with a full-length lug under it, a vented rib and a ramp front
  // sight with a red insert, a fluted six-shot cylinder (the cartridge rims show beside the recoil shield), a spur
  // hammer, an adjustable rear sight, a round trigger guard and walnut grips on a steel grip frame.
  function magnum(S, o) {
    const m = M.stainless, cy = 2.5, CR = 2.45, by = cy + 1.5, top = by + 1.5, cz0 = -0.1, cz1 = 5.5;
    // the frame: the recoil shield at the back, the top strap over the cylinder, the front round the barrel's end
    ext(S, 'zy', [[-4.4, 1.6], [-4.6, 0.2], [-0.3, -0.35], [5.9, -0.35], [6.9, 0.6], [6.9, top - 0.3], [6.5, top], [-1.7, top], [-2.7, 4.9], [-3.4, 3.4]], -1.45, 1.45, m);
    // the cylinder: plain bands at both ends; in the middle six lands with dark flutes between them
    lathe(S, [0, cy, cz0], [0, cy, cz0 + 1.2], [[0, CR - 0.3], [0.25, CR], [1, CR]], m, { n: 18 });
    lathe(S, [0, cy, cz1 - 1.0], [0, cy, cz1], [[0, CR], [0.6, CR], [1, CR - 0.35]], m, { n: 18 });
    lathe(S, [0, cy, cz0 + 1.1], [0, cy, cz1 - 0.9], [[0, CR - 0.55], [1, CR - 0.55]], M.dark, { n: 18 });
    const land = S.id();
    for (let k = 0; k < 6; k++) {
      const a = (90 + k * 60) * DEG, pts = [];
      for (const d of [-21, -11, 0, 11, 21]) pts.push([Math.cos(a + d * DEG) * CR, cy + Math.sin(a + d * DEG) * CR]);
      for (const d of [19, 0, -19]) pts.push([Math.cos(a + d * DEG) * (CR - 0.6), cy + Math.sin(a + d * DEG) * (CR - 0.6)]);
      ext(S, 'xy', pts, cz0 + 1.15, cz1 - 0.95, m, { id: land });
      const x = Math.cos(a) * 1.5, y = cy + Math.sin(a) * 1.5;
      tube(S, [x, y, cz0 - 0.08], [x, y, cz0 + 0.02], 0.68, 0.68, M.brass, { n: 8 });   // cartridge rims
      tube(S, [x, y, cz1 - 0.02], [x, y, cz1 + 0.04], 0.5, 0.5, M.dark, { n: 8 });      // chamber mouths
    }
    box(S, -1.8, 2.4, -2.4, -1.4, 3.2, -0.6, m);                                         // cylinder latch (left)
    for (let i = 0; i < 3; i++) box(S, -1.86, 2.45, -2.2 + i * 0.55, -1.75, 3.15, -2.0 + i * 0.55, M.dark);
    // the barrel (round top, flat sides, the lug underneath), the vent rib, the front sight, the bore
    ext(S, 'xy', [[-0.95, 1.5], [0.95, 1.5], [1.08, 2.1], [1.08, by], [0.86, by + 0.68], [0.46, by + 0.98], [-0.46, by + 0.98], [-0.86, by + 0.68], [-1.08, by], [-1.08, 2.1]], 6.8, 23.4, m);
    box(S, -0.5, by + 0.9, 6.9, 0.5, top, 23.3, m);
    for (let i = 0; i < 7; i++) { const z = 8.2 + i * 2.15; box(S, -0.52, by + 1.06, z, 0.52, by + 1.32, z + 1.1, M.dark); }
    ext(S, 'zy', [[20.6, top], [23.3, top], [23.3, top + 1.35], [22.5, top + 1.35]], -0.32, 0.32, m);
    ext(S, 'zy', [[21.52, top + 0.72], [22.19, top + 1.19], [22.39, top + 0.9], [21.72, top + 0.43]], -0.34, 0.34, M.red);
    tube(S, [0, by, 23.38], [0, by, 23.46], 0.58, 0.58, M.dark, { n: 10 });
    // the rear sight on the top strap, with white marks either side of the notch
    box(S, -0.8, top - 0.05, -1.7, 0.8, top + 0.45, 1.3, M.dark);
    box(S, -0.8, top + 0.45, -1.7, -0.24, top + 0.9, -0.95, M.dark); box(S, 0.24, top + 0.45, -1.7, 0.8, top + 0.9, -0.95, M.dark);
    box(S, -0.62, top + 0.55, -1.76, -0.36, top + 0.8, -1.69, M.white); box(S, 0.36, top + 0.55, -1.76, 0.62, top + 0.8, -1.69, M.white);
    // the hammer, its spur ridged
    ext(S, 'zy', [[-2.6, 3.0], [-2.5, 4.9], [-2.85, 5.5], [-3.7, 5.95], [-4.8, 6.0], [-4.95, 5.6], [-4.1, 5.3], [-3.6, 4.6], [-3.5, 3.0]], -0.42, 0.42, m);
    for (let i = 0; i < 3; i++) { const z = -3.9 - i * 0.38; box(S, -0.45, 5.78 + i * 0.02, z, 0.45, 6.04 + i * 0.02, z + 0.15, M.dark); }
    // the round trigger guard and the trigger
    guardLoop(S, [[4.9, -0.3], [5.1, -1.4], [4.6, -2.6], [3.5, -3.35], [2.1, -3.5], [0.9, -3.15], [0.0, -2.35], [-0.5, -1.3]],
      [[4.35, -0.3], [4.5, -1.3], [4.1, -2.2], [3.25, -2.75], [2.1, -2.88], [1.1, -2.6], [0.4, -2.0], [0.05, -1.2]], 0.42, m);
    ext(S, 'zy', [[2.9, -0.3], [3.5, -0.3], [3.4, -1.2], [3.0, -2.0], [2.4, -2.5], [2.15, -2.25], [2.65, -1.6], [2.9, -0.9]], -0.3, 0.3, M.chrome);
    // the grip: a steel frame (it shows along the back and the bottom) with walnut sides and a screw
    ext(S, 'zy', [[-4.6, 0.6], [-0.3, 0.1], [-0.8, -2.6], [-1.6, -5.6], [-2.3, -8.2], [-3.0, -9.5], [-4.2, -10.05], [-5.9, -9.95], [-6.8, -9.2], [-7.05, -7.6], [-6.65, -5.0], [-5.9, -2.6], [-5.3, -0.6]], -0.8, 0.8, m);
    ext(S, 'zy', [[-4.3, 0.3], [-0.45, -0.05], [-0.95, -2.6], [-1.75, -5.6], [-2.45, -8.1], [-3.1, -9.25], [-4.2, -9.75], [-5.8, -9.65], [-6.55, -9.0], [-6.75, -7.6], [-6.35, -5.0], [-5.6, -2.6], [-5.0, -0.6]], -1.62, 1.62, M.walnut, { tx: grainZ });
    tube(S, [-1.7, -4.7, -3.9], [1.7, -4.7, -3.9], 0.3, 0.3, M.chrome, { n: 8 });
    S.mark('muzzle', [0, by, 23.5]);
    handsOn(S, o, [0, 0.25, -2.7], -16, { w: 1.7, f: 2.25, b: -2.3, trig: true });
  }

  // The flare gun: chunky orange plastic. A fat, short barrel with a wide bore that tips down on the hinge pin at the
  // front of the frame and locks with the slide latch on top (and the lever on the left), a big hammer, a big
  // moulded trigger guard and a ribbed grip with a lanyard ring.
  const ribsY = (x, y) => ((y * 1.55) % 1 + 1) % 1 < 0.42 ? -1 : 0;
  function flaregun(S, o) {
    if (o.icon) S.yaw(24);                     // the icon turns it a little, so the wide bore shows
    const by = 2.75, br = 1.7, top = by + br;
    lathe(S, [0, by, 0.9], [0, by, 14.2], [[0, br], [0.86, br - 0.08], [0.87, br + 0.2], [1, br + 0.2]], M.orange, { n: 14 });
    tube(S, [0, by, 14.2], [0, by, 14.27], 1.12, 1.12, M.dark, { n: 14 });              // the bore
    box(S, -0.38, top - 0.15, 1.0, 0.38, top + 0.3, 12.3, M.orange);                    // sight rib
    ext(S, 'zy', [[12.9, top + 0.1], [14.0, top + 0.1], [14.0, top + 0.75], [13.5, top + 0.75]], -0.3, 0.3, M.orange);
    // the frame: the breech block behind the barrel and the hinge block under it
    ext(S, 'zy', [[-4.5, 2.0], [-4.1, 0.2], [-0.2, -0.4], [5.2, -0.4], [6.2, 0.3], [6.2, by - br + 0.35], [0.9, by - br + 0.35], [0.9, top - 0.1], [-3.1, top - 0.1], [-4.1, 3.6]], -1.6, 1.6, M.orange);
    tube(S, [-1.72, 0.55, 4.9], [1.72, 0.55, 4.9], 0.46, 0.46, M.dark, { n: 8 });       // the hinge pin
    box(S, -0.9, top - 0.15, -2.7, 0.9, top + 0.45, 0.8, M.poly);                      // the latch on top
    for (let i = 0; i < 4; i++) box(S, -0.96, top + 0.42, -2.4 + i * 0.75, 0.96, top + 0.62, -2.1 + i * 0.75, M.dark);
    box(S, -1.95, 2.2, -1.2, -1.55, 3.4, 0.8, M.poly);                                   // the lever on the left
    // the hammer, its spur ridged
    ext(S, 'zy', [[-3.0, 2.6], [-2.9, 4.5], [-3.3, 5.3], [-4.3, 5.8], [-5.05, 5.6], [-4.35, 4.95], [-3.9, 4.0], [-3.9, 2.6]], -0.55, 0.55, M.poly);
    for (let i = 0; i < 3; i++) { const z = -3.85 - i * 0.4; box(S, -0.58, 5.45 + i * 0.03, z, 0.58, 5.75 + i * 0.03, z + 0.16, M.dark); }
    // the big trigger guard (room for gloves) and a wide trigger
    guardLoop(S, [[5.4, -0.3], [5.7, -1.7], [5.2, -3.1], [3.9, -4.1], [2.1, -4.4], [0.5, -4.0], [-0.6, -3.0], [-1.0, -1.8]],
      [[4.6, -0.3], [4.85, -1.5], [4.4, -2.6], [3.4, -3.25], [2.1, -3.45], [0.9, -3.15], [0.1, -2.4], [-0.3, -1.6]], 0.6, M.orange);
    ext(S, 'zy', [[2.6, -0.3], [3.3, -0.3], [3.2, -1.3], [2.8, -2.2], [2.2, -2.75], [1.95, -2.45], [2.45, -1.6], [2.65, -0.9]], -0.38, 0.38, M.orange);
    // the chunky grip with a ribbed panel on each side, and a lanyard ring at the bottom
    ext(S, 'zy', [[-4.5, 0.4], [-0.3, 0.1], [-0.8, -3.0], [-1.5, -6.8], [-1.9, -9.6], [-2.7, -10.6], [-6.2, -10.6], [-6.9, -9.8], [-6.7, -6.4], [-6.0, -3.0], [-5.1, -0.6]], -1.75, 1.75, M.orange);
    ext(S, 'zy', [[-4.4, -1.2], [-1.1, -1.4], [-1.55, -5.0], [-1.95, -8.8], [-2.65, -9.8], [-5.85, -9.8], [-6.25, -9.0], [-6.05, -5.6], [-5.4, -2.6]], -1.82, 1.82, M.orange, { tx: ribsY });
    for (let k = 0; k < 8; k++) {
      const a0 = k * Math.PI / 4, a1 = a0 + Math.PI / 4, c = [0, -11.3, -6.0];
      seg(S, vadd(c, [0, Math.sin(a0) * 0.75, Math.cos(a0) * 0.75]), vadd(c, [0, Math.sin(a1) * 0.75, Math.cos(a1) * 0.75]), 0.2, M.dark, { n: 4, id: k ? S.pid : undefined });
    }
    S.mark('muzzle', [0, by, 14.35]);
    handsOn(S, o, [0, 0.7, -2.4], -14, { w: 1.85, f: 2.3, b: -2.3, trig: true });
  }

  function shotgun(S, o) {
    const pz = o.pump ? 14.5 : 21.5;
    ext(S, 'xy', [[-1.9, -2.3], [1.9, -2.3], [1.9, 1.7], [1.3, 2.5], [-1.3, 2.5], [-1.9, 1.7]], -4.5, 14, M.dark);
    box(S, 1.95, 0.0, 2.0, 2.05, 1.5, 8.0, M.steel);                                      // ejection port (right)
    tube(S, [0, 0.9, 13.5], [0, 0.9, 62], 1.15, 1.15, M.steel, { n: 10 });              // barrel
    tube(S, [0, -1.35, 13.5], [0, -1.35, 52], 1.0, 1.0, M.dark, { n: 8 });              // magazine tube
    tube(S, [0, -1.35, 52], [0, -1.35, 53.6], 1.15, 1.1, M.steel, { n: 8 });
    box(S, -1.3, -2.5, 49.5, 1.3, 2.15, 51.2, M.dark);                                    // barrel clamp
    box(S, -0.35, 2.0, 60.6, 0.35, 2.75, 61.4, M.brass);                                  // bead sight
    const groove = [[0, 1.7], [0.05, 2.3]];
    for (let i = 0; i < 4; i++) { const a = 0.16 + i * 0.2; groove.push([a, 2.3], [a + 0.02, 2.02], [a + 0.07, 2.02], [a + 0.09, 2.3]); }
    groove.push([0.95, 2.3], [1, 1.7]);
    lathe(S, [0, -1.35, pz], [0, -1.35, pz + 15], groove, M.walnut, { n: 10, sx: 1.12, tx: grainZ });
    // shells in a holder on the left side
    box(S, -2.35, -1.9, 0.0, -1.9, 1.3, 10.6, M.dark);
    for (let i = 0; i < 4; i++) {
      const z = 1.3 + i * 2.65;
      tube(S, [-3.0, -2.1, z], [-3.0, 0.8, z], 0.98, 0.98, M.shell, { n: 8 });
      tube(S, [-3.0, 0.8, z], [-3.0, 1.55, z], 1.04, 1.04, M.brass, { n: 8 });
    }
    trigGuard(S, -1.0, 4.0, -2.3, -4.0, M.dark);
    box(S, -0.3, -3.4, 0.5, 0.3, -2.3, 1.0, M.steel);
    ext(S, 'zy', [[-4.5, 2.0], [-4.5, -2.3], [-8.0, -3.6], [-13, -7.5], [-15, -5.5], [-11, 0.8]], -1.8, 1.8, M.walnut, { tx: grainZ });
    ext(S, 'zy', gripOutline(-7.2, -2.8, 9.2, 2.6).map(([z, y]) => [z, y - 2.1]), -1.6, 1.6, M.walnut, { tx: grainZ });
    S.mark('muzzle', [0, 0.9, 62.4]);
    handsOn(S, o, [0, -1.6, -4.4], -16, { w: 1.65, f: 1.9, b: -2.4, trig: true }, () => {
      S.push().T(0, -1.35, pz + 7.2);
      const W = S.at(cradle(S, 2.3));
      S.pop();
      return W;
    });
  }

  function smg(S, o) {
    ext(S, 'xy', [[-1.5, -1.6], [1.5, -1.6], [1.5, 1.9], [1.0, 2.5], [-1.0, 2.5], [-1.5, 1.9]], -5, 13.5, M.poly);
    box(S, -0.8, 2.5, -4.6, 0.8, 2.95, 12.8, M.dark);
    for (let z = -4.2; z < 12.3; z += 1.3) box(S, -0.88, 2.9, z, 0.88, 3.2, z + 0.6, M.dark);
    box(S, -0.35, 3.1, -2.6, 0.35, 3.8, -2.0, M.dark);                                    // ring sight
    lathe(S, [0, 4.45, -2.6], [0, 4.45, -2.0], [[0, 0.8], [1, 0.8]], M.dark, { n: 10, caps: false });
    box(S, -0.55, 3.1, 11.2, 0.55, 3.5, 12.9, M.dark);                                    // front sight hood + post
    lathe(S, [0, 4.25, 11.5], [0, 4.25, 12.6], [[0, 0.9], [1, 0.9]], M.dark, { n: 8, caps: false });
    box(S, -0.17, 3.4, 11.9, 0.17, 4.5, 12.2, M.dark);
    lathe(S, [0, 0.3, 13.4], [0, 0.3, 23], [[0, 1.3], [0.1, 1.3], [0.12, 1.47], [0.22, 1.47], [0.24, 1.3], [0.34, 1.3], [0.36, 1.47], [0.46, 1.47], [0.48, 1.3], [0.58, 1.3], [0.6, 1.47], [0.7, 1.47], [0.72, 1.3], [1, 1.3]], M.dark, { n: 10 });
    tube(S, [0, 0.3, 23], [0, 0.3, 25], 0.78, 0.78, M.steel, { n: 8 });
    S.push().T(0, -1.4, 7.4).pitch(8);
    box(S, -0.85, -12.4, -1.3, 0.85, 0.2, 1.3, M.dark); box(S, -1.0, -13.1, -1.5, 1.0, -12.4, 1.6, M.steel);
    S.pop();
    box(S, -1.25, -3.3, 5.5, 1.25, -1.5, 9.4, M.poly);                                    // magazine well
    ext(S, 'zy', gripOutline(-3.0, 0.9, 10.0, 2.2).map(([z, y]) => [z, y - 1.5]), -1.5, 1.5, M.poly);
    trigGuard(S, 0.8, 5.0, -1.6, -3.9, M.poly);
    box(S, -0.3, -3.0, 2.4, 0.3, -1.6, 2.9, M.steel);
    tube(S, [0, -1.5, 16.6], [0, -8.6, 15.8], 1.3, 1.2, M.poly, { n: 8 });                 // front grip
    box(S, -1.45, -1.9, 14.4, 1.45, -1.1, 18.8, M.poly);
    box(S, -1.3, -1.2, -6.3, 1.3, 2.1, -5.0, M.dark);                                     // rear cap
    box(S, -2.35, 0.6, 9.4, -1.5, 1.35, 11.0, M.steel);                                   // cocking handle
    S.mark('muzzle', [0, 0.3, 25.4]);
    handsOn(S, o, [0, -0.6, -0.9], -12, { w: 1.55, f: 2.2, b: -2.4, trig: true }, () => {
      S.push().T(0, -1.9, 16.3).pitch(-6);
      const W = leftFist(S, { w: 1.3, f: 1.3, b: -1.3 });
      S.pop();
      return W;
    });
  }

  function rifle(S, o) {
    ext(S, 'xy', [[-1.6, -1.6], [1.6, -1.6], [1.6, 2.0], [1.1, 2.6], [-1.1, 2.6], [-1.6, 2.0]], -5, 14.5, M.dark);
    box(S, -0.9, 2.6, -4.5, 0.9, 3.1, 13.6, M.dark);
    for (let z = -4.2; z < 13.2; z += 1.2) box(S, -0.98, 3.0, z, 0.98, 3.3, z + 0.55, M.dark);
    ext(S, 'xy', ring2(0, 0.55, 2.25, 2.35), 14.3, 36.5, M.tan);                       // handguard
    for (let i = 0; i < 5; i++) { const z = 16.5 + i * 3.9; box(S, -2.17, -0.1, z, 2.17, 1.2, z + 2.2, M.dark); }
    box(S, -0.85, -0.8, 36.3, 0.85, 1.8, 38.2, M.dark);                                   // gas block
    tube(S, [0, 0.5, 38], [0, 0.5, 56], 0.78, 0.72, M.steel, { n: 8 });
    lathe(S, [0, 0.5, 55.5], [0, 0.5, 60.5], [[0, 1.0], [1, 1.0]], M.dark, { n: 8 });   // flash hider
    for (let i = 0; i < 3; i++) box(S, -1.08, 0.2 + 0, 56.3 + i * 1.4, 1.08, 0.8, 56.9 + i * 1.4, M.steel);
    // scope
    box(S, -0.8, 3.2, 2.4, 0.8, 4.4, 3.8, M.dark); box(S, -0.8, 3.2, 9.6, 0.8, 4.4, 11.0, M.dark);
    lathe(S, [0, 5.3, -0.5], [0, 5.3, 15.5], [[0, 1.3], [0.04, 1.6], [0.17, 1.6], [0.25, 1.05], [0.72, 1.05], [0.84, 1.75], [1, 1.8]], M.dark, { n: 10 });
    tube(S, [0, 5.3, -0.58], [0, 5.3, -0.48], 1.2, 1.2, M.lens, { n: 10 });
    box(S, -0.65, 5.65, -0.62, -0.2, 6.1, -0.59, M.white);                               // a glint on the lens
    tube(S, [0, 6.2, 6.6], [0, 7.2, 6.6], 0.7, 0.7, M.dark, { n: 8 });                   // turrets
    tube(S, [0.9, 5.3, 6.6], [1.9, 5.3, 6.6], 0.65, 0.65, M.dark, { n: 8 });
    // magazine (curved)
    ext(S, 'zy', [[6.0, -1.6], [10.6, -1.6], [11.8, -6.0], [13.6, -10.6], [9.0, -11.5], [7.3, -6.6]], -1.05, 1.05, M.dark);
    trigGuard(S, -0.6, 4.6, -1.6, -3.9, M.dark);
    box(S, -0.3, -3.0, 1.0, 0.3, -1.6, 1.5, M.steel);
    ext(S, 'zy', gripOutline(-3.4, 0.4, 10.0, 2.4).map(([z, y]) => [z, y - 1.5]), -1.5, 1.5, M.tan);
    ext(S, 'zy', [[-5, 2.4], [-5, -1.6], [-9, -2.8], [-14, -6.5], [-16, -4.5], [-11, 2.0]], -1.75, 1.75, M.tan);
    box(S, -2.6, 0.5, 6.2, -1.6, 1.25, 8.0, M.steel);                                     // charging handle
    S.mark('muzzle', [0, 0.5, 60.8]);
    handsOn(S, o, [0, -0.6, -1.0], -14, { w: 1.55, f: 2.1, b: -2.5, trig: true }, () => {
      S.push().T(0, 0.55, 27);
      const W = S.at(cradle(S, 2.3));
      S.pop();
      return W;
    });
  }

  function autoshotgun(S, o) {
    ext(S, 'xy', [[-2.2, -2.4], [2.2, -2.4], [2.2, 2.4], [1.5, 3.2], [-1.5, 3.2], [-2.2, 2.4]], -6, 16, M.poly);
    box(S, -1.1, 3.2, -5.4, 1.1, 3.8, 15.4, M.dark);                                      // top rail
    box(S, -1.4, 3.8, -5.2, 1.4, 5.4, -3.4, M.dark); box(S, -0.45, 5.3, -5.25, 0.45, 5.6, -3.4, M.poly);   // rear sight block
    box(S, -0.3, 3.8, 14.0, 0.3, 5.2, 15.0, M.dark);
    // ventilated heat shield over a fat barrel
    box(S, -2.0, -1.4, 15.8, 2.0, 2.8, 35.5, M.steel);
    for (let i = 0; i < 5; i++) {
      const z = 17.2 + i * 3.6;
      box(S, -2.06, 0.0, z, 2.06, 1.6, z + 2.2, M.dark);
      box(S, -1.2, 2.75, z, 1.2, 2.86, z + 2.2, M.dark);
    }
    tube(S, [0, 0.7, 35], [0, 0.7, 40.5], 1.3, 1.3, M.dark, { n: 10 });
    box(S, -1.75, -0.7, 40.2, 1.75, 2.1, 44.4, M.steel);                                  // muzzle brake
    for (let i = 0; i < 2; i++) box(S, -1.82, 0.1, 40.9 + i * 1.8, 1.82, 1.3, 41.9 + i * 1.8, M.dark);
    // the drum magazine
    const dz = 14, dy = -7.4, dr = 6.2;
    lathe(S, [-2.6, dy, dz], [2.6, dy, dz], [[0, dr - 0.6], [0.08, dr], [0.92, dr], [1, dr - 0.6]], M.dark, { n: 16, ref: [0, 0, 1] });
    for (const sd of [-1, 1]) {   // a red ring and a hub on both faces of the drum
      tube(S, [2.72 * sd, dy, dz], [2.6 * sd, dy, dz], dr - 1.4, dr - 1.4, M.red, { n: 16, ref: [0, 0, 1] });
      tube(S, [2.8 * sd, dy, dz], [2.68 * sd, dy, dz], dr - 2.3, dr - 2.3, M.dark, { n: 16, ref: [0, 0, 1] });
      tube(S, [3.2 * sd, dy, dz], [2.7 * sd, dy, dz], 1.3, 1.3, M.steel, { n: 8, ref: [0, 0, 1] });
    }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; box(S, -2.9, dy + Math.sin(a) * 2.5 - 0.35, dz + Math.cos(a) * 2.5 - 0.35, -2.7, dy + Math.sin(a) * 2.5 + 0.35, dz + Math.cos(a) * 2.5 + 0.35, M.steel); }
    box(S, -1.5, -2.6, dz - 3.2, 1.5, -1.0, dz + 3.2, M.dark);                            // drum latch
    trigGuard(S, -1.2, 3.6, -2.4, -4.3, M.poly);
    box(S, -0.3, -3.6, 0.4, 0.3, -2.4, 0.9, M.steel);
    ext(S, 'zy', gripOutline(-3.8, 0.0, 10.4, 2.4).map(([z, y]) => [z, y - 2.2]), -1.7, 1.7, M.poly);
    ext(S, 'zy', [[-6, 3.0], [-6, -2.4], [-9, -3.4], [-11, -6.0], [-12.5, -4.6], [-9.5, 2.2]], -1.9, 1.9, M.poly);
    tube(S, [0, -1.4, 29.5], [0, -9.0, 28.0], 1.35, 1.25, M.poly, { n: 8 });              // front grip
    box(S, -2.06, -1.5, 23.2, 2.06, 2.86, 24.6, M.hazard);                                // yellow band
    S.mark('muzzle', [0, 0.7, 44.6]);
    handsOn(S, o, [0, -1.4, -1.8], -14, { w: 1.75, f: 2.0, b: -2.4, trig: true }, () => {
      S.push().T(0, -1.9, 29.3).pitch(-10);
      const W = leftFist(S, { w: 1.35, f: 1.35, b: -1.35 });
      S.pop();
      return W;
    });
  }

  function flamer(S, o) {
    box(S, -2.0, -1.9, -6.5, 2.0, 2.2, 6.0, M.dark);                                      // rear housing
    lathe(S, [0, 2.2, 1.0], [0, 3.4, 1.0], [[0, 0.5], [0.5, 0.5], [0.55, 1.6], [1, 1.6]], M.red, { n: 8 });   // valve wheel
    tube(S, [0, 0, 5.5], [0, 0, 36], 1.6, 1.6, M.dark, { n: 10 });
    tube(S, [0, 0, 13], [0, 0, 33], 2.45, 2.45, M.steel, { n: 12 });                     // heat shield
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
      const z = 14.6 + i * 3.6, a = (100 + j * 40) * DEG, x = Math.cos(a) * 2.42, y = Math.sin(a) * 2.42;
      box(S, x - 0.45, y - 0.45, z, x + 0.45, y + 0.45, z + 1.6, M.dark);
    }
    lathe(S, [0, 0, 35.5], [0, 0, 41.5], [[0, 1.55], [0.55, 1.6], [1, 2.15]], M.brass, { n: 10 });   // nozzle
    box(S, -0.65, -2.9, 36.5, 0.65, -1.6, 41.0, M.steel);                                 // pilot light
    tube(S, [0, -2.25, 40.8], [0, -2.25, 41.6], 0.45, 0.45, M.dark, { n: 6 });
    // the fuel tank (red, yellow band, gauge at the back)
    const tz0 = 6, tz1 = 29, tx = -3.4, ty = -5.6;
    lathe(S, [tx, ty, tz0], [tx, ty, tz1], [[0, 1.4], [0.03, 3.0], [0.08, 3.5], [0.92, 3.5], [0.97, 3.0], [1, 1.4]], M.red, { n: 12 });
    tube(S, [tx, ty, 16.4], [tx, ty, 19.0], 3.58, 3.58, M.hazard, { n: 12 });
    for (const z of [9, 25]) tube(S, [tx, ty, z], [tx, ty, z + 1.2], 3.6, 3.6, M.dark, { n: 12 });
    tube(S, [tx, ty, tz0 - 0.6], [tx, ty, tz0 + 0.2], 1.25, 1.25, M.white, { n: 10 });  // gauge
    box(S, tx - 0.12, ty - 0.1, tz0 - 0.68, tx + 0.12, ty + 0.95, tz0 - 0.6, M.red);
    seg(S, [tx + 0.8, ty + 3.1, tz0 + 1.5], [-0.8, -1.9, 3.0], 0.6, M.rubber);            // hose
    seg(S, [tx, ty + 3.3, tz1 - 2], [-1.0, -1.6, 30], 0.6, M.rubber);
    trigGuard(S, -1.0, 3.6, -1.9, -4.0, M.dark);
    box(S, -0.3, -3.4, 0.3, 0.3, -1.9, 0.8, M.steel);
    ext(S, 'zy', gripOutline(-3.8, -0.2, 10.0, 2.2).map(([z, y]) => [z, y - 1.9]), -1.55, 1.55, M.poly);
    tube(S, [0, -1.5, 35], [0, -8.6, 34], 1.3, 1.2, M.poly, { n: 8 });                   // front grip
    box(S, -1.3, -2.4, 33.2, 1.3, -1.4, 36.6, M.dark);
    S.mark('muzzle', [0, 0, 41.8]); S.mark('pilot', [0, -2.25, 41.8]);
    handsOn(S, o, [0, -1.6, -1.9], -12, { w: 1.6, f: 2.0, b: -2.3, trig: true }, () => {
      S.push().T(0, -1.9, 34.6).pitch(-8);
      const W = leftFist(S, { w: 1.3, f: 1.3, b: -1.3 });
      S.pop();
      return W;
    });
  }

  function rocket(S, o) {
    // the tube, with a flared back end and a ribbed rubber sleeve
    lathe(S, [0, 0, -18], [0, 0, 64], [[0, 3.7], [0.94, 3.7], [0.95, 4.1], [1, 4.1]], M.olive, { n: 12 });
    const rib = [[0, 4.15]];
    for (let i = 0; i < 6; i++) { const a = 0.05 + i * 0.15; rib.push([a, 4.15], [a + 0.01, 3.98], [a + 0.04, 3.98], [a + 0.05, 4.15]); }
    rib.push([1, 4.15]);
    lathe(S, [0, 0, 8], [0, 0, 28], rib.map(([t, r]) => [t, r - 0.15]), M.rubber, { n: 12 });
    for (const z of [34, 52]) tube(S, [0, 0, z], [0, 0, z + 1.2], 4.0, 4.0, M.dark, { n: 12 });
    tube(S, [0, 0, 44], [0, 0, 46], 3.92, 3.92, M.hazard, { n: 12 });
    if (!o.empty) {   // the rocket's warhead sticks out of the front
      lathe(S, [0, 0, 63], [0, 0, 95], [[0, 3.0], [0.06, 3.6], [0.26, 5.4], [0.5, 5.4], [0.58, 4.9]], M.green, { n: 12, caps: false });
      tube(S, [0, 0, 63 + 32 * 0.4], [0, 0, 63 + 32 * 0.46], 5.46, 5.46, M.hazard, { n: 12 });
      lathe(S, [0, 0, 63 + 32 * 0.58], [0, 0, 95], [[0, 4.9], [0.5, 2.6], [0.82, 1.2], [1, 0.4]], M.red, { n: 12 });
    }
    // sight box on the left with a lens at the back
    box(S, -6.6, 0.4, 16, -4.2, 3.6, 27, M.dark);
    box(S, -4.3, 1.2, 17.5, -3.7, 2.6, 25.5, M.dark);
    lathe(S, [-5.4, 2.0, 13.6], [-5.4, 2.0, 16.1], [[0, 1.45], [1, 1.15]], M.rubber, { n: 8 });
    tube(S, [-5.4, 2.0, 13.5], [-5.4, 2.0, 13.62], 1.0, 1.0, M.lens, { n: 8 });
    box(S, -5.85, 2.3, 13.42, -5.45, 2.7, 13.47, M.white);
    // grips under the tube
    box(S, -1.6, -5.0, 10, 1.6, -3.4, 24, M.dark);
    ext(S, 'zy', gripOutline(13.0, 17.0, 9.5, 2.2).map(([z, y]) => [z, y - 4.8]), -1.5, 1.5, M.poly);
    trigGuard(S, 17.2, 21.6, -4.8, -7.4, M.dark);
    box(S, -1.2, -5.0, 32, 1.2, -3.6, 37, M.dark);
    tube(S, [0, -4.4, 35], [0, -12.4, 34], 1.3, 1.2, M.poly, { n: 8 });
    S.mark('muzzle', [0, 0, 70]);
    handsOn(S, o, [0, -5.0, 14.2], -12, { w: 1.55, f: 2.2, b: -2.3, trig: true }, () => {
      S.push().T(0, -5.0, 34.8).pitch(-8);
      const W = leftFist(S, { w: 1.3, f: 1.3, b: -1.3 });
      S.pop();
      return W;
    });
  }

  function minigun(S, o) {
    const sp = o.spin || 0, R = 3.3;
    for (let k = 0; k < 6; k++) {
      const a = sp + k * Math.PI / 3, x = Math.cos(a) * R, y = Math.sin(a) * R;
      tube(S, [x, y, 10], [x, y, 66], 0.95, 0.95, M.steel, { n: 6 });
      tube(S, [x, y, 66], [x, y, 66.4], 0.5, 0.5, M.dark, { n: 6 });
    }
    tube(S, [0, 0, 10], [0, 0, 62], 1.5, 1.5, M.dark, { n: 8 });
    for (const z of [30, 48]) lathe(S, [0, 0, z], [0, 0, z + 2.2], [[0, 4.7], [1, 4.7]], M.dark, { n: 6, rot: sp });
    lathe(S, [0, 0, 62], [0, 0, 64.4], [[0, 4.8], [1, 4.8]], M.steel, { n: 6, rot: sp });
    // the rotor housing, the motor box (olive, yellow stripes) and its cap
    lathe(S, [0, 0, 2], [0, 0, 11], [[0, 5.6], [0.75, 5.6], [1, 4.8]], M.dark, { n: 12 });
    box(S, -3.6, -4.6, -9, 3.6, 3.4, 3, M.olive);
    for (let i = 0; i < 3; i++) box(S, -3.68, -3.6 + i * 2.2, -7.5, -3.55, -2.8 + i * 2.2, 1.5, M.hazard);
    tube(S, [3.6, -0.8, -5], [5.6, -0.8, -5], 1.6, 1.6, M.dark, { n: 8 });
    // ammo feed from the right with bullets
    box(S, 3.6, -3.4, -0.5, 8.5, -0.6, 3.5, M.dark);
    for (let i = 0; i < 5; i++) {
      const x = 4.5 + i * 1.05;
      tube(S, [x, -0.6, 1.5], [x, 1.2, 1.5], 0.42, 0.42, M.brass, { n: 6 });
      tube(S, [x, 1.2, 1.5], [x, 2.0, 1.5], 0.42, 0.12, M.brass, { n: 6 });
    }
    // side grip on the left (left hand) and rear grip (right hand)
    box(S, -7.6, -0.7, 5.0, -5.0, 0.7, 7.6, M.dark);
    tube(S, [-7.2, 0.6, 6.3], [-7.2, -7.2, 6.0], 1.3, 1.2, M.poly, { n: 8 });
    ext(S, 'zy', gripOutline(-8.0, -4.0, 9.5, 2.0).map(([z, y]) => [z, y - 4.6]), -1.55, 1.55, M.poly);
    trigGuard(S, -4.4, 0.2, -4.6, -6.8, M.dark);
    S.mark('muzzle', [0, 0, 66.6]);
    handsOn(S, o, [0, -4.8, -5.6], -10, { w: 1.6, f: 2.0, b: -2.2, trig: true }, () => {
      S.push().T(-7.2, 0.2, 6.2).pitch(-4);
      const W = leftFist(S, { w: 1.3, f: 1.3, b: -1.3 });
      S.pop();
      return W;
    });
  }

  function laser(S, o) {
    ext(S, 'zy', [[-6, 1.5], [-6, -1.9], [2, -2.2], [20, -1.8], [25, -1.2], [25, 0.2], [18, 2.4], [6, 3.6], [-2, 3.3]], -2.05, 2.05, M.white);
    box(S, -2.12, -0.8, -5.2, 2.12, 0.2, 23.5, M.dark);                                   // dark stripe
    box(S, -2.2, 0.75, 1.0, -1.9, 2.65, 10.5, M.dark);
    box(S, -2.26, 1.0, 1.5, -2.0, 2.4, 10.0, M.pink);                                     // power cell window
    box(S, -1.0, 3.3, 4.5, 1.0, 4.1, 10, M.dark);                                         // sight
    box(S, -0.95, 4.0, 5.0, -0.6, 5.9, 5.5, M.dark); box(S, 0.6, 4.0, 5.0, 0.95, 5.9, 5.5, M.dark); box(S, -0.95, 5.6, 5.0, 0.95, 5.95, 5.5, M.dark);
    box(S, -0.22, 4.55, 5.42, 0.22, 4.95, 5.5, M.reddot);
    tube(S, [0, 0.4, 22], [0, 0.4, 52], 1.1, 1.1, M.dark, { n: 10 });
    for (let i = 0; i < 5; i++) { const z = 25 + i * 4.2; tube(S, [0, 0.4, z], [0, 0.4, z + 2.0], 2.5, 2.5, M.pink, { n: 12 }); }
    for (let i = 0; i < 4; i++) { const z = 27.3 + i * 4.2; tube(S, [0, 0.4, z], [0, 0.4, z + 1.6], 1.7, 1.7, M.white, { n: 10 }); }
    box(S, -0.6, 2.0, 43, 0.6, 3.0, 58, M.white); box(S, -0.6, -2.2, 43, 0.6, -1.2, 58, M.white);   // prongs
    box(S, -0.5, 2.1, 57.6, 0.5, 2.9, 59, M.pink); box(S, -0.5, -2.1, 57.6, 0.5, -1.3, 59, M.pink);
    tube(S, [0, 0.4, 52], [0, 0.4, 53.5], 1.6, 1.3, M.white, { n: 10 });
    trigGuard(S, -0.8, 3.6, -2.0, -4.1, M.dark);
    box(S, -0.3, -3.5, 0.6, 0.3, -2.0, 1.1, M.steel);
    ext(S, 'zy', gripOutline(-3.6, 0.2, 10.0, 2.4).map(([z, y]) => [z, y - 2.0]), -1.5, 1.5, M.dark);
    S.mark('muzzle', [0, 0.4, 54]);
    handsOn(S, o, [0, -1.7, -1.6], -14, { w: 1.55, f: 2.1, b: -2.4, trig: true }, () => {
      S.push().T(0, -0.2, 18);
      const W = S.at(cradle(S, 2.1));
      S.pop();
      return W;
    });
  }

  // ---- Melee weapons (frame: the right hand's grip; the handle runs along +y) ----------------------------------
  function bat(S) {
    const prof = [[-19, 1.1], [-18.7, 2.15], [-17.3, 2.2], [-16.7, 1.35], [-10, 1.3], [4, 1.3], [14, 1.45], [26, 2.2], [38, 2.95], [50, 3.35], [58, 3.42], [60.4, 3.15], [61.6, 2.45], [62, 1.3]];
    lathe(S, [0, -19, 0], [0, 62, 0], prof.map(([y, r]) => [(y + 19) / 81, r]), M.wood, { n: 10, tx: grainY });
    tube(S, [0, 3.5, 0], [0, 5.0, 0], 1.38, 1.4, M.rubber, { n: 10 });                    // end of the grip tape
  }
  function axe(S) {
    lathe(S, [0, -19, 0], [0, 64, 0], [[0, 1.75], [0.02, 1.75], [0.04, 1.35], [1, 1.25]], M.walnut, { n: 8, tx: grainY });
    tube(S, [0, 1.0, 0], [0, 2.4, 0], 1.45, 1.45, M.rubber, { n: 8 });
    const t = 1.15, k = 1.35, H = (pts) => pts.map(([x, y]) => [x * k, 58 + (y - 58) * k]);   // the head, made big
    box(S, -2.3, 58 - 6 * k, -t - 0.15, 2.3, 58 + 5.6 * k, t + 0.15, M.red);                 // the eye round the handle
    ext(S, 'xy', H([[-1.6, 62.6], [-7, 61.4], [-11.2, 65.6], [-11.2, 50.8], [-7, 55.0], [-1.6, 53.2]]), -t, t, M.red);
    ext(S, 'xy', H([[-11.0, 65.8], [-12.3, 67.0], [-13.6, 64.8], [-14.0, 58.4], [-13.5, 51.4], [-12.3, 49.4], [-11.0, 50.6]]), -0.6, 0.6, M.chrome);
    ext(S, 'xy', H([[1.6, 62.6], [7.5, 60.8], [12.8, 58.8], [7.5, 56.8], [1.6, 54.4]]), -0.85, 0.85, M.red);
    box(S, -2.4, 58 + 5.4 * k, -0.6, 2.4, 58 + 6.2 * k, 0.6, M.steel);
  }
  function saber(S) {
    lathe(S, [0, -10.6, 0], [0, -8.6, 0], [[0, 1.5], [0.35, 1.85], [1, 1.75]], M.chrome, { n: 10 });
    const g = [[0, 1.55]];
    for (let i = 0; i < 6; i++) { const a = i / 6; g.push([a + 0.02, 1.42], [a + 0.08, 1.42], [a + 0.1, 1.58], [a + 0.16, 1.58]); }
    lathe(S, [0, -8.6, 0], [0, 3.2, 0], g, M.dark, { n: 10 });
    lathe(S, [0, 3.2, 0], [0, 5.3, 0], [[0, 1.8], [1, 1.8]], M.chrome, { n: 10 });
    lathe(S, [0, 5.3, 0], [0, 9.2, 0], [[0, 1.65], [0.5, 1.75], [0.75, 2.25], [1, 2.25]], M.steel, { n: 10 });
    box(S, -2.05, 3.6, -0.5, -1.6, 4.9, 0.5, M.red);
    tube(S, [0, 9.0, 0], [0, 72, 0], 1.05, 1.0, M.saber, { n: 8 });
    tube(S, [0, 72, 0], [0, 73, 0], 1.0, 0.45, M.saber, { n: 8 });
  }
  // The machete: a black grip with two rivets, a small guard and a long blade that widens near the tip (edge = -x).
  function machete(S) {
    lathe(S, [0, -11.5, 0], [0, 4.2, 0], [[0, 1.45], [0.05, 1.62], [0.11, 1.4], [0.5, 1.5], [0.92, 1.38], [1, 1.5]], M.rubber, { n: 8, sx: 0.78 });
    for (const y of [-7, -1.8]) lathe(S, [0, y, -1.25], [0, y, 1.25], [[0, 0.42], [1, 0.42]], M.chrome, { n: 6, ref: [1, 0, 0] });
    box(S, -2.4, 4.0, -0.75, 1.6, 5.3, 0.75, M.dark);                                      // the guard
    ext(S, 'xy', [[-1.7, 5.1], [1.45, 5.1], [1.6, 26], [1.45, 40], [0.6, 47.5], [-1.2, 50.5], [-3.4, 50.2], [-4.1, 45.5], [-3.6, 30], [-2.7, 13]], -0.3, 0.3, M.chrome);
    box(S, 0.95, 5.6, -0.36, 1.55, 40, 0.36, M.steel);                                     // the thick back of the blade
  }
  // Brass knuckles, worn on the fist: four rings round the fingers, the striking bar in front of them, and the
  // bar in the palm. Same frame as fist() with GRIP_MELEE (fingers at FINGER_Y, knuckles towards +x/+z).
  function knuckles(S) {
    const bx = 3.0, bz = 2.15;
    tube(S, [bx, 0.9, bz], [bx, -8.9, bz], 0.85, 0.85, M.brass, { n: 6, sx: 0.7 });       // the striking bar
    for (const y of [-1.45, -3.5, -5.5, -7.35]) {
      lathe(S, [2.25, y, 0.35], [1.1, y, 2.45], [[0, 1.3], [1, 1.3]], M.brass, { n: 10, caps: false });   // a finger ring
      seg(S, [bx + 0.3, y, bz + 0.2], [bx + 0.85, y, bz + 0.45], 0.62, M.brass);             // a rounded bump on the bar
    }
    tube(S, [-0.1, 0.6, -0.4], [-0.1, -8.6, -0.4], 0.95, 0.95, M.brass, { n: 8 });          // the bar in the palm
    seg(S, [bx, 0.9, bz], [-0.1, 0.6, -0.4], 0.5, M.brass);
    seg(S, [bx, -8.9, bz], [-0.1, -8.6, -0.4], 0.5, M.brass);
  }
  const GRIP_MELEE = { w: 1.4, f: 1.4, b: -1.4 };

  // ---- The weapons table --------------------------------------------------------------------------------------------
  // pos/ang place the gun (cm / degrees: yaw, pitch, roll), kick = [back, down, muzzle up deg, roll deg] at full
  // recoil, er/el = elbows (camera space), fx = muzzle flash size in pixels, shake = pixels of jitter while firing.
  const GUNS = table({
    pistol: { b: pistol, pos: [10.5, -6.6, 37], sc: 1.2, ang: [-13, 0, 3], kick: [3.5, 1.8, 2, 2], er: [24, -32, 14], fx: 15 },
    magnum: { b: magnum, pos: [10.5, -7.4, 37], sc: 1.2, ang: [-15, 0, 7], kick: [5, 0.6, 11, 4], er: [24, -32, 14], fx: 22 },
    flaregun: { b: flaregun, pos: [10.5, -6.8, 37], sc: 1.2, ang: [-13, 0, 3], kick: [4, 1.6, 5, 3], er: [24, -32, 14], fx: 18 },
    shotgun: { b: shotgun, pos: [11, -9.4, 33], ang: [-8, 0, 6], kick: [7, 2.8, 3, 4], er: [24, -30, 12], el: [-2, -36, 18], fx: 24 },
    smg: { b: smg, pos: [10.5, -8.8, 33], ang: [-8, 0, 6], kick: [1.6, 0.5, 1.5, 1], er: [24, -31, 12], el: [-2, -36, 18], fx: 12, shake: 1.5 },
    rifle: { b: rifle, pos: [11, -9.8, 33], ang: [-8, 0, 6], kick: [3.6, 1.4, 2, 2], er: [24, -30, 12], el: [-2, -36, 18], fx: 17 },
    autoshotgun: { b: autoshotgun, pos: [11.5, -9.8, 33], ang: [-8, 0, 6], kick: [5.5, 2.4, 3, 3], er: [25, -30, 12], el: [-2, -36, 18], fx: 22 },
    flamer: { b: flamer, pos: [11, -9.2, 32], ang: [-8, 0, 6], kick: [0.6, 0.3, 0.5, 0.5], er: [24, -31, 12], el: [-2, -36, 18], shake: 0.8 },
    rocket: { b: rocket, pos: [12, -10.5, 28], ang: [-7, 0, 5], kick: [6, 2.0, 4, 2], er: [24, -30, 10], el: [-2, -36, 16], fx: 30 },
    minigun: { b: minigun, pos: [7, -12.5, 30], ang: [-5, 0, 3], kick: [0, 0, 0, 0], er: [22, -32, 8], el: [-12, -34, 12], fx: 14, shake: 2, spin: true },
    laser: { b: laser, pos: [11, -9.4, 33], ang: [-8, 0, 6], kick: [1.6, 0.5, 1, 1], er: [24, -31, 12], el: [-2, -36, 18], halo: { r: 3, rgb: [255, 50, 110], a: 0.55 } },
  });
  // Melee poses: [swing progress, hand position, handle direction, which way the fingers face].
  // the hands roll over after the hit (backs of the gloves up), except the axe, whose blade must lead
  const SWING = (idle, idleZ, roll = [0, -1, 0.3]) => [[0, idle[0], idle[1], idleZ], [0.18, [19, -7, 30], [0.55, 0.62, 0.56], [-0.3, -0.5, 0.8]],
    [0.45, [10, -8, 32], [-0.8, 0.15, 0.58], [0, 1, 0]], [0.72, [1, -10.5, 39], [-0.85, -0.3, 0.45], roll],
    [1, [-7, -19, 34], [-0.6, -0.65, 0.45], roll]];
  // A straight punch: wind up, jab towards the middle of the screen, come back. Palm down, knuckles forward, so you
  // see the back of the glove and the brass on top of the fingers.
  const PUNCH = [[0, [9.5, -7, 25], [-0.92, 0.32, 0.2], [0.1, 0.2, 0.97]], [0.14, [11, -8.2, 22], [-0.9, 0.38, 0.2], [0.1, 0.25, 0.96]],
    [0.36, [3, -5, 38], [-0.98, 0.12, 0.15], [0, 0.1, 1]], [0.55, [4, -5.5, 36], [-0.98, 0.12, 0.15], [0, 0.1, 1]],
    [1, [9.5, -7, 25], [-0.92, 0.32, 0.2], [0.1, 0.2, 0.97]]];
  const MELEE = table({
    knuckles: { b: knuckles, two: false, fist: true, tip: 4, trail: null, keys: PUNCH },
    machete: { b: machete, two: false, tip: 48, trail: '#ffffff', keys: SWING([[13.5, -11, 32], [-0.1, 0.38, 0.92]], [0, -0.9, 0.42], [0, 1, 0]) },
    bat: { b: bat, two: true, tip: 60, trail: '#ffffff', keys: SWING([[14, -11.5, 33], [-0.07, 0.3, 0.95]], [-0.8, 0, 0.6]) },
    axe: { b: axe, two: true, tip: 57, trail: '#ffffff', keys: SWING([[14, -11.5, 33], [-0.12, 0.42, 0.9]], [0, -0.9, 0.42], [0, 1, 0]) },
    saber: { b: saber, two: false, tip: 70, trail: '#7dff8a', halo: { r: 4, rgb: [60, 255, 90], a: 0.75 },
      keys: SWING([[13, -10.5, 32], [-0.08, 0.3, 0.95]], [-0.8, 0, 0.6]) },
  });
  function keyPose(keys, s) {
    let i = 0;
    while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], u = smooth(clamp((s - a[0]) / (b[0] - a[0]), 0, 1));
    return { P: vlerp(a[1], b[1], u), D: vnorm(vlerp(vnorm(a[2]), vnorm(b[2]), u)), Z: vnorm(vlerp(vnorm(a[3]), vnorm(b[3]), u)), open: u > 0.5 ? b[4] : a[4] };
  }

  // ---- Sprites ---------------------------------------------------------------------------------------------------
  function gunSprite(id, k, variant, spin) {
    const g = GUNS[id], S = new Shape();
    S.T(...g.pos).yaw(g.ang[0]).pitch(g.ang[1]).roll(g.ang[2]);
    S.T(0, -g.kick[1] * k, -g.kick[0] * k).pitch(g.kick[2] * k).roll(g.kick[3] * k);
    if (g.sc) S.mul(mScale(g.sc, g.sc, g.sc));
    g.b(S, { hands: true, er: g.er, el: g.el, sc: g.sc || 1, pump: variant === 'pump', empty: variant === 'empty', spin });
    return sprite(S, g.halo);
  }
  function meleeSprite(id, s) {
    const g = MELEE[id], S = new Shape(), p = keyPose(g.keys, Math.max(0, s));
    S.mul(mAim(p.P, p.D, p.Z));
    g.b(S);
    const W = S.at(fist(S, GRIP_MELEE));
    arm(S, W, vadd(W, [12, -20, -15]));
    if (g.two) {
      S.T(0, -8.8, 0);
      const WL = leftFist(S, GRIP_MELEE);
      arm(S, WL, vadd(WL, [-7, -21, -15]));
    }
    return sprite(S, g.halo);
  }
  // [t, hand position, hand direction, finger direction, open hand]
  const THROW = [[0, [13, -9.5, 30], [-0.1, 0.95, 0.3], [-0.6, 0, 0.8], 0], [0.2, [15, -3, 26], [0.1, 0.9, -0.2], [-0.5, 0.2, 0.8], 0],
    [0.4, [14, 3, 22], [0.15, 0.6, -0.75], [-0.4, 0.6, 0.6], 0], [0.55, [9, 1, 30], [-0.1, 0.8, 0.4], [-0.3, 0.2, 0.9], 0],
    [0.66, [5, -2, 38], [-1, 0.1, 0], [0, 0.5, 0.87], 1], [0.8, [6, -8, 38], [-1, -0.1, 0], [0, 0.1, 1], 1],
    [1, [14, -26, 26], [-0.6, -0.5, 0.3], [0, -0.4, 1], 1]];
  function grenade(S) {
    lathe(S, [0, -3.3, 0], [0, 3.0, 0], [[0, 0.7], [0.08, 2.0], [0.2, 2.8], [0.3, 2.55], [0.42, 2.95], [0.54, 2.65], [0.66, 2.9], [0.78, 2.45], [0.9, 1.9], [1, 1.2]], M.green, { n: 10 });
    tube(S, [0, 2.9, 0], [0, 4.2, 0], 1.15, 1.05, M.steel, { n: 8 });
    box(S, 0.6, 3.9, -0.55, 2.2, 4.4, 0.55, M.steel);                                       // the spoon
    S.push().T(2.35, 4.1, 0).roll(12); box(S, 0, -5.6, -0.55, 0.4, 0, 0.55, M.steel); S.pop();
    for (let k = 0; k < 8; k++) {                                                            // the pin's ring
      const a0 = k * Math.PI / 4, a1 = a0 + Math.PI / 4, c = [-2.4, 4.3, 0];
      seg(S, vadd(c, [Math.cos(a0) * 1.1, Math.sin(a0) * 1.1, 0]), vadd(c, [Math.cos(a1) * 1.1, Math.sin(a1) * 1.1, 0]), 0.22, M.chrome, { n: 4, id: k ? S.pid : undefined });
    }
  }
  function throwSprite(t) {
    const p = keyPose(THROW, t), S = new Shape();
    const g = { w: 2.4, f: 2.4, b: -2.4 };
    S.push().mul(mAim(p.P, p.D, p.Z));
    let W;
    if (!p.open) {
      W = S.at(fist(S, g));
      S.push().T(0.3, 0.2, 0.8); grenade(S); S.pop();
    } else W = S.at(openHand(S, g));
    S.pop();
    arm(S, W, vadd(W, [10, -20, -16]));
    if (t >= 0.62 && t < 0.8) {
      const u = (t - 0.62) / 0.18;
      S.push().T(p.P[0] - 2 - 3 * u, p.P[1] + 3 + 4 * u, p.P[2] + 5 + 40 * u).roll(u * 140).pitch(u * 90);
      grenade(S);
      S.pop();
    }
    return sprite(S);
  }

  // ---- Live effects -----------------------------------------------------------------------------------------------
  function star(c, x, y, r0, r1, n, rot, col) {
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, r = i % 2 ? r1 : r0; i ? c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.closePath(); c.fill();
  }
  function flashSprite(r, v) {
    r = Math.max(3, Math.round(r / 2) * 2);
    return cached('fx|' + r + '|' + v, () => {
      const s = r * 2 + 4, cv = newCanvas(s, s), c = cv.getContext('2d'), m = s / 2, rot = v * 0.55 + 0.2;
      star(c, m, m, r, r * 0.4, 8, rot, '#ff7612');
      star(c, m, m, r * 0.74, r * 0.33, 8, rot + 0.39, '#ffcf35');
      star(c, m, m, r * 0.46, r * 0.24, 6, rot + 0.2, '#fff4c4');
      circle(c, m, m, r * 0.18, '#ffffff');
      const d = c.getImageData(0, 0, s, s);
      for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] < 110 ? 0 : 255;
      c.putImageData(d, 0, 0);
      return cv;
    });
  }
  function muzzleFlash(c, x, y, r, t) {
    const cv = flashSprite(r, Math.floor(t * 37) % 4);
    c.drawImage(cv, Math.round(x - cv.width / 2), Math.round(y - cv.height / 2));
  }
  function flameJet(c, x0, y0, f, t) {
    const N = 18, reach = 0.35 + 0.65 * f;
    const cols = ['#b8240b', '#ff6a14', '#ffb52e', '#fff2b0'], sc = [1, 0.78, 0.55, 0.3];
    for (let L = 0; L < 4; L++) {
      c.fillStyle = cols[L];
      for (let i = N; i >= 0; i--) {
        const u = (i / N) * reach, ph = t * 26 - i * 0.85;
        const x = x0 + (240 - x0) * u + Math.sin(ph * 1.7 + L) * 4 * u, y = y0 + (135 - y0) * u + Math.cos(ph * 1.3) * 3 * u - Math.sin(u * Math.PI) * 6;
        const r = (23 * (1 - u * 0.8) + 3.5 * Math.sin(ph)) * sc[L] * (0.6 + 0.4 * f);
        if (r > 0.6) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
      }
    }
  }
  function beam(c, x0, y0, f, t) {
    const dx = 240 - x0, dy = 135 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, wob = 0.85 + 0.15 * Math.sin(t * 70);
    const band = (w0, w1, col) => poly(c, [x0 + nx * w0, y0 + ny * w0, 240 + nx * w1, 135 + ny * w1, 240 - nx * w1, 135 - ny * w1, x0 - nx * w0, y0 - ny * w0], col);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.45 * f; band(10 * wob, 3.5, '#ff1f55'); circle(c, x0, y0, 10 * f, '#ff2a60'); circle(c, 240, 135, 7 * f * wob, '#ff2a60');
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    band(4.2 * wob * f + 1, 1.6, '#ff2d5e'); band(1.8 * f + 0.5, 0.6, '#ffe2ec');
    star(c, 240, 135, 6 * f * wob + 2, 2, 4, t * 9, '#ffe2ec');
    circle(c, x0, y0, 3.5 * f + 1, '#ffe2ec');
    c.restore();
  }
  function pilot(c, x, y, t) {
    const h = 8 + Math.sin(t * 31) * 1.6 + Math.sin(t * 17) * 1.1, lean = Math.sin(t * 9) * 1.2;
    poly(c, [x - 3.5, y, x - 2, y - h * 0.5, x + lean, y - h, x + 2, y - h * 0.5, x + 3.5, y, x, y + 2.5], '#2a5cff');
    poly(c, [x - 1.8, y, x + lean * 0.5, y - h * 0.6, x + 1.8, y, x, y + 1.4], '#aee4ff');
    c.fillStyle = '#ffffff'; c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
  }
  function drawHalo(c, h, a) {
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a, 0, 1);
    c.drawImage(h.cv, h.x, h.y); c.restore();
  }
  function swingTrail(c, g, sw) {
    if (sw < 0.22 || sw > 0.86) return;
    const fade = Math.min(1, (sw - 0.22) / 0.1, (0.86 - sw) / 0.12), tips = [], mids = [];
    for (let i = 0; i <= 6; i++) {
      const p = keyPose(g.keys, Math.max(0, sw - 0.11 * i / 6));
      tips.push(proj(vadd(p.P, vmul(p.D, g.tip)))); mids.push(proj(vadd(p.P, vmul(p.D, g.tip * 0.62))));
    }
    c.save(); c.fillStyle = g.trail;
    for (let i = 0; i < 6; i++) {
      c.globalAlpha = 0.32 * fade * (1 - i / 6);
      poly(c, [tips[i][0], tips[i][1], tips[i + 1][0], tips[i + 1][1], mids[i + 1][0], mids[i + 1][1], mids[i][0], mids[i][1]]);
    }
    c.restore();
  }

  // ---- drawGunView ------------------------------------------------------------------------------------------------
  const SWING_STEPS = 16, SPIN_STEPS = 8;
  function view(c, id, s) {
    s = s || {};
    const t = +s.t || 0, kick = clamp(+s.kick || 0, 0, 1), fl = clamp(+s.flash || 0, 0, 1);
    c.imageSmoothingEnabled = false;
    if (own(MELEE, id)) {
      const g = MELEE[id], sw = s.swing === undefined || s.swing === null ? -1 : +s.swing;
      const q = sw >= 0 ? Math.round(clamp(sw, 0, 1) * SWING_STEPS) : -1;
      const spr = cached(id + '|sw' + q, () => meleeSprite(id, q / SWING_STEPS));
      warmLater(id, Array.from({ length: SWING_STEPS + 1 }, (_, i) => [id + '|sw' + i, () => meleeSprite(id, i / SWING_STEPS)]));
      if (sw >= 0 && g.trail) swingTrail(c, g, sw);
      if (spr) {
        c.drawImage(spr.cv, spr.x, spr.y);
        if (spr.halo) drawHalo(c, spr.halo, spr.halo.a * (0.82 + 0.12 * Math.sin(t * 31) + 0.06 * Math.sin(t * 13)));
      }
      return;
    }
    if (!own(GUNS, id)) return;
    const g = GUNS[id];
    let spr;
    if (g.spin) {
      const a = (((+s.spin || 0) % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3);
      const q = Math.floor(a / (Math.PI / 3) * SPIN_STEPS) % SPIN_STEPS;
      const make = i => () => gunSprite(id, 0, '', i / SPIN_STEPS * Math.PI / 3);
      spr = cached(id + '|spin' + q, make(q));
      warmLater(id, Array.from({ length: SPIN_STEPS }, (_, i) => [id + '|spin' + i, make(i)]));
    } else {
      // 4 recoil steps; the pump is pulled back on the two hardest, the rocket is gone from the tube after firing
      const q = Math.round(kick * 3);
      const make = i => () => gunSprite(id, i / 3, id === 'shotgun' && i >= 2 ? 'pump' : id === 'rocket' && i >= 1 ? 'empty' : '', 0);
      spr = cached(id + '|k' + q, make(q));
      warmLater(id, [0, 1, 2, 3].map(i => [id + '|k' + i, make(i)]));
    }
    if (!spr) return;
    let dx = 0, dy = 0;
    if (g.shake && kick > 0) { const f = Math.floor(t * 60); dx = Math.round((hash(f) - 0.5) * 2 * g.shake * kick); dy = Math.round((hash(f + 7.3) - 0.5) * 2 * g.shake * kick); }
    c.drawImage(spr.cv, spr.x + dx, spr.y + dy);
    if (spr.halo) drawHalo(c, spr.halo, spr.halo.a * (0.8 + 0.2 * Math.sin(t * 5)) + 0.4 * fl);
    const mz = spr.marks.muzzle;
    if (id === 'flamer') {
      const pl = spr.marks.pilot;
      if (pl) pilot(c, pl[0] + dx, pl[1] + dy, t);
      if (fl > 0 && mz) flameJet(c, mz[0] + dx, mz[1] + dy, fl, t);
    } else if (id === 'laser') {
      if (fl > 0 && mz) beam(c, mz[0] + dx, mz[1] + dy, fl, t);
    } else if (fl > 0 && mz && g.fx) muzzleFlash(c, mz[0] + dx, mz[1] + dy, g.fx * (0.5 + 0.5 * fl), t);
  }

  function throwHand(c, t) {
    t = clamp(+t || 0, 0, 1);
    const q = Math.round(t * 24), spr = cached('throw|' + q, () => throwSprite(q / 24));
    warmLater('throw', Array.from({ length: 25 }, (_, i) => ['throw|' + i, () => throwSprite(i / 24)]));
    c.imageSmoothingEnabled = false;
    if (spr) c.drawImage(spr.cv, spr.x, spr.y);
  }

  // ---- Icons -------------------------------------------------------------------------------------------------------
  const ICON_L = vnorm([-0.45, 0.78, -0.55]);
  const SIDE = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0];            // look at the right side, muzzle pointing right
  const HANDLE = [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0];          // melee: the handle (y) points right, the blade (-x) down
  function iconModel(id, S) {
    if (own(GUNS, id)) { GUNS[id].b(S, { hands: false, spin: 0.25, icon: true }); return GUNS[id].halo || null; }
    if (own(MELEE, id)) { S.mul(HANDLE); MELEE[id].b(S); return MELEE[id].halo || null; }
    if (id === 'grenade') { S.yaw(-90); grenade(S); return null; }
    return undefined;
  }
  const ICONS = new Map();   // icons by id and pixel size; the oldest are dropped past 160
  function iconCanvas(id, pw, ph) {
    const key = id + '|' + pw + '|' + ph;
    if (ICONS.has(key)) return ICONS.get(key);
    const cv = makeIcon(id, pw, ph);
    ICONS.set(key, cv);
    if (ICONS.size > 160) ICONS.delete(ICONS.keys().next().value);
    return cv;
  }
  // The model seen from its right side, fitted into pw x ph pixels: drawn 2-3x bigger, then shrunk for smooth edges.
  function makeIcon(id, pw, ph) {
    const S = new Shape();
    S.mul(mPitch(id === 'grenade' ? 16 : 9)).mul(SIDE);
    const hal = iconModel(id, S);
    if (hal === undefined) return null;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const P of S.polys) for (const q of P.p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    const ss = pw * ph > 40000 ? 2 : 3, k = Math.max(2, Math.round(ss * clamp(pw / 140, 0.7, 2))), BW = pw * ss, BH = ph * ss, pad = k + ss * 2;
    const sc = Math.min((BW - 2 * pad) / (x1 - x0), (BH - 2 * pad) / (y1 - y0));
    const cam = { persp: false, S: sc, cx: BW / 2 - sc * (x0 + x1) / 2, cy: BH / 2 + sc * (y0 + y1) / 2, w: BW, h: BH, L: ICON_L, k, inkZ: 0.45, bigZ: 3, lift: 0.12 };
    const R = buffers(BW, BH);
    for (const P of S.polys) drawPoly(R, cam, P);
    const bb = finish(R, cam);
    if (!bb) return null;
    const cv = newCanvas(pw, ph), c = cv.getContext('2d'), img = c.createImageData(pw, ph), d = img.data, out = R.out, n = ss * ss;
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      let r = 0, gg = 0, b = 0, a = 0;
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
        const p = out[(y * ss + j) * BW + x * ss + i];
        if (p) { r += p & 255; gg += (p >> 8) & 255; b += (p >> 16) & 255; a++; }
      }
      if (a) { const o = (y * pw + x) * 4; d[o] = r / a; d[o + 1] = gg / a; d[o + 2] = b / a; d[o + 3] = 255 * a / n; }
    }
    c.putImageData(img, 0, 0);
    if (hal) {
      const h = halo(R, bb, hal.r * ss * 2, hal.rgb, 1.6);
      if (h) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.7; c.drawImage(h.cv, h.x / ss, h.y / ss, h.cv.width / ss, h.cv.height / ss); }
    }
    return cv;
  }
  function icon(c, id, x, y, w, h) {
    if (!(w > 0 && h > 0)) return;
    let sc = 1;
    if (c.getTransform) { const m = c.getTransform(); sc = Math.hypot(m.a, m.b) || 1; }
    const pw = clamp(Math.round(w * sc), 8, 1200), ph = clamp(Math.round(h * sc), 8, 800);
    const cv = iconCanvas(String(id), pw, ph);
    if (!cv) return;
    const sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true;
    c.drawImage(cv, x, y, w, h);
    c.imageSmoothingEnabled = sm;
  }

  return [view, throwHand, icon];
})();
