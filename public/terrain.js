// Generated aerial view of farmland. Seeded by district, tinted by its real 2020 NDVI.
// Two looks: 'true' (true colour) and 'ndvi' (vegetation heat map). No photos needed.
(function (root) {
  function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) % 2147483646 + 1; }
  function rng(seed) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const TYPES = [ // true colour palettes
    { name: 'lush', c: [62, 92, 38], rows: 1 }, { name: 'green', c: [86, 112, 48], rows: 1 }, { name: 'young', c: [128, 146, 72], rows: 1 },
    { name: 'ripe', c: [170, 156, 88], rows: 1 }, { name: 'fallow', c: [122, 104, 72], rows: 0 }, { name: 'tilled', c: [92, 74, 52], rows: 1 },
  ];
  const RAMP = [[150, 40, 30], [214, 96, 44], [232, 190, 72], [168, 204, 74], [52, 140, 60]];
  function ramp(t) { t = Math.max(0, Math.min(1, t)) * (RAMP.length - 1); const i = Math.min(RAMP.length - 2, Math.floor(t)); return mix(RAMP[i], RAMP[i + 1], t - i); }

  function draw(cv, o) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return [];
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = rng(hash(o.seed || 'field'));
    const green = Math.max(0.15, Math.min(0.85, o.ndvi ?? 0.5)); // share of vegetated fields
    g.fillStyle = 'rgb(46,58,32)'; g.fillRect(0, 0, W, H);

    const ang = -0.38 - r() * 0.3, D = Math.hypot(W, H) * 1.1, cx = W * 0.5, cy = H * 0.5;
    const unit = Math.max(70, Math.min(W, H) / 5);
    const fields = [];
    (function split(x, y, w, h, depth) {
      const big = w * h > unit * unit * 2.2;
      if (depth > 9 || (!big && (r() < 0.55 || w < unit * 0.7 || h < unit * 0.7))) { fields.push({ x, y, w, h }); return; }
      const vert = w > h * (0.8 + r() * 0.6), t = 0.3 + r() * 0.4;
      if (vert) { split(x, y, w * t, h, depth + 1); split(x + w * t, y, w * (1 - t), h, depth + 1); }
      else { split(x, y, w, h * t, depth + 1); split(x, y + h * t, w, h * (1 - t), depth + 1); }
    })(-D / 2, -D / 2, D, D, 0);

    g.save(); g.translate(cx, cy); g.rotate(ang);
    const gap = 2.5;
    const seed0 = hash(o.seed || 'field');
    fields.forEach((f, i) => {
      const d = rng((seed0 + i * 7919) % 2147483646 + 1);
      const veg = r() < green;
      const ty = veg ? TYPES[Math.floor(r() * 3)] : TYPES[3 + Math.floor(r() * 3)];
      f.v = veg ? 0.55 + r() * 0.45 : r() * 0.45; // per-field greenness, 0..1
      f.v = Math.max(0, Math.min(1, f.v + ((o.ndvi ?? 0.5) - 0.5) * 0.4));
      const base = o.mode === 'ndvi' ? ramp(f.v) : mix(ty.c, [255, 255, 255], (d() - 0.5) * 0.12);
      const x = f.x + gap, y = f.y + gap, w = f.w - gap * 2, h = f.h - gap * 2;
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.fillStyle = rgb(base); g.fillRect(x, y, w, h);
      if (o.mode === 'ndvi') { // heat blobs inside the field
        for (let i = 0; i < 5; i++) {
          const bx = x + d() * w, by = y + d() * h, rad = Math.max(w, h) * (0.3 + d() * 0.5), c = ramp(f.v + (d() - 0.5) * 0.5);
          const gr = g.createRadialGradient(bx, by, 0, bx, by, rad); gr.addColorStop(0, rgb(c, 0.75)); gr.addColorStop(1, rgb(c, 0));
          g.fillStyle = gr; g.fillRect(x, y, w, h);
        }
      } else {
        if (ty.rows) { // crop rows
          const sp = 3 + d() * 3, along = d() < 0.5;
          g.strokeStyle = rgb([20, 28, 12], 0.12 + d() * 0.1); g.lineWidth = 1;
          g.beginPath();
          if (along) for (let yy = y; yy < y + h; yy += sp) { g.moveTo(x, yy); g.lineTo(x + w, yy); }
          else for (let xx = x; xx < x + w; xx += sp) { g.moveTo(xx, y); g.lineTo(xx, y + h); }
          g.stroke();
        }
        for (let i = 0; i < w * h / 260; i++) { // texture
          g.fillStyle = rgb(d() < 0.5 ? [255, 255, 230] : [10, 20, 5], 0.05 + d() * 0.06);
          g.fillRect(x + d() * w, y + d() * h, 1 + d() * 2.5, 1 + d() * 2.5);
        }
        if (d() < 0.06 && w > unit * 0.9 && h > unit * 0.9) { // centre pivot
          const rad = Math.min(w, h) * 0.45, px = x + w / 2, py = y + h / 2;
          g.fillStyle = rgb(mix(base, [40, 70, 30], 0.35)); g.beginPath(); g.arc(px, py, rad, 0, 7); g.fill();
          g.strokeStyle = rgb([255, 255, 255], 0.07);
          for (let k = rad; k > 4; k -= 6) { g.beginPath(); g.arc(px, py, k, 0, 7); g.stroke(); }
        }
      }
      g.restore();
      // hedgerow along one edge
      if (d() < 0.22) {
        const horiz = d() < 0.5, n = Math.floor((horiz ? f.w : f.h) / 7);
        for (let i = 0; i < n; i++) {
          const tx = horiz ? f.x + i * 7 + d() * 3 : f.x + (d() - 0.5) * 3, ty2 = horiz ? f.y + (d() - 0.5) * 3 : f.y + i * 7 + d() * 3, s = 3 + d() * 4;
          if (o.mode !== 'ndvi') { g.fillStyle = 'rgba(10,18,6,.35)'; g.beginPath(); g.arc(tx + 2, ty2 + 2, s, 0, 7); g.fill(); }
          g.fillStyle = o.mode === 'ndvi' ? rgb(ramp(0.95), 0.9) : rgb(mix([34, 58, 24], [70, 96, 40], d())); g.beginPath(); g.arc(tx, ty2, s, 0, 7); g.fill();
        }
      }
    });
    // soft cloud shadows
    if (o.mode !== 'ndvi') for (let i = 0; i < 4; i++) {
      const bx = (r() - 0.5) * D * 0.6, by = (r() - 0.5) * D * 0.6, rad = unit * (2 + r() * 2.5);
      const gr = g.createRadialGradient(bx, by, 0, bx, by, rad); gr.addColorStop(0, 'rgba(10,16,6,.22)'); gr.addColorStop(1, 'rgba(10,16,6,0)');
      g.fillStyle = gr; g.fillRect(bx - rad, by - rad, rad * 2, rad * 2);
    } else for (let i = 0; i < 4; i++) r(), r(), r();
    // a road and a canal across the grid
    const road = (yOff, colour, wid) => { g.strokeStyle = colour; g.lineWidth = wid; g.beginPath(); g.moveTo(-D / 2, yOff); g.bezierCurveTo(-D / 6, yOff - 40, D / 6, yOff + 50, D / 2, yOff + 10); g.stroke(); };
    const ry = (r() - 0.5) * D * 0.3;
    road(ry + 3, 'rgba(0,0,0,.25)', 7); road(ry, o.mode === 'ndvi' ? 'rgba(60,40,40,.85)' : 'rgb(176,170,150)', 5);
    g.rotate(Math.PI / 2 + 0.2); road((r() - 0.5) * D * 0.4, o.mode === 'ndvi' ? 'rgba(40,60,110,.8)' : 'rgba(64,92,98,.85)', 3);
    g.restore();

    // project field rectangles to screen for the caller
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const P = (x, y) => [cx + x * ca - y * sa, cy + x * sa + y * ca];
    fields.forEach(f => { f.poly = [P(f.x + 3, f.y + 3), P(f.x + f.w - 3, f.y + 3), P(f.x + f.w - 3, f.y + f.h - 3), P(f.x + 3, f.y + f.h - 3)]; f.c = P(f.x + f.w / 2, f.y + f.h / 2); });

    // light from top-left, darker toward the edges
    const vg = g.createRadialGradient(W * 0.4, H * 0.35, Math.min(W, H) * 0.2, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(255,255,240,0.04)'); vg.addColorStop(1, 'rgba(8,14,6,0.45)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);

    // highlight the field nearest the focus point, with contour rings
    if (o.focus) {
      const fx = W * o.focus[0], fy = H * o.focus[1];
      const f = fields.filter(f => f.w > unit * 0.8 && f.h > unit * 0.8).sort((a, b) => Math.hypot(a.c[0] - fx, a.c[1] - fy) - Math.hypot(b.c[0] - fx, b.c[1] - fy))[0];
      if (f) {
        g.save(); g.translate(cx, cy); g.rotate(ang);
        const x = f.x + 3, y = f.y + 3, w = f.w - 6, h = f.h - 6;
        g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x, y, w, h);
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1;
        const mx = x + w * 0.55, my = y + h * 0.5;
        for (let k = 1; k < 14; k++) {
          g.beginPath();
          for (let a = 0; a <= 64; a++) {
            const th = a / 64 * Math.PI * 2, wob = 1 + 0.12 * Math.sin(th * 3 + k * 0.7) + 0.06 * Math.sin(th * 5 - k);
            const px = mx + Math.cos(th) * k * 9 * wob * 1.15, py = my + Math.sin(th) * k * 9 * wob;
            a ? g.lineTo(px, py) : g.moveTo(px, py);
          }
          g.stroke();
        }
        g.fillStyle = '#fff'; g.beginPath(); g.arc(mx, my, 6, 0, 7); g.fill();
        g.fillStyle = '#1c2a14'; g.beginPath(); g.arc(mx, my, 2.5, 0, 7); g.fill();
        g.restore();
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([]); g.strokeRect(x, y, w, h);
        g.restore();
        o.onFocus && o.onFocus(f);
      }
    }
    return fields;
  }
  root.Terrain = { draw };
})(window);
