'use strict';
// Three bosses for the v0.4 levels, and two walker skins (see "New bosses" in CLAUDE.md):
//   THE RIOT CAPTAIN (captain, Police Station), THE LUNCH LADY (lunchlady, Maple Street School),
//   THE LINEBACKER (linebacker, The Stadium), and the walker skins athlete (a generic sports kit) and janitor.
// Everything lives inside this IIFE. It only adds to the shared registries: ZART_EXTRA (the pictures), ZTYPES,
// HEADS, ENEMY_SHOTS, BOSS_AI, and SPR (the pictures of the new shots and of the slop puddle).
// Fair, like the Head Nurse after the owner's note: every attack has a wind-up you can see (a pose) and hear (a
// sound), the boss stands still while it winds up, and everything thrown flies straight at where you are.
//   - Riot Captain: bangs his shield (clang) and crouches behind it, then charges in a straight line. After a charge
//     he stands out of breath facing the way he ran (his back is open), or he's dizzy if he hit a wall.
//     Now and then he radios for backup: police walkers come out of the walls (counted in the kill goal).
//   - Lunch Lady: raises her ladle (windup sound), then lobs a blob of slop in an arc at where you stand; every
//     third throw (every second when she's angry) it's three blobs that land 1.6 cells apart. Missed blobs leave a
//     puddle for 2.6 s that stings a little if you stand in it.
//   - Linebacker: crouches in a three-point stance (windup sound, then a stomp and a whistle), then charges far and
//     fast in a straight line; dizzy if he hits a wall. Between charges he cocks his arm and throws a football.
// Pose frames: the engine shows a type's `special` frame while z.spec > 0. These bosses have more than one pose
// (the captain's charge and radio call; the linebacker's stance, tackle and throw), so pose(z, name) gives the
// zombie a copy of its art whose `special` is that frame.

(function () {
  const PI = Math.PI;
  const ART = {};                 // type -> its art (ZART entry); 'captain_ns' = the captain without his shield
  const VARS = new WeakMap();     // art -> { pose name -> a copy of the art with that pose as `special` }
  const PUDDLE_TIME = 2.6, PUDDLE_R = 0.36;

  // ============================================================================================================
  // The pictures
  // ============================================================================================================
  ZART_EXTRA.push(kit => {
    const { K, RP, E, L, B, P, R, D, ln, arc, grp, dim, remap, clip, at, pic, hand, face, bigMan, bigFist,
      humanDead, humanFrames, splat, stain, puddle, BOSS_HW } = kit;
    const OLC = K('#140e18'), WHITE = K('#f4f4ee');
    const EYE_O = [K('#ff9426'), K('#ffe8b8')], EYE_R = [K('#ff3b2a'), K('#ffd8c4')];

    // a five-pointed star (a plain badge: no words, no insignia)
    function star(x, y, r, p) {
      const pts = [];
      for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, rr = i & 1 ? r * 0.45 : r; pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      P(pts, p);
    }
    // blocky digits (3 x 5 cells) for shirt numbers
    const DIG = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
      5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111' };
    function number(str, x, y, cell, col, shadow) {
      [...str].forEach((ch, i) => {
        const g = DIG[ch]; if (!g) return;
        for (let k = 0; k < 15; k++) if (g[k] === '1') {
          const u = x + i * cell * 4 + (k % 3) * cell, v = y + Math.floor(k / 3) * cell;
          if (shadow) R(u + 1, v + 1, cell, cell, shadow);
          R(u, v, cell, cell, col);
        }
      });
    }
    // a line across a limb (sleeve and sock stripes): at t along a -> b, half-length hw, half-width w
    function band(ax, ay, bx, by, t, hw, w, col) {
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, mx = ax + dx * t, my = ay + dy * t;
      L(mx - nx * hw, my - ny * hw, mx + nx * hw, my + ny * hw, w, w, col, 0);
    }

    // ---- THE RIOT CAPTAIN: a huge riot cop: helmet with the visor up, body armour, a baton and a giant shield -----
    // Drawn on the shared big body (bigMan, 130 wide, feet on y 150). CM says what the next picture shows:
    // 'call' = the radio pose, 'ns' = no shield (it was smashed).
    let CM = '';
    const has = k => CM.split(' ').includes(k);
    const ARMR = RP('#4a5874'), HELM = RP('#2a3650'), BATON = RP('#1e1e22'), GOLDS = RP('#e8c040');
    function capShield(X) {
      const { cx, top, f } = X;
      let mx = cx - 13, my = top + 44, w = 64, h = 86, a = 0;
      if (f === 'walk0') mx -= 1; else if (f === 'walk1') { mx += 1; my -= 1; }
      else if (f === 'attack') { mx = cx - 6; my = top + 38; w = 74; h = 94; }
      else if (f === 'hurt') { mx = cx - 30; my = top + 50; a = -0.36; }
      else if (f === 'special' && !has('call')) { mx = cx; my = top + 48; w = 86; h = 100; }   // crouched behind it
      const ca = Math.cos(a), sa = Math.sin(a), q = (u, v) => [mx + u * ca - v * sa, my + u * sa + v * ca];
      const box = (u0, v0, u1, v1, c = 0) => (c ? [...q(u0 + c, v0), ...q(u1 - c, v0), ...q(u1, v0 + c), ...q(u1, v1 - c), ...q(u1 - c, v1), ...q(u0 + c, v1), ...q(u0, v1 - c), ...q(u0, v0 + c)]
        : [...q(u0, v0), ...q(u1, v0), ...q(u1, v1), ...q(u0, v1)]);
      const hw = w / 2, hh = h / 2, fc = RP('#53627c');
      P(box(-hw, -hh, hw, hh, 6), RP('#33405a'));
      P(box(-hw + 3, -hh + 3, hw - 3, hh - 3, 4), fc, 0);
      P(box(-hw + 8, -hh + 7, hw - 8, -hh + 18), RP('#9cc0d8'));                                 // the window
      { const g0 = q(-hw + 12, -hh + 16), g1 = q(-hw + 19, -hh + 9); ln(g0[0], g0[1], g1[0], g1[1], K('#e4f4ff')); }
      const yb = hh - 17;                                                                          // hazard stripes
      P(box(-hw + 6, yb, hw - 6, yb + 8), RP('#26262a'), 0);
      for (let u = -hw + 7; u < hw - 15; u += 8) P([...q(u, yb + 8), ...q(u + 4, yb + 8), ...q(u + 8, yb), ...q(u + 4, yb)], RP('#ffe23a'), 0);   // reflective: they shine in the dark
      { const s = q(0, 2); star(s[0], s[1], w * 0.15, GOLDS); }
      for (const [u, v] of [[-hw + 5, -hh + 5], [hw - 6, -hh + 5], [-hw + 5, hh - 6], [hw - 6, hh - 6], [-hw + 5, 0], [hw - 6, 0]]) { const b = q(u, v); D(b[0], b[1], K('#a8b0b8')); }
      for (const [u, v] of [[-15, -14], [17, 13], [-9, 22], [12, -24]]) { const b = q(u, v); E(b[0], b[1], 2.2, 2.2, RP('#5c6a80')); D(b[0] - 0.5, b[1] - 0.5, K('#1e2430')); }   // bullet dents
      { const s1 = q(10, -20), s2 = q(19, -11), s3 = q(-21, 8), s4 = q(-13, 16); ln(s1[0], s1[1], s2[0], s2[1], K('#7a889c')); ln(s3[0], s3[1], s4[0], s4[1], K('#7a889c')); }
      { const s = q(hw - 17, hh - 30); stain(fc, s[0], s[1], 1.3); }
    }
    const CAP = {
      skin: '#7c9c70', shirt: '#33405c', pants: '#2a3246', shoes: '#151517', eye: 'r', sleeves: 'long', gloves: '#1b1b1e', noEars: true,
      pose: f => {
        const ns = has('ns');
        if (f === 'special' && has('call')) return { aL: ns ? 'hang' : 'hold', aR: 'whistle', eyes: 'wide', mouth: 'open', tilt: 0 };
        if (f === 'special') return { aL: 'hold', aR: 'hold', bob: 4, wide: 6, headY: ns ? 4 : 8, tilt: 0, eyes: 'wide', mouth: 'grin' };
        if (f === 'attack') return { aL: ns ? 'claw' : 'hold', aR: 'claw' };
        if (f === 'hurt') return { aL: 'fling', aR: 'fling' };
        if (f === 'walk0') return { aL: ns ? 'hang' : 'hold', aR: 'hang' };
        return { aL: ns ? 'reach' : 'hold', aR: 'reach' };
      },
      legDeco: (X, sd, hpx, hpy, kx, ky) => { E(kx, ky - 1, 9, 8, ARMR); D(kx - 3, ky - 5, K('#8a96aa')); R(kx - 6, ky + 2, 12, 1, ARMR[4]); },
      feet: (X, sd, ax, ay) => {
        B(ax - 11 + sd, ay - 5, 22, 15, 4, X.sho); R(ax - 10 + sd, ay + 7, 20, 2, K('#2e2e30'));
        for (let i = 0; i < 3; i++) R(ax - 3 + sd, ay - 3 + i * 3, 6, 1, K('#3a3a3e'));
      },
      chest: X => {
        const { cx, top } = X;
        B(cx - 24, top + 3, 48, 27, 7, ARMR); R(cx - 1, top + 6, 2, 21, ARMR[4]);                  // chest plate
        B(cx - 21, top + 32, 42, 13, 4, ARMR);                                                    // belly plate
        B(cx - 31, top + 46, 62, 7, 2, RP('#17171a'));                                            // duty belt and pouches
        for (const u of [-25, -15, 9, 19]) B(cx + u, top + 45, 7, 9, 1.5, RP('#2a2a2e'));
        B(cx - 4, top + 46, 8, 7, 1.5, RP('#c8ccd4'));
        star(cx + 13, top + 13, 5.5, GOLDS);
        B(cx - 20, top + 6, 9, 11, 2, RP('#26282c')); R(cx - 18, top + 2, 1, 4, K('#26282c')); D(cx - 17, top + 8, K('#ff4030'));   // shoulder radio
        stain(ARMR, cx + 6, top + 37, 1.3);
      },
      headDeco: X => {
        const { hx, hy } = X;
        for (const sd of [-1, 1]) B(hx + sd * 15.5 - 4.5, hy - 8, 9, 20, 3, HELM);                  // ear guards
        clip(hx - 22, hy - 28, hx + 22, hy - 5, () => E(hx, hy - 4, 18, 20, HELM));               // the dome
        R(hx - 18, hy - 7, 36, 2, HELM[4]);
        B(hx - 15, hy - 18, 30, 8, 2.5, RP('#9cc0d4'));                                           // the visor, up
        ln(hx - 11, hy - 16, hx - 7, hy - 12, K('#eaf8ff')); D(hx + 9, hy - 16, K('#eaf8ff'));
      },
      afterHead: X => {
        const { hx, hy } = X, st = K('#2a2418');
        ln(hx - 15, hy + 6, hx - 9, hy + 17, st); ln(hx + 15, hy + 6, hx + 9, hy + 17, st);       // chin strap
        ln(hx + 5, hy - 4, hx + 12, hy + 3, X.sk[4]);                                             // a scar
      },
      armDeco: (X, sd, pose, a) => {
        E(a.ex, a.ey, 7, 6.5, ARMR);                                                              // elbow pad
        clip(a.sx - 16, a.sy - 17, a.sx + 16, a.sy + 6, () => E(a.sx + sd, a.sy + 1, 14, 13, ARMR));   // shoulder pad
        R(a.sx - 13, a.sy + 3, 26, 1, ARMR[4]);
      },
      prop: (X, sd, pose, hx, hy) => {
        if (sd < 0) return;
        if (pose === 'whistle') {                                                                 // the radio, at his mouth
          B(hx - 6, hy - 19, 12, 21, 2.5, RP('#2a2c30')); L(hx + 3, hy - 19, hx + 4, hy - 29, 1, 1, BATON);
          D(hx - 3, hy - 16, K('#ff4030')); for (let i = 0; i < 3; i++) R(hx - 4, hy - 12 + i * 2, 8, 1, K('#55585e'));
        } else if (pose === 'hang') L(hx + 2, hy - 4, hx + 6, hy + 34, 2.7, 2.5, BATON);          // the baton
        else if (pose === 'reach') L(hx - 1, hy - 8, hx + 9, hy + 28, 2.7, 2.5, BATON);
        else if (pose === 'claw') L(hx - 2, hy + 8, hx + 12, hy - 26, 2.7, 2.5, BATON);
        else if (pose === 'fling') L(hx - 6, hy + 2, hx + 20, hy - 14, 2.7, 2.5, BATON);
      },
      front: X => { if (!has('ns')) capShield(X); },
    };
    const capPic = (f, mode, w) => pic(w, 150, () => { CM = mode; try { at((w - 130) / 2, 0, 1, () => bigMan(CAP, f)); } finally { CM = ''; } });
    const capDead = ns => pic(170, 50, () => at(0, 0, 1.9, () => humanDead({
      skin: CAP.skin, shirt: CAP.shirt, pants: CAP.pants, shoes: CAP.shoes, sleeves: 'long', gloves: CAP.gloves, boots: true, helmet: '#2a3650',
      visor: '#9cc0d4', armour: '#4a5874', belt: '#17171a', neat: true, neck: 'none', eye: 'r',
      deadFront: ns ? null : () => { P([48, 20, 86, 17, 88, 25, 50, 26], RP('#33405a')); P([52, 21, 84, 18.5, 85.5, 24, 53, 25], RP('#53627c'), 0); B(62, 19.5, 12, 2, 0.5, RP('#8fb2c8'), 0); },
    })));
    const capSet = ns => {
      const m = ns ? 'ns' : '';
      return { walk0: capPic('walk0', m, 140), walk1: capPic('walk1', m, 140), attack: capPic('attack', m, 150), hurt: capPic('hurt', m, 170),
        special: capPic('special', m, ns ? 150 : 140), call: capPic('special', ns ? 'ns call' : 'call', 140), dead: capDead(ns) };
    };
    const CS = capSet(false), CN = capSet(true);
    ZART.captain = { hw: BOSS_HW, frames: Object.assign({}, CS, { walk0_ns: CN.walk0, walk1_ns: CN.walk1, attack_ns: CN.attack, hurt_ns: CN.hurt }) };
    ART.captain = ZART.captain;
    ART.captain_ns = { hw: BOSS_HW, frames: CN };

    // ---- THE LUNCH LADY: a big cafeteria cook: hairnet over a perm, apron, a lunch tray and a giant ladle -------
    const SLOP = RP('#c4bc5a'), SLOPL = K('#f4f0b4'), PEA = RP('#5cb83a'), CARROT = RP('#f08a2a'), MEAT = RP('#8a5a3a'), MASH = RP('#ece2c4');
    const STEEL = RP('#c4ccd6'), APRON = RP('#f2f0ea'), PERM = RP('#b8a8c8');
    function lumps(x, y, s) { E(x - 3 * s, y, 1.6 * s, 1.4 * s, PEA, 0); E(x + 2.5 * s, y + 1 * s, 1.6 * s, 1.3 * s, CARROT, 0); D(x - 0.5, y - 1.5 * s, SLOPL); }
    function ladle(x0, y0, x1, y1, s, full) {                                                     // the hand at (x0, y0), the bowl at (x1, y1)
      L(x0 + (x0 - x1) * 0.12, y0 + (y0 - y1) * 0.12, x1, y1, 1.8 * s, 1.5 * s, STEEL);
      E(x1, y1, 9 * s, 7.5 * s, STEEL);
      if (full) {
        E(x1, y1 - 1.5 * s, 7.6 * s, 4.2 * s, SLOP); lumps(x1, y1 - 2 * s, s);
        L(x1 - 4 * s, y1 + 5 * s, x1 - 4.5 * s, y1 + 11 * s, 1.4 * s, 1 * s, SLOP); E(x1 + 3 * s, y1 + 10 * s, 1.3 * s, 1.6 * s, SLOP);
      } else { E(x1, y1 + 0.5 * s, 6.8 * s, 5.2 * s, RP('#8a929c'), 0); D(x1 - 3 * s, y1 - 2 * s, WHITE); }
    }
    function tray(x, y, a, spill) {                                                               // a lunch tray held flat, tilted by a
      const c = Math.cos(a), s = Math.sin(a), q = (u, v) => [x + u * c - v * s, y + u * s + v * c];
      P([...q(-19, -2), ...q(17, -2), ...q(19, 3), ...q(-17, 3)], RP('#8e96a4'));
      const m = (u, v, rx, ry, p) => { const b = q(u, v); E(b[0], b[1], rx, ry, p); };
      m(-12, -5, 5, 3.4, PEA); m(-3, -6, 5, 4.4, MASH);
      { const b = q(6, -6.5); B(b[0] - 4, b[1] - 3, 8, 6, 1, MEAT); }
      { const k = q(14, -8); B(k[0] - 2.5, k[1] - 5, 5, 9, 0.6, RP('#f2f2ee')); R(k[0] - 2.5, k[1] - 2, 5, 2, K('#3a7ad8')); }   // a milk carton
      if (spill) { m(-24, -12, 2.6, 2.2, PEA); m(-28, -4, 2, 1.8, MASH); m(-22, 4, 1.8, 1.6, PEA); }
    }
    const LL = {
      skin: '#9fb48c', shirt: '#8fcab8', legs: '#d4bea6', shoes: '#f2f0ea', eye: 'o', sleeves: 'short', belly: true, gloves: '#f0d04a', headS: 1.05, noEars: true,
      pose: f => f === 'special' ? { aL: 'fling', aR: 'up', headY: -2, eyes: 'wide', mouth: 'open', tilt: 0 }
        : f === 'attack' ? { aL: 'hold', aR: 'stab', eyes: 'wide', mouth: 'open' }
        : f === 'hurt' ? { aL: 'fling', aR: 'hold' } : { aL: 'hold', aR: 'hold' },
      skirt: X => {
        const { cx, bob, sh } = X;
        P([cx - 30, 92 + bob, cx + 30, 92 + bob, cx + 37, 124, cx - 37, 124], sh);
        R(cx - 36, 122, 72, 2, sh[3]);
        P([cx - 20, 94 + bob, cx + 20, 94 + bob, cx + 24, 120, cx - 24, 120], APRON);
        B(cx + 6, 100 + bob, 11, 9, 1, APRON, APRON[4]); L(cx + 9, 100 + bob, cx + 12, 93 + bob, 1, 0.8, STEEL);   // a spoon in the pocket
        remap(APRON, SLOP, () => { E(cx - 9, 108, 4, 3, 0); E(cx - 4, 113, 2.5, 2, 0); E(cx + 13, 116, 2.2, 1.8, 0); });
        D(cx - 10, 108, PEA[2]); D(cx - 7, 109, CARROT[2]);
      },
      chest: X => {
        const { cx, top } = X;
        B(cx - 16, top + 6, 32, 34, 4, APRON);                                                    // the apron bib
        L(cx - 14, top + 7, cx - 19, top - 1, 2, 2, APRON); L(cx + 14, top + 7, cx + 19, top - 1, 2, 2, APRON);
        B(cx - 12, top + 11, 11, 5, 1, RP('#ffffff'), K('#9a9aa0'));                              // a blank name badge
        remap(APRON, SLOP, () => { E(cx + 6, top + 22, 4, 3, 0); E(cx + 2, top + 27, 2.5, 2, 0); E(cx - 7, top + 31, 3, 2.2, 0); });
        D(cx + 5, top + 21, PEA[2]); D(cx + 8, top + 23, CARROT[2]);
        B(cx - 31, top + 46, 62, 5, 2, APRON);                                                    // apron strings
      },
      headBack: X => {                                                                            // a big perm
        const { hx, hy } = X;
        E(hx, hy - 13, 20, 14, PERM);
        for (const sd of [-1, 1]) { E(hx + sd * 16, hy - 5, 7.5, 11, PERM); E(hx + sd * 14, hy + 6, 5, 5, PERM); }
      },
      headDeco: X => {
        const { hx, hy } = X;
        for (let i = -2; i <= 2; i++) E(hx + i * 6.5, hy - 14 + Math.abs(i) * 1.6, 4.4, 3.8, PERM);   // curls
        remap(PERM, K('#eeeaf4'), () => {                                                         // the hairnet
          for (let k = -44; k < 44; k += 5) { ln(hx + k, hy - 30, hx + k + 30, hy + 12, 0); ln(hx + k, hy - 30, hx + k - 30, hy + 12, 0); }
        });
      },
      afterHead: X => {
        const { hx, hy, p } = X, lip = K('#d0304a'), hs = 1.05;
        at(hx, hy + hs, 1.8 * hs, () => {
          if (p.mouth === 'slack') { R(-3, 4, 6, 1, lip); R(-2, 7, 4, 1, lip); }
          else if (p.mouth === 'open') { R(-3, 3, 6, 1, lip); R(-2, 11, 4, 1, lip); }
          else if (p.mouth === 'ow') { R(-2, 3, 4, 1, lip); R(-2, 8, 4, 1, lip); }
        });
        E(hx + 10, hy + 8, 1.4, 1.4, RP('#5a3a2a')); D(hx + 11, hy + 6, K('#2a1a10'));            // a mole with a hair
        for (const sd of [-1, 1]) arc(hx + sd * 16.5, hy + 13, 2.8, 0, PI * 2, K('#f0c030'));     // hoop earrings
      },
      prop: (X, sd, pose, hx, hy) => {
        if (sd < 0) { if (pose === 'hold') tray(hx + 2, hy - 2, 0); else if (pose === 'fling') tray(hx - 2, hy - 4, -0.5, true); return; }
        if (pose === 'hold') ladle(hx, hy, hx + 7, hy - 42, 1, true);
        else if (pose === 'up') ladle(hx, hy, hx + 34, hy - 2, 1, true);                          // cocked back, full of slop
        else if (pose === 'stab') ladle(hx, hy, hx - 16, hy + 36, 1.35, false);                   // swung down at you
      },
      propFront: (X, sd, pose, hx, hy) => {
        if (sd < 0 || pose !== 'stab') return;
        const x1 = hx - 16, y1 = hy + 36;                                                         // the slop flying off
        E(x1 - 16, y1 + 4, 4.2, 3.6, SLOP); lumps(x1 - 16, y1 + 3, 0.7);
        E(x1 + 12, y1 + 14, 3.2, 2.8, SLOP); E(x1 - 5, y1 + 19, 2.6, 2.2, SLOP); E(x1 + 15, y1 - 2, 2, 1.8, SLOP);
      },
    };
    const llPic = (f, w) => pic(w, 150, () => at((w - 130) / 2, 0, 1, () => bigMan(LL, f)));
    ZART.lunchlady = { hw: BOSS_HW, frames: {
      walk0: llPic('walk0', 140), walk1: llPic('walk1', 140), attack: llPic('attack', 150), hurt: llPic('hurt', 172), special: llPic('special', 172),
      dead: pic(170, 50, () => at(0, 0, 1.9, () => humanDead({
        skin: LL.skin, shirt: LL.shirt, dress: true, pants: LL.legs, shoes: LL.shoes, hair: '#b8a8c8', hairStyle: 'messy', sleeves: 'short', gloves: LL.gloves, neat: true, eye: 'o',
        deadFront: () => { E(70, 24, 9, 2.4, SLOP); L(60, 23, 80, 21, 0.9, 0.8, STEEL); E(82, 21.5, 4, 2.4, STEEL); },
      }))),
    } };
    ART.lunchlady = ZART.lunchlady;

    // ---- THE LINEBACKER: a massive zombie football player: helmet and face mask, shoulder pads, number 99 ------
    // His own drawing (not the shared bodies): a design 140 wide, feet on y 148. Frames: walk0, walk1, attack
    // (a grab), hurt, special (the three-point stance before a charge), tackle (charging, head down), throw, dead.
    const LB = { sk: RP('#6f9a5c'), je: RP('#b3282e'), wh: RP('#f2f0ea'), pa: RP('#c9cbd2'), cl: RP('#1e1e22'), mk: RP('#c8ccd4'), tp: RP('#ecebe4'), ball: RP('#8a4a22') };
    function football(x, y, len, ang) {
      const c = Math.cos(ang), s = Math.sin(ang), hw = len * 0.6, pts = [], q = (u, v) => [x + u * c - v * s, y + u * s + v * c];
      for (let i = 0; i <= 12; i++) { const u = -len + i * len / 6; pts.push(...q(u, -hw * (1 - (u / len) ** 2))); }
      for (let i = 1; i < 12; i++) { const u = len - i * len / 6; pts.push(...q(u, hw * (1 - (u / len) ** 2))); }
      P(pts, LB.ball);
      for (const t of [-0.62, 0.62]) { const v = hw * (1 - t * t) * 0.85, a = q(len * t, -v), b = q(len * t, v); ln(a[0], a[1], b[0], b[1], WHITE); }
      const a0 = q(-len * 0.3, -hw * 0.5), a1 = q(len * 0.3, -hw * 0.5); ln(a0[0], a0[1], a1[0], a1[1], WHITE);   // the laces
      for (let i = 0; i < 4; i++) { const u = -len * 0.22 + i * len * 0.15, l0 = q(u, -hw * 0.5 - 1.2), l1 = q(u, -hw * 0.5 + 1.2); ln(l0[0], l0[1], l1[0], l1[1], WHITE); }
    }
    function lbLeg(sd, hip, knee, ank, lifted) {
      const { je, wh, pa, cl } = LB;
      dim(lifted ? -0.25 : 0, () => {
        grp(() => L(hip[0], hip[1], knee[0], knee[1], 11, 9.6, pa));
        L(hip[0] + sd * 8, hip[1] + 2, knee[0] + sd * 7.5, knee[1] - 3, 0.9, 0.9, je, 0);        // the stripe down the side
        grp(() => L(knee[0], knee[1] + 3, ank[0], ank[1], 8, 6.8, je));                          // the sock
        for (const t of [0.42, 0.56]) band(knee[0], knee[1] + 3, ank[0], ank[1], t, 7, 0.9, wh[1]);
        E(knee[0], knee[1] - 1, 9.5, 7.5, pa); R(knee[0] - 6, knee[1] + 3, 12, 1, pa[4]);         // knee pad
        B(ank[0] - 11 + sd, ank[1] - 1, 22, 11, 4, cl);                                          // the cleat
        R(ank[0] - 10 + sd, ank[1] + 7, 20, 1, K('#e8e8e4'));
        for (let i = 0; i < 3; i++) D(ank[0] - 8 + sd + i * 7, ank[1] + 9, K('#8a8a8a'));
      });
    }
    function lbTorso(cx, top, len) {
      const { je, sk } = LB, b = top + len;
      P([cx - 24, top - 6, cx + 24, top - 6, cx + 37, top + 6, cx + 35, top + len * 0.55, cx + 30, b, cx - 30, b, cx - 35, top + len * 0.55, cx - 37, top + 6], je);
      remap(je, sk, () => P([cx + 12, b - 15, cx + 20, b - 17, cx + 23, b - 7, cx + 16, b - 3, cx + 10, b - 7], 0));   // torn: the green belly shows
      stain(je, cx - 17, b - 11, 1.2);
      number('99', cx - 11, top + 8, 3, WHITE, je[4]);
    }
    function lbPants(cx, y) { B(cx - 27, y, 54, 18, 6, LB.pa); R(cx - 26, y + 1, 52, 2, K('#1e1e22')); R(cx - 2, y + 1, 4, 2, K('#d8d0a0')); }
    function lbPads(cx, top, s = 1) {
      const { je, wh } = LB;
      for (const sd of [-1, 1]) {
        const x = cx + sd * 31 * s, y = top + 1;
        E(x, y, 21 * s, 14 * s, je);
        L(x, y - 9 * s, x, y + 9 * s, 1.2, 1.2, wh[1], 0);                                       // a stripe over each pad
        R(x - 15 * s, y + 13 * s, 30 * s, 1, je[4]);
      }
      dim(-0.25, () => E(cx, top - 6, 16 * s, 6, je));                                            // the neck roll
    }
    function lbHelmet(hx, hy, o) {
      const { sk, je, wh, mk } = LB, dark = RP('#2a2a2e');
      if (o.down) {                                                                               // head down: the crown at the front
        E(hx, hy, 20, 19, je);
        remap(je, wh, () => R(hx - 3, hy - 20, 6, 27, 0));
        B(hx - 11, hy + 6, 22, 12, 5, sk);
        const e = EYE_R;
        R(hx - 8, hy + 8, 5, 2, OLC); R(hx + 3, hy + 8, 5, 2, OLC); R(hx - 7, hy + 8, 3, 1, e[0]); R(hx + 4, hy + 8, 3, 1, e[0]); D(hx - 7, hy + 8, e[1]); D(hx + 4, hy + 8, e[1]);
        R(hx - 9, hy + 6, 6, 1, OLC); R(hx + 3, hy + 6, 6, 1, OLC);                               // angry brows
        L(hx - 13, hy + 11, hx + 13, hy + 11, 1.4, 1.4, mk); L(hx - 11, hy + 15.5, hx + 11, hy + 15.5, 1.4, 1.4, mk); L(hx, hy + 11, hx, hy + 18, 1.3, 1.3, mk);
        E(hx - 17, hy + 4, 2, 2.4, dark, 0); E(hx + 17, hy + 4, 2, 2.4, dark, 0);
        return;
      }
      E(hx, hy, 19, 20, je);                                                                      // the shell
      remap(je, wh, () => R(hx - 2.5, hy - 21, 5, 16, 0));
      E(hx - 16, hy + 3, 2, 2.6, dark, 0); E(hx + 16, hy + 3, 2, 2.6, dark, 0);                   // ear holes
      B(hx - 12, hy - 5, 24, 22, 6, sk);                                                          // the face
      at(hx, hy + 2, 1.45, () => face(0, 0, sk, EYE_O, o.eyes, o.mouth));
      for (const sd of [-1, 1]) L(hx + sd * 13, hy - 4, hx + sd * 12, hy + 15, 1.5, 1.5, mk);    // the face mask
      L(hx - 14, hy + 7.5, hx + 14, hy + 7.5, 1.3, 1.3, mk); L(hx - 13, hy + 12.5, hx + 13, hy + 12.5, 1.3, 1.3, mk);
      L(hx, hy + 7.5, hx, hy + 17, 1.2, 1.2, mk); L(hx - 10, hy + 17.5, hx + 10, hy + 17.5, 1.6, 1.6, mk);
      B(hx - 5, hy + 17, 10, 4, 2, RP('#e8e8e4'));                                                // chin cup
      ln(hx - 15, hy - 9, hx - 10, hy - 4, je[4]); ln(hx - 10, hy - 4, hx - 12, hy + 1, je[4]);   // a crack
      E(hx + 12, hy - 12, 2.6, 2, RP('#5cc23a'), 0);                                              // goo
    }
    // arms: [elbow, wrist, hand] as [x out from the middle, y from the shoulder line], hand = [x, y, kind, angle, size]
    const LBARMS = {
      swingF: [[44, 28], [40, 44], [40, 52, 'fist', 0, 1.3]],
      swingB: [[46, 26], [49, 42], [49, 49, 'fist', 0, 1.1], -0.2],
      grab: [[54, 10], [58, -4], [57, -11, 'claw', -PI / 2 + 0.45, 2.1]],
      fling: [[52, 20], [62, 26], [67, 28, 'claw', 0.3, 1.9]],
      cock: [[56, -4], [46, -24], [44, -30, 'open', -PI / 2, 1.8]],
      point: [[54, 8], [66, 4], [72, 3, 'open', 0.1, 1.8]],
      ground: [[30, 32], [26, 62], [25, 74, 'fist', 0, 1.35]],
      knee: [[48, 30], [30, 40], [26, 41, 'fist', 0, 1.15]],
      tkF: [[44, 24], [28, 34], [24, 38, 'fist', 0, 1.5]],
      tkB: [[48, 18], [52, 34], [52, 41, 'fist', 0, 1.0], -0.25],
    };
    function lbArm(cx, top, sd, name) {
      const { sk, je, wh, tp } = LB, A = LBARMS[name], sx = cx + sd * 36, sy = top + 8;
      const ex = cx + sd * A[0][0], ey = top + A[0][1], wx = cx + sd * A[1][0], wy = top + A[1][1], h = A[2];
      dim(A[3] || 0, () => {
        grp(() => { L(sx, sy, ex, ey, 9.6, 8.8, sk); L(ex, ey, wx, wy, 8.8, 8, sk); });
        const mx = sx + (ex - sx) * 0.6, my = sy + (ey - sy) * 0.6;
        grp(() => L(sx, sy, mx, my, 11.4, 10.8, je));                                             // the sleeve
        for (const t of [0.62, 0.78]) band(sx, sy, mx, my, t, 10, 0.9, wh[1]);
        for (const t of [0.8, 0.88]) band(ex, ey, wx, wy, t, 7.6, 1.1, tp[1]);                    // wrist tape
        const hx = cx + sd * h[0], hy = top + h[1];
        if (h[2] === 'fist') bigFist(hx, hy, h[4], sk, false);
        else at(hx, hy, h[4], () => hand(0, 0, sd > 0 ? h[3] : PI - h[3], 1, sk, h[2]));
      });
    }
    function dust(x, y, n) { for (let i = 0; i < n; i++) E(x + (i - (n - 1) / 2) * 7, y - (i & 1) * 3, 4 - (i & 1), 2.6, RP('#b8a890'), 0); }
    function lineback(f) {
      const cx = 70, w0 = f === 'walk0', w1 = f === 'walk1', atk = f === 'attack', hurt = f === 'hurt', th = f === 'throw';
      if (f === 'special') {                                                                      // the three-point stance
        const top = 66;
        for (const sd of [-1, 1]) lbLeg(sd, [cx + sd * 17, 110], [cx + sd * 37, 117], [cx + sd * 33, 137], false);
        lbTorso(cx, top, 38);
        lbPants(cx, 100);
        lbArm(cx, top, -1, 'knee'); lbArm(cx, top, 1, 'ground');
        lbPads(cx, top, 1.08);
        lbHelmet(cx, top + 2, { eyes: 'wide', mouth: 'grin' });
        dust(cx - 40, 146, 3); dust(cx + 40, 146, 3);
        return;
      }
      if (f === 'tackle') {                                                                       // charging, head down
        const top = 62;
        lbLeg(1, [cx + 15, 104], [cx + 19, 122], [cx + 19, 137], false);
        lbLeg(-1, [cx - 15, 104], [cx - 14, 113], [cx - 17, 127], false);
        lbTorso(cx, top, 36);
        lbPants(cx, 94);
        lbArm(cx, top, 1, 'tkB'); lbArm(cx, top, -1, 'tkF');
        lbPads(cx, top - 3, 1.12);
        lbHelmet(cx, top - 4, { down: true });
        dust(cx + 36, 146, 3);
        return;
      }
      const bob = w1 ? -2 : atk ? 2 : hurt ? -1 : 0, tilt = w0 ? -2 : w1 ? 2 : hurt ? 4 : th ? 3 : 0;
      const lift = w0 || th ? 1 : w1 ? -1 : 0, wide = atk ? 4 : hurt ? 2 : 0, top = 50 + bob;
      for (const sd of lift === -1 ? [-1, 1] : [1, -1]) {
        const up = lift === sd;
        lbLeg(sd, [cx + sd * 15, 100 + bob], up ? [cx + sd * 14, 117] : [cx + sd * (17 + wide), 121], up ? [cx + sd * 15, 132] : [cx + sd * (17 + wide), 137], up);
      }
      lbTorso(cx, top, 42);
      lbPants(cx, 90 + bob);
      const arms = atk ? ['grab', 'grab'] : hurt ? ['fling', 'fling'] : th ? ['point', 'cock'] : w0 ? ['swingB', 'swingF'] : ['swingF', 'swingB'];
      for (const sd of [-1, 1]) lbArm(cx, top, sd, arms[sd < 0 ? 0 : 1]);
      lbPads(cx, top);
      lbHelmet(cx + tilt, 28 + bob + (hurt ? -2 : 0) + (atk ? 1 : 0), { eyes: atk || th ? 'wide' : hurt ? 'squeeze' : 'glow', mouth: atk || th ? 'open' : hurt ? 'ow' : 'slack' });
      if (th) football(cx + 46, top - 38, 11, -0.5);
      if (hurt) splat(cx + 10, top + 16, 1.6);
    }
    function lbDead() {
      const { sk, je, wh, pa, cl, mk } = LB;
      puddle(88, 44, 74, 4.4);
      dim(-0.25, () => { grp(() => L(106, 28, 132, 26, 9, 8, pa)); grp(() => L(134, 26, 152, 27, 7, 6, je)); B(150, 15, 11, 18, 3, cl); });
      grp(() => L(106, 38, 134, 39, 9.5, 8.5, pa)); E(134, 38, 8, 7, pa); grp(() => L(138, 39, 158, 40, 7, 6, je)); B(156, 27, 12, 19, 3, cl);
      for (const t of [0.4, 0.6]) band(138, 39, 158, 40, t, 6, 0.9, wh[1]);
      B(44, 16, 66, 30, 10, je); number('99', 66, 24, 2, WHITE, je[4]);                            // the jersey and pads
      E(50, 16, 14, 8, je); E(50, 44, 14, 7, je);
      B(100, 20, 14, 24, 5, pa);
      E(26, 30, 18, 17, je); remap(je, wh, () => R(23.5, 12, 5, 12, 0));                          // the helmet, face turned to us
      B(16, 24, 20, 19, 5, sk);
      at(26, 31, 1.3, () => face(0, 0, sk, EYE_O, 'x', 'tongue'));
      for (const v of [36, 40]) L(14, v, 38, v, 1.2, 1.2, mk);
      L(26, 36, 26, 44, 1.1, 1.1, mk);
      grp(() => L(56, 42, 78, 47, 8, 7, sk)); bigFist(82, 46, 1.0, sk, false);
      football(166, 44, 9, 0.25);                                                                 // the ball rolled away
    }
    const lbPic = (f, w, h = 150) => pic(w, h, () => at((w - 140) / 2, 0, 1, () => lineback(f)));
    ZART.linebacker = { hw: BOSS_HW, frames: {
      walk0: lbPic('walk0', 150), walk1: lbPic('walk1', 150), attack: lbPic('attack', 160), hurt: lbPic('hurt', 166), special: lbPic('special', 150),
      tackle: lbPic('tackle', 150), throw: lbPic('throw', 168), dead: pic(180, 54, lbDead),
    } };
    ART.linebacker = ZART.linebacker;

    // ---- Walker skins -------------------------------------------------------------------------------------
    // Athlete: a generic team kit (teal jersey with a number 88, white shorts, tall striped socks, a headband).
    // The legs are drawn white (the shorts), then bare knees, shins and socks go over them (same leg geometry as
    // leg() in js/zombieart.js).
    const SOCK = RP('#f2f2ec'), TEAL = RP('#2aa0a8');
    const ATHLETE = {
      skin: '#8eae78', shirt: '#2aa0a8', pants: '#f2f2ec', shoes: '#f0f0ea', shoeTrim: '#2aa0a8', hair: '#3a2a1e', hairStyle: 'messy',
      sleeves: 'short', neck: 'v', neat: true, rips: true, wristband: true, eye: 'y',
      chest: X => {
        const { o, p, cx, top, sk, sho } = X, th = o.thin || 1, wide = p.wide || 0, up = o.stride || 3;
        number('88', cx - 3, top + 8, 1, WHITE);                                              // reads the same when the walker is mirrored
        for (const sd of [-1, 1]) {
          const lifted = p.lift === sd, hipx = cx + sd * 5 * th, hipy = 49 + X.bob;
          let kx = cx + sd * (5.5 + wide) * th, ky = 64, ax = cx + sd * (6 + wide) * th, ay = 78;
          if (lifted) { kx = cx + sd * 3.6 * th; ky = 62 - up * 0.6; ax = cx + sd * 4 * th; ay = 78 - up; }
          dim(lifted ? -0.3 : 0, () => {
            const mx = hipx + (kx - hipx) * 0.8, my = hipy + (ky - hipy) * 0.8;
            grp(() => { L(mx, my, kx, ky, 4, 3.9, sk); L(kx, ky, ax, ay, 3.9, 3.1, sk); });
            const s0x = kx + (ax - kx) * 0.3, s0y = ky + (ay - ky) * 0.3;
            grp(() => L(s0x, s0y, ax, ay - 0.5, 3.7, 3.3, SOCK));
            for (const t of [0.14, 0.32]) band(s0x, s0y, ax, ay, t, 3.2, 0.6, TEAL[2]);
            E(ax + sd * 0.4, ay + 2.4, 4.4 * th + 0.2, 2.4, sho); R(ax - 3 * th, ay + 3.5, 6 * th, 1, TEAL[2]);
          });
        }
      },
      afterHead: X => {                                                                           // a white headband
        const { hx, hy, sk } = X, hb = RP('#f2f2ec');
        remap(sk, hb, () => R(hx - 9, hy - 8, 18, 3, 0)); remap(RP('#3a2a1e'), hb, () => R(hx - 10, hy - 8, 20, 3, 0));
        R(hx - 2, hy - 7, 4, 1, TEAL[2]);
      },
    };
    // Janitor: blue-grey overalls over a tan work shirt, a cap, yellow rubber gloves, a ring of keys and a mop.
    const CAPG = RP('#3e5c3e'), MOPS = RP('#e2dccb'), WOOD = RP('#b88a4a');
    function mop(x0, y0, x1, y1, headUp) {                                                        // handle from (x0, y0) to the mop head at (x1, y1)
      L(x0, y0, x1, y1, 0.9, 0.9, WOOD);
      const dir = headUp ? -1 : 1;
      const y2 = y1 + dir * 6.5;                                                                   // the mop head: a flared tangle of strings
      P([x1 - 2.5, y1, x1 + 2.5, y1, x1 + 5, y2, x1 + 2.5, y2 - dir * 0.8, x1, y2 + dir * 0.4, x1 - 2.5, y2 - dir * 0.8, x1 - 5, y2], MOPS);
      for (const u of [-2.5, 0, 2.5]) ln(x1 + u * 0.4, y1 + dir * 1.5, x1 + u, y2 - dir * 1, MOPS[3]);
      B(x1 - 2.5, y1 - (headUp ? 1.5 : 1), 5, 2.5, 0.5, RP('#9aa0a8'));
    }
    const JANITOR = {
      skin: '#8ca878', shirt: '#c4b08a', pants: '#4e6e8e', overalls: true, shoes: '#4a3424', boots: true, gloves: '#e8cc3a',
      hair: '#7a7a72', hairStyle: 'messy', sleeves: 'long', neat: true, eye: 'y', stitches: true,
      chest: X => {                                                                               // a ring of keys on the hip
        const { cx, top } = X, kc = K('#c8ccd4');
        arc(cx + 9, top + 22, 1.8, 0, PI * 2, kc);
        R(cx + 8, top + 24, 1, 3, kc); R(cx + 10, top + 24, 1, 2, K('#d8b040')); R(cx + 11, top + 23, 1, 3, kc);
      },
      afterHead: X => {
        const { hx, hy, cx, top, p } = X;
        clip(hx - 12, hy - 18, hx + 12, hy - 4, () => E(hx, hy - 4, 9.4, 9, CAPG));                  // a cap
        R(hx - 9, hy - 6, 18, 1, CAPG[4]);
        P([hx - 9, hy - 5.5, hx + 9, hy - 5.5, hx + 11, hy - 2.5, hx - 7, hy - 2.5], RP('#2e462e'));   // its peak
        D(hx, hy - 12, CAPG[0]);
        if (p.f === 'walk0') mop(cx + 20, top - 1, cx + 21.5, 77);                                 // the mop (the hand goes over it)
        else if (p.f === 'walk1') mop(cx + 17, top + 11, cx + 18.5, 77);
        else if (p.f === 'attack') mop(cx + 21, top + 14, cx + 27, top - 18, true);
      },
    };
    ZART.walker_athlete = { hw: 0.72, frames: humanFrames(ATHLETE) };
    ZART.walker_janitor = { hw: 0.72, frames: humanFrames(JANITOR) };

    // ---- The new shots and the slop puddle (SPR, made by js/texart.js, holds every sprite) -------------------------
    if (typeof SPR !== 'undefined') {
      SPR.slop = pic(28, 26, () => {
        E(14, 13, 11, 9.5, SLOP); E(6, 20, 2.4, 3.2, SLOP); E(21, 21, 2, 2.8, SLOP); E(9, 5, 2.4, 2, SLOP);
        lumps(13, 12, 1.4); E(18, 9, 1.8, 1.6, MEAT, 0); R(8, 8, 3, 1, SLOPL); D(7, 9, SLOPL);
      }, true);
      SPR.football = pic(36, 24, () => football(18, 12, 15, -0.32), true);
      [[21, 5, 1], [17, 4, 0.85], [11, 3, 0.7]].forEach(([rx, ry, s], i) => {
        SPR['ba_slop_pud' + i] = pic(48, 14, () => {
          dim(-0.1, () => E(24, 8, rx, ry, SLOP)); E(24 - rx - 2, 9, 2 * s, 1.2, SLOP); E(24 + rx + 1.5, 8, 1.8 * s, 1.1, SLOP);
          lumps(22, 8, 0.8 * s); R(24 - rx * 0.5, 6, 4, 1, SLOPL);
        });
      });
    }
  });

  // ============================================================================================================
  // Stats, heads, shots
  // ============================================================================================================
  Object.assign(ZTYPES, {
    captain: { hp: 1200, speed: 0.95, dmg: 18, r: 0.52, coins: 160, voice: 'boss', boss: true, shield: 450, name: 'THE RIOT CAPTAIN',
      hint: 'HIS SHIELD STOPS BULLETS: AIM AT HIS HEAD OR THROW GRENADES. WHEN HE BANGS IT, STEP ASIDE: HE CHARGES' },
    lunchlady: { hp: 1600, speed: 0.8, dmg: 16, r: 0.55, coins: 170, voice: 'boss', boss: true, name: 'THE LUNCH LADY',
      hint: 'WHEN SHE RAISES HER LADLE, STEP SIDEWAYS: THE SLOP LANDS WHERE YOU WERE. KEEP OUT OF THE PUDDLES' },
    linebacker: { hp: 2000, speed: 1.0, dmg: 22, r: 0.58, coins: 190, voice: 'roadhulk', boss: true, name: 'THE LINEBACKER',
      hint: 'WHEN HE CROUCHES DOWN HE CHARGES: STEP OUT OF THE WAY, THEN SHOOT HIM WHILE HE IS DIZZY' },
  });
  // [empty rows above the head, the neck] as parts of the picture's height, measured on each walk0 picture
  Object.assign(HEADS, { captain: [0.035, 0.31], lunchlady: [0.015, 0.32], linebacker: [0.06, 0.33] });

  // A blob of slop: on you = a splat; on the floor = a puddle that stings for a moment (its thrower keeps the list;
  // shots only carry the thrower's id, so they stay plain data).
  const SLOP_COLS = [0xff5abcc4, 0xff3ab85c, 0xff2a8af0, 0xffb4f0f4];   // 0xAABBGGRR: slop, peas, carrots, light
  function slopSplash(x, y, z, n) { for (let k = 0; k < n; k++) addPart(x, y, z, rand(-1.4, 1.4), rand(-1.4, 1.4), rand(0.3, 1.6), rand(0.03, 0.06), pick(SLOP_COLS), 0.8); }
  Object.assign(ENEMY_SHOTS, {
    slop: { size: 0.22, bright: true, spin: true,
      hit: (s, p) => { slopSplash(p.x, p.y, 0.45, 10); Sound.play('slime', s); flashScreen('#c4bc5a', 0.35); },
      wall: s => {
        Sound.play('slime', s);
        slopSplash(s.x - s.vx * 0.02, s.y - s.vy * 0.02, Math.max(0.05, s.z), 8);
        const by = s.z < 0.1 && G.level ? G.zombies.find(q => q.id === s.by && q.state !== 'dead') : null;
        if (by && by.baPud) {
          by.baPud.push({ x: s.x, y: s.y, t: PUDDLE_TIME });
          G.fx.push({ x: s.x, y: s.y, z: 0, pic: 'ba_slop_pud', anim: 3, life: PUDDLE_TIME, t: 0, size: 0.2 });
        }
      } },
    football: { size: 0.2, bright: true, spin: true,
      hit: (s, p) => { Sound.play('bonk', s); const v = Math.hypot(s.vx, s.vy) || 1; p.kx += s.vx / v * 3.5; p.ky += s.vy / v * 3.5; },
      wall: s => { Sound.play('bonk', s); for (let k = 0; k < 5; k++) addPart(s.x, s.y, Math.max(0.05, s.z), rand(-1, 1), rand(-1, 1), rand(0.4, 1.2), 0.04, pick([0xff6a8aa8, 0xff506c84]), 0.7); } },
  });

  // ============================================================================================================
  // How they fight (BOSS_AI[type] = (z, p, d, dt, mad) => true when it did its own moving this frame)
  // ============================================================================================================
  // pose(z, name, secs): show that picture as the special frame (for secs seconds)
  function artBase(z) { return z.type === 'captain' && z.shield <= 0 && ART.captain_ns ? ART.captain_ns : ART[z.type] || null; }
  function pose(z, name, secs) {
    const b = artBase(z);
    if (b && b.frames[name]) {
      let v = VARS.get(b); if (!v) VARS.set(b, v = {});
      z.art = v[name] || (v[name] = { hw: b.hw, frames: Object.assign({}, b.frames, { special: b.frames[name] }) });
    }
    z.baPose = name;
    if (secs) z.spec = secs;
  }
  const turnTo = (z, p) => { z.a = Math.atan2(p.y - z.y, p.x - z.x); };
  // the charge itself: chargeAI moves it, hits you and stops it at a wall (C = [-, -, speed, time])
  function charging(z, p, d, dt, C, rest, wallMsg) {
    chargeAI(z, p, d, dt, C);
    if (z.charging > 0) { z.spec = 0.1; return; }
    if (z.stun > 0) {                                                       // hit a wall: dizzy (the hurt picture and stars)
      z.spec = 0; z.atkT = 0; z.hurtT = z.stun;
      for (let k = 0; k < 10; k++) { const a = k / 10 * PI * 2; addPart(z.x + Math.cos(a) * 0.3, z.y + Math.sin(a) * 0.3, 0.9, -Math.sin(a) * 0.9, Math.cos(a) * 0.9, 0.25, 0.05, 0xff3ae8ff, 0.03, true); }
      if (!z.baTold) { z.baTold = true; toast(wallMsg, '#ffd23a'); }
    } else { z.baRest = rest; z.spec = 0; }                                 // out of breath for a moment
  }
  function startCharge(z, C) {
    const p = nearestPlayer(z.x, z.y);   // (no charge at someone up on a ledge: 1.0)
    if (p && (Math.abs((p.gz || 0) - (z.gz || 0)) > STEP || !straightOk(z, p))) { z.spec = 0; return; }
    z.charging = C[3]; z.chargeA = z.a; z.chargeHit = null; Sound.play('stomp', z); Sound.zombie(z, 'screech'); }

  // ---- THE RIOT CAPTAIN ----
  const CAP_CH = [0, 0, 5.2, 1.25], CAP_CH_MAD = [0, 0, 5.8, 1.25];
  function bang(z) {                                                        // baton on the shield: CLANG (the charge is coming)
    if (z.shield > 0) { Sound.play('clang', z); sparks(z.x + Math.cos(z.a) * 0.62, z.y + Math.sin(z.a) * 0.62, 0.6, 5); }
    else Sound.zombie(z, 'screech');
  }
  function callCops(z, n) {
    const before = G.zombies.length;
    summon(z, 'walker', n);                                                 // summon() adds them to the kill goal
    for (let i = before; i < G.zombies.length; i++) {
      const m = G.zombies[i];
      if (m.type === 'walker') { m.skin = 'cop'; m.art = zombieArt('walker', 'cop'); m.baBy = z.id; }
    }
    toast('THE RIOT CAPTAIN CALLS FOR BACKUP!', '#ff5a5a');
  }
  BOSS_AI.captain = (z, p, d, dt, mad) => {
    if (z.shield <= 0 && !z.baNs) { z.baNs = true; pose(z, z.baPose || 'special'); }   // the shield is smashed
    const C = mad ? CAP_CH_MAD : CAP_CH;
    if (z.charging > 0) { charging(z, p, d, dt, C, mad ? 0.75 : 1.0, 'HE HIT THE WALL! SHOOT HIM NOW!'); return true; }
    if (z.baRest > 0) { z.baRest -= dt; return true; }                      // out of breath, facing the way he ran: his back is open
    if (z.baWind > 0) {                                                     // crouched behind the shield
      const was = z.baWind; z.baWind -= dt; z.spec = 0.1;
      if (z.baWind > 0.25) turnTo(z, p);                                    // aims, then holds still for the last moment
      if (was > 0.5 && z.baWind <= 0.5) bang(z);
      if (z.baWind <= 0) startCharge(z, C);
      return true;
    }
    if (z.baCall > 0) {                                                     // on the radio
      z.baCall -= dt; z.spec = 0.1;
      if (z.baCall <= 0) callCops(z, mad ? 4 : 3);
      return true;
    }
    if (z.sees && z.timer <= 0 && d > 2.6 && d < 9.5) {
      z.timer = (mad ? 5.2 : 6.5) * rand(0.85, 1.15); z.baWind = mad ? 0.8 : 1.0;
      pose(z, 'special', 0.1); turnTo(z, p);
      Sound.play('windup', z); bang(z);
      return true;
    }
    if (z.sees && z.timer2 <= 0) {
      z.timer2 = (mad ? 11 : 15) * rand(0.9, 1.1);
      const cops = G.zombies.filter(m => m.baBy === z.id && m.state !== 'dead').length;
      if (cops < 5) { z.baCall = 1.1; pose(z, 'call', 0.1); Sound.play('radio', z); return true; }
    }
    return false;
  };

  // ---- THE LUNCH LADY ----
  // A lob that lands just past (tx, ty): it rises to 0.88 (under any ceiling) and takes longer the further it goes.
  function lob(z, p, tx, ty, dmg) {
    const s = enemyShot(z, p, 'slop', dmg, 4, 0, 0);
    const a = Math.atan2(ty - z.y, tx - z.x), r0 = z.T.r + 0.1;
    s.x = z.x + Math.cos(a) * r0; s.y = z.y + Math.sin(a) * r0; s.z = 0.62;
    const dist = Math.hypot(tx - s.x, ty - s.y) + 0.6, T = 0.5 + dist * 0.1, up = 0.88 - s.z;
    const u = (Math.sqrt(2 * up) + Math.sqrt(2 * up + 2 * s.z)) / T;
    s.vx = Math.cos(a) * dist / T; s.vy = Math.sin(a) * dist / T; s.grav = u * u; s.vz = Math.sqrt(2 * up) * u;
    s.r = 0.2; s.life = T + 0.6; s.by = z.id;
  }
  function puddles(z, dt) {
    const list = z.baPud || (z.baPud = []);
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i]; q.t -= dt;
      if (q.t <= 0) { list.splice(i, 1); continue; }
      for (const p of G.players) {
        if (p.dead || Math.hypot(p.x - q.x, p.y - q.y) > PUDDLE_R + p.r * 0.5) continue;
        p.baSlop = (p.baSlop || 0) + dt;
        if (p.baSlop >= 0.5) { p.baSlop = 0; hurtPlayer(p, 3 * diff().dmg, q); slopSplash(p.x, p.y, 0.05, 3); }
      }
    }
  }
  BOSS_AI.lunchlady = (z, p, d, dt, mad) => {
    puddles(z, dt);
    if (z.baWind > 0) {                                                     // the ladle is up
      z.baWind -= dt; z.spec = 0.1; turnTo(z, p);
      if (z.baWind <= 0) {
        z.spec = 0; z.atkT = 0.4;
        z.baThrows = (z.baThrows || 0) + 1;
        const three = z.baThrows % (mad ? 2 : 3) === 0, D = diff(), a = Math.atan2(p.y - z.y, p.x - z.x), nx = -Math.sin(a), ny = Math.cos(a);
        if (three) for (let k = -1; k <= 1; k++) lob(z, p, p.x + nx * k * 1.6, p.y + ny * k * 1.6, 8 * D.dmg);
        else lob(z, p, p.x, p.y, 11 * D.dmg);
        Sound.play('toss', z);
      }
      return true;
    }
    if (z.sees && z.timer <= 0 && d > 2.2 && d < 12) {
      z.timer = (mad ? 2.5 : 3.3) * rand(0.85, 1.15); z.baWind = mad ? 0.65 : 0.8; z.spec = 0.1; turnTo(z, p);
      Sound.play('windup', z);
      return true;
    }
    return false;
  };

  // ---- THE LINEBACKER ----
  const LB_CH = [0, 0, 6.5, 1.6], LB_CH_MAD = [0, 0, 7.2, 1.6];
  BOSS_AI.linebacker = (z, p, d, dt, mad) => {
    const C = mad ? LB_CH_MAD : LB_CH;
    if (z.charging > 0) { charging(z, p, d, dt, C, 0.7, 'HE HIT THE WALL! HE IS DIZZY: SHOOT!'); if (z.charging <= 0) z.timer2 = Math.max(z.timer2, 1.2); return true; }
    if (z.baRest > 0) { z.baRest -= dt; return true; }
    if (z.baWind > 0) {                                                     // the three-point stance
      const was = z.baWind; z.baWind -= dt; z.spec = 0.1;
      if (z.baWind > 0.25) turnTo(z, p);
      if (was > 0.5 && z.baWind <= 0.5) Sound.play('land', z);              // pawing the ground
      if (z.baWind <= 0) { pose(z, 'tackle', 0.1); Sound.play('whistle', z); startCharge(z, C); }
      return true;
    }
    if (z.baThrow > 0) {                                                    // arm cocked back with the ball
      z.baThrow -= dt; z.spec = 0.1; turnTo(z, p);
      if (z.baThrow <= 0) {
        z.spec = 0;
        const sp = mad ? 7 : 6.5, s = enemyShot(z, p, 'football', 12 * diff().dmg, sp, 0, 0.1);
        const T = Math.max(0.3, Math.hypot(p.x - s.x, p.y - s.y) / sp);
        const up = Math.min(0.5, 0.75 / T), z0 = (z.gz || 0) + 0.7;   // a little arc, to 0.7 above where you stand (up in the stands too)
        s.z = z0; s.vz = up + ((p.gz || 0) + 0.7 - z0) / T; s.grav = 2 * up / T; s.r = 0.17;
        Sound.play('toss', z);
      }
      return true;
    }
    if (z.sees && z.timer <= 0 && d > 3.5 && d < 13) {
      z.timer = (mad ? 5 : 6.5) * rand(0.85, 1.15); z.baWind = mad ? 0.85 : 1.05;
      pose(z, 'special', 0.1); turnTo(z, p);
      Sound.play('windup', z); Sound.zombie(z, 'screech');
      return true;
    }
    if (z.sees && z.timer2 <= 0 && d > 3 && d < 15) {
      z.timer2 = (mad ? 2.1 : 2.8) * rand(0.85, 1.15); z.baThrow = 0.6;
      pose(z, 'throw', 0.1); turnTo(z, p);
      Sound.play('windup', z);
      return true;
    }
    return false;
  };
})();
