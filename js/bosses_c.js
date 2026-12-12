'use strict';
// Jacob's Zombie Outbreak v0.7: THE BIG RIG (trucker), the boss of The Highway, a driving level: you fight him from
// inside the pickup truck (js/vehicle.js). A huge zombie trucker: a mesh cap, a red-and-black check flannel shirt open
// over a stained vest and a big belly, a heavy chain over one shoulder, a tyre iron. No brand names or logos.
// How he fights (fair for someone driving: every attack has a pose and a sound first, and he stands still for it):
//   - TYRES: he lifts a big tyre over his head (the `special` frame, 'windup' sound), then hurls it at where your
//     truck is: it bounces once and rolls along the ground in a straight line. Steer out of its way. Every third throw
//     (every second below half health) a second tyre follows, aimed a little ahead of you: change direction.
//   - CHARGE: he pulls an air-horn cord (the 'horn' pose) while an engine revs up louder and louder, stops turning
//     for the last moment, then charges in a straight line (chargeAI). Steer out of the way. Into a wall = dizzy.
//   - RAMMED: when your truck rams him (js/vehicle.js ramZombies sets z.stun and z.ramT) he staggers (the stun) and
//     loses whatever he was winding up. His poses use z.atkT with a swapped picture (not z.spec, which the engine
//     doesn't count down during a stun), so a stun never freezes him in a wind-up pose.
// Everything lives in this one function: it only adds to the shared tables ZTYPES, HEADS, ENEMY_SHOTS, BOSS_AI,
// ZART_EXTRA and SPR (the tyre pictures), so no top-level name can clash with another file.
(function () {
  const PI = Math.PI;
  // The thrown tyre: four pictures of it rolling, one ENEMY_SHOTS kind each (the engine draws a shot's kind).
  const TYRE_KINDS = ['tyre', 'tyre1', 'tyre2', 'tyre3'];
  const TYRE_SIZE = 0.4, TYRE_R = TYRE_SIZE / 2;   // world height of the picture; it rolls with its middle this high

  // ==== The pictures ==================================================================================================
  ZART_EXTRA.push(kit => {
    const { K, RP, E, L, B, P, R, D, ln, arc, grp, remap, clip, at, pic, hand, bigMan, humanDead, stain, BOSS_HW } = kit;
    const WHITE = K('#f4f4ee');
    const SKIN = '#8ea878', SH = '#c23a2e', JEANS = '#3c5a8c';
    const SHD = RP('#6a1c1e'), SHX = RP('#2c1418'), CUFF = RP('#a8443a');          // the check: dark bands, crossings
    const TEE = RP('#e2dcc8'), BOOT = RP('#6a4428'), LEATHER = RP('#4a2e1c'), BRASS = RP('#d8b048');
    const CAPF = RP('#ece6d2'), CAPM = RP('#2f6a3a'), HAIR = RP('#5a4632'), BEARD = RP('#4e3a28');
    const STEEL = RP('#9aa4ae'), IRON = RP('#60646c'), INK = K('#2a5e5e'), HOLE = K('#16161c');
    const RUB = RP('#3c3c42'), RUBD = RP('#2a2a30'), RIM = RP('#c4ccd4'), RIMD = RP('#7a828c');

    // ---- parts -----------------------------------------------------------------------------------------------
    // The tyre iron: the hand at (hx, hy), the bar pointing at angle ang; a bent socket at the far end, a flat end
    // sticking out past the hand. The hand is drawn after it (bigArm draws `prop` first).
    function iron(hx, hy, ang, len = 44) {
      const c = Math.cos(ang), s = Math.sin(ang), x0 = hx - c * 7, y0 = hy - s * 7, x1 = hx + c * len, y1 = hy + s * len;
      const b = ang - 1.7 * Math.sign(c || 1), x2 = x1 + Math.cos(b) * 9, y2 = y1 + Math.sin(b) * 9;
      grp(() => { L(x0, y0, x1, y1, 1.9, 1.9, IRON); L(x1, y1, x2, y2, 2, 2, IRON); L(x2, y2, x2 + Math.cos(b) * 3.5, y2 + Math.sin(b) * 3.5, 3.1, 3.1, IRON); });
      L(x0, y0, x0 - c * 3, y0 - s * 3, 2.3, 1, IRON);                                 // the flat pry end
      ln(hx + c * 6 - s, hy + s * 6 + c, x1 - c * 3 - s, y1 - s * 3 + c, K('#a8aeb8'));   // a shine along the bar
    }
    // A heavy chain along a curve (a, b, c = a quadratic curve), n links: face-on rings and side-on links in turn.
    function chain(a, b, c, n) {
      const pt = t => [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * b[0] + t * t * c[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * b[1] + t * t * c[1]];
      const pts = []; for (let i = 0; i <= n; i++) pts.push(pt(i / n));
      for (let i = 1; i < pts.length; i += 2) {                                         // side-on links first
        const [x, y] = pts[i], p0 = pts[i - 1], dx = x - p0[0], dy = y - p0[1], l = Math.hypot(dx, dy) || 1;
        L(x - dx / l * 2.8, y - dy / l * 2.8, x + dx / l * 2.8, y + dy / l * 2.8, 1.5, 1.5, STEEL);
      }
      for (let i = 0; i < pts.length; i += 2) { const [x, y] = pts[i]; E(x, y, 3.4, 3.1, STEEL); R(x - 1, y - 1, 2, 2, HOLE); }
    }
    // The sleeve rolled up to just above the elbow, over the upper arm (shoulder s, elbow e): the roll is a band
    // across the arm, a little wider than the sleeve
    function sleeve(sx, sy, ex, ey, sh) {
      const dx = ex - sx, dy = ey - sy, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, m = t => [sx + dx * t, sy + dy * t];
      grp(() => { E(sx, sy + 1, 11, 10, sh); L(sx, sy, sx + dx * 0.7, sy + dy * 0.7, 10.2, 9.8, sh); });
      const [ax, ay] = m(0.62), [bx, by] = m(0.78), w = 10.8;
      P([ax + nx * w, ay + ny * w, bx + nx * w, by + ny * w, bx - nx * w, by - ny * w, ax - nx * w, ay - ny * w], CUFF);
    }
    // A little heart tattoo (no words) on a forearm, at (x, y)
    function tattoo(x, y) {
      R(x - 2, y - 1, 2, 2, INK); R(x + 1, y - 1, 2, 2, INK); R(x - 2, y, 5, 2, INK); R(x - 1, y + 2, 3, 1, INK); D(x, y + 3, INK);
      D(x - 1, y, K('#b84a4a')); D(x + 1, y, K('#b84a4a'));
    }
    // An arm to any elbow and wrist (for the poses the big body doesn't have), with the rolled sleeve and a hand
    function armTo(X, sd, e, w, h, kind, ang, size) {
      const { cx, top, sk, sh } = X, sx = cx + sd * 30, sy = top + 7;
      grp(() => { L(sx, sy, e[0], e[1], 9.2, 8.2, sk); L(e[0], e[1], w[0], w[1], 8.2, 7.4, sk); });
      sleeve(sx, sy, e[0], e[1], sh);
      if (sd < 0) tattoo((e[0] + w[0]) / 2, (e[1] + w[1]) / 2);
      at(h[0], h[1], size, () => hand(0, 0, sd > 0 ? ang : PI - ang, 1, sk, kind));
    }
    // A big tyre seen from the side (the one he lifts): centre (x, y), radius r
    function tyreSide(x, y, r) {
      E(x, y, r, r, RUB);
      for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2; R(x + Math.cos(a) * (r - 1.5) - 1, y + Math.sin(a) * (r - 1.5) - 1, 2, 2, RUBD[2]); }   // tread blocks on the edge
      E(x, y, r * 0.6, r * 0.6, RUBD);                                                     // the bead
      E(x, y, r * 0.52, r * 0.52, RIM);                                                    // the steel wheel
      E(x, y, r * 0.36, r * 0.36, RIMD);
      E(x, y, r * 0.16, r * 0.16, RIM);
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + 0.3; E(x + Math.cos(a) * r * 0.26, y + Math.sin(a) * r * 0.26, 1.4, 1.4, RIM); }
      ln(x - r * 0.62, y - r * 0.5, x - r * 0.4, y - r * 0.72, K('#6a6a72'));            // a shine on the rubber
      arc(x, y, r * 0.44, PI * 1.05, PI * 1.45, WHITE);                                   // and on the wheel
    }
    // The tyre iron tucked into his belt (when his hands are busy)
    function tucked(X) { const { cx, top } = X; iron(cx + 25, top + 44, 1.35, 30); B(cx + 21, top + 47, 10, 7, 1.5, LEATHER); }
    // The red-and-black check: every pixel in the shirt's colours (shirt, sleeves, belly) gets dark bands both ways
    function plaid(X) {
      const { cx, top, sh } = X, y0 = top - 70, y1 = top + 70;
      const vb = () => { for (let x = cx - 72; x < cx + 72; x += 12) R(x, y0, 6, y1 - y0, 0); };
      const hb = () => { for (let y = top - 66; y < y1; y += 12) R(cx - 80, y, 160, 6, 0); };
      remap(sh, SHD, vb); remap(SHD, SHX, hb); remap(sh, SHD, hb);
    }
    function dustAt(x, y, n) { for (let i = 0; i < n; i++) E(x + (i - (n - 1) / 2) * 7, y - (i & 1) * 3, 4.2 - (i & 1), 2.8, RP('#9a948a'), 0); }

    // ---- the big body (bigMan in js/zombieart.js: a design 130 wide, feet on y 150) ------------------------------
    // walk0/walk1/attack/hurt use the body's own arm poses (the iron is a `prop`); special (the tyre over his head),
    // horn (the charge wind-up), charge and throw draw their own arms ('none' = the body draws no arm).
    const NO = { aL: 'none', aR: 'none', lift: 0, wide: 3, tilt: 0, bob: 0, headY: 0 };
    const POSE = {
      walk0: { aL: 'reach', aR: 'hang' },
      walk1: { aL: 'hang', aR: 'reach' },
      attack: { aL: 'claw', aR: 'stab', eyes: 'wide', mouth: 'open' },
      special: Object.assign({}, NO, { eyes: 'wide', mouth: 'open', headY: 1, wide: 5 }),
      horn: Object.assign({}, NO, { eyes: 'wide', mouth: 'huge', tilt: -3, headY: -2, wide: 6 }),
      charge: Object.assign({}, NO, { eyes: 'wide', mouth: 'grin', lift: 1, headY: 6, wide: 2, tilt: 2 }),
      throw: Object.assign({}, NO, { eyes: 'wide', mouth: 'open', bob: 2, headY: 2, wide: 4 }),
    };
    const TRK = {
      skin: SKIN, shirt: SH, pants: JEANS, eye: 'y', belly: true, headS: 1.05,
      pose: f => POSE[f] || null,
      back: X => { if (X.f === 'special') tyreSide(X.cx, X.top - 57, 30); },          // held up behind his head
      headBack: X => {                                                              // scruffy hair under the cap
        const { hx, hy } = X;
        for (const sd of [-1, 1]) { E(hx + sd * 15, hy - 5, 5.5, 7.5, HAIR); E(hx + sd * 13, hy + 3, 4, 4, HAIR); }
      },
      headDeco: X => {
        const { hx, hy } = X;
        // a big beard (the mouth is drawn over it), sideburns up to the cap
        P([hx - 16, hy - 6, hx - 15, hy + 9, hx - 11, hy + 20, hx - 5, hy + 27, hx, hy + 29, hx + 5, hy + 27, hx + 11, hy + 20, hx + 15, hy + 9, hx + 16, hy - 6,
          hx + 12.5, hy - 6, hx + 11.5, hy + 5, hx + 7, hy + 8, hx, hy + 7, hx - 7, hy + 8, hx - 11.5, hy + 5, hx - 12.5, hy - 6], BEARD);
        for (const [u, v] of [[-9, 16], [6, 20], [-3, 24], [11, 12], [-13, 6]]) D(hx + u, hy + v, BEARD[1]);
        // the cap: green mesh at the sides, a tall cream front with no badge, a curved peak
        clip(hx - 22, hy - 32, hx + 22, hy - 9, () => E(hx, hy - 10, 18.5, 18, CAPM));
        for (let y = hy - 24; y < hy - 10; y += 3) for (let x = hx - 18 + ((y - hy) & 1) * 1.5; x < hx + 18; x += 3) D(x, y, CAPM[4]);
        P([hx - 15, hy - 9, hx - 16, hy - 19, hx - 11, hy - 25, hx, hy - 27, hx + 11, hy - 25, hx + 16, hy - 19, hx + 15, hy - 9], CAPF);
        remap(CAPF, RP('#b4a888'), () => { E(hx + 8, hy - 17, 2.6, 2, 0); E(hx + 10, hy - 14, 1.6, 1.4, 0); E(hx - 9, hy - 13, 1.4, 1.1, 0); });   // grease
        R(hx - 15, hy - 10, 30, 1, CAPF[4]);
        P([hx - 20, hy - 10, hx + 20, hy - 10, hx + 18, hy - 5, hx + 10, hy - 3.5, hx - 10, hy - 3.5, hx - 18, hy - 5], CAPM);
        R(hx - 17, hy - 10, 34, 1, CAPM[1]);
        E(hx, hy - 27, 2.6, 1.6, CAPM);                                              // the button on top
      },
      afterHead: X => {                                                             // a bushy moustache over the mouth
        const { hx, hy, p } = X, low = p.mouth === 'huge' || p.mouth === 'open' ? 1 : 0;
        P([hx - 12, hy + 10 + low, hx - 7, hy + 6, hx, hy + 7.5, hx + 7, hy + 6, hx + 12, hy + 10 + low, hx + 9, hy + 12 + low, hx + 4, hy + 9.5, hx, hy + 10.5, hx - 4, hy + 9.5, hx - 9, hy + 12 + low], BEARD);
        R(hx - 6, hy + 7, 4, 1, BEARD[1]); R(hx + 3, hy + 7, 4, 1, BEARD[1]);
      },
      chest: X => {
        const { cx, top, sh, sk } = X;
        // the vest under the open shirt, stretched over the belly, with a bit of green belly showing at the bottom
        P([cx - 9, top - 2, cx + 9, top - 2, cx + 13, top + 20, cx + 21, top + 34, cx + 20, top + 48, cx - 20, top + 48, cx - 21, top + 34, cx - 13, top + 20], TEE);
        E(cx, top + 37, 20, 13, TEE);
        stain(TEE, cx - 6, top + 20, 1.4); stain(TEE, cx + 8, top + 38, 1.1);
        remap(TEE, RP('#cfc090'), () => { E(cx + 3, top + 6, 4, 3, 0); E(cx - 11, top + 42, 3, 2, 0); });   // old sweat
        E(cx, top + 49, 17, 4.5, sk); D(cx, top + 48, sk[4]);                                                // belly button
        // the shirt's open edges, with a few buttons
        for (const sd of [-1, 1]) {
          ln(cx + sd * 10, top - 1, cx + sd * 14, top + 20, sh[4]); ln(cx + sd * 14, top + 20, cx + sd * 22, top + 34, sh[4]);
          for (let i = 0; i < 3; i++) E(cx + sd * (12 + i * 3.4) - sd * 2.6, top + 8 + i * 11, 1.2, 1.2, RP('#e8e2cc'));
        }
        P([cx - 10, top - 3, cx - 2, top + 3, cx - 5, top + 8, cx - 15, top + 1], sh);  // collar
        P([cx + 10, top - 3, cx + 2, top + 3, cx + 5, top + 8, cx + 15, top + 1], sh);
        // a wide belt and a big plain buckle
        B(cx - 30, top + 51, 60, 7, 2, LEATHER);
        for (const u of [-22, -10, 14, 24]) R(cx + u, top + 52, 1, 5, LEATHER[4]);
        B(cx - 7, top + 49.5, 14, 10, 3, BRASS); B(cx - 4, top + 52, 8, 5, 1.5, RP('#8a6a28'));
      },
      legDeco: (X, sd, hpx, hpy, kx, ky) => {                                          // a torn knee and a seam
        if (sd > 0) { remap(X.pa, X.sk, () => E(kx, ky + 1, 5, 3.5, 0)); ln(kx - 5, ky - 2, kx + 5, ky - 2, K('#e8e4d8')); ln(kx - 4, ky + 4, kx + 4, ky + 4, K('#e8e4d8')); }
        remap(X.pa, RP('#2e466e'), () => L(hpx + sd * 7, hpy + 2, kx + sd * 6.5, ky, 0.7, 0.7, 0));
      },
      feet: (X, sd, ax, ay) => {                                                      // work boots
        B(ax - 11 + sd, ay - 4, 22, 14, 4, BOOT); R(ax - 10 + sd, ay + 7, 20, 2, K('#2a1e16'));
        for (let i = 0; i < 3; i++) R(ax - 3 + sd, ay - 3 + i * 2.5, 6, 1, K('#e0c890'));
        E(ax - 5 + sd, ay + 2, 4, 2.5, BOOT, 0);
      },
      armDeco: (X, sd, pose, a) => { sleeve(a.sx, a.sy, a.ex, a.ey, X.sh); if (sd < 0) tattoo((a.ex + a.wx) / 2, (a.ey + a.wy) / 2); },
      prop: (X, sd, pose, hx, hy) => {                                                // the tyre iron, in his right hand
        if (sd < 0) return;
        if (pose === 'hang') iron(hx, hy, 1.47);
        else if (pose === 'reach') iron(hx, hy, 1.18);
        else if (pose === 'stab') iron(hx, hy, -0.85, 40);                              // raised to swing down at you
        else if (pose === 'fling') iron(hx, hy, -0.7, 34);
      },
      front: X => {
        const { cx, top, f } = X;
        if (f === 'special') {                                                        // both hands up, holding the tyre
          for (const sd of [-1, 1]) armTo(X, sd, [cx + sd * 44, top - 20], [cx + sd * 38, top - 44], [cx + sd * 34, top - 51], 'fist', 0, 1.9);
          tucked(X);
        } else if (f === 'horn') {                                                    // pulling the air-horn cord: HONK!
          armTo(X, 1, [cx + 47, top - 6], [cx + 41, top - 27], [cx + 40, top - 33], 'fist', 0, 2.1);
          armTo(X, -1, [cx - 45, top + 24], [cx - 30, top + 36], [cx - 25, top + 40], 'fist', 0, 2);
          tucked(X);
          const sl = K('#fff4b0');
          for (let i = 0; i < 3; i++) arc(cx + 40, top - 33, 11 + i * 5, -PI * 0.34, PI * 0.1, sl);   // honk lines
        } else if (f === 'charge') {                                                  // head down, fists out in front, running
          for (const sd of [-1, 1]) armTo(X, sd, [cx + sd * 46, top + 16], [cx + sd * 28, top + 28], [cx + sd * 23, top + 31], 'fist', 0, 2.1);
          tucked(X);
          dustAt(cx - 34, 147, 3); dustAt(cx + 40, 146, 2);
        } else if (f === 'throw') {                                                   // just let go: both hands out at you
          for (const sd of [-1, 1]) armTo(X, sd, [cx + sd * 44, top + 12], [cx + sd * 34, top + 22], [cx + sd * 31, top + 24], 'open', -PI / 2 + 0.2, 2.1);
          tucked(X);
          const sl = K('#d8d4c8');
          for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) ln(cx + sd * (20 + i * 9), top - 20 + i * 4, cx + sd * (14 + i * 9), top - 8 + i * 4, sl);   // whoosh
        }
        plaid(X);
        // a heavy chain over one shoulder, down across the belly to the other hip, the loose end hanging
        chain([cx - 33, top - 2], [cx - 6, top + 12], [cx + 27, top + 47], 15);
        const ex = cx + 27, ey = top + 47;
        L(ex + 1, ey + 2, ex + 2, ey + 10, 1.5, 1.5, STEEL); E(ex + 2, ey + 13, 3.4, 3.1, STEEL); R(ex + 1, ey + 12, 2, 2, HOLE);
      },
    };

    // the frames [width, height]: a little room over the cap; special is taller (the tyre over his head), attack and
    // horn a little (the raised iron, his fist)
    const SIZES = { walk0: [150, 153], walk1: [158, 153], attack: [158, 168], hurt: [174, 156], special: [150, 194], horn: [160, 162], charge: [150, 153], throw: [154, 153] };
    const fr = {};
    for (const f in SIZES) {
      const [w, h] = SIZES[f];
      fr[f] = pic(w, h, () => at((w - 130) / 2, h - 150, 1, () => bigMan(f === 'charge' ? Object.assign({}, TRK, { hunch: 8 }) : TRK, f)));
    }
    fr.dead = pic(186, 54, () => at(0, 2, 1.9, () => humanDead({
      skin: SKIN, shirt: SH, pants: JEANS, shoes: '#6a4428', boots: true, sleeves: 'short', eye: 'y', belt: '#4a2e1c', neat: true,
      deadFront: () => {                                                              // (in humanDead's design: his head at 14, 14)
        remap(RP(SH), SHD, () => { for (let x = 18; x < 70; x += 4) R(x, 6, 2, 22, 0); });
        remap(SHD, SHX, () => { for (let y = 7; y < 28; y += 4) R(16, y, 56, 2, 0); });
        remap(RP(SH), SHD, () => { for (let y = 7; y < 28; y += 4) R(16, y, 56, 2, 0); });
        E(5.5, 12, 2, 3, HAIR); E(22.5, 12, 2, 3, HAIR);
        P([6.5, 9.5, 6, 5, 9, 1.8, 14, 0.8, 19, 1.8, 22, 5, 21.5, 9.5], CAPF);         // his cap, still on
        P([5, 9.3, 23, 9.3, 22, 11.8, 6, 11.8], CAPM);
        P([7, 15, 9, 21, 14, 24, 19, 21, 21, 15, 18, 19, 14, 20, 10, 19], BEARD);     // the beard
        at(0, 0, 1 / 1.9, () => {
          iron(150, 28, 0.15, 30);                                                    // the tyre iron dropped beside him
          E(172, 34, 12, 4, RUBD); E(172, 31, 12, 4, RUB); E(172, 31, 6.5, 2, RIM); E(172, 31, 2.6, 0.9, HOLE, 0);   // a tyre on its side
        });
      },
    })));
    ZART.trucker = { hw: BOSS_HW, frames: fr };

    // ---- the thrown tyre (SPR: the engine draws a shot with the picture named after its kind) -------------------------
    // Seen a little from the side as it rolls at you: the near sidewall with the steel wheel, the tread band beside it.
    // k = which of the 4 pictures: the wheel turns 15 degrees each, the tread lines move down (it rolls towards you).
    function rolling(k) {
      const cx = 14, cy = 20, rx = 9.5, ry = 19, band = 10, turn = k * PI / 12;
      E(cx + band, cy, rx, ry, RUBD);                                                   // the far side
      B(cx, cy - ry, band, ry * 2, 3, RUB);                                             // the tread
      for (let i = 0; i < 12; i++) {                                                    // tread grooves (zig-zags)
        const th = (turn * 2 + i * PI / 6) % (PI * 2); if (th > PI) continue;
        const y = cy - ry * Math.cos(th);
        if (y < cy - ry + 1.5 || y > cy + ry - 1.5) continue;
        ln(cx + 1, y, cx + band / 2, y + 1.5, RUBD[4]); ln(cx + band / 2, y + 1.5, cx + band + rx * 0.6, y, RUBD[4]);
      }
      ln(cx + 1, cy - ry + 2, cx + band, cy - ry + 2, K('#6a6a72'));                    // a shine along the top
      E(cx, cy, rx, ry, RUB);                                                           // the near sidewall
      E(cx, cy, rx * 0.66, ry * 0.66, RUBD);
      E(cx, cy, rx * 0.58, ry * 0.58, RIM);                                             // the steel wheel
      E(cx, cy, rx * 0.4, ry * 0.4, RIMD);
      E(cx, cy, rx * 0.18, ry * 0.18, RIM);
      for (let i = 0; i < 6; i++) { const a = turn + i * PI / 3; R(cx + Math.sin(a) * rx * 0.28 - 0.5, cy - Math.cos(a) * ry * 0.28 - 0.5, 1.5, 1.5, WHITE); }   // wheel nuts
      ln(cx - rx * 0.7, cy - ry * 0.45, cx - rx * 0.45, cy - ry * 0.75, K('#7a7a84'));   // a shine on the rubber
    }
    TYRE_KINDS.forEach((kind, k) => { SPR[kind] = pic(36, 40, () => rolling(k), true); });
    SPR.tr_tyre_down = pic(40, 16, () => {                                              // fallen over, lying flat
      E(20, 10, 19, 5, RUBD); B(1, 6, 38, 4, 1, RUBD); E(20, 6, 19, 5, RUB);
      E(20, 6, 11, 3, RIM); E(20, 6, 7, 1.8, RIMD); E(20, 6, 3, 0.8, HOLE, 0);
    }, true);
  });

  // ==== Stats, head, the tyre =========================================================================================
  Object.assign(ZTYPES, {
    trucker: { hp: 2300, speed: 1.0, dmg: 26, r: 0.6, coins: 230, voice: 'roadhulk', boss: true, name: 'THE BIG RIG',
      hint: 'WHEN HE LIFTS A TYRE, STEER OUT OF ITS LINE. ARM UP AND ENGINE REVVING: HE CHARGES, DRIVE ASIDE. RAMMING STUNS HIM!' },
  });
  // [empty rows above the head, the neck] as parts of walk0's height (measured on the picture: the cap's top, his shoulders)
  Object.assign(HEADS, { trucker: [0.02, 0.31] });

  const RUBBER = [0xff42423c, 0xff30302a, 0xff5a5a54, 0xff8a949a];   // 0xAABBGGRR: rubber bits and dust
  const DUST = [0xff8a949a, 0xff6a7278, 0xffa8b0b4];
  function rubber(x, y, z, n) { for (let k = 0; k < n; k++) addPart(x, y, z, rand(-2, 2), rand(-2, 2), rand(0.4, 1.8), rand(0.04, 0.07), pick(RUBBER), 0.8); }
  function topple(x, y) { G.fx.push({ x, y, z: 0, pic: 'tr_tyre_down', life: 2.2, t: 0, size: 0.16 }); }
  const TYRE = {
    size: TYRE_SIZE, bright: true,   // bright: it shows up on a dark road (no light or fog on it)
    hit: (s, p) => {                 // it bounces off you (or the truck) and falls over
      const v = Math.hypot(s.vx, s.vy) || 1;
      p.kx += s.vx / v * 3; p.ky += s.vy / v * 3;
      Sound.play('thud', s); Sound.play('bonk', s); shake(0.35);
      rubber(s.x, s.y, s.z, 10);
      topple(s.x - s.vx / v * 0.35, s.y - s.vy / v * 0.35);
    },
    wall: s => { Sound.play('thud', s); rubber(s.x, s.y, Math.max(0.1, s.z), 6); topple(s.x - s.vx * 0.03, s.y - s.vy * 0.03); },
  };
  for (const k of TYRE_KINDS) ENEMY_SHOTS[k] = TYRE;

  // ==== How he fights =================================================================================================
  const THROW = { min: 3.2, max: 16, every: 3.6, everyMad: 2.8, wind: 0.9, windMad: 0.75, wind2: 0.55, speed: 6.5, speedMad: 7.3, dmg: 24 };
  const CHARGE = { min: 3.5, max: 12, every: 7.5, everyMad: 6, rev: 1.2, revMad: 1.0, rest: 0.8 };
  const CH = [0, 0, 6.0, 1.5], CH_MAD = [0, 0, 6.8, 1.5];   // for chargeAI: [-, -, speed, seconds]

  // Poses: z.art becomes a copy of his art whose `attack` picture is the pose, shown while z.atkT > 0. The engine counts
  // atkT down even while he's stunned, so after a ram he never stays frozen in a wind-up.
  const VARS = new WeakMap();
  function pose(z, name) {
    const b = ZART.trucker; if (!b) return;
    if (!name) { if (z.trPose) { z.art = b; z.atkT = 0; z.trPose = null; } return; }
    let v = VARS.get(b); if (!v) VARS.set(b, v = {});
    z.art = v[name] || (v[name] = { hw: b.hw, frames: Object.assign({}, b.frames, { attack: b.frames[name] }) });
    z.atkT = 0.1; z.trPose = name;
  }
  const turnTo = (z, p) => { z.a = Math.atan2(p.y - z.y, p.x - z.x); };

  // His tyres: the four pictures in turn, one bounce when they land, dust as they roll; after a while they slow down
  // and fall over. (Only while he's up: a tyre still in the air when he's stunned just thuds down.)
  function tyres(z, dt) {
    for (const s of G.shots) {
      if (s.by !== z.id || s.dead || !TYRE_KINDS.includes(s.kind)) continue;
      s.kind = TYRE_KINDS[Math.floor((s.t || 0) * 14) & 3];
      if (s.grav) {
        if (s.z + (s.vz - s.grav * dt) * dt > TYRE_R) continue;
        s.z = TYRE_R;
        for (let k = 0; k < 5; k++) addPart(s.x, s.y, 0.03, rand(-1, 1), rand(-1, 1), rand(0.2, 0.8), rand(0.05, 0.08), pick(DUST), 0.6);
        if (!s.trB && s.vz < -1.2) { s.trB = 1; s.vz = -s.vz * 0.28; Sound.play('land', s); }   // one little bounce
        else { s.vz = 0; s.grav = 0; }                                                          // and it rolls
        continue;
      }
      if (Math.random() < dt * 16) addPart(s.x - s.vx * 0.04, s.y - s.vy * 0.04, 0.03, rand(-0.5, 0.5), rand(-0.5, 0.5), rand(0.2, 0.6), rand(0.04, 0.07), pick(DUST), 0.5);
      if (s.t > 2.6) {
        const f = Math.pow(0.3, dt); s.vx *= f; s.vy *= f;
        if (Math.hypot(s.vx, s.vy) < 1.3) { topple(s.x, s.y); Sound.play('land', s); s.vx = s.vy = 0; s.life = 0; }
      }
    }
  }
  function throwTyre(z, p, dmg, speed, lead) {
    const s = enemyShot(z, p, 'tyre', dmg, speed, 0, lead);
    s.z = 0.85; s.vz = 0.3; s.grav = 9; s.r = 0.2; s.life = 7; s.by = z.id;   // from over his head: down, a bounce, then it rolls
    Sound.play('toss', z); Sound.zombie(z, 'attack');
  }
  function startCharge(z, mad) {
    const C = mad ? CH_MAD : CH;
    z.charging = C[3]; z.chargeA = z.a; z.chargeHit = null;
    Sound.play('stomp', z); Sound.zombie(z, 'roar'); shake(0.3);
  }
  // The truck rammed him: the stun (js/vehicle.js) has run; whatever he was winding up is lost
  function staggered(z) {
    z.charging = 0; z.trRev = 0; z.trWind = 0; z.trLeft = 0; z.trAfter = 0;
    pose(z, null);
    z.trRest = 0.25; z.hurtT = 0.25; z.dazed = 0.7;
    z.timer = Math.max(z.timer, 1); z.timer2 = Math.max(z.timer2, 2);
    if (!z.trToldRam) { z.trToldRam = true; toast('RAMMED! THE BIG RIG STAGGERS!', '#ffd23a'); }
  }

  BOSS_AI.trucker = (z, p, d, dt, mad) => {
    const Dm = diff().dmg;
    if (!z.trInit) { z.trInit = true; z.timer = 2; z.timer2 = 6.5; z.trRamT = z.ramT; z.trThrows = 0; }
    tyres(z, dt);
    if (z.ramT !== z.trRamT) { z.trRamT = z.ramT; staggered(z); }
    if (z.trRest > 0) { z.trRest -= dt; return true; }                     // getting his breath back / shaking it off
    if (z.charging > 0) {                                                   // the charge: straight on (chargeAI moves him, hits you)
      chargeAI(z, p, d, dt, mad ? CH_MAD : CH);
      if (z.charging > 0) {
        pose(z, 'charge'); Sound.hold('bigrig' + z.id, 'engine', true, z, 1);
        if (Math.random() < dt * 14) addPart(z.x + rand(-0.4, 0.4), z.y + rand(-0.4, 0.4), 0.03, rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.3, 0.8), rand(0.06, 0.09), pick(DUST), 0.6);
        return true;
      }
      pose(z, null); z.timer = Math.max(z.timer, 1.4);
      if (z.stun > 0) {                                                     // into a wall: dizzy (the hurt picture and stars)
        z.hurtT = z.stun; z.dazed = z.stun;
        if (!z.trToldWall) { z.trToldWall = true; toast('HE HIT THE WALL! RAM HIM, SHOOT HIM!', '#ffd23a'); }
      } else z.trRest = CHARGE.rest;                                        // out of breath for a moment
      return true;
    }
    if (z.trRev > 0) {                                                      // pulling the horn cord, the engine revving up
      const was = z.trRev; z.trRev -= dt; pose(z, 'horn');
      if (z.trRev > 0.3) turnTo(z, p);                                      // aims, then holds still for the last moment
      Sound.hold('bigrig' + z.id, 'engine', true, z, clamp(1 - z.trRev / z.trRevT, 0, 1));
      if (was > z.trRevT * 0.45 && z.trRev <= z.trRevT * 0.45) Sound.play('stomp', z);
      if (Math.random() < dt * 8) addPart(z.x + rand(-0.4, 0.4), z.y + rand(-0.4, 0.4), 0.03, rand(-0.5, 0.5), rand(-0.5, 0.5), rand(0.2, 0.6), rand(0.05, 0.08), pick(DUST), 0.6);
      if (z.trRev <= 0) startCharge(z, mad);
      return true;
    }
    if (z.trAfter > 0) {                                                    // just let go of a tyre
      z.trAfter -= dt; pose(z, 'throw');
      if (z.trAfter <= 0) {
        if (z.trLeft > 0) { z.trWind = THROW.wind2; Sound.play('windup', z); }   // and grabs another one
        else pose(z, null);
      }
      return true;
    }
    if (z.trWind > 0) {                                                     // a tyre over his head
      z.trWind -= dt; pose(z, 'special');
      if (z.trWind > 0.2) turnTo(z, p);
      if (z.trWind <= 0) {
        const second = z.trLeft < z.trVolley;
        throwTyre(z, p, THROW.dmg * Dm, mad ? THROW.speedMad : THROW.speed, second ? 0.3 : 0);
        z.trLeft--; z.trAfter = 0.3;
      }
      return true;
    }
    if (z.sees && z.timer2 <= 0 && d > CHARGE.min && d < CHARGE.max) {
      z.trRev = z.trRevT = mad ? CHARGE.revMad : CHARGE.rev; z.timer2 = (mad ? CHARGE.everyMad : CHARGE.every) * rand(0.9, 1.1);
      z.timer = Math.max(z.timer, 1.8); z.bitePending = 0;
      pose(z, 'horn'); turnTo(z, p);
      Sound.play('windup', z); Sound.zombie(z, 'screech');
      return true;
    }
    if (z.sees && z.timer <= 0 && d > THROW.min && d < THROW.max) {
      z.trThrows++;
      z.trVolley = z.trLeft = z.trThrows % (mad ? 2 : 3) === 0 ? 2 : 1;
      z.trWind = mad ? THROW.windMad : THROW.wind; z.timer = (mad ? THROW.everyMad : THROW.every) * rand(0.85, 1.15);
      z.timer2 = Math.max(z.timer2, 1.5); z.bitePending = 0;
      pose(z, 'special'); turnTo(z, p);
      Sound.play('windup', z);
      return true;
    }
    pose(z, null);                                                          // walking and biting: his own pictures
    return false;
  };
})();
