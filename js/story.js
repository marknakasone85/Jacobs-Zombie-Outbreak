'use strict';
// The story between levels: a map of the infected city with your route on it, and COMMANDER (from Part 2,
// at THE SUPER FORTRESS) on the radio. Then the ending: a helicopter, the cure, THE END.
//
// State 'map': G.mapT (seconds), G.mapTo (the level you're heading to), G.mapNext (what happens after).
// Any key, click, tap or controller button goes on (after MAP_SKIP seconds).

const MAP_SKIP = 1.0;
// Where each level is on the map (by its id in LEVELS), and what COMMANDER says before it.
const STOPS = table({
  hospital: { x: 95, y: 300, icon: 'hospital', talk: [
    "*KSSHT* ...this is COMMANDER, at THE SUPER FORTRESS. The fortress held! But the zombies keep coming out of the city.",
    "You flew out of Zombie City once. This time you're going back in: there has to be a cure.",
    "We need to know where this started. First stop: ST. MERCY HOSPITAL. The first sick patients came from there.",
    "Find the keycards, search the place, and get out. Good luck. Over." ] },
  downtown: { x: 180, y: 215, icon: 'city', talk: [
    "The hospital records point across town, to an old army base. You'll have to cross DOWNTOWN to get there.",
    "Watch out for zombies with BOMBS strapped on. Shoot them when they're in a crowd!" ] },
  subway: { x: 365, y: 228, icon: 'subway', talk: [
    "The bridges are down. Take THE SUBWAY under the river.",
    "It's dark down there. Rats. Bats. And something big that still thinks it's driving the trains." ] },
  mall: { x: 530, y: 208, icon: 'mall', talk: [
    "Behind the school's playground is MEGA MALL. Careful in the clothes shops...",
    "Some of those mannequins aren't mannequins. They only move when you're NOT looking!" ] },
  sewers: { x: 668, y: 218, icon: 'sewer', talk: [
    "The army base is still on the far side of town. THE SEWERS run under everything: follow them east.",
    "Hold your nose. And look up now and then... spiders." ] },
  lab: { x: 880, y: 300, icon: 'lab', talk: [
    "This is it: THE SECRET LAB. They called the first patient PATIENT ZERO. He's still down there.",
    "The cure is in that lab. Grab it and we'll send a helicopter. You can do this!" ] },
});
// The six levels added in v0.4: their radio lines are in the level itself (`radio` in js/levels_a.js / js/levels_b.js).
Object.assign(STOPS, {
  police: { x: 265, y: 302, icon: 'police' },
  school: { x: 452, y: 306, icon: 'school' },
  stadium: { x: 608, y: 302, icon: 'stadium' },
  power: { x: 722, y: 328, icon: 'power' },
  airport: { x: 730, y: 150, icon: 'airport' },
  highway: { x: 825, y: 85, icon: 'truck' },
  bunker: { x: 860, y: 205, icon: 'bunker' },
});
// The story during each level (v0.5, the owner: "fighting their way through the map to get to somewhere... so there's
// some purpose"). exit = the objective once the boss is down (where the exit leads), start = COMMANDER on the radio a
// few seconds in, boss = what he says when the boss is down. A new level needs a line here.
const LEVEL_STORY = table({
  hospital: { exit: 'ESCAPE THROUGH THE AMBULANCE BAY',
    start: "COMMANDER here. The way out is through the emergency room, and it's locked down. Find the keycards.",
    boss: "The Head Nurse is down! Out through the ambulance bay, then head DOWNTOWN. Over." },
  downtown: { exit: 'HEAD FOR THE POLICE STATION',
    start: "Downtown's crawling with them. City Hall Square is your way out east: you'll need the keycards.",
    boss: "Square's clear! The main road is jammed with wrecks: go round through the POLICE STATION." },
  police: { exit: 'TAKE THE GARAGE EXIT TO THE SUBWAY',
    start: "The station's locked down. Chief's office, cell block, armory: the keycards are in there somewhere.",
    boss: "The Captain's done! The garage exit leads to the SUBWAY entrance. Move!" },
  subway: { exit: 'FOLLOW THE TUNNEL UNDER THE RIVER',
    start: "The train yard at the far end gets you under the river. Watch your step in the dark.",
    boss: "The Conductor's off the line! Follow the tunnel: it comes up by MAPLE STREET SCHOOL." },
  school: { exit: 'OUT THE BACK GATE TO THE MALL',
    start: "The back gate leads toward the mall, but it's locked. The staff had the keycards.",
    boss: "Lunch is over! The back gate's open. MEGA MALL is just past the playground." },
  mall: { exit: 'HEAD OUT TOWARD THE STADIUM',
    start: "Keep an eye on those mannequins. The far side of the mall leads toward the stadium.",
    boss: "The Mascot's down! Head out: THE STADIUM is next, and the sewer tunnel is under it." },
  stadium: { exit: "TAKE THE VISITORS' TUNNEL DOWN TO THE SEWERS",
    start: "Biggest crowd in town! The players' tunnel gets you onto the field. The visitors' tunnel takes you down.",
    boss: "What a tackle! The visitors' tunnel is open: down into THE SEWERS." },
  sewers: { exit: 'CLIMB UP INTO THE POWER PLANT',
    start: "Follow the main channel east. The pump room keycards open the way through.",
    boss: "The Rat King is history! That ladder comes up under the POWER PLANT." },
  power: { exit: 'OUT THE NORTH GATE TO THE AIRPORT',
    start: "It's dark in there. Find the keycards and get to the switchyard. Use the emergency lights.",
    boss: "Lights back on! Out the north gate: THE AIRPORT is between you and the army base." },
  airport: { exit: 'OUT THE HANGAR TO THE TRUCKS',
    start: "Through security, past the gates, out to the hangar. Don't stop for souvenirs.",
    boss: "Baggage handled! There's a pickup truck past the hangar. Take the old military road to the ARMY BASE." },
  highway: { exit: 'THROUGH THE GATE INTO THE BUNKER',
    start: "Floor it! Run them over, shoot out of the window, and follow the road all the way to the army base.",
    boss: "The Big Rig is off the road! The base gate is open: the bunker entrance is right inside." },
  bunker: { exit: 'THROUGH THE DOOR DOWN TO THE LAB',
    start: "Barracks, armory, then the war room. The way down to the lab is behind THE GENERAL.",
    boss: "The General is relieved of duty! The lab door is open. Go get that cure!" },
  lab: { exit: 'TAKE THE CURE TO THE HELICOPTER',
    start: "This is it. Patient Zero is at the bottom of the lab, and the cure is with him.",
    boss: "PATIENT ZERO IS DOWN! You've got the cure! Get to the helicopter!" },
});
const levelStory = () => (G.level && own(LEVEL_STORY, G.level.id) ? LEVEL_STORY[G.level.id] : null);
// COMMANDER on the radio, during a level: once a few seconds in, and again when the boss is down.
function updateStory() {
  const S = levelStory();
  if (!S || !G.me || G.me.dead) return;
  if (G.me.car && !G.saidDrive && G.playT > 0.8) {   // how to drive, at the start of a driving level
    G.saidDrive = true; G.noRoute = true;   // only the driver's screen (Wi-Fi friends ride in the back: js/netgame.js)
    noteSay(touch.on || lastInput === 'touch' ? 'DRIVING: LEFT THUMB DRIVES AND STEERS, DRAG ON THE RIGHT TO AIM, FIRE SHOOTS OUT OF THE WINDOW. RUN THEM OVER!'
      : lastInput === 'pad' ? 'DRIVING: LEFT STICK DRIVES AND STEERS, RIGHT STICK AIMS, RT SHOOTS OUT OF THE WINDOW. RUN THEM OVER!'
      : 'DRIVING: W AND S DRIVE, A AND D STEER, THE MOUSE AIMS: SHOOT OUT OF THE WINDOW. RUN THEM OVER!');
    G.noRoute = false;
  }
  if (!G.saidStart && G.playT > 2.5) { G.saidStart = true; radioSay(S.start); }
  if (!G.saidBoss && G.bossDownAt !== undefined && G.playT > G.bossDownAt + 2.2) { G.saidBoss = true; radioSay(S.boss); }
}
const ENDING_TALK = [
  "YOU GOT THE CURE! From the hospital to the lab, right across the city. Helicopter's here: grab the ladder!",
  "With this, we can turn the zombies back into people. You saved everyone!",
  "Hot cocoa for EVERYONE at THE SUPER FORTRESS. COMMANDER, over and out.",
];

function startMap(to, next) {
  G.state = 'map'; G.mapT = 0; G.mapTo = to; G.mapNext = next; G.mapLine = 0; G.mapChar = 0; G.mapDone = false;
  hideAll();
  Sound.play('radio');
}
function mapStop(i) {
  const L = LEVELS[i], S = L && own(STOPS, L.id) ? STOPS[L.id] : { x: 120 + i * 70, y: 280, icon: 'city' };
  const talk = S.talk || (L && Array.isArray(L.radio) && L.radio.length ? L.radio.map(String) : [L ? L.sub || '' : '']);
  return { x: S.x, y: S.y, icon: S.icon, talk };
}
function updateMap(dt) {
  G.mapT += dt;
  const talk = G.mapTo >= 0 ? mapStop(G.mapTo).talk : ENDING_TALK;
  const line = talk[G.mapLine] || '';
  if (G.mapT > 1.6) {
    G.mapChar += dt * 46;
    if (G.mapChar >= line.length + 50) {   // a moment to read it, then the next line
      if (G.mapLine < talk.length - 1) { G.mapLine++; G.mapChar = 0; Sound.play('radio'); }
      else G.mapDone = true;
    }
  }
  while (actionQ.length) { const a = actionQ.shift(); if (a === 'pause' || a === 'any' || a === 'use' || a === 'nade' || a === 'map') mapAdvance(); }
  if (G.mapPress) { G.mapPress = false; mapAdvance(); }
}
// A press: finish typing the line, then the next line, then go on.
function mapAdvance() {
  if (G.mapT < MAP_SKIP) return;
  const talk = G.mapTo >= 0 ? mapStop(G.mapTo).talk : ENDING_TALK;
  const line = talk[G.mapLine] || '';
  if (G.mapChar < line.length) { G.mapChar = line.length; return; }
  if (G.mapLine < talk.length - 1) { G.mapLine++; G.mapChar = 0; Sound.play('radio'); return; }
  Sound.play('click');
  const next = G.mapNext; G.mapNext = null;
  if (next) next();
}

// ---- Drawing the map ----
function drawMap(c) {
  c.drawImage(mapBase(), 0, 0, W, H);
  const n = LEVELS.length;
  // the route: done parts solid, the next part drawn as you travel
  const to = G.mapTo < 0 ? n : G.mapTo, k = clamp((G.mapT - 0.3) / 1.3, 0, 1);
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (let i = 1; i < n; i++) {
    const a = mapStop(i - 1), b = mapStop(i);
    const f = i < to ? 1 : i === to ? k : 0;
    c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 7; c.setLineDash([]);
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 3; c.setLineDash([6, 8]);
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    if (f > 0) {
      c.setLineDash([]); c.strokeStyle = '#ff5a3a'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(lerp(a.x, b.x, f), lerp(a.y, b.y, f)); c.stroke();
    }
  }
  c.setLineDash([]);
  for (let i = 0; i < n; i++) {
    const s = mapStop(i), L = LEVELS[i], done = save.beaten.includes(i), here = i === to;
    const r = here ? 17 + Math.sin(G.mapT * 5) * 2 : 14;
    circle(c, s.x, s.y, r + 4, 'rgba(0,0,0,0.55)');
    circle(c, s.x, s.y, r, done ? '#2e8b3a' : here ? '#d8432a' : '#3a4250');
    drawStopIcon(c, s.icon, s.x, s.y);
    text(c, L.name.toUpperCase(), s.x, s.y + (i % 2 ? -32 : 32), { size: 11, color: done ? '#9ff08a' : here ? '#ffd23f' : '#c8d0dc', stroke: 'rgba(0,0,0,0.85)', lw: 4 });
    if (done) text(c, '✓', s.x + 15, s.y - 14, { size: 14, color: '#7CFC4A', stroke: '#000', lw: 3 });
  }
  // the fortress you came from, and you on the road
  text(c, '◀ THE SUPER FORTRESS', 14, 150, { size: 10, color: '#9fb4c8', align: 'left', stroke: 'rgba(0,0,0,0.8)', lw: 3 });
  if (to > 0 && to <= n) {
    const a = mapStop(to - 1), b = mapStop(Math.min(to, n - 1));
    const kk = to === n ? 1 : k, x = lerp(a.x, b.x, kk), y = lerp(a.y, b.y, kk) - 4 + Math.sin(G.mapT * 10) * 1.5;
    circle(c, x, y, 7, '#ffd23f'); circle(c, x, y, 3, '#7a4a00');
  }
  text(c, G.mapTo >= 0 ? 'THE ROAD TO THE CURE' : 'MISSION COMPLETE!', W / 2, 40, { size: 26, font: SPOOKY, color: '#7CFC4A', stroke: '#000', lw: 6 });
  if (G.mapTo >= 0) text(c, `NEXT: ${LEVELS[G.mapTo].name.toUpperCase()}`, W / 2, 70, { size: 13, color: '#ffd23f', stroke: '#000', lw: 4 });
  drawRadio(c);
}
function drawRadio(c) {
  const talk = G.mapTo >= 0 ? mapStop(G.mapTo).talk : ENDING_TALK;
  const line = talk[G.mapLine] || '', shown = line.slice(0, Math.max(0, Math.floor(G.mapChar)));
  if (G.mapT < 1.4) return;
  const x = 90, y = 404, w = W - 180, h = 104;
  fillRR(c, x, y, w, h, 16, 'rgba(10,22,14,0.92)');
  c.strokeStyle = '#7CFC4A'; c.lineWidth = 2; rr(c, x, y, w, h, 16); c.stroke();
  // the radio
  fillRR(c, x + 16, y + 18, 60, 70, 10, '#1f3a26');
  c.fillStyle = '#7CFC4A';
  for (let k = 0; k < 4; k++) c.fillRect(x + 26, y + 30 + k * 8, 40, 3);
  circle(c, x + 46, y + 74, 6, G.mapChar < line.length && Math.sin(G.time * 30) > 0 ? '#aaff88' : '#3e7a3a');
  text(c, 'COMMANDER', x + 96, y + 22, { size: 13, align: 'left', color: '#7CFC4A' });
  text(c, 'THE SUPER FORTRESS, ON THE RADIO', x + 220, y + 23, { size: 9, align: 'left', color: '#6a9a70', font: FONT });
  c.font = `16px ${BODY}`; c.fillStyle = '#e8f8e8'; c.textAlign = 'left'; c.textBaseline = 'top';
  wrapText(c, shown, x + 96, y + 40, w - 120, 21);
  if (G.mapT > MAP_SKIP && Math.sin(G.time * 5) > -0.3) text(c, touch.on ? 'TAP TO GO ON ▶' : 'PRESS ANY KEY ▶', x + w - 20, y + h - 14, { size: 10, align: 'right', color: '#9fd89a' });
}
function wrapText(c, str, x, y, maxW, lh) {
  const words = str.split(' '); let line = '', yy = y;
  for (const wd of words) {
    const t = line ? line + ' ' + wd : wd;
    if (c.measureText(t).width > maxW && line) { c.fillText(line, x, yy); line = wd; yy += lh; } else line = t;
  }
  if (line) c.fillText(line, x, yy);
}
// The city from above, drawn once: blocks, the river, a park, the army base.
function mapBase() {
  if (mapBase.cv) return mapBase.cv;
  const cv = document.createElement('canvas'); cv.width = W * RES; cv.height = H * RES;
  const c = cv.getContext('2d'); c.scale(RES, RES);
  const rnd = seeded(77);
  c.fillStyle = '#141c26'; c.fillRect(0, 0, W, H);
  // city blocks
  for (let y = 0; y < H; y += 34) for (let x = 0; x < W; x += 40) {
    if (rnd() < 0.12) continue;
    const g = 22 + rnd() * 20 | 0;
    c.fillStyle = `rgb(${g + 10},${g + 16},${g + 26})`;
    c.fillRect(x + 4, y + 4, 32, 26);
    if (rnd() < 0.25) { c.fillStyle = 'rgba(255,190,90,0.35)'; c.fillRect(x + 6 + rnd() * 24, y + 6 + rnd() * 18, 3, 3); }
  }
  // the park
  c.fillStyle = '#1e3a22'; c.fillRect(200, 360, 150, 90);
  for (let k = 0; k < 26; k++) circle(c, 210 + rnd() * 130, 370 + rnd() * 70, 5 + rnd() * 5, '#2a5a30');
  // the river
  c.strokeStyle = '#1d3f66'; c.lineWidth = 46; c.lineCap = 'round';
  c.beginPath(); c.moveTo(380, -20); c.bezierCurveTo(330, 160, 560, 250, 500, 560); c.stroke();
  c.strokeStyle = 'rgba(120,170,230,0.15)'; c.lineWidth = 2;
  for (let k = 0; k < 18; k++) { const t = k / 18; c.beginPath(); c.moveTo(380 + Math.sin(t * 9) * 10 + t * 120, t * 560); c.lineTo(390 + Math.sin(t * 9) * 10 + t * 120, t * 560 + 10); c.stroke(); }
  // broken bridges
  c.fillStyle = '#4a4a4a';
  c.fillRect(360, 120, 60, 8); c.fillRect(470, 380, 60, 8);
  c.fillStyle = '#141c26'; c.fillRect(388, 118, 8, 12); c.fillRect(495, 378, 8, 12);
  // the army base (fenced, at the right)
  c.fillStyle = '#2c3220'; c.fillRect(780, 150, 160, 220);
  c.strokeStyle = '#8a8f6a'; c.lineWidth = 2; c.setLineDash([4, 3]); c.strokeRect(780, 150, 160, 220); c.setLineDash([]);
  c.fillStyle = '#4a5236'; c.fillRect(800, 170, 50, 30); c.fillRect(870, 280, 50, 40);
  // the stadium, the power plant (cooling towers) and the airport's runway (v0.4)
  c.fillStyle = '#26303c'; c.beginPath(); c.ellipse(608, 352, 40, 20, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#245a2c'; c.beginPath(); c.ellipse(608, 352, 24, 10, 0, 0, Math.PI * 2); c.fill();
  for (const [x, y] of [[684, 372], [708, 378]]) { c.fillStyle = '#3a4048'; c.beginPath(); c.moveTo(x - 11, y + 16); c.quadraticCurveTo(x - 5, y, x - 8, y - 14); c.lineTo(x + 8, y - 14); c.quadraticCurveTo(x + 5, y, x + 11, y + 16); c.closePath(); c.fill(); }
  c.save(); c.translate(700, 90); c.rotate(-0.18); c.fillStyle = '#2a2e34'; c.fillRect(-90, -9, 180, 18);
  c.fillStyle = 'rgba(230,230,230,0.5)'; for (let x = -80; x < 80; x += 18) c.fillRect(x, -1, 10, 2); c.restore();
  // the way back to the fortress
  c.strokeStyle = 'rgba(200,200,200,0.25)'; c.lineWidth = 3; c.setLineDash([3, 6]);
  c.beginPath(); c.moveTo(0, 150); c.quadraticCurveTo(70, 190, 95, 300); c.stroke(); c.setLineDash([]);
  // a vignette
  const g = c.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 620);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.7)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  return (mapBase.cv = cv);
}
function drawStopIcon(c, icon, x, y) {
  c.save(); c.translate(x, y); c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.lineWidth = 2;
  switch (icon) {
    case 'hospital': c.fillRect(-2, -7, 4, 14); c.fillRect(-7, -2, 14, 4); break;   // a plain cross (white)
    case 'city': c.fillRect(-7, -2, 4, 9); c.fillRect(-2, -7, 4, 14); c.fillRect(3, -4, 4, 11); break;
    case 'subway': circle(c, 0, 0, 7, '#fff'); text(c, 'M', 0, 1, { size: 9, color: '#3a4250' }); break;
    case 'mall': c.fillRect(-7, -3, 14, 10); c.beginPath(); c.moveTo(-8, -3); c.lineTo(0, -8); c.lineTo(8, -3); c.closePath(); c.fill(); break;
    case 'sewer': c.beginPath(); c.arc(0, 0, 7, 0, Math.PI * 2); c.stroke(); c.fillRect(-6, -1, 12, 2); c.fillRect(-1, -6, 2, 12); break;
    case 'lab': c.beginPath(); c.moveTo(-3, -7); c.lineTo(3, -7); c.lineTo(3, -2); c.lineTo(7, 6); c.lineTo(-7, 6); c.lineTo(-3, -2); c.closePath(); c.fill(); break;
    case 'police': c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 3.2 : 7.5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); break;   // a plain star
    case 'school': c.fillRect(-7, -2, 14, 9); c.beginPath(); c.moveTo(-8, -2); c.lineTo(0, -8); c.lineTo(8, -2); c.closePath(); c.fill(); c.fillStyle = '#3a4250'; c.fillRect(-1.5, 2, 3, 5); break;
    case 'stadium': c.beginPath(); c.ellipse(0, 0, 8, 5.5, 0, 0, Math.PI * 2); c.stroke(); c.fillRect(-4, -1, 8, 2); break;
    case 'power': c.beginPath(); c.moveTo(2, -8); c.lineTo(-5, 1); c.lineTo(0, 1); c.lineTo(-2, 8); c.lineTo(5, -1); c.lineTo(0, -1); c.closePath(); c.fill(); break;   // a lightning bolt
    case 'airport': c.beginPath(); c.moveTo(0, -8); c.lineTo(1.5, -3); c.lineTo(8, 1); c.lineTo(8, 3); c.lineTo(1.5, 1); c.lineTo(1, 6); c.lineTo(3, 8); c.lineTo(-3, 8); c.lineTo(-1, 6); c.lineTo(-1.5, 1); c.lineTo(-8, 3); c.lineTo(-8, 1); c.lineTo(-1.5, -3); c.closePath(); c.fill(); break;
    case 'truck': c.fillRect(-8, -1, 11, 6); c.fillRect(3, -4, 5, 9); circle(c, -5, 6, 2.4, '#fff'); circle(c, 5, 6, 2.4, '#fff'); break;   // a pickup truck
    case 'bunker': c.beginPath(); c.arc(0, 3, 8, Math.PI, 0); c.lineTo(8, 6); c.lineTo(-8, 6); c.closePath(); c.fill(); c.fillStyle = '#3a4250'; c.fillRect(-2.5, -1, 5, 7); break;
  }
  c.restore();
}

// ---- The ending: the helicopter with the cure ----
function startEnding() {
  G.state = 'ending'; G.endT = 0; hideAll();
  Sound.play('levelup');
}
function updateEnding(dt) {
  G.endT += dt;
  while (actionQ.length) { const a = actionQ.shift(); if (G.endT > 3 && (a === 'pause' || a === 'any' || a === 'use')) endingDone(); }
  if (G.mapPress) { G.mapPress = false; if (G.endT > 3) endingDone(); }
  if (G.endT > 16) endingDone();
}
function endingDone() { if (G.state !== 'ending') return; G.state = 'title'; showWin(true); }
function drawEnding(c) {
  const t = G.endT;
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#2a3a6a'); sky.addColorStop(0.6, '#d86a4a'); sky.addColorStop(1, '#ffc46a');
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  circle(c, 720, 420 - Math.min(t, 8) * 12, 60, 'rgba(255,230,150,0.9)');   // the sun coming up
  const rnd = seeded(9);
  c.fillStyle = '#1a1626';
  for (let x = 0; x < W; x += 30) { const h = 60 + rnd() * 140; c.fillRect(x, H - h, 28, h); }
  // the helicopter
  const hx = lerp(-200, 470, clamp(t / 4, 0, 1)) + Math.sin(t * 1.3) * 6, hy = 170 + Math.sin(t * 2) * 5;
  c.save(); c.translate(hx, hy);
  c.fillStyle = '#20262e';
  c.beginPath(); c.ellipse(0, 0, 70, 26, 0, 0, Math.PI * 2); c.fill();
  c.fillRect(50, -8, 90, 12); c.fillRect(132, -26, 10, 30);
  c.fillStyle = '#8fc8ff'; c.beginPath(); c.ellipse(-36, -6, 22, 13, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#20262e'; c.fillRect(-4, -38, 8, 14);
  const blade = Math.sin(t * 40) * 110; c.fillRect(-Math.abs(blade), -40, Math.abs(blade) * 2, 4);
  c.fillRect(-50, 26, 100, 4); c.fillRect(-40, 22, 4, 8); c.fillRect(36, 22, 4, 8);
  // the rope ladder, and you on it holding the cure
  if (t > 4) {
    const len = Math.min(180, (t - 4) * 120);
    c.strokeStyle = '#c8a060'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-10, 28); c.lineTo(-10, 28 + len); c.moveTo(10, 28); c.lineTo(10, 28 + len); c.stroke();
    for (let y = 40; y < 28 + len; y += 14) { c.beginPath(); c.moveTo(-10, y); c.lineTo(10, y); c.stroke(); }
    if (t > 6) {
      const py = 28 + len - 30 - Math.max(0, t - 7) * 30;
      c.fillStyle = '#2a3a5a'; c.fillRect(-7, py, 14, 22);
      circle(c, 0, py - 6, 7, '#e8b888');
      c.fillStyle = '#7CFC4A'; c.fillRect(8, py + 4, 8, 12);   // the cure: a glowing green vial
      c.fillStyle = 'rgba(124,252,74,0.35)'; circle(c, 12, py + 10, 12);
    }
  }
  c.restore();
  if (t > 1.5) text(c, 'YOU GOT THE CURE!', W / 2, 80, { size: 50, font: SPOOKY, color: '#7CFC4A', stroke: '#000', lw: 8 });
  if (t > 3) {
    const k = Math.min(ENDING_TALK.length - 1, Math.floor((t - 3) / 3.6));
    fillRR(c, 140, 440, W - 280, 70, 14, 'rgba(10,22,14,0.9)');
    text(c, 'COMMANDER', 170, 460, { size: 12, align: 'left', color: '#7CFC4A' });
    c.font = `16px ${BODY}`; c.fillStyle = '#e8f8e8'; c.textAlign = 'left'; c.textBaseline = 'top';
    wrapText(c, ENDING_TALK[k], 170, 474, W - 330, 20);
  }
}
