'use strict';
// Every sound is made in code with the Web Audio API, so there are no sound files.
//
// Guns are built in layers like a real recording: a sharp crack, the blast, a deep boom, the mechanical parts (the
// pistol's slide, the shotgun's pump, the rifle's bolt, the revolver's cylinder), shells landing on the floor, and an
// echo off the buildings that is longer outdoors. Every gun and melee weapon has its own character (v1.0).
// Zombie voices use "formant" filters (the way a throat and mouth shape a vowel sound) fed by a gritty buzz, with a
// fast rattle on top that makes it raspy and gross. Every kind of zombie and every boss has its own voice and noises
// (ZSND, by type), and walkers one for each outfit (SKV, by skin): see "Sounds (1.0)" in CLAUDE.md.
// Sounds come out of the left or right speaker depending on where they happen around you, get quieter and duller with
// distance, and are muffled behind walls (Part 3: positions are {x, y} in the 3D world; from Part 1's js/audio.js).
// Footsteps depend on the floor (STEPS). Each place has a quiet bed of background sound (AMB), and there is music
// (save.music, made up as it plays, changing with the danger). Ambience and music are only on this device, never sent
// over Wi-Fi.

const Sound = (() => {
  let ac = null, master = null, comp = null, revIn = null, echoIn = null, meter = null, noiseBuf = null, brownBuf = null, punch = null, grit = null, warmed = false;
  const lastPlayed = {}, loops = {}, recent = [];
  let voices = 0, frame = 0, live = 0;
  // Phones and tablets have small speakers and slower chips, so they get a lighter mix:
  // - deep booms are filtered out before the limiter (the speaker can't play them, but the limiter
  //   still heard them and turned everything down after every shot, so the sound "pulsed")
  // - a shorter reverb, cheaper distortion, fewer zombie voices and fewer new sounds at once
  // - one layer of ambience, a thinner music mix
  const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const VOLUME = PHONE ? 0.7 : 0.6, MAX_VOICES = PHONE ? 3 : 5;
  const BUDGET = PHONE ? 8 : 16;   // new sounds per quarter second; when it's busy, extra zombie noises are skipped
  // Where you are (checked 10 times a second by tick()): outdoors the gunshots echo longer off the buildings.
  let envOut = false, echoK = 1, lastFloor = '';

  function curve(k) {
    const n = 2048, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    return c;
  }
  function impulse(dur, decay) {
    const len = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  function init() {
    if (ac) {
      if (ac.state === 'suspended' || ac.state === 'interrupted') ac.resume();
      if (!warmed) {   // some iPhones only switch sound on after something has really played
        warmed = true;
        try { const src = ac.createBufferSource(); src.buffer = ac.createBuffer(1, 1, 22050); src.connect(ac.destination); src.start(0); } catch (e) { /* ignore */ }
      }
      return;
    }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      comp = ac.createDynamicsCompressor();   // keeps big explosions from crackling
      comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = PHONE ? 0.12 : 0.2;
      master = ac.createGain(); master.gain.value = save.muted ? 0 : VOLUME;
      meter = ac.createAnalyser(); meter.fftSize = 1024;
      if (PHONE) {   // no deep booms on phones (see the note at the top)
        const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120; hp.Q.value = 0.7;
        master.connect(hp); hp.connect(comp);
      } else master.connect(comp);
      comp.connect(meter); meter.connect(ac.destination);
      const rev = ac.createConvolver(); rev.buffer = impulse(PHONE ? 1.1 : 2.2, 3);   // a big space
      revIn = ac.createGain(); revIn.gain.value = PHONE ? 0.35 : 0.5; revIn.connect(rev); rev.connect(master);
      echoIn = ac.createGain();                                         // echo off the buildings
      const dl = ac.createDelay(1), fb = ac.createGain(), lp = ac.createBiquadFilter();
      dl.delayTime.value = 0.26; fb.gain.value = 0.32; lp.type = 'lowpass'; lp.frequency.value = 1800;
      echoIn.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(master);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // brown noise (deep and soft) for rumbles; its ends are made to meet, so it loops without a click
      brownBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const bd = brownBuf.getChannelData(0); let last = 0;
      for (let i = 0; i < bd.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; }
      const drift = bd[bd.length - 1] - bd[0]; for (let i = 0; i < bd.length; i++) bd[i] -= drift * i / (bd.length - 1);
      punch = curve(6); grit = curve(14);
    } catch (e) { ac = null; }
  }
  function setMuted(m) {
    save.muted = m; writeSave();
    if (master) master.gain.value = m ? 0 : VOLUME;
    if (m) { for (const k in loops) stopLoop(k); ambOff(); musOff(); }
  }
  const ready = () => ac && !save.muted && ac.state !== 'closed';
  // Too many sounds starting at once? Important ones (guns, the HUD) always play; extras wait their turn.
  function busy(important) {
    const now = performance.now();
    while (recent.length && now - recent[0] > 250) recent.shift();
    if (!important && recent.length >= BUDGET) return true;
    recent.push(now); return false;
  }
  let errs = 0, lastErr = '';   // hiccups that were caught (Sound.stats() shows them, for testing)
  const oops = e => { errs++; lastErr = String(e && e.message || e).slice(0, 120); };
  function limited(name, ms) {
    const now = performance.now();
    if (lastPlayed[name] && now - lastPlayed[name] < ms) return true;
    lastPlayed[name] = now; return false;
  }
  // Stop a fade or a ramp where it is now, so a new one can start from there.
  function holdAt(p, t) { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(Math.max(0.0001, p.value), t); } }

  // ---- Building blocks ----------------------------------------------------
  // Left/right, how loud, and how dull, from a spot in the world: zombies far away are quieter and lose their high
  // sounds, and anything behind a wall (or a shut door) is muffled. A sound with no place is right in your ears.
  const NEAR = { pan: 0, vol: 1, lp: 0 };
  function where(p) {
    const me = G.me;
    if (!p || typeof p !== 'object' || !me || !G.level || !G.map) return NEAR;
    const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy);
    if (!(d >= 0.3)) return NEAR;   // right here (or not a real place)
    const side = Math.sin(angDiff(me.a, Math.atan2(dy, dx)));   // -1 = on your left, 1 = on your right
    let vol = clamp(1.15 - d / 16, 0.08, 1), lp = 0;
    if (d > 1.2 && d < 40 && typeof canSee === 'function' && !canSee(me.x, me.y, p.x, p.y)) { lp = clamp(2400 - d * 60, 700, 2400); vol *= 0.8; }
    else if (d > 7) lp = clamp(19000 - (d - 7) * 1200, 3500, 19000);
    return { pan: clamp(side, -1, 1) * 0.75, vol, lp };
  }
  // Every sound gets its own little mixer. It is unplugged once the sound is over (life seconds, longer than
  // any sound), or the phone keeps them all and slows down as the fight goes on. Loops unplug it themselves.
  function bus(x, vol = 1, wet = 0.25, echo = 0, life = PHONE ? 2.6 : 3.5) {   // phones unplug sooner (big fights make lots of sounds at once)
    const w = where(x), g = ac.createGain(); g.gain.value = vol * w.vol;
    let out = g;
    const parts = [g];
    if (w.lp && w.lp < 18000) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = w.lp; f.Q.value = 0.4; out.connect(f); out = f; parts.push(f); }
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = w.pan; out.connect(p); out = p; parts.push(p); }
    out.connect(master);
    if (wet) { const s = ac.createGain(); s.gain.value = wet; out.connect(s); s.connect(revIn); parts.push(s); }
    if (echo) { const s = ac.createGain(); s.gain.value = echo * echoK; out.connect(s); s.connect(echoIn); parts.push(s); }
    live++;
    g.unplug = () => { if (!g.unplugged) { g.unplugged = true; live--; parts.forEach(n => n.disconnect()); } };
    if (life) setTimeout(g.unplug, life * 1000);
    return g;
  }
  function shaper(dst, c) { const s = ac.createWaveShaper(); s.curve = c; s.oversample = PHONE ? 'none' : '2x'; s.connect(dst); return s; }
  // A burst of filtered static (o.brown = deep brown noise; o.sus = hold the level until that part of the sound).
  function nz(dst, o) {
    const t = ac.currentTime + (o.at || 0), dur = o.dur, buf = o.brown ? brownBuf : noiseBuf;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = dur > buf.duration - 0.1;
    const f = ac.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7;
    f.frequency.setValueAtTime(o.f0, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + (o.atk || 0.001));
    if (o.sus) g.gain.setValueAtTime(o.vol, t + dur * o.sus);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dst);
    src.start(t, src.loop ? 0 : Math.random() * Math.max(0, buf.duration - 0.1 - dur), dur + 0.05);
  }
  // A tone that slides from one pitch to another.
  function osc(dst, o) {
    const t = ac.currentTime + (o.at || 0), dur = o.dur;
    const s = ac.createOscillator(); s.type = o.type || 'sine';
    s.frequency.setValueAtTime(o.f0, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + (o.atk || 0.003));
    if (o.sus) g.gain.setValueAtTime(o.vol, t + dur * o.sus);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(g); g.connect(dst); s.start(t); s.stop(t + dur + 0.05);
  }
  const click = (dst, at, f, vol, q = 9) => nz(dst, { at, dur: 0.035, type: 'bandpass', f0: f, q, vol });
  function tink(dst, at, vol) {   // a brass shell bouncing on the floor
    osc(dst, { at, dur: 0.09, f0: 3200 + Math.random() * 600, vol });
    osc(dst, { at, dur: 0.07, f0: 5100 + Math.random() * 500, vol: vol * 0.6 });
  }
  function hull(dst, at, vol) {   // a plastic shotgun shell: a dull tok, then a smaller one
    osc(dst, { type: 'triangle', at, dur: 0.06, f0: 900 + Math.random() * 120, f1: 700, vol });
    osc(dst, { type: 'triangle', at: at + 0.11, dur: 0.05, f0: 960, f1: 760, vol: vol * 0.55 });
  }
  function lowpass(dst, f, q = 0.7) { const n = ac.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = f; n.Q.value = q; n.connect(dst); return n; }

  // ---- Guns ---------------------------------------------------------------
  // r = a little random difference in pitch, so a burst from an automatic doesn't sound like a copy machine.
  const GUNS = {
    pistol(x) {   // the 9mm: a crisp, snappy crack, the slide snapping back and forward, a brass shell
      const b = bus(x, 0.8, 0.22, 0.14), p = shaper(b, punch), r = rand(0.95, 1.05);
      nz(p, { dur: 0.008, type: 'highpass', f0: 3200 * r, vol: 1.1 });
      nz(p, { dur: 0.11, type: 'bandpass', f0: 1900 * r, f1: 600, q: 0.7, vol: 1 });
      osc(p, { dur: 0.1, f0: 210 * r, f1: 70, vol: 0.65 });
      click(b, 0.045, 3400, 0.8, 6); click(b, 0.08, 2200, 0.7, 6);
      tink(b, 0.35 + Math.random() * 0.1, 0.03);
    },
    magnum(x) {   // the .44: an enormous BANG with the steel ringing, a long echo, then the hammer cocks and the cylinder turns
      const b = bus(x, 1.1, 0.42, 0.5), p = shaper(b, punch);
      nz(p, { dur: 0.018, type: 'highpass', f0: 1600, vol: 1.5 });
      nz(p, { dur: 0.5, f0: 5500, f1: 140, vol: 1.3 });
      osc(p, { dur: 0.55, f0: 85, f1: 26, vol: 1.5 });
      osc(b, { dur: 0.7, f0: 48, f1: 22, vol: 0.8 });
      osc(b, { type: 'triangle', dur: 0.35, f0: 1250, f1: 1180, vol: 0.05 });
      click(b, 0.42, 1700, 0.9); click(b, 0.5, 2600, 0.6, 12);
    },
    glaunch(x) {   // the Flare Gun: a hollow POMF, the flare fizzing away, then it's broken open for the next one
      const b = bus(x, 0.85, 0.25, 0.15), p = shaper(b, punch);
      osc(p, { dur: 0.13, f0: 240, f1: 90, vol: 1 });
      nz(p, { dur: 0.08, type: 'bandpass', f0: 900, f1: 400, q: 1.2, vol: 0.9 });
      nz(b, { at: 0.03, dur: 0.9, type: 'highpass', f0: 2500, f1: 5000, vol: 0.28, atk: 0.04 });
      nz(b, { at: 0.03, dur: 0.7, type: 'bandpass', f0: 1200, f1: 500, q: 2, vol: 0.25, atk: 0.06 });
      click(b, 0.55, 1300, 1);
    },
    shotgun(x) {   // the pump shotgun: a huge wide blast, then the pump (shk-CHK) and a plastic shell on the floor
      if (x && x.weapon === 'autoshotgun') return GUNS.autoshotgun(x);   // until weapons.js names it 'autoshotgun'
      const b = bus(x, 1, 0.38, 0.32), p = shaper(b, punch), r = rand(0.96, 1.04);
      nz(p, { dur: 0.014, type: 'highpass', f0: 2200, vol: 1.3 });
      nz(p, { dur: 0.34, f0: 5200 * r, f1: 220, vol: 1.2 });
      osc(p, { dur: 0.34, f0: 110 * r, f1: 34, vol: 1.3 });
      osc(b, { dur: 0.5, f0: 55, f1: 28, vol: 0.75 });
      nz(b, { at: 0.34, dur: 0.09, type: 'bandpass', f0: 2200, f1: 1500, q: 2, vol: 0.28 });
      click(b, 0.37, 1500, 1.2); click(b, 0.5, 1050, 1.4);
      nz(b, { at: 0.5, dur: 0.05, type: 'bandpass', f0: 600, q: 1.5, vol: 0.4 });
      hull(b, 0.8, 0.07);
    },
    autoshotgun(x) {   // tighter and punchier, no pump: the bolt slams back and forward by itself
      const b = bus(x, 0.95, 0.3, 0.22), p = shaper(b, punch), r = rand(0.95, 1.05);
      nz(p, { dur: 0.01, type: 'highpass', f0: 2600, vol: 1.2 });
      nz(p, { dur: 0.2, f0: 6000 * r, f1: 380, vol: 1.05 });
      osc(p, { dur: 0.18, f0: 135 * r, f1: 46, vol: 1.15 });
      click(b, 0.06, 2100, 0.9); click(b, 0.1, 1500, 0.7);
      if (Math.random() < 0.35) hull(b, 0.45, 0.05);
    },
    smg(x) {   // a thin, papery pop and the bolt clattering: brrrt
      const b = bus(x, 0.7, 0.16, 0.07), p = shaper(b, punch), r = rand(0.93, 1.07);
      nz(p, { dur: 0.006, type: 'highpass', f0: 3600 * r, vol: 0.9 });
      nz(p, { dur: 0.055, type: 'bandpass', f0: 2400 * r, f1: 1100, q: 0.8, vol: 0.85 });
      osc(p, { dur: 0.045, f0: 230 * r, f1: 95, vol: 0.45 });
      click(b, 0.025, 4200 * r, 0.35, 5);
      if (Math.random() < 0.15) tink(b, 0.4, 0.018);
    },
    rifle(x) {   // the 7.62: a supersonic CRACK, a meaty bark and the bolt carrier slamming
      const b = bus(x, 0.95, 0.28, 0.22), p = shaper(b, punch), r = rand(0.96, 1.04);
      nz(p, { dur: 0.006, type: 'highpass', f0: 4200, vol: 1.3 });
      nz(p, { dur: 0.16, f0: 7000 * r, f1: 380, vol: 1 });
      osc(p, { dur: 0.15, f0: 125 * r, f1: 40, vol: 1 });
      nz(b, { at: 0.012, dur: 0.04, type: 'bandpass', f0: 1100, q: 2, vol: 0.5 });
      click(b, 0.05, 2800, 0.55, 7);
      if (Math.random() < 0.3) tink(b, 0.48, 0.03);
    },
    mini(x) {   // the minigun: each shot short and buzzy (its motor is a loop: startLoop 'mini')
      const b = bus(x, 0.55, 0.12, 0.04), p = shaper(b, punch), r = rand(0.9, 1.1);
      nz(p, { dur: 0.005, type: 'highpass', f0: 3000 * r, vol: 0.85 });
      nz(p, { dur: 0.04, f0: 3800 * r, f1: 1300, vol: 0.6 });
      osc(p, { dur: 0.04, f0: 160 * r, f1: 80, vol: 0.55 });
    },
    // The mounted machine gun (js/turret.js): 11 shots a second, so each is short, deep and punchy (not tiring held down)
    turret(x) {
      const b = bus(x, 0.62, 0.16, 0.1), p = shaper(b, punch), r = rand(0.94, 1.06);
      nz(p, { dur: 0.006, type: 'highpass', f0: 2600 * r, vol: 0.75 });
      nz(p, { dur: 0.07, f0: 3000 * r, f1: 500, vol: 0.75 });
      osc(p, { dur: 0.09, f0: 95 * r, f1: 40, vol: 0.95 });
      click(b, 0.03, 1700 * r, 0.3, 5);                                    // the belt feeding
      if (Math.random() < 0.1) tink(b, 0.3, 0.02);
    },
    turretmount(x) {   // getting on or off it: a heavy metal clunk, the gun swinging on its mount, the latch
      const b = bus(x, 0.8, 0.25), p = shaper(b, punch);
      osc(p, { dur: 0.15, f0: 130, f1: 60, vol: 0.8 }); nz(p, { dur: 0.06, type: 'bandpass', f0: 900, q: 1.5, vol: 0.8 });
      osc(b, { type: 'triangle', at: 0.01, dur: 0.3, f0: 640, f1: 620, vol: 0.12 }); osc(b, { at: 0.01, dur: 0.2, f0: 1770, vol: 0.04 });
      click(b, 0.12, 2200, 1.2); click(b, 0.2, 1500, 1.4);
    },
    overheat(x) {   // too hot: a burst of steam hissing off the barrel and a warning ping-ping
      const b = bus(x, 0.75, 0.3);
      nz(b, { dur: 1.3, type: 'highpass', f0: 2600, f1: 4200, vol: 0.5, atk: 0.02, sus: 0.3 });
      nz(b, { dur: 1, type: 'bandpass', f0: 1200, f1: 700, q: 0.9, vol: 0.35, atk: 0.02 });
      [0, 0.18].forEach(at => osc(b, { type: 'triangle', at, dur: 0.16, f0: 1760, vol: 0.25 }));
      osc(b, { type: 'square', at: 0.36, dur: 0.22, f0: 880, vol: 0.06 });
    },
    rocket(x) {   // the tube kicks, the motor lights with a crack and roars off into the distance
      const b = bus(x, 0.95, 0.32, 0.25), p = shaper(b, punch);
      osc(p, { dur: 0.2, f0: 95, f1: 38, vol: 1.1 });
      nz(p, { dur: 0.06, f0: 3500, f1: 700, vol: 0.9 });
      nz(b, { at: 0.02, dur: 1.1, type: 'bandpass', f0: 600, f1: 2800, q: 1, vol: 0.75, atk: 0.04 });
      nz(b, { at: 0.3, dur: 0.9, type: 'bandpass', f0: 2600, f1: 700, q: 1.5, vol: 0.4, atk: 0.1 });
      osc(b, { type: 'sawtooth', at: 0.05, dur: 0.9, f0: 340, f1: 180, vol: 0.04, atk: 0.1 });
    },
    laser(x) {   // the Laser Cannon: a quick charge, a huge PEW-VWOOM, crackling as it fades
      const b = bus(x, 0.7, 0.38, 0.12);
      osc(b, { dur: 0.07, f0: 600, f1: 2400, vol: 0.18 });
      osc(b, { type: 'sawtooth', at: 0.05, dur: 0.32, f0: 2200, f1: 110, vol: 0.45 });
      osc(b, { type: 'square', at: 0.05, dur: 0.26, f0: 1100, f1: 65, vol: 0.2 });
      osc(b, { at: 0.05, dur: 0.45, f0: 120, f1: 38, vol: 0.6 });
      nz(b, { at: 0.05, dur: 0.16, type: 'highpass', f0: 3800, vol: 0.4 });
      for (let i = 0; i < 5; i++) nz(b, { at: 0.15 + Math.random() * 0.35, dur: 0.015, type: 'highpass', f0: 4000 + Math.random() * 3000, vol: 0.3 });
    },
    // Melee swings (sound) and hits (hit), WEAPONS in js/weapons.js
    jab(x) { const b = bus(x, 0.6, 0.1), r = rand(0.9, 1.1); nz(b, { dur: 0.1, type: 'bandpass', f0: 900 * r, f1: 2000 * r, q: 1.8, vol: 0.75, atk: 0.02 }); tink(b, 0.01, 0.015); },   // brass knuckles: a quick whoosh, a little jingle
    sword(x) { const b = bus(x, 0.7, 0.15), r = rand(0.92, 1.08); nz(b, { dur: 0.18, type: 'bandpass', f0: 1800 * r, f1: 4500 * r, q: 2.2, vol: 0.9, atk: 0.05 }); osc(b, { type: 'triangle', at: 0.05, dur: 0.2, f0: 2600 * r, vol: 0.02 }); },   // the machete: a thin, high swish
    bat(x) { const b = bus(x, 0.7, 0.15), r = rand(0.92, 1.08); nz(b, { dur: 0.24, type: 'bandpass', f0: 300 * r, f1: 1100 * r, q: 1.2, vol: 1, atk: 0.07 }); },   // a wide, low whoosh
    axe(x) { const b = bus(x, 0.85, 0.18), r = rand(0.92, 1.08); nz(b, { dur: 0.32, type: 'bandpass', f0: 220 * r, f1: 900 * r, q: 1.1, vol: 1, atk: 0.1 }); nz(b, { dur: 0.15, type: 'bandpass', f0: 700, q: 1, vol: 0.25, atk: 0.04 }); },   // heavy and slow, with a breath out
    saber(x) {   // the Laser Sword: VWOOM, going up as it swings and down as it ends
      const b = bus(x, 0.7, 0.25), r = rand(0.95, 1.05);
      osc(b, { type: 'sawtooth', dur: 0.14, f0: 95 * r, f1: 165 * r, vol: 0.4, atk: 0.02 });
      osc(b, { type: 'sawtooth', at: 0.1, dur: 0.18, f0: 165 * r, f1: 90 * r, vol: 0.35 });
      osc(b, { type: 'sawtooth', dur: 0.26, f0: 97 * r, f1: 150 * r, vol: 0.22, atk: 0.02 });
      nz(b, { dur: 0.22, type: 'bandpass', f0: 700, f1: 1900, q: 3, vol: 0.5 });
    },
    punch(x) { const b = bus(x, 0.9, 0.15), p = shaper(b, punch); osc(p, { dur: 0.1, f0: 150, f1: 70, vol: 0.9 }); nz(p, { dur: 0.05, type: 'bandpass', f0: 1100, q: 1.2, vol: 0.9 }); click(b, 0, 2600, 0.6); nz(b, { at: 0.01, dur: 0.03, type: 'highpass', f0: 3000, vol: 0.25 }); },   // a meaty thump with a brass clack
    slice(x) { const b = bus(x, 0.8, 0.15), p = shaper(b, punch); nz(p, { dur: 0.08, type: 'bandpass', f0: 3000, f1: 1200, q: 1.8, vol: 0.9 }); osc(p, { dur: 0.1, f0: 190, f1: 90, vol: 0.5 }); nz(b, { at: 0.03, dur: 0.12, type: 'bandpass', f0: 800, f1: 400, q: 1.2, vol: 0.5 }); },   // the machete: a sharp SHHK and a wet thud
    bonk(x) { const b = bus(x, 0.8, 0.2); osc(b, { type: 'triangle', dur: 0.12, f0: 620, f1: 420, vol: 0.55 }); osc(b, { type: 'triangle', dur: 0.08, f0: 1260, f1: 1100, vol: 0.12 }); nz(b, { dur: 0.05, type: 'bandpass', f0: 1800, q: 2, vol: 0.7 }); osc(b, { at: 0.01, dur: 0.1, f0: 120, f1: 60, vol: 0.4 }); },   // a hollow wooden TOK
    chop(x) { const b = bus(x, 0.9, 0.2), p = shaper(b, punch); nz(p, { dur: 0.09, type: 'bandpass', f0: 1400, f1: 500, q: 1.5, vol: 1 }); osc(p, { dur: 0.16, f0: 140, f1: 60, vol: 0.8 }); for (let i = 0; i < 2; i++) click(b, 0.03 + Math.random() * 0.06, 900 + Math.random() * 900, 0.5, 4); },   // a heavy, crunchy CHOP
    saberhit(x) {   // the Laser Sword cutting: a sizzle and a crackle
      const b = bus(x, 0.75, 0.2);
      nz(b, { dur: 0.25, type: 'highpass', f0: 3000, f1: 5000, vol: 0.5, atk: 0.005 });
      osc(b, { type: 'sawtooth', dur: 0.18, f0: 240, f1: 120, vol: 0.18 });
      nz(b, { dur: 0.06, type: 'bandpass', f0: 1200, q: 1.5, vol: 0.7 });
      for (let i = 0; i < 4; i++) nz(b, { at: Math.random() * 0.15, dur: 0.012, type: 'highpass', f0: 3000 + Math.random() * 3000, vol: 0.5 });
    },
    // Part 1's guns (kept: a Wi-Fi friend may still send their names)
    hcannon(x) { GUNS.magnum(x); },
    sniper(x) {
      const b = bus(x, 1.1, 0.4, 0.45), p = shaper(b, punch);
      nz(p, { dur: 0.016, type: 'highpass', f0: 1800, vol: 1.4 }); nz(p, { dur: 0.42, f0: 7500, f1: 150, vol: 1.2 }); osc(p, { dur: 0.55, f0: 95, f1: 28, vol: 1.3 });
      click(b, 0.5, 2300, 1.0); nz(b, { at: 0.55, dur: 0.08, type: 'bandpass', f0: 3000, f1: 2000, q: 3, vol: 0.25 }); click(b, 0.66, 1500, 1.2); tink(b, 0.9, 0.05);
    },
    bolt(x) { GUNS.sniper(x); },
    aa12(x) { GUNS.autoshotgun(x); },
    glauncher(x) { GUNS.glaunch(x); },
    quad(x) { GUNS.rocket(x); },
    crossbow(x) { const b = bus(x, 0.8, 0.2, 0.05); osc(b, { type: 'triangle', dur: 0.18, f0: 190, f1: 90, vol: 0.6 }); nz(b, { dur: 0.03, type: 'bandpass', f0: 2500, q: 4, vol: 1 }); click(b, 0.45, 1600, 0.8); },
    plasma(x) { const b = bus(x, 0.6, 0.3, 0.1); osc(b, { type: 'sawtooth', dur: 0.16, f0: 520, f1: 1500, vol: 0.32 }); osc(b, { dur: 0.2, f0: 220, f1: 90, vol: 0.5 }); nz(b, { dur: 0.1, type: 'bandpass', f0: 3000, f1: 1200, q: 2, vol: 0.5 }); },
    hammer(x) { GUNS.axe(x); },
    // Explosions
    boom(x) {
      const b = bus(x, 1.2, 0.5, 0.35), p = shaper(b, grit);
      nz(p, { dur: 0.025, type: 'highpass', f0: 900, vol: 1.2 });
      nz(p, { dur: 1.4, f0: 3200, f1: 60, vol: 1.3 });
      osc(b, { dur: 1.0, f0: 75, f1: 20, vol: 1.4 });
      for (let i = 0; i < 9; i++) nz(b, { at: 0.12 + Math.random() * 0.8, dur: 0.02, type: 'bandpass', f0: 2000 + Math.random() * 3500, q: 4, vol: 0.4 }); // debris
    },
    bigboom(x) {   // the biggest boom there is
      const b = bus(x, 1.35, 0.55, 0.4), p = shaper(b, grit);
      nz(p, { dur: 0.03, type: 'highpass', f0: 800, vol: 1.3 });
      nz(p, { dur: 1.7, f0: 2600, f1: 45, vol: 1.4 });
      osc(b, { dur: 1.4, f0: 60, f1: 18, vol: 1.6 });
      osc(p, { dur: 0.5, f0: 110, f1: 35, vol: 1.1 });
      for (let i = 0; i < 12; i++) nz(b, { at: 0.15 + Math.random() * 1.1, dur: 0.025, type: 'bandpass', f0: 1500 + Math.random() * 4000, q: 4, vol: 0.4 });
    },
    smash(x) {   // wood and plastic breaking: a crunch, a thud and bits rattling down
      const b = bus(x, 0.9, 0.25), p = shaper(b, punch);
      nz(p, { dur: 0.16, type: 'bandpass', f0: 900, f1: 400, q: 0.9, vol: 1 }); osc(p, { dur: 0.14, f0: 120, f1: 55, vol: 0.7 });
      for (let i = 0; i < 4; i++) click(b, 0.05 + Math.random() * 0.25, 900 + Math.random() * 1500, 0.5, 5);
    },
    windup(x) { const b = bus(x, 0.6, 0.2); osc(b, { type: 'sawtooth', dur: 0.6, f0: 220, f1: 660, vol: 0.18, atk: 0.3 }); nz(b, { dur: 0.6, type: 'bandpass', f0: 600, f1: 2200, q: 2, vol: 0.25, atk: 0.4 }); },   // a rising whine: something's coming
    headshot(x) { const b = bus(x, 0.8, 0.15), p = shaper(b, punch); nz(p, { dur: 0.07, type: 'bandpass', f0: 1600, f1: 700, q: 1.4, vol: 0.9 }); osc(p, { dur: 0.08, f0: 260, f1: 120, vol: 0.5 }); osc(b, { type: 'triangle', at: 0.02, dur: 0.12, f0: 1400, f1: 1800, vol: 0.12 }); },   // a crunch and a little ding
    ping() { const b = bus(undefined, 0.35, 0.2); osc(b, { type: 'sine', dur: 0.12, f0: 880, vol: 0.3 }); osc(b, { type: 'sine', at: 0.09, dur: 0.2, f0: 1320, vol: 0.28 }); },   // a soft two-note chime: a tip or a new objective
    rummage(x) { const b = bus(x, 0.5, 0.1); for (let i = 0; i < 5; i++) nz(b, { at: i * 0.12 + Math.random() * 0.05, dur: 0.09, type: 'bandpass', f0: 1200 + Math.random() * 1600, q: 1.2, vol: 0.35 }); },   // digging through stuff
    ricochet(x) { const b = bus(x, 0.35, 0.15); const f = 2600 + Math.random() * 1800; osc(b, { type: 'triangle', dur: 0.16, f0: f, f1: f * 0.55, vol: 0.12 }); nz(b, { dur: 0.025, type: 'highpass', f0: 3000, vol: 0.4 }); },   // pyew
    toss(x) {   // pin out (ping!) and a whoosh
      const b = bus(x, 0.9, 0.12);
      click(b, 0, 3400, 1.2, 12); osc(b, { at: 0.01, dur: 0.14, f0: 3900, vol: 0.1 });
      nz(b, { at: 0.05, dur: 0.22, type: 'bandpass', f0: 600, f1: 1500, q: 1.4, vol: 1, atk: 0.04 });
    },
    clink(x) { const b = bus(x, 0.8, 0.15); tink(b, 0, 0.16); nz(b, { dur: 0.04, type: 'bandpass', f0: 1800, q: 3, vol: 0.8 }); },   // a grenade bouncing
    beep(x) { const b = bus(x, 0.9, 0.1); [0, 0.11, 0.22].forEach(at => osc(b, { type: 'square', at, dur: 0.06, f0: 1760, vol: 0.4 })); },   // stuck on!
    frag(x) {   // a boom, and metal pieces zinging away
      GUNS.boom(x);
      const b = bus(x, 0.55, 0.35);
      for (let i = 0; i < 6; i++) { const f = 2400 + Math.random() * 2000; osc(b, { type: 'triangle', at: 0.03 + Math.random() * 0.25, dur: 0.13, f0: f, f1: f * 0.45, vol: 0.07 }); }
    },
    acid(x) {   // splash and a long hiss
      const b = bus(x, 0.95, 0.3, 0.1), p = shaper(b, grit);
      nz(p, { dur: 0.35, f0: 1400, f1: 80, vol: 1.1 }); osc(b, { dur: 0.25, f0: 130, f1: 45, vol: 0.8 });
      nz(b, { at: 0.1, dur: 1.6, type: 'highpass', f0: 3500, vol: 0.32, atk: 0.15 });
      for (let i = 0; i < 4; i++) nz(b, { at: 0.2 + Math.random() * 1.0, dur: 0.05, type: 'bandpass', f0: 500 + Math.random() * 700, q: 4, vol: 0.35 });   // bubbles
    },
    freeze(x) {   // whoomp, then shimmering frost
      const b = bus(x, 0.95, 0.5, 0.2);
      nz(b, { dur: 0.05, type: 'highpass', f0: 2500, vol: 1 }); osc(b, { dur: 0.3, f0: 90, f1: 40, vol: 0.9 });
      nz(b, { dur: 0.9, type: 'highpass', f0: 6000, f1: 2500, vol: 0.4, atk: 0.02 });
      [2093, 2637, 3136, 3951].forEach((f, i) => osc(b, { type: 'triangle', at: 0.05 + i * 0.06, dur: 0.5, f0: f, vol: 0.08 }));
    },
    crack(x) {   // a riot shield breaking
      const b = bus(x, 0.55, 0.2);
      nz(b, { dur: 0.05, type: 'highpass', f0: 3000, vol: 0.8 });
      for (let i = 0; i < 3; i++) nz(b, { at: 0.03 + i * 0.04, dur: 0.03, type: 'bandpass', f0: 2500 + i * 900, q: 5, vol: 0.5 });
    },
    clang(x) { const b = bus(x, 0.6, 0.3), f = rand(1700, 1900); osc(b, { type: 'triangle', dur: 0.25, f0: f, f1: f * 0.95, vol: 0.25 }); osc(b, { dur: 0.3, f0: f * 1.5, vol: 0.15 }); nz(b, { dur: 0.06, type: 'highpass', f0: 3000, vol: 0.5 }); },
    thud(x) { const b = bus(x, 1, 0.3, 0.15), p = shaper(b, punch); osc(p, { dur: 0.35, f0: 90, f1: 30, vol: 1.3 }); nz(p, { dur: 0.25, f0: 1200, f1: 80, vol: 1 }); },
    zap(x) {   // an electric ZZT with crackles (sparks, the Live Wire)
      if (x && x.weapon === 'saber' && x.ammo) return GUNS.saberhit(x);   // until weapons.js names the sword's hit 'saberhit'
      const b = bus(x, 0.6, 0.2);
      osc(b, { type: 'square', dur: 0.12, f0: 1400, f1: 300, vol: 0.2 }); nz(b, { dur: 0.1, type: 'highpass', f0: 3500, vol: 0.5 });
      for (let i = 0; i < 3; i++) nz(b, { at: Math.random() * 0.12, dur: 0.01, type: 'highpass', f0: 4000 + Math.random() * 3000, vol: 0.45 });
    },
    splat(x) {   // a bloater bursting, a body being eaten
      const b = bus(x, 1, 0.3, 0.1), p = shaper(b, grit);
      nz(p, { dur: 0.5, f0: 1200, f1: 60, vol: 1.2 });
      osc(b, { dur: 0.3, f0: 140, f1: 40, vol: 0.8 });
      for (let i = 0; i < 5; i++) nz(b, { at: 0.05 + Math.random() * 0.4, dur: 0.05, type: 'bandpass', f0: 300 + Math.random() * 600, q: 3, vol: 0.5 });
    },
  };

  // Changing weapons: each one comes up with its own sound (swap), and an empty gun clicks in its own way (dryfire).
  // id = the weapon; when it isn't given, the one in this player's hands (only this device's player plays these).
  const weaponIn = id => (typeof id === 'string' && typeof WEAPONS !== 'undefined' && own(WEAPONS, id) ? id : (G.me && G.me.weapon) || 'pistol');
  const RAISE = table({
    knuckles: b => { tink(b, 0, 0.06); click(b, 0.05, 2600, 0.5, 6); },                       // brass jingling
    machete: b => { nz(b, { dur: 0.22, type: 'bandpass', f0: 2500, f1: 6000, q: 3, vol: 0.4, atk: 0.04 }); osc(b, { type: 'triangle', at: 0.08, dur: 0.4, f0: 3300, vol: 0.04 }); },   // shhing!
    bat: b => { osc(b, { type: 'triangle', dur: 0.07, f0: 500, f1: 380, vol: 0.3 }); nz(b, { dur: 0.1, type: 'bandpass', f0: 600, q: 1, vol: 0.4 }); },   // into the hand: tok
    axe: b => { nz(b, { dur: 0.12, f0: 500, f1: 120, vol: 0.6 }); osc(b, { type: 'triangle', at: 0.04, dur: 0.35, f0: 1900, vol: 0.04 }); },   // heavy, the head rings a little
    saber: b => {   // pshh-VWOOM: it switches on
      osc(b, { type: 'sawtooth', dur: 0.4, f0: 40, f1: 95, vol: 0.3, atk: 0.05 }); osc(b, { type: 'sawtooth', dur: 0.4, f0: 41, f1: 97, vol: 0.25, atk: 0.05 });
      nz(b, { dur: 0.35, type: 'bandpass', f0: 400, f1: 2500, q: 2, vol: 0.4, atk: 0.03 });
    },
    pistol: b => { click(b, 0, 2800, 1.6); click(b, 0.09, 1900, 2); },                         // the slide back and forward
    flaregun: b => { click(b, 0, 1500, 1.8); click(b, 0.08, 2200, 1); },                       // snapped shut
    magnum: b => { for (let i = 0; i < 6; i++) click(b, i * 0.035, 3000 + i * 80, 0.8, 12); click(b, 0.25, 1500, 1.8); },   // the cylinder spins and clicks shut
    shotgun: b => { nz(b, { dur: 0.08, type: 'bandpass', f0: 2200, f1: 1500, q: 2, vol: 0.4 }); click(b, 0.02, 1500, 2); click(b, 0.14, 1050, 2.4); },   // shk-CHK
    autoshotgun: b => { click(b, 0, 1800, 2); nz(b, { at: 0.04, dur: 0.06, type: 'bandpass', f0: 2600, q: 2, vol: 0.35 }); click(b, 0.12, 1300, 2.2); },   // the charging handle
    smg: b => { click(b, 0, 1200, 1.6); click(b, 0.16, 3000, 1.2); click(b, 0.22, 2100, 1.6); },   // the magazine in, then the bolt
    rifle: b => { click(b, 0, 1000, 2); nz(b, { at: 0.17, dur: 0.07, type: 'bandpass', f0: 2600, f1: 1800, q: 2, vol: 0.4 }); click(b, 0.24, 1700, 2.4); },
    minigun: b => { osc(b, { type: 'sawtooth', dur: 0.45, f0: 40, f1: 140, vol: 0.12, atk: 0.1 }); click(b, 0, 1400, 1.5); },   // the motor whirrs
    flamer: b => { click(b, 0, 2600, 1.2, 12); nz(b, { at: 0.06, dur: 0.3, type: 'bandpass', f0: 400, f1: 1200, q: 1, vol: 0.5, atk: 0.03 }); },   // the pilot light: tick, fwoomp
    rocket: b => { nz(b, { dur: 0.12, f0: 400, f1: 100, vol: 0.6 }); click(b, 0.12, 1300, 2); },   // onto the shoulder, the latch
    laser: b => { osc(b, { dur: 0.45, f0: 180, f1: 1700, vol: 0.12, atk: 0.05 }); osc(b, { type: 'square', at: 0.42, dur: 0.07, f0: 2100, vol: 0.08 }); },   // powering up, then a ready beep
  });
  function dryfire(x, id) {
    const w = weaponIn(id), b = bus(x, 0.7, 0.05);
    if (w === 'minigun') { osc(b, { type: 'sawtooth', dur: 0.5, f0: 150, f1: 50, vol: 0.12 }); click(b, 0, 1500, 1); }                 // it spins, nothing comes out
    else if (w === 'flamer') { nz(b, { dur: 0.25, type: 'bandpass', f0: 900, f1: 300, q: 1, vol: 0.4 }); click(b, 0, 2400, 0.8); }  // pff: no fuel
    else if (w === 'laser') osc(b, { type: 'square', dur: 0.18, f0: 600, f1: 160, vol: 0.08 });                                       // a power-down blip
    else if (w === 'shotgun' || w === 'autoshotgun' || w === 'rocket' || w === 'flaregun') { click(b, 0, 1100, 2.2); click(b, 0.03, 2200, 0.8, 6); }   // a heavy clack
    else click(b, 0, 2600, 1.6, 12);                                                                                                // click
  }

  // ---- Sounds that keep going: the flamethrower roar, the minigun motor, the sword's hum, the truck engine ----
  function startLoop(kind, x) {
    const b = bus(x, 1, 0.2, 0, 0), t = ac.currentTime, parts = [];
    let tune = null, spin = null;
    const env = ac.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + 0.08); env.connect(b);
    if (kind === 'flame' || kind === 'inferno') {   // inferno = a deeper, louder roar
      const big = kind === 'inferno';
      const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = big ? 850 : 1100;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = big ? 290 : 380; bp.Q.value = 0.8;
      const g1 = ac.createGain(); g1.gain.value = big ? 1.1 : 0.9; const g2 = ac.createGain(); g2.gain.value = big ? 0.8 : 0.6;
      const flutter = ac.createGain(); flutter.gain.value = 0.75;
      const lfo = ac.createOscillator(); lfo.frequency.value = 11; const lg = ac.createGain(); lg.gain.value = 0.25;
      lfo.connect(lg); lg.connect(flutter.gain);
      src.connect(lp); lp.connect(g1); g1.connect(flutter); src.connect(bp); bp.connect(g2); g2.connect(flutter); flutter.connect(env);
      src.start(); lfo.start(); parts.push(src, lfo);
      click(b, 0, 2600, 0.8, 12);                                                            // the igniter
      nz(b, { dur: 0.3, type: 'bandpass', f0: 300, f1: 1800, q: 1, vol: 0.6, atk: 0.02 });  // fwoosh as it lights
    } else if (kind === 'hum') {   // the laser sword's low hum
      const o1 = ac.createOscillator(), o2 = ac.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'sawtooth'; o1.frequency.value = 88; o2.frequency.value = 90.5;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340;
      const g = ac.createGain(); g.gain.value = 0.05;
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(env);
      o1.start(); o2.start(); parts.push(o1, o2);
    } else if (kind === 'engine') {   // a truck engine: tune(r) revs it up with the speed (r = 0..1)
      const o1 = ac.createOscillator(), o2 = ac.createOscillator(), lfo = ac.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 55; o2.frequency.value = 110.5; lfo.frequency.value = 22;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
      const g = ac.createGain(); g.gain.value = 0.07; const lg = ac.createGain(); lg.gain.value = 0.03;
      lfo.connect(lg); lg.connect(g.gain);   // the chug-chug
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(env);
      o1.start(); o2.start(); lfo.start(); parts.push(o1, o2, lfo);
      tune = r => { const tt = ac.currentTime; o1.frequency.setTargetAtTime(55 + r * 75, tt, 0.15); o2.frequency.setTargetAtTime(110.5 + r * 150, tt, 0.15); lfo.frequency.setTargetAtTime(22 + r * 30, tt, 0.15); lp.frequency.setTargetAtTime(500 + r * 700, tt, 0.15); };
    } else if (kind === 'rotor') {   // helicopter blades: whup-whup-whup
      const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650;
      const g = ac.createGain(); g.gain.value = 0.35;
      const lfo = ac.createOscillator(); lfo.frequency.value = 11; const lg = ac.createGain(); lg.gain.value = 0.35;
      const thump = ac.createOscillator(); thump.frequency.value = 75; const tg = ac.createGain(); tg.gain.value = 0.12; const lg2 = ac.createGain(); lg2.gain.value = 0.12;
      lfo.connect(lg); lg.connect(g.gain); lfo.connect(lg2); lg2.connect(tg.gain);
      src.connect(lp); lp.connect(g); g.connect(env); thump.connect(tg); tg.connect(env);
      src.start(); lfo.start(); thump.start(); parts.push(src, lfo, thump);
    } else {   // 'mini': the minigun's electric motor whining up, and the barrels rattling round
      const o1 = ac.createOscillator(), o2 = ac.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'square';
      o1.frequency.setValueAtTime(50, t); o1.frequency.exponentialRampToValueAtTime(190, t + 0.35);
      o2.frequency.setValueAtTime(100, t); o2.frequency.exponentialRampToValueAtTime(380, t + 0.35);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = ac.createGain(); g.gain.value = 0.14;
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(env);
      o1.start(); o2.start(); parts.push(o1, o2); spin = [[o1, 190], [o2, 380]];
      if (!PHONE) {
        const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2300; bp.Q.value = 1.2;
        const rg = ac.createGain(); rg.gain.value = 0.05;
        const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.setValueAtTime(8, t); lfo.frequency.exponentialRampToValueAtTime(30, t + 0.35);
        const lg = ac.createGain(); lg.gain.value = 0.04; lfo.connect(lg); lg.connect(rg.gain);
        n.connect(bp); bp.connect(rg); rg.connect(env);
        const wh = ac.createOscillator(); wh.frequency.setValueAtTime(300, t); wh.frequency.exponentialRampToValueAtTime(1150, t + 0.4);
        const wg = ac.createGain(); wg.gain.value = 0.012; wh.connect(wg); wg.connect(env);
        n.start(t); lfo.start(t); wh.start(t); parts.push(n, lfo, wh); spin.push([lfo, 30], [wh, 1150]);
      }
    }
    return { kind, env, parts, bus: b, touched: frame, tune, spin };
  }
  function stopLoop(key) {
    const l = loops[key]; if (!l) return;
    delete loops[key];
    const t = ac.currentTime, slow = l.spin ? 0.7 : 0.15;   // the minigun winds down
    holdAt(l.env.gain, t); l.env.gain.exponentialRampToValueAtTime(0.0001, t + slow);
    if (l.spin) for (const [o, f] of l.spin) { holdAt(o.frequency, t); o.frequency.exponentialRampToValueAtTime(f * 0.2, t + slow); }
    if (l.kind === 'flame' || l.kind === 'inferno') nz(l.bus, { dur: 0.25, type: 'bandpass', f0: 1400, f1: 500, q: 1, vol: 0.3 });   // pff: the gas cut off
    for (const s of l.parts) s.stop(t + slow + 0.05);
    setTimeout(l.bus.unplug, (slow + 0.3) * 1000);
  }
  function hold(key, kind, on, x, rate) {   // rate (0..1) revs up a loop that can change (the truck engine)
    if (!ready()) return;
    if (on) {
      if (loops[key]) loops[key].touched = frame; else loops[key] = startLoop(kind, x);
      if (loops[key].tune && rate !== undefined) loops[key].tune(rate);
    }
    else stopLoop(key);
  }

  // ---- Footsteps: each floor sounds like itself ---------------------------------
  // The floor under the player is looked up from the map (the floor texture's name), so the player's code only says
  // Sound.play('step', p). Sound.play('step', p, 'metal') forces a kind. A Wi-Fi friend's device works it out from
  // its own copy of the map.
  const STEPS = table({
    tile(b, r) { nz(b, { dur: 0.025, type: 'bandpass', f0: 2600 * r, q: 1.4, vol: 0.9 }); osc(b, { dur: 0.05, f0: 140 * r, f1: 70, vol: 0.5 }); nz(b, { at: 0.06, dur: 0.02, type: 'bandpass', f0: 3200 * r, q: 2, vol: 0.4 }); },   // heel and toe clicking
    concrete(b, r) { nz(b, { dur: 0.07, type: 'bandpass', f0: 1300 * r, f1: 700, q: 0.8, vol: 0.8 }); nz(b, { at: 0.01, dur: 0.05, type: 'highpass', f0: 4500, vol: 0.25 }); osc(b, { dur: 0.05, f0: 120 * r, f1: 60, vol: 0.45 }); },   // a gritty scuff
    metal(b, r) { osc(b, { type: 'triangle', dur: 0.16, f0: 420 * r, f1: 400 * r, vol: 0.22 }); osc(b, { dur: 0.12, f0: 1130 * r, vol: 0.07 }); nz(b, { dur: 0.02, type: 'bandpass', f0: 2400, q: 3, vol: 0.7 }); click(b, 0.05, 1900 * r, 0.4, 5); },   // a clang on the grating
    wood(b, r) { osc(b, { type: 'triangle', dur: 0.08, f0: 210 * r, f1: 150 * r, vol: 0.5 }); nz(b, { dur: 0.04, type: 'bandpass', f0: 900 * r, q: 1.5, vol: 0.7 }); nz(b, { at: 0.03, dur: 0.03, type: 'bandpass', f0: 2600 * r, q: 3, vol: 0.2 }); },   // a hollow knock (and a squeak)
    carpet(b, r) { nz(b, { dur: 0.09, f0: 500 * r, f1: 150, vol: 0.55, atk: 0.01 }); osc(b, { dur: 0.06, f0: 95 * r, f1: 55, vol: 0.35 }); },   // soft and muffled
    soft(b, r) { nz(b, { dur: 0.11, type: 'bandpass', f0: 2600 * r, f1: 1400, q: 0.7, vol: 0.45, atk: 0.015 }); nz(b, { dur: 0.08, f0: 600, f1: 150, vol: 0.45 }); for (let i = 0; i < 2; i++) click(b, 0.01 + Math.random() * 0.06, 2500 + Math.random() * 2500, 0.25, 4); },   // grass and dirt: a crunchy swish
    gravel(b) { for (let i = 0; i < 4; i++) click(b, Math.random() * 0.07, 1500 + Math.random() * 3000, 0.45, 3); nz(b, { dur: 0.09, f0: 900, f1: 200, vol: 0.5 }); },   // the stones between the rails
    wet(b, r) { nz(b, { dur: 0.08, type: 'bandpass', f0: 750 * r, f1: 450, q: 1.2, vol: 0.85 }); osc(b, { at: 0.02, dur: 0.05, f0: 300 * r, f1: 650 * r, vol: 0.12 }); },   // a slimy slap
    water(b, r) { nz(b, { dur: 0.3, f0: 1900 * r, f1: 350, vol: 0.85, atk: 0.02 }); nz(b, { at: 0.03, dur: 0.18, type: 'highpass', f0: 3400, vol: 0.22 }); osc(b, { at: 0.05, dur: 0.06, f0: 420 * r, f1: 900 * r, vol: 0.08 }); },   // wading
  });
  const STEP_VOL = table({ tile: 0.2, concrete: 0.2, metal: 0.22, wood: 0.2, carpet: 0.15, soft: 0.2, gravel: 0.22, wet: 0.2, water: 0.32 });
  // Floor textures (js/texart.js) and how they sound. A new floor that isn't here is guessed from its name.
  const FLOOR_KIND = table({
    hosp_floor: 'tile', floor_tile: 'tile', mall_floor: 'tile', lab_floor: 'tile', police_floor: 'tile', school_floor: 'tile',
    platform: 'concrete', concrete_floor: 'concrete', asphalt: 'concrete', sidewalk: 'concrete', tarmac: 'concrete', runway: 'concrete', bunker_floor: 'concrete',
    rails: 'gravel', metal_floor: 'metal', plant_floor: 'metal', wood_floor: 'wood', gym_floor: 'wood',
    carpet: 'carpet', carpet_red: 'carpet', airport_carpet: 'carpet', grass: 'soft', dirt: 'soft', turf: 'soft', track: 'soft', sewer_floor: 'wet',
  });
  function guessFloor(n) {
    if (/water/.test(n)) return 'water';
    if (/carpet|rug|mat\b/.test(n)) return 'carpet';
    if (/metal|grat|steel|plant|truck|trailer|roof/.test(n)) return 'metal';
    if (/wood|gym|plank|deck|stage/.test(n)) return 'wood';
    if (/grass|dirt|turf|mud|sand|track|field/.test(n)) return 'soft';
    if (/sewer|slime|wet/.test(n)) return 'wet';
    if (/gravel|rail/.test(n)) return 'gravel';
    if (/asphalt|concrete|tarmac|road|walk|bunker|stone|runway|platform/.test(n)) return 'concrete';
    return 'tile';
  }
  let texNames = [];
  function floorKind(x) {
    const M = G.map;
    if (!x || typeof x !== 'object' || !M || typeof cellAt !== 'function') return 'tile';
    const i = cellAt(x.x, x.y);
    if (i < 0) return 'tile';
    if (M.water && M.water[i]) return 'water';
    const id = M.fh && M.ftop && M.fh[i] > 0.05 ? M.ftop[i] : M.floor[i];   // standing on a raised floor: its top
    if (id < 0) return 'water';
    if (typeof TEX_ID !== 'undefined' && typeof TEXLIST !== 'undefined' && texNames.length !== TEXLIST.length) { texNames = []; for (const n in TEX_ID) texNames[TEX_ID[n]] = n; }
    const name = texNames[id] || '';
    return own(FLOOR_KIND, name) ? FLOOR_KIND[name] : guessFloor(name);
  }
  function step(x, kind) {
    const k = typeof kind === 'string' && own(STEPS, kind) ? kind : floorKind(x);
    lastFloor = k;
    STEPS[k](bus(x, STEP_VOL[k] * rand(0.85, 1.1), k === 'metal' ? 0.08 : 0.03, 0, 0.8), rand(0.9, 1.1));
  }

  // ---- Voices (zombies and the players) -------------------------------------
  const VOWELS = { oo: [300, 870, 2240], uh: [640, 1190, 2390], ah: [760, 1150, 2500], aa: [860, 1650, 2650], er: [490, 1350, 1690], eh: [550, 1770, 2490] };
  // o: f0 -> f1 (pitch), dur, from -> to (vowels), shift (mouth size), rasp + raspHz (the throat rattle; buzz = a square
  // rattle: at a slow rate it chops the voice into pants, sobs, cackles or barked words), breath, wobble, vol, wet, echo,
  // lp / hp (muffled behind a helmet or a costume / squashed through a megaphone), makeup (loudness of the formants).
  // spare = only if a voice is left over (so hurt grunts never take the place of groans); must = always (the players).
  function voice(x, o) {
    if (!o.must && voices >= (o.spare ? MAX_VOICES - 1 : MAX_VOICES)) return;
    voices++;
    const t = ac.currentTime + (o.at || 0), dur = o.dur, end = t + dur, atk = o.atk || 0.06;
    const b = bus(x, o.vol, o.wet ?? 0.3, o.echo || 0, Math.max(PHONE ? 2.6 : 3.5, (o.at || 0) + dur + 0.6));
    const env = ac.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + atk);
    env.gain.setValueAtTime(1, Math.max(t + atk, end - dur * 0.35)); env.gain.exponentialRampToValueAtTime(0.0001, end);
    env.connect(b);
    const am = ac.createGain(); am.gain.value = 1 - (o.rasp || 0) * 0.5;   // the throat rattle
    let tail = am;
    if (o.hp) { const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; tail.connect(f); tail = f; }
    if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; tail.connect(f); tail = f; }
    tail.connect(env);
    const lfo = ac.createOscillator(); lfo.type = o.buzz ? 'square' : 'triangle'; lfo.frequency.value = o.raspHz || 30;
    const lg = ac.createGain(); lg.gain.value = (o.rasp || 0) * 0.5; lfo.connect(lg); lg.connect(am.gain);
    const sum = ac.createGain(); sum.gain.value = o.makeup || 4; sum.connect(am);
    const A = VOWELS[o.from] || VOWELS.uh, B = VOWELS[o.to || o.from] || A, fs = o.shift || 1, inputs = [];
    for (let i = 0; i < 3; i++) {                                                            // the mouth shape
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = [7, 9, 10][i];
      bp.frequency.setValueAtTime(A[i] * fs, t); bp.frequency.linearRampToValueAtTime(B[i] * fs, t + dur * 0.6);
      const g = ac.createGain(); g.gain.value = [1, 0.55, 0.3][i];
      bp.connect(g); g.connect(sum); inputs.push(bp);
    }
    const into = n => inputs.forEach(bp => n.connect(bp));
    const sh = ac.createWaveShaper(); sh.curve = grit; into(sh);
    const oscs = [];
    for (const det of [1, 1.013]) {                                                          // vocal cords
      const s = ac.createOscillator(); s.type = 'sawtooth';
      s.frequency.setValueAtTime(o.f0 * det, t); s.frequency.exponentialRampToValueAtTime(o.f1 * det, end);
      s.connect(sh); oscs.push(s);
    }
    const vib = ac.createOscillator(); vib.frequency.value = 4 + Math.random() * 3;
    const vg = ac.createGain(); vg.gain.value = o.f0 * (o.wobble || 0.05);
    vib.connect(vg); oscs.forEach(s => vg.connect(s.frequency));
    if (o.breath) {
      const n = ac.createBufferSource(); n.buffer = noiseBuf;
      const ng = ac.createGain(); ng.gain.value = o.breath; n.connect(ng); into(ng);
      n.start(t, Math.random() * Math.max(0, 1.9 - dur), dur + 0.1);
    }
    for (const s of [...oscs, vib, lfo]) { s.start(t); s.stop(end + 0.05); }
    setTimeout(() => { voices--; }, ((o.at || 0) + dur) * 1000 + 100);
  }
  const V = (x, v, o) => voice(x, { ...v, ...o });
  //                pitch (Hz)    mouth size  rattle      rattle speed  breathiness  loudness
  const ZV = {
    walker: { f0: [85, 115], shift: 0.9, rasp: 0.7, raspHz: 28, breath: 0.25, vol: 0.4 },
    runner: { f0: [230, 300], shift: 1.15, rasp: 0.45, raspHz: 42, breath: 0.45, vol: 0.38 },
    brute: { f0: [52, 64], shift: 0.75, rasp: 0.9, raspHz: 21, breath: 0.2, vol: 0.6 },
    boss: { f0: [42, 50], shift: 0.62, rasp: 1, raspHz: 16, breath: 0.4, vol: 0.9 },
    bloater: { f0: [70, 90], shift: 0.85, rasp: 1, raspHz: 12, breath: 0.55, vol: 0.5 },   // gurgly
    roadhulk: { f0: [44, 52], shift: 0.64, rasp: 1, raspHz: 15, breath: 0.4, vol: 0.9 },
  };
  // Zombie animals: a growling, barking dog, squeaking rats, bats, clicking spiders, bloopy slime, a gator, and the
  // Mega Mascot's muffled bear roar.
  const AV = {
    dog: { f0: [95, 125], shift: 1.25, rasp: 0.8, raspHz: 38, breath: 0.5, vol: 0.42 },
    rat: { f0: [380, 460], shift: 1.4, rasp: 0.6, raspHz: 50, breath: 0.5, vol: 0.26 },   // (squeaks ring in the mouth filters: keep them quiet)
    gator: { f0: [58, 68], shift: 0.7, rasp: 1, raspHz: 14, breath: 0.6, vol: 0.7 },
    bat: { f0: [700, 900], shift: 1.6, rasp: 0.5, raspHz: 70, breath: 0.3, vol: 0.15 },
    slime: { f0: [70, 90], shift: 0.8, rasp: 1, raspHz: 9, breath: 0.6, vol: 0.5 },   // gurgly, like a bloater
    spider: { f0: [300, 380], shift: 1.3, rasp: 0.6, raspHz: 50, breath: 0.5, vol: 0.32 },
    mascot: { f0: [60, 72], shift: 0.7, rasp: 1, raspHz: 16, breath: 0.6, vol: 0.8, lp: 1100 },   // a roar inside a costume
  };

  // Bits that go with the voices (each makes its own little mixer at the zombie's place x).
  function squelch(x, vol = 0.5) { const b = bus(x, vol, 0.05); nz(b, { dur: 0.05, type: 'bandpass', f0: rand(500, 900), q: 1.2, vol: 0.9 }); osc(b, { dur: 0.05, f0: 140, f1: 70, vol: 0.4 }); }
  function splat(x) { const b = bus(x, 0.7, 0.15); nz(b, { at: 0.05, dur: 0.25, f0: 900, f1: 90, vol: 1 }); osc(b, { at: 0.05, dur: 0.12, f0: 120, f1: 50, vol: 0.5 }); }
  function bite(x) { const b = bus(x, 0.6, 0.1); nz(b, { at: 0.08, dur: 0.06, type: 'bandpass', f0: 1400, q: 1.5, vol: 0.9 }); nz(b, { at: 0.1, dur: 0.12, f0: 900, f1: 200, vol: 0.6 }); }   // crunch
  function fall(x, at, vol = 0.6) { const b = bus(x, vol, 0.25), p = shaper(b, punch); osc(p, { at, dur: 0.22, f0: 120, f1: 42, vol: 0.9 }); nz(p, { at, dur: 0.16, f0: 800, f1: 120, vol: 0.7 }); }   // a body hitting the floor
  function thump(x, at, vol) { const b = bus(x, vol, 0.15), p = shaper(b, punch); osc(p, { at, dur: 0.12, f0: 140, f1: 55, vol: 0.9 }); nz(p, { at, dur: 0.08, f0: 900, f1: 200, vol: 0.7 }); }   // a meaty blow
  function stomp(x, at, vol = 0.7) { const b = bus(x, vol, 0.3, 0.1), p = shaper(b, punch); osc(p, { at, dur: 0.3, f0: 80, f1: 30, vol: 1 }); nz(p, { at, dur: 0.2, f0: 500, f1: 60, vol: 0.7 }); }
  function rumble(x, at, dur) { const b = bus(x, 1, 0.4, 0, Math.max(3.5, at + dur + 0.5)); osc(b, { at, dur, f0: 45, f1: 28, vol: 0.9, atk: 0.2 }); }
  function whoosh(x, at, vol, f) { const b = bus(x, vol, 0.1); nz(b, { at, dur: 0.25, type: 'bandpass', f0: f, f1: f * 3.5, q: 1.2, vol: 0.8, atk: 0.07 }); }
  function snort(x, at, vol = 0.5) { const b = bus(x, vol, 0.15); nz(b, { at, dur: 0.35, type: 'bandpass', f0: 380, f1: 260, q: 1.2, vol: 0.9, atk: 0.05 }); nz(b, { at: at + 0.4, dur: 0.5, type: 'bandpass', f0: 600, f1: 420, q: 1, vol: 0.5, atk: 0.1 }); }   // a heavy breath in and out
  function scrape(x, at, dur, vol) { const b = bus(x, vol, 0.1); nz(b, { at, dur, type: 'bandpass', f0: 700, f1: 380, q: 1.4, vol: 0.8, atk: dur * 0.3 }); nz(b, { at, dur: dur * 0.8, type: 'highpass', f0: 3000, vol: 0.15, atk: dur * 0.3 }); }   // dragging along the floor
  function bubbles(x, at, n, f0, vol = 0.4) { const b = bus(x, vol, 0.25); let a = at; for (let i = 0; i < n; i++) { const f = f0 * rand(0.8, 1.5); osc(b, { at: a, dur: 0.07, f0: f, f1: f * 2, vol: 0.35 }); a += rand(0.06, 0.16); } }
  function knock(x, at, vol, f) { const b = bus(x, vol, 0.2); osc(b, { type: 'triangle', at, dur: 0.07, f0: f, f1: f * 0.8, vol: 0.6 }); nz(b, { at, dur: 0.025, type: 'bandpass', f0: f * 2.4, q: 2, vol: 0.6 }); }   // hollow plastic or wood
  function clank(x, at, vol, f = 1300) { const b = bus(x, vol, 0.35); osc(b, { type: 'triangle', at, dur: 0.35, f0: f, f1: f * 0.98, vol: 0.25 }); osc(b, { at, dur: 0.25, f0: f * 2.76, vol: 0.08 }); nz(b, { at, dur: 0.03, type: 'highpass', f0: 2500, vol: 0.7 }); }   // metal
  function crackle(x, at, n, span, vol = 0.4) { const b = bus(x, vol, 0.15); for (let i = 0; i < n; i++) nz(b, { at: at + Math.random() * span, dur: 0.012, type: 'highpass', f0: 2500 + Math.random() * 4000, vol: 0.8 }); }   // sparks
  function creak(x, at, dur, vol, f = 1500) {   // a creaking joint or door: a slow buzz through a narrow, ringing filter
    const b = bus(x, vol, 0.3, 0, Math.max(3.5, at + dur + 0.4)), t = ac.currentTime + at;
    const s = ac.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(rand(14, 22), t); s.frequency.linearRampToValueAtTime(rand(26, 40), t + dur);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 12; bp.frequency.setValueAtTime(f, t); bp.frequency.linearRampToValueAtTime(f * rand(0.8, 1.25), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(4, t + dur * 0.2); g.gain.setValueAtTime(4, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp); bp.connect(g); g.connect(b); s.start(t); s.stop(t + dur + 0.05);
  }
  function whisper(x, at, dur, vol) { const b = bus(x, vol, 0.5); nz(b, { at, dur, type: 'bandpass', f0: 1100, f1: 1500, q: 3, vol: 0.8, atk: dur * 0.4 }); nz(b, { at: at + dur * 0.3, dur: dur * 0.6, type: 'bandpass', f0: 2600, q: 4, vol: 0.4, atk: 0.1 }); }
  function hock(x, at, vol) { const b = bus(x, vol, 0.15); nz(b, { at, dur: 0.28, type: 'bandpass', f0: 2300, f1: 1500, q: 1.3, vol: 0.9, atk: 0.06 }); nz(b, { at: at + 0.05, dur: 0.2, type: 'bandpass', f0: 900, q: 2, vol: 0.4 }); }   // clearing its throat: khhh
  function fizz(x, at, dur, vol) { const b = bus(x, vol, 0.2); nz(b, { at, dur, type: 'highpass', f0: 3800, vol: 0.6, atk: 0.05 }); }
  function ticking(x, at, n) { const b = bus(x, 0.3, 0.05); for (let i = 0; i < n; i++) click(b, at + i * 0.22, 3200, 0.8, 14); }   // a bomb's timer
  function gear(x, at) { const b = bus(x, 0.35, 0.1); for (let i = 0; i < 3; i++) click(b, at + i * 0.05 + Math.random() * 0.03, 1800 + Math.random() * 1500, 0.7, 6); }   // armour and buckles rattling
  function shieldBang(x, at, vol) { clank(x, at, vol, 620); thump(x, at, vol * 0.7); }
  function shush(x, at, dur, vol) { const b = bus(x, vol, 0.4); nz(b, { at, dur, type: 'bandpass', f0: 4200, f1: 3600, q: 1.4, vol: 0.9, atk: dur * 0.3, sus: 0.6 }); }   // shhhhh!
  function glass(x, at, n) { const b = bus(x, 0.5, 0.35); nz(b, { at, dur: 0.12, type: 'highpass', f0: 4000, vol: 0.4 }); for (let i = 0; i < n; i++) osc(b, { type: 'triangle', at: at + Math.random() * 0.5, dur: 0.15, f0: rand(3400, 5200), vol: 0.12 }); }   // syringes breaking
  function squeak(x, at, vol, drop = 1) { const b = bus(x, vol, 0.2); osc(b, { type: 'triangle', at, dur: 0.09, f0: 1100, f1: 1900, vol: 0.4 }); osc(b, { type: 'triangle', at: at + 0.08, dur: 0.12, f0: 1900 * drop, f1: 1200 * drop, vol: 0.35 }); }   // a squeaky toy: squee-eek
  function swarm(x, at, span, n) { const b = bus(x, 0.5, 0.2, 0, Math.max(3.5, at + span + 0.5)); for (let i = 0; i < n; i++) click(b, at + Math.random() * span, 2000 + Math.random() * 1800, 0.7, 8); for (let i = 0; i < n / 6; i++) { const f = rand(1800, 2600); osc(b, { type: 'triangle', at: at + Math.random() * span, dur: 0.07, f0: f, f1: f * 1.3, vol: 0.08 }); } }   // rats chittering all round
  function chuff(x, at, n) { const b = bus(x, 0.5, 0.25); for (let i = 0; i < n; i++) nz(b, { at: at + i * 0.22, dur: 0.16, type: 'bandpass', f0: 1800, f1: 900, q: 0.9, vol: 0.7, atk: 0.01 }); }   // a steam engine
  function chug(x, at, n) { const b = bus(x, 0.5, 0.15); for (let i = 0; i < n; i++) { nz(b, { at: at + i * 0.09, dur: 0.06, f0: 450, f1: 120, vol: 0.8 }); if (i % 2 === 0) osc(b, { at: at + i * 0.09, dur: 0.07, f0: 70, f1: 45, vol: 0.4 }); } }   // a diesel idling
  function horn(x, at, dur, vol, notes, droop = 0.98) {   // a horn chord (the train, the big rig)
    const b = bus(x, vol, 0.45, 0.35, Math.max(PHONE ? 2.6 : 3.5, at + dur + 0.6)), lp = lowpass(b, 2400);
    for (const f of notes) osc(lp, { type: 'sawtooth', at, dur, f0: f, f1: f * droop, vol: 0.18, atk: 0.04, sus: 0.8 });
  }
  const TRAIN = [196, 233, 294], AIRHORN = [185, 233];
  function siren(x, at, dur, vol, lo = 650, hi = 1250, per = 1.1) {   // a siren wailing up and down
    const b = bus(x, vol, 0.45, 0.25, Math.max(3.5, at + dur + 0.6)), t = ac.currentTime + at;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(lo, t);
    for (let k = 0, s = t; s < t + dur; k++, s += per / 2) o.frequency.setTargetAtTime(k % 2 ? lo : hi, s, per / 6);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + Math.min(0.6, dur * 0.2)); g.gain.setValueAtTime(0.12, t + dur * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(lowpass(b, 2200)); o.start(t); o.stop(t + dur + 0.05);
  }
  function radioStatic(x, at, dur) { const b = bus(x, 0.4, 0.1); nz(b, { at, dur, type: 'bandpass', f0: 2200, q: 1, vol: 0.8 }); }
  function feedback(x, at) { const b = bus(x, 0.35, 0.3); osc(b, { at, dur: 0.4, f0: 2850, f1: 3100, vol: 0.08, atk: 0.1 }); }   // a megaphone squealing
  function pans(x, at) { let a = at; for (let i = 0; i < 4; i++) { clank(x, a, 0.55 - i * 0.08, rand(700, 1700)); a += rand(0.08, 0.16); } }   // pots and pans clattering
  function pads(x, at, vol = 0.9) { thump(x, at, vol); const b = bus(x, vol * 0.6, 0.15); nz(b, { at, dur: 0.04, type: 'bandpass', f0: 1700, q: 1.5, vol: 0.9 }); }   // football pads smacking
  function trill(x, at) { const b = bus(x, 0.45, 0.4, 0.2, Math.max(3.5, at + 1.3)); for (let i = 0; i < 10; i++) osc(b, { at: at + i * 0.045, dur: 0.05, f0: i % 2 ? 2550 : 2750, vol: 0.12, atk: 0.005 }); osc(b, { at: at + 0.45, dur: 0.6, f0: 2650, vol: 0.12, sus: 0.7 }); }   // a referee's whistle
  function crowd(x, at, dur, vol) { const b = bus(x, vol, 0.7, 0.3, Math.max(3.5, at + dur + 0.5)); nz(b, { at, dur, type: 'bandpass', f0: 900, f1: 1300, q: 0.7, vol: 0.6, atk: dur * 0.4, sus: 0.6 }); nz(b, { at: at + 0.2, dur: dur * 0.9, type: 'bandpass', f0: 2200, q: 1, vol: 0.25, atk: dur * 0.4, sus: 0.6 }); }   // a ghostly crowd roaring
  function powerDown(x, at, dur, vol) { const b = bus(x, vol, 0.3, 0.1, Math.max(3.5, at + dur + 0.5)); osc(b, { type: 'sawtooth', at, dur, f0: 420, f1: 35, vol: 0.18 }); osc(b, { type: 'square', at, dur: dur * 0.9, f0: 210, f1: 20, vol: 0.06 }); }
  function powerUp(x, at, dur, vol) { const b = bus(x, vol, 0.3, 0.1, Math.max(3.5, at + dur + 0.5)); osc(b, { type: 'sawtooth', at, dur, f0: 60, f1: 900, vol: 0.12, atk: dur * 0.6 }); }
  function wheels(x, at, dur) { const b = bus(x, 0.4, 0.15); for (let a = 0; a < dur; a += 0.05) click(b, at + a, 700 + Math.random() * 300, 0.5, 5); }   // a suitcase rolling
  function luggage(x, at) { let a = at; for (let i = 0; i < 4; i++) { thump(x, a, 0.7 - i * 0.1); if (i % 2 === 0) clank(x, a + 0.02, 0.4, rand(500, 900)); a += rand(0.1, 0.2); } }   // suitcases crashing down
  function boots(x, at) { stomp(x, at, 0.35); stomp(x, at + 0.45, 0.35); }   // marching
  function blare(x, at) {   // a brass alarm call, dropping a half step
    const b = bus(x, 0.55, 0.5, 0.35), lp = lowpass(shaper(b, grit), 1600);
    [[147, 0], [139, 0.55]].forEach(([f, d]) => { osc(lp, { type: 'sawtooth', at: at + d, dur: 0.6, f0: f, f1: f * 0.99, vol: 0.25, atk: 0.03, sus: 0.8 }); osc(lp, { type: 'sawtooth', at: at + d, dur: 0.6, f0: f * 1.5, f1: f * 1.48, vol: 0.12, atk: 0.03, sus: 0.8 }); });
  }
  function highVoice(x, f, at, dur, vol, drop = 1.15) {   // a second voice, high and wrong, over a deep one
    voice(x, { f0: f * 6.3, f1: f * 6.3 * drop, dur, at, from: 'eh', to: 'aa', shift: 1.3, rasp: 0.6, raspHz: 40, breath: 1.2, vol, atk: dur * 0.3, wet: 0.6, echo: 0.3, wobble: 0.08 });
  }

  // How the animals sound (AV voices). big = a boss (deeper and longer); pitch = higher or lower (a little blob).
  function animal(z, kind, body, boss, pitch = 1) {
    const v = AV[body], x = z, f = rand(v.f0[0], v.f0[1]) * (+z.voice || 1) * (boss ? 0.62 : 1) * pitch, W = (o) => V(x, v, o);
    const big = boss ? 1.5 : 1;
    const clicks = (at, n, gap, f0) => { const b = bus(x, 0.8, 0.05); for (let i = 0; i < n; i++) click(b, at + i * gap, f0 + Math.random() * 600, 0.9, 8); };
    if (body === 'dog') {
      const bark = (at, loud = 1) => W({ f0: f * 3, f1: f * 2.3, dur: 0.13, from: 'ah', to: 'uh', atk: 0.005, at, vol: v.vol * 1.3 * loud, rasp: 0.5, wet: 0.35, echo: 0.2 });
      if (kind === 'groan') { if (Math.random() < 0.45) { bark(0); bark(0.22); } else W({ f0: f, f1: f * 0.9, dur: rand(0.6, 0.9), from: 'uh', to: 'er', atk: 0.1, wobble: 0.02, vol: v.vol * 0.7 }); }
      else if (kind === 'screech') { bark(0, 1.2); W({ at: 0.12, f0: f * 1.2, f1: f, dur: 0.35, from: 'er', atk: 0.02 }); }
      else if (kind === 'attack') { W({ f0: f * 1.4, f1: f, dur: 0.25, from: 'ah', to: 'er', atk: 0.01 }); const b = bus(x, 0.6, 0.1); nz(b, { at: 0.06, dur: 0.06, type: 'bandpass', f0: 1500, q: 1.5, vol: 0.9 }); }
      else if (kind === 'die') { W({ f0: f * 5, f1: f * 2.2, dur: 0.4, from: 'eh', to: 'oo', rasp: 0.3, atk: 0.01 }); splat(x); }   // a yelp
      else if (kind === 'hit') { squelch(x); if (Math.random() < 0.4) W({ f0: f * 4.5, f1: f * 3.5, dur: 0.12, from: 'eh', atk: 0.005, vol: v.vol * 0.6, spare: true }); }
      else W({ f0: f, f1: f * 0.7, dur: 2, from: 'uh', to: 'aa', atk: 0.2, wet: 0.5, echo: 0.3 });
    } else if (body === 'rat') {   // squeaks, hisses and chattering teeth
      const squeak2 = (at, o) => W({ f0: f * 2, f1: f * 1.5, dur: 0.14, from: 'eh', atk: 0.005, at, ...o });
      const chatter = (at, n) => { const b = bus(x, 0.5, 0.05); for (let i = 0; i < n; i++) click(b, at + i * 0.045, 2400 + Math.random() * 800, 0.8, 8); };
      if (kind === 'groan') { chatter(0, 6); squeak2(0.3, { vol: v.vol * 0.7 }); }
      else if (kind === 'screech') { squeak2(0, { f0: f * 2.6, f1: f * 3.2, dur: 0.5 * big, vol: v.vol * 1.4, rasp: 0.9 }); const b = bus(x, 0.5, 0.1); nz(b, { dur: 0.5, type: 'highpass', f0: 3500, vol: 0.5 }); }
      else if (kind === 'attack') { chatter(0, 3); const b = bus(x, 0.8, 0.1), p = shaper(b, punch); nz(p, { at: 0.12, dur: 0.08, f0: 1400, f1: 200, vol: 1 }); squeak2(0.05); }
      else if (kind === 'die') { squeak2(0, { f0: f * 2.4, f1: f * 0.8, dur: 0.9 * big, rasp: 1 }); splat(x); }
      else if (kind === 'hit') { squelch(x, 0.5); if (Math.random() < 0.5) squeak2(0, { vol: v.vol * 0.6, spare: true }); }
      else { squeak2(0, { f0: f * 1.6, f1: f * 2.8, dur: 1.4, vol: v.vol * 1.6, rasp: 1, wet: 0.5, echo: 0.3 }); const b = bus(x, 0.7, 0.3); nz(b, { at: 0.2, dur: 1.2, type: 'highpass', f0: 3000, vol: 0.4, atk: 0.1 }); }   // a huge squeal and a hiss
    } else if (body === 'gator') {   // hisses, a deep bellow, and jaws SNAPPING shut
      const hiss = (at, dur, vol) => { const b = bus(x, vol, 0.2); nz(b, { at, dur, type: 'highpass', f0: 2500, vol: 0.6, atk: 0.05 }); };
      const snap = at => { const b = bus(x, 1, 0.15), p = shaper(b, punch); nz(p, { at, dur: 0.05, type: 'bandpass', f0: 1200, q: 2, vol: 1.2 }); osc(b, { at, dur: 0.15, f0: 120, f1: 50, vol: 0.9 }); };
      if (kind === 'groan') { if (Math.random() < 0.5) W({ f0: f, f1: f * 0.85, dur: 1.2, from: 'uh', to: 'oo', atk: 0.2, vol: v.vol * 0.8 }); else { hiss(0, 0.6, 0.5); const b = bus(x, 0.4, 0.2); nz(b, { at: 0.4, dur: 0.5, f0: 500, f1: 200, vol: 0.6, atk: 0.1 }); } }   // a bellow, or a hiss and a splashy tail swish
      else if (kind === 'screech') { hiss(0, 0.8, 0.8); snap(0.7); }
      else if (kind === 'attack') snap(0);
      else if (kind === 'die') { W({ f0: f * 1.2, f1: f * 0.5, dur: 1.4, from: 'ah', to: 'oo', rasp: 1, atk: 0.05 }); splat(x); }
      else if (kind === 'hit') { squelch(x, 0.6); if (Math.random() < 0.3) hiss(0, 0.25, 0.4); }
      else { W({ f0: f, f1: f * 0.6, dur: 2.2, from: 'uh', to: 'aa', atk: 0.2, wet: 0.5, echo: 0.3, vol: v.vol * 1.5 }); hiss(0.4, 1.2, 0.7); snap(1.6); }
    } else if (body === 'spider') {   // clicking, chittering, a hiss and a snap
      if (kind === 'groan') clicks(0, 8, 0.04, 2400);
      else if (kind === 'screech') { clicks(0, 12, 0.03, 2800); const b = bus(x, 0.4, 0.1); nz(b, { at: 0.1, dur: 0.4, type: 'highpass', f0: 3200, vol: 0.5, atk: 0.03 }); W({ f0: f * 1.5, f1: f * 1.2, dur: 0.25, from: 'eh', atk: 0.01, vol: v.vol * 0.8 }); }
      else if (kind === 'attack') { const b = bus(x, 0.7, 0.1), p = shaper(b, punch); nz(p, { dur: 0.06, type: 'bandpass', f0: 1600, q: 2, vol: 1 }); clicks(0.04, 2, 0.05, 2000); }
      else if (kind === 'die') { clicks(0, 6, 0.05, 1200); splat(x); }
      else if (kind === 'hit') { squelch(x, 0.4); clicks(0, 2, 0.04, 2200); }
      else { clicks(0, 20, 0.05, 1200); W({ f0: f * 0.5, f1: f * 0.35, dur: 1.6, from: 'uh', to: 'aa', atk: 0.2, wet: 0.5, echo: 0.3, vol: v.vol * 2 }); }
    } else if (body === 'bat') {   // tiny squeaks and a leathery flap
      const eek = (at, o) => W({ f0: f, f1: f * 1.2, dur: 0.08, from: 'eh', atk: 0.005, at, ...o });
      const flap = (at, n) => { const b = bus(x, 0.3, 0.05); for (let i = 0; i < n; i++) nz(b, { at: at + i * 0.09, dur: 0.06, type: 'bandpass', f0: 500, q: 1, vol: 0.6 }); };
      if (kind === 'groan') { eek(0); eek(0.12); flap(0.05, 3); }
      else if (kind === 'screech') { eek(0, { f0: f * 1.3, f1: f * 1.6, dur: 0.3, vol: v.vol * 1.3 }); flap(0, 4); }
      else if (kind === 'attack') { eek(0); const b = bus(x, 0.5, 0.05); click(b, 0.03, 2800, 1.2); }
      else if (kind === 'die') { eek(0, { f1: f * 0.5, dur: 0.3, rasp: 1 }); flap(0.1, 2); }
      else if (kind === 'hit') squelch(x, 0.3);
      else eek(0, { dur: 0.8, f1: f * 0.6, wet: 0.5, echo: 0.3 });
    } else if (body === 'slime') {   // bloops, gurgles and wet splats
      const bloop = (at, f0, vol = 0.5) => { const b = bus(x, vol * big, 0.2); osc(b, { at, dur: 0.12, f0, f1: f0 * 1.8, vol: 0.5 }); };
      if (kind === 'groan') { bloop(0, f * 3); bloop(0.15, f * 4, 0.35); if (Math.random() < 0.5) W({ at: 0.2, f0: f, f1: f * 0.8, dur: 0.8 * big, from: 'oo', to: 'uh', atk: 0.1, vol: v.vol * 0.6 }); }
      else if (kind === 'screech') { W({ f0: f * 1.2, f1: f * 0.9, dur: 0.7 * big, from: 'uh', to: 'aa', atk: 0.05 }); bloop(0.1, f * 3); }
      else if (kind === 'attack') { squelch(x, 0.7); bloop(0.05, f * 2.5, 0.6); }
      else if (kind === 'die') { splat(x); bloop(0, f * 2, 0.6); bloop(0.1, f * 3, 0.5); }
      else if (kind === 'hit') { squelch(x, 0.5); if (Math.random() < 0.4) bloop(0.02, f * 3, 0.3); }
      else { W({ f0: f, f1: f * 0.55, dur: 2.2, from: 'oo', to: 'aa', atk: 0.2, wet: 0.5, echo: 0.3, vol: v.vol * 1.8 }); for (let i = 0; i < 5; i++) bloop(0.3 + i * 0.25, f * (2 + i * 0.4), 0.6); }
    } else {   // a bear's roar (the Mega Mascot, inside its costume)
      const growl = (o) => W({ f0: f, f1: f * 0.8, dur: rand(1, 1.4) * big, from: 'uh', to: 'oo', atk: 0.15, ...o });
      if (kind === 'groan') growl({ vol: v.vol * 0.7 });
      else if (kind === 'screech') growl({ from: 'ah', to: 'aa', dur: 0.8 });
      else if (kind === 'attack') { W({ f0: f * 1.3, f1: f, dur: 0.55 * big, from: 'ah', to: 'uh', atk: 0.03, vol: v.vol * 1.2 }); const b = bus(x, 0.7, 0.1); nz(b, { dur: 0.18, type: 'bandpass', f0: 900, f1: 2600, q: 0.8, vol: 0.7 }); nz(b, { at: 0.15, dur: 0.07, type: 'bandpass', f0: 1300, q: 1.5, vol: 0.9 }); }   // whoosh, then the paws hit
      else if (kind === 'die') { W({ f0: f * 1.2, f1: f * 0.5, dur: 1.2 * big, from: 'ah', to: 'oo', rasp: 1, raspHz: 14, atk: 0.05 }); fall(x, 0.5, 1.2); }
      else if (kind === 'hit') squelch(x, 0.6);
      else { W({ f0: f, f1: f * 0.65, dur: 2.4, from: 'uh', to: 'aa', atk: 0.2, wet: 0.5, echo: 0.3, vol: v.vol * 1.4 }); rumble(x, 0, 2); }
    }
  }

  // ---- Every zombie its own sound ----------------------------------------------
  // Sound.zombie(z, kind): kind = 'groan' (now and then), 'screech' (it spots you, or winds up a charge), 'attack' (a
  // bite or a blow), 'hit' (it's hurt), 'die', 'roar' (a boss wakes up). Only z.type, z.voice (its own pitch, about 1),
  // z.x, z.y and z.skin (a walker's outfit, SKV below) are used, so a Wi-Fi friend's device plays exactly the same from
  // the host's list (netgame.js `zv`).
  // ZK = the shared zombie voice. ZSND[type] = { v: its voice (a ZV name or settings), body: an animal voice (AV),
  // pitch, any kind as a function (x, f, v) that replaces the shared one, add(x, f, v, kind) = extra noises on top }.
  // A type with no line here uses its ZTYPES `voice` (or `body`) and the shared sounds. Walkers use SKV[z.skin] (same form).
  const MOANS = [['oo', 'uh'], ['uh', 'ah'], ['er', 'uh'], ['ah', 'oo']];
  const ZK = {
    groan: (x, f, v) => { const [from, to] = pick(MOANS); V(x, v, { f0: f, f1: f * 0.78, dur: rand(0.9, 1.6), from, to, atk: 0.15, vol: v.vol * 0.6 }); },
    screech: (x, f, v) => V(x, v, { f0: f * 1.5, f1: f * 1.1, dur: rand(0.45, 0.7), from: 'eh', to: 'aa', rasp: 0.35, breath: 0.8, vol: v.vol * 1.1, atk: 0.03 }),
    attack: (x, f, v) => { V(x, v, { f0: f * 1.25, f1: f * 0.9, dur: 0.32, from: 'ah', to: 'uh', atk: 0.02, vol: v.vol * 1.1 }); bite(x); },
    die: (x, f, v) => { V(x, v, { f0: f * 1.1, f1: f * 0.45, dur: rand(0.6, 0.9), from: 'uh', to: 'oo', rasp: 1, raspHz: 11, atk: 0.02 }); splat(x); fall(x, rand(0.35, 0.55), 0.4 + v.vol * 0.6); },
    hit: (x, f, v) => { squelch(x); if (Math.random() < 0.25) V(x, v, { f0: f * 1.45, f1: f * 1.1, dur: 0.15, from: 'ah', to: 'uh', atk: 0.01, vol: v.vol * 0.5, spare: true }); },
    roar: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.7, dur: 2.2, from: 'uh', to: 'aa', atk: 0.2, wet: 0.5, echo: 0.3 }); rumble(x, 0, 2); },
  };
  const ZSND = table({
    walker: {},   // the shared moan (ZV.walker), each one a little higher or lower; a walker's outfit gives it its own voice (SKV)
    runner: {   // fast, breathy: panting, a shriek, a snarl
      v: { f0: [190, 245], shift: 1.12, rasp: 0.5, raspHz: 40, breath: 0.6, vol: 0.38 },
      groan: (x, f, v) => V(x, v, { f0: f * 1.15, f1: f, dur: rand(0.7, 1), from: 'ah', to: 'uh', rasp: 1, raspHz: rand(5, 6.5), buzz: true, breath: 1.4, atk: 0.02, vol: v.vol * 0.75 }),
      screech: (x, f, v) => V(x, v, { f0: f * 1.7, f1: f * 1.25, dur: 0.42, from: 'eh', to: 'aa', rasp: 0.6, breath: 0.9, atk: 0.01, vol: v.vol * 1.25 }),
      attack: (x, f, v) => { V(x, v, { f0: f * 1.35, f1: f, dur: 0.2, from: 'aa', to: 'uh', atk: 0.005, vol: v.vol * 1.1 }); bite(x); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 0.5, dur: 0.55, from: 'eh', to: 'oo', rasp: 0.8, atk: 0.01 }); splat(x); fall(x, 0.3); },
    },
    crawler: {   // low and wet, dragging itself along the floor
      v: { f0: [68, 92], shift: 0.86, rasp: 0.95, raspHz: 16, breath: 0.5, vol: 0.42 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.75, dur: rand(1.1, 1.6), from: 'oo', to: 'uh', raspHz: 11, atk: 0.2, vol: v.vol * 0.65 }); scrape(x, rand(0.1, 0.5), 0.6, 0.35); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.4, f1: f, dur: 0.5, from: 'er', to: 'ah', breath: 1.2, atk: 0.02, vol: v.vol * 1.1 }); scrape(x, 0, 0.35, 0.5); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.25, from: 'ah', to: 'uh', atk: 0.01 }); bite(x); scrape(x, 0, 0.18, 0.4); },
      die: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.5, dur: 0.8, from: 'uh', to: 'oo', rasp: 1, raspHz: 9, atk: 0.02 }); splat(x); },   // already on the floor: no fall
    },
    brute: {   // a deep growl, snorting and stamping; a bellow before it charges
      v: 'brute',
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.75, dur: rand(1.4, 2), from: 'uh', to: 'oo', atk: 0.2, vol: v.vol * 0.7 }); snort(x, rand(0.8, 1.4)); stomp(x, rand(0.1, 0.5), 0.45); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.05, dur: 0.9, from: 'ah', to: 'aa', atk: 0.03, vol: v.vol * 1.4, echo: 0.25 }); stomp(x, 0, 0.8); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.3, from: 'ah', to: 'uh', atk: 0.01, vol: v.vol * 1.2 }); whoosh(x, 0, 0.9, 260); thump(x, 0.14, 0.8); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.2, f1: f * 0.4, dur: 1.4, from: 'ah', to: 'oo', rasp: 1, raspHz: 9, atk: 0.03 }); splat(x); fall(x, 0.7, 1.2); },
      hit: (x, f, v) => { thump(x, 0, 0.45); if (Math.random() < 0.3) V(x, v, { f0: f * 1.4, f1: f, dur: 0.2, from: 'ah', atk: 0.01, vol: v.vol * 0.6, spare: true }); },
    },
    bloater: {   // gurgling belches and bubbles; it swells up before it bursts
      v: 'bloater',
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.85, dur: rand(1, 1.4), from: 'oo', to: 'uh', rasp: 1, raspHz: 8, breath: 0.7, atk: 0.12, vol: v.vol * 0.7 }); bubbles(x, rand(0.2, 0.6), randi(4, 6), f * 3, 0.35); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f, dur: 0.6, from: 'uh', to: 'aa', atk: 0.03, vol: v.vol * 1.2 }); bubbles(x, 0.1, 6, f * 4, 0.4); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.1, f1: f * 0.8, dur: 0.35, from: 'aa', to: 'oo', raspHz: 14, atk: 0.01 }); squelch(x, 0.8); },
      die: (x, f, v) => V(x, v, { f0: f * 0.9, f1: f * 1.7, dur: 0.45, from: 'oo', to: 'eh', rasp: 1, raspHz: 7, atk: 0.02, vol: v.vol * 1.2 }),   // (then it bursts: 'splat' and the blast)
      hit: (x, f) => { squelch(x, 0.55); bubbles(x, 0.03, 2, f * 3, 0.3); },
    },
    spitter: {   // a gargle, then clearing its throat: khhh
      v: { f0: [92, 118], shift: 0.95, rasp: 0.85, raspHz: 48, breath: 0.8, vol: 0.4 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.8, dur: rand(1, 1.3), from: 'uh', to: 'er', rasp: 1, atk: 0.12, vol: v.vol * 0.6 }); hock(x, rand(0.5, 0.9), 0.45); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.45, f1: f * 1.2, dur: 0.5, from: 'eh', to: 'er', breath: 1.3, rasp: 0.9, raspHz: 52, atk: 0.02, vol: v.vol * 1.1 }); hock(x, 0, 0.4); },
      attack: (x, f, v) => { hock(x, 0, 0.5); V(x, v, { at: 0.08, f0: f * 1.3, f1: f, dur: 0.22, from: 'ah', to: 'uh', atk: 0.01 }); bite(x); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.2, f1: f * 0.45, dur: 0.7, from: 'er', to: 'oo', rasp: 1, raspHz: 55, atk: 0.02 }); splat(x); fizz(x, 0.15, 0.7, 0.25); fall(x, 0.4); },
    },
    bombie: {   // whimpering and hyperventilating, the bomb ticking; a crazy cackle
      v: { f0: [125, 155], shift: 1, rasp: 0.45, raspHz: 36, breath: 0.6, vol: 0.38 },
      groan: (x, f, v) => { V(x, v, { f0: f * 1.4, f1: f * 1.15, dur: rand(0.7, 0.9), from: 'eh', to: 'oo', rasp: 1, raspHz: rand(6.5, 8), buzz: true, breath: 1.2, atk: 0.03, vol: v.vol * 0.7 }); ticking(x, 0.15, 5); },
      screech: (x, f, v) => V(x, v, { f0: f * 1.6, f1: f * 2.3, dur: 0.5, from: 'ah', to: 'eh', rasp: 0.6, breath: 0.9, atk: 0.02, vol: v.vol * 1.2 }),
      attack: (x, f, v) => V(x, v, { f0: f * 1.5, f1: f * 1.3, dur: 0.45, from: 'eh', to: 'ah', rasp: 1, raspHz: 9, buzz: true, atk: 0.01, vol: v.vol * 1.1 }),
      die: (x, f, v) => V(x, v, { f0: f * 2, f1: f * 1.1, dur: 0.25, from: 'eh', to: 'ah', atk: 0.005, vol: v.vol * 1.2 }),   // a yelp (and then the bomb)
      hit: (x, f, v) => { squelch(x); if (Math.random() < 0.5) V(x, v, { f0: f * 2, f1: f * 1.6, dur: 0.12, from: 'eh', atk: 0.005, vol: v.vol * 0.6, spare: true }); },
    },
    riot: {   // muffled behind the helmet, the gear rattling, the shield banged and bashed
      v: { f0: [70, 90], shift: 0.82, rasp: 0.8, raspHz: 24, breath: 0.15, vol: 0.55, lp: 900 },
      groan: (x, f, v) => { ZK.groan(x, f, v); gear(x, rand(0.2, 0.8)); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.1, dur: 0.5, from: 'ah', to: 'aa', atk: 0.02, vol: v.vol * 1.3 }); shieldBang(x, 0.05, 0.7); },
      attack: (x, f, v) => { shieldBang(x, 0, 0.9); V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.25, from: 'ah', to: 'uh', atk: 0.01 }); },
      die: (x, f, v) => { ZK.die(x, f, v); for (let i = 0; i < 3; i++) clank(x, 0.25 + i * 0.13 + Math.random() * 0.04, 0.5 - i * 0.12, 700 + Math.random() * 300); },   // and the shield clatters down
    },
    screamer: {   // sobbing; shrieks
      v: { f0: [240, 300], shift: 1.25, rasp: 0.5, raspHz: 44, breath: 0.75, vol: 0.4 },
      groan: (x, f, v) => V(x, v, { f0: f, f1: f * 0.85, dur: rand(1.1, 1.5), from: 'eh', to: 'oo', rasp: 1, raspHz: rand(3.5, 4.5), wobble: 0.12, breath: 1.1, atk: 0.1, vol: v.vol * 0.6 }),
      screech: (x, f, v) => V(x, v, { f0: f * 1.8, f1: f * 2.1, dur: 0.5, from: 'ah', to: 'eh', rasp: 0.6, raspHz: 46, atk: 0.02, vol: v.vol * 1.2 }),
      attack: (x, f, v) => { V(x, v, { f0: f * 1.7, f1: f * 1.4, dur: 0.25, from: 'ah', to: 'eh', atk: 0.01 }); bite(x); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.6, f1: f * 0.6, dur: 1.1, from: 'ah', to: 'oo', wobble: 0.1, atk: 0.02 }); splat(x); fall(x, 0.6); },   // a long wail fading out
      hit: (x, f, v) => { squelch(x); if (Math.random() < 0.4) V(x, v, { f0: f * 1.6, f1: f * 1.3, dur: 0.14, from: 'eh', atk: 0.005, vol: v.vol * 0.6, spare: true }); },
    },
    mannequin: {   // hollow plastic: creaking joints and knocks, a whisper, no breath and no goo
      groan: x => { creak(x, 0, rand(0.5, 0.9), 0.5, rand(1300, 2000)); if (Math.random() < 0.6) knock(x, rand(0.3, 0.8), 0.4, rand(500, 800)); },
      screech: x => { creak(x, 0, 0.35, 0.6, rand(1800, 2400)); whisper(x, 0.05, 0.9, 0.35); knock(x, 0.3, 0.5, 700); knock(x, 0.38, 0.4, 620); },
      attack: x => { whoosh(x, 0, 0.6, 600); knock(x, 0.1, 0.7, 760); knock(x, 0.16, 0.5, 540); },
      hit: x => { knock(x, 0, 0.7, rand(650, 950)); if (Math.random() < 0.4) creak(x, 0.05, 0.2, 0.4, 2200); },
      die: x => { creak(x, 0, 0.4, 0.5, 1600); let at = 0.1; for (let i = 0; i < 6; i++) { at += 0.05 + i * 0.03; knock(x, at, 0.7 - i * 0.08, 850 - i * 60 + Math.random() * 100); } fall(x, 0.5, 0.35); },   // falls to pieces
      roar: x => { creak(x, 0, 1.2, 0.7, 1500); whisper(x, 0.2, 1.4, 0.5); },
    },
    blob: { body: 'slime', pitch: 1.6 },   // a little slime: higher bloops
    // (dog, rat, bat, spider, slime and gator: their animal voices, AV and animal())
    // ---- bosses ----
    nurse: {   // THE HEAD NURSE: a witch's cackle, a hiss to hush you, a shriek; syringes breaking when she falls
      v: { f0: [150, 185], shift: 1.12, rasp: 0.7, raspHz: 30, breath: 0.6, vol: 0.75 },
      groan: (x, f, v) => { if (Math.random() < 0.55) V(x, v, { f0: f * 1.25, f1: f, dur: 0.8, from: 'eh', to: 'ah', rasp: 1, raspHz: 7, buzz: true, breath: 0.8, atk: 0.02 }); else { shush(x, 0, 1.1, 0.5); V(x, v, { at: 0.9, f0: f, f1: f * 0.8, dur: 1, from: 'oo', to: 'uh', atk: 0.2, vol: v.vol * 0.6 }); } },
      screech: (x, f, v) => V(x, v, { f0: f * 1.8, f1: f * 1.4, dur: 0.6, from: 'eh', to: 'aa', rasp: 0.6, atk: 0.02, vol: v.vol * 1.2, wet: 0.45 }),
      attack: (x, f, v) => { shush(x, 0, 0.25, 0.5); V(x, v, { at: 0.05, f0: f * 1.6, f1: f * 1.2, dur: 0.3, from: 'ah', to: 'eh', atk: 0.01 }); bite(x); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.8, f1: f * 0.5, dur: 1.6, from: 'ah', to: 'oo', wobble: 0.1, atk: 0.02, wet: 0.5, echo: 0.3 }); glass(x, 0.3, 5); splat(x); fall(x, 0.8, 1.1); },
      roar: (x, f, v) => { V(x, v, { f0: f * 1.2, f1: f * 2, dur: 1.6, from: 'ah', to: 'eh', wobble: 0.1, rasp: 0.8, atk: 0.1, wet: 0.55, echo: 0.35 }); shush(x, 1.4, 1.2, 0.5); rumble(x, 0, 2); },
    },
    roadhulk: {   // THE ROAD HULK: a huge growl, snorting and stamping
      v: 'roadhulk',
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.75, dur: rand(1.6, 2.2), from: 'uh', to: 'oo', atk: 0.25, vol: v.vol * 0.7 }); snort(x, rand(1, 1.6), 0.6); stomp(x, rand(0.1, 0.4), 0.6); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.05, dur: 1, from: 'ah', to: 'aa', atk: 0.03, vol: v.vol * 1.3, echo: 0.3 }); stomp(x, 0, 0.9); stomp(x, 0.35, 0.8); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.35, from: 'ah', to: 'uh', atk: 0.01, vol: v.vol * 1.2 }); whoosh(x, 0, 1, 220); thump(x, 0.18, 1); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.2, f1: f * 0.4, dur: 2, from: 'ah', to: 'oo', rasp: 1, raspHz: 9, atk: 0.05, wet: 0.5, echo: 0.3 }); fall(x, 1.1, 1.4); rumble(x, 1.1, 1.2); },
      roar: (x, f, v) => { ZK.roar(x, f, v); stomp(x, 0.3, 1); stomp(x, 0.9, 0.9); },
    },
    conductor: {   // THE CONDUCTOR: growls with a steam engine's chuff, and his train horn
      v: { f0: [46, 56], shift: 0.64, rasp: 1, raspHz: 16, breath: 0.45, vol: 0.9 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.78, dur: rand(1.3, 1.8), from: 'uh', to: 'oo', atk: 0.2, vol: v.vol * 0.65 }); chuff(x, rand(0.2, 0.6), 3); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.05, dur: 0.8, from: 'ah', to: 'aa', atk: 0.03, vol: v.vol * 1.2 }); horn(x, 0, 0.6, 0.45, TRAIN); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.3, from: 'ah', to: 'uh', atk: 0.01, vol: v.vol * 1.1 }); thump(x, 0.15, 0.9); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.2, f1: f * 0.4, dur: 1.8, from: 'ah', to: 'oo', rasp: 1, raspHz: 9, atk: 0.05 }); horn(x, 0.2, 1.6, 0.4, TRAIN, 0.7); fall(x, 1, 1.3); },   // his horn dies with him
      roar: (x, f, v) => { ZK.roar(x, f, v); horn(x, 0.25, 1.5, 0.55, TRAIN); chuff(x, 1.6, 4); },
    },
    mascot: {   // THE MEGA MASCOT: a muffled roar inside the costume (AV.mascot) and a squeaky toy somewhere in it
      add: (x, f, v, kind) => {
        if (kind === 'groan' || (kind === 'hit' && Math.random() < 0.3)) squeak(x, rand(0.1, 0.5), 0.4);
        else if (kind === 'roar') { squeak(x, 0.3, 0.5); squeak(x, 0.6, 0.45); }
        else if (kind === 'die') squeak(x, 0.9, 0.4, 0.5);
      },
    },
    ratking: {   // THE RAT KING: a rat's squeal, with a swarm chittering all round it
      add: (x, f, v, kind) => { if (kind === 'roar') swarm(x, 0.2, 2, 26); else if (kind === 'groan' || kind === 'screech') swarm(x, 0, 0.8, 10); else if (kind === 'die') swarm(x, 0.3, 1.5, 18); },
    },
    patientzero: {   // PATIENT ZERO: two voices at once (a deep growl and a high, wrong shriek), wet and bubbling
      v: { f0: [40, 48], shift: 0.6, rasp: 1, raspHz: 13, breath: 0.6, vol: 0.95 },
      groan: (x, f, v) => { const d = rand(1.6, 2.2); V(x, v, { f0: f, f1: f * 0.75, dur: d, from: 'uh', to: 'oo', atk: 0.25, vol: v.vol * 0.7 }); highVoice(x, f, 0.2, d * 0.8, 0.22); bubbles(x, 0.4, 5, 220, 0.35); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.05, dur: 0.9, from: 'ah', to: 'aa', atk: 0.03, vol: v.vol * 1.2 }); highVoice(x, f * 1.2, 0, 0.8, 0.35); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.35, from: 'ah', to: 'uh', atk: 0.01, vol: v.vol * 1.2 }); bite(x); squelch(x, 0.8); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.35, dur: 2.4, from: 'ah', to: 'oo', rasp: 1, raspHz: 8, atk: 0.05, wet: 0.55, echo: 0.35 }); highVoice(x, f, 0.1, 2, 0.35, 0.3); bubbles(x, 0.5, 10, 160, 0.5); fall(x, 1.4, 1.5); rumble(x, 1.4, 1.5); },
      roar: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.68, dur: 2.6, from: 'uh', to: 'aa', atk: 0.2, wet: 0.55, echo: 0.35 }); highVoice(x, f, 0.3, 2, 0.4); rumble(x, 0, 2.4); bubbles(x, 1, 8, 180, 0.45); },
    },
    captain: {   // THE RIOT CAPTAIN: barks through a megaphone, radio static, the siren
      v: { f0: [85, 100], shift: 0.9, rasp: 0.8, raspHz: 26, breath: 0.2, vol: 0.7, hp: 650, lp: 2800, makeup: 4.5 },
      groan: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 1.1, dur: 0.6, from: 'ah', to: 'uh', rasp: 1, raspHz: 4.5, buzz: true, atk: 0.01 }); radioStatic(x, 0, 0.12); radioStatic(x, 0.65, 0.08); },   // "HUP! HUP!"
      screech: (x, f, v) => { V(x, v, { f0: f * 1.6, f1: f * 1.2, dur: 0.5, from: 'aa', to: 'ah', atk: 0.01, vol: v.vol * 1.2 }); feedback(x, 0.05); },
      attack: (x, f, v) => { shieldBang(x, 0, 1); V(x, v, { f0: f * 1.3, f1: f, dur: 0.25, from: 'ah', to: 'uh', atk: 0.01 }); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.45, dur: 1.4, from: 'ah', to: 'oo', rasp: 1, raspHz: 10, atk: 0.03 }); radioStatic(x, 0.2, 0.5); for (let i = 0; i < 3; i++) clank(x, 0.4 + i * 0.15, 0.6 - i * 0.15, 650 + i * 80); fall(x, 0.9, 1.2); },
      roar: (x, f, v) => { V(x, v, { f0: f * 1.4, f1: f * 1.1, dur: 1.3, from: 'aa', to: 'uh', atk: 0.05, vol: v.vol * 1.2, wet: 0.5, echo: 0.3 }); siren(x, 0.3, 2.2, 0.35, 650, 1250, 0.5); rumble(x, 0, 1.6); },
    },
    lunchlady: {   // THE LUNCH LADY: a wet, bubbling cackle, and her ladle on the pots
      v: { f0: [130, 160], shift: 1.05, rasp: 0.95, raspHz: 13, breath: 0.55, vol: 0.8 },
      groan: (x, f, v) => { V(x, v, { f0: f * 1.2, f1: f, dur: 0.9, from: 'eh', to: 'ah', rasp: 1, raspHz: 6.5, buzz: true, breath: 0.9, atk: 0.02 }); bubbles(x, 0.3, 4, 260, 0.35); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.7, f1: f * 1.3, dur: 0.55, from: 'eh', to: 'aa', atk: 0.02, vol: v.vol * 1.2 }); clank(x, 0.05, 0.6, 1150); },
      attack: (x, f, v) => { clank(x, 0.06, 0.9, 1250); V(x, v, { f0: f * 1.4, f1: f, dur: 0.25, from: 'ah', to: 'uh', atk: 0.01 }); },   // a whack with the ladle
      die: (x, f, v) => { V(x, v, { f0: f * 1.6, f1: f * 0.5, dur: 1.5, from: 'ah', to: 'oo', rasp: 1, raspHz: 9, atk: 0.03 }); pans(x, 0.3); splat(x); fall(x, 0.9, 1.2); },
      roar: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 1.6, dur: 1.4, from: 'ah', to: 'eh', rasp: 0.8, atk: 0.1, wet: 0.5, echo: 0.3 }); pans(x, 0.4); bubbles(x, 0.9, 6, 240, 0.4); rumble(x, 0, 1.6); },
    },
    linebacker: {   // THE LINEBACKER: huffing, "HUT! HUT!", pads smacking, a ghostly crowd; a whistle when he goes down
      v: { f0: [60, 74], shift: 0.74, rasp: 0.9, raspHz: 22, breath: 0.5, vol: 0.9 },
      groan: (x, f, v) => V(x, v, { f0: f * 1.1, f1: f, dur: rand(1, 1.4), from: 'ah', to: 'uh', rasp: 1, raspHz: 2.3, buzz: true, breath: 1.5, atk: 0.05, vol: v.vol * 0.55 }),
      screech: (x, f, v) => V(x, v, { f0: f * 1.8, f1: f * 1.5, dur: 0.5, from: 'ah', to: 'uh', rasp: 1, raspHz: 4, buzz: true, atk: 0.01, vol: v.vol * 1.3 }),
      attack: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.1, dur: 0.22, from: 'ah', to: 'uh', atk: 0.005, vol: v.vol * 1.2 }); pads(x, 0.1); },
      die: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.4, dur: 1.5, from: 'ah', to: 'oo', rasp: 1, raspHz: 9, atk: 0.03 }); fall(x, 0.8, 1.3); trill(x, 1.3); },
      roar: (x, f, v) => { ZK.roar(x, f, v); crowd(x, 0.2, 3, 0.5); },
      hit: (x, f, v) => { pads(x, 0, 0.5); if (Math.random() < 0.3) V(x, v, { f0: f * 1.5, f1: f * 1.2, dur: 0.15, from: 'uh', atk: 0.01, vol: v.vol * 0.5, spare: true }); },
    },
    livewire: {   // THE LIVE WIRE: a voice that buzzes like a power line, sparks crackling; he powers down when he falls
      v: { f0: [58, 70], shift: 0.8, rasp: 1, raspHz: 60, buzz: true, breath: 0.3, vol: 0.85 },
      groan: (x, f, v) => { ZK.groan(x, f, v); crackle(x, 0.1, 6, 1.2, 0.35); },
      screech: (x, f, v) => { ZK.screech(x, f, v); crackle(x, 0, 8, 0.5, 0.45); },
      attack: (x, f, v) => { ZK.attack(x, f, v); crackle(x, 0.05, 6, 0.25, 0.6); },
      hit: x => { squelch(x); crackle(x, 0, 3, 0.1, 0.4); },
      die: (x, f, v) => { ZK.die(x, f, v); powerDown(x, 0, 1.8, 0.5); crackle(x, 0.1, 14, 1.5, 0.5); },
      roar: (x, f, v) => { ZK.roar(x, f, v); powerUp(x, 0.2, 1.4, 0.4); crackle(x, 0.2, 18, 1.8, 0.55); },
    },
    baggage: {   // THE BAGGAGE BRUTE: a deep roar, suitcase wheels rattling, luggage crashing down
      v: { f0: [44, 54], shift: 0.66, rasp: 1, raspHz: 15, breath: 0.4, vol: 0.9 },
      groan: (x, f, v) => { ZK.groan(x, f, v); wheels(x, rand(0.2, 0.6), 0.45); clank(x, rand(0.9, 1.3), 0.35, 900); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.05, dur: 0.9, from: 'ah', to: 'aa', atk: 0.03, vol: v.vol * 1.3 }); clank(x, 0.1, 0.6, 520); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.3, from: 'ah', to: 'uh', atk: 0.01, vol: v.vol * 1.2 }); whoosh(x, 0, 1, 200); thump(x, 0.18, 1); clank(x, 0.19, 0.5, 600); },   // a suitcase swung at you
      die: (x, f, v) => { ZK.die(x, f, v); luggage(x, 0.4); },
      roar: (x, f, v) => { ZK.roar(x, f, v); luggage(x, 0.5); },
    },
    general: {   // THE GENERAL: barked orders, marching boots, a brass alarm call
      v: { f0: [74, 90], shift: 0.82, rasp: 0.85, raspHz: 24, breath: 0.3, vol: 0.9 },
      groan: (x, f, v) => { V(x, v, { f0: f * 1.4, f1: f * 1.1, dur: 0.75, from: 'ah', to: 'eh', rasp: 1, raspHz: 3.2, buzz: true, atk: 0.01 }); boots(x, 0.9); },   // "HUP! TWO! THREE!"
      screech: (x, f, v) => V(x, v, { f0: f * 1.7, f1: f * 1.3, dur: 0.45, from: 'aa', to: 'ah', atk: 0.01, vol: v.vol * 1.3 }),
      attack: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.1, dur: 0.25, from: 'ah', to: 'uh', atk: 0.01 }); thump(x, 0.12, 0.9); clank(x, 0.13, 0.35, 1400); },   // a rifle-butt
      die: (x, f, v) => { ZK.die(x, f, v); radioStatic(x, 0.6, 0.6); },
      roar: (x, f, v) => { V(x, v, { f0: f * 1.4, f1: f * 1.05, dur: 1.4, from: 'aa', to: 'uh', atk: 0.05, vol: v.vol * 1.2, wet: 0.5, echo: 0.35 }); blare(x, 0.5); rumble(x, 0, 1.8); },
    },
    trucker: {   // THE BIG RIG: a deep growl over a diesel chug, and his air horn
      v: { f0: [42, 50], shift: 0.62, rasp: 1, raspHz: 14, breath: 0.45, vol: 0.9 },
      groan: (x, f, v) => { ZK.groan(x, f, v); chug(x, 0.1, 9); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 1.05, dur: 0.8, from: 'ah', to: 'aa', atk: 0.03, vol: v.vol * 1.2 }); horn(x, 0, 0.8, 0.55, AIRHORN); },
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.9, dur: 0.3, from: 'ah', to: 'uh', atk: 0.01, vol: v.vol * 1.2 }); thump(x, 0.15, 1); },
      die: (x, f, v) => { ZK.die(x, f, v); horn(x, 0.1, 1.8, 0.5, AIRHORN, 0.6); },
      roar: (x, f, v) => { ZK.roar(x, f, v); horn(x, 0.3, 1.6, 0.6, AIRHORN); },
    },
  });
  // ---- Walkers: a voice for each outfit (z.skin) ----------------------------------------
  // Most zombies are walkers, so every outfit sounds like who they were: its own pitch range and throat (SKV[skin].v) and,
  // only some of the time (mostly on a groan, a screech or the end), a noise that goes with the clothes. A skin with no
  // line here keeps the shared walker moan (civilian does on purpose). Skins come over Wi-Fi too, so look-ups use own().
  const often = p => Math.random() < (PHONE ? p * 0.6 : p);   // phones: fewer extra noises
  function cough(x, at, vol, n = 2) { const b = bus(x, vol, 0.2); for (let i = 0; i < n; i++) { const a = at + i * rand(0.2, 0.28), k = 1 - i * 0.25; nz(b, { at: a, dur: 0.13, type: 'bandpass', f0: 1500, f1: 700, q: 0.9, vol: 0.9 * k, atk: 0.006 }); osc(b, { at: a, dur: 0.09, f0: 170, f1: 90, vol: 0.35 * k }); } }   // khh-khh
  function wheeze(x, at, dur, vol) { const b = bus(x, vol, 0.25); nz(b, { at, dur, type: 'bandpass', f0: 2300, f1: 2800, q: 7, vol: 0.9, atk: dur * 0.5 }); osc(b, { at, dur, f0: 1850, f1: 2050, vol: 0.02, atk: dur * 0.5 }); }   // a thin whistle in the chest
  function sniff(x, at, vol) { const b = bus(x, vol, 0.15); for (let i = 0; i < 2; i++) nz(b, { at: at + i * 0.16, dur: 0.12, type: 'bandpass', f0: 2600, f1: 3600, q: 1.2, vol: 0.7, atk: 0.06 }); }   // sniffling
  function walkie(x, at) {   // the radio on a cop's belt: static, a voice you can't make out, the squelch
    const b = bus(x, 0.3, 0.1); nz(b, { at, dur: 0.14, type: 'bandpass', f0: 2400, q: 0.8, vol: 0.6 });
    let a = at + 0.15; for (let i = randi(3, 5); i > 0; i--) { const d = rand(0.07, 0.16); nz(b, { at: a, dur: d, type: 'bandpass', f0: rand(900, 1800), q: 4, vol: 0.55, atk: 0.02 }); a += d + rand(0.02, 0.08); }
    nz(b, { at: a, dur: 0.1, type: 'bandpass', f0: 2400, q: 0.8, vol: 0.45 }); osc(b, { type: 'square', at: a + 0.1, dur: 0.05, f0: 1250, vol: 0.05 });
  }
  function jangle(x, at, n, vol) { const b = bus(x, vol, 0.25); for (let i = 0; i < n; i++) { const a = at + Math.random() * 0.35, f = rand(2800, 6200); osc(b, { type: 'triangle', at: a, dur: rand(0.05, 0.12), f0: f, f1: f * 0.98, vol: 0.12 }); nz(b, { at: a, dur: 0.012, type: 'highpass', f0: 5000, vol: 0.35 }); } }   // a bunch of keys
  function rustle(x, at, n, vol) { const b = bus(x, vol, 0.1); for (let i = 0; i < n; i++) nz(b, { at: at + Math.random() * 0.45, dur: rand(0.03, 0.07), type: 'bandpass', f0: rand(2500, 6000), q: 1.6, vol: 0.6 }); }   // a crinkly bag (or a plastic suit)
  function tubes(x, at) { const b = bus(x, 0.25, 0.3); for (let i = 0; i < 3; i++) osc(b, { type: 'triangle', at: at + i * rand(0.06, 0.12), dur: 0.12, f0: rand(2500, 4200), vol: 0.15 }); }   // test tubes clinking in a pocket
  function respire(x, at, vol, tank) {   // breathing through a mask: in, then out; tank = a firefighter's air tank (a click and a sharp hiss)
    const b = bus(x, vol, 0.2);
    if (tank) { click(b, at, 2200, 0.8, 6); nz(b, { at: at + 0.02, dur: 0.45, type: 'highpass', f0: 3200, f1: 4200, vol: 1, atk: 0.12, sus: 0.6 }); }
    else nz(b, { at, dur: 0.6, type: 'bandpass', f0: 1500, f1: 2400, q: 1.6, vol: 1.6, atk: 0.3 });
    nz(b, { at: at + (tank ? 0.6 : 0.75), dur: 0.7, type: 'bandpass', f0: 1300, f1: 750, q: 1.2, vol: 1.4, atk: 0.08 });
  }
  function passAlarm(x, at) { const b = bus(x, 0.3, 0.3, 0.15); for (let i = 0; i < 3; i++) osc(b, { type: 'square', at: at + i * 0.3, dur: 0.24, f0: 2100, f1: 3300, vol: 0.05, sus: 0.7 }); }   // a firefighter's alarm shrieks when they stop moving
  function slosh(x, at, vol) { const b = bus(x, vol, 0.25); nz(b, { at, dur: 0.32, f0: 1900, f1: 350, vol: 0.85, atk: 0.02 }); nz(b, { at: at + 0.03, dur: 0.18, type: 'highpass', f0: 3400, vol: 0.22 }); osc(b, { at: at + 0.05, dur: 0.06, f0: 420, f1: 900, vol: 0.08 }); }   // a step in the muck
  function chime(x, at) { const b = bus(x, 0.3, 0.5, 0.15); osc(b, { type: 'triangle', at, dur: 0.7, f0: 1319, vol: 0.22 }); osc(b, { type: 'triangle', at: at + 0.4, dur: 1, f0: 1047, vol: 0.22 }); }   // the cabin chime: bing-bong
  function sneaker(x, at, vol) { const b = bus(x, vol, 0.2), f = rand(2400, 3000); osc(b, { type: 'triangle', at, dur: 0.08, f0: f, f1: f * 1.3, vol: 0.25 }); nz(b, { at, dur: 0.06, type: 'bandpass', f0: f * 1.2, q: 4, vol: 0.4 }); }   // squeak on the gym floor
  //                 pitch (Hz)      mouth size   rattle, rattle speed   breathiness    loudness (lp = muffled by a mask, hp = thin)
  const SKV = table({
    civilian: {},   // the shared walker moan
    patient: {   // weak and sick: a high, wavering moan, bare feet shuffling
      v: { f0: [118, 140], shift: 1.04, rasp: 0.5, raspHz: 34, breath: 0.6, wobble: 0.1, vol: 0.36 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.8, dur: rand(1.3, 1.9), from: 'oo', to: 'uh', wobble: 0.14, atk: 0.25, vol: v.vol * 0.65 }); if (often(0.4)) scrape(x, rand(0.3, 0.9), 0.4, 0.22); },
      screech: (x, f, v) => V(x, v, { f0: f * 1.6, f1: f * 1.9, dur: 0.6, from: 'oo', to: 'eh', breath: 1, atk: 0.04, vol: v.vol * 1.15 }),
      die: (x, f, v) => { V(x, v, { f0: f * 1.2, f1: f * 0.5, dur: 1.2, from: 'ah', to: 'oo', wobble: 0.12, rasp: 0.8, raspHz: 9, atk: 0.04 }); splat(x); fall(x, 0.7, 0.5); },   // a long sigh
    },
    doctor: {   // low muttering, a wheezy cough
      v: { f0: [70, 84], shift: 0.85, rasp: 0.6, raspHz: 20, breath: 0.35, vol: 0.42 },
      groan: (x, f, v) => { V(x, v, { f0: f * 1.1, f1: f * 0.95, dur: rand(1, 1.5), from: 'er', to: 'eh', rasp: 1, raspHz: rand(7, 9), buzz: true, atk: 0.05, vol: v.vol * 0.5 }); if (often(0.45)) cough(x, rand(1.1, 1.5), 0.4); },
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.5)) wheeze(x, 0.2, 0.9, 0.3); },
    },
    nurse: {   // high, sobbing, sniffling
      v: { f0: [150, 178], shift: 1.15, rasp: 0.45, raspHz: 40, breath: 0.55, vol: 0.36 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.85, dur: rand(1, 1.4), from: 'eh', to: 'oo', rasp: 1, raspHz: rand(4.5, 5.5), buzz: true, wobble: 0.1, breath: 1, atk: 0.06, vol: v.vol * 0.6 }); if (often(0.4)) sniff(x, rand(1.2, 1.6), 0.35); },
      screech: (x, f, v) => V(x, v, { f0: f * 1.7, f1: f * 1.45, dur: 0.5, from: 'eh', to: 'aa', rasp: 0.5, atk: 0.02, vol: v.vol * 1.2 }),
      die: (x, f, v) => { V(x, v, { f0: f * 1.5, f1: f * 0.6, dur: 1.1, from: 'ah', to: 'oo', wobble: 0.1, atk: 0.02 }); splat(x); fall(x, 0.6, 0.5); },   // a wail
    },
    cop: {   // a gruff bark, the radio on the belt crackling now and then
      v: { f0: [82, 98], shift: 0.9, rasp: 0.8, raspHz: 26, breath: 0.2, vol: 0.42 },
      groan: (x, f, v) => { ZK.groan(x, f, v); if (often(0.35)) walkie(x, rand(0.4, 1)); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.6, f1: f * 1.2, dur: 0.35, from: 'eh', to: 'ah', atk: 0.01, vol: v.vol * 1.25 }); if (often(0.3)) radioStatic(x, 0.3, 0.15); },   // "HEY!"
      attack: (x, f, v) => { ZK.attack(x, f, v); if (often(0.3)) gear(x, 0.05); },   // the belt and the cuffs rattling
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.5)) walkie(x, 0.9); },   // the radio goes on talking
    },
    worker: {   // grunting, and a tool clanking at the belt
      v: { f0: [98, 118], shift: 0.95, rasp: 0.85, raspHz: 32, breath: 0.3, vol: 0.4 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.9, dur: rand(0.8, 1.1), from: 'uh', to: 'ah', rasp: 1, raspHz: rand(2.2, 2.8), buzz: true, breath: 0.5, atk: 0.02, vol: v.vol * 0.65 }); if (often(0.35)) clank(x, rand(0.5, 1), 0.3, rand(800, 1100)); },   // "uh... uhh"
      attack: (x, f, v) => { V(x, v, { f0: f * 1.3, f1: f * 0.95, dur: 0.25, from: 'uh', to: 'ah', atk: 0.005, vol: v.vol * 1.2 }); bite(x); if (often(0.3)) clank(x, 0.1, 0.3, 950); },
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.4)) clank(x, rand(0.3, 0.5), 0.4, rand(700, 1000)); },   // something drops
    },
    shopper: {   // a whiny moan, the shopping bag crinkling
      v: { f0: [128, 150], shift: 1.1, rasp: 0.55, raspHz: 30, breath: 0.45, vol: 0.38 },
      groan: (x, f, v) => { V(x, v, { f0: f * 1.1, f1: f * 0.8, dur: rand(1, 1.4), from: 'eh', to: 'ah', atk: 0.12, vol: v.vol * 0.6 }); if (often(0.4)) rustle(x, rand(0.2, 0.7), 6, 0.3); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.7, f1: f * 2, dur: 0.45, from: 'ah', to: 'eh', rasp: 0.5, atk: 0.02, vol: v.vol * 1.2 }); if (often(0.5)) rustle(x, 0, 5, 0.35); },
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.5)) rustle(x, 0.4, 7, 0.35); },   // the bag drops
    },
    soldier: {   // a gruff growl, a barked HUP, gear rattling, the helmet clanking down
      v: { f0: [64, 76], shift: 0.8, rasp: 0.9, raspHz: 22, breath: 0.2, vol: 0.46 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.8, dur: rand(1, 1.4), from: 'uh', to: 'oo', atk: 0.15, vol: v.vol * 0.6 }); if (often(0.5)) gear(x, rand(0.3, 0.9)); },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.7, f1: f * 1.3, dur: 0.4, from: 'aa', to: 'ah', rasp: 1, raspHz: 5, buzz: true, atk: 0.01, vol: v.vol * 1.3 }); gear(x, 0.1); },
      attack: (x, f, v) => { ZK.attack(x, f, v); gear(x, 0.05); },
      die: (x, f, v) => { ZK.die(x, f, v); clank(x, rand(0.4, 0.55), 0.4, 720); if (often(0.5)) gear(x, 0.3); },
    },
    scientist: {   // wheezing and muttering, a mad giggle, test tubes clinking
      v: { f0: [100, 120], shift: 0.98, rasp: 0.45, raspHz: 18, breath: 0.75, wobble: 0.1, vol: 0.38 },
      groan: (x, f, v) => {
        if (Math.random() < 0.5) { V(x, v, { f0: f, f1: f * 0.9, dur: rand(1, 1.3), from: 'eh', to: 'er', rasp: 1, raspHz: rand(7.5, 9), buzz: true, atk: 0.05, vol: v.vol * 0.5 }); if (often(0.5)) wheeze(x, rand(1.1, 1.4), 0.7, 0.3); }
        else V(x, v, { f0: f * 1.5, f1: f * 1.25, dur: 0.7, from: 'eh', to: 'ah', rasp: 1, raspHz: rand(7, 8.5), buzz: true, breath: 0.9, atk: 0.02, vol: v.vol * 0.6 });   // hee-hee-hee
        if (often(0.3)) tubes(x, rand(0.2, 0.8));
      },
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.5)) glass(x, 0.4, 3); },   // the test tubes break
    },
    hazmat: {   // muffled behind the mask, breathing through the filter, the suit crinkling; air hissing out at the end
      v: { f0: [76, 94], shift: 0.85, rasp: 0.8, raspHz: 24, breath: 0.3, vol: 0.5, lp: 750 },
      groan: (x, f, v) => { if (Math.random() < 0.5) respire(x, 0, 0.45); else { ZK.groan(x, f, v); if (often(0.3)) rustle(x, rand(0.2, 0.8), 4, 0.2); } },
      screech: (x, f, v) => { ZK.screech(x, f, v); if (often(0.5)) rustle(x, 0, 5, 0.25); },
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.6)) fizz(x, 0.2, 1, 0.22); },
    },
    sewerman: {   // wet and gurgling, splashing through the muck
      v: { f0: [78, 96], shift: 0.86, rasp: 1, raspHz: 11, breath: 0.6, vol: 0.42 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.8, dur: rand(1, 1.5), from: 'oo', to: 'uh', raspHz: rand(8, 11), atk: 0.15, vol: v.vol * 0.6 }); if (often(0.4)) bubbles(x, rand(0.2, 0.7), 4, f * 3, 0.3); if (often(0.5)) { const a = rand(0, 0.5); slosh(x, a, 0.28); slosh(x, a + 0.45, 0.24); } },
      screech: (x, f, v) => { V(x, v, { f0: f * 1.4, f1: f * 1.1, dur: 0.55, from: 'uh', to: 'aa', breath: 1, atk: 0.03, vol: v.vol * 1.15 }); if (often(0.5)) slosh(x, 0.05, 0.35); },
      attack: (x, f, v) => { ZK.attack(x, f, v); squelch(x, 0.5); },
      die: (x, f, v) => { ZK.die(x, f, v); slosh(x, rand(0.35, 0.5), 0.45); },   // down into the muck
    },
    firefighter: {   // muffled behind the mask, the air tank hissing; the alarm on the coat shrieks when they fall
      v: { f0: [68, 82], shift: 0.82, rasp: 0.85, raspHz: 22, breath: 0.35, vol: 0.5, lp: 950 },
      groan: (x, f, v) => { if (Math.random() < 0.5) respire(x, 0, 0.45, true); else { ZK.groan(x, f, v); if (often(0.3)) clank(x, rand(0.4, 0.9), 0.25, 1050); } },
      screech: (x, f, v) => { ZK.screech(x, f, v); if (often(0.4)) respire(x, 0.6, 0.35, true); },
      attack: (x, f, v) => { ZK.attack(x, f, v); if (often(0.3)) clank(x, 0.05, 0.3, 900); },   // the axe
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.7)) passAlarm(x, 0.8); },
    },
    pilot: {   // a thin, tired drawl; the cabin chime now and then
      v: { f0: [92, 110], shift: 0.93, rasp: 0.6, raspHz: 30, breath: 0.3, vol: 0.42, hp: 300 },
      groan: (x, f, v) => { V(x, v, { f0: f, f1: f * 0.85, dur: rand(1.3, 1.8), from: 'ah', to: 'er', wobble: 0.03, atk: 0.2, vol: v.vol * 0.6 }); if (often(0.2)) chime(x, rand(0.8, 1.4)); },
      screech: (x, f, v) => { ZK.screech(x, f, v); if (often(0.3)) chime(x, 0.5); },
      die: (x, f, v) => { ZK.die(x, f, v); if (often(0.4)) chime(x, 0.9); },
    },
    janitor: {   // an old mumble, a big bunch of keys jangling
      v: { f0: [72, 88], shift: 0.84, rasp: 0.9, raspHz: 19, breath: 0.4, vol: 0.42 },
      groan: (x, f, v) => { ZK.groan(x, f, v); if (often(0.5)) jangle(x, rand(0.1, 0.6), 6, 0.3); },
      screech: (x, f, v) => { ZK.screech(x, f, v); if (often(0.5)) jangle(x, 0, 7, 0.35); },
      attack: (x, f, v) => { ZK.attack(x, f, v); if (often(0.4)) jangle(x, 0, 3, 0.3); },
      die: (x, f, v) => { ZK.die(x, f, v); jangle(x, rand(0.4, 0.55), 8, 0.4); },   // the keys hit the floor
    },
    athlete: {   // panting hard and fast, sneakers squeaking
      v: { f0: [108, 128], shift: 1, rasp: 0.6, raspHz: 36, breath: 0.9, vol: 0.38 },
      groan: (x, f, v) => { V(x, v, { f0: f * 1.1, f1: f, dur: rand(0.9, 1.2), from: 'ah', to: 'uh', rasp: 1, raspHz: rand(7, 8.5), buzz: true, breath: 1.6, atk: 0.02, vol: v.vol * 0.7 }); if (often(0.35)) { sneaker(x, rand(0.1, 0.5), 0.3); sneaker(x, rand(0.6, 1), 0.25); } },   // huh-huh-huh
      screech: (x, f, v) => { V(x, v, { f0: f * 1.6, f1: f * 1.3, dur: 0.45, from: 'ah', to: 'aa', breath: 1.2, atk: 0.01, vol: v.vol * 1.2 }); sneaker(x, 0, 0.35); },
      attack: (x, f, v) => { ZK.attack(x, f, v); if (often(0.3)) sneaker(x, 0, 0.3); },
    },
  });
  const NONE = {};
  function zombie(z, kind) {
    if (!ready() || !z || typeof z.type !== 'string' || !own(ZK, kind)) return;
    if ((kind === 'attack' && limited('zatk', 60)) || (kind === 'die' && limited('zdie', 40)) || (kind === 'hit' && limited('zhit', 45))) return;
    if (busy(kind === 'roar')) return;
    const T = own(ZTYPES, z.type) ? ZTYPES[z.type] : null;
    const S = z.type === 'walker' && own(SKV, z.skin) ? SKV[z.skin] : own(ZSND, z.type) ? ZSND[z.type] : NONE;   // walkers: by outfit
    const body = S.body || (T && T.body) || '';
    const vk = typeof S.v === 'string' ? S.v : T && T.voice;
    const v = own(AV, body) ? AV[body] : (S.v && typeof S.v === 'object' ? S.v : own(ZV, vk) ? ZV[vk] : ZV.walker);
    const f = rand(v.f0[0], v.f0[1]) * (+z.voice || 1) * (S.pitch || 1);
    try {
      if (S[kind]) S[kind](z, f, v);
      else if (own(AV, body)) animal(z, kind, body, !!(T && T.boss), S.pitch || 1);
      else ZK[kind](z, f, v);
      if (S.add) S.add(z, f, v, kind);
    } catch (e) { oops(e); }
  }

  // ---- Everything else ------------------------------------------------------
  const FX = {
    ...GUNS,
    hurt(x, who = 0) {   // an "oof!" (a different one each time) and a thump
      const f = (who ? 210 : 165) * rand(0.92, 1.08);
      voice(x, { f0: f, f1: f * 0.74, dur: rand(0.18, 0.26), from: pick(['uh', 'ah', 'eh']), to: 'uh', rasp: 0.1, raspHz: 30, breath: 0.35, vol: 0.4, shift: 1.1, atk: 0.01, wet: 0.1, makeup: 3, must: true });
      const b = bus(x, 0.6, 0.1); nz(b, { dur: 0.1, f0: 700, f1: 120, vol: 0.8 }); osc(b, { dur: 0.1, f0: 110, f1: 50, vol: 0.6 });
    },
    die(x, who = 0) {
      voice(x, { f0: who ? 230 : 180, f1: who ? 120 : 90, dur: 0.7, from: 'ah', to: 'uh', rasp: 0.2, breath: 0.4, vol: 0.45, shift: 1.1, atk: 0.02, makeup: 3, must: true });
      const b = bus(undefined, 0.5, 0.4); [392, 330, 262, 196].forEach((f, i) => osc(b, { type: 'triangle', at: 0.3 + i * 0.22, dur: 0.3, f0: f, f1: f * 0.97, vol: 0.35 }));
    },
    swap(x, id) { const w = weaponIn(id), b = bus(x, 0.9, 0.1); (own(RAISE, w) ? RAISE[w] : RAISE.pistol)(b); },
    dryfire(x, id) { dryfire(x, id); },
    step(x, kind) { step(x, kind); },
    splash(x) { step(x, 'water'); },   // walking through water (js/player.js)
    drumhit(x) {   // a bullet hitting a metal barrel: a hollow bong
      const b = bus(x, 0.55, 0.25);
      osc(b, { type: 'triangle', dur: 0.3, f0: 430, f1: 395, vol: 0.3 }); osc(b, { dur: 0.22, f0: 690, f1: 660, vol: 0.14 });
      nz(b, { dur: 0.04, type: 'bandpass', f0: 2400, q: 3, vol: 0.7 });
    },
    hiss(x) {   // a gas tank's valve breaks: pop, then a screaming hiss as it takes off
      const b = bus(x, 0.9, 0.25, 0.1);
      nz(b, { dur: 0.04, type: 'highpass', f0: 2000, vol: 1 });
      nz(b, { at: 0.02, dur: 1.2, type: 'highpass', f0: 3000, f1: 5000, vol: 0.5, atk: 0.03 });
      nz(b, { at: 0.02, dur: 1.1, type: 'bandpass', f0: 900, f1: 1800, q: 2, vol: 0.4, atk: 0.05 });
      osc(b, { at: 0.05, dur: 1.0, f0: 1400, f1: 2600, vol: 0.05, atk: 0.1 });
    },
    fireball(x) {   // an oil drum going up: a boom and a roaring WHOOMP of fire
      const b = bus(x, 1.1, 0.45, 0.25), p = shaper(b, grit);
      nz(p, { dur: 0.03, type: 'highpass', f0: 900, vol: 1.1 });
      nz(p, { dur: 1.1, f0: 1800, f1: 80, vol: 1.2 });
      osc(b, { dur: 0.7, f0: 70, f1: 24, vol: 1.2 });
      nz(b, { at: 0.04, dur: 1.5, type: 'bandpass', f0: 240, f1: 900, q: 0.8, vol: 0.8, atk: 0.1 });
    },
    slime(x) {   // the sticky slime barrel: a big wet SPLURT and a bloop
      const b = bus(x, 1, 0.3, 0.1), p = shaper(b, grit);
      nz(p, { dur: 0.5, f0: 900, f1: 70, vol: 1.1 });
      osc(b, { dur: 0.35, f0: 240, f1: 90, vol: 0.7 }); osc(b, { at: 0.16, dur: 0.25, f0: 360, f1: 150, vol: 0.4 });
      for (let i = 0; i < 4; i++) nz(b, { at: 0.1 + Math.random() * 0.5, dur: 0.06, type: 'bandpass', f0: 250 + Math.random() * 400, q: 3, vol: 0.45 });
    },
    shock(x) {   // the electric barrel: a crackling ZZZAP and a buzz
      const b = bus(x, 0.8, 0.3, 0.15);
      nz(b, { dur: 0.05, type: 'highpass', f0: 3000, vol: 1 });
      osc(b, { type: 'sawtooth', dur: 0.6, f0: 120, f1: 60, vol: 0.35 });
      osc(b, { type: 'square', dur: 0.5, f0: 240, f1: 180, vol: 0.12 });
      for (let i = 0; i < 10; i++) nz(b, { at: Math.random() * 0.6, dur: 0.02, type: 'highpass', f0: 2500 + Math.random() * 3000, vol: 0.6 });
    },
    jet(x) {   // a fighter jet screaming past
      const b = bus(x, 1, 0.3, 0.2);
      nz(b, { dur: 1.6, type: 'bandpass', f0: 2600, f1: 300, q: 0.9, vol: 0.9, atk: 0.35 });
      nz(b, { dur: 1.6, f0: 900, f1: 120, vol: 0.7, atk: 0.4 });
      osc(b, { type: 'sawtooth', dur: 1.5, f0: 420, f1: 140, vol: 0.08, atk: 0.4 });
    },
    bomber(x) {   // the deep drone of a big bomber going over
      const b = bus(x, 0.9, 0.35, 0.2, 4);   // a long sound: keep its mixer 4 seconds
      osc(b, { type: 'sawtooth', dur: 3, f0: 70, f1: 58, vol: 0.18, atk: 0.8 }); osc(b, { type: 'sawtooth', dur: 3, f0: 71.5, f1: 59, vol: 0.14, atk: 0.8 });
      nz(b, { dur: 3, f0: 500, f1: 300, vol: 0.4, atk: 0.8 });
    },
    whistle(x) { const b = bus(x, 0.6, 0.2); osc(b, { dur: 0.9, f0: 1900, f1: 500, vol: 0.09, atk: 0.05 }); },   // a falling bomb, a coach's whistle
    slowmo() {   // time slows down: a deep, swelling WHOOOM
      const b = bus(undefined, 0.9, 0.6, 0.3);
      osc(b, { dur: 1.6, f0: 70, f1: 32, vol: 0.9, atk: 0.15 });
      nz(b, { dur: 1.4, type: 'lowpass', f0: 900, f1: 120, vol: 0.6, atk: 0.4 });
    },
    fuse(x) {   // a Bomb Carrier lights its fuse: a sizzle and beeps getting faster
      const b = bus(x, 0.8, 0.15);
      nz(b, { dur: 0.85, type: 'highpass', f0: 4000, f1: 6000, vol: 0.35, atk: 0.02 });
      [0, 0.22, 0.4, 0.54, 0.65, 0.74, 0.81].forEach(at => osc(b, { type: 'square', at, dur: 0.05, f0: 1500, vol: 0.16 }));
    },
    scream(x) {   // the Screamer: a long, horrible shriek
      voice(x, { f0: 520, f1: 760, dur: 1.1, from: 'ah', to: 'eh', rasp: 0.7, raspHz: 46, breath: 0.9, vol: 0.5, shift: 1.35, atk: 0.04, wet: 0.5, echo: 0.35, must: true });
      const b = bus(x, 0.45, 0.4, 0.2); nz(b, { dur: 1.1, type: 'bandpass', f0: 2600, f1: 3400, q: 2, vol: 0.5, atk: 0.05 });
    },
    radio() {   // a crackly radio call
      const b = bus(undefined, 0.6, 0.05);
      nz(b, { dur: 0.25, type: 'bandpass', f0: 1800, q: 2, vol: 0.6 });
      [0.3, 0.42].forEach(at => osc(b, { type: 'square', at, dur: 0.08, f0: 1200, vol: 0.12 }));
    },
    stomp(x) { const b = bus(x, 1.1, 0.4, 0.2), p = shaper(b, punch); nz(p, { dur: 0.6, f0: 500, f1: 40, vol: 1 }); osc(b, { dur: 0.5, f0: 60, f1: 25, vol: 1.1 }); },
    jump(x) { const b = bus(x, 0.35, 0.05); nz(b, { dur: 0.1, type: 'bandpass', f0: 700, f1: 1500, q: 1, vol: 0.5 }); },
    land(x) { const b = bus(x, 0.4, 0.05); nz(b, { dur: 0.08, f0: 600, f1: 100, vol: 0.8 }); },
    coin() { const b = bus(undefined, 1, 0.15); osc(b, { type: 'square', dur: 0.06, f0: 988, vol: 0.3 }); osc(b, { type: 'square', at: 0.05, dur: 0.16, f0: 1319, vol: 0.3 }); osc(b, { at: 0.05, dur: 0.25, f0: 2638, vol: 0.12 }); },
    heal() { const b = bus(undefined, 0.5, 0.2); osc(b, { dur: 0.12, f0: 520, vol: 0.4 }); osc(b, { at: 0.08, dur: 0.22, f0: 780, vol: 0.4 }); },
    wave() {   // a low horn and zombies moaning all around you
      const b = bus(undefined, 0.6, 0.4); osc(b, { type: 'sawtooth', dur: 0.6, f0: 110, vol: 0.18, atk: 0.05 }); osc(b, { type: 'sawtooth', at: 0.3, dur: 1, f0: 82, vol: 0.18, atk: 0.05 });
      [-1, 0, 1].forEach((side, i) => voice(G.me ? { x: G.me.x + Math.cos(G.me.a + side * 1.4) * 9, y: G.me.y + Math.sin(G.me.a + side * 1.4) * 9 } : undefined, { ...ZV.walker, f0: 90 + i * 12, f1: 70 + i * 8, dur: 1.4, from: 'oo', to: 'ah', at: 0.25 + i * 0.35, atk: 0.2, vol: 0.3 }));
    },
    clear() { const b = bus(undefined, 0.4, 0.3); [523, 659, 784, 1047].forEach((f, i) => osc(b, { type: 'square', at: i * 0.09, dur: 0.14, f0: f, vol: 0.2 })); },
    levelup() { const b = bus(undefined, 0.4, 0.3); [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => osc(b, { type: 'square', at: i * 0.1, dur: 0.16, f0: f, vol: 0.2 })); },
    buy() { const b = bus(undefined, 0.5, 0.2); click(b, 0, 2000, 1); [660, 880, 1320].forEach((f, i) => osc(b, { type: 'triangle', at: 0.05 + i * 0.07, dur: 0.12, f0: f, vol: 0.35 })); },
    nope() { const b = bus(undefined, 0.4, 0.1); osc(b, { type: 'square', dur: 0.15, f0: 160, f1: 120, vol: 0.2 }); },
    click() { const b = bus(undefined, 0.4, 0.05); osc(b, { type: 'triangle', dur: 0.05, f0: 700, vol: 0.3 }); },
    paper() { const b = bus(undefined, 0.6, 0.15); for (let i = 0; i < 7; i++) nz(b, { at: i * 0.05 + Math.random() * 0.02, dur: 0.05 + Math.random() * 0.06, type: 'bandpass', f0: 2200 + Math.random() * 2600, f1: 1400, q: 1.1, vol: 0.32 }); },
    scribble() { const b = bus(undefined, 0.45, 0.05); for (let i = 0; i < 10; i++) nz(b, { at: i * 0.075, dur: 0.055, type: 'bandpass', f0: 3800 + (i % 2) * 1700, f1: 2800, q: 4, vol: 0.13 }); },
    // Part 3: doors, pickups and secrets
    door(x) {   // a heavy sliding door: a hiss of air and a rumble
      const b = bus(x, 0.7, 0.25);
      nz(b, { dur: 0.45, type: 'bandpass', f0: 900, f1: 400, q: 0.8, vol: 0.5, atk: 0.03 });
      osc(b, { type: 'sawtooth', dur: 0.5, f0: 70, f1: 55, vol: 0.12, atk: 0.05 });
      click(b, 0.48, 1200, 1.5);
    },
    locked(x) { const b = bus(x, 0.6, 0.1); osc(b, { type: 'square', dur: 0.12, f0: 220, vol: 0.25 }); osc(b, { type: 'square', at: 0.14, dur: 0.18, f0: 165, vol: 0.25 }); },
    pickup() { const b = bus(undefined, 0.6, 0.1); click(b, 0, 2400, 1.2); osc(b, { type: 'triangle', at: 0.03, dur: 0.1, f0: 880, f1: 1320, vol: 0.3 }); },
    keycard() { const b = bus(undefined, 0.5, 0.3); [784, 988, 1175, 1568].forEach((f, i) => osc(b, { type: 'triangle', at: i * 0.07, dur: 0.2, f0: f, vol: 0.3 })); },
    secret() { const b = bus(undefined, 0.45, 0.4); [523, 784, 659, 1047, 1319].forEach((f, i) => osc(b, { type: 'square', at: i * 0.11, dur: 0.18, f0: f, vol: 0.16 })); },
    armor() { const b = bus(undefined, 0.6, 0.15); click(b, 0, 1600, 1.5); osc(b, { type: 'triangle', at: 0.04, dur: 0.25, f0: 440, f1: 660, vol: 0.35 }); },
    pin() { const b = bus(undefined, 0.45, 0.3); [880, 1320].forEach((f, i) => osc(b, { type: 'triangle', at: i * 0.09, dur: 0.22, f0: f, vol: 0.3 })); },
  };
  const LIMITS = { headshot: 70, ricochet: 60, smash: 40, step: 120, splash: 120, door: 120, pickup: 60, coin: 45, hurt: 100, mini: PHONE ? 70 : 0, smg: PHONE ? 70 : 0, turret: PHONE ? 80 : 0, turretmount: 200, overheat: 500, land: 80, clang: 50, zap: 40, saberhit: 50, thud: 60, splat: 60, clink: 60, crack: 50, beep: 80, drumhit: 60, slime: 70, fuse: 60, scream: 250, swap: 80, dryfire: 150, bigboom: PHONE ? 300 : 70 };   // phones: at most about 3 big booms a second
  const EXTRAS = new Set(['coin', 'jump', 'land', 'clang', 'thud', 'zap', 'splat', 'clink', 'crack', 'drumhit']);   // can wait when it's busy
  function play(name, x, extra) {
    if (x === null) x = undefined;
    if (!ready() || !Object.prototype.hasOwnProperty.call(FX, name)) return;   // a name from a Wi-Fi host like "constructor" finds nothing
    if (LIMITS[name] && limited(name, LIMITS[name])) return;
    if (busy(!EXTRAS.has(name))) return;
    try { FX[name](x, extra); } catch (e) { oops(e); }   // an audio hiccup: never stop the game for it
  }

  // ---- Ambience: a quiet bed of sound for each place (only on this device, never sent over Wi-Fi) ----
  // AMB[level id] (or a level's own `amb: 'other id'`):
  //   bed: [filter, Hz, Q, loudness] = a soft looped rumble (a building, a tunnel, the city far away); flow = it
  //        wobbles that many times a second (running water)
  //   air: [Hz, Q, loudness, drift] = a draft or the wind: its pitch wanders by `drift`; wind: true = louder outdoors
  //   hum: [Hz, loudness] = lights and machines
  //   ev: [[event, min s, max s], ...] = things you hear now and then, somewhere around you (AEV below)
  // Phones play only one layer (the air, or the bed made higher) and the events half as often.
  const AMB_VOL = PHONE ? 0.35 : 0.4;
  const AMB = table({
    hospital: { bed: ['lowpass', 170, 0.7, 0.165], air: [650, 0.9, 0.15, 0.15], hum: [120, 0.012], wind: true, ev: [['monitor', 9, 18], ['pa', 28, 50], ['buzz', 10, 22], ['moan', 14, 28], ['creak', 18, 34]] },
    downtown: { bed: ['lowpass', 260, 0.6, 0.15], air: [520, 0.7, 0.4, 0.35], wind: true, ev: [['siren', 16, 30], ['alarm', 34, 60], ['moan', 9, 18], ['thunder', 28, 55], ['debris', 18, 36], ['gust', 8, 16]] },
    police: { bed: ['lowpass', 190, 0.7, 0.15], air: [700, 0.9, 0.125, 0.15], hum: [120, 0.012], wind: true, ev: [['radio', 10, 20], ['siren', 24, 44], ['beeps', 22, 40], ['buzz', 14, 26], ['moan', 14, 26]] },
    subway: { bed: ['lowpass', 110, 0.8, 0.24], air: [300, 0.8, 0.25, 0.3], ev: [['train', 30, 50], ['drip', 4, 10], ['clank', 14, 28], ['moan', 12, 24], ['buzz', 16, 30]] },
    school: { bed: ['lowpass', 210, 0.7, 0.15], air: [560, 0.8, 0.15, 0.25], hum: [120, 0.008], wind: true, ev: [['bell', 45, 80], ['buzz', 10, 20], ['debris', 14, 28], ['moan', 12, 24], ['creak', 16, 30]] },
    mall: { bed: ['lowpass', 240, 0.7, 0.165], air: [800, 0.9, 0.125, 0.15], hum: [120, 0.008], ev: [['muzak', 18, 34], ['pa', 30, 55], ['debris', 14, 28], ['moan', 12, 22], ['buzz', 16, 30]] },
    stadium: { bed: ['lowpass', 230, 0.6, 0.135], air: [480, 0.7, 0.45, 0.35], hum: [120, 0.006], wind: true, ev: [['crowd', 24, 44], ['thunder', 30, 60], ['moan', 9, 18], ['clank', 16, 30], ['gust', 8, 16], ['buzz', 20, 36]] },
    sewers: { bed: ['bandpass', 420, 0.5, 0.36], flow: 5.5, air: [260, 0.8, 0.2, 0.3], ev: [['drip', 1.5, 4], ['drips', 5, 10], ['clank', 12, 24], ['steam', 22, 40], ['moan', 12, 24], ['bubbles', 10, 20]] },
    power: { bed: ['lowpass', 140, 0.8, 0.18], air: [950, 3, 0.075, 0.05], hum: [120, 0.02], ev: [['zap', 6, 14], ['steam', 14, 28], ['clank', 10, 20], ['drip', 10, 20], ['buzz', 12, 24]] },
    airport: { bed: ['lowpass', 210, 0.7, 0.15], air: [600, 0.8, 0.2, 0.3], wind: true, ev: [['pa', 20, 40], ['jet', 40, 70], ['beeps', 18, 34], ['debris', 16, 30], ['moan', 12, 24]] },
    highway: { bed: ['lowpass', 200, 0.6, 0.105], air: [500, 0.7, 0.35, 0.4], wind: true, ev: [['siren', 20, 40], ['alarm', 30, 55], ['thunder', 30, 60], ['moan', 8, 16]] },
    bunker: { bed: ['lowpass', 130, 0.8, 0.18], air: [600, 0.9, 0.175, 0.25], hum: [120, 0.012], wind: true, ev: [['klaxon', 35, 60], ['radio', 16, 30], ['clank', 10, 20], ['beeps', 18, 34], ['drip', 8, 16]] },
    lab: { bed: ['lowpass', 150, 0.8, 0.165], air: [900, 1.2, 0.125, 0.15], hum: [120, 0.016], wind: true, ev: [['bubbles', 6, 12], ['beeps', 8, 16], ['steam', 16, 30], ['klaxon', 40, 70], ['monitor', 28, 50], ['zap', 20, 40]] },
    default: { bed: ['lowpass', 200, 0.7, 0.15], air: [600, 0.8, 0.15, 0.25], wind: true, ev: [['moan', 12, 24], ['debris', 16, 30]] },
  });
  // One-off sounds in the distance, somewhere around you (from a direction, quieter far away, muffled behind walls).
  const spot = (a, b) => { const me = G.me, an = rand(Math.PI * 2), d = rand(a, b); return { x: me.x + Math.cos(an) * d, y: me.y + Math.sin(an) * d }; };
  const AEV = table({
    monitor() {   // a heart monitor beeping in another room (now and then it flatlines)
      const b = bus(spot(4, 10), 0.32, 0.3, 0, 6), flat = Math.random() < 0.25, n = flat ? 3 : randi(4, 6);
      for (let i = 0; i < n; i++) osc(b, { at: i * 0.8, dur: 0.1, f0: 990, vol: 0.22, atk: 0.005 });
      if (flat) osc(b, { at: n * 0.8, dur: 2.4, f0: 990, vol: 0.18, atk: 0.005, sus: 0.85 });
    },
    pa() {   // a chime on the speakers, then a voice you can't make out
      const b = bus(spot(5, 12), 0.2, 0.6, 0.25, 5);
      osc(b, { type: 'triangle', dur: 0.8, f0: 784, vol: 0.3 }); osc(b, { type: 'triangle', at: 0.45, dur: 1.2, f0: 622, vol: 0.3 });
      let at = 1.5; for (let i = 0; i < 8; i++) { const d = rand(0.09, 0.18); nz(b, { at, dur: d, type: 'bandpass', f0: rand(600, 1500), q: 5, vol: 0.45, atk: 0.02 }); at += d + rand(0.03, 0.12); }
    },
    siren() { siren(spot(11, 16), 0, 6, 0.25, 600, 1100, 3); },   // a siren far away across the city
    drip() { const b = bus(spot(2, 8), 0.4, 0.6, 0.15), f = rand(900, 1700); osc(b, { dur: 0.05, f0: f, f1: f * 2.3, vol: 0.35, atk: 0.002 }); osc(b, { at: 0.01, dur: 0.12, f0: f * 1.6, f1: f * 1.25, vol: 0.06 }); },   // plink
    drips() { const b = bus(spot(2, 7), 0.35, 0.6, 0.15); for (let i = 0; i < 3; i++) { const f = rand(900, 1700), at = rand(0, 1.4); osc(b, { at, dur: 0.05, f0: f, f1: f * 2.3, vol: 0.35, atk: 0.002 }); } },
    train() {   // a train in another tunnel: a rumble, the wheels clacking over the joints, a squeal of brakes
      const b = bus(spot(8, 14), 0.6, 0.5, 0.2, 8);
      nz(b, { dur: 6, f0: 260, f1: 140, vol: 0.9, atk: 2, sus: 0.6, brown: true });
      for (let k = 0.8; k < 5; k += 0.55) { click(b, k, 700, 0.5, 4); click(b, k + 0.09, 650, 0.45, 4); }
      osc(b, { at: 4.2, dur: 1.2, f0: 2900, f1: 3150, vol: 0.025, atk: 0.3 });
    },
    clank() {   // a pipe or a beam knocking somewhere, ringing on
      const b = bus(spot(5, 12), 0.45, 0.8, 0.3, 4), f = rand(300, 700);
      osc(b, { type: 'triangle', dur: 1.6, f0: f, f1: f * 0.99, vol: 0.2 }); osc(b, { dur: 1, f0: f * 2.76, vol: 0.06 }); osc(b, { dur: 0.8, f0: f * 5.4, vol: 0.03 });
      nz(b, { dur: 0.04, type: 'bandpass', f0: 1800, q: 2, vol: 0.5 });
    },
    moan() {   // a zombie moaning somewhere far off
      if (voices >= MAX_VOICES - 2) return;
      voice(spot(9, 15), { ...ZV.walker, f0: rand(80, 110), f1: rand(60, 80), dur: rand(1.4, 2.2), from: pick(['oo', 'uh']), to: pick(['ah', 'oo']), atk: 0.3, vol: 0.28, wet: 0.7, echo: 0.4 });
    },
    thunder() { const b = bus(spot(14, 20), 0.7, 0.7, 0.3, 6); nz(b, { dur: 0.35, f0: 1500, f1: 300, vol: 0.5 }); nz(b, { at: 0.1, dur: 4, f0: 420, f1: 55, vol: 1, atk: 0.25, brown: true }); },
    gust() { const b = bus(spot(1.5, 3), envOut ? 0.4 : 0.15, 0.3, 0, 4); nz(b, { dur: 2.6, type: 'bandpass', f0: 300, f1: 1000, q: 0.8, vol: 0.6, atk: 1.1, sus: 0.55 }); },   // a gust of wind (faint indoors)
    bell() {   // the school bell, still ringing on its timer
      const b = bus(spot(6, 12), 0.4, 0.55, 0.2, 4), t = ac.currentTime;
      const o = ac.createOscillator(), am = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = 980; lfo.type = 'square'; lfo.frequency.value = 26; lg.gain.value = 0.5; am.gain.value = 0.5;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.02); g.gain.setValueAtTime(0.15, t + 1.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2000; bp.Q.value = 2;
      lfo.connect(lg); lg.connect(am.gain); o.connect(am); am.connect(bp); bp.connect(g); g.connect(b);
      o.start(t); lfo.start(t); o.stop(t + 2.3); lfo.stop(t + 2.3);
    },
    buzz() {   // a broken light tube flickering
      const b = bus(spot(2, 6), 0.3, 0.15, 0, 3); let at = 0;
      for (let i = randi(3, 6); i > 0; i--) { const d = rand(0.05, 0.25); osc(b, { type: 'sawtooth', at, dur: d, f0: 120, vol: 0.06, atk: 0.005, sus: 0.8 }); nz(b, { at, dur: 0.015, type: 'highpass', f0: 5000, vol: 0.2 }); at += d + rand(0.03, 0.3); }
    },
    zap() { const x = spot(3, 9); crackle(x, 0, 8, 0.4, 0.22); const b = bus(x, 0.3, 0.3); osc(b, { type: 'square', dur: 0.3, f0: 240, f1: 180, vol: 0.06 }); },   // sparks from a broken cable
    steam() { const b = bus(spot(3, 9), 0.4, 0.4, 0, 4); nz(b, { dur: 2.2, type: 'highpass', f0: 2600, vol: 0.4, atk: 0.3, sus: 0.6 }); nz(b, { dur: 2, type: 'bandpass', f0: 900, q: 0.8, vol: 0.25, atk: 0.3, sus: 0.6 }); },   // a pipe letting off steam
    jet() { const b = bus(spot(12, 18), 0.6, 0.6, 0.3, 9); nz(b, { dur: 7.5, f0: 800, f1: 250, vol: 0.8, atk: 3, sus: 0.5, brown: true }); osc(b, { type: 'sawtooth', at: 0.5, dur: 6.5, f0: 290, f1: 190, vol: 0.012, atk: 2.5, sus: 0.5 }); },   // a plane high up
    klaxon() { const b = bus(spot(8, 14), 0.4, 0.6, 0.3, 5); for (let i = 0; i < 3; i++) { osc(b, { type: 'square', at: i * 1.1, dur: 0.55, f0: 460, vol: 0.09, sus: 0.8 }); osc(b, { type: 'square', at: i * 1.1 + 0.55, dur: 0.55, f0: 370, vol: 0.09, sus: 0.8 }); } },   // an alarm somewhere in the base
    beeps() { const b = bus(spot(3, 8), 0.3, 0.2); for (let i = randi(2, 4); i > 0; i--) osc(b, { type: 'square', at: i * 0.13, dur: 0.07, f0: pick([990, 1320, 1760, 2093]), vol: 0.1, sus: 0.6 }); },   // a computer still running
    radio() {   // a police radio nobody answers
      const b = bus(spot(4, 10), 0.35, 0.25, 0, 4); nz(b, { dur: 0.2, type: 'bandpass', f0: 2400, q: 0.8, vol: 0.6 });
      let at = 0.25; for (let i = randi(5, 8); i > 0; i--) { const d = rand(0.08, 0.2); nz(b, { at, dur: d, type: 'bandpass', f0: rand(800, 1800), q: 4, vol: 0.6, atk: 0.02 }); at += d + rand(0.02, 0.12); }
      nz(b, { at, dur: 0.15, type: 'bandpass', f0: 2400, q: 0.8, vol: 0.5 }); osc(b, { type: 'square', at: at + 0.15, dur: 0.06, f0: 1200, vol: 0.06 });
    },
    crowd() { crowd(spot(12, 18), 0, 4.5, 0.5); },   // a crowd cheering in the empty stands... or is it the wind?
    alarm() { const b = bus(spot(10, 16), 0.15, 0.5, 0.3, 5); for (let i = 0; i < 12; i++) osc(b, { type: 'square', at: i * 0.28, dur: 0.26, f0: i % 2 ? 840 : 1260, vol: 0.06, atk: 0.005, sus: 0.8 }); },   // a car alarm down the street
    creak() { creak(spot(4, 10), 0, rand(1, 1.8), 0.25, rand(700, 1400)); },   // a door creaking somewhere
    muzak() {   // the mall's speakers still play a happy little tune... badly
      const b = bus(spot(6, 12), 0.35, 0.5, 0.2, 6), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.2; bp.connect(b);
      const scale = [523, 587, 659, 784, 880, 1047]; let at = 0;
      for (let i = randi(5, 7); i > 0; i--) { const f = pick(scale) * rand(0.985, 1); osc(bp, { type: 'triangle', at, dur: 0.5, f0: f, f1: f * 0.97, vol: 0.18 }); at += pick([0.35, 0.35, 0.7]); }
    },
    bubbles() { bubbles(spot(2, 7), 0, randi(6, 10), 220, 0.35); },   // a tank bubbling
    debris() { const x = spot(5, 12); knock(x, 0, 0.35, rand(400, 700)); knock(x, rand(0.15, 0.3), 0.25, rand(350, 650)); thump(x, 0.05, 0.25); },   // something falling over in the dark
  });
  let amb = null;
  const ambId = L => (typeof L.amb === 'string' && own(AMB, L.amb) ? L.amb : own(AMB, L.id) ? L.id : 'default');
  function ambOn(id) {
    const D = AMB[id], t = ac.currentTime, nodes = [], srcs = [];
    const node = n => { nodes.push(n); return n; };
    const gain = v => { const g = node(ac.createGain()); g.gain.value = v; return g; };
    const filt = (type, f, q) => { const n = node(ac.createBiquadFilter()); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const loopNoise = buf => { const s = node(ac.createBufferSource()); s.buffer = buf; s.loop = true; s.start(t, Math.random() * 1.5); srcs.push(s); return s; };
    const fade = gain(0.0001), duck = gain(1), lvl = gain(AMB_VOL);
    fade.gain.setValueAtTime(0.0001, t); fade.gain.exponentialRampToValueAtTime(1, t + 2.5);
    fade.connect(duck); duck.connect(lvl); lvl.connect(master);
    const A = { id, D, fade, duck, duckV: 1, nodes, srcs, next: D.ev.map(e => t + rand(e[1] * 0.2, e[2] * 0.6) * (PHONE ? 1.6 : 1)), airG: null, airF: null, airV: 0, out: envOut, driftT: 0 };
    if (!PHONE || !D.air) {   // the bed (on phones only when there's no air layer, and higher: they can't play rumbles)
      const [type, f, q, v] = D.bed, s = loopNoise(brownBuf), fl = filt(type, PHONE ? Math.max(f * 2.5, 300) : f, q), g = gain(v);
      s.connect(fl); fl.connect(g); g.connect(fade);
      if (D.flow && !PHONE) { const lfo = node(ac.createOscillator()); lfo.frequency.value = D.flow; const lg = gain(v * 0.45); lfo.connect(lg); lg.connect(g.gain); lfo.start(t); srcs.push(lfo); }
    }
    if (D.air) {   // the draft or the wind
      const [f, q, v] = D.air, s = loopNoise(noiseBuf), fl = filt('bandpass', f, q);
      A.airV = v * (PHONE ? 1.3 : 1); const g = gain(A.airV * (D.wind ? (envOut ? 1.2 : 0.4) : 1));
      s.connect(fl); fl.connect(g); g.connect(fade); A.airF = fl; A.airG = g;
    }
    if (D.hum && !PHONE) {   // lights and machines humming
      const [f, v] = D.hum, lp = filt('lowpass', f * 3, 0.7), g = gain(v);
      for (const [type, k] of [['sawtooth', 1], ['sine', 2.003]]) { const o = node(ac.createOscillator()); o.type = type; o.frequency.value = f * k; o.connect(lp); o.start(t); srcs.push(o); }
      lp.connect(g); g.connect(fade);
    }
    return A;
  }
  function ambOff() {
    const A = amb; if (!A || !ac) return; amb = null;
    const t = ac.currentTime;
    holdAt(A.fade.gain, t); A.fade.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    for (const s of A.srcs) s.stop(t + 0.9);
    setTimeout(() => A.nodes.forEach(n => n.disconnect()), 1200);
  }
  function ambTick(t) {
    const A = amb, D = A.D, me = G.me;
    const duck = me && me.dead ? 0.35 : 1;   // down on the floor: the world goes quiet around you
    if (duck !== A.duckV) { A.duckV = duck; A.duck.gain.setTargetAtTime(duck, t, 0.8); }
    if (A.airG) {
      if (D.wind && A.out !== envOut) { A.out = envOut; A.airG.gain.setTargetAtTime(A.airV * (envOut ? 1.2 : 0.4), t, 0.7); }   // the wind is louder outside
      if (t > A.driftT) { A.driftT = t + rand(1.5, 3.5); A.airF.frequency.setTargetAtTime(D.air[0] * rand(1 - D.air[3], 1 + D.air[3]), t, 1.2); }   // ... and it wanders
    }
    if (!me || me.dead) return;
    for (let i = 0; i < D.ev.length; i++) {
      if (t < A.next[i]) continue;
      const e = D.ev[i];
      A.next[i] = t + rand(e[1], e[2]) * (PHONE ? 1.6 : 1);
      if (own(AEV, e[0]) && !busy(false)) { try { AEV[e[0]](); } catch (err) { oops(err); } }
    }
  }

  // ---- Music (save.music) ---------------------------------------------------------------------------------------------
  // Original and made up as it plays, so it never quite repeats: D with a flat second (dark and tense). It follows the
  // danger around you in four moods (the owner: "background music that changes, like when you're getting around harder
  // parts"); musMood() works out which:
  //   0 EXPLORE  nothing awake near you: the drone, a soft pad, now and then a cold bell. No beat.
  //   1 DANGER   1-5 zombies chasing you (within 12 cells), something spat or thrown at you, or you're badly hurt: the bass
  //              pulse and a heartbeat (it races when 3 or more come), a clock ticking.
  //   2 FIGHT    6+ chasing, or badly hurt (under 30%) with zombies on you: a full beat (kick, snare, hats), a busier bass,
  //              faster, a riff rising up the chord and swells into the next part.
  //   3 BOSS     a boss awake: its own heavier theme at 112 bpm (driving drums, a low distorted power-chord riff, a tolling
  //              bell), and a stinger the moment each boss wakes (a hit, a hush with a swell, then the theme at a bar line).
  // It rises at the next beat and falls slowly (MOOD_HOLD seconds after the danger has gone, at a bar line), so it never
  // flips back and forth. When a fight is over and you're safe, an "all clear" major chord. Every 8 bars a new variation.
  // It reads only the zombie list, things flying at you and your own health (a boss from the zombie list, not G.boss), so
  // a Wi-Fi friend's device works it out the same. Its own bus; quieter in the pause menu, fades away when you go down,
  // only on this device. Phones get fewer layers (no pad, no lead riff, no toms, hats on the off-beats, one-note riff).
  const MUS_VOL = PHONE ? 0.3 : 0.22, MOOD_HOLD = 7;
  const BPM = [84, 90, 100, 112];                                         // EXPLORE, DANGER, FIGHT, BOSS
  const BASS_LP = PHONE ? [900, 900, 1200, 1100] : [380, 380, 900, 650];  // the bass filter opens up as it gets hotter
  const DRUMS = PHONE ? [1, 0.85, 0.6, 0.4] : [1, 1, 0.8, 0.56], DRONE = [0.1, 0.1, 0.09, 0.08];   // a little lower when there's more going on (peaks)
  const SEMI = n => 73.42 * Math.pow(2, n / 12);   // 0 = a low D
  const PROGS = [[0, 0, 1, 0], [0, -2, -4, -5], [0, 3, 1, 0], [0, 5, 1, -5], [0, -4, 1, -5], [0, 1, 0, -5]];
  const BOSS_PROGS = [[0, 0, 1, 0], [0, 1, 0, -2], [0, 0, -4, -5], [0, -2, 1, 0]];
  const CHORD = { 0: [0, 3, 7], 1: [1, 5, 8], 3: [3, 7, 10], 5: [5, 8, 12], '-2': [-2, 2, 5], '-4': [-4, 0, 3], '-5': [-5, -1, 2] };
  const PATS = [[1, 0, 1, 0, 1, 0, 1, 0], [1, 0, 0, 1, 0, 0, 1, 0], [1, 0, 0, 0, 1, 0, 0, 0], [1, 0, 1, 1, 0, 1, 1, 0], [1, 1, 0, 1, 1, 0, 1, 1]];   // bass rhythms (eighths): 0-2 DANGER, 3-4 FIGHT
  const KICKS = [[1, 0, 0, 0, 1, 0, 0, 0], [1, 0, 0, 1, 1, 0, 0, 0], [1, 0, 0, 1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 0, 0, 1]];                         // FIGHT kick drum
  const RIFFS = [[0, 0, 1, 0, 0, null, 7, 6], [0, null, 0, 0, 1, null, 0, -2], [0, 0, 12, 0, 0, 1, 0, 6], [0, 0, 0, 3, 0, 0, 1, 0]];          // BOSS riff over the bar's root (null = a rest)
  const EXTRA = [[], [3], [7], [3, 7]];   // BOSS: kicks between the beats
  let mus = null, musNotes = 0;
  // One note on the music's bus; it unplugs itself when it ends.
  function mTone(t, f, dur, type, vol, dst, atk = 0.01, sus = 0, f1 = 0) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk);
    if (sus) g.gain.setValueAtTime(vol, t + dur * sus);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + dur + 0.05);
    musNotes++; o.onended = () => { musNotes--; o.disconnect(); g.disconnect(); };
  }
  // Noise: a hit (no f1), a swell that grows into the next part (f1), or with fall a sweep that dies away.
  function mNoise(t, dur, dst, vol, f0, f1, type, fall) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = dur > 1.8; f.type = type; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    if (f1 && !fall) g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.95);
    else { g.gain.exponentialRampToValueAtTime(vol, t + (fall ? 0.08 : 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
    s.connect(f); f.connect(g); g.connect(dst); s.start(t, s.loop ? 0 : Math.random() * Math.max(0, 1.8 - dur), dur + 0.02);
    musNotes++; s.onended = () => { musNotes--; s.disconnect(); f.disconnect(); g.disconnect(); };
  }
  // The drums and the parts (mus = the music now playing).
  const kick = (t, v) => (PHONE ? mTone(t, 150, 0.2, 'triangle', 0.3 * v, mus.dr, 0.004, 0, 85) : mTone(t, 64, 0.32, 'sine', 0.5 * v, mus.dr, 0.004, 0, 34));
  const snare = (t, v) => { mNoise(t, 0.16, mus.dr, 0.16 * v, 1800, 0, 'bandpass'); if (!PHONE) mTone(t, 190, 0.1, 'triangle', 0.12 * v, mus.dr, 0.002, 0, 140); };
  const hat = (t, v) => mNoise(t, 0.05, mus.hh, v, 7000, 0, 'highpass');
  const tom = (t, f) => mTone(t, f, 0.25, 'sine', 0.3, mus.dr, 0.003, 0, f * 0.6);
  const crash = (t, v) => mNoise(t, 1.5, mus.bell, v, 3500, 0, 'highpass');   // a cymbal washing out (into the reverb)
  const bass = (t, n, v) => mTone(t, SEMI(n + (PHONE ? 12 : 0)), mus.d8 * 0.85, 'sawtooth', v, mus.bl, 0.004);
  function chug(t, n) {   // the boss riff: a power chord through distortion, like a guitar, with the bass under it (phones: one note)
    const M = mus;
    mTone(t, SEMI(n + 12), M.d8 * 0.75, 'sawtooth', 0.3, M.rf, 0.004, 0.4);
    if (!PHONE) { mTone(t, SEMI(n + 19), M.d8 * 0.75, 'sawtooth', 0.22, M.rf, 0.004, 0.4); mTone(t, SEMI(n), M.d8 * 0.9, 'sawtooth', 0.26, M.bl, 0.004); }
  }
  function musOn() {
    const t = ac.currentTime, nodes = [];
    const node = n => { nodes.push(n); return n; };
    const gain = v => { const g = node(ac.createGain()); g.gain.value = v; return g; };
    const filt = (type, f, q) => { const n = node(ac.createBiquadFilter()); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const fade = gain(0.0001), duck = gain(1), lvl = gain(MUS_VOL);
    fade.gain.setValueAtTime(0.0001, t); fade.gain.exponentialRampToValueAtTime(1, t + 4);
    fade.connect(duck); duck.connect(lvl); lvl.connect(master);
    const dl = filt('lowpass', PHONE ? 600 : 240, 1.2), dg = gain(0.1); dl.connect(dg); dg.connect(fade);
    const drone = [];
    for (const [n, type, det] of PHONE ? [[12, 'sawtooth', 0]] : [[0, 'sawtooth', -6], [0, 'sawtooth', 6], [7, 'sawtooth', 0], [-12, 'sine', 0]]) {
      const o = node(ac.createOscillator()); o.type = type; o.frequency.value = SEMI(n); o.detune.value = det; o.connect(dl); o.start(t); drone.push([o, n]);
    }
    const bl = filt('lowpass', BASS_LP[0], 4), bg = gain(0.5); bl.connect(bg); bg.connect(fade);
    const hh = filt('highpass', 7000, 0.7); hh.connect(fade);
    const dr = gain(1); dr.connect(fade);                                                           // the drums
    const bell = gain(1); bell.connect(fade); const bs = gain(0.4); bell.connect(bs); bs.connect(revIn);
    const rf = node(ac.createWaveShaper()); rf.curve = punch; rf.oversample = PHONE ? 'none' : '2x';   // the boss riff's distortion
    const rl = filt('lowpass', PHONE ? 1800 : 1300, 0.9), rg = gain(0.14); rf.connect(rl); rl.connect(rg); rg.connect(fade);
    const ld = filt('lowpass', 2200, 1.5); ld.connect(fade);                                       // the FIGHT riff and the risers
    mus = { fade, duck, duckV: 1, nodes, drone, dl, dg, bl, hh, dr, bell, rf, ld, next: t + 0.2, step: 0, bar: 0, d8: 60 / BPM[0] / 2,
      mood: 0, want: 0, hotT: t, hush: -1, sting: false, stung: new Set(), fought: false, chasing: 0, trans: 0,
      prog: PROGS[0], pat: PATS[2], fpat: PATS[3], kick: KICKS[0], riff: RIFFS[0], extra: EXTRA[0], pad: false, tick: false, bellP: 0.25 };
    musSection(t);
  }
  function musOff() {
    const M = mus; if (!M || !ac) return; mus = null;
    const t = ac.currentTime;
    holdAt(M.fade.gain, t); M.fade.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    for (const [o] of M.drone) o.stop(t + 1.3);
    setTimeout(() => M.nodes.forEach(n => n.disconnect()), 1700);
  }
  // How dangerous it is right now (the moods above). Only the zombie list, enemy shots and my own health, so it works the
  // same on a Wi-Fi friend's device. A boss seen awake for the first time asks for the stinger (M.sting).
  function musMood(M) {
    const me = G.me;
    if (!me || me.dead) return M.mood;
    let chasing = 0, boss = false, shot = false;
    for (const z of G.zombies || []) {
      const T = z.T, st = z.state;
      if (!T || st === 'dead' || st === 'idle') continue;
      if (T.boss) { boss = true; if (!M.stung.has(z.id)) { M.stung.add(z.id); M.sting = true; } }
      else if ((st === 'chase' || st === 'drop') && dist2(z.x, z.y, me.x, me.y) < 144) chasing++;
    }
    for (const s of G.shots || []) if (s.enemy && dist2(s.x, s.y, me.x, me.y) < 144) { shot = true; break; }
    M.chasing = chasing;
    const hurt = me.maxHp > 0 && me.hp / me.maxHp < 0.3;   // badly hurt: a fight if they're on you, else the heartbeat
    return boss ? 3 : chasing >= 6 || (hurt && (chasing || shot)) ? 2 : chasing || shot || hurt ? 1 : 0;
  }
  function musSection(t) {   // a new variation every 8 bars (and when the mood comes down)
    const M = mus;
    M.prog = pick(M.mood === 3 ? BOSS_PROGS : PROGS); M.pat = PATS[randi(0, 2)]; M.fpat = PATS[randi(3, 4)];
    M.kick = pick(KICKS); M.riff = pick(RIFFS); M.extra = pick(EXTRA);
    M.pad = !PHONE && Math.random() < 0.75; M.tick = !PHONE && Math.random() < 0.5; M.bellP = rand(0.15, 0.4);
    const tr = M.mood >= 2 ? M.trans : Math.random() < 0.22 ? pick([3, -2, 5]) : 0;   // sometimes another key (not in a fight)
    if (tr !== M.trans) { M.trans = tr; for (const [o, n] of M.drone) o.frequency.setTargetAtTime(SEMI(n + tr), t, 1.5); }   // the drone slides to the new key
  }
  // The mood changes: going up at a beat (a crash and a kick for a fight), coming down at a bar line (the beat sweeps away).
  function musShift(t, to) {
    const M = mus, up = to > M.mood;
    M.mood = to; M.d8 = 60 / BPM[to] / 2;
    M.bl.frequency.setTargetAtTime(BASS_LP[to], t, up ? 0.1 : 1.5);
    M.dg.gain.setTargetAtTime(DRONE[to], t, 1); M.dr.gain.setTargetAtTime(DRUMS[to], t, 0.03);
    if (to >= 2) M.fought = true;
    if (up) { if (to >= 2) { crash(t, 0.06); kick(t, 1.1); } return; }
    mNoise(t, M.d8 * 8, M.fade, 0.035, 4500, 500, 'bandpass', true);
    if (to === 0 && M.fought) { M.fought = false; allClear(t); }
    M.bar = 0; musSection(t);
  }
  function musSting(t, s) {   // a boss wakes: a heavy, clashing hit, then a hush with a swell, and the boss theme at a bar line
    const M = mus, r = M.trans;
    kick(t, 1.3); crash(t, 0.08);
    for (const n of PHONE ? [12, 18] : [0, 1, 6, 12]) mTone(t, SEMI(r + n + 12), 1.1, 'sawtooth', 0.2, M.rf, 0.005, 0.2);
    M.fought = true;
    if (M.mood === 3) return;   // already in a boss fight: just the hit
    let rem = 8 - s; if (rem < 4) rem += 8;   // to a bar line at least half a bar away
    M.mood = 3; M.d8 = 60 / BPM[3] / 2; M.hush = M.step + rem;
    M.bl.frequency.setTargetAtTime(BASS_LP[3], t, 0.3); M.dg.gain.setTargetAtTime(DRONE[3], t, 1); M.dr.gain.setTargetAtTime(DRUMS[3], t + 0.5, 0.03);
    const dur = rem * M.d8 - 0.25;
    mNoise(t + 0.25, dur, M.fade, 0.05, 300, 5000, 'bandpass');
    if (!PHONE) mTone(t + 0.25, SEMI(r + 12), dur, 'sawtooth', 0.025, M.ld, dur * 0.9, 0, SEMI(r + 24));
  }
  function allClear(t) {   // safe again: the only bright chord (D major), slow and soft, with a high bell
    const M = mus, r = M.trans + (PHONE ? 24 : 12);
    for (const n of [0, 4, 7, 12]) mTone(t, SEMI(r + n), 4.5, 'triangle', 0.03, M.fade, 0.8, 0.3);
    mTone(t + 0.4, SEMI(M.trans + 36), 3, 'triangle', 0.05, M.bell, 0.004);
  }
  function musBar(t) {   // once a bar: the drone breathes, the pad, the bells, the swells
    const M = mus, md = M.mood, d8 = M.d8, c = M.prog[M.bar % 4], root = M.trans + c;
    M.dl.frequency.setTargetAtTime(md === 3 ? (PHONE ? rand(600, 850) : rand(260, 400)) : PHONE ? rand(450, 800) : rand(170, 420), t, 2.5);   // (no darker than this for a boss: it gets loud)
    if (M.pad && md <= 1) for (const n of CHORD[c]) mTone(t, SEMI(n + M.trans + 24), d8 * 8, 'sine', md ? 0.024 : 0.035, M.fade, 1.1, 0.75);
    if (md <= 1 && Math.random() < M.bellP * (md ? 0.6 : 1)) {   // a cold bell note
      const at = t + pick([0, 2, 3, 4, 6]) * d8, f = SEMI(root + pick([24, 25, 27, 31, 36]));
      mTone(at, f, 2.6, 'triangle', 0.07, M.bell, 0.004); if (!PHONE) mTone(at, f * 2.76, 1.2, 'sine', 0.02, M.bell, 0.004);
    }
    if (md === 0 && M.bar % 8 === 7 && !PHONE && Math.random() < 0.5) mNoise(t, d8 * 8, M.fade, 0.04, 800, 5000, 'bandpass');   // a swish into the next part
    if (md === 2 && M.bar % 4 === 3 && (!PHONE || Math.random() < 0.5)) {   // a swell up into the next 4 bars
      mNoise(t, d8 * 8, M.fade, 0.045, 600, 6000, 'bandpass');
      if (!PHONE) mTone(t, SEMI(root + 24), d8 * 8, 'sawtooth', 0.02, M.ld, d8 * 7, 0, SEMI(root + 36));
    }
    if (md === 3) {
      if (M.bar % 2 === 0) { const f = SEMI(root + (PHONE ? 24 : 12)); mTone(t, f, 3, 'triangle', 0.06, M.bell, 0.004); if (!PHONE) { mTone(t, f * 2.76, 1.5, 'sine', 0.018, M.bell, 0.004); mTone(t, f * 5.4, 0.8, 'sine', 0.008, M.bell, 0.004); } }   // a low bell tolling
      if (M.bar % 4 === 0 && M.bar) crash(t, 0.05);
    }
  }
  function musStep(t) {
    const M = mus, s = M.step % 8;
    if (s === 0 && M.step) M.bar++;
    if (M.sting) { M.sting = false; musSting(t, s); }
    if (M.step === M.hush) { M.bar = 0; musSection(t); crash(t, 0.07); }   // the boss theme comes in
    else if (M.step > M.hush) {
      if (M.want > M.mood && s % 2 === 0) musShift(t, M.want);                                   // up at the next beat
      else if (M.want < M.mood && s === 0 && t - M.hotT > MOOD_HOLD) musShift(t, M.want);         // down slowly, at a bar line
    }
    if (s === 0 && M.step >= M.hush) { if (M.bar && M.bar % 8 === 0) musSection(t); musBar(t); }
    const md = M.mood, root = M.trans + M.prog[M.bar % 4];
    if (M.step < M.hush) { /* the hush after a boss stinger: only the swell */ }
    else if (md === 1) {   // DANGER: the bass pulse, a heartbeat (racing when 3 or more come), a clock ticking
      if (M.pat[s]) bass(t, root + (s === 7 && Math.random() < 0.3 ? 7 : 0), 0.33);
      if (s === 0 || (s === 4 && M.chasing >= 3)) { kick(t, 0.75); kick(t + 0.17, 0.42); }   // lub-dub
      if (M.tick && s % 2 === 0 && s) hat(t, 0.02);
    } else if (md === 2) {   // FIGHT: kick, snare on 2 and 4, hats, a busy bass, a riff rising up the chord
      if (M.kick[s]) kick(t, s ? 0.8 : 1);
      if (s === 2 || s === 6) snare(t, 1);
      if (!PHONE || s % 2) hat(t, s % 2 ? 0.045 : 0.025);
      if (M.fpat[s]) bass(t, root + (s % 2 && Math.random() < 0.35 ? 12 : s === 7 && Math.random() < 0.4 ? 7 : 0), 0.34);
      if (!PHONE && M.bar % 2 === 1 && s >= 4) { const C = CHORD[M.prog[M.bar % 4]], n = s === 7 ? C[0] + 12 : C[s - 4]; mTone(t, SEMI(n + M.trans + 24), M.d8 * 0.9, 'square', 0.03 + (s - 4) * 0.006, M.ld, 0.005); }
    } else if (md === 3) {   // BOSS: a kick on every beat (and between), snare, hats, tom fills, the riff
      if (s % 2 === 0 || M.extra.includes(s)) kick(t, s % 2 ? 0.7 : 1);
      const fill = !PHONE && M.bar % 4 === 3 && s >= 5;
      if (fill) tom(t, [170, 135, 105][s - 5]);
      else if (s === 2 || s === 6) snare(t, 1.15);
      if (!fill && (!PHONE || s % 2)) hat(t, s % 2 ? 0.045 : 0.028);
      const r = M.riff[s];
      if (r !== null) chug(t, root + r);
    }
    M.step++;
  }
  function musTick(t) {
    const M = mus, want = musMood(M);
    M.want = want; if (want >= M.mood) M.hotT = t;   // the danger is still here: hold the mood
    if (M.next < t - 0.25) M.next = t + 0.05;   // fell behind (the tab was asleep): carry on from now
    while (M.next < t + 0.4) { musStep(M.next); M.next += M.d8; }
    const duck = G.state === 'pause' ? 0.45 : G.me && G.me.dead ? 0.0001 : 1;
    if (duck !== M.duckV) { M.duckV = duck; M.duck.gain.setTargetAtTime(duck, t, duck < 0.01 ? 0.7 : 0.4); }
  }

  // ---- Once a frame (Sound.endFrame, from the game loop) ----
  // Loops nobody asked for this frame fade out (pause, shop, death...). Ten times a second: where you are (outdoors?),
  // the ambience for this place (only while playing: it fades out for the pause menu, the game-over panel, the win
  // screen and the menus), the music (in a level, if save.music) and the flamethrower's crackle.
  let tickAt = 0;
  function tick() {
    if (!ready()) { ambOff(); musOff(); return; }
    const t = ac.currentTime, st = G.state, me = G.me, L = G.level;
    const inLevel = !!(L && me && G.map && (st === 'play' || st === 'pause'));
    if (inLevel) { const i = cellAt(me.x, me.y); envOut = !!me.car || (i >= 0 && G.map.out[i] === 1); echoK = envOut ? 1.3 : 0.6; } else echoK = 1;
    const want = st === 'play' && inLevel ? ambId(L) : '';
    if ((amb ? amb.id : '') !== want) { ambOff(); if (want) amb = ambOn(want); }
    if (amb) ambTick(t);
    if (save.music && inLevel) { if (!mus) musOn(); musTick(t); } else if (mus) musOff();
    if (!PHONE) for (const k in loops) { const l = loops[k]; if ((l.kind === 'flame' || l.kind === 'inferno') && Math.random() < 0.7) nz(l.bus, { dur: 0.02, type: 'highpass', f0: rand(2000, 6000), vol: rand(0.15, 0.4) }); }
  }
  function endFrame() {
    if (ac) {
      try {
        const me = G.me;   // the Laser Sword hums in your hand
        if (G.state === 'play' && me && !me.dead && me.weapon === 'saber' && !(me.switchT > 0)) hold('hum' + me.id, 'hum', true, me);
        const now = performance.now();
        if (now >= tickAt) { tickAt = now + 100; tick(); }
      } catch (e) { oops(e); }   // the sound must never stop the game
    }
    frame++; for (const k in loops) if (loops[k].touched < frame - 1) stopLoop(k);
  }
  // How loud the speakers are right now (0..1). Used for testing.
  function level() {
    if (!meter) return 0;
    const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d);
    let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
    return peak;
  }
  // For testing: phone mix?, mixers still plugged in, zombie voices, how much the limiter is turning things down (dB),
  // the ambience playing, music on?, its mood (0 EXPLORE, 1 DANGER, 2 FIGHT, 3 BOSS), music notes still sounding, loops,
  // the last footstep's floor, caught hiccups.
  const stats = () => ({ phone: PHONE, live, voices, squash: comp ? +comp.reduction.toFixed(1) : 0, state: ac ? ac.state : 'none', amb: amb ? amb.id : '', music: !!mus, mood: mus ? mus.mood : 0, notes: musNotes, loops: Object.keys(loops).length, floor: lastFloor, errs, lastErr });
  // For testing too: Sound.floor({x, y}) = the footstep kind there; Sound.event(name) = one ambience event now.
  const event = name => { if (ready() && G.me && own(AEV, name)) try { AEV[name](); } catch (e) { oops(e); } };
  return { init, play, zombie, hold, endFrame, setMuted, level, stats, floor: floorKind, event, skins: SKV };   // skins: the outfits with a voice (netgame.js checks a host's names with own())
})();
