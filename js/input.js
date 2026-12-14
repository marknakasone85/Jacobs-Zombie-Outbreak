'use strict';
// Controls: keyboard + mouse, touch screens and game controllers, all turned into one INP state each frame.
//
//   Keyboard: W/S or Up/Down move, A/D step sideways, Left/Right turn, mouse looks around (click the game first),
//   click / Space / Ctrl shoot, G or right-click grenade, Q or the mouse wheel change weapon, 1-9 and 0 the gun with that number on the weapon bar,
//   Shift sprint, E open a door or search something, M or Tab map, Esc or P pause. The mouse also looks up and down
//   (Page Up / Page Down without a mouse, End = look straight ahead).
//   Touch: left thumb moves (a stick appears where you touch), right thumb drags to look, FIRE (drag it to aim too),
//   and buttons for grenade, weapon and map (USE appears when you can search something or open a door).
//   Controller: left stick move, right stick look (up and down too), RT shoot, LT/B grenade, LB/RB weapon, X open/search, Y map, Start pause.

const keys = Object.create(null);
const INP = { fwd: 0, side: 0, turn: 0, look: 0, lookY: 0, pitch: 0, fire: false, run: false, aim: false };   // lookY: mouse/touch up-down (radians), pitch: stick/keys up-down (-1..1)
const KEYMAP = table({
  KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right',
  ArrowLeft: 'turnL', ArrowRight: 'turnR', Space: 'fire', ControlLeft: 'fire', ControlRight: 'fire', KeyJ: 'fire',
  ShiftLeft: 'run', ShiftRight: 'run', PageUp: 'lookUp', PageDown: 'lookDown', KeyZ: 'aim',
});
const ACTIONS = table({
  KeyG: 'nade', KeyQ: 'next', KeyE: 'use', KeyF: 'punch', KeyM: 'map', Tab: 'map', Escape: 'pause', KeyP: 'pause',
  End: 'center', Home: 'center', KeyH: 'keys',
  Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Digit5: 'slot5', Digit6: 'slot6', Digit7: 'slot7',
  Digit8: 'slot8', Digit9: 'slot9', Digit0: 'slot10',   // the numbers on the weapon bar (js/weapons.js weaponSlots)
});
const actionQ = [];
let mouseDown = false, lastInput = 'keys';
const touch = { on: false, stick: null, look: null, fire: null, btns: {} };

function setupInput(cv) {
  addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    lastInput = 'keys';
    if (own(KEYMAP, e.code) || own(ACTIONS, e.code)) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (own(ACTIONS, e.code)) actionQ.push(ACTIONS[e.code]);
    onAnyKey(e);
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = false; });
  // mouse
  cv.addEventListener('mousedown', e => {
    Sound.init();
    if (!inGame()) return;
    lastInput = 'mouse';
    if (!locked() && !touch.on) { lockPointer(cv); }
    if (e.button === 0) mouseDown = true;
    if (e.button === 2) actionQ.push('nade');
  });
  addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (!inGame() || touch.on) return;
    // with the pointer locked, the mouse turns you; without (some browsers refuse), moving over the game still turns
    if (locked() || e.target === cv) { const z = G.zoomNow || 1; INP.look += (e.movementX || 0) * 0.0026 * (save.sens || 1) / z; INP.lookY += (e.movementY || 0) * 0.0026 * (save.sens || 1) / z; }
  });
  cv.addEventListener('wheel', e => { if (inGame()) { e.preventDefault(); actionQ.push(e.deltaY > 0 ? 'next' : 'prev'); } }, { passive: false });
  document.addEventListener('pointerlockchange', () => { if (!locked() && G.state === 'play' && !touch.on && !G.noPauseOnUnlock) actionQ.push('pause'); G.noPauseOnUnlock = false; });
  // touch
  cv.addEventListener('touchstart', onTouch, { passive: false });
  cv.addEventListener('touchmove', onTouch, { passive: false });
  cv.addEventListener('touchend', onTouch, { passive: false });
  cv.addEventListener('touchcancel', onTouch, { passive: false });
}
const locked = () => document.pointerLockElement === G.canvas;
function lockPointer(cv) {
  try { const r = cv.requestPointerLock && cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* the frame may not allow it: moving the mouse over the game still turns */ }
}
function unlockPointer() { G.noPauseOnUnlock = true; try { if (document.exitPointerLock && locked()) document.exitPointerLock(); else G.noPauseOnUnlock = false; } catch (e) { G.noPauseOnUnlock = false; } }
const inGame = () => G.state === 'play';

// ---- Touch ----
// The buttons, in HUD pixels (960x540).
const TBTN = {
  fire: { x: 846, y: 396, r: 66, label: 'FIRE' },
  nade: { x: 722, y: 476, r: 36, label: 'NADE' },
  next: { x: 892, y: 262, r: 36, label: 'GUN' },
  map: { x: 912, y: 160, r: 26, label: 'MAP' },
  pause: { x: 32, y: 32, r: 24, label: 'II' },
  aim: { x: 782, y: 236, r: 30, label: 'AIM', when: () => G.me && !WEAPONS[G.me.weapon].melee },   // turns aiming on and off
  use: { x: 736, y: 318, r: 34, label: 'USE', when: () => !!(G.look && (G.look.kind === 'search' || G.look.kind === 'searched' || G.look.kind === 'door')) },   // only there when something can be used
  punch: { x: 736, y: 318, r: 34, label: 'PUNCH', when: () => !TBTN.use.when() && !!G.me && !G.me.car && !G.me.ride && !G.me.mount },   // in its place otherwise (1.0.4)
};
function touchPos(t) {
  const r = G.canvas.getBoundingClientRect();
  return { x: (t.clientX - r.left) / r.width * W, y: (t.clientY - r.top) / r.height * H };
}
function onTouch(e) {
  e.preventDefault();
  Sound.init();
  if (!touch.on) { touch.on = true; document.body.classList.add('touch'); }
  lastInput = 'touch';
  if (!inGame()) { if (e.type === 'touchend' && (G.state === 'map' || G.state === 'ending')) G.mapPress = true; return; }
  const seen = new Set();
  for (const t of e.changedTouches) {
    const p = touchPos(t), id = t.identifier;
    seen.add(id);
    if (e.type === 'touchstart') {
      let hit = null;
      for (const k in TBTN) { const b = TBTN[k]; if ((!b.when || b.when()) && Math.hypot(p.x - b.x, p.y - b.y) < b.r + 10) hit = k; }
      const slot = !hit && G.me && !G.me.dead ? weaponBarHit(p.x, p.y) : 0;   // a tap on the weapon bar picks that gun
      if (slot) { actionQ.push('slot' + slot); continue; }
      if (hit === 'fire') { touch.fire = { id, x: p.x, y: p.y }; }
      else if (hit) { actionQ.push(hit); touch.btns[hit] = 0.15; }
      else if (p.x < W * 0.42 && !touch.stick) touch.stick = { id, ox: p.x, oy: p.y, x: p.x, y: p.y };
      else if (!touch.look) touch.look = { id, x: p.x, y: p.y };
    } else if (e.type === 'touchmove') {
      if (touch.stick && touch.stick.id === id) { touch.stick.x = p.x; touch.stick.y = p.y; }
      if (touch.look && touch.look.id === id) { const z = G.zoomNow || 1; INP.look += (p.x - touch.look.x) * 0.0085 * (save.sens || 1) / z; INP.lookY += (p.y - touch.look.y) * 0.006 * (save.sens || 1) / z; touch.look.x = p.x; touch.look.y = p.y; }
      if (touch.fire && touch.fire.id === id) { const z = G.zoomNow || 1; INP.look += (p.x - touch.fire.x) * 0.0085 * (save.sens || 1) / z; INP.lookY += (p.y - touch.fire.y) * 0.006 * (save.sens || 1) / z; touch.fire.x = p.x; touch.fire.y = p.y; }
    } else {
      if (touch.stick && touch.stick.id === id) touch.stick = null;
      if (touch.look && touch.look.id === id) touch.look = null;
      if (touch.fire && touch.fire.id === id) touch.fire = null;
    }
  }
}

// ---- Controllers ----
const PADS = { held: {}, count: 0 };
function pollPads(dt) {
  let list = [];
  try { list = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; } catch (e) { list = []; }
  if (list.length !== PADS.count) { if (list.length > PADS.count && G.state === 'play') toast('CONTROLLER READY!', '#7CFC4A'); PADS.count = list.length; }
  const out = { fwd: 0, side: 0, turn: 0, pitch: 0, fire: false, run: false };
  const now = {};
  for (const gp of list) {
    const b = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
    const ax = i => { const v = gp.axes[i] || 0; return Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82; };
    out.side += ax(0); out.fwd -= ax(1);
    if (b(12)) out.fwd += 1; if (b(13)) out.fwd -= 1; if (b(14)) out.side -= 1; if (b(15)) out.side += 1;
    const rx = ax(2); out.turn += Math.sign(rx) * rx * rx;
    const ry = ax(3); out.pitch -= Math.sign(ry) * ry * ry;   // right stick up = look up
    if (b(7) || b(0)) out.fire = true;
    if (b(10)) out.run = true;
    const map = { nade: b(6), punch: b(1), prev: b(4), next: b(5), map: b(3), pause: b(9), use: b(2), aim: b(11) };   // aim: the right stick's click toggles it; B punches (1.0.4)
    for (const k in map) if (map[k]) now[k] = true;
  }
  for (const k in now) if (!PADS.held[k]) { actionQ.push(k); if (G.state === 'map') actionQ.push('any'); lastInput = 'pad'; }
  PADS.held = now;
  if (out.fire || out.fwd || out.side || out.turn) lastInput = 'pad';
  return out;
}

// Called once a frame: fills INP from everything.
function readInput(dt) {
  const k = c => !!keys[c];
  const pad = pollPads(dt);
  let fwd = 0, side = 0, turn = 0;
  for (const c in keys) if (keys[c] && own(KEYMAP, c)) {
    const a = KEYMAP[c];
    if (a === 'fwd') fwd = 1; else if (a === 'back') fwd = fwd === 1 ? 0 : -1;
    else if (a === 'left') side -= 1; else if (a === 'right') side += 1;
    else if (a === 'turnL') turn -= 1; else if (a === 'turnR') turn += 1;
  }
  INP.keyTurn = turn; INP.padTurn = pad.turn;   // the truck steers with the arrow keys but aims with the right stick
  fwd = clamp(fwd + pad.fwd, -1, 1); side = clamp(side + pad.side, -1, 1); turn = clamp(turn + pad.turn, -1, 1);
  if (touch.stick) {
    const dx = touch.stick.x - touch.stick.ox, dy = touch.stick.y - touch.stick.oy, d = Math.hypot(dx, dy), m = Math.min(1, d / 60);
    if (d > 6) { fwd = clamp(fwd - dy / d * m, -1, 1); side = clamp(side + dx / d * m, -1, 1); }
  }
  INP.fwd = fwd; INP.side = side; INP.turn = turn;
  INP.pitch = clamp(pad.pitch + (k('PageUp') ? 1 : 0) - (k('PageDown') ? 1 : 0), -1, 1);
  INP.fire = mouseDown || k('Space') || k('ControlLeft') || k('ControlRight') || k('KeyJ') || pad.fire || !!touch.fire;
  INP.run = k('ShiftLeft') || k('ShiftRight') || pad.run;
  INP.aim = k('KeyZ') || !!G.aimLock;   // hold Z, or the AIM button / right stick click turn it on and off
  for (const b in touch.btns) touch.btns[b] = Math.max(0, touch.btns[b] - dt);
}
