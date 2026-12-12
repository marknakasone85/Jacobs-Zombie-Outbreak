'use strict';
// The 3D view: a software raycaster that fills a 480x270 pixel buffer (RW x RH).
//   1. floors and ceilings (row by row; open-sky cells show the level's sky instead of a ceiling)
//   2. walls and doors (one ray per screen column, stepping cell by cell through the grid)
//   3. sprites: zombies, items, decorations, effects (far ones first, hidden behind nearer walls)
// Things far away fade into the level's fog colour. Very bright pixels (glowing eyes, lit signs, fire) stay
// bright in the dark. A gunshot lights up the room for a moment (cam.flash).

const EYE = 0.5;                          // eye height (walls are 1 tall)
const FOV = 74 * Math.PI / 180;           // how wide you can see
const PLANE = Math.tan(FOV / 2);
const FOCAL = (RW / 2) / PLANE;           // pixels per world unit at distance 1
const TEXS = 64;                          // wall/floor textures are 64x64

const View = (() => {
  let focal = FOCAL, plane = PLANE;   // zoomed in when you aim (cam.zoom, js/weapons.js ZOOM)
  let eye = EYE;   // the camera's height this frame (cam.eye: lower when you're on the ground, the death camera)
  let cv = null, vc = null, img = null, buf = null;
  const zbuf = new Float32Array(RW);
  const camX = new Float32Array(RW);
  for (let x = 0; x < RW; x++) camX[x] = (2 * x + 1) / RW - 1;
  const LUT = new Uint16Array(1025);      // fog (0..256: 256 = no fog) by distance * 16
  const FL = new Uint16Array(1025);       // a gunshot's flash: extra light (0..256) by distance * 16
  let fogR = 0, fogG = 0, fogB = 0, lutKey = '';
  let LM = null, LW = 0, LS = 4, LH = 0;  // the light map (js/light.js) of the level being drawn

  function init() {
    cv = document.createElement('canvas'); cv.width = RW; cv.height = RH;
    vc = cv.getContext('2d');
    img = vc.createImageData(RW, RH);
    buf = new Uint32Array(img.data.buffer);
  }
  function setFog(L, flash) {
    const fog = (L && L.fog) || '#06070a', far = (L && L.fogDist) || 12;
    const key = fog + far + '|' + flash.toFixed(2);
    if (key === lutKey) return;
    lutKey = key;
    const n = parseInt(fog.slice(1), 16);
    fogR = (n >> 16) & 255; fogG = (n >> 8) & 255; fogB = n & 255;
    for (let i = 0; i <= 1024; i++) {   // with light and shadow (js/light.js) the fog only needs to fade the distance
      const d = i / 16;
      let l = Math.max(0, 1 - d / (far * 1.5)); l = Math.pow(l, 0.85);
      LUT[i] = Math.round(clamp(Math.max(l, 0.04), 0, 1) * 256);
      FL[i] = Math.round(flash * Math.max(0, 1 - d / 7) * 0.75 * 256);
    }
  }
  const light = d => LUT[d >= 64 ? 1024 : (d * 16) | 0];
  const flashAt = d => FL[d >= 64 ? 1024 : (d * 16) | 0];
  // The light-map sample under (x, y), times 3, or -1.
  const lightIdx = (x, y) => { const sx = (x * LS) | 0, sy = (y * LS) | 0; return LM && sx >= 0 && sy >= 0 && sx < LW && sy < LH ? (sy * LW + sx) * 3 : -1; };
  // A texture pixel in the light at sample li (-1 = full light), plus fa of a gunshot's flash, then fogged by l
  // (0..256). Pixels with a channel above 249 glow: no light, no fog.
  function lit(c, l, li = -1, fa = 0) {
    let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    if (r > 249 || g > 249 || b > 249) l = 256;
    else if (li >= 0) {
      r = (r * (LM[li] + fa)) >> 8; g = (g * (LM[li + 1] + fa)) >> 8; b = (b * (LM[li + 2] + fa)) >> 8;
      if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
    }
    const m = 256 - l;
    return (0xff000000 | (((b * l + fogB * m) >> 8) << 16) | (((g * l + fogG * m) >> 8) << 8) | ((r * l + fogR * m) >> 8)) >>> 0;
  }


  // One wall strip in column x at distance t: from height `from` up to height `hh` (walls are 1 tall indoors),
  // only between rows clipTop and clip (what nearer walls haven't covered).
  function span(x, t, side, u, texP, hh, from, clipTop, clip, texUp, li = -1) {
    const hz = span.hz, k = focal / t;
    const top = hz - (hh - eye) * k, bot = hz + (eye - from) * k;
    const y0 = Math.max(0, Math.ceil(clipTop - 0.5), Math.ceil(top - 0.5)), y1 = Math.min(RH - 1, clip - 1, Math.floor(bot - 0.5));
    if (y0 > y1) return;
    let l = light(t); if (side === 1) l = (l * 205) >> 8;
    const fa = flashAt(t);
    const tx = (u * TEXS) | 0, step = TEXS / k;   // 64 texels per world unit of height: tall walls repeat the texture
    let ty = (y0 + 0.5 - (hz - (1 - eye) * k)) * step + 512;   // (+512 keeps it positive above height 1; 512 = 8 x 64)
    if (!texUp || texUp === texP) { for (let y = y0; y <= y1; y++, ty += step) buf[y * RW + x] = lit(texP[((ty | 0) & 63) * TEXS + tx], l, li, fa); return; }
    for (let y = y0; y <= y1; y++, ty += step) buf[y * RW + x] = lit((ty < 512 ? texUp : texP)[((ty | 0) & 63) * TEXS + tx], l, li, fa);   // upper floors
  }
  const NO_TALL = new Float32Array(4096).fill(1);
  // cam = { x, y, a, hz (horizon row), flash (0..1) }
  function draw(cam) {
    eye = clamp(cam.eye ?? EYE, 0.05, 0.92);
    const zoom = clamp(cam.zoom || 1, 1, 4); focal = FOCAL * zoom; plane = PLANE / zoom;
    const M = G.map, L = G.level, w = M.w, h = M.h;
    setFog(L, cam.flash || 0);
    LM = G.lightMap || null; LW = G.lightW || 0; LH = G.lightH || 0; LS = typeof LIGHT_SUB !== 'undefined' ? LIGHT_SUB : 4;
    const dirX = Math.cos(cam.a), dirY = Math.sin(cam.a), plX = -dirY * plane, plY = dirX * plane;
    const px = cam.x, py = cam.y, hz = cam.hz;
    span.hz = hz;
    const floorT = M.floor, ceilT = M.ceil, kind = M.kind;
    const waterId = G.waterFrame ?? 0;
    const sky = (typeof SKY !== 'undefined' && L && SKY[L.sky || 'night']) || null, skyTop = sky ? topColour(sky) : 0;

    // ---- 1. floors and ceilings ----
    const r0x = dirX - plX, r0y = dirY - plY, r1x = dirX + plX, r1y = dirY + plY;
    // the sky: which column of the panorama each screen column shows
    const skyCol = draw.skyCol || (draw.skyCol = new Int32Array(RW));
    if (sky) {
      for (let x = 0; x < RW; x++) {
        let a = cam.a + Math.atan(camX[x] * plane);
        a = a / (Math.PI * 2); a -= Math.floor(a);
        skyCol[x] = (a * sky.w) | 0;
      }
    }
    for (let y = 0; y < RH; y++) {
      const isFloor = y >= hz;
      const dy = isFloor ? y - hz + 0.5 : hz - y - 0.5;
      if (dy <= 0.01) continue;
      const rowD = (isFloor ? eye : 1 - eye) * focal / dy;
      const l = light(rowD), fa = flashAt(rowD);
      const stX = rowD * (r1x - r0x) / RW, stY = rowD * (r1y - r0y) / RW;
      let fx = px + rowD * r0x, fy = py + rowD * r0y;
      const row = y * RW;
      const skyRow = sky ? clamp(sky.h - 1 - Math.floor((hz - y) * 1.05), 0, sky.h - 1) * sky.w : 0, over = sky && Math.floor((hz - y) * 1.05) > sky.h - 1;   // over = looking up past the top of the panorama
      let lastT = -2, tp = null;
      for (let x = 0; x < RW; x++, fx += stX, fy += stY) {
        const cx = fx | 0, cy = fy | 0;
        let t;
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) t = -3;
        else {
          const i = cy * w + cx;
          t = isFloor ? floorT[i] : ceilT[i];
          if (kind[i] === K_WALL) t = -3;
        }
        if (t === -1) {
          if (!isFloor) { buf[row + x] = sky ? (over ? skyTop : sky.px[skyRow + skyCol[x]]) : 0xff000000; continue; }
          t = waterId;
        } else if (t === -3) { buf[row + x] = isFloor ? 0xff101010 : sky ? (over ? skyTop : sky.px[skyRow + skyCol[x]]) : 0xff080808; continue; }
        if (t !== lastT) { lastT = t; tp = TEXLIST[t].px; }
        const tx = ((fx - cx) * TEXS) & 63, ty = ((fy - cy) * TEXS) & 63;
        buf[row + x] = lit(tp[ty * TEXS + tx], l, LM ? (((fy * LS) | 0) * LW + ((fx * LS) | 0)) * 3 : -1, fa);
      }
    }

    // ---- 2. walls and doors ----
    // Walls are 1 tall, except outdoors, where a level can make some taller (L.tall: building fronts). Then a ray
    // keeps going past a low wall to draw the taller walls behind it. Indoors (under a ceiling) every wall is 1 tall.
    // Walking from the street into a doorway, the building front above the door (the "lintel") is drawn too.
    const doorArr = M.door, outA = M.out, tallH = G.tallH || NO_TALL, anyTall = G.maxTall > 1;
    const camI = cellAt(px, py), camOut = camI >= 0 ? outA[camI] : 0;
    for (let x = 0; x < RW; x++) {
      const rdx = dirX + plX * camX[x], rdy = dirY + plY * camX[x];
      let mx = px | 0, my = py | 0;
      const ddx = Math.abs(1 / (rdx || 1e-9)), ddy = Math.abs(1 / (rdy || 1e-9));
      const sx = rdx < 0 ? -1 : 1, sy = rdy < 0 ? -1 : 1;
      let sdx = (rdx < 0 ? px - mx : mx + 1 - px) * ddx, sdy = (rdy < 0 ? py - my : my + 1 - py) * ddy;
      let side = 0, prevDoor = false, first = true, prevOut = camOut;
      let clip = RH, clipTop = 0;   // rows >= clip are drawn already (nearer walls); rows < clipTop are hidden (above a doorway)
      zbuf[x] = 64;
      for (let n = 0; n < 160; n++) {
        let t;
        if (sdx < sdy) { t = sdx; sdx += ddx; mx += sx; side = 0; } else { t = sdy; sdy += ddy; my += sy; side = 1; }
        if (mx < 0 || my < 0 || mx >= w || my >= h || t > 48) break;
        const i = my * w + mx, k = kind[i];
        if (k === K_OPEN) {
          const isOut = outA[i];
          if (anyTall && prevOut && !isOut) {   // from the street into a building: the wall above the doorway
            const nb = side === 0 ? [i - w, i + w] : [i - 1, i + 1];
            let lh = 1, lt = 0;
            for (const j of nb) if (j >= 0 && j < kind.length && kind[j] === K_WALL && tallH[M.tex[j]] > lh) { lh = tallH[M.tex[j]]; lt = M.tex[j]; }
            if (lh > 1) {
              let wx = side === 0 ? py + t * rdy : px + t * rdx; wx -= Math.floor(wx);
              if ((side === 0 && rdx < 0) || (side === 1 && rdy > 0)) wx = 1 - wx;   // so words on walls read the right way
              const top1 = hz - (1 - eye) * focal / t, tb = t - 0.02;
              span(x, t, side, wx, TEXLIST[lt].px, lh, 1, clipTop, clip, TEXLIST[G.tallUp[lt] ?? lt].px, lightIdx(px + rdx * tb, py + rdy * tb));
              clipTop = Math.max(clipTop, top1);
            }
          } else if (!prevOut && isOut) clipTop = Math.max(clipTop, hz - (1 - eye) * focal / t);   // looking out of a doorway
          prevOut = isOut; prevDoor = false;
          continue;
        }
        if (k === K_WALL) {
          let wx = side === 0 ? py + t * rdy : px + t * rdx; wx -= Math.floor(wx);
          if ((side === 0 && rdx < 0) || (side === 1 && rdy > 0)) wx = 1 - wx;   // so words on walls read the right way
          const ti = prevDoor ? prevDoor.jamb : M.tex[i];
          const hh = prevOut && anyTall && !prevDoor ? tallH[M.tex[i]] : 1, tb = t - 0.02;
          span(x, t, side, wx, TEXLIST[ti].px, hh, 0, clipTop, clip, hh > 1 ? TEXLIST[G.tallUp[ti] ?? ti].px : null, lightIdx(px + rdx * tb, py + rdy * tb));
          if (first) { zbuf[x] = t; first = false; }
          const top = hz - (hh - eye) * focal / t;
          if (top < clip) clip = Math.max(0, Math.ceil(top - 0.5));
          if (!anyTall || !prevOut || hh >= G.maxTall || clip <= clipTop) break;
          prevDoor = false;   // keep going: a taller wall behind may show above this one
          continue;
        }
        // a door: a panel across the middle of the cell, slid open by d.open
        const d = doorArr[i];
        const across = d.axis === 'x' ? 0 : 1;
        if (anyTall && prevOut && !outA[i]) {   // a doorway in a tall building front: draw the wall above it
          const nb = across === 0 ? [i - w, i + w] : [i - 1, i + 1];
          let lh = 1, lt = 0;
          for (const j of nb) if (j >= 0 && j < kind.length && kind[j] === K_WALL && tallH[M.tex[j]] > lh) { lh = tallH[M.tex[j]]; lt = M.tex[j]; }
          if (lh > 1) {
            let wx = side === 0 ? py + t * rdy : px + t * rdx; wx -= Math.floor(wx);
            if ((side === 0 && rdx < 0) || (side === 1 && rdy > 0)) wx = 1 - wx;   // so words on walls read the right way
            span(x, t, side, wx, TEXLIST[lt].px, lh, 1, clipTop, clip, TEXLIST[G.tallUp[lt] ?? lt].px, lightIdx(px + rdx * (t - 0.02), py + rdy * (t - 0.02)));
            clipTop = Math.max(clipTop, hz - (1 - eye) * focal / t);
          }
          prevOut = 0;
        }
        if (side !== across) { prevDoor = d; continue; }   // came in from the side: can't happen in a proper doorway
        const tm = t + 0.5 * (across === 0 ? ddx : ddy);
        if (tm > (across === 0 ? sdy : sdx)) { prevDoor = d; continue; }   // leaves the cell before reaching the panel
        let wx = across === 0 ? py + tm * rdy : px + tm * rdx; wx -= Math.floor(wx);
        if (wx < d.open) { prevDoor = d; prevOut = outA[i]; continue; }   // through the gap
        let u = wx - d.open;   // where on the sliding panel the ray hit
        if ((across === 0 && rdx < 0) || (across === 1 && rdy > 0)) u = 1 - u;
        u = clamp(u, 0, 0.999);
        span(x, tm, side, u, TEXLIST[d.exit && !G.bossAlive && d.texOpen !== undefined ? d.texOpen : d.tex].px, 1, 0, clipTop, clip, null, lightIdx(px + rdx * (tm - 0.02), py + rdy * (tm - 0.02)));
        if (first) { zbuf[x] = tm; first = false; }
        break;
      }
    }

    // ---- 3. sprites ----
    const list = G.drawList;
    const invDet = 1 / (plX * dirY - dirX * plY);
    last.px = px; last.py = py; last.dirX = dirX; last.dirY = dirY; last.plX = plX; last.plY = plY; last.invDet = invDet; last.hz = hz;
    let n = 0;
    for (const s of list) {
      const rx = s.x - px, ry = s.y - py;
      const depth = invDet * (-plY * rx + plX * ry);
      if (depth < (s.dot ? 0.45 : s.near || 0.2) || depth > 40) { s._d = -1; continue; }   // nothing right inside the camera
      s._d = depth; s._tx = invDet * (dirY * rx - dirX * ry);
      list[n++] = s;
    }
    list.length = n;
    list.sort((a, b) => b._d - a._d);
    // A tracer: a glowing line from (ax, ay, az) (the tail, dim) to (bx, by, bz) (the head, bright), hidden behind walls.
    const NEAR_L = 0.15;
    function line(s) {
      const ax = s.ax - px, ay = s.ay - py, bx = s.bx - px, by = s.by - py;
      let dA = invDet * (-plY * ax + plX * ay), tA = invDet * (dirY * ax - dirX * ay), zA = s.az, uA = 0;
      let dB = invDet * (-plY * bx + plX * by), tB = invDet * (dirY * bx - dirX * by), zB = s.bz, uB = 1;
      if (dA < NEAR_L && dB < NEAR_L) return;
      if (dA < NEAR_L) { const f = (NEAR_L - dA) / (dB - dA); tA += (tB - tA) * f; zA += (zB - zA) * f; uA = f; dA = NEAR_L; }
      if (dB < NEAR_L) { const f = (NEAR_L - dB) / (dA - dB); tB += (tA - tB) * f; zB += (zA - zB) * f; uB = 1 - f; dB = NEAR_L; }
      const xA = (RW / 2) * (1 + tA / dA), yA = hz + (eye - zA) * focal / dA, xB = (RW / 2) * (1 + tB / dB), yB = hz + (eye - zB) * focal / dB;
      const n = Math.min(700, Math.ceil(Math.max(Math.abs(xB - xA), Math.abs(yB - yA))) + 1);
      const iA = 1 / dA, iB = 1 / dB, head = s.head, tail = s.tail, alpha = s.alpha;
      for (let i = 0; i <= n; i++) {
        const f = i / n, xx = Math.round(xA + (xB - xA) * f), yy = Math.round(yA + (yB - yA) * f);
        if (xx < 0 || xx >= RW || yy < 0 || yy >= RH) continue;
        const iz = iA + (iB - iA) * f, d = 1 / iz;
        if (zbuf[xx] < d) continue;
        const u = ((uA * iA) * (1 - f) + (uB * iB) * f) / iz;   // 0 at the tail, 1 at the head (perspective-correct)
        const a = alpha * (0.3 + 0.7 * u), cr = ((tail & 255) + ((head & 255) - (tail & 255)) * u), cg = (((tail >> 8) & 255) + (((head >> 8) & 255) - ((tail >> 8) & 255)) * u), cb = (((tail >> 16) & 255) + (((head >> 16) & 255) - ((tail >> 16) & 255)) * u);
        const wide = d < s.wide ? 2 : 1;   // thicker up close
        for (let w = 0; w < wide; w++) {
          const j = (yy + w) * RW + xx; if (yy + w >= RH) break;
          const o = buf[j], m = 1 - a;
          buf[j] = (0xff000000 | (((((o >> 16) & 255) * m + cb * a) | 0) << 16) | (((((o >> 8) & 255) * m + cg * a) | 0) << 8) | (((o & 255) * m + cr * a) | 0)) >>> 0;
        }
      }
    }
    for (const s of list) {
      const depth = s._d, scr = (RW / 2) * (1 + s._tx / depth), k = focal / depth;
      if (s.line) { line(s); continue; }
      if (s.dot) {   // a particle: a little square of colour
        const sz = Math.min(14 * VS, Math.max(1, s.size * k)), bx = scr - sz / 2, by = hz + (eye - s.z) * k - sz / 2;
        const x0 = Math.max(0, bx | 0), x1 = Math.min(RW - 1, (bx + sz) | 0), yA = Math.max(0, by | 0), yB = Math.min(RH - 1, (by + sz) | 0);
        const c = s.glow ? s.col : lit(s.col, light(depth), lightIdx(s.x, s.y), flashAt(depth));
        for (let xx = x0; xx <= x1; xx++) { if (zbuf[xx] < depth) continue; for (let yy = yA; yy <= yB; yy++) buf[yy * RW + xx] = c; }
        continue;
      }
      const p = s.pic; if (!p) continue;
      const sw = p.w * s.scale * k, sh = p.h * s.scale * k * (s.squash || 1);
      if (sw < 0.5 || sh < 0.5) continue;
      const left = scr - sw / 2 + (s.ox || 0) * k, bottom = hz + (eye - (s.z || 0)) * k, topY = bottom - sh;
      const x0 = Math.max(0, Math.ceil(left - 0.5)), x1 = Math.min(RW - 1, Math.floor(left + sw - 0.5));
      const y0 = Math.max(0, Math.ceil(topY - 0.5)), y1 = Math.min(RH - 1, Math.floor(bottom - 0.5));
      if (x0 > x1 || y0 > y1) continue;
      const l = s.bright ? 256 : light(depth), flash = s.flash || 0;
      const li = s.bright ? -1 : lightIdx(s.x, s.y), fa = s.bright ? 0 : flashAt(depth);   // lit where it stands
      const du = p.w / sw, dv = p.h / sh, px2 = p.px, pw = p.w;
      const flip = s.flip;
      for (let xx = x0; xx <= x1; xx++) {
        if (zbuf[xx] < depth) continue;
        let tu = ((xx + 0.5 - left) * du) | 0; if (tu >= pw) tu = pw - 1; if (flip) tu = pw - 1 - tu;
        let tv = (y0 + 0.5 - topY) * dv;
        for (let yy = y0; yy <= y1; yy++, tv += dv) {
          const c = px2[(tv | 0) * pw + tu];
          if (!c) continue;
          let o = lit(c, l, li, fa);
          if (flash) o = whiten(o, flash);
          buf[yy * RW + xx] = o;
        }
      }
    }
    vc.putImageData(img, 0, 0);
    return vc;
  }
  // The colour above the top of a sky panorama (seen when you look up): the top rows' colour without the stars.
  function topColour(sky) {
    if (sky._top) return sky._top;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < sky.w * 3; i++) { const c = sky.px[i], cr = c & 255, cg = (c >> 8) & 255, cb = (c >> 16) & 255; if (cr + cg + cb > 300) continue; r += cr; g += cg; b += cb; n++; }
    n = n || 1;
    return (sky._top = (0xff000000 | ((b / n) << 16) | ((g / n) << 8) | (r / n)) >>> 0);
  }
  function whiten(c, f) {
    const k = (f * 200) | 0, r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    return (0xff000000 | (Math.min(255, b + k) << 16) | (Math.min(255, g + k) << 8) | Math.min(255, r + k)) >>> 0;
  }
  const canvas = () => cv;
  const ctx = () => vc;
  // Where a spot in the world was on the last frame: { x, y } in view pixels (RW x RH) and its distance, or null if
  // it's behind you or behind a wall (health bars and damage numbers over zombies, js/hud.js).
  const last = { px: 0, py: 0, dirX: 1, dirY: 0, plX: 0, plY: 1, invDet: 1, hz: RH / 2 };
  function project(x, y, z, wallCheck = true) {
    const L = last, dx = x - L.px, dy = y - L.py;
    const d = L.invDet * (-L.plY * dx + L.plX * dy), t = L.invDet * (L.dirY * dx - L.dirX * dy);
    if (d < 0.2) return null;
    const sx = (RW / 2) * (1 + t / d), sy = L.hz + (eye - z) * focal / d;
    if (sx < -40 || sx > RW + 40) return null;
    if (wallCheck) { const col = clamp(Math.round(sx), 0, RW - 1); if (zbuf[col] < d - 0.3) return null; }
    return { x: sx, y: sy, d };
  }
  return { init, draw, canvas, ctx, zbuf, project, focal: () => focal };
})();
