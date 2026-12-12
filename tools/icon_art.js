// Draws the game's app icon (the home-screen picture): a zombie from the game's own drawings (js/zombieart.js) with a
// crosshair on its head, at every size phones and browsers ask for. Used only by tools/make_icons.py.
addEventListener('load', () => setTimeout(() => {
  try {
    const A = ZART.walker_patient || ZART.walker, P = A.frames.attack || A.frames.walk0, pc = picCanvas(P);
    // size in pixels; round = rounded corners with see-through edges (computers);
    // safe = kept inside the middle, because Android cuts "maskable" icons to a circle or other shape
    const draw = (size, { round = false, safe = false } = {}) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const c = cv.getContext('2d');
      c.scale(size / 512, size / 512);
      if (round) { c.beginPath(); c.roundRect(0, 0, 512, 512, 112); c.clip(); }
      const bg = c.createRadialGradient(256, 210, 30, 256, 256, 380);
      bg.addColorStop(0, '#2c5a30'); bg.addColorStop(0.5, '#10230f'); bg.addColorStop(1, '#040806');
      c.fillStyle = bg; c.fillRect(0, 0, 512, 512);
      c.save();
      if (safe) { c.translate(256, 256); c.scale(0.8, 0.8); c.translate(-256, -256); }
      const k = 6.4, w = P.w * k, h = P.h * k, top = 40;           // the zombie, big chunky pixels
      c.imageSmoothingEnabled = false;
      c.drawImage(pc, 256 - w / 2, top, w, h);
      const hy = top + 15 * k;                                      // the middle of its face
      c.lineCap = 'round';
      for (const [col, lw] of [['rgba(0,0,0,0.7)', 26], ['#ff3b3b', 13]]) {   // the crosshair, with a dark edge
        c.strokeStyle = col; c.lineWidth = lw;
        c.beginPath(); c.arc(256, hy, 92, 0, Math.PI * 2); c.stroke();
        c.beginPath();
        c.moveTo(256, hy - 150); c.lineTo(256, hy - 52); c.moveTo(256, hy + 52); c.lineTo(256, hy + 150);
        c.moveTo(256 - 150, hy); c.lineTo(256 - 52, hy); c.moveTo(256 + 52, hy); c.lineTo(256 + 150, hy);
        c.stroke();
      }
      c.restore();
      return cv.toDataURL('image/png');
    };
    const icons = {
      'icon-512': draw(512, { round: true }),
      'icon-192': draw(192, { round: true }),
      'icon-32': draw(32, { round: true }),
      'maskable-512': draw(512, { safe: true }),
      'apple-touch-icon': draw(180),
    };
    const out = document.createElement('script');
    out.type = 'application/json'; out.id = 'icon-out';
    out.textContent = JSON.stringify(icons);
    document.body.appendChild(out);
  } catch (e) { document.title = 'ERR ' + e.message; }
}, 300));
