'use strict';
// Jacob's Zombie Outbreak: your friends in a Wi-Fi game, as billboard sprites in the 3D view, all drawn in code.
//   PLAYER_LOOKS[id]           the four looks, Part 1's colours (js/player.js LOOKS in Jacob's Zombie Survival):
//                              P1 red-orange shirt, P2 green with a blue cap, P3 orange with a ponytail, P4 purple
//                              with a dark cap. tag / tagCol = the name tag and its colour (for the HUD).
//   playerSprite(p, vx, vy) -> { pic, flip, scale, view, frame }  (null until makeZombieArt() has run)
//      p  = { id 0..3, x, y, a (where they face, radians: 0 = +x, angles grow towards +y), walkT, moving, flash,
//             swing, dead, weapon }, seen from a viewer at (vx, vy). Draw pic at (p.x, p.y, z 0), mirrored when flip,
//             with scale world units per pixel (pic.w * scale wide, pic.h * scale tall, feet on the bottom row).
//      view  = 'front' (they face you), 'frontdiag', 'side', 'backdiag', 'back' (the art faces right; flip = left).
//      frame = 'stand', 'walk0', 'walk1', 'shoot' (p.flash > 0: a glowing muzzle flash; with a melee weapon,
//              p.swing 0.15..0.8 (js/weapons.js) or p.flash > 0 shows the swing / punch), 'down' (p.dead: knocked
//              out on the floor, with glowing dizzy stars).
//      walkT = radians of the walk cycle, like the player's own p.bob (2 PI = one stride of two steps): while
//              p.moving the frames run walk0, stand, walk1, stand, a quarter of the cycle each.
//   playerSprite.warm(id, weapon)  draws all 21 pictures of that look with that weapon now (about 20-35 ms);
//              otherwise each picture is drawn the first time it is needed (1-2 ms) and kept.
//   playerSprite.pic(id, weapon, view, frame)  one Pic (view: a name or 0..4; frame 'down' ignores view).
// The figures are drawn with js/zombieart.js's own painter (shaded ramps, outlines, the same light), so they sit in
// the same world as the zombies: a survivor kid in a T-shirt with a stripe, jeans, sneakers and a backpack, the gun
// held forward. Each picture is a small 3D pose (points on the body, then a view angle) painted far to near.
// Only PLAYER_LOOKS and playerSprite are top-level names: everything else is inside.

const PLAYER_LOOKS = [
  { tag: 'P1', tagCol: '#ff7a59', shirt: '#e0533d', stripe: '#ffffff', jeans: '#3b5b92', hair: '#5a3a1e', hairStyle: 'messy',
    skin: '#f1c27d', shoe: '#ffffff', cap: null, pack: '#46566e' },
  { tag: 'P2', tagCol: '#5ab0ff', shirt: '#2fa37a', stripe: '#ffd23f', jeans: '#4a4a5e', hair: '#1f1a17', hairStyle: 'short',
    skin: '#c68d5a', shoe: '#ffd23f', cap: '#3a6fd8', pack: '#7a5a36' },
  { tag: 'P3', tagCol: '#ffd23f', shirt: '#f2a93b', stripe: '#3a2a20', jeans: '#2f3f5f', hair: '#c9772f', hairStyle: 'ponytail',
    skin: '#f6d2a8', shoe: '#e8413a', cap: null, pack: '#5a6a3a' },
  { tag: 'P4', tagCol: '#c78bff', shirt: '#8a5ad8', stripe: '#7CFC4A', jeans: '#3a3a3a', hair: '#e8e0d0', hairStyle: 'short',
    skin: '#8d5a3a', shoe: '#ffffff', cap: '#2a2a2a', pack: '#4a4450' },
];

function playerSprite(p, vx, vy) { return playerSprite.get(p, vx, vy); }

(function () {
  let KIT = null, GLOWSET = null;                   // KIT = js/zombieart.js's painter, handed over by makeZombieArt()
  const CACHE = new Map();
  if (typeof ZART_EXTRA !== 'undefined') ZART_EXTRA.push(kit => { KIT = kit; CACHE.clear(); GLOWSET = null; });

  const PI = Math.PI, HW = 0.72, REF_H = 84, SCALE = HW / REF_H;   // walker-sized: 84 pixels = 0.72 world units
  const VIEWS = ['front', 'frontdiag', 'side', 'backdiag', 'back'];
  const PSI = [0, PI / 4, PI / 2, PI * 3 / 4, PI];  // how far they are turned from facing you (towards your right)
  const FRAMES = ['stand', 'walk0', 'walk1', 'shoot'];
  const WALK = ['walk0', 'stand', 'walk1', 'stand'];
  const CW = 150, CX = 75, CH = 100, GY = 95;      // drawing canvas: body axis at x CX, the floor (u = 0) at y GY
  const LX = -0.36, LY = -0.74, LZ = 0.57;          // the light (as in js/zombieart.js): from above, a little left

  // ---- Colours ---------------------------------------------------------------------------------------------
  const COL = {
    dark: '#2c3038', dark2: '#1e2126', steel: '#4c5664', steel2: '#6c7684', chrome: '#a9b0b9', poly: '#33373f',
    wood: '#9a6232', walnut: '#6e4226', ash: '#dcc08a', olive: '#56693a', oliveD: '#3f4e26', red: '#c4281e',
    orange: '#ee6a1a', white: '#c8ced8', blade: '#c4ccd4', tape: '#2a2a30', brown: '#5a3a20', gold: '#d8a030',
    eye: '#1d1d24', mouth: '#8a3a2c', belt: '#3a2a20', buckle: '#c8b060', bore: '#0c0c10', streak: '#e2eaf2',
    tie: '#e8413a', glint: '#f2f2ee',
  };
  // Glowing colours (a channel above 249: no light, no fog). They're painted flat and never toned down.
  const GL = {
    core: '#fffde8', yel: '#ffe25a', org: '#ffa22e', ember: '#ff5a1e',
    fl0: '#fff4b0', fl1: '#ffc844', fl2: '#ff8a24', fl3: '#ff4a16',
    pk0: '#fff0f6', pk1: '#ff8fb4', pk2: '#ff2a63',
    gr0: '#ecffe8', gr1: '#9cffa0', gr2: '#62ff6c',
    blue: '#5ab0ff', fr0: '#fff0e0', fr1: '#ff9a6a', fr2: '#ff4a3a',
  };
  const K = h => KIT.K(h), RP = h => KIT.RP(h);
  const ramp = name => RP(own(COL, name) ? COL[name] : name);
  const glowK = name => K(GL[name]);
  function glowSet() {
    if (GLOWSET) return GLOWSET;
    GLOWSET = new Set(Object.keys(GL).map(glowK));
    for (const L of PLAYER_LOOKS) GLOWSET.add(K(L.tagCol));   // the patch on the backpack glows in your colour
    return GLOWSET;
  }

  // ---- What each weapon looks like, and how it's held -------------------------------------------------------
  // parts: capsules [along, up, along, up, radius, radius, colour, sideways, outline] in the weapon's own frame
  // (along = from the grip towards the muzzle). A GL colour = a flat glowing part. muzzle/tip/rear = [along, up].
  // fx: flash, flare, flame, laser, rocket (+ a backblast at rear), swing, saber, punch. size = the flash's size.
  const GEAR = table({
    knuckles: { hold: 'fists', parts: [], fx: 'punch', brass: true },
    machete: { hold: 'blade', parts: [[-3, 0, 1.2, 0, 1.05, 1.05, 'tape'], [1.2, 0, 1.8, 0, 1.9, 1.9, 'dark'], [1.8, 0.2, 15, 1.1, 1.6, 1.0, 'blade']], tip: [15.3, 1.1], fx: 'swing' },
    bat: { hold: 'club', parts: [[-2, 0, 3.5, 0, 0.95, 1, 'tape'], [3.5, 0, 20, 0, 1.15, 2.1, 'ash']], tip: [20.5, 0], fx: 'swing' },
    axe: { hold: 'club', parts: [[-2, 0, 17.5, 0, 1, 1.05, 'wood'], [15, 0.4, 15, 4.4, 2.4, 1.7, 'red'], [15, 5, 15, 5.1, 2.4, 2.4, 'blade']], tip: [17.5, 3], fx: 'swing' },
    saber: { hold: 'blade', parts: [[-3, 0, 2, 0, 1.2, 1.2, 'chrome'], [2, 0, 22, 0, 1.35, 1.15, 'gr1', 0, 'gr2'], [2.6, 0, 21.4, 0, 0.45, 0.45, 'gr0']], tip: [22, 0], fx: 'saber' },
    pistol: { hold: 'pistol', parts: [[-1.2, 1.6, 5.2, 1.6, 1.35, 1.25, 'dark'], [0.2, 0.6, -0.8, -2.6, 1.15, 1.05, 'dark2']], muzzle: [5.6, 1.6], bore: 0.7, fx: 'flash', size: 0.75 },
    magnum: { hold: 'pistol', parts: [[-1.2, 1.7, 8.5, 1.7, 1.2, 1.0, 'chrome'], [0.6, 1.4, 2.8, 1.4, 1.9, 1.9, 'steel2'], [0.2, 0.6, -1, -2.7, 1.2, 1.1, 'brown']], muzzle: [8.9, 1.7], bore: 0.7, fx: 'flash', size: 1 },
    flaregun: { hold: 'pistol', parts: [[-1, 1.7, 4.8, 1.7, 1.6, 1.9, 'orange'], [0.2, 0.6, -0.8, -2.6, 1.2, 1.1, 'orange']], muzzle: [5.2, 1.7], bore: 1.2, fx: 'flare', size: 0.95 },
    shotgun: { hold: 'long', parts: [[-9, -0.8, -2, 0.6, 1.9, 1.6, 'wood'], [-2.5, 1, 3.5, 1, 1.9, 1.9, 'steel'], [3.5, 1.7, 16.5, 1.7, 1.05, 1.05, 'steel'], [6, 0.1, 11.5, 0.1, 1.5, 1.5, 'wood']], muzzle: [16.8, 1.7], bore: 0.9, fx: 'flash', size: 1.25 },
    autoshotgun: { hold: 'long', parts: [[-9, -0.6, -2, 0.6, 1.9, 1.7, 'poly'], [-2.5, 1, 4.5, 1, 2.3, 2.3, 'poly'], [4.5, 1.5, 15.5, 1.5, 1.3, 1.2, 'steel'], [0.8, -0.6, 1.4, -4.6, 2.3, 2.2, 'dark']], muzzle: [15.8, 1.5], bore: 0.9, fx: 'flash', size: 1.3 },
    smg: { hold: 'long', parts: [[-7, 0.8, -3, 1.1, 1.1, 1.1, 'poly'], [-3, 1.1, 5, 1.1, 1.9, 1.9, 'dark'], [5, 1.4, 10.5, 1.4, 0.95, 0.9, 'steel'], [1.4, 0, 2, -6, 1.15, 1.05, 'dark']], muzzle: [10.8, 1.4], bore: 0.6, fx: 'flash', size: 0.9 },
    rifle: { hold: 'long', parts: [[-9, -0.6, -2, 0.8, 1.9, 1.6, 'walnut'], [-2.5, 1, 5, 1, 1.9, 1.9, 'dark'], [5, 1.2, 12, 1.2, 1.6, 1.5, 'walnut'], [12, 1.3, 19, 1.3, 0.85, 0.85, 'dark'], [1.5, -0.2, 2.6, -5.4, 1.3, 1.2, 'dark'], [-0.5, 3.7, 4.5, 3.7, 1.15, 1.15, 'dark2']], muzzle: [19.3, 1.3], bore: 0.6, fx: 'flash', size: 1.05 },
    minigun: { hold: 'hip', parts: [[-5, 1, 4, 1, 3.6, 3.6, 'steel'], [-3, -1, 1, -1, 2.8, 2.8, 'olive', -3.4], [4, 2.4, 19, 2.4, 0.95, 0.95, 'steel2'], [4, 0.4, 19, 0.4, 0.95, 0.95, 'steel2', 1.2], [4, 0.4, 19, 0.4, 0.95, 0.95, 'steel2', -1.2], [14, 1.1, 15.4, 1.1, 2.7, 2.7, 'dark'], [0, 4.6, 3.5, 4.6, 0.9, 0.9, 'dark']], muzzle: [19.4, 1.1], bore: 1.4, fx: 'flash', size: 1.3 },
    flamer: { hold: 'hip', tanks: true, parts: [[-4, 1, 6, 1, 2.4, 2.3, 'red'], [6, 1.5, 15, 1.5, 1.25, 1.0, 'steel'], [-1, -0.5, -1.3, -4.2, 1.15, 1.1, 'dark'], [10, -0.2, 11, -0.2, 1.6, 1.6, 'dark']], muzzle: [15.4, 1.5], pilot: [15.6, 0.4], bore: 0.8, fx: 'flame' },
    rocket: { hold: 'shoulder', parts: [[-13, 0, 13, 0, 3, 3, 'olive'], [10.6, 0, 13, 0, 3.4, 3.4, 'oliveD'], [-13, 0, -10.6, 0, 3.4, 3.4, 'oliveD'], [1, -3.2, 1, -5.6, 1.2, 1.1, 'dark'], [2, 3.3, 5, 3.3, 1.1, 1.1, 'dark']], muzzle: [13.3, 0], rear: [-13.4, 0], bore: 2.3, fx: 'rocket', size: 1.15 },
    laser: { hold: 'hip', parts: [[-4, 1, 8, 1, 3.1, 2.8, 'white'], [0.4, 1, 1.4, 1, 3.4, 3.4, 'pk1', 0, 'pk2'], [3.4, 1, 4.4, 1, 3.3, 3.3, 'pk1', 0, 'pk2'], [8, 1, 13, 1, 1.8, 1.3, 'dark'], [13, 1, 13.6, 1, 1.15, 1.15, 'pk0', 0, 'pk2']], muzzle: [13.8, 1], bore: 0, fx: 'laser', size: 1 },
  });
  const gearOf = id => (own(GEAR, id) ? id : 'pistol');

  // Body points are [forward, right, up] (up from the floor; 84 = a walker's height). Shoulders at right +-10.4, up 56.5.
  // O = the grip, dir = where the weapon points (or yaw: turned that much towards their left), R/L = right and
  // left hand, RE/LE = elbows, Lalong = the left hand that far up the handle. hit = the swing / punch frame.
  const HOLD = {
    long: { O: [7, 4, 47.5], yaw: -0.16, R: [7.6, 4.9, 46], RE: [0.5, 12.2, 45], L: [15.5, 2.6, 46.2], LE: [8, -6, 46.5] },
    pistol: { O: [12.5, 1, 50.5], yaw: -0.04, R: [12.2, 1.9, 49.2], RE: [5, 9.8, 50], L: [12.6, -0.5, 48.8], LE: [5, -8.8, 49.5] },
    hip: { O: [4, 5, 43], yaw: -0.1, R: [3, 7.9, 42], RE: [-2.5, 12.8, 45.5], L: [11, 3.4, 47.8], LE: [4.5, -6.2, 48] },
    shoulder: { O: [1, 7.6, 61.8], yaw: 0, R: [3, 7.9, 57], RE: [-2, 13, 49], L: [9, 6.2, 58], LE: [5, -3.5, 50] },
    blade: { O: [9, 8.5, 48], dir: [0.55, 0, 0.83], R: [9, 8.5, 48], RE: [2, 12.8, 46], L: [8.5, -4.2, 52.5], LE: [2, -11, 46], fist: 'L',
      hit: { O: [15, 3, 49], dir: [0.82, -0.12, -0.56], R: [15, 3, 49], RE: [7, 9.8, 52], L: [6, -7.5, 46], LE: [1, -12, 47], fist: 'L' } },
    club: { O: [5, 7.5, 50], dir: [-0.6, 0.32, 0.73], R: [5, 7.5, 50], RE: [-1, 12.8, 45], Lalong: 3.8, LE: [3, -5, 47],
      hit: { O: [12, 2, 51], dir: [0.86, -0.5, 0.08], R: [12, 2, 51], RE: [5, 10, 50], Lalong: 3.8, LE: [6, -6, 50] } },
    fists: { R: [9, 4.5, 58.5], RE: [2, 10.8, 47], L: [8, -4.5, 59.5], LE: [2, -10.8, 47], fist: 'RL',
      hit: { R: [18, 1.5, 57.5], RE: [9, 7.5, 54], L: [7, -4.5, 59], LE: [2, -10.8, 47], fist: 'RL' } },
  };

  // ---- small vector helpers (body space) ----
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  // ---- The head: an egg shape painted pixel by pixel, so the hairline, cap and face turn with the view -------
  const HA = 8.6, HB = 9.9;                         // head radii: across, up
  // hair covers a point of the head (unit direction: nf forward, nr right, nu up) when nu > hairLine
  function hairLine(style, nf, nr) {
    const spikes = nf > 0.45 ? 0.12 * (0.5 + 0.5 * Math.sin(Math.atan2(nr, nf) * 11)) * (nf - 0.45) / 0.55 : 0;
    if (style === 'ponytail') return nf > 0.3 ? -0.05 + 0.6 * (nf - 0.3) / 0.7 * 0.75 : nf > -0.2 ? -0.05 - (0.3 - nf) * 0.5 : -0.3 + 0.45 * (nf + 0.2);
    // the forehead (nf 1), above the ear (nf 0..0.3), the hair behind the ear coming down to the nape (nf -1)
    const base = nf > 0.3 ? 0.26 + 0.16 * (nf - 0.3) / 0.7 : nf > -0.05 ? 0.26 : nf > -0.3 ? 0.26 - (-0.05 - nf) * 1.8 : -0.19 + 0.6 * (nf + 0.3);
    const nape = nf < -0.1 ? 0.09 * Math.sin(Math.atan2(nr, nf) * 13) : 0;                        // a ragged edge at the back
    return style === 'messy' ? base - spikes + nape : Math.max(base + 0.04, -0.5) + nape;
  }
  // H = { lk, cx, cy, S, C, rot (lying down: the top of the head to the left), ko (eyes shut) }
  function drawHead(H) {
    const { lk, cx, cy, S, C, rot } = H;
    const loc = rot ? (dx, dy) => [-dy, dx] : (dx, dy) => [dx, dy];      // screen offset -> upright head offset
    const scr = rot ? (lx, ly) => [ly, -lx] : (lx, ly) => [lx, ly];      // and back
    const sk = RP(lk.skin), hr = RP(lk.hair), box = HB + 3;
    function region(ax, bx, test, paint, strands) {
      KIT.shape(cx - box, cy - box, cx + box, cy + box, (x, y) => {
        const [lx, ly] = loc(x - cx, y - cy), u = lx / ax, v = ly / bx, d = u * u + v * v;
        if (d > 1) return NaN;
        const z = Math.sqrt(1 - d), nf = u * S + z * C, nr = -u * C + z * S, nu = -v;
        if (test && !test(nf, nr, nu)) return NaN;
        const [sx, sy] = scr(u, v);
        return sx * LX + sy * LY + z * LZ + (strands ? strands * Math.sin(Math.atan2(nr, nf) * 10 + nu * 2.5) : 0);
      }, paint);
    }
    // a point on the head's surface in the direction (nf, nr, nu); k > 1 = that much outside it
    function fp(nf, nr, nu, k = 1) {
      const l = Math.hypot(nf, nr, nu); nf /= l; nr /= l; nu /= l;
      const [dx, dy] = scr((nf * S - nr * C) * HA * k, -nu * HB * k);
      return { x: cx + dx, y: cy + dy, face: nf * C + nr * S };
    }
    // a little mark w x h (in the upright head), turned with it
    const mark = (pt, w, h, col) => (rot ? KIT.R(pt.x - h / 2, pt.y - w / 2, h, w, col) : KIT.R(pt.x - w / 2, pt.y - h / 2, w, h, col));
    // a ponytail: behind the head from the front, over it from the back
    function ponytail() {
      const pts = [[-7.6, 4.5], [-10.6, -1.5], [-10.2, -8]].map(([f, u]) => { const [dx, dy] = scr(f * S, -u); return [cx + dx, cy + dy]; });
      KIT.grp(() => { KIT.L(pts[0][0], pts[0][1], pts[1][0], pts[1][1], 3, 2.6, hr); KIT.L(pts[1][0], pts[1][1], pts[2][0], pts[2][1], 2.6, 1.4, hr); });
      KIT.E(pts[0][0], pts[0][1], 1.8, 1.8, ramp('tie'));
    }
    const ears = front => {
      for (const sd of [-1, 1]) {
        const e = fp(0, sd, 0.02, 1.02);
        if ((sd * S > 0.35) !== front) continue;
        const w = 0.9 + 1.1 * Math.abs(S);
        KIT.E(e.x, e.y, rot ? 2.6 : w, rot ? w : 2.6, sk);
        if (front) KIT.D(e.x - 0.5, e.y - 0.5, sk[3]);
      }
    };
    const pony = lk.hairStyle === 'ponytail' && !H.ko;
    if (pony && C > 0.2) ponytail();
    ears(false);
    region(HA, HB, null, sk);                                                   // the face and head
    ears(true);
    region(HA + 0.9, HB + 0.9, (nf, nr, nu) => nu > hairLine(lk.hairStyle, nf, nr), hr, 0.16);   // hair, with some volume and strands
    if (pony && C <= 0.2) ponytail();
    // the face: eyes, eyebrows, nose, mouth (only what is turned towards you)
    for (const sd of [-1, 1]) {
      const e = fp(0.88, 0.37 * sd, 0.04);
      if (e.face < 0.3) continue;
      const w = e.face > 0.62 ? 2 : 1;
      if (H.ko) mark(e, w + 1, 1, K(COL.eye));
      else { mark(e, w, 3, K(COL.eye)); if (w === 2) KIT.R(e.x - 1, e.y - 1.5, 1, 1, K(COL.glint)); }
      const b = fp(0.84, 0.42 * sd, 0.31);
      if (b.face > 0.3) mark(b, w + 1, 1, hr[4]);
    }
    const n = fp(1, 0, -0.2);
    if (Math.abs(S) > 0.55) { const nn = fp(1, 0, -0.2, 1.06); KIT.E(nn.x, nn.y, 1.3, 1.3, sk); }
    else if (n.face > 0.3) KIT.D(n.x, n.y - 0.5, sk[3]);
    const m = fp(0.93, 0, -0.52);
    if (m.face > 0.25) {
      if (H.ko) mark(m, 2, 2, K(COL.mouth));
      else {
        const w = m.face > 0.7 ? 4 : 2;
        mark(m, w, 1, K(COL.mouth));
        if (w === 4 && !rot) { KIT.D(m.x - 3, m.y - 1.5, K(COL.mouth)); KIT.D(m.x + 2, m.y - 1.5, K(COL.mouth)); }   // a smile
      }
    }
    // a cap: the crown, a button on top, the peak
    if (lk.cap) {
      const cr = RP(lk.cap);
      const peak = () => {                                     // the peak: a curved half-disc, drooping at the front
        const top = [], bot = [];
        for (let i = 0; i <= 12; i++) {
          const t = -PI / 2 + PI * i / 12, f = 5 + 7.5 * Math.cos(t), r = 10.4 * Math.sin(t);
          const lx = f * S - r * C, ly = -5.3 + (f - 5) * 0.1, th = 1.8 + 0.6 * Math.cos(t) * Math.max(0, C);
          const [ax, ay] = scr(lx, ly), [bx, by] = scr(lx, ly + th);
          top.push(cx + ax, cy + ay); bot.unshift(cx + bx, cy + by);
        }
        KIT.dim(-0.18, () => KIT.P(top.concat(bot), cr));
      };
      if (C < -0.25) peak();
      region(HA + 1.3, HB + 1.3, (nf, nr, nu) => nu > 0.33 + 0.12 * nf, cr);
      const bt = fp(0, 0, 1, 1.13); KIT.E(bt.x, bt.y, 1.2, 1.2, cr);
      if (C >= -0.25) peak();
    }
  }

  // ---- One standing frame: a 3D pose, painted far to near ---------------------------------------------------
  function drawFigure(lk, gid, psi, frame, fx) {
    const S = Math.sin(psi), C = Math.cos(psi), G = GEAR[gid], hold = HOLD[G.hold];
    const pr = q => ({ x: CX + q[0] * S - q[1] * C, y: GY - q[2], n: q[0] * C + q[1] * S });   // n = towards you
    const ops = [];
    const op = (n, fn) => ops.push({ n, fn, i: ops.length });
    const walk = frame === 'walk0' ? 1 : frame === 'walk1' ? -1 : 0;   // walk0: the left leg forward
    const bob = walk ? 1 : 0, up = q => [q[0], q[1], q[2] - bob];
    const sk = RP(lk.skin), sh = RP(lk.shirt), je = RP(lk.jeans), so = RP(lk.shoe), pk = RP(lk.pack);
    const melee = G.hold === 'blade' || G.hold === 'club' || G.hold === 'fists', hit = frame === 'shoot';

    // legs (always under the shirt) and sneakers
    for (const sd of [-1, 1]) {
      const fwd = walk * (sd === -1 ? 1 : -1);
      const hip = up([0, sd * 4.6, 35]);
      let knee, ank, lift = 0;
      if (fwd > 0) { knee = [4.6, sd * 4.8, 20.5]; ank = [6.5, sd * 5, 6]; }
      else if (fwd < 0) { knee = [-2.6, sd * 4.8, 19.5]; ank = [-7.6, sd * 5, 8.6]; lift = 1; }
      else { knee = [0.6, sd * 4.9, 20.5]; ank = [0, sd * 5.1, 6]; }
      const Hp = pr(hip), Kn = pr(knee), A = pr(ank), sp = pr([ank[0] + 1.6, ank[1], lift ? 5 : 2.6]);
      op(-1000 + Kn.n, () => KIT.dim(Kn.n < -1 ? -0.18 : 0, () => {
        KIT.grp(() => { KIT.L(Hp.x, Hp.y, Kn.x, Kn.y, 4.3, 3.8, je); KIT.L(Kn.x, Kn.y, A.x, A.y, 3.8, 3.1, je); });
        KIT.E(sp.x, sp.y, 4.3 * Math.abs(S) + 2.8 * Math.abs(C), lift ? 2.4 : 2.6, so);
      }));
    }
    op(-500, () => { const w = Math.hypot(9.6 * C, 5.8 * S); KIT.B(CX - w, GY - (38.5 - bob), 2 * w, 7.5, 3, je); });   // the hips

    // the backpack (a pocket and a glowing patch in your colour on the back), a flamethrower's fuel tanks
    op(-9 * C + (C < 0.2 ? 0.3 : 0), () => {
      let x0 = 1e9, x1 = -1e9;
      for (const f of [-5.5, -11.5]) for (const r of [-7.5, 7.5]) { const x = CX + f * S - r * C; x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      const yt = GY - (58 - bob), yb = GY - (39.5 - bob);
      KIT.B(x0, yt, x1 - x0, yb - yt, 3, pk);
      KIT.R(x0 + 1, yt + 4, x1 - x0 - 2, 1, pk[3]);                                                 // the flap
      if (C < -0.2) {
        let p0 = 1e9, p1 = -1e9;
        for (const r of [-5, 5]) { const x = CX - 11.8 * S - r * C; p0 = Math.min(p0, x); p1 = Math.max(p1, x); }
        if (p1 - p0 > 3) {
          KIT.dim(0.12, () => KIT.B(p0, GY - (50 - bob), p1 - p0, 8, 2, pk));
          KIT.R((p0 + p1) / 2 - 1.5, GY - (48.6 - bob), 3, 2, K(lk.tagCol));
        }
      }
    });
    if (G.tanks) for (const r of [-3.4, 3.4]) {
      const a = pr(up([-13.5, r, 57])), b = pr(up([-13.5, r, 41])), c = pr(up([-13.5, r, 58.8]));
      op((a.n + b.n) / 2 + 0.4, () => { KIT.L(a.x, a.y, b.x, b.y, 3, 3, ramp('red')); KIT.E(c.x, c.y, 1.4, 1.2, ramp('steel2')); });
    }

    // the neck, the T-shirt (stripe, belt, collar, backpack straps), the head
    { const a = pr(up([0.3, 0, 57])), b = pr(up([0.3, 0, 63.5])); op(-0.1, () => KIT.dim(-0.35, () => KIT.L(a.x, a.y, b.x, b.y, 3.1, 3.1, sk))); }
    op(0, () => {
      const hs = Math.hypot(11 * C, 6.6 * S), hw = Math.hypot(9.6 * C, 5.9 * S);
      const top = GY - (59.5 - bob), bot = GY - (35 - bob);
      KIT.P([CX - hs + 1.5, top, CX + hs - 1.5, top, CX + hs + 0.3, top + 3, CX + hw, bot, CX - hw, bot, CX - hs - 0.3, top + 3], sh);
      KIT.remap(sh, RP(lk.stripe), () => KIT.R(CX - hs - 1, GY - (52.5 - bob), 2 * hs + 2, 2.4, 0));
      KIT.R(CX - hw, GY - (37.4 - bob), 2 * hw, 1.8, K(COL.belt));
      if (C > 0.25) { const b = pr(up([6, 0, 36.6])); KIT.R(b.x - 1.5, b.y - 1.2, 3, 2, K(COL.buckle)); }
      if (C > 0.15) { const c = pr(up([4.6, 0, 59.3])); KIT.dim(-0.45, () => KIT.E(c.x, c.y, 1 + 3 * C, 1.6, sk)); }
      for (const sd of [-1, 1]) {
        if (0.8 * C + 0.6 * sd * S < 0.15) continue;
        const a = pr(up([3.2, sd * 6.3, 59.8])), b = pr(up([6.3, sd * 6.3, 45]));
        KIT.L(a.x, a.y, b.x, b.y, 1, 1, pk, pk[4]);
      }
    });
    { const hc = pr(up([0.6, 0, 70.6])); op(0.2, () => drawHead({ lk, cx: hc.x, cy: hc.y, S, C })); }

    // the pose of the arms and the weapon
    const P = melee && hit ? hold.hit : hold;
    let O = P.O ? up(P.O) : null, dir = P.dir ? norm(P.dir) : [Math.cos(P.yaw || 0), Math.sin(P.yaw || 0), 0];
    let R = up(P.R), RE = up(P.RE), LE = up(P.LE);
    let Lh = P.Lalong ? add(O, dir, P.Lalong) : up(P.L);
    // guns are carried at a low ready (the muzzle a little down, so you see the barrel from the front) and come
    // up level to fire, with a kick back; hands turn with the gun round the grip
    const tilt = melee || G.hold === 'shoulder' ? 0 : hit ? -0.06 : 0.17;
    if (tilt) {
      const k = norm(cross([0, 0, 1], dir)), turn = v => {                       // turn v round k (down for tilt > 0)
        const c = Math.cos(tilt), s = Math.sin(tilt), kv = cross(k, v), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
        return [v[0] * c + kv[0] * s + k[0] * d * (1 - c), v[1] * c + kv[1] * s + k[1] * d * (1 - c), v[2] * c + kv[2] * s + k[2] * d * (1 - c)];
      };
      const about = q => add(O, turn(add(q, O, -1)));
      R = about(R); Lh = about(Lh); dir = norm(turn(dir));
    }
    if (!melee && hit) { O = add(O, dir, -1.5); R = add(R, dir, -1.5); Lh = add(Lh, dir, -1.5); RE = add(RE, dir, -0.8); LE = add(LE, dir, -0.8); }
    const vp = norm(add([0, 0, 1], dir, -dir[2])), rp = cross(vp, dir);
    const wpt = (a, v, d = 0) => add(add(add(O, dir, a), vp, v), rp, d);

    // arms: a short sleeve, the arm, the hand (a fist when there's nothing in it)
    for (const sd of [-1, 1]) {
      const Sh = pr(up([0, sd * 10.4, 56.5])), El = pr(sd > 0 ? RE : LE), Hd = pr(sd > 0 ? R : Lh);
      const fist = (P.fist || '').includes(sd > 0 ? 'R' : 'L');
      op((Sh.n + El.n) / 2, () => {
        KIT.L(Sh.x, Sh.y, El.x, El.y, 3.1, 2.8, sk);
        KIT.L(Sh.x, Sh.y, Sh.x + (El.x - Sh.x) * 0.5, Sh.y + (El.y - Sh.y) * 0.5, 3.8, 3.6, sh);
      });
      op((El.n + Hd.n) / 2, () => KIT.L(El.x, El.y, Hd.x, Hd.y, 2.8, 2.4, sk));
      op(Hd.n + 0.6, () => {
        KIT.E(Hd.x, Hd.y, fist ? 2.9 : 2.6, fist ? 2.8 : 2.5, sk);
        if (G.brass) { KIT.R(Hd.x - 2, Hd.y - 1.5, 4, 1.2, K(COL.gold)); KIT.D(Hd.x - 1.5, Hd.y - 1.5, K('#f6dc8a')); }
      });
    }

    // the weapon, piece by piece
    for (const pt of G.parts) {
      const a = pr(wpt(pt[0], pt[1], pt[7] || 0)), b = pr(wpt(pt[2], pt[3], pt[7] || 0)), glow = own(GL, pt[6]);
      op((a.n + b.n) / 2, () => {
        if (glow) KIT.L(a.x, a.y, b.x, b.y, pt[4], pt[5], glowK(pt[6]), pt[8] ? glowK(pt[8]) : 0);
        else KIT.L(a.x, a.y, b.x, b.y, pt[4], pt[5], ramp(pt[6]));
      });
    }
    if (G.tanks) {                                          // the hose from the tanks to the gun
      const a = pr(up([-11, 4.5, 41])), b = pr(wpt(-4, 0));
      op(Math.min(a.n, b.n) - 0.3, () => KIT.L(a.x, a.y, b.x, b.y, 0.9, 0.9, ramp('tape')));
    }
    if (G.pilot) { const q = pr(wpt(G.pilot[0], G.pilot[1])); op(q.n + 0.4, () => KIT.E(q.x, q.y, 0.9, 1.2, glowK('blue'), 0)); }

    // guns: the dark bore when it points at you, and where the flash goes
    const sx = dir[0] * S - dir[1] * C, sy = -dir[2], sn = dir[0] * C + dir[1] * S, q = Math.hypot(sx, sy);
    const ux = q ? sx / q : 0, uy = q ? sy / q : 0;
    if (G.muzzle) {
      const m = pr(wpt(G.muzzle[0], G.muzzle[1]));
      if (G.bore && sn > 0.55) op(m.n + 0.05, () => {
        KIT.E(m.x, m.y, G.bore, G.bore, K(COL.bore), 0);
        if (G.fx === 'rocket') KIT.E(m.x, m.y, 1, 1, ramp('red'), 0);      // the rocket's nose in the tube
      });
      if (hit) {
        fx.push({ kind: G.fx, x: m.x, y: m.y, dx: ux, dy: uy, q, size: G.size || 1, behind: m.n < -2 });
        if (G.rear) { const r = pr(wpt(G.rear[0], G.rear[1])); fx.push({ kind: 'blast', x: r.x, y: r.y, dx: -ux, dy: -uy, q, behind: r.n < -2 }); }
      }
    }
    // melee: a swoosh behind the blade, or punch lines
    if (melee && hit && G.tip) {
      const d0 = norm(hold.dir), t0 = add(up(hold.O), d0, G.tip[0]), t1 = wpt(G.tip[0], 0);
      const mid = add([(t0[0] + t1[0]) / 2, (t0[1] + t1[1]) / 2, (t0[2] + t1[2]) / 2], [7, 0, 3]);
      const col = G.fx === 'saber' ? glowK('gr1') : K(COL.streak), pts = [];
      for (let i = G.hold === 'club' ? 8 : 4; i <= 20; i++) {                // (the trail starts after the arc has begun)
        const t = i / 20, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
        pts.push([t0[0] * a + mid[0] * b + t1[0] * c, t0[1] * a + mid[1] * b + t1[1] * c, t0[2] * a + mid[2] * b + t1[2] * c, t]);
      }
      const nAvg = pts.reduce((s, p) => s + pr(p).n, 0) / pts.length;
      op(nAvg - 0.5, () => { for (const p of pts) { const s = pr(p), r = 0.6 + 1.7 * p[3]; KIT.E(s.x, s.y, r, r, col, 0); } });
    }
    if (G.fx === 'punch' && hit) {
      const f = pr(R);
      op(f.n + 1, () => {
        for (const a of [-0.7, 0, 0.7]) {
          const lx = q > 0.3 ? ux * Math.cos(a) - uy * Math.sin(a) : Math.cos(-PI / 2 + a * 1.6);
          const ly = q > 0.3 ? ux * Math.sin(a) + uy * Math.cos(a) : Math.sin(-PI / 2 + a * 1.6);
          KIT.ln(f.x + lx * 4, f.y + ly * 4, f.x + lx * 7.5, f.y + ly * 7.5, K(COL.streak));
        }
      });
    }

    ops.sort((a, b) => a.n - b.n || a.i - b.i);
    for (const o of ops) o.fn();
  }

  // ---- Knocked out: lying on their back, head to the left ---------------------------------------------------
  function drawDown(lk, fx) {
    const sk = RP(lk.skin), sh = RP(lk.shirt), je = RP(lk.jeans), so = RP(lk.shoe), pk = RP(lk.pack), y0 = GY - 41;
    const Y = v => y0 + v;
    KIT.B(26, Y(31.5), 28, 8.5, 2.5, pk);                                                         // the backpack under them
    KIT.dim(-0.22, () => {                                                                          // the far arm, flung past the head
      KIT.L(30, Y(29), 20, Y(35), 3, 2.8, sk); KIT.L(20, Y(35), 6, Y(37), 2.8, 2.4, sk); KIT.E(4, Y(37), 2.6, 2.5, sk);
    });
    KIT.dim(-0.2, () => {                                                                           // the far leg, knee up
      KIT.grp(() => { KIT.L(61, Y(30), 72, Y(22), 4.2, 3.8, je); KIT.L(72, Y(22), 83, Y(31), 3.8, 3.1, je); });
      KIT.E(86, Y(29), 2.6, 4.3, so);
    });
    KIT.grp(() => { KIT.L(59, Y(35), 73, Y(35.5), 4.3, 3.8, je); KIT.L(73, Y(35.5), 87, Y(36), 3.8, 3.1, je); });
    KIT.E(90, Y(33.5), 2.6, 4.4, so);
    KIT.B(53, Y(28.5), 11, 10.5, 3, je);
    KIT.dim(-0.35, () => KIT.L(23, Y(30.5), 29, Y(30.5), 3.1, 3.1, sk));                             // neck
    KIT.P([28, Y(25.5), 54, Y(26.5), 56, Y(29), 55.5, Y(38), 28, Y(38.5), 26.5, Y(32)], sh);       // the T-shirt
    KIT.remap(sh, RP(lk.stripe), () => KIT.R(35.5, Y(24), 2.4, 16, 0));
    KIT.R(53.6, Y(26.5), 1.8, 12, K(COL.belt));
    KIT.L(32, Y(35), 42, Y(38.5), 3.1, 2.8, sk); KIT.L(32, Y(35), 37, Y(36.8), 3.8, 3.6, sh);       // the near arm
    KIT.L(42, Y(38.5), 50, Y(37.5), 2.8, 2.4, sk); KIT.E(51.5, Y(37.4), 2.6, 2.5, sk);
    drawHead({ lk, cx: 17.5, cy: Y(30), S: Math.sin(PI / 3), C: Math.cos(PI / 3), rot: true, ko: true });   // face up, turned a little to you
    fx.push({ kind: 'stars', x: 17, y: Y(11) });
  }

  // ---- Glowing effects, painted after the picture is made (no outline; behind = only round the figure) -------
  function paintFx(pic, list) {
    const { w, h, px } = pic, body = px.slice(), g = glowK;            // body: what was there before the effects
    const rot = (dx, dy, a) => [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
    for (const f of list) {
      const put = (x, y, c) => {
        x = Math.floor(x); y = Math.floor(y);
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i = y * w + x;
        if (f.behind && body[i]) return;
        px[i] = c;
      };
      const disc = (x, y, r, c) => {
        r = Math.max(r, 0.72);
        for (let j = Math.floor(y - r); j <= Math.ceil(y + r); j++) for (let i = Math.floor(x - r); i <= Math.ceil(x + r); i++) {
          const dx = i + 0.5 - x, dy = j + 0.5 - y; if (dx * dx + dy * dy <= r * r) put(i, j, c);
        }
      };
      const spike = (x, y, dx, dy, len, wid, cols) => {          // a tapering point; the inner colours end on top
        const n = Math.max(2, Math.ceil(len * 2));
        for (let k = n; k >= 0; k--) {
          const t = k / n; disc(x + dx * len * t, y + dy * len * t, wid * (1 - t), cols[Math.min(cols.length - 1, Math.floor(t * cols.length))]);
        }
      };
      const { x, y, dx, dy, q } = f, s = (f.size || 1) * (q >= 0.45 ? 1 : f.behind ? 2 : 1.35);   // at you: bigger; hidden behind them: a burst round the edges
      const flash = (c0, c1, c2) => {
        if (q > 0.45) {
          spike(x, y, dx, dy, 10 * s * Math.min(1, q + 0.25), 2.8 * s, [c0, c1, c1, c2]);
          for (const a of [-0.95, 0.95]) { const [ex, ey] = rot(dx, dy, a); spike(x, y, ex, ey, 4.6 * s, 1.5 * s, [c1, c2]); }
          disc(x, y, 2 * s, c0);
        } else {                                                        // coming straight at you: a star
          if (f.behind) { disc(x, y, 6 * s, c2); disc(x, y, 4.5 * s, c1); }   // hidden by them: a glowing rim round the body
          for (let k = 0; k < 8; k++) { const a = k * PI / 4 + 0.2; spike(x, y, Math.cos(a), Math.sin(a), (k & 1 ? 4 : 6.5) * s, 1.7 * s, [c1, c2]); }
          disc(x, y, 2.8 * s, c1); disc(x, y, 1.8 * s, c0);
        }
      };
      if (f.kind === 'flash' || f.kind === 'rocket') flash(g('core'), g('yel'), g('org'));
      else if (f.kind === 'flare') flash(g('fr0'), g('fr1'), g('fr2'));
      else if (f.kind === 'blast') spike(x, y, dx, dy, 3 + 8 * q, 3, [g('yel'), g('org'), g('ember')]);
      else if (f.kind === 'laser') {
        if (q > 0.3) spike(x, y, dx, dy, 4 + 18 * q, 1.5, [g('pk0'), g('pk1'), g('pk1'), g('pk2')]);
        if (q <= 0.45) for (let k = 0; k < 6; k++) { const a = k * PI / 3 + 0.3; spike(x, y, Math.cos(a), Math.sin(a), 6.5, 1.4, [g('pk1'), g('pk2')]); }
        disc(x, y, q > 0.45 ? 3.2 : 5, g('pk1')); disc(x, y, q > 0.45 ? 1.8 : 3, g('pk0'));
      } else if (f.kind === 'flame') {
        if (q > 0.45) {
          const L = 30 * Math.min(1, q + 0.15);
          for (let k = 14; k >= 0; k--) {
            const t = k / 14, j = (hash(k * 3.7) - 0.5) * 3 * t, r = 1.3 + 4.6 * t;
            const cx = x + dx * L * t - dy * j, cy = y + dy * L * t + dx * j - t * t * 4;
            disc(cx, cy, r, g('fl3')); disc(cx, cy, r * 0.72, g('fl2')); disc(cx, cy, r * 0.42, g('fl1'));
          }
          disc(x, y, 1.4, g('fl0'));
        } else {                                                        // a fireball coming at you
          for (let k = 0; k < 9; k++) { const a = k * 0.7; disc(x + Math.cos(a) * 7, y + Math.sin(a) * 6 - 1, 3, g('fl3')); }
          disc(x, y - 1, 7.5, g('fl2')); disc(x, y - 1, 5, g('fl1')); disc(x, y, 2.6, g('fl0'));
        }
      } else if (f.kind === 'stars') {                                  // dizzy stars over a knocked-out head
        for (const [ox, oy, big] of [[-9, 2, 1], [1, -3, 1], [10, 3, 0], [-2, 6, 0]]) {
          const c = big ? g('yel') : g('core'), sx = x + ox, sy = y + oy;
          put(sx, sy, g('core')); put(sx - 1, sy, c); put(sx + 1, sy, c); put(sx, sy - 1, c); put(sx, sy + 1, c);
          if (big) { put(sx - 2, sy, g('org')); put(sx + 2, sy, g('org')); put(sx, sy - 2, g('org')); put(sx, sy + 2, g('org')); }
        }
      }
    }
  }

  // ---- Making a picture: draw, keep body colours out of the glow range, add the glow, trim --------------------
  function build(look, gid, view, frame) {
    const lk = PLAYER_LOOKS[look], fx = [];
    const raw = KIT.pic(CW, CH, () => (frame === 'down' ? drawDown(lk, fx) : drawFigure(lk, gid, PSI[view], frame, fx)), true);
    const GS = glowSet(), px = raw.px;
    for (let i = 0; i < px.length; i++) {                // only the glowing parts may have a channel above 249
      const c = px[i];
      if (!c || GS.has(c)) continue;
      let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
      if (r > 249 || g > 249 || b > 249) { r = Math.min(r, 249); g = Math.min(g, 249); b = Math.min(b, 249); px[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0; }
    }
    paintFx(raw, fx);
    // trim: as narrow as it can be with the body still in the middle, no empty rows above, the feet on the bottom row
    let x0 = CW, x1 = -1, y0 = CH, y1 = -1;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (px[y * CW + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return { w: 1, h: 1, px: new Uint32Array(1) };
    const ax = frame === 'down' ? x0 : CX - Math.max(CX - x0, x1 + 1 - CX), w = frame === 'down' ? x1 + 1 - x0 : 2 * (CX - ax), h = y1 + 1 - y0;
    const out = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) out.set(px.subarray((y0 + y) * CW + ax, (y0 + y) * CW + ax + w), y * w);
    return { w, h, px: out };
  }

  const lookOf = id => { const n = Math.floor(Number(id)) || 0; return ((n % 4) + 4) % 4; };
  function picFor(id, weapon, view, frame) {
    if (!KIT) return null;
    const look = lookOf(id), gid = gearOf(weapon);
    const v = typeof view === 'number' ? clamp(view | 0, 0, 4) : Math.max(0, VIEWS.indexOf(view));
    const fr = frame === 'down' ? 'down' : FRAMES.includes(frame) ? frame : 'stand';
    const key = fr === 'down' ? look + '|down' : look + '|' + gid + '|' + v + '|' + fr;
    let pic = CACHE.get(key);
    if (!pic) { pic = build(look, gid, v, fr); CACHE.set(key, pic); }
    return pic;
  }
  function get(p, vx, vy) {
    if (!KIT || !p) return null;
    const d = Math.atan2((+p.y || 0) - (+vy || 0), (+p.x || 0) - (+vx || 0));   // from the viewer to them
    const s = angDiff(d, +p.a || 0);                       // 0 = facing away from you, +-PI = facing you; > 0 = to your right
    const deg = Math.abs(s) * 180 / PI;
    const view = deg > 157.5 ? 0 : deg > 112.5 ? 1 : deg > 67.5 ? 2 : deg > 22.5 ? 3 : 4;
    let frame;
    if (p.dead) frame = 'down';
    else if (p.flash > 0 || (+p.swing >= 0.15 && +p.swing < 0.8)) frame = 'shoot';   // firing, or mid-swing (melee)
    else if (p.moving) frame = WALK[Math.floor((+p.walkT || 0) / (PI / 2)) & 3];
    else frame = 'stand';
    const pic = picFor(p.id, p.weapon, view, frame);
    return pic ? { pic, flip: s < 0 && (frame === 'down' || (view > 0 && view < 4)), scale: SCALE, view: VIEWS[view], frame } : null;
  }
  function warm(id, weapon) {
    if (!KIT) return;
    for (let v = 0; v < 5; v++) for (const f of FRAMES) picFor(id, weapon, v, f);
    picFor(id, weapon, 0, 'down');
  }
  Object.assign(playerSprite, { get, pic: picFor, warm, VIEWS, FRAMES, SCALE, HW });
})();
