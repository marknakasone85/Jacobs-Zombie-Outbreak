'use strict';
// Jacob's Zombie Outbreak: three bosses for the v0.4 levels and two walker skins (the contract in CLAUDE.md, "New bosses").
//   THE LIVE WIRE (livewire, Power Plant): an electrified plant worker. Slow glowing orbs, and a ground shock: arms up,
//     crackling, a blue ring on the floor shows how far it reaches, then a ring of sparks. Step back out of the ring.
//   THE BAGGAGE BRUTE (baggage, The Airport): a huge baggage handler in a hi-vis vest. Lifts a suitcase over his head
//     and lobs it at where you are; lowers his head and paws the ground, then charges. Step aside from both.
//   THE GENERAL (general, Army Bunker): a big zombie general with a machine gun. A red laser follows you, stops, then a
//     short burst flies down the laser line: be somewhere else by then. Calls soldier zombies now and then.
//   Walker skins: pilot, firefighter.
// Everything lives inside this one function: only the shared tables (ZTYPES, HEADS, ENEMY_SHOTS, BOSS_AI, ZART_EXTRA,
// and SPR for the shots' pictures) get new entries, so no top-level name can clash with another file.
(function () {
  const PI = Math.PI;

  // ==== Stats =========================================================================================================
  Object.assign(ZTYPES, {
    livewire: { hp: 3200, speed: 1.05, dmg: 24, r: 0.55, coins: 200, voice: 'boss', boss: true, name: 'THE LIVE WIRE',
      hint: 'STEP SIDEWAYS FROM THE SLOW ORBS. ARMS UP = A SHOCK: GET OUT OF THE BLUE RING!' },
    baggage: { hp: 3400, speed: 0.95, dmg: 28, r: 0.6, coins: 220, voice: 'roadhulk', boss: true, name: 'THE BAGGAGE BRUTE',
      hint: 'SIDESTEP THE SUITCASES. HEAD DOWN = HE CHARGES: DODGE, THEN SHOOT HIM WHILE HE IS DIZZY' },
    general: { hp: 4200, speed: 0.85, dmg: 24, r: 0.55, coins: 260, voice: 'boss', boss: true, name: 'THE GENERAL',
      hint: 'WHEN HIS RED LASER STOPS ON YOU, MOVE SIDEWAYS: THE BURST GOES WHERE YOU WERE' },
  });
  // where the head is on each picture (measured on walk0: empty rows above the head, the neck, from the top)
  Object.assign(HEADS, { livewire: [0.03, 0.3], baggage: [0.1, 0.31], general: [0.015, 0.29] });

  // ==== Colours for particles (0xAABBGGRR) ============================================================================
  const abgr = h => { const n = parseInt(h.slice(1), 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0; };
  const ZCOLS = ['#ffffff', '#c4fbff', '#46d2ff', '#8ef2ff'].map(abgr);          // electric blue-white (glows)
  const CASES = [['suitcase', '#c8402e'], ['suitcase2', '#2a8a9a'], ['suitcase3', '#7a4aa8']];
  const CLOTHES = ['#e8e4dc', '#3a6ad8', '#e8c040', '#d84a8a', '#4aa84a', '#2a2a2e'].map(abgr);

  // A dot of light that lasts one frame (the laser sight, the warning ring on the floor).
  function dot(x, y, z, col, size, dt) {
    if (G.parts.length > 880) return;
    G.parts.push({ x, y, z, vx: 0, vy: 0, vz: 0, size, col, grav: 0, glow: true, life: dt + 0.001, dot: true });
  }
  function crash(s, col, puff) {   // a suitcase bursting: bits of case and clothes everywhere (and dust, unless it burst on you)
    for (let k = 0; k < 16; k++) addPart(s.x, s.y, Math.max(0.08, s.z), rand(-2.6, 2.6), rand(-2.6, 2.6), rand(0.6, 2.4), rand(0.04, 0.09), k < 7 ? col : pick(CLOTHES), 0.8);
    if (puff) G.fx.push({ x: s.x, y: s.y, z: 0.05, pic: 'puff', life: 0.6, t: 0, size: 0.7 });
    Sound.play('smash', s); Sound.play('thud', s);
  }

  // ==== Things they throw and shoot (pictures are drawn into SPR in the art below) ====================================
  const caseShot = col => ({
    size: 0.4, bright: false, spin: true,
    hit: (s, p) => { crash(s, col, false); shake(0.45); p.kx += s.vx * 0.5; p.ky += s.vy * 0.5; },
    wall: s => crash(s, col, true),
  });
  const zapBits = s => { for (let k = 0; k < 9; k++) addPart(s.x, s.y, s.z, rand(-2, 2), rand(-2, 2), rand(0, 2), 0.035, pick(ZCOLS), 0.5, true); Sound.play('zap', s); };
  Object.assign(ENEMY_SHOTS, {
    zaporb: { size: 0.32, bright: true, spin: true, hit: (s, p) => { zapBits(s); if (p === G.me) flashScreen('#9fefff', 0.35); }, wall: zapBits },
    mground: { size: 0.1, bright: true, wall: s => sparks(s.x, s.y, s.z, 2) },
  });
  for (const [kind, hex] of CASES) ENEMY_SHOTS[kind] = caseShot(abgr(hex));

  // ==== The pictures ==================================================================================================
  ZART_EXTRA.push(kit => {
    const { K, RP, E, L, B, P, R, D, ln, at, grp, dim, remap, clip, pic, hand, stain, bigFrames, brute, bruteDead, humanDead, humanFrames, BOSS_HW } = kit;
    const ramp = (hexes, ol) => { const r = hexes.map(K); r.ol = K(ol); return r; };
    const OLC = K('#140e18'), WHITE = K('#f4f4ee'), BLACK = K('#08080a');
    // Electricity. Every colour here has a channel above 249, so it glows in the dark.
    const ZW = K('#ffffff'), ZC = K('#c4fbff'), ZB = K('#46d2ff'), ZD = K('#2a8cff');
    const ORB = ramp(['#ffffff', '#d8feff', '#8ef2ff', '#46d2ff', '#2a8cff'], '#0c2a6a');
    const FLASH = ramp(['#ffffff', '#fffbe0', '#ffe680', '#ffc040', '#ff9a2a'], '#8a3a10');
    const HOT = ramp(['#ffffff', '#ffffff', '#fffff0', '#fffbe0', '#fff4c0'], '#ffffff');
    const REDL = ramp(['#ffffff', '#ffd0d0', '#ff5a5a', '#ff2a2a', '#ff1414'], '#3a0606');

    // A zig-zag bolt of lightning from (x0, y0) to (x1, y1): n pieces, jag = how far it zigs. big = thicker, whiter.
    function bolt(x0, y0, x1, y1, seed, n, jag, big) {
      const rnd = seeded(seed), dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, pts = [];
      for (let i = 0; i <= n; i++) { const t = i / n, o = i === 0 || i === n ? 0 : (rnd() - 0.5) * 2 * jag; pts.push([x0 + dx * t + nx * o, y0 + dy * t + ny * o]); }
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[i + 1];
        if (big) { ln(a[0] + 1, a[1], b[0] + 1, b[1], ZB); ln(a[0] - 1, a[1], b[0] - 1, b[1], ZB); ln(a[0], a[1] + 1, b[0], b[1] + 1, ZC); }
        ln(a[0], a[1], b[0], b[1], big ? ZW : ZC);
      }
    }
    // A little crackle: a few short bolts out of one spot
    function zap(x, y, s, seed) {
      const rnd = seeded(seed);
      for (let i = 0; i < 4; i++) { const a = rnd() * PI * 2, l = (3 + rnd() * 4) * s; bolt(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, seed * 7 + i, 3, 1.2, false); }
      D(x - 0.5, y - 0.5, ZW);
    }
    // Light round the whole figure (after the picture is made): rings of colour just outside it (sparse = dotted)
    function glowEdge(p, rings) {
      const { w, h, px } = p;
      for (const [c, sparse] of rings) {
        const add = [];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * w + x; if (px[i]) continue;
          if ((x > 0 && px[i - 1]) || (x < w - 1 && px[i + 1]) || (y > 0 && px[i - w]) || (y < h - 1 && px[i + w])) if (!sparse || (x * 3 + y * 5) % 4 === 0) add.push(i);
        }
        for (const i of add) px[i] = c;
      }
      return p;
    }
    // An arm on the big body (bigMan) to any elbow and wrist: for poses the body doesn't have. The fist comes later.
    function armTo(X, sd, e, w, sleeve, cuff) {
      const sx = X.cx + sd * 30, sy = X.top + 7;
      grp(() => { L(sx, sy, e[0], e[1], 9, 8, sleeve); L(e[0], e[1], w[0], w[1], 8, 7.4, sleeve); });
      if (cuff) remap(sleeve, cuff, () => {                                // a thin stripe round the sleeve, near the wrist
        const dx = e[0] - w[0], dy = e[1] - w[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, cx = w[0] + ux * 6, cy = w[1] + uy * 6;
        P([cx - uy * 10, cy + ux * 10, cx + uy * 10, cy - ux * 10, cx + uy * 10 + ux * 2, cy - ux * 10 + uy * 2, cx - uy * 10 + ux * 2, cy + ux * 10 + uy * 2], 0);
      });
    }
    const fist = (x, y, s, sk, ang = 0) => at(x, y, s, () => hand(0, 0, ang, 1, sk, 'fist'));

    // ---- THE LIVE WIRE: a power plant worker who got hold of the wrong cable ----------------------------------------
    // Navy coveralls, rolled sleeves, yellow rubber gloves, a hard hat with a lamp, hair standing on end, glowing veins,
    // a black cable over his shoulder with a live copper end. attack = an orb in his raised hand (the throw, and his
    // shocking bite); special = arms up, lightning between his fists (the ground shock). Each frame crackles differently.
    const LW = { hat: RP('#f0c020'), hair: RP('#dcd8cc'), cable: RP('#2a2a2e'), belt: RP('#5a3a22'), burn: RP('#2a2624'), lamp: ramp(['#ffffff', '#fffbe0', '#fff4b0', '#ffe880', '#ffd850'], '#5a4a18') };
    const seedOf = f => ({ walk0: 11, walk1: 23, attack: 37, hurt: 41, special: 53 })[f] || 5;
    const LIVEWIRE = {
      skin: '#98aaa8', shirt: '#2f4468', pants: '#2f4468', shoes: '#1e1a18', eye: 'c', sleeves: 'short', gloves: '#e8b42a',
      pose: f => f === 'special' ? { aL: 'up', aR: 'up', eyes: 'wide', mouth: 'huge', headY: -3, tilt: 0 }
        : f === 'attack' ? { aL: 'reach', aR: 'claw', mouth: 'open', eyes: 'wide' } : null,
      chest: X => {
        const { cx, top, sh, sk } = X;
        dim(-0.3, () => P([cx - 7, top - 3, cx + 7, top - 3, cx, top + 8], sk));                       // open collar
        P([cx - 13, top - 3, cx - 1, top + 6, cx - 5, top + 10, cx - 15, top + 2], sh); P([cx + 13, top - 3, cx + 1, top + 6, cx + 5, top + 10, cx + 15, top + 2], sh);
        R(cx, top + 8, 1, 42, sh[4]); R(cx - 1, top + 12, 3, 2, K('#c8c8c0'));                         // the zip
        B(cx + 8, top + 12, 13, 10, 1.5, sh, sh[4]); R(cx + 10, top + 8, 2, 5, K('#f0c020')); D(cx + 10, top + 8, K('#d82a2a'));   // pocket, voltage tester
        B(cx - 21, top + 12, 11, 5, 1, RP('#e8e4d8'), K('#8a8a8a'));                                    // a blank name patch
        remap(sh, LW.burn, () => { E(cx - 15, top + 32, 7, 5, 0); E(cx + 18, top + 40, 6, 4, 0); E(cx - 5, top + 24, 4, 3, 0); E(cx + 24, top + 8, 4, 3, 0); });
        remap(sh, sk, () => P([cx - 22, top + 36, cx - 16, top + 34, cx - 12, top + 40, cx - 15, top + 46, cx - 20, top + 44], 0));   // burnt through
        bolt(cx - 20, top + 37, cx - 14, top + 44, 3, 3, 1, false);
        for (let i = 0; i < 9; i++) E(cx - 24 + i * 5.2, top + 3 + i * 4.4, 2.8, 2.3, LW.cable);         // the cable over his shoulder
        B(cx - 31, top + 47, 62, 6, 2, LW.belt); B(cx - 3, top + 46, 6, 8, 1.5, RP('#b8b8b0'));         // tool belt
        B(cx - 27, top + 49, 9, 10, 2, LW.belt); B(cx + 18, top + 49, 9, 10, 2, LW.belt);
        ln(cx + 20, top + 49, cx + 19, top + 43, K('#d83030')); ln(cx + 23, top + 49, cx + 25, top + 43, K('#d83030'));   // pliers
        const cy = top + 47;                                                                            // the live end, hanging off the belt
        L(cx + 12, cy, cx + 10, cy + 16, 1.8, 1.8, LW.cable);
        for (const o of [-2.5, 0, 2.5]) ln(cx + 10, cy + 16, cx + 10 + o, cy + 21, K('#e89a4a'));
        zap(cx + 10, cy + 22, 1, seedOf(X.f) + 3);
      },
      headBack: X => {                                                                                  // hair standing on end
        const { hx, hy } = X;
        for (const sd of [-1, 1]) for (const a of [-0.75, -0.4, -0.05, 0.3]) {
          const bx = hx + sd * 13 * Math.cos(a), by = hy + 14 * Math.sin(a) - 4, tx = hx + sd * 25 * Math.cos(a), ty = hy + 25 * Math.sin(a) - 6;
          const px = -Math.sin(a) * 3.6, py = sd * Math.cos(a) * 3.6;
          P([bx + px, by + py, bx - px, by - py, tx, ty], LW.hair);
          D(tx - 0.5, ty - 0.5, ZC);
        }
      },
      headDeco: X => {                                                                                  // the hard hat, with a lamp
        const { hx, hy } = X;
        clip(hx - 22, hy - 34, hx + 22, hy - 7, () => E(hx, hy - 7, 17, 16, LW.hat));
        E(hx, hy - 7.5, 20.5, 3.2, LW.hat);
        remap(LW.hat, RP('#f0e090'), () => R(hx - 1.5, hy - 22, 3, 13, 0));
        remap(LW.hat, RP('#5a4a30'), () => { E(hx + 10, hy - 15, 4, 3, 0); E(hx + 13, hy - 11, 2.5, 2, 0); });   // scorched
        B(hx - 5, hy - 18, 10, 7, 2, RP('#3a3a40')); E(hx, hy - 14.5, 3, 2.5, LW.lamp);
      },
      afterHead: X => {                                                                                 // glowing veins on his face
        const { hx, hy } = X, s = seedOf(X.f);
        bolt(hx - 12, hy + 3, hx - 9, hy + 15, s, 3, 1.5, false); bolt(hx + 11, hy + 2, hx + 13, hy + 13, s + 1, 3, 1.5, false);
        bolt(hx - 4, hy + 17, hx - 6, hy + 24, s + 2, 2, 1, false);
      },
      armDeco: (X, sd, pose, a) => {
        const s = seedOf(X.f) + (sd > 0 ? 50 : 0), m = (u, v, t) => u + (v - u) * t;
        bolt(m(a.sx, a.ex, 0.45), m(a.sy, a.ey, 0.45), a.ex, a.ey, s, 3, 1.6, false);                   // glowing veins
        bolt(a.ex, a.ey, m(a.ex, a.wx, 0.85), m(a.ey, a.wy, 0.85), s + 9, 4, 1.6, false);
        if (sd > 0) {                                                                                    // the cable round his right arm
          const dx = a.wx - a.ex, dy = a.wy - a.ey, l = Math.hypot(dx, dy) || 1, nx = -dy / l * 8.4, ny = dx / l * 8.4;
          for (let i = 0; i < 3; i++) { const t = 0.3 + i * 0.17, x = a.ex + dx * t, y = a.ey + dy * t; L(x - nx, y - ny - 1, x + nx, y + ny + 1, 1.9, 1.9, LW.cable); }
        }
      },
      prop: (X, sd, pose, hx, hy) => {                                                                  // an orb in his raised hand
        if (X.f !== 'attack' || sd < 0) return;
        const ox = hx + 6, oy = hy - 13, rnd = seeded(7);
        for (let i = 0; i < 30; i++) { const a = rnd() * PI * 2, r = 13 + rnd() * 3; D(ox + Math.cos(a) * r, oy + Math.sin(a) * r, i & 1 ? ZB : ZD); }
        E(ox, oy, 12, 12, ORB);
        E(ox - 4, oy - 4, 3.5, 3.5, ORB, 0);
      },
      propFront: (X, sd, pose, hx, hy, ang, s) => {
        const sdd = seedOf(X.f) + (sd > 0 ? 70 : 30);
        if (X.f === 'attack' && sd > 0) {
          const ox = hx + 6, oy = hy - 13;
          for (let i = 0; i < 5; i++) { const a = -PI / 2 + (i - 2) * 0.7, l = 15 + (i % 2) * 6; bolt(ox + Math.cos(a) * 10, oy + Math.sin(a) * 10, ox + Math.cos(a) * l, oy + Math.sin(a) * l, sdd + i, 3, 1.5, i === 2); }
          return;
        }
        if (X.f === 'special') return;
        zap(hx + Math.cos(ang) * 5 * s, hy + Math.sin(ang) * 5 * s, 1.2, sdd);                          // crackling fingertips
      },
      front: X => {
        const { cx, top, f } = X, s = seedOf(f), rnd = seeded(s);
        if (f === 'special') {                                                                          // lightning between his fists
          const lx = cx - 37, rx = cx + 37, y = top - 36;
          bolt(lx, y, cx, y - 12, s, 5, 3, true); bolt(cx, y - 12, rx, y, s + 1, 5, 3, true);
          bolt(lx, y, rx, y + 2, s + 2, 9, 4, false);
          bolt(lx - 2, y + 4, cx - 44, top + 8, s + 3, 4, 3, false); bolt(rx + 2, y + 4, cx + 44, top + 8, s + 4, 4, 3, false);
          for (const sd of [-1, 1]) { bolt(cx + sd * 18, 147, cx + sd * 40, 140, s + 5 + sd, 4, 3, true); bolt(cx + sd * 22, 148, cx + sd * 52, 147, s + 8 + sd, 5, 2, false); }   // arcs along the floor
          for (const [x, y2] of [[cx - 30, top + 20], [cx + 28, top + 34], [cx - 10, top + 60], [cx + 16, 126], [cx - 20, 118]]) zap(x, y2, 1.3, s + x);
          return;
        }
        const spots = [[cx - 30, top + 12], [cx + 31, top + 22], [cx - 20, top + 54], [cx + 24, top + 62], [cx - 15, 128], [cx + 17, 120], [X.hx - 20, X.hy - 6], [X.hx + 21, X.hy - 2]];
        for (let i = 0; i < 3; i++) { const p = spots[Math.floor(rnd() * spots.length)]; zap(p[0], p[1], 1.1, s + i * 13); }
      },
    };
    const lw = bigFrames(LIVEWIRE, { walk0: 136, walk1: 136, attack: 150, hurt: 150, special: 152 },
      { skin: LIVEWIRE.skin, shirt: LIVEWIRE.shirt, pants: LIVEWIRE.pants, shoes: LIVEWIRE.shoes, sleeves: 'short', gloves: LIVEWIRE.gloves, hardhat: '#f0c020', hair: '#dcd8cc', hairStyle: 'wild',
        deadFront: () => at(0, 0, 1 / 1.9, () => { zap(128, 30, 1.2, 4); zap(60, 18, 1, 9); for (let i = 0; i < 6; i++) E(140 + i * 4.5, 44 - (i % 2) * 2, 2.4, 2, LW.cable); zap(167, 42, 1.4, 12); }) });
    glowEdge(lw.special, [[ZB, false], [ZD, true]]);
    ZART.livewire = { hw: BOSS_HW, frames: lw };

    // ---- THE BAGGAGE BRUTE: the brute's body 1.4 times bigger, in a hi-vis vest and ear defenders ------------------
    // walk = a suitcase in his right hand; attack = a suitcase lifted over his head (the throw, and his slam);
    // special = head down, ready to charge. The pictures are 158 tall: the room over his head is for the suitcase.
    const BG = { vest: RP('#cfe23a'), cup: RP('#e8682a'), band: RP('#3a3c44'), tag: RP('#ffe23a') };
    const TAPE = [K('#fbfbf2'), K('#e4e8ea'), K('#9aa2aa')];            // reflective tape: the bright row glows
    function caseFront(x, y, w, h, c, tagSide = 1) {                      // a hard suitcase, handle on top
      const hd = RP('#26262a');
      L(x + w * 0.36, y + 0.5, x + w * 0.36, y - 3, 1.1, 1.1, hd); L(x + w * 0.64, y + 0.5, x + w * 0.64, y - 3, 1.1, 1.1, hd); L(x + w * 0.36, y - 3, x + w * 0.64, y - 3, 1.3, 1.3, hd);
      B(x, y, w, h, 3, c);
      for (let i = 1; i < 5; i++) R(x + w * i / 5, y + 2, 1, h - 4, c[3]);
      for (const [u, v] of [[x, y], [x + w - 3, y], [x, y + h - 3], [x + w - 3, y + h - 3]]) B(u, v, 3, 3, 1, hd, 0);
      R(x, y + h * 0.42, w, 2, K('#ffd83a')); R(x, y + h * 0.42 + 2, w, 1, K('#b8901a'));             // a bright luggage strap
      const tx = tagSide > 0 ? x + w - 2 : x - 3;
      ln(tx + 1, y + 1, tx + 1 + tagSide * 2, y + 5, K('#d8d8d0')); B(tx + tagSide * 2 - 1, y + 5, 5, 6, 1, BG.tag);
      E(x + 4, y + h + 1, 1.8, 1.8, hd, 0); E(x + w - 4, y + h + 1, 1.8, 1.8, hd, 0);
    }
    const BAG = {
      sk: '#8db86e', pa: '#2c3648', sho: '#2a221e', eye: 'y', longPants: true, boots: true, wrap: '#c89a48', headR: [10, 11], faceS: 1.15, headY: 3, rope: '#1e1e22',
      torso: ({ cx, t, f }) => {
        if (f === 'attack') caseFront(cx - 27, t - 31, 54, 21, RP('#c8402e'));                         // lifted over his head
        P([cx - 21, t + 1, cx - 9, t + 1, cx, t + 13, cx + 9, t + 1, cx + 21, t + 1, cx + 27, t + 9, cx + 27, t + 26, cx + 24, t + 37,
          cx + 18, t + 39, cx + 12, t + 36, cx + 5, t + 39, cx - 3, t + 36, cx - 10, t + 39, cx - 17, t + 36, cx - 24, t + 38, cx - 27, t + 26, cx - 27, t + 9], BG.vest);
        for (const y of [t + 22, t + 29]) { R(cx - 26, y, 52, 1, TAPE[0]); R(cx - 26, y + 1, 52, 1, TAPE[1]); R(cx - 26, y + 2, 52, 1, TAPE[2]); }
        for (const sd of [-1, 1]) { const x = cx + sd * 16; R(x - 1, t + 1, 1, 21, TAPE[0]); R(x, t + 1, 1, 21, TAPE[1]); R(x + 1, t + 1, 1, 21, TAPE[2]); }
        remap(BG.vest, RP('#6a7a24'), () => { E(cx + 20, t + 34, 3, 2, 0); E(cx - 8, t + 15, 2.5, 2, 0); });   // grime
        B(cx - 22, t + 7, 5, 8, 1, RP('#f2f2ec')); R(cx - 21, t + 8, 3, 2, K('#3a6ad8'));               // a blank ID badge
        B(cx + 19, t + 8, 5, 8, 1, RP('#26282e')); R(cx + 20, t + 4, 1, 4, K('#26282e')); D(cx + 21, t + 9, K('#ff4030'));   // radio
      },
      head: ({ hx, hy, rx, ry, sk }) => {                                                               // ear defenders and a buzz cut
        R(hx - 6, hy - ry + 1, 12, 1, sk[3]); D(hx - 3, hy - ry + 3, sk[4]); D(hx + 2, hy - ry + 2, sk[4]);
        grp(() => { L(hx - rx - 1, hy - 1, hx - 5, hy - ry - 2, 1.5, 1.5, BG.band); L(hx - 5, hy - ry - 2, hx + 5, hy - ry - 2, 1.5, 1.5, BG.band); L(hx + 5, hy - ry - 2, hx + rx + 1, hy - 1, 1.5, 1.5, BG.band); });
        for (const sd of [-1, 1]) { E(hx + sd * (rx + 1.5), hy + 1, 3.8, 5.2, BG.cup); R(hx + sd * (rx + 1.5) - 0.5, hy - 2, 1, 6, BG.cup[3]); }
      },
      afterHead: ({ f }) => {                                                                           // the suitcase in his right hand
        if (f !== 'walk0' && f !== 'walk1') return;
        const fwd = f === 'walk0', t = fwd ? 28 : 27, fs = fwd ? 1.15 : 0.95;                           // where js/zombieart.js brute() puts that fist
        const x = 48 + (fwd ? 34 : 40), bottom = (fwd ? t + 41 : t + 39) + 12 * fs;
        dim(fwd ? 0 : -0.15, () => caseFront(x - 12, bottom + 1.5, 24, 17, RP('#2a8a9a'), -1));
      },
      deadDeco: () => {
        P([30, 14, 80, 13, 84, 34, 28, 35], BG.vest);
        for (const x of [48, 55]) { R(x, 14, 1, 21, TAPE[0]); R(x + 1, 14, 1, 21, TAPE[1]); R(x + 2, 14, 1, 21, TAPE[2]); }
      },
    };
    // the brute design is 96 x 106 (centre 48); fit it, 1.4 times bigger, into a picture w wide and 158 tall
    const bagPic = (w, f) => pic(w, 158, () => at((w - 134.4) / 2, 9.6, 1.4, () => brute(f, BAG)));
    const bag = { walk0: bagPic(156, 'walk0'), walk1: bagPic(164, 'walk1'), attack: bagPic(150, 'attack'), hurt: bagPic(178, 'hurt'), special: bagPic(146, 'special') };
    bag.dead = pic(212, 54, () => {
      at(0, 0, 1.4, () => bruteDead(BAG));
      const c = RP('#c8402e');                                                                          // his last suitcase, burst open
      B(170, 36, 34, 14, 3, c); R(172, 42, 30, 1, c[3]);
      P([170, 36, 204, 36, 200, 14, 174, 18], c); R(174, 28, 26, 2, K('#ffd83a'));
      for (const [x, y, col] of [[178, 34, '#e8e4dc'], [186, 33, '#3a6ad8'], [194, 35, '#e8c040'], [163, 46, '#d84a8a'], [206, 47, '#e8e4dc']]) B(x - 4, y - 2, 8, 5, 1.5, RP(col));
    });
    ZART.baggage = { hw: BOSS_HW, frames: bag };

    // ---- THE GENERAL: a big zombie general with a machine gun ---------------------------------------------------------
    // A plain olive uniform (no real insignia), peaked cap, gold epaulettes and cord, aviator sunglasses (one lens
    // cracked: a red eye glows through), a grey moustache. walk/hurt = the gun held across his hips; special = the gun
    // aimed at you, its red laser lit; attack = firing (muzzle flash).
    const GN = { suit: RP('#55603a'), lapel: RP('#47512f'), gold: RP('#e0b440'), cap: RP('#4e5934'), band: RP('#1c1c20'), visor: RP('#18181c'), lens: RP('#23262e'),
      metal: RP('#5e636e'), dark: RP('#363940'), olive: RP('#5a6236'), brass: RP('#d8a84a'), shirt: RP('#d8d0b0'), tie: RP('#2a2c24'), grey: RP('#a8a49c'), hand: RP('#3a302c') };
    // the machine gun from the side: butt of the stock at (ox, oy), pointing at angle ang, s = size (about 100 long at 1)
    function mgSide(ox, oy, ang, s) {
      const c = Math.cos(ang) * s, sn = Math.sin(ang) * s, q = (u, v) => [ox + u * c - v * sn, oy + u * sn + v * c];
      const poly = (pts, p) => P(pts.flatMap(([u, v]) => q(u, v)), p);
      const tube = (u0, v0, u1, v1, r, p) => { const a = q(u0, v0), b = q(u1, v1); L(a[0], a[1], b[0], b[1], r * s, r * s, p); };
      tube(84, 3, 64, 9, 0.9, GN.metal); tube(84, 3, 68, 10, 0.9, GN.metal);                          // folded bipod
      poly([[0, -4], [20, -5], [22, 5], [6, 7], [0, 7]], GN.dark);                                     // stock
      poly([[28, 4], [35, 4], [33, 17], [27, 17]], GN.dark);                                           // grip
      poly([[36, 6], [50, 6], [50, 21], [36, 21]], GN.olive);                                          // ammo box
      for (let i = 0; i < 5; i++) { const [x, y] = q(34 - i * 2.2, 10 + i * 3.2); E(x, y, 2.6 * s, 1.8 * s, GN.brass); }   // the belt
      poly([[20, -7], [53, -7], [53, 6], [20, 6]], GN.metal);                                          // receiver
      tube(22, -7, 52, -7, 0.7, GN.dark);
      tube(42, -9, 56, -9, 1.3, GN.dark); tube(43, -7, 43, -9, 0.9, GN.dark); tube(55, -7, 55, -9, 0.9, GN.dark);   // carry handle
      poly([[53, -4.5], [85, -4], [85, 3.5], [53, 4]], GN.dark);                                       // barrel jacket with holes
      for (let u = 57; u < 83; u += 5) { const [x, y] = q(u, 0); D(x - 0.5, y - 0.5, BLACK); }
      tube(85, 0, 96, 0, 1.7, GN.metal); poly([[96, -2.8], [102, -2.8], [102, 2.8], [96, 2.8]], GN.metal);   // barrel, flash hider
      tube(91, -2, 91, -6, 0.6, GN.dark);                                                              // front sight
      return { grip: q(31, 11), fore: q(66, 4) };
    }
    // the machine gun pointing at you: muzzle at (mx, my), s = size
    function mgFront(mx, my, s, firing, aiming) {
      at(mx, my, s, () => {
        B(-31, 4, 16, 15, 2, GN.olive); R(-30, 7, 14, 1, GN.olive[3]);                                   // ammo box
        for (let i = 0; i < 5; i++) E(-22 + i * 2.6, 3 - i * 1.7, 1.7, 2.3, GN.brass);                   // the belt going in
        B(-15, -8, 32, 24, 3, GN.metal); R(-14, -5, 30, 1, GN.metal[3]); R(-14, 12, 30, 1, GN.metal[3]); // receiver
        L(-7, -12, 7, -12, 1.6, 1.6, GN.dark); R(-7, -12, 1, 4, GN.dark[2]); R(6, -12, 1, 4, GN.dark[2]);   // carry handle
        R(-1, -17, 2, 6, GN.dark[2]);                                                                    // front sight
        E(0, 0, 10.5, 10.5, GN.dark);                                                                    // barrel jacket, end on, with its holes
        for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; E(Math.cos(a) * 7.6, Math.sin(a) * 7.6, 1, 1, BLACK, 0); }
        E(0, 0, 4.8, 4.8, GN.metal); E(0, 0, 2.6, 2.6, ramp(['#0c0c10', '#0a0a0c', '#08080a', '#060608', '#040405'], '#000000'), 0);
        B(-5.5, 10, 11, 7, 1.5, GN.dark);                                                                // laser sight under the barrel
        E(0, 13.5, 2.4, 2.4, REDL, 0);
        if (aiming) {                                                                                    // the laser is on: a red star
          const rd = K('#ff3a3a'), rl = K('#ff9a9a');
          R(-9, 13, 19, 1, rd); R(0, 4, 1, 19, rd); R(-4, 13, 9, 1, rl); R(0, 9, 1, 9, rl);
          for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2 + 0.26; D(Math.cos(a) * 5 - 0.5, 13 + Math.sin(a) * 5 - 0.5, K('#ff2a2a')); }
          D(-0.5, -0.5, K('#ff3030'));
        }
        if (firing) {                                                                                    // muzzle flash
          for (let i = 0; i < 8; i++) {
            const a = i / 8 * PI * 2 + 0.2, l = i % 2 ? 15 : 24, w = 0.2;
            P([Math.cos(a - w) * 5, Math.sin(a - w) * 5, Math.cos(a) * l, Math.sin(a) * l, Math.cos(a + w) * 5, Math.sin(a + w) * 5], FLASH, 0);
          }
          E(0, 0, 9, 9, FLASH, 0); E(0, 0, 4, 4, HOT, 0);
        }
      });
    }
    const GENERAL = {
      skin: '#8ea67e', shirt: '#55603a', pants: '#4b5535', shoes: '#151517', eye: 'r', sleeves: 'long', belly: true,
      pose: f => Object.assign({ aL: 'gun', aR: 'gun' }, f === 'special' || f === 'attack' ? { headY: 3, tilt: -1, eyes: 'wide', mouth: f === 'attack' ? 'open' : 'slack', wide: 3 } : null),
      chest: X => {
        const { cx, top } = X;
        P([cx - 8, top - 2, cx + 8, top - 2, cx, top + 14], GN.shirt);                                // shirt and tie in the V
        P([cx - 2, top + 1, cx + 2, top + 1, cx + 3, top + 11, cx, top + 14, cx - 3, top + 11], GN.tie);
        P([cx - 13, top - 3, cx - 1, top + 15, cx - 6, top + 19, cx - 17, top + 4], GN.lapel); P([cx + 13, top - 3, cx + 1, top + 15, cx + 6, top + 19, cx + 17, top + 4], GN.lapel);
        for (const sd of [-1, 1]) { B(cx + sd * 18 - 7, top + 10, 14, 5, 1.5, GN.suit, GN.suit[4]); E(cx + sd * 18, top + 13, 1.2, 1.2, GN.gold); }   // pocket flaps
        for (let i = 0; i < 4; i++) E(cx + 4, top + 20 + i * 8, 2.1, 2.1, GN.gold);                     // buttons
        let px = cx - 27, py = top + 2;                                                                 // a gold cord from his shoulder
        for (let i = 1; i <= 12; i++) { const t = i / 12, x = cx - 27 + 24 * t, y = top + 2 + 18 * t + Math.sin(t * PI) * 8; ln(px, py, x, y, GN.gold[1]); D(x, y + 1, GN.gold[3]); px = x; py = y; }
        B(cx - 31, top + 47, 62, 6, 2, RP('#3a3226')); B(cx - 4, top + 46, 8, 8, 1.5, GN.gold);         // belt
        stain(GN.suit, cx + 20, top + 30, 1.3);
      },
      headDeco: X => {                                                                                  // peaked cap: plain, no badge
        const { hx, hy } = X;
        P([hx - 21, hy - 22, hx + 21, hy - 22, hx + 16, hy - 13, hx - 16, hy - 13], GN.cap);
        E(hx, hy - 22, 21, 5, GN.cap);
        R(hx - 16, hy - 15.5, 32, 4, GN.band[2]); R(hx - 16, hy - 14.5, 32, 1, GN.gold[1]);
        E(hx, hy - 17, 2.6, 2.6, GN.gold);
        P([hx - 17, hy - 12, hx + 17, hy - 12, hx + 19, hy - 6.5, hx - 19, hy - 6.5], GN.visor);
        for (let i = 0; i < 11; i++) D(hx - 15 + i * 3, hy - 9.5 + (i % 2), GN.gold[1]);                 // gold leaves on the peak
      },
      afterHead: X => {
        const { hx, hy, p } = X, gr = GN.grey;
        P([hx - 13, hy - 6, hx - 3, hy - 5, hx - 3, hy - 3, hx - 13, hy - 3], gr); P([hx + 13, hy - 6, hx + 3, hy - 5, hx + 3, hy - 3, hx + 13, hy - 3], gr);   // eyebrows
        for (const sd of [-1, 1]) E(hx + sd * 7, hy + 1.5, 6.2, 4.6, GN.lens, OLC);                     // sunglasses
        R(hx - 1.5, hy - 0.5, 3, 1, K('#8a8a90')); ln(hx - 13, hy, hx - 15, hy - 1, K('#8a8a90')); ln(hx + 13, hy, hx + 15, hy - 1, K('#8a8a90'));
        ln(hx - 10, hy, hx - 8, hy - 2, WHITE); D(hx + 4, hy - 1, WHITE);                               // shine
        R(hx - 8, hy + 1, 2, 2, p.eyes === 'wide' ? K('#ff6a5a') : K('#a02018'));                       // a red eye behind the dark lens
        ln(hx + 4, hy - 1, hx + 7, hy + 3, K('#c8ccd4')); ln(hx + 7, hy + 3, hx + 10, hy + 2, K('#c8ccd4'));   // the cracked lens...
        R(hx + 6, hy - 1, 3, 2, K('#ff3b2a')); D(hx + 7, hy - 1, K('#ffd8c4'));                          // ...and the eye glowing through
        P([hx - 11, hy + 10, hx - 5, hy + 6.5, hx, hy + 8, hx + 5, hy + 6.5, hx + 11, hy + 10, hx + 9, hy + 12.5, hx + 4, hy + 10.5, hx, hy + 11.5, hx - 4, hy + 10.5, hx - 9, hy + 12.5], gr);   // moustache
      },
      front: X => {
        const { cx, top, f } = X, aim = f === 'special' || f === 'attack';
        if (aim) {                                                                                      // the gun at his shoulder, aimed at you
          armTo(X, -1, [cx - 41, top + 30], [cx - 18, top + 44], GN.suit, GN.gold);
          armTo(X, 1, [cx + 45, top + 27], [cx + 30, top + 40], GN.suit, GN.gold);
          mgFront(cx + 4, top + 24, 1.2, f === 'attack', f === 'special');
          fist(cx - 13, top + 46, 1.9, GN.hand, 0); fist(cx + 24, top + 42, 1.9, GN.hand, PI);
        } else {                                                                                        // held across his hips
          const tilt = f === 'walk1' ? -0.1 : f === 'hurt' ? -0.3 : -0.14, oy = top + 47 + (f === 'hurt' ? 3 : 0);
          armTo(X, -1, [cx - 43, top + 27], [cx - 26, top + 44], GN.suit, GN.gold);
          armTo(X, 1, [cx + 41, top + 29], [cx + 14, top + 38], GN.suit, GN.gold);
          const g = mgSide(cx - 46, oy, tilt, 0.9);
          fist(g.grip[0], g.grip[1] - 2, 1.9, GN.hand, 0); fist(g.fore[0], g.fore[1], 1.9, GN.hand, PI);
        }
        for (const sd of [-1, 1]) {                                                                     // epaulettes with gold fringe
          const x = cx + sd * 29, y = top + 1;
          E(x, y, 10, 4.2, GN.lapel); R(x - 9, y + 3, 18, 1, GN.gold[2]);
          for (let i = 0; i < 7; i++) { const u = x - 9 + i * 3; ln(u, y + 4, u + sd * 0.5, y + 9, GN.gold[i % 2 ? 1 : 3]); }
          E(x - sd * 6, y - 0.5, 1.4, 1.4, GN.gold);
        }
      },
    };
    const genDead = { skin: GENERAL.skin, shirt: GENERAL.shirt, pants: GENERAL.pants, shoes: GENERAL.shoes, sleeves: 'long', cap: '#4e5934', neat: true, belt: '#3a3226',
      deadFront: () => at(0, 0, 1 / 1.9, () => mgSide(126, 41, 0.05, 0.66)) };
    const gen = bigFrames(GENERAL, { walk0: 130, walk1: 130, attack: 150, hurt: 140, special: 134 }, genDead);
    gen.dead = pic(200, 50, () => at(0, 0, 1.9, () => humanDead(genDead)));   // wider than bigFrames makes it: the gun lies beside him
    ZART.general = { hw: BOSS_HW, frames: gen };

    // ---- The shots: an electric orb, suitcases (3 colours), a machine-gun round ----------------------------------------
    SPR.zaporb = pic(32, 32, () => {
      const rnd = seeded(3);
      for (let i = 0; i < 30; i++) { const a = rnd() * PI * 2, r = 9 + rnd() * 5; D(16 + Math.cos(a) * r, 16 + Math.sin(a) * r, i & 1 ? ZB : ZD); }
      E(16, 16, 8, 8, ORB); E(14, 13, 3, 3, ORB, 0);
      bolt(16, 16, 29, 9, 5, 4, 2, false); bolt(16, 16, 4, 26, 6, 4, 2, false); bolt(16, 16, 9, 2, 7, 3, 2, false); bolt(16, 16, 30, 24, 8, 3, 1.5, false);
    }, true);
    for (const [kind, hex] of CASES) SPR[kind] = pic(36, 30, () => caseFront(5, 7, 26, 18, RP(hex)), true);
    SPR.mground = pic(12, 12, () => {
      for (const [x, y] of [[2, 6], [10, 6], [6, 2], [6, 10], [3, 3], [9, 9], [3, 9], [9, 3]]) D(x, y, K('#ffb040'));
      E(6, 6, 3.4, 3.4, FLASH, 0); E(6, 6, 1.6, 1.6, HOT, 0);
    }, true);

    // ---- Walker skins: pilot, firefighter -------------------------------------------------------------------------------
    const GOLDW = RP('#e0b440');
    ZART.walker_pilot = { hw: 0.72, frames: humanFrames({
      skin: '#90ac88', shirt: '#eef1f4', tie: '#1c2238', pants: '#1f2840', shoes: '#141416', hair: '#3a2a20', hairStyle: 'neat', sleeves: 'short',
      neck: 'collar', collar: '#eef0f2', cap: '#1c2438', neat: true, eye: 'y', bag: '#26262c',
      chest: X => { const { cx, top, sh } = X; R(cx - 10, top + 7, 6, 1, GOLDW[1]); R(cx - 9, top + 8, 4, 1, GOLDW[3]); stain(sh, cx + 6, top + 18, 0.9); stain(sh, cx - 6, top + 22, 0.6); },
      afterHead: X => { const { hx, hy } = X; R(hx - 9, hy - 7, 18, 1, GOLDW[2]); remap(RP('#c8ccd4'), GOLDW, () => R(hx - 3, hy - 11, 6, 5, 0)); },
      front: X => {                                                                                     // shoulder boards with gold stripes
        const { cx, top, th } = X;
        for (const sd of [-1, 1]) { const x = cx + sd * 12.5 * th; B(x - 3.5, top + 1, 7, 5, 1, RP('#1c2438')); R(x - 3, top + 2.5, 6, 1, GOLDW[1]); R(x - 3, top + 4, 6, 1, GOLDW[2]); }
      },
    }) };
    const FF = { coat: RP('#b8954a'), band: RP('#d4e630'), silver: RP('#dfe4e8'), tank: RP('#e0c22a'), helm: RP('#c8281e'), front: RP('#2a2a30') };
    const ARM = { hang: [16, 14, 16.5, 22.5], reach: [18.5, 7, 19.2, 10], claw: [21, 3, 23.5, -2], fling: [20, 9, 24, 13] };   // the walker's arm poses (js/zombieart.js ARMS)
    ZART.walker_firefighter = { hw: 0.72, frames: humanFrames({
      skin: '#8aa87a', shirt: '#9c7e3c', coat: '#b8954a', pants: '#b8954a', shoes: '#1a1a1a', boots: true, gloves: '#3a2e22', sleeves: 'long', neck: 'none', neat: true,
      helmet: '#c8281e', strap: true, eye: 'o',
      back: X => { const { cx, top } = X; B(cx + 5, top - 9, 8, 26, 3.5, FF.tank); R(cx + 7, top - 12, 4, 3, K('#9aa0a8')); },   // air tank
      chest: X => {
        const { cx, top } = X;
        P([cx - 8, top - 3, cx - 1, top - 1, cx - 2, top + 4, cx - 9, top + 2], FF.coat); P([cx + 8, top - 3, cx + 1, top - 1, cx + 2, top + 4, cx + 9, top + 2], FF.coat);   // collar up
        E(cx - 6, top + 9, 3.8, 3.5, RP('#2a2a30')); E(cx - 6, top + 8.5, 2.6, 1.9, RP('#9ad0d8'));           // a face mask hanging on its strap
      },
      afterHead: X => {
        const { hx, hy } = X;
        E(hx, hy - 4, 13, 2, FF.helm);                                                                   // the wide brim
        R(hx - 0.5, hy - 12, 1, 7, FF.helm[3]);
        P([hx - 3.5, hy - 12, hx + 3.5, hy - 12, hx + 3.5, hy - 8, hx, hy - 5.5, hx - 3.5, hy - 8], FF.front, K('#c8a040'));   // a blank front shield
      },
      front: X => {                                                                                     // reflective bands on the coat and sleeves
        const { cx, top, th, p } = X;
        for (const y of [top + 18, 62]) { remap(FF.coat, FF.band, () => R(cx - 16, y, 32, 3, 0)); remap(FF.band, FF.silver, () => R(cx - 16, y + 1, 32, 1, 0)); }
        for (const sd of [-1, 1]) {
          const A = ARM[sd < 0 ? p.aL : p.aR]; if (!A) continue;
          const ex = cx + sd * A[0] * th, ey = top + A[1], wx = cx + sd * A[2] * th, wy = top + A[3];
          remap(FF.coat, FF.band, () => L(ex + (wx - ex) * 0.5, ey + (wy - ey) * 0.5, ex + (wx - ex) * 0.75, ey + (wy - ey) * 0.75, 3.4, 3.4, 0));
        }
      },
    }) };
  });

  // ==== What they do ==================================================================================================
  // ---- THE LIVE WIRE ----
  const SHOCK_R = 2.5;   // how far the ground shock reaches (the blue ring on the floor shows it)
  function lwCrackle(z, dt) {
    if (Math.random() < dt * 6) { const a = rand(PI * 2); addPart(z.x + Math.cos(a) * 0.45, z.y + Math.sin(a) * 0.45, rand(0.2, 0.9), Math.cos(a) * rand(0.5, 1.5), Math.sin(a) * rand(0.5, 1.5), rand(0.3, 1.2), 0.03, pick(ZCOLS), 0.4, true); }
    if (Math.random() < dt * 0.5) Sound.play('zap', z);
    for (const s of G.shots) if (s.kind === 'zaporb' && Math.random() < dt * 25) addPart(s.x, s.y, s.z, rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.3, 0.6), 0.03, pick(ZCOLS), 0.2, true);
  }
  function warnRing(z, k, dt) {   // the reach of the shock, lit on the floor, and the charge creeping out to it
    const spin = G.time * 1.2;
    for (let i = 0; i < 64; i++) { const a = spin + i / 64 * PI * 2; dot(z.x + Math.cos(a) * SHOCK_R, z.y + Math.sin(a) * SHOCK_R, 0.02, i & 1 ? ZCOLS[2] : ZCOLS[0], 0.035, dt); }
    const r = 0.5 + (SHOCK_R - 0.5) * k;
    for (let i = 0; i < 28; i++) { const a = -spin * 2 + i / 28 * PI * 2; dot(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 0.02, ZCOLS[3], 0.03, dt); }
  }
  function groundShock(z, dmg) {
    ring(z.x, z.y, SHOCK_R, ZCOLS[2]); ring(z.x, z.y, SHOCK_R, ZCOLS[0]);
    for (let k = 0; k < 36; k++) { const a = rand(PI * 2), r = rand(0.4, SHOCK_R); addPart(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 0.03, 0, 0, rand(1, 3), 0.04, pick(ZCOLS), 0.5, true); }
    shake(0.7); G.light = 1;
    Sound.play('shock', z); Sound.play('thud', z);
    for (const q of G.players) {
      if (q.dead) continue;
      const d = Math.hypot(q.x - z.x, q.y - z.y);
      if (d > SHOCK_R || (d > 0.8 && !canSee(z.x, z.y, q.x, q.y))) continue;
      hurtPlayer(q, dmg, z);
      const a = Math.atan2(q.y - z.y, q.x - z.x); q.kx += Math.cos(a) * 5; q.ky += Math.sin(a) * 5;
      if (q === G.me) flashScreen('#9fefff', 0.45);
    }
    z.spec = 0.3;   // arms still up for a moment
  }
  BOSS_AI.livewire = (z, p, d, dt, mad) => {
    const Dm = diff().dmg;
    if (!z.bbInit) { z.bbInit = true; z.timer2 = 3; }
    lwCrackle(z, dt);
    if (z.bbShock > 0) {                       // arms up, crackling: stands still, the ring shows where the shock will reach
      z.bbShock -= dt; z.spec = Math.max(z.spec, 0.15);
      warnRing(z, 1 - z.bbShock / z.bbShockT, dt);
      z.bbZap = (z.bbZap || 0) - dt;
      if (z.bbZap <= 0) { z.bbZap = 0.2; Sound.play('zap', z); }
      if (z.bbShock <= 0) groundShock(z, 22 * Dm);
      return true;
    }
    if (z.bbWind > 0) {                        // an orb grows in his raised hand, then flies straight at where you are
      z.bbWind -= dt; z.atkT = Math.max(z.atkT, 0.12); z.a = Math.atan2(p.y - z.y, p.x - z.x);
      if (z.bbWind <= 0) {
        const n = mad ? 3 : 1;
        for (let k = 0; k < n; k++) { const s = enemyShot(z, p, 'zaporb', 12 * Dm, mad ? 4 : 3.6, (k - (n - 1) / 2) * 0.38, 0); s.r = 0.18; s.life = 5; }
        Sound.play('zap', z); z.atkT = 0;
      }
      return true;
    }
    if (z.sees && d < SHOCK_R + 0.9 && z.timer2 <= 0) {
      z.bbShock = z.bbShockT = mad ? 0.85 : 1.05; z.timer2 = (mad ? 3.6 : 5) * rand(0.9, 1.1); z.timer = Math.max(z.timer, 1.2);
      Sound.play('windup', z); Sound.zombie(z, 'screech');
      return true;
    }
    if (z.sees && z.timer <= 0 && d > 2.8 && d < 13) {
      z.bbWind = mad ? 0.5 : 0.65; z.timer = (mad ? 2.2 : 2.8) * rand(0.85, 1.15);
      Sound.play('zap', z);
      return true;
    }
    return false;
  };

  // ---- THE BAGGAGE BRUTE ----
  // His charge for chargeAI: [min, max distance, speed, seconds, cool-down]. Not a ZTYPES `charge` stat: with that, the
  // engine's own specialAI would also start charges with no wind-up.
  const BAG_CHARGE = [3, 9, 6, 1.3, 8];
  function throwCase(z, p, dmg) {   // a low lob that comes down where you are standing (and stays under the ceiling)
    const g = 2.6, z0 = 0.55, vz = 1.2, d = Math.hypot(p.x - z.x, p.y - z.y);
    const fly = (vz + Math.sqrt(vz * vz + 2 * g * z0)) / g;   // seconds until it lands
    const s = enemyShot(z, p, pick(CASES)[0], dmg, clamp(d / fly, 3, 8), 0, 0);
    s.z = z0; s.vz = vz; s.grav = g; s.r = 0.3; s.life = 5;
    Sound.play('toss', z);
  }
  BOSS_AI.baggage = (z, p, d, dt, mad) => {
    const Dm = diff().dmg;
    if (!z.bbInit) { z.bbInit = true; z.timer2 = 5; }
    if (z.charging > 0) {                      // the charge itself (chargeAI in js/zombies.js): straight on, dizzy if he hits a wall
      chargeAI(z, p, d, dt, BAG_CHARGE);
      if (!(z.charging > 0)) z.spec = 0;
      return true;
    }
    if (z.bbCharge > 0) {                      // head down, pawing the ground: the charge is coming
      z.bbCharge -= dt; z.spec = Math.max(z.spec, 0.15); z.a = Math.atan2(p.y - z.y, p.x - z.x);
      if (Math.random() < dt * 10) addPart(z.x + rand(-0.4, 0.4), z.y + rand(-0.4, 0.4), 0.03, rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.3, 0.8), rand(0.05, 0.08), pick([0xff8a949a, 0xff6a7278, 0xffa8b0b4]), 0.6);
      if (z.bbCharge <= 0) {
        z.charging = BAG_CHARGE[3]; z.chargeHit = null; z.chargeA = Math.atan2(p.y - z.y, p.x - z.x); z.a = z.chargeA; z.spec = BAG_CHARGE[3];
        Sound.play('stomp', z); shake(0.3);
      }
      return true;
    }
    if (z.bbWind > 0) {                        // a suitcase over his head
      z.bbWind -= dt; z.atkT = Math.max(z.atkT, 0.12); z.a = Math.atan2(p.y - z.y, p.x - z.x);
      if (z.bbWind <= 0) {
        throwCase(z, p, 18 * Dm);
        if (--z.bbLeft > 0) { z.bbWind = 0.55; Sound.play('windup', z); } else z.atkT = 0;
      }
      return true;
    }
    if (z.sees && z.timer2 <= 0 && d > 3 && d < 9) {
      z.bbCharge = mad ? 0.75 : 0.95; z.timer2 = (mad ? 6 : 8.5) * rand(0.9, 1.1); z.timer = Math.max(z.timer, 1.5);
      Sound.zombie(z, 'roar'); Sound.play('stomp', z);
      return true;
    }
    if (z.sees && z.timer <= 0 && d > 2.8 && d < 11) {
      z.bbWind = mad ? 0.65 : 0.8; z.bbLeft = mad ? 2 : 1; z.timer = (mad ? 3.4 : 4.4) * rand(0.85, 1.15);
      Sound.play('windup', z);
      return true;
    }
    return false;
  };

  // ---- THE GENERAL ----
  const MUZZLE = 0.5, CHEST = 0.36;   // the laser and the rounds go from his gun down to your chest
  const slope = d => (CHEST - MUZZLE) / Math.max(1.5, d);
  function laser(z, a, locked, dt) {   // red dots along the line the burst will take, as far as the first wall
    const ca = Math.cos(a), sa = Math.sin(a), off = z.T.r + 0.12, x0 = z.x + ca * off, y0 = z.y + sa * off, sl = slope(z.bbD - off);
    const len = Math.min(18, rayDist(x0, y0, ca, sa, 18));
    const col = locked ? ((Math.floor(G.time * 14) & 1) ? 0xffc8c8ff : 0xff4a4aff) : 0xff2a2aff, me = G.me || z, k = locked ? 0.0075 : 0.005;
    for (let t = 0.12; t < len; t += 0.15) {   // each dot sized by how far it is from your eyes, so the line stays thin on the screen
      const x = x0 + ca * t, y = y0 + sa * t;
      const h = MUZZLE + sl * t; if (h < 0.02) break;
      dot(x, y, h, col, clamp(Math.hypot(x - me.x, y - me.y) * k, 0.004, 0.03), dt);
    }
    if (len < 18 && MUZZLE + sl * len > 0.02) dot(x0 + ca * (len - 0.04), y0 + sa * (len - 0.04), MUZZLE + sl * len, 0xffd8d8ff, 0.07, dt);   // the red spot on the wall
  }
  BOSS_AI.general = (z, p, d, dt, mad) => {
    const Dm = diff().dmg;
    if (!z.bbInit) { z.bbInit = true; z.timer2 = 9; }
    if (z.bbBurst > 0) {                       // firing down the locked line: a short burst in a narrow fan
      z.bbShotT -= dt; z.bbFlash -= dt;
      if (z.bbShotT <= 0) {
        const n = z.bbN, k = n - z.bbBurst, fan = mad ? 0.1 : 0.08, a = z.bbA + (n > 1 ? (k / (n - 1) - 0.5) * 2 * fan : 0);
        const s = enemyShot(z, { x: z.x + Math.cos(a) * 10, y: z.y + Math.sin(a) * 10 }, 'mground', 5 * Dm, 11, 0, 0);
        s.z = MUZZLE; s.vz = slope(z.bbD - z.T.r - 0.12) * 11; s.r = 0.08; s.life = 2;
        Sound.play('smg', z); G.light = Math.max(G.light, 0.4);
        z.bbBurst--; z.bbShotT = 0.08; z.bbFlash = 0.045;
      }
      if (z.bbFlash > 0) { z.spec = 0; z.atkT = Math.max(z.atkT, 0.03); } else z.spec = 0.05;
      if (z.bbBurst <= 0) z.spec = 0;            // the last flash shows, then he walks on
      return true;
    }
    if (z.bbAim > 0) {                         // aiming: the laser follows you, then stops where you are, then he fires
      z.bbAim -= dt; z.spec = Math.max(z.spec, 0.1);
      const locked = z.bbAim < z.bbLock;
      if (!locked) { const want = Math.atan2(p.y - z.y, p.x - z.x); z.bbA += clamp(angDiff(z.bbA, want), -2.2 * dt, 2.2 * dt); z.bbD = d; }
      else if (!z.bbLocked) { z.bbLocked = true; Sound.play('beep', z); }
      z.a = z.bbA;
      laser(z, z.bbA, locked, dt);
      if (z.bbAim <= 0) { z.bbBurst = z.bbN = mad ? 7 : 5; z.bbShotT = 0; z.bbFlash = 0; }
      return true;
    }
    if (z.timer2 <= 0 && z.sees) {             // calls his soldiers
      z.timer2 = (mad ? 10 : 14) * rand(0.9, 1.1);
      const before = G.zombies.length;
      summon(z, 'walker', mad ? 4 : 3);
      for (const m of G.zombies.slice(before)) if (m.type === 'walker') { m.skin = 'soldier'; m.art = zombieArt('walker', 'soldier'); }
      Sound.zombie(z, 'roar'); Sound.play('wave');
      toast('THE GENERAL CALLS HIS SOLDIERS!', '#ff5a5a');
    }
    if (z.sees && z.timer <= 0 && d > 2 && d < 15) {
      z.bbAim = mad ? 0.7 : 0.85; z.bbLock = mad ? 0.35 : 0.4; z.bbLocked = false; z.bbA = Math.atan2(p.y - z.y, p.x - z.x); z.bbD = d;
      z.timer = (mad ? 2.6 : 3.6) * rand(0.85, 1.15);
      Sound.play('windup', z);
      return true;
    }
    return false;
  };
})();
