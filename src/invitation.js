{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2), MAXPX = 3.6e6;
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const eOut = q => 1 - (1 - q) * (1 - q), eIn = q => q * q, eIO = q => q < .5 ? 2 * q * q : 1 - (-2 * q + 2) ** 2 / 2;

  function rngf(seed) {
    let a = (seed * 2654435761) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function cell(seed, v) {
    let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(v + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  /* Hand-torn rectangle in percentage coordinates. */
  function tornPts(seed, depth = 1.6, steps = 26) {
    const r = rngf(seed), pts = [], j = () => r() * depth;
    for (let i = 0; i <= steps; i++) pts.push([(i * 100) / steps, j()]);
    for (let i = 1; i <= steps / 2; i++) pts.push([100 - j(), (i * 200) / steps]);
    for (let i = steps; i >= 0; i--) pts.push([(i * 100) / steps, 100 - j()]);
    for (let i = steps / 2 - 1; i >= 1; i--) pts.push([j(), (i * 200) / steps]);
    return pts;
  }
  const torn = (seed, depth, steps) => `polygon(${tornPts(seed, depth, steps).map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',')})`;
  function tornTop(seed, steps = 70) {
    const r = rngf(seed), pts = [];
    for (let i = 0; i <= steps; i++) pts.push(`${((i * 100) / steps).toFixed(2)}% ${(8 + r() * 50).toFixed(1)}%`);
    return `polygon(${pts.join(',')},100% 100%,0% 100%)`;
  }
  for (const el of $$('[data-torn]')) el.style.clipPath = torn(+el.dataset.torn, 1.4, 30);
  for (const [i, el] of $$('.tear i').entries()) el.style.clipPath = tornTop(90 + i);

  /* ---------- cut-paper geometry ---------- */
  const noise = (seed, x) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return cell(seed, i) * (1 - s) + cell(seed, i + 1) * s; };
  function rough(pts, seed, amp = 1.3, step = 8) {
    const out = [];
    let dist = 0, k = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < .01) continue;
      const n = Math.max(1, Math.round(len / step)), nx = -dy / len, ny = dx / len;
      for (let s = 0; s < n; s++) {
        const t = s / n, j = amp * ((noise(seed, (dist + len * t) / 30) * 2 - 1) * .8 + (cell(seed + 7, k++) * 2 - 1) * .3);
        out.push([a[0] + dx * t + nx * j, a[1] + dy * t + ny * j]);
      }
      dist += len;
    }
    return out;
  }
  const toD = pts => 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
  const openD = pts => 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
  const circle = (cx, cy, r, n = Math.max(10, Math.round(r * 1.1))) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const star = (cx, cy, r, k = 8, inner = .45, rot = -Math.PI / 2) => Array.from({ length: k * 2 }, (_, i) => { const a = rot + i * Math.PI / k, rr = i % 2 ? r * inner : r; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; });
  const diamond = (cx, cy, rx, ry) => [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]];
  const bez = (Q, t) => { const u = 1 - t; return [0, 1].map(k => u * u * u * Q[0][k] + 3 * u * u * t * Q[1][k] + 3 * u * t * t * Q[2][k] + t * t * t * Q[3][k]); };
  const qbez = (a, c, b, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });
  const nearestX = (pts, x) => pts.reduce((b, p) => Math.abs(p[0] - x) < Math.abs(b[0] - x) ? p : b);
  /* a Mughal arch opening: straight jambs, an ogee head, optional cusps (multifoil) or scallops */
  function archPts(cx, top, spring, bottom, w, o = {}) {
    const hw = w / 2, h = spring - top;
    const Q = [[cx - hw, spring], [cx - hw, spring - h * .58], [cx - hw * .36, spring - h * .8], [cx, top]];
    const N = Math.max(24, Math.round((hw + h) / 2.5)), left = [];
    for (let i = 0; i <= N; i++) left.push(bez(Q, i / N));
    const curve = left.concat(left.slice(0, -1).reverse().map(p => [2 * cx - p[0], p[1]]));
    if (o.kind === 'cusp' || o.kind === 'scallop') {
      const L = [0];
      for (let i = 1; i < curve.length; i++) L.push(L[i - 1] + Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]));
      const tot = L[L.length - 1], ox = cx, oy = spring + h * .3, base = curve.map(p => p.slice());
      for (let i = 0; i < base.length; i++) {
        const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)];
        let nx = -(b[1] - a[1]), ny = b[0] - a[0];
        const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
        if ((ox - base[i][0]) * nx + (oy - base[i][1]) * ny < 0) { nx = -nx; ny = -ny; }
        const s = Math.abs(Math.sin(Math.PI * o.n * L[i] / tot));
        const off = o.kind === 'cusp' ? o.d * Math.pow(1 - s, 2.4) : o.d * s;
        curve[i] = [base[i][0] + nx * off, base[i][1] + ny * off];
      }
    }
    return [[cx - hw, bottom], [cx - hw, spring], ...curve, [cx + hw, spring], [cx + hw, bottom]];
  }
  function offsetPts(pts, dist) {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return pts.map((p, i) => {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
      let nx = b[1] - a[1], ny = -(b[0] - a[0]);
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      if ((p[0] - cx) * nx + (p[1] - cy) * ny < 0) { nx = -nx; ny = -ny; }
      return [p[0] + nx * dist, p[1] + ny * dist];
    });
  }
  function resample(pts, spacing, closed = true) {
    const out = [], n = pts.length;
    let carry = 0;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let t = carry;
      while (t < len) { out.push([a[0] + (b[0] - a[0]) * t / len, a[1] + (b[1] - a[1]) * t / len]); t += spacing; }
      carry = t - len;
    }
    return out;
  }
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = c => Math.max(0, Math.min(255, Math.round(c * (1 + k)))); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(c => f(c).toString(16).padStart(2, '0')).join(''); };
  const P = (pts, fill, seed = 1, amp = 1) => `<path d="${toD(amp ? rough(pts, seed, amp) : pts)}" fill="${fill}"/>`;

  /* paper flowers, leaves and lanterns */
  function ruffle(cx, cy, r, lobes, depth, rot) {
    const n = lobes * 7;
    return Array.from({ length: n }, (_, i) => { const a = rot + i / n * Math.PI * 2, k = Math.abs(Math.sin((a - rot) * lobes / 2)); const rr = r * (1 - depth * (1 - Math.sqrt(k))); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; });
  }
  const FLOWER = {
    m: ['#c1622d', '#d9822b', '#e8a73a', '#8f3f17'],
    y: ['#cf8a21', '#e2a62f', '#f1c75c', '#9a6116'],
    r: ['#8e2a20', '#a8392a', '#c04e37', '#5f1a12'],
    w: ['#e9dcc0', '#f3ead6', '#fbf5e8', '#c9a86a'],
  };
  function flower(cx, cy, r, type, seed) {
    const c = FLOWER[type], rot = cell(seed, 1) * 6.28, rose = type === 'r', lob = rose ? 5 : 11;
    let s = `<circle cx="${(cx + r * .06).toFixed(1)}" cy="${(cy + r * .16).toFixed(1)}" r="${(r * 1.02).toFixed(1)}" fill="rgba(35,12,4,.32)"/>`;
    s += P(ruffle(cx, cy, r, lob, rose ? .22 : .16, rot), shade(c[0], (cell(seed, 2) - .5) * .14), seed, 0);
    s += P(ruffle(cx, cy - r * .05, r * .74, rose ? 5 : 9, .2, rot + .4), c[1], seed + 1, 0);
    s += P(ruffle(cx, cy - r * .09, r * .47, rose ? 4 : 7, .22, rot + .9), c[2], seed + 2, 0);
    s += rose
      ? `<path d="M${(cx - r * .2).toFixed(1)} ${(cy - r * .05).toFixed(1)}q${(r * .2).toFixed(1)} ${(-r * .3).toFixed(1)} ${(r * .34).toFixed(1)} ${(-r * .02).toFixed(1)}q${(-r * .02).toFixed(1)} ${(r * .28).toFixed(1)} ${(-r * .3).toFixed(1)} ${(r * .14).toFixed(1)}" fill="none" stroke="${c[3]}" stroke-width="${Math.max(1, r * .07).toFixed(1)}"/>`
      : `<circle cx="${cx.toFixed(1)}" cy="${(cy - r * .1).toFixed(1)}" r="${(r * .15).toFixed(1)}" fill="${c[3]}"/>`;
    return s;
  }
  function leaf(x, y, ang, len, wid, color, seed, rib = true) {
    const ca = Math.cos(ang), sa = Math.sin(ang), n = 14, side1 = [], side2 = [];
    for (let i = 0; i <= n; i++) { const t = i / n, w = wid / 2 * Math.sin(Math.PI * t) * (1 - t * .25); side1.push([x + ca * len * t - sa * w, y + sa * len * t + ca * w]); side2.push([x + ca * len * t + sa * w, y + sa * len * t - ca * w]); }
    const s = P(side1.concat(side2.reverse()), color, seed, Math.min(.8, wid * .05));
    return rib ? s + `<path d="M${x.toFixed(1)} ${y.toFixed(1)}L${(x + ca * len * .86).toFixed(1)} ${(y + sa * len * .86).toFixed(1)}" stroke="${shade(color, .35)}" stroke-width="${Math.max(.8, wid * .06).toFixed(1)}" fill="none"/>` : s;
  }
  function cluster(cx, cy, R, seed) {
    const r = rngf(seed), greens = ['#2f5a55', '#3c6b5f', '#4d7a62', '#24433f'];
    let s = '';
    for (let i = 0; i < 9; i++) { const a = r() * 6.28, len = R * (.75 + r() * .55); s += leaf(cx, cy, a, len, len * .34, greens[i % 4], seed + i); }
    const F = [[0, 0, .36, 'm'], [.46, -.2, .26, 'r'], [-.34, .34, .24, 'y'], [.16, .48, .19, 'm'], [-.44, -.26, .2, 'r'], [.5, .3, .16, 'w']];
    F.forEach(([dx, dy, rr, t], i) => { s += flower(cx + dx * R, cy + dy * R, rr * R, t, seed * 10 + i); });
    return s;
  }
  function lantern(x, y0, len, w, seed) {
    const h = w * 1.6, t = y0 + len, body = [];
    for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 + i / 24 * Math.PI; body.push([x + Math.cos(a) * w / 2, t + h * .5 + Math.sin(a) * h * .4]); }
    for (let i = 1; i < 24; i++) { const a = Math.PI / 2 + i / 24 * Math.PI; body.push([x + Math.cos(a) * w / 2, t + h * .5 + Math.sin(a) * h * .4]); }
    let holes = '';
    [-.22, 0, .22].forEach((dx, i) => { holes += toD(rough(archPts(x + dx * w, t + h * .3, t + h * .38, t + h * .7, w * .14), seed + i, .3)); });
    return `<path d="M${x.toFixed(1)} ${y0.toFixed(1)}V${(t + h * .12).toFixed(1)}" stroke="#2a1a10" stroke-width="1.4"/>
      ${P(circle(x, t + h * .5, w * .42, 22), '#f6c15c', seed, 0)}
      <path fill-rule="evenodd" d="${toD(rough(body, seed, .6))}${holes}" fill="#a8392a"/>
      <path d="M${(x - w * .16).toFixed(1)} ${(t + h * .16).toFixed(1)}V${(t + h * .84).toFixed(1)}M${(x + w * .16).toFixed(1)} ${(t + h * .16).toFixed(1)}V${(t + h * .84).toFixed(1)}" stroke="#d0902f" stroke-width="${Math.max(1, w * .05).toFixed(1)}"/>
      ${P([[x - w * .3, t + h * .02], [x + w * .3, t + h * .02], [x + w * .4, t + h * .14], [x - w * .4, t + h * .14]], '#5e4330', seed + 3, .4)}
      ${P([[x - w * .26, t + h * .86], [x + w * .26, t + h * .86], [x + w * .18, t + h * .97], [x - w * .18, t + h * .97]], '#5e4330', seed + 4, .4)}
      ${P([[x - w * .08, t + h * .97], [x + w * .08, t + h * .97], [x + w * .03, t + h * 1.28], [x - w * .03, t + h * 1.28]], '#d0902f', seed + 5, .3)}`;
  }

  /* ---------- baking: each cut-out is drawn once, given grain, fibre and its shadow, and kept as a bitmap ---------- */
  const TILES = window.__paper || null;
  const DEFS = '<defs><radialGradient id="glow"><stop offset="0" stop-color="#ffd98a" stop-opacity=".9"/><stop offset=".35" stop-color="#f6b54a" stop-opacity=".35"/><stop offset="1" stop-color="#f6b54a" stop-opacity="0"/></radialGradient><radialGradient id="mglow"><stop offset="0" stop-color="#f6d48a" stop-opacity=".4"/><stop offset="1" stop-color="#f6d48a" stop-opacity="0"/></radialGradient></defs>';
  const SH = {
    arch: e => [{ x: 0, y: 2.5, b: 0, c: e }, { x: 0, y: 16, b: 18, c: 'rgba(18,8,3,.55)' }],
    lay: [{ x: 0, y: 8, b: 10, c: 'rgba(20,8,3,.45)' }],
    card: [{ x: 0, y: 2, b: 0, c: 'rgba(70,30,12,.45)' }, { x: 0, y: 12, b: 14, c: 'rgba(25,10,4,.42)' }],
    small: [{ x: 0, y: 5, b: 7, c: 'rgba(20,8,3,.42)' }],
    flag: [{ x: 0, y: 5, b: 6, c: 'rgba(20,8,3,.35)' }],
    cloud: [{ x: 0, y: -6, b: 10, c: 'rgba(0,0,0,.3)' }],
    corner: [{ x: 0, y: 8, b: 10, c: 'rgba(20,6,2,.5)' }],
  };
  const shadowPad = sh => Math.ceil(Math.max(...sh.map(s => Math.max(Math.abs(s.x), Math.abs(s.y)) + s.b * 1.5))) + 2;
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const slot = () => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 220 }) : setTimeout(r, 24)));
  function svgImage(markup, pw, ph, vb) {
    const url = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}" viewBox="${vb}" preserveAspectRatio="none">${DEFS}${markup}</svg>`], { type: 'image/svg+xml' }));
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('A paper layer could not be drawn')); };
      img.src = url;
    });
  }
  /* grain at one tile unit per view unit, fibre drawn from its half-size tile */
  function texture(c, s, tx, ty, W, H) {
    if (!TILES) return;
    c.save();
    c.globalCompositeOperation = 'source-atop';
    for (const [img, m] of [[TILES.grain, 1], [TILES.fibre, 2]]) {
      const sc = s * m;
      c.setTransform(sc, 0, 0, sc, tx, ty);
      c.fillStyle = c.createPattern(img, 'repeat');
      c.fillRect(-tx / sc, -ty / sc, W / sc, H / sc);
    }
    c.restore();
  }
  /* each shadow is cast from the cut shape, then the shape itself is cut back out of it; soft ones are blurred at half size */
  function shadowed(t, shadows, d, pad) {
    const Pd = Math.round(pad * d), out = mkCanvas(t.width + 2 * Pd, t.height + 2 * Pd), c = out.getContext('2d');
    for (const s of shadows) {
      const f = s.b >= 4 ? 2 : 1, h = mkCanvas(Math.ceil(out.width / f), Math.ceil(out.height / f)), hc = h.getContext('2d');
      hc.shadowColor = s.c; hc.shadowBlur = s.b * d / f; hc.shadowOffsetX = s.x * d / f; hc.shadowOffsetY = s.y * d / f;
      hc.drawImage(t, Pd / f, Pd / f, t.width / f, t.height / f);
      hc.shadowColor = 'rgba(0,0,0,0)';
      hc.globalCompositeOperation = 'destination-out';
      hc.drawImage(t, Pd / f, Pd / f, t.width / f, t.height / f);
      c.drawImage(h, 0, 0, h.width * f, h.height * f);
      h.width = h.height = 0;
    }
    c.drawImage(t, Pd, Pd);
    t.width = t.height = 0;
    return out;
  }
  /* while the pen writes, paper cutting waits, so every frame belongs to the pen */
  let penBusy = null, openBusy = null;
  /* background bakes take turns, one per idle slot, so a guest scrolling the tunnel never waits on them */
  let idleQ = Promise.resolve();
  const inIdle = fn => { const p = idleQ.then(slot).then(fn); idleQ = p.catch(() => {}); return p; };
  async function bake({ markup, box, k, dpr = DPR, tex = true, sh = null, pad, idle = false }) {
    const [bx, by, bw, bh] = box, W = bw * k, H = bh * k;
    let d = dpr;
    if (W * H * d * d > MAXPX) d = Math.sqrt(MAXPX / (W * H));
    const pw = Math.max(1, Math.round(W * d)), ph = Math.max(1, Math.round(H * d));
    const { img, url } = await svgImage(markup, pw, ph, `${bx} ${by} ${bw} ${bh}`);
    const raster = () => {
      let t = mkCanvas(pw, ph);
      const c = t.getContext('2d');
      c.drawImage(img, 0, 0, pw, ph);
      URL.revokeObjectURL(url);
      if (tex) texture(c, pw / bw, -bx * pw / bw, -by * ph / bh, pw, ph);
      const p = sh ? (pad ?? shadowPad(sh)) : 0;
      if (sh) t = shadowed(t, sh, d, p);
      t._pad = p; t._d = d; t._s = pw / bw;
      t.style.width = (t.width / d).toFixed(2) + 'px';
      t.style.height = (t.height / d).toFixed(2) + 'px';
      return t;
    };
    const gated = async () => { while (penBusy || (idle && openBusy)) await (penBusy || openBusy); return raster(); };
    return idle ? inIdle(gated) : gated();
  }
  function mount(host, cv, x, y, key = 'base', z = 0) {
    cv.classList.add('paper');
    cv.dataset.k = key;
    cv.setAttribute('aria-hidden', 'true');
    cv.style.left = x.toFixed(2) + 'px';
    cv.style.top = y.toFixed(2) + 'px';
    if (z) cv.style.zIndex = z;
    const old = $(`:scope > canvas[data-k="${key}"]`, host);
    if (old) { old.replaceWith(cv); old.width = old.height = 0; }
    else {
      host.prepend(cv);
      if (!reduced) cv.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
    }
    return cv;
  }

  /* torn paper for DOM cards: drawn to fit, redrawn when the card changes size */
  const heldPaper = new Set();
  let paperHeld = document.documentElement.classList.contains('js');
  const releasePaper = () => {
    paperHeld = false;
    const q = [...heldPaper];
    heldPaper.clear();
    const later = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 60));
    const next = () => { const f = q.shift(); if (!f) return; f(); if (q.length) later(next); };
    if (q.length) later(next);
  };
  function paperBg(el) {
    const color = el.dataset.paper, seed = +el.dataset.seed, sh = SH.card, pad = shadowPad(sh);
    let raf = 0;
    const draw = () => {
      raf = 0;
      if (paperHeld) { heldPaper.add(draw); return; }
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h || (el._w === w && el._h === h)) return;
      el._w = w; el._h = h;
      let d = DPR;
      if (w * h * d * d > MAXPX) d = Math.sqrt(MAXPX / (w * h));
      const t = mkCanvas(w * d, h * d), c = t.getContext('2d');
      c.beginPath();
      tornPts(seed, 1.4, 30).forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x / 100 * t.width, y / 100 * t.height));
      c.closePath();
      c.fillStyle = color;
      c.fill();
      texture(c, d, 0, 0, t.width, t.height);
      const out = shadowed(t, sh, d, pad);
      out.className = 'pbg';
      out.setAttribute('aria-hidden', 'true');
      out.style.cssText = `left:${-pad}px;top:${-pad}px;width:${(out.width / d).toFixed(2)}px;height:${(out.height / d).toFixed(2)}px`;
      const old = $(':scope > .pbg', el);
      if (old) { old.replaceWith(out); old.width = old.height = 0; } else el.prepend(out);
    };
    new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(draw); }).observe(el);
  }
  $$('[data-paper]').forEach(paperBg);

  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(ev, SFX.unlock, { capture: true, passive: true });
  {
    const b = $('#snd');
    const show = () => { b.setAttribute('aria-pressed', String(!SFX.muted)); b.setAttribute('aria-label', SFX.muted ? 'Sound off, tap to turn on' : 'Sound on, tap to turn off'); };
    show();
    b.addEventListener('click', e => { e.stopPropagation(); SFX.unlock(); SFX.setMuted(!SFX.muted); show(); });
  }

  /* fireflies and birds move on the compositor through the Web Animations API */
  const anims = new Map();
  function makeFlies(host, n, seed, yMin, yMax) {
    host.textContent = '';
    (anims.get(host) || []).forEach(a => a.cancel());
    const r = rngf(seed), list = [];
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = 'fly';
      el.style.left = (6 + r() * 88).toFixed(1) + '%';
      el.style.top = (yMin + r() * (yMax - yMin)).toFixed(1) + '%';
      host.append(el);
      if (reduced) continue;
      const s = .45 + r() * .9, dx = (r() - .5) * 90, dur = 6500 + r() * 6500;
      list.push(el.animate([
        { transform: `translate3d(0,0,0) scale(${s})`, opacity: 0 },
        { transform: `translate3d(${(dx * .5).toFixed(1)}px,-40px,0) scale(${s})`, opacity: .95, offset: .2 },
        { transform: `translate3d(${dx.toFixed(1)}px,-95px,0) scale(${(s * 1.15).toFixed(2)})`, opacity: .7, offset: .6 },
        { transform: `translate3d(${(dx * .3).toFixed(1)}px,-165px,0) scale(${s})`, opacity: 0 },
      ], { duration: dur, delay: -r() * dur, iterations: Infinity, easing: 'ease-in-out' }));
    }
    anims.set(host, list);
  }

  /* ---------- the tunnel book ---------- */
  const stage = $('#open .stage'), tcard = $('#tcard');
  const ARCH = [
    { el: $('#L1'), s: 1, color: '#9c3326', edge: '#5a1a12' },
    { el: $('#L2'), s: .84, color: '#cf8f2e', edge: '#7d5416' },
    { el: $('#L3'), s: .70, color: '#3e6f69', edge: '#1f3b37' },
    { el: $('#L4'), s: .58, color: '#e9d8b6', edge: '#9c8462' },
  ];
  ARCH.forEach(L => { L.z = 1 / L.s; });
  const BACK = [{ el: $('#sky'), z: 7 }, { el: $('#tw'), z: 7 }, { el: $('#cloudB'), z: 4.2 }, { el: $('#flies'), z: 3.7 }, { el: $('#cloudF'), z: 3.2 }];
  const CARD_S = .44, ZC = 1 / CARD_S, CEND = ZC - 1;
  makeFlies($('#flies'), 18, 808, 34, 94);

  function fitNames() {
    const title = $('.names', tcard);
    for (const run of $$('span', title)) {
      run.style.transform = '';
      const ratio = title.clientWidth * .94 / Math.max(1, run.scrollWidth);
      if (ratio < 1) run.style.transform = 'scale(' + ratio + ')';
    }
  }

  async function buildTunnel() {
    const W = stage.clientWidth, H = stage.clientHeight, vpx = W / 2, vpy = H * .5;
    const ow1 = Math.min(W * .86, H * 1.02), oh1 = H * .82;
    const G = ARCH.map(L => { const ow = ow1 * L.s, oh = oh1 * L.s, top = vpy - oh / 2, ch = Math.min(ow * .62, oh * .46); return { ow, oh, hw: ow / 2, top, bottom: vpy + oh / 2, spring: top + ch, ch }; });
    const outer = `M-160 -160H${W + 160}V${H + 160}H-160Z`, full = [0, 0, W, H], jobs = [];
    const base = G.map(g => archPts(vpx, g.top, g.spring, g.bottom, g.ow));
    const ring = i => (G[i - 1].ow - G[i].ow) / 2;
    const put = (host, markup, opt = {}) => jobs.push(bake({ markup, box: full, k: 1, pad: 0, ...opt }).then(cv => mount(host, cv, (opt.box || full)[0], (opt.box || full)[1])));

    /* L1 rust: multifoil arch, niches cut through the jambs, star jaali, a marigold paper inlay */
    {
      const g = G[0];
      let d = outer + toD(rough(archPts(vpx, g.top, g.spring, g.bottom, g.ow, { kind: 'cusp', n: 9, d: g.ow * .045 }), 11, 1.4));
      const col = vpx - g.hw;
      if (col > 80) {
        const cols = col > 300 ? 2 : 1, nw = Math.min(46, col / (cols * 2.6)), nh = nw * 2.1, gapY = Math.max(nh * 1.5, H * .2);
        for (const side of [-1, 1]) for (let c = 0; c < cols; c++) for (let k = -1; k <= 1; k++) {
          const nx = side < 0 ? col * (c + .5) / cols : W - col * (c + .5) / cols, ny = vpy + k * gapY;
          d += toD(rough(archPts(nx, ny - nh / 2, ny - nh / 2 + nw * .72, ny + nh / 2, nw, { kind: 'cusp', n: 3, d: nw * .1 }), 40 + k * 3 + c * 7 + side, .7));
        }
      }
      const sr = Math.min(18, g.ow * .022);
      if (sr > 5) for (const side of [-1, 1]) d += toD(rough(star(vpx + side * g.hw * .8, g.top + g.ch * .22, sr, 8, .42), 50 + side, .4));
      const inlay = toD(rough(offsetPts(base[0], 12), 61, .8, 10));
      put(ARCH[0].el, `<path fill-rule="evenodd" d="${d}" fill="${ARCH[0].color}"/><path d="${inlay}" fill="none" stroke="#d6a446" stroke-width="${Math.max(2, g.ow * .004).toFixed(1)}"/>`, { sh: SH.arch(ARCH[0].edge) });
      $('#crest').style.top = Math.max(8, g.top / 2 - 12) + 'px';
      const sh = $('#slipwrap').offsetHeight;
      $('#slipwrap').style.top = Math.min(g.bottom + (H - g.bottom) / 2, H - sh / 2 - 6) + 'px';
    }
    /* L2 marigold: scalloped arch with a punched border */
    {
      const g = G[1], rw = ring(1);
      let d = outer + toD(rough(archPts(vpx, g.top, g.spring, g.bottom, g.ow, { kind: 'scallop', n: Math.round((g.hw + g.ch) / 10), d: Math.max(4, g.ow * .012) }), 21, 1.1));
      const dr = Math.max(1.6, Math.min(3.2, rw * .08));
      for (const p of resample(offsetPts(base[1], Math.min(rw * .42, 18)), Math.max(10, dr * 6))) d += toD(circle(p[0], p[1], dr, 8));
      put(ARCH[1].el, `<path fill-rule="evenodd" d="${d}" fill="${ARCH[1].color}"/>`, { sh: SH.arch(ARCH[1].edge) });
    }
    /* L3 teal: ogee arch lined with paper marigolds, strands hanging from the springing */
    {
      const g = G[2];
      const d = outer + toD(rough(base[2], 31, 1.2));
      const fr = Math.max(6, Math.min(17, g.ow * .024));
      let fl = '';
      resample(base[2].slice(1, -1), fr * 1.45, false).forEach((p, i) => { fl += flower(p[0], p[1], fr, i % 3 === 1 ? 'y' : 'm', 300 + i); });
      for (const side of [-1, 1]) {
        const x = vpx + side * (g.hw - fr * .9);
        for (let k = 1; k <= 5; k++) fl += flower(x, g.spring + k * fr * 1.6, fr * .82, k % 2 ? 'w' : 'm', 400 + k * side);
      }
      put(ARCH[2].el, `<path fill-rule="evenodd" d="${d}" fill="${ARCH[2].color}"/>${fl}`, { sh: SH.arch(ARCH[2].edge) });
    }
    /* L4 cream: multifoil arch with diamond jaali; its two paper lanterns are cut separately so they can swing */
    const lanterns = [];
    {
      const g = G[3], rw = ring(3);
      let d = outer + toD(rough(archPts(vpx, g.top, g.spring, g.bottom, g.ow, { kind: 'cusp', n: 7, d: g.ow * .04 }), 41, 1));
      const dr = Math.max(2, Math.min(5, rw * .11));
      for (const p of resample(offsetPts(base[3], Math.min(rw * .45, 20)), dr * 3.6)) d += toD(diamond(p[0], p[1], dr * .7, dr));
      put(ARCH[3].el, `<path fill-rule="evenodd" d="${d}" fill="${ARCH[3].color}"/>`, { sh: SH.arch(ARCH[3].edge) });
      const lw = Math.max(13, Math.min(40, g.ow * .07)), curve = base[3].slice(2, -2);
      for (const side of [-1, 1]) {
        const x = vpx + side * g.hw * .74, y0 = nearestX(curve, x)[1] + 2, len = g.oh * .1, h = lw * 1.6, t = y0 + len;
        const box = [x - lw * .75, y0 - 2, lw * 1.5, len + h * 1.32 + 4];
        jobs.push(bake({ markup: lantern(x, y0, len, lw, side < 0 ? 71 : 73), box, k: 1, sh: SH.small }).then(cv => lanterns.push({ cv, x, y0, box, w: lw, h, t, side })));
      }
    }
    /* the night sky, moon and stars (half of them twinkle) and two banks of paper cloud behind the card */
    {
      const r = rngf(5);
      let s = `<rect x="-200" y="-200" width="${W + 400}" height="${H + 400}" fill="#18213a"/>`, tw = '';
      for (let i = 0; i < 60; i++) {
        const x = r() * W, y = r() * H * .86, sz = 1.6 + r() * 4.2;
        const st = r() < .55 ? P(star(x, y, sz, 4, .38, r() * .5), r() < .3 ? '#e8b25a' : '#efe2c4', 0, 0) : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(sz * .35).toFixed(1)}" fill="#efe2c4"/>`;
        if (i % 2) tw += st; else s += st;
      }
      const mr = Math.min(W, H) * .06, mx = vpx + W * .31, my = vpy - H * .33;
      s += `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="${(mr * 2.6).toFixed(1)}" fill="url(#mglow)"/>`;
      s += `<mask id="tm"><rect x="${(mx - mr * 1.5).toFixed(1)}" y="${(my - mr * 1.5).toFixed(1)}" width="${(mr * 3).toFixed(1)}" height="${(mr * 3).toFixed(1)}" fill="#fff"/>${P(circle(mx - mr * .4, my - mr * .2, mr * .86, 40), '#000', 82, .5)}</mask><g mask="url(#tm)">${P(circle(mx, my, mr, 40), '#e2ad4e', 81, .6)}</g>`;
      put($('#sky'), s, { dpr: Math.max(1, DPR * .75) });
      put($('#tw'), tw, { tex: false });
      const bank = (y0, seed, color, scale) => {
        const rr = rngf(seed), pts = [[-200, H + 200], [-200, y0]];
        let x = -200;
        while (x < W + 200) {
          const rad = (26 + rr() * 50) * scale, cy = y0 - rr() * 18 * scale;
          for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI; pts.push([x + rad + Math.cos(a) * rad, cy + Math.sin(a) * rad]); }
          x += rad * 1.7;
        }
        pts.push([W + 200, H + 200]);
        return P(pts, color, seed, 1);
      };
      const sc = Math.max(.6, Math.min(1.4, W / 900)), cb = y0 => { const t = Math.max(0, y0 - 170 * sc - 40); return [0, t, W, H - t]; };
      put($('#cloudB'), bank(H * .72, 91, '#2b3658', sc), { sh: SH.cloud, dpr: Math.max(1, DPR * .75), box: cb(H * .72) });
      put($('#cloudF'), bank(H * .74, 93, '#3a4670', sc * 1.15), { sh: SH.cloud, dpr: Math.max(1, DPR * .75), box: cb(H * .74) });
    }
    await Promise.all(jobs);
    const L4 = ARCH[3].el;
    $$('.lwrap', L4).forEach(w => w.remove());
    for (const L of lanterns.sort((a, b) => a.side - b.side)) {
      const p = L.cv._pad, left = L.box[0] - p, top = L.box[1] - p;
      const wrap = document.createElement('div');
      wrap.className = 'lwrap anim';
      wrap.style.cssText = `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${L.cv.style.width};height:${L.cv.style.height};transform-origin:${(L.x - left).toFixed(1)}px ${(L.y0 - top).toFixed(1)}px;--d:${L.side < 0 ? 1.9 : 2.35}s;--dl:${L.side < 0 ? -.4 : -1.3}s`;
      const glow = document.createElement('i');
      glow.className = 'lglow anim';
      glow.style.cssText = `left:${(L.x - left).toFixed(1)}px;top:${(L.t + L.h * .5 - top).toFixed(1)}px;width:${(L.w * 3.8).toFixed(1)}px;height:${(L.w * 3.8).toFixed(1)}px`;
      L.cv.classList.add('paper');
      L.cv.style.left = '0px'; L.cv.style.top = '0px';
      L.cv.setAttribute('aria-hidden', 'true');
      wrap.append(glow, L.cv);
      L4.append(wrap);
    }
    for (const L of [...ARCH, ...BACK]) L.el.style.transformOrigin = `${vpx}px ${vpy}px`;
    const cw = Math.min(W * .92, 540, H * .64);
    tcard.style.setProperty('--cw', cw + 'px');
    tcard.style.setProperty('--u', (cw / 100).toFixed(2) + 'px');
    tcard.style.setProperty('--vg', '.9');
    fitNames();
    const h0 = tcard.offsetHeight, want = Math.min(H * .86, cw * 1.6, 2 * (cue.offsetTop - vpy - 8));
    if (want > h0 + 8) tcard.style.setProperty('--vg', (.9 + (want - h0) / 8 / (cw / 100)).toFixed(3));
    tcard.style.left = vpx + 'px';
    tcard.style.top = vpy + 'px';
  }

  /* cached style writes: the frame loop only touches what changed */
  const css = (el, prop, v) => { const key = '_c_' + prop; if (el[key] !== v) { el[key] = v; el.style[prop] = v; } };
  function renderCam(c) {
    for (const L of ARCH) {
      const s = L.z / Math.max(L.z - c, .02), o = Math.min(1, Math.max(0, (2.6 - s) / .7));
      css(L.el, 'transform', `scale(${s.toFixed(4)})`);
      css(L.el, 'opacity', o.toFixed(3));
      css(L.el, 'visibility', o > .002 ? 'visible' : 'hidden');
    }
    for (const B of BACK) css(B.el, 'transform', `scale(${(B.z / (B.z - c)).toFixed(4)})`);
    // Lift the hanging card on the first swipe, then centre it again inside the arches.
    const progress = 1 - c / CEND;
    const lift = Math.min(40, M.vh * .05) * eOut(clamp(progress / .04)) * (1 - eIO(clamp(progress / .45)));
    css(tcard, 'transform', `translate(-50%,calc(-50% - ${lift.toFixed(1)}px)) scale(${(1 / Math.max(ZC - c, .05)).toFixed(4)})`);
  }


  const MODE = $('#pDay') && $('#pNight') ? 'both' : $('#pDay') ? 'day' : 'night';
  const journey = $('#journey'), jstage = $('#jstage'), world = $('#world');
  if (MODE === 'night') { journey.style.setProperty('--c', '#121a2e'); jstage.style.background = '#121a2e'; }
  const ORDER = ['skyDay', 'skyDusk', 'skyNight', 'starsA', 'starsB', 'fw', 'moon', 'sun', 'birds', 'kites', 'cityDay', 'cityNight', 'farDay', 'farNight', 'grassDay', 'grassNight', 'garden', 'tent', 'palace', 'gate', 'bunt', 'lights', 'road', 'path', 'car', 'jflies', 'frontDay', 'frontNight'];
  const DEPTH = { skyDay: .03, skyDusk: .03, skyNight: .03, starsA: .04, starsB: .04, fw: .05, moon: .06, sun: .06, birds: .08, kites: .07, cityDay: .1, cityNight: .1, farDay: .14, farNight: .14, grassDay: .3, grassNight: .3, garden: .18, tent: .2, palace: .22, gate: .26, bunt: .32, lights: .35, road: .42, path: .45, car: .55, jflies: .6, frontDay: .9, frontNight: .9 };
  /* each pop-up piece turns on its own hinge (in view units, 800 tall); pieces that hang from above fold upward */
  const DAY = [['frontDay', .9], ['car', .55], ['road', .42], ['bunt', .32], ['gate', .26], ['tent', .2]];
  const NIGHT = ['garden', 'palace', 'lights', 'path', 'frontNight'];
  const HINGE = { frontDay: 800, car: 700, road: 800, bunt: 0, gate: 620, tent: 585, garden: 585, palace: 585, lights: 0, path: 800, frontNight: 800 };
  const UP = { bunt: -1, lights: -1 };
  const JL = {};
  for (const id of ORDER) {
    const el = document.createElement('div');
    el.className = 'jl' + (DAY.some(x => x[0] === id) || NIGHT.includes(id) ? ' v' : '');
    el.id = 'j-' + id;
    world.append(el);
    JL[id] = el;
  }
  for (const id of ['skyDusk', 'skyNight', 'starsA', 'starsB', 'fw', 'cityNight', 'farNight', 'grassNight', 'jflies', ...NIGHT]) JL[id].style.opacity = '0';
  makeFlies(JL.jflies, 12, 909, 48, 96);
  /* each firework is heard as it opens: 29% into its 3.6 s cycle */
  const fwPop = () => { if (JL.fw.classList.contains('go') && jLive) SFX.play(Math.random() < .5 ? 'fw1' : 'fw2', { gain: .5, rate: .9 + Math.random() * .2 }); };
  JL.fw.addEventListener('animationstart', e => { if (e.target.classList.contains('burst')) { const dt = 1.044 - e.elapsedTime; if (dt > 0) setTimeout(fwPop, dt * 1000); } });
  JL.fw.addEventListener('animationiteration', e => { if (e.target.classList.contains('burst')) setTimeout(fwPop, 1044); });
  let JS = null, BUNT = null, CAR = null;

  async function buildJourney() {
    const sw = jstage.clientWidth, sh = jstage.clientHeight, VH = 800, VW = Math.max(560, Math.round(VH * sw / sh)), k = sh / VH, ox = (sw - VW * k) / 2;
    const vx0 = -ox / k, vx1 = vx0 + sw / k, vw = vx1 - vx0, X0 = vx0 - 30, XW = vw + 60, HZ = 585;
    const at = f => vx0 + vw * f;
    const clipX = b => { const a = Math.max(b[0], X0), z = Math.min(b[0] + b[2], X0 + XW); return [a, b[1], Math.max(1, z - a), b[3]]; };
    const jobs = [];
    const put = (id, markup, box, opt = {}, key = 'base', z = 0) => jobs.push(bake({ markup, box, k, idle: true, ...opt }).then(cv => {
      if (opt.cls) cv.classList.add(...opt.cls.split(' '));
      return mount(JL[id], cv, ox + box[0] * k - cv._pad, box[1] * k - cv._pad, key, z);
    }));
    for (const [id, y] of Object.entries(HINGE)) JL[id].style.transformOrigin = `50% ${(y * k).toFixed(1)}px`;
    const skyBox = [X0, -40, XW, VH + 80], skyDpr = Math.max(1, DPR * .75);

    /* ---------- detail kit: paper pieces with a cast shadow, clouds, trees, buildings, flowers ---------- */
    const SHD = 'rgba(28,12,4,.2)';
    const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    const PS = (pts, fill, seed = 0, amp = 0, dx = 1.4, dy = 2.4) => P(pts.map(p => [p[0] + dx, p[1] + dy]), SHD, seed, amp) + P(pts, fill, seed, amp);
    const f1 = v => v.toFixed(1);
    const BLOOM = { m: ['#c1622d', '#e8a73a', '#8f3f17'], y: ['#d99a26', '#f1c75c', '#9a6116'], r: ['#9c2f22', '#c04e37', '#5f1a12'], w: ['#e6d8bb', '#fbf5e8', '#c9a86a'] };
    const bloom = (x, y, r, t, seed) => { const c = BLOOM[t]; return P(ruffle(x, y, r, 9, .2, cell(seed, 3) * 6.28), c[0], 0, 0) + `<circle cx="${f1(x)}" cy="${f1(y - r * .08)}" r="${f1(r * .55)}" fill="${c[1]}"/><circle cx="${f1(x)}" cy="${f1(y - r * .1)}" r="${f1(r * .2)}" fill="${c[2]}"/>`; };
    const onionPts = (x, base, r) => { const Q = [[x - r * .8, base], [x - r * 1.28, base - r * .72], [x - r * .12, base - r * 1.1], [x, base - r * 1.78]], left = []; for (let i = 0; i <= 18; i++) left.push(bez(Q, i / 18)); return { left, pts: left.concat(left.slice(0, -1).reverse().map(p => [2 * x - p[0], p[1]])) }; };
    const onion = (x, base, r, fill, fin = '#d0902f') => P(onionPts(x, base, r).pts, fill, 0, 0) + (fin ? `<path d="M${f1(x)} ${f1(base - r * 1.78)}v${f1(-r * .36)}" stroke="${fin}" stroke-width="${f1(Math.max(1, r * .07))}"/>` + P(circle(x, base - r * 2.16, Math.max(1.3, r * .08), 10), fin, 0, 0) : '');
    const puffs = (cx, cy, w, h, seed, base, shade, hi) => {
      const r = rngf(seed), n = Math.max(3, Math.round(w / (h * .7))), list = [];
      for (let i = 0; i < n; i++) { const f = (i + .5) / n, bell = Math.sin(Math.PI * f) * .7 + .3; list.push([cx - w / 2 + f * w + (r() - .5) * w / n * .4, cy - h * .22 * bell, h * (.3 + r() * .18) * (.55 + bell * .7)]); }
      const slab = rect(cx - w / 2 + h * .2, cy - h * .3, w - h * .4, h * .3);
      let s = P(slab.map(p => [p[0] + 4, p[1] + 6]), shade, 0, 0) + list.map(([x, y, rr]) => P(circle(x + 4, y + 6, rr, 22), shade, 0, 0)).join('');
      s += P(slab, base, 0, 0) + list.map(([x, y, rr], i) => P(circle(x, y, rr, 22), base, seed + i, .5)).join('');
      s += list.filter((_, i) => i % 2 === 0).map(([x, y, rr], i) => P(circle(x - rr * .24, y - rr * .3, rr * .48, 16), hi, seed + 60 + i, .3)).join('');
      return s;
    };
    const canopy = (x, y, rad, seed, t) => {
      const r = rngf(seed);
      const blobs = Array.from({ length: 5 }, (_, i) => { const a = -Math.PI / 2 + (i - 2) * .75; return [x + Math.cos(a) * rad * .55, y + Math.sin(a) * rad * .42 + rad * .25, rad * (.5 + r() * .25)]; });
      let s = blobs.map(([bx_, by_, br]) => P(circle(bx_, by_, br, 16), t[0], 0, 0)).join('');
      s += blobs.slice(1, 4).map(([bx_, by_, br]) => P(circle(bx_ - br * .2, by_ - br * .25, br * .6, 14), t[1], 0, 0)).join('');
      return s + P(circle(x - rad * .32, y - rad * .1, rad * .26, 12), t[2], 0, 0);
    };
    const palm = (x, base, h, seed, trunk, fr) => {
      const r = rngf(seed), lean = (r() - .5) * 16, L_ = [], R_ = [];
      for (let i = 0; i <= 10; i++) { const t = i / 10, cx = x + lean * t * t, w = 3.2 - t * 1.5; L_.push([cx - w, base - h * t]); R_.push([cx + w, base - h * t]); }
      let s = P(L_.concat(R_.reverse()), trunk, 0, 0);
      for (let i = 0; i < 4; i++) s += `<path d="M${f1(x + lean * (i / 5) ** 2 - 3)} ${f1(base - h * (i + .5) / 5)}h6" stroke="rgba(0,0,0,.18)" stroke-width="1"/>`;
      const tx_ = x + lean, ty_ = base - h;
      for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i - 4) * .42 + (r() - .5) * .12, len = h * (.34 + r() * .1); s += leaf(tx_, ty_, a + Math.sign(i - 4) * Math.abs(i - 4) * .05, len, len * .2, fr[i % fr.length], seed + i, false); }
      return s;
    };
    const cypress = (x, base, h, w, seed, dark, lightC, fairy) => {
      const Lp = [], Rp = [], Hp = [];
      for (let q = 0; q <= 20; q++) { const t = q / 20, half = w / 2 * Math.pow(1 - t, .75) * (t < .1 ? .6 + 4 * t : 1); Lp.push([x - half, base - h * t]); Rp.push([x + half, base - h * t]); Hp.push([x + half * .15, base - h * t]); }
      let s = P(Lp.concat(Rp.slice().reverse()), dark, seed, .8) + P(Hp.concat(Rp.slice().reverse()), lightC, seed + 1, .5);
      if (fairy) for (let q = 2; q < 19; q++) { const t = q / 20, half = w / 2 * Math.pow(1 - t, .75) * .8, xx = x + Math.sin(q * 1.9) * half, yy = base - h * t; s += `<circle cx="${f1(xx)}" cy="${f1(yy)}" r="3.2" fill="rgba(255,214,140,.25)"/><circle cx="${f1(xx)}" cy="${f1(yy)}" r="1.2" fill="#ffe7b0"/>`; }
      return s;
    };
    const boteh = (x, y, s, c) => { const pts = []; for (let i = 0; i <= 18; i++) { const t = i / 18 * Math.PI * 2, rr = s * (1 - .38 * Math.sin(t / 2)); pts.push([x + Math.cos(t) * rr * .78, y + Math.sin(t) * rr * 1.05]); } return P(pts, c, 0, 0) + `<path d="M${f1(x - s * .2)} ${f1(y - s * .95)}q${f1(s * .9)} ${f1(-s * .5)} ${f1(s * .5)} ${f1(-s * 1.3)}" stroke="${c}" stroke-width="${f1(s * .32)}" fill="none" stroke-linecap="round"/>`; };
    const kalash = (x, y, s) => P(circle(x, y - s * .55, s * .55, 18), '#d9a441', 0, 0) + P(rect(x - s * .28, y - s * 1.2, s * .56, s * .3), '#d9a441', 0, 0) + P(rect(x - s * .42, y - s * 1.3, s * .84, s * .12), '#b8862b', 0, 0) + leaf(x, y - s * 1.3, -2.2, s * .8, s * .3, '#3c6b5f', 81, false) + leaf(x, y - s * 1.3, -.95, s * .8, s * .3, '#4d7a62', 82, false) + P(circle(x, y - s * 1.6, s * .3, 12), '#8a5a2a', 0, 0) + `<path d="M${f1(x - s * .5)} ${f1(y - s * .55)}h${f1(s)}" stroke="#9c3326" stroke-width="${f1(s * .12)}"/>`;
    const chhatri = (x, base, r, fill, gold) => { let s = ''; for (const dx of [-.75, .75]) s += P(rect(x + dx * r - 1.4, base - r * 1.5, 2.8, r * 1.5), fill, 0, 0); s += P(rect(x - r * 1.1, base - r * 1.75, r * 2.2, r * .28), fill, 0, 0) + onion(x, base - r * 1.72, r * .85, fill, gold); return s; };
    const minaret = (x, base, h, w, fill, trim, lights) => {
      let s = P([[x - w / 2, base], [x - w * .38, base - h], [x + w * .38, base - h], [x + w / 2, base]], fill, 0, 0), l = '';
      for (const f of [.42, .74]) { const y = base - h * f; s += P([[x - w * .95, y], [x + w * .95, y], [x + w * .72, y + w * .55], [x - w * .72, y + w * .55]], trim, 0, 0) + P(rect(x - w * .8, y - w * .8, w * 1.6, w * .8), fill, 0, 0); for (let q = -1; q <= 1; q++) s += `<rect x="${f1(x + q * w * .5 - w * .12)}" y="${f1(y - w * .7)}" width="${f1(w * .24)}" height="${f1(w * .55)}" fill="${lights ? '#f6c15c' : trim}"/>`; if (lights) l += `<circle cx="${f1(x)}" cy="${f1(y + w * .3)}" r="${f1(w * .7)}" fill="rgba(255,214,140,.2)"/>`; }
      s += P(rect(x - w * .5, base - h - w * 1.4, w, w * 1.4), fill, 0, 0) + onion(x, base - h - w * 1.4, w * .7, fill, trim);
      return s + l;
    };
    const lawn = night => {
      const T = night ? ['#1b2d2a', '#203631', '#13221e'] : ['#7d9a63', '#89a86e', '#66854f'];
      let s = P(rect(X0 - 20, HZ, XW + 40, VH + 80 - HZ), T[0], 2500, 1);
      const vx_ = VW / 2;
      for (let i = -16; i <= 16; i += 2) s += P([[vx_ + i * 24, HZ], [vx_ + (i + 1) * 24, HZ], [vx_ + (i + 1) * 150, VH + 80], [vx_ + i * 150, VH + 80]], T[1], 0, 0);
      let tufts = '';
      for (let x = X0 - 10, i = 0; x < X0 + XW + 10; x += 4 + cell(61, i) * 6, i++) { const h = 4 + cell(62, i) * 8; tufts += `M${f1(x)} ${HZ + 3}l1.3 ${f1(-h)}l1.5 ${f1(h)}Z`; }
      return s + `<path d="${tufts}" fill="${T[2]}"/>`;
    };

    /* three skies cut to the same bands: noon, dusk and night, each with layered cumulus */
    const BGr = c => `<rect x="${X0 - 100}" y="-200" width="${XW + 200}" height="${VH + 400}" fill="${c}"/>`;
    const band = (y, amp, f, ph) => Array.from({ length: 30 }, (_, i) => [i / 29 * (VW + 160) - 80, y + Math.sin(i * f + ph) * amp]);
    const bandP = (y, amp, f, ph, c, s) => P([...band(y, amp, f, ph), [VW + 80, VH + 80], [-80, VH + 80]], c, s, 1.5);
    const cloudSet = (b, sd, hi) => puffs(at(.13), 196, 210, 66, 2011, b, sd, hi) + puffs(at(.88), 268, 170, 54, 2012, b, sd, hi) + puffs(at(.34), 352, 104, 34, 2013, b, sd, hi) + puffs(at(.62), 132, 132, 40, 2014, b, sd, hi) + puffs(at(.97), 120, 90, 28, 2015, b, sd, hi) + puffs(at(.02), 330, 80, 26, 2016, b, sd, hi);
    put('skyDay', BGr('#a7c4b8') + bandP(250, 9, .8, .4, '#b3ccbf', 2001) + bandP(330, 9, .8, .4, '#bdd3c5', 2002) + bandP(430, 7, 1.1, 1.3, '#cfdcc9', 2003) + bandP(520, 6, 1.4, 2.1, '#dfe6d2', 2004) + cloudSet('#f6efe0', '#9dbcb0', '#ffffff'), skyBox, { dpr: skyDpr });
    put('skyDusk', BGr('#3b3a66') + bandP(150, 10, .7, .2, '#5f4878', 3002) + bandP(270, 9, .8, .4, '#9b4f6e', 3003) + bandP(370, 8, 1, 1.1, '#cf6c4a', 3004) + bandP(455, 6, 1.2, 1.9, '#e9a04f', 3005) + bandP(525, 5, 1.5, .7, '#f3c27a', 3006) + cloudSet('#f4b48a', '#7d4463', '#ffd9b0'), skyBox, { dpr: skyDpr });
    put('skyNight', BGr('#121a2e') + bandP(320, 10, .9, 0, '#18213a', 1002) + bandP(440, 8, 1.3, 1, '#1f2a48', 1003) + bandP(520, 6, 1.5, 2, '#263257', 1004) + cloudSet('#27314f', '#151c31', '#3d4a72'), skyBox, { dpr: skyDpr });
    {
      const r = rngf(17);
      let a = '', b = '';
      for (let i = 0; i < 90; i++) {
        const x = X0 + r() * XW, y = r() * 440, sz = 2 + r() * 4.5;
        const st = r() < .6 ? P(star(x, y, sz, 4, .36, r()), r() < .3 ? '#e8b25a' : '#efe2c4', 0, 0) : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(sz * .3)}" fill="#efe2c4"/>`;
        if (i % 2) b += st; else a += st;
      }
      put('starsA', a, [X0, 0, XW, 460], { tex: false, dpr: skyDpr });
      put('starsB', b, [X0, 0, XW, 460], { tex: false, dpr: skyDpr, cls: 'pulse anim' });
    }
    /* the moon rises as the sun sets */
    {
      const mx = at(.78), my = 120;
      put('moon', `<circle cx="${mx}" cy="${my}" r="110" fill="url(#mglow)"/><mask id="cm"><rect x="${mx - 60}" y="${my - 60}" width="120" height="120" fill="#fff"/><circle cx="${mx - 16}" cy="${my - 8}" r="34" fill="#000"/></mask><g mask="url(#cm)">${P(circle(mx, my, 40, 40), '#e2ad4e', 1010, .6)}${P(circle(mx + 10, my + 12, 6, 12), '#cf9a3e', 0, 0)}${P(circle(mx + 22, my - 4, 4, 10), '#cf9a3e', 0, 0)}</g>`, [mx - 120, my - 120, 240, 240]);
    }
    {
      const sx = at(.82), sy = 118;
      let rays = '';
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2, ri = 46, ro = i % 2 ? 62 : 80, w = .09;
        rays += P([[sx + Math.cos(a - w) * ri, sy + Math.sin(a - w) * ri], [sx + Math.cos(a) * ro, sy + Math.sin(a) * ro], [sx + Math.cos(a + w) * ri, sy + Math.sin(a + w) * ri]], i % 2 ? '#e8b25a' : '#d0902f', 0, 0);
      }
      put('sun', rays, [sx - 84, sy - 84, 168, 168], { tex: false, cls: 'rays anim' }, 'rays', 1);
      put('sun', P(circle(sx, sy, 46, 40), '#d99a26', 2031, .6) + P(circle(sx - 2, sy - 3, 39, 36), '#e2a62f', 2032, .5) + P(circle(sx - 6, sy - 8, 28, 30), '#f1c75c', 2033, .4), [sx - 52, sy - 52, 104, 104], {}, 'body', 2);
    }

    /* Basant kites over the city: each one is cut alone and sways on its string */
    const kiteEls = [];
    let kiteStrings = '';
    {
      const kite = (s, c1, c2, c3, seed) => {
        const T = [0, -s], Rt = [s * .8, -s * .1], B = [0, s * 1.02], Lt = [-s * .8, -s * .1], C = [0, -s * .1];
        let m = P([T, Rt, B, Lt], c2, seed, .25) + P([T, Rt, C, Lt], c1, seed + 1, .25);
        m += P(circle(0, s * .32, s * .2, 14), c3, 0, 0) + P([[0, -s * .62], [s * .14, -s * .38], [0, -s * .14], [-s * .14, -s * .38]], c3, 0, 0);
        m += `<path d="M0 ${f1(-s)}V${f1(s * 1.02)}M${f1(-s * .8)} ${f1(-s * .1)}Q0 ${f1(-s * .42)} ${f1(s * .8)} ${f1(-s * .1)}" stroke="rgba(60,40,20,.5)" stroke-width=".9" fill="none"/>`;
        return m + P([[0, s * .98], [-s * .3, s * 1.42], [s * .3, s * 1.42]], c1, seed + 2, .2);
      };
      const KC = [['#9c3326', '#e2a62f', '#f3e7cc'], ['#3f716b', '#f3e7cc', '#c1622d'], ['#e2a62f', '#9c3326', '#1c2540'], ['#c04e37', '#f1c75c', '#1c2540'], ['#f3e7cc', '#3f716b', '#9c3326'], ['#d9897a', '#5f1c14', '#f1c75c'], ['#1c2540', '#e2a62f', '#f3e7cc']];
      [[.07, 262, 15], [.2, 168, 21], [.36, 312, 12], [.64, 338, 13], [.73, 214, 18], [.93, 286, 15], [.5, 372, 10]].forEach(([fx, ky, s], i) => {
        const kx = at(fx), dir = fx < .5 ? -1 : 1, ex = kx + dir * (90 + cell(i, 7) * 150);
        kiteStrings += `<path d="M${f1(kx)} ${f1(ky + s * .1)}Q${f1((kx + ex) / 2)} ${f1(ky + 160)} ${f1(ex)} ${VH + 40}" fill="none" stroke="rgba(58,38,24,.42)" stroke-width=".8"/>`;
        const box = [kx - s * 1.05, ky - s * 1.15, s * 2.1, s * 2.7];
        jobs.push(bake({ markup: `<g transform="translate(${f1(kx)} ${ky}) rotate(${f1((cell(i, 9) - .5) * 30)})">${kite(s, ...KC[i % KC.length], 4600 + i)}</g>`, box, k, idle: true, sh: SH.small }).then(cv => {
          const wrap = document.createElement('div'), left = ox + box[0] * k - cv._pad, top = box[1] * k - cv._pad;
          wrap.className = 'kw anim';
          wrap.style.cssText = `left:${f1(left)}px;top:${f1(top)}px;width:${cv.style.width};height:${cv.style.height};transform-origin:${f1(ox + kx * k - left)}px ${f1((ky + s * .1) * k - top)}px;--d:${(2.4 + cell(i, 4) * 1.8).toFixed(2)}s;--dl:${(-cell(i, 5) * 3).toFixed(2)}s`;
          cv.classList.add('paper'); cv.style.left = '0px'; cv.style.top = '0px'; cv.setAttribute('aria-hidden', 'true');
          wrap.append(cv);
          kiteEls.push(wrap);
        }));
      });
    }

    /* City skyline: rooftops with water tanks, a mosque between its minarets and the clock tower; by night the windows are lit */
    const skyline = night => {
      const r = rngf(4401), w8 = rngf(4402);
      const C = night ? { far: '#212b47', near: '#19213a', win: '#121a2e', lit: ['#f6c15c', '#ffd98a', '#f0a94a'], trim: '#2b3758' } : { far: '#a3baa9', near: '#8ea894', win: '#7e9884', lit: null, trim: '#b9ccbc' };
      const winGrid = (x, top, w, h) => {
        let m = '';
        const cols = Math.max(1, Math.floor(w / 10)), rows = Math.max(1, Math.floor(h / 15));
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
          const on = night && w8() < .5, wx = x + (i + .5) * w / cols - 2, wy = top + 6 + j * 15;
          if (wy + 7 > top + h) continue;
          m += `<rect x="${f1(wx)}" y="${f1(wy)}" width="4" height="6.4" fill="${on ? C.lit[(i + j) % 3] : C.win}"/>`;
        }
        return m;
      };
      const row = (base, hMin, hMax, tone, windows) => {
        let m = '';
        for (let x = X0 - 30; x < X0 + XW + 30;) {
          const w = 22 + r() * 40, h = hMin + r() * (hMax - hMin), top = base - h;
          m += P(rect(x, top, w, h + 40), tone, 0, 0) + P(rect(x - 1.5, top - 3, w + 3, 3.5), tone, 0, 0);
          const kind = r();
          if (kind < .4) for (let px = x + 2; px < x + w - 3; px += 6) m += `<rect x="${f1(px)}" y="${f1(top - 7)}" width="2" height="5" fill="${tone}"/>`;
          else if (kind < .65) { const tw2 = 8 + r() * 7, tx2 = x + 3 + r() * (w - tw2 - 6); m += P(rect(tx2, top - 12, tw2, 10), tone, 0, 0) + P(rect(tx2 - 1, top - 14, tw2 + 2, 2.4), tone, 0, 0); }
          else if (kind < .78) m += onion(x + w / 2, top - 2, Math.min(9, w * .22), tone, tone);
          if (windows) m += winGrid(x + 3, top + 3, w - 6, h - 12);
          x += w + (r() < .3 ? 3 + r() * 9 : 0);
        }
        return m;
      };
      let s = row(HZ - 44, 58, 128, C.far, night);
      /* the mosque */
      {
        const mx = at(.21), base = HZ - 40, t = C.far;
        s += P(rect(mx - 50, base - 50, 100, 70), t, 0, 0) + P(rect(mx - 24, base - 62, 48, 14), t, 0, 0) + onion(mx, base - 61, 26, t, t);
        for (const sx of [-1, 1]) s += onion(mx + sx * 34, base - 49, 9, t, t) + minaret(mx + sx * 58, base + 6, 156, 9, t, C.trim, night);
        for (let i = -2; i <= 2; i++) s += P(archPts(mx + i * 17, base - 36, base - 29, base - 8, 9), night ? '#f6c15c' : C.trim, 0, 0);
      }
      /* clock tower */
      {
        const x = at(.8), base = HZ - 34, w = 26, t = C.far;
        s += P(rect(x - w * .62, base - 42, w * 1.24, 52), t, 0, 0) + P(rect(x - w / 2, base - 152, w, 114), t, 0, 0) + P(rect(x - w * .62, base - 158, w * 1.24, 7), t, 0, 0);
        s += P(rect(x - w * .42, base - 190, w * .84, 34), t, 0, 0) + onion(x, base - 190, w * .44, t, t);
        for (const dx of [-.5, .5]) s += P(rect(x + dx * w - 2, base - 168, 4, 12), t, 0, 0);
        const cy_ = base - 132, cr = w * .34;
        s += `<circle cx="${x}" cy="${cy_}" r="${f1(cr + 2)}" fill="${C.trim}"/><circle cx="${x}" cy="${cy_}" r="${f1(cr)}" fill="${night ? '#ffe7b0' : '#e9efe6'}"/><path d="M${x} ${cy_}v${f1(-cr * .7)}M${x} ${cy_}l${f1(cr * .5)} ${f1(cr * .2)}" stroke="#3a2a20" stroke-width="1.2"/>`;
        for (let j = 0; j < 4; j++) s += P(archPts(x, base - 104 + j * 15, base - 101 + j * 15, base - 94 + j * 15, 5), night && j % 2 ? '#f6c15c' : C.trim, 0, 0);
        s += P(archPts(x, base - 186, base - 182, base - 162, w * .4), night ? '#f6c15c' : C.trim, 0, 0);
      }
      s += row(HZ - 14, 26, 72, C.near, true);
      return s;
    };
    put('cityDay', skyline(false), [X0, HZ - 280, XW, 290]);
    put('cityNight', skyline(true), [X0, HZ - 280, XW, 290]);

    /* two rows of trees with palms between them, then a hedge: one cut, day and night colours */
    const trees = night => {
      const r = rngf(5101);
      const T = night ? { b: ['#132822', '#19332c', '#22413a'], f: ['#152d28', '#1c3a33', '#2a4c44'], palm: ['#132620', '#1a332c', '#22403a'], trunk: '#0f1d19' } : { b: ['#7d9e88', '#8dad96', '#a3c2a9'], f: ['#557f66', '#669176', '#83ab8c'], palm: ['#5d8862', '#6f9a6f', '#4d7853'], trunk: '#7a6a52' };
      let s = '';
      for (let x = X0 - 20; x < X0 + XW + 20;) { const rad = 12 + r() * 14; s += canopy(x + rad, HZ - 36 - r() * 18, rad, 0, T.b); x += rad * 1.3; }
      for (let x = X0 - 10; x < X0 + XW + 20;) {
        if (r() < .2) { s += palm(x, HZ + 4, 84 + r() * 50, 5300 + Math.round(x), T.trunk, T.palm); x += 26 + r() * 26; }
        else { const rad = 15 + r() * 18; s += canopy(x + rad, HZ - 18 - r() * 18, rad, 0, T.f); x += rad * 1.5; }
      }
      const hedge = [[X0 - 20, HZ + 8]];
      for (let x = X0 - 20; x <= X0 + XW + 20; x += 6) hedge.push([x, HZ - 5 - Math.abs(Math.sin(x * .21)) * 6]);
      hedge.push([X0 + XW + 20, HZ + 8]);
      return s + P(hedge, T.f[0], 5500, .6);
    };
    put('farDay', trees(false), [X0, HZ - 176, XW, 188]);
    put('farNight', trees(true), [X0, HZ - 176, XW, 188]);
    put('grassDay', lawn(false), [X0, HZ - 10, XW, VH + 90 - HZ]);
    put('grassNight', lawn(true), [X0, HZ - 10, XW, VH + 90 - HZ]);

    /* --- the ceremony: a printed shamiana with side wings, marigold-wrapped poles and a flower curtain in the door --- */
    const tw = Math.min(VW * .62, 600), tx = VW / 2, eave = 410, peak = 322, L = tx - tw / 2 - 22, R = tx + tw / 2 + 22, wl = tx - tw / 2, dw = Math.min(112, tw * .26);
    {
      let tent = '';
      const roof = (cx, top, l, r_, y, n, c1, c2) => { let s = PS([[cx, top], [l, y], [r_, y]], c1, 0, 0, 2, 4); for (let i = 0; i < n; i++) if (i % 2) s += P([[cx, top], [l + (r_ - l) * i / n, y], [l + (r_ - l) * (i + 1) / n, y]], c2, 0, 0); return s; };
      const valance = (l, r_, y, pwT, cols, seed) => {
        const pn = Math.max(4, Math.round((r_ - l) / pwT)), pw = (r_ - l) / pn;
        let s = PS(rect(l, y - 4, r_ - l, 14), '#d0902f', seed, .5) + `<path d="M${f1(l)} ${y + 3}H${f1(r_)}" stroke="#9c3326" stroke-width="1.6" stroke-dasharray="5 3"/>`;
        for (let i = 0; i < pn; i++) {
          const x = l + i * pw, pts = [[x, y + 8], [x + pw, y + 8]];
          for (let a = 0; a <= 14; a++) { const t = a / 14 * Math.PI; pts.push([x + pw / 2 + Math.cos(t) * pw / 2, y + 8 + Math.sin(t) * pw * .38]); }
          s += PS(pts, cols[i % cols.length], seed + i, .5);
          s += `<path d="${openD(Array.from({ length: 15 }, (_, a) => { const t = a / 14 * Math.PI; return [x + pw / 2 + Math.cos(t) * (pw / 2 - 5), y + 8 + Math.sin(t) * (pw * .38 - 5)]; }))}" fill="none" stroke="#f1c75c" stroke-width="1.2" stroke-dasharray="2.5 3"/>`;
          s += `<path d="M${f1(x)} ${y + 10}v7" stroke="#e2a62f" stroke-width="1"/>` + P([[x - 2.6, y + 17], [x + 2.6, y + 17], [x + 1.3, y + 26], [x - 1.3, y + 26]], '#e2a62f', 0, 0) + `<circle cx="${f1(x)}" cy="${y + 16.5}" r="2.1" fill="#9c3326"/>`;
        }
        return s;
      };
      const pennant = (x, y, c) => `<path d="M${f1(x)} ${f1(y)}V${f1(y - 30)}" stroke="#5e4330" stroke-width="2.2"/>` + P([[x + 1, y - 30], [x + 24, y - 25], [x + 1, y - 18]], c, 0, .3) + P(circle(x, y - 32, 3.8, 12), '#e2a62f', 0, 0);
      const tree = (x, y, kk, seed) => P([[x - 4 * kk, y], [x + 4 * kk, y], [x + 3 * kk, y - 58 * kk], [x - 3 * kk, y - 58 * kk]], '#5e4330', seed, .4) + canopy(x, y - 92 * kk, 40 * kk, 0, ['#3c6b5f', '#4d7a62', '#6c9a78']) + canopy(x + 22 * kk, y - 70 * kk, 26 * kk, 0, ['#2f5a55', '#41705c', '#5f8f6e']) + canopy(x - 24 * kk, y - 66 * kk, 24 * kk, 0, ['#35625a', '#467563', '#6c9a78']);
      for (const [fx, kk] of [[-.74, 1.1], [-.62, .86], [.62, .95], [.74, 1.15]]) tent += tree(tx + fx * tw, HZ + 4, kk, 2100 + Math.round((fx + 1) * 100));
      /* the side wings */
      for (const side of [-1, 1]) {
        const cx = tx + side * tw * .45, ww = tw * .36, top = peak + 46, ev = eave + 20, l = cx - ww / 2 - 12, r_ = cx + ww / 2 + 12;
        for (let i = 0; i < 4; i++) { const x = cx - ww / 2 + i * ww / 4; tent += P(rect(x, ev, ww / 4, HZ - ev), i % 2 ? '#b0473a' : '#9b382c', 0, 0); for (let q = 0; q < 3; q++) tent += boteh(x + ww / 8, ev + 30 + q * 44, 3.6, q % 2 ? '#e8b25a' : '#f3e7cc'); }
        tent += roof(cx, top, l, r_, ev + 2, 8, '#c1622d', '#f3e7cc') + valance(l, r_, ev - 1, 32, ['#9c3326', '#e2a62f'], 7000 + side) + pennant(cx, top, side < 0 ? '#3f716b' : '#e2a62f');
      }
      /* the main walls, block printed */
      const kn = Math.max(6, Math.round(tw / 44)), kw = tw / kn;
      for (let i = 0; i < kn; i++) {
        const x = wl + i * kw;
        tent += P(rect(x, eave, kw, HZ - eave), i % 2 ? '#a8392a' : '#923024', 2300 + i, .5);
        tent += `<rect x="${f1(x)}" y="${eave + 22}" width="${f1(kw)}" height="5" fill="#d0902f"/><rect x="${f1(x)}" y="${HZ - 18}" width="${f1(kw)}" height="5" fill="#d0902f"/><path d="M${f1(x)} ${eave + 32}h${f1(kw)}" stroke="#f1c75c" stroke-width="1" stroke-dasharray="2 3"/>`;
        for (let row = 0; row < 3; row++) for (let c2 = 0; c2 < 2; c2++) tent += boteh(x + kw * (.3 + c2 * .4), eave + 52 + row * 40 + (c2 ? 18 : 0), 4.4, (row + c2) % 2 ? '#e8b25a' : '#f3e7cc');
        tent += `<path d="M${f1(x)} ${eave}V${HZ}" stroke="rgba(40,10,6,.35)" stroke-width="1"/>`;
      }
      /* the doorway: warm light, and a curtain of marigold strings parted in the middle */
      const door = archPts(tx, eave + 34, eave + 34 + dw * .5, HZ, dw, { kind: 'cusp', n: 5, d: dw * .05 });
      tent += P(door, '#3a140e', 2400, .6) + `<ellipse cx="${tx}" cy="${HZ - 40}" rx="${f1(dw * .5)}" ry="64" fill="url(#glow)"/>`;
      const dc = door.slice(1, -1);
      for (let i = 0; i < 11; i++) {
        const f = (i + .5) / 11, x = tx - dw * .44 + f * dw * .88, y0 = nearestX(dc, x)[1] + 4, len = (HZ - y0) * (.35 + Math.abs(f - .5) * 1.1);
        for (let y = y0, q = 0; y < y0 + len; y += 7.5, q++) tent += bloom(x, y, 3.6, (q + i) % 3 === 0 ? 'y' : q % 4 === 3 ? 'w' : 'm', 7400 + i * 20 + q);
      }
      /* the striped roof with its lamps and a valance with tassels */
      tent += roof(tx, peak, L, R, eave + 2, 12, '#9c3326', '#f3e7cc') + pennant(tx, peak, '#3f716b');
      for (const end of [L, R]) for (const p of resample([[tx, peak], [end, eave]], 13, false)) tent += `<circle cx="${f1(p[0])}" cy="${f1(p[1] + 2)}" r="2.1" fill="#fff3d6"/>`;
      tent += valance(L, R, eave - 2, 46, ['#9c3326', '#c1622d'], 2240);
      /* poles wrapped in marigolds */
      for (const x of [wl - 3, tx - dw / 2 - 12, tx + dw / 2 + 6, tx + tw / 2 - 3]) {
        tent += PS(rect(x, eave + 24, 6, HZ - eave - 24), '#5e4330', 2260, .3);
        for (let y = eave + 34, q = 0; y < HZ - 4; y += 11, q++) tent += bloom(x + 3 + (q % 2 ? 3 : -3), y, 4.2, q % 3 === 1 ? 'y' : 'm', 7600 + Math.round(x) + q);
      }
      put('tent', tent, clipX([tx - .74 * tw - 64, peak - 50, 2 * (.74 * tw + 64), HZ + 18 - (peak - 50)]), { sh: SH.lay });
    }
    /* the entrance gate the ceremony passes under: pillars and an arch thick with marigolds, a bell and a kalash on the crown */
    {
      const gx = tx, gb = 620, gw = Math.min(Math.max(dw * 2.3, 210), tw * .8), gt = 386, ptw = 15;
      let g = '';
      const outer = archPts(gx, gt, gt + 72, gt + 72, gw + ptw + 10).slice(1, -1), inner = archPts(gx, gt + 22, gt + 74, gt + 74, gw - ptw - 10).slice(1, -1);
      for (const side of [-1, 1]) {
        const x = gx + side * gw / 2;
        g += PS(rect(x - ptw / 2, gt + 72, ptw, gb - gt - 72), '#ecdcb8', 0, 0) + PS(rect(x - ptw * .8, gb - 16, ptw * 1.6, 16), '#c9b083', 0, 0) + PS(rect(x - ptw * .75, gt + 68, ptw * 1.5, 9), '#c9b083', 0, 0);
        for (let y = gt + 86, q = 0; y < gb - 18; y += 9.5, q++) g += bloom(x + (q % 2 ? 3.5 : -3.5), y, 5, q % 3 === 1 ? 'y' : q % 5 === 4 ? 'r' : 'm', 7100 + q + (side > 0 ? 50 : 0));
      }
      g += PS(outer.concat(inner.slice().reverse()), '#9c3326', 7190, .4);
      resample(outer, 8.5, false).forEach((p, i) => { g += bloom(p[0], p[1], 5.8, i % 2 ? 'y' : 'm', 7200 + i); });
      resample(inner, 8, false).forEach((p, i) => { g += bloom(p[0], p[1], 4.6, i % 3 === 1 ? 'r' : 'w', 7300 + i); });
      resample(inner, 22, false).forEach((p, i) => { for (let q = 1; q <= 3 + (i % 2); q++) g += bloom(p[0], p[1] + q * 8, 3.4, q % 2 ? 'y' : 'r', 7350 + i * 5 + q); });
      const ap = inner.reduce((b, p) => p[1] < b[1] ? p : b), cp = outer.reduce((b, p) => p[1] < b[1] ? p : b);
      g += `<path d="M${f1(gx)} ${f1(ap[1])}v26" stroke="#7a5c2a" stroke-width="1.2"/>` + PS([[gx - 9, ap[1] + 42], [gx - 6, ap[1] + 31], [gx - 3, ap[1] + 26], [gx + 3, ap[1] + 26], [gx + 6, ap[1] + 31], [gx + 9, ap[1] + 42]], '#d9a441', 0, 0) + `<circle cx="${f1(gx)}" cy="${f1(ap[1] + 44)}" r="2.4" fill="#9a6116"/>`;
      g += kalash(gx, cp[1] + 3, 14);
      put('gate', g, clipX([gx - gw / 2 - 40, gt - 60, gw + 80, gb - gt + 66]), { sh: SH.lay });
    }
    /* the footpath with potted plants, kerb stones painted yellow and black, the road, and a red carpet strewn with petals */
    {
      let road = P(rect(X0 - 20, HZ - 2, XW + 40, 614 - HZ), '#d3c6a8', 2505, .6);
      for (let x = X0 - 20; x < X0 + XW + 20; x += 16) road += `<path d="M${f1(x)} ${HZ}V612" stroke="rgba(90,70,50,.18)" stroke-width="1"/>`;
      road += `<path d="M${X0 - 20} ${(HZ + 612) / 2}H${X0 + XW + 20}" stroke="rgba(90,70,50,.18)" stroke-width="1"/>`;
      for (let x = X0 - 20, i = 0; x < X0 + XW + 20; x += 18, i++) road += P(rect(x, 610, 18, 10), i % 2 ? '#2f2620' : '#e2a62f', 0, 0);
      road += P(rect(X0 - 20, 620, XW + 40, VH + 60 - 620), '#7d6f5f', 2504, 1.2);
      const rp = rngf(2520);
      for (let i = 0; i < 26; i++) { const x = X0 + rp() * XW, y = 630 + rp() * 150, w = 20 + rp() * 60; road += P([[x, y], [x + w, y + rp() * 6], [x + w * .9, y + 8 + rp() * 6], [x + w * .1, y + 9]], rp() < .5 ? '#86786a' : '#736657', 2530 + i, 1); }
      for (let x = 10, i = 0; x < VW; x += 70, i++) if (x > X0 - 40 && x < X0 + XW) road += P(rect(x, 703, 36, 5), '#efe2c4', 2510 + i, .4);
      road += P([[tx - dw * .38, HZ - 2], [tx + dw * .38, HZ - 2], [tx + dw * .66, VH + 60], [tx - dw * .66, VH + 60]], '#e2a62f', 2501, .6);
      road += P([[tx - dw * .32, HZ - 2], [tx + dw * .32, HZ - 2], [tx + dw * .58, VH + 60], [tx - dw * .58, VH + 60]], '#9c3326', 2502, .6);
      road += `<path d="M${f1(tx - dw * .27)} ${HZ}L${f1(tx - dw * .5)} ${VH + 60}M${f1(tx + dw * .27)} ${HZ}L${f1(tx + dw * .5)} ${VH + 60}" stroke="#f1c75c" stroke-width="1.2" stroke-dasharray="4 4"/>`;
      for (let i = 0; i < 70; i++) { const y = HZ + 6 + rp() * (VH - HZ), spread = dw * (.32 + (y - HZ) / (VH - HZ) * .4), x = tx + (rp() - .5) * spread * 2.4; road += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(2 + rp() * 2)}" ry="${f1(1.2 + rp())}" transform="rotate(${f1(rp() * 180)} ${f1(x)} ${f1(y)})" fill="${['#c04e37', '#e8a73a', '#f3e7cc', '#d9897a'][i % 4]}"/>`; }
      /* terracotta pots along the footpath */
      for (let x = X0 + 14, i = 0; x < X0 + XW; x += 64 + cell(44, i) * 20, i++) {
        if (Math.abs(x - tx) < dw * .9) continue;
        const y = 606;
        road += PS([[x - 10, y - 16], [x + 10, y - 16], [x + 7, y], [x - 7, y]], '#b5653a', 2600 + i, .3) + P(rect(x - 11, y - 19, 22, 4), '#9a4f2a', 0, 0);
        for (let q = 0; q < 5; q++) road += leaf(x, y - 18, -Math.PI / 2 + (q - 2) * .55, 16 + cell(45, i + q) * 6, 6, q % 2 ? '#4d7a62' : '#3c6b5f', 2650 + i * 7 + q, false);
        road += bloom(x - 4, y - 30, 4.4, i % 2 ? 'm' : 'r', 2700 + i) + bloom(x + 5, y - 27, 3.6, 'y', 2750 + i);
      }
      put('road', road, [X0, HZ - 30, XW, VH + 110 - HZ], { sh: SH.lay });
    }
    /* the flower-decked car: body and wheels are cut apart so the wheels can turn */
    {
      const cx = VW / 2 + 10, x0 = cx - 150, y = 672, ck = clamp(VW / 720, 1, 1.35);
      const T = `transform="translate(${cx} ${y + 24}) scale(${ck.toFixed(3)}) translate(${-cx} ${-(y + 24)})"`;
      let car = `<ellipse cx="${cx}" cy="${y + 23}" rx="150" ry="8" fill="rgba(25,12,4,.3)"/>`;
      car += P([[x0 + 8, y + 6], [x0 + 2, y - 14], [x0 + 6, y - 40], [x0 + 22, y - 52], [x0 + 92, y - 58], [x0 + 112, y - 100], [x0 + 128, y - 112], [x0 + 200, y - 112], [x0 + 216, y - 104], [x0 + 240, y - 60], [x0 + 284, y - 52], [x0 + 298, y - 38], [x0 + 300, y - 12], [x0 + 294, y + 6]], '#f4ecdb', 2701, .8);
      car += P([[x0 + 4, y - 16], [x0 + 298, y - 16], [x0 + 298, y - 9], [x0 + 6, y - 9]], '#d8c9a8', 2702, .4);
      car += P([[x0 + 104, y - 62], [x0 + 120, y - 98], [x0 + 132, y - 106], [x0 + 196, y - 106], [x0 + 210, y - 99], [x0 + 230, y - 62]], '#86aba1', 2703, .5);
      car += P([[x0 + 162, y - 106], [x0 + 170, y - 106], [x0 + 170, y - 62], [x0 + 162, y - 62]], '#f4ecdb', 0, 0);
      car += `<path d="M${x0 + 108} ${y - 58}V${y - 4}M${x0 + 166} ${y - 60}V${y - 4}M${x0 + 234} ${y - 58}V${y - 4}" stroke="#c4b08c" stroke-width="1.4"/>`;
      car += P([[x0 + 140, y - 46], [x0 + 154, y - 46], [x0 + 154, y - 42], [x0 + 140, y - 42]], '#a8916a', 0, 0) + P([[x0 + 198, y - 46], [x0 + 212, y - 46], [x0 + 212, y - 42], [x0 + 198, y - 42]], '#a8916a', 0, 0);
      car += P([[x0 + 284, y - 4], [x0 + 306, y - 4], [x0 + 306, y + 5], [x0 + 286, y + 5]], '#8f7f6a', 2704, .3) + P([[x0 - 6, y - 4], [x0 + 16, y - 4], [x0 + 14, y + 5], [x0 - 6, y + 5]], '#8f7f6a', 2705, .3);
      car += P(circle(x0 + 293, y - 34, 6, 14), '#f1c75c', 0, 0) + P([[x0 + 3, y - 40], [x0 + 9, y - 40], [x0 + 9, y - 28], [x0 + 3, y - 28]], '#a8392a', 0, 0);
      for (const wx of [x0 + 62, x0 + 238]) { const arch = [[wx - 31, y + 6]]; for (let a = 0; a <= 16; a++) { const t = Math.PI + a / 16 * Math.PI; arch.push([wx + Math.cos(t) * 31, y + 2 + Math.sin(t) * 31]); } arch.push([wx + 31, y + 6]); car += P(arch, '#3a2a20', 2710 + wx, .4); }
      const along = (pts, gap, r, types, seed) => resample(pts, gap, false).map((q, i) => flower(q[0], q[1], r, types[i % types.length], seed + i)).join('');
      for (const sx2 of [x0 + 128, x0 + 144, x0 + 186, x0 + 200]) car += along([[sx2, y - 108], [sx2 + (sx2 < x0 + 166 ? -2 : 2), y - 64]], 10, 5, ['m', 'w'], 2800 + sx2);
      car += along([[x0 + 112, y - 102], [x0 + 130, y - 115], [x0 + 200, y - 115], [x0 + 218, y - 106]], 11, 7, ['r', 'w'], 2850);
      car += along(qbez([x0 + 240, y - 60], [x0 + 268, y - 34], [x0 + 296, y - 46], 20), 11, 7, ['r', 'm'], 2880);
      car += along(qbez([x0 + 18, y - 52], [x0 + 55, y - 38], [x0 + 92, y - 58], 20), 12, 6.5, ['m', 'r'], 2900);
      car += leaf(x0 + 262, y - 58, -2.6, 22, 9, '#3c6b5f', 2920) + leaf(x0 + 262, y - 58, -.5, 22, 9, '#4d7a62', 2921) + flower(x0 + 262, y - 60, 15, 'r', 2922);
      const cy0 = y + 24 - 152 * ck, bodyBox = [cx - 164 * ck, cy0, 328 * ck, 162 * ck];
      const parts = { body: null, wheels: [], rpx: 24 * ck * k };
      jobs.push(bake({ markup: `<g ${T}>${car}</g>`, box: bodyBox, k, sh: SH.lay, idle: true }).then(cv => { cv.classList.add('spin'); parts.body = mount(JL.car, cv, ox + bodyBox[0] * k - cv._pad, bodyBox[1] * k - cv._pad, 'body', 1); }));
      for (const wx of [x0 + 62, x0 + 238]) {
        let w = P(circle(wx, y, 24, 30), '#2a1d16', 2950 + wx, .4) + P(circle(wx, y, 13, 22), '#e9dcc0', 2951 + wx, .3);
        for (let q = 0; q < 5; q++) { const a = q / 5 * Math.PI * 2; w += `<path d="M${wx} ${y}L${(wx + Math.cos(a) * 12).toFixed(1)} ${(y + Math.sin(a) * 12).toFixed(1)}" stroke="#8f7f6a" stroke-width="2.6"/>`; }
        w += `<circle cx="${wx}" cy="${y}" r="3.4" fill="#5e4330"/>`;
        const WX = cx + (wx - cx) * ck, WY = y + 24 - 24 * ck, hb = 26 * ck, box = [WX - hb, WY - hb, 2 * hb, 2 * hb];
        const key = 'w' + (wx > cx ? 1 : 0);
        jobs.push(bake({ markup: `<g ${T}>${w}</g>`, box, k, idle: true }).then(cv => { cv.classList.add('spin'); parts.wheels.push(mount(JL.car, cv, ox + box[0] * k, box[1] * k, key, 2)); }));
      }
      CAR = parts;
    }
    /* paper flower clusters framing the two front corners, with grass and fern fronds at the foot */
    for (const [id, specs] of [['frontDay', [[at(.03), VH - 10, 120, 2981], [at(.97), VH - 20, 110, 2991]]], ['frontNight', [[at(.03), VH - 30, 130, 1501], [at(.97), VH - 10, 120, 1511]]]]) {
      const night = id === 'frontNight';
      specs.forEach(([cx, cy, Rr, seed], i) => {
        let m = '';
        const side = i ? -1 : 1;
        for (let q = 0; q < 7; q++) m += leaf(cx + side * (q * 6 - 10), cy + 30, -Math.PI / 2 + side * (.25 + q * .16), Rr * (.9 + cell(seed, q) * .5), Rr * .22, night ? ['#0e1f1b', '#132a25', '#183330'][q % 3] : ['#2f5a55', '#3c6b5f', '#4d7a62'][q % 3], seed + 40 + q, true);
        m += cluster(cx, cy, Rr, seed);
        if (night) for (let q = 0; q < 2; q++) { const dx = cx + side * (Rr * .7 + q * 26), dy = VH - 22 - q * 6; m += `<circle cx="${f1(dx)}" cy="${f1(dy - 8)}" r="16" fill="url(#glow)"/>` + P([[dx - 9, dy - 4], [dx + 9, dy - 4], [dx + 5, dy + 3], [dx - 5, dy + 3]], '#a0522d', 0, 0) + P([[dx, dy - 17], [dx + 3, dy - 9], [dx, dy - 5], [dx - 3, dy - 9]], '#ffd98a', 0, 0); }
        const fb = clipX([cx - Rr * 1.9, cy - Rr * 1.9, Rr * 3.8, Rr * 3.8]);
        put(id, m, [fb[0], fb[1], fb[2], Math.min(fb[3], VH + 24 - fb[1])], { sh: SH.lay }, 'c' + i);
      });
    }
    /* overhead: swags of marigold garland (lari) along the top, and a string of jhandiyan below them whose flags swing */
    {
      let swag = '';
      const span = 176;
      for (let x = Math.floor((X0 - span) / span) * span, j = 0; x < X0 + XW + span; x += span, j++) {
        const pts = qbez([x, -8], [x + span / 2, 66], [x + span, -8], 30);
        resample(pts, 6.6, false).forEach((p, i) => { if (p[0] > X0 - 20 && p[0] < X0 + XW + 20) swag += bloom(p[0], p[1], 5.4, i % 4 === 2 ? 'y' : i % 7 === 5 ? 'w' : 'm', 7800 + j * 60 + i); });
        const jx = x + span;
        if (jx > X0 - 20 && jx < X0 + XW + 20) {
          for (let q = 1; q <= 6; q++) swag += bloom(jx, q * 9.5, 4.4, q % 2 ? 'r' : 'y', 7900 + j * 10 + q);
          swag += `<path d="M${f1(jx)} 62v8" stroke="#e2a62f" stroke-width="1.2"/>` + P([[jx - 4, 70], [jx + 4, 70], [jx + 2, 84], [jx - 2, 84]], '#e2a62f', 0, 0) + `<circle cx="${f1(jx)}" cy="69" r="3" fill="#9c3326"/>`;
        }
      }
      put('bunt', swag, [X0, -24, XW, 120], { sh: SH.flag }, 'swag', 3);
      const cols = ['#9c3326', '#e2a62f', '#3f716b', '#f3e7cc', '#c1622d', '#d9897a', '#4d7a62', '#cf8a21'], flags = [], strings = [];
      for (const [y0, sag, size, seed] of [[96, 46, 27, 3]]) {
        const pts = qbez([-60, y0], [VW / 2, y0 + sag * 2], [VW + 60, y0], 80);
        strings.push(pts.filter(p => p[0] > X0 - 90 && p[0] < X0 + XW + 90));
        resample(pts, size * 1.1, false).forEach((q, i) => {
          if (q[0] < X0 - 24 || q[0] > X0 + XW + 24) return;
          flags.push({ hx: q[0], hy: q[1], size, color: cols[(i * 3 + seed) % cols.length], seed: seed * 50 + i, rest: (cell(seed, i) - .5) * .3, ph: cell(seed + 5, i) * 6.28, w: 2 + cell(seed + 9, i) * 1.4 });
        });
      }
      const CW = 46, CH = 58, COLS = 12, rows = Math.max(1, Math.ceil(flags.length / COLS));
      let m = '';
      flags.forEach((f, i) => {
        f.col = i % COLS; f.row = Math.floor(i / COLS);
        const cx = f.col * CW + CW / 2, cy = f.row * CH + 8, s = f.size;
        m += P([[cx - s * .5, cy], [cx + s * .5, cy], [cx, cy + s * 1.05]], f.color, f.seed, .5) + `<path d="M${f1(cx - s * .5)} ${cy + 3}H${f1(cx + s * .5)}" stroke="rgba(255,240,210,.55)" stroke-width="1.2"/>` + P(circle(cx, cy + s * .36, s * .12, 10), f.color === '#f3e7cc' ? '#9c3326' : '#f3e7cc', 0, 0);
      });
      const bb = [X0, -20, XW, 300];
      jobs.push(bake({ markup: m, box: [0, 0, COLS * CW, rows * CH], k, sh: SH.flag, pad: 6, idle: true }).then(sheet => {
        let d = DPR;
        if (XW * k * 300 * k * d * d > MAXPX) d = Math.sqrt(MAXPX / (XW * k * 300 * k));
        const cv = mkCanvas(XW * k * d, 300 * k * d);
        cv.style.width = (XW * k).toFixed(2) + 'px';
        cv.style.height = (300 * k).toFixed(2) + 'px';
        mount(JL.bunt, cv, ox + bb[0] * k, bb[1] * k);
        BUNT = { cv, c: cv.getContext('2d'), sheet, flags, strings, s: k * d, bx: bb[0], by: bb[1], ss: sheet._s, sp: sheet._pad * sheet._d, CW, CH };
        drawBunt(0);
      }));
    }

    /* --- the reception: a moonlit palace with a great iwan, arcaded wings, minarets and curtains of fairy lights in a cypress garden --- */
    {
      const pw = Math.min(VW * .64, 620), cxp = VW / 2, base = HZ, B = '#e4d3ac', B2 = '#d3c097', B3 = '#c2ac80', GOLD = '#c99a3c', LIT = '#f6c15c';
      const lw = pw * .31, cw2 = pw * .38, wingH = 128, cenH = 194;
      let pal = '', lit = '';
      /* the garden behind: cypress rows, some wrapped in lights, and palms */
      let gard = '';
      for (let x = X0 - 30, i = 0; x < X0 + XW + 40; x += 28 + cell(3, i) * 18, i++) {
        if (x > cxp - pw / 2 - 18 && x < cxp + pw / 2 + 18) continue;
        gard += cypress(x, HZ + 2, 118 + cell(5, i) * 120, 25 + cell(6, i) * 14, 1200 + i, i % 2 ? '#14322e' : '#1a3f39', '#24514a', i % 3 === 0);
      }
      for (const fx of [.06, .94]) gard += palm(at(fx), HZ + 4, 150, 1290 + Math.round(fx * 10), '#0f1d19', ['#132620', '#1a332c', '#22403a']);
      put('garden', gard, [X0, HZ - 290, XW, 300], { sh: SH.lay });
      /* the great dome behind the iwan */
      const R = cw2 * .3, dome = onionPts(cxp, base - cenH - 22, R);
      pal += PS(rect(cxp - R * .92, base - cenH - 26, R * 1.84, 30), B2, 0, 0);
      pal += PS(dome.pts, '#ecdcb6', 1351, .4) + P(dome.left.slice(2, 14).map(p => [p[0] + R * .22, p[1] + 2]).concat(dome.left.slice(2, 14).reverse().map(p => [p[0] + R * .42, p[1] + 2])), '#f6ead0', 0, 0);
      pal += `<path d="M${f1(cxp)} ${f1(base - cenH - 22 - R * 1.78)}v${f1(-R * .4)}" stroke="${GOLD}" stroke-width="2"/>` + P(circle(cxp, base - cenH - 22 - R * 2.24, 3.4, 12), GOLD, 0, 0) + P([[cxp - 1, base - cenH - 22 - R * 2.24 - 10], [cxp + 6, base - cenH - 22 - R * 2.24 - 6], [cxp - 1, base - cenH - 22 - R * 2.24 - 2]], GOLD, 0, 0);
      for (const p of resample(dome.pts, 11, false)) lit += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="5" fill="rgba(255,214,140,.25)"/><circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="1.8" fill="#ffe7b0"/>`;
      /* the wings: two storeys of cusped arches, lit from inside, a parapet of kanguras, chhatris and a minaret at each end */
      for (const side of [-1, 1]) {
        const x0 = side < 0 ? cxp - cw2 / 2 - lw : cxp + cw2 / 2, top = base - wingH, n = 4, aw = lw / n;
        pal += PS(rect(x0, top, lw, wingH), B2, 0, 0);
        pal += P(rect(x0, top + 58, lw, 6), GOLD, 0, 0) + P(rect(x0, base - 8, lw, 8), B3, 0, 0);
        for (let i = 0; i < n; i++) {
          const ax = x0 + aw * (i + .5);
          pal += P(archPts(ax, top + 70, top + 70 + aw * .28, base - 8, aw * .64, { kind: 'cusp', n: 3, d: aw * .05 }), LIT, 0, 0) + `<ellipse cx="${f1(ax)}" cy="${base - 26}" rx="${f1(aw * .32)}" ry="30" fill="url(#glow)"/>`;
          pal += `<path d="${toD(archPts(ax, top + 66, top + 66 + aw * .3, base - 8, aw * .76, { kind: 'cusp', n: 3, d: aw * .05 }))}" fill="none" stroke="${GOLD}" stroke-width="1.4"/>`;
          const wtop = top + 14, wbot = top + 50;
          pal += P(archPts(ax, wtop, wtop + aw * .22, wbot, aw * .5), '#3a2a1a', 0, 0);
          for (let jx = -2; jx <= 2; jx++) for (let jy = 0; jy < 4; jy++) { const px = ax + jx * aw * .09, py = wtop + 12 + jy * 6.5; if (Math.abs(px - ax) < aw * .2) pal += `<circle cx="${f1(px)}" cy="${f1(py)}" r="1.1" fill="#f6c15c"/>`; }
          if (i < n - 1) pal += `<rect x="${f1(x0 + aw * (i + 1) - 1.5)}" y="${top + 64}" width="3" height="${wingH - 72}" fill="${B3}"/>`;
        }
        pal += P(rect(x0 - 3, top - 5, lw + 6, 7), B3, 0, 0);
        for (let x = x0, q = 0; x < x0 + lw - 4; x += 10, q++) pal += P([[x, top - 4], [x, top - 9], [x + 5, top - 15], [x + 10, top - 9], [x + 10, top - 4]], B2, 0, 0);
        pal += chhatri(x0 + lw / 2, top - 6, 15, B, GOLD);
        const mx = side < 0 ? x0 - 7 : x0 + lw + 7;
        pal += minaret(mx, base, 200, 13, B, GOLD, true);
        for (let y = base - 10; y > base - 196; y -= 12) lit += `<circle cx="${f1(mx)}" cy="${f1(y)}" r="4.5" fill="rgba(255,214,140,.22)"/><circle cx="${f1(mx)}" cy="${f1(y)}" r="1.5" fill="#ffe7b0"/>`;
        /* a curtain of fairy lights over the wing */
        for (let x = x0 + 5, c3 = 0; x < x0 + lw - 2; x += 8, c3++) for (let y = top + 3 + (c3 % 2) * 3.5; y < base - 10; y += 7.5) lit += `<circle cx="${f1(x)}" cy="${f1(y)}" r="3" fill="rgba(255,214,140,.2)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="1.05" fill="#fff0c8"/>`;
      }
      /* the centre: a framed pishtaq with the great cusped iwan, glowing within, spandrels and a kangura crown */
      const c0 = cxp - cw2 / 2, ctop = base - cenH;
      pal += PS(rect(c0, ctop, cw2, cenH), B, 0, 0, 2.5, 3.5);
      pal += P(rect(c0 + cw2 * .1, ctop + 20, cw2 * .8, cenH - 20), B2, 0, 0) + `<rect x="${f1(c0 + cw2 * .1 + 4)}" y="${ctop + 24}" width="${f1(cw2 * .8 - 8)}" height="${cenH - 24}" fill="none" stroke="${GOLD}" stroke-width="1.6"/>`;
      const iw = archPts(cxp, ctop + 46, ctop + 46 + cw2 * .3, base, cw2 * .52, { kind: 'cusp', n: 7, d: cw2 * .018 });
      pal += P(iw, '#f2b54a', 0, 0) + `<ellipse cx="${f1(cxp)}" cy="${base - 60}" rx="${f1(cw2 * .3)}" ry="96" fill="url(#glow)"/>`;
      pal += P(archPts(cxp, base - 96, base - 80, base, cw2 * .2), '#a8562a', 0, 0) + P(archPts(cxp, base - 90, base - 76, base, cw2 * .16), '#ffd98a', 0, 0);
      pal += `<path d="M${f1(cxp)} ${ctop + 52}v34" stroke="#7a5c2a" stroke-width="1.2"/>` + P([[cxp - 13, ctop + 86], [cxp + 13, ctop + 86], [cxp + 8, ctop + 100], [cxp - 8, ctop + 100]], GOLD, 0, 0);
      for (let q = -2; q <= 2; q++) pal += `<circle cx="${f1(cxp + q * 6)}" cy="${ctop + 104}" r="2" fill="#fff0c8"/>`;
      pal += `<path d="${toD(archPts(cxp, ctop + 40, ctop + 40 + cw2 * .32, base, cw2 * .6, { kind: 'cusp', n: 7, d: cw2 * .018 }))}" fill="none" stroke="${GOLD}" stroke-width="2"/>`;
      for (const sx of [-1, 1]) pal += P(star(cxp + sx * cw2 * .3, ctop + 44, 7, 8, .45), GOLD, 0, 0) + `<circle cx="${f1(cxp + sx * cw2 * .3)}" cy="${ctop + 44}" r="2.4" fill="${B}"/>`;
      pal += P(rect(c0 - 3, ctop - 6, cw2 + 6, 8), B3, 0, 0);
      for (let x = c0, q = 0; x < c0 + cw2 - 4; x += 10, q++) pal += P([[x, ctop - 5], [x, ctop - 10], [x + 5, ctop - 17], [x + 10, ctop - 10], [x + 10, ctop - 5]], B, 0, 0);
      for (const sx of [-1, 1]) pal += chhatri(cxp + sx * (cw2 / 2 - 10), ctop - 7, 13, B, GOLD);
      for (const p of resample([[c0, ctop - 2], [c0 + cw2, ctop - 2]], 9, false)) lit += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="4" fill="rgba(255,214,140,.25)"/><circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="1.5" fill="#ffe7b0"/>`;
      for (const p of resample(iw.slice(1, -1), 9, false)) lit += `<circle cx="${f1(p[0])}" cy="${f1(p[1] - 6)}" r="4" fill="rgba(255,214,140,.25)"/><circle cx="${f1(p[0])}" cy="${f1(p[1] - 6)}" r="1.5" fill="#ffe7b0"/>`;
      pal += P([[cxp - pw / 2 - 26, HZ - 12], [cxp + pw / 2 + 26, HZ - 12], [cxp + pw / 2 + 32, HZ + 4], [cxp - pw / 2 - 32, HZ + 4]], '#a8916a', 1330, .6);
      for (let x = cxp - pw / 2 - 22; x < cxp + pw / 2 + 22; x += 14) pal += `<path d="M${f1(x)} ${HZ - 12}v16" stroke="rgba(60,40,20,.25)" stroke-width="1"/>`;
      const pbox = [cxp - pw / 2 - 40, HZ - 330, pw + 80, 342];
      put('palace', pal, clipX(pbox), { sh: SH.lay });
      put('palace', lit, clipX(pbox), { tex: false, cls: 'pulse anim' }, 'lit', 2);

      /* overhead string lights and three hanging fanoos lanterns */
      let wires = '', glows = '';
      for (const [y0, sag] of [[24, 150], [118, 110]]) {
        const pts = qbez([-60, y0], [VW / 2, y0 + sag * 2], [VW + 60, y0], 60);
        wires += `<path d="${openD(pts)}" fill="none" stroke="#0c1120" stroke-width="1.6"/>`;
        for (const p of resample(pts, 30, false)) {
          if (p[0] < X0 - 20 || p[0] > X0 + XW + 20) continue;
          glows += `<circle cx="${f1(p[0])}" cy="${f1(p[1] + 7)}" r="18" fill="url(#glow)"/>`;
          wires += `<path d="M${f1(p[0])} ${f1(p[1])}v3" stroke="#0c1120" stroke-width="1.4"/><circle cx="${f1(p[0])}" cy="${f1(p[1] + 7)}" r="4.2" fill="#ffe2a0"/>`;
        }
      }
      for (const [fx, len, s] of [[.12, 120, 1], [.3, 70, .8], [.7, 84, .85], [.9, 132, 1.05]]) {
        const x = at(fx), y = len, w = 15 * s, h = 30 * s, col = ['#9c3326', '#3f716b', '#e2a62f'][Math.round(fx * 10) % 3];
        wires += `<path d="M${f1(x)} -10V${f1(y)}" stroke="#0c1120" stroke-width="1.2"/>`;
        wires += P([[x - w * .4, y], [x + w * .4, y], [x + w * .2, y - 5 * s]].map(p => [p[0], p[1]]), '#3a2e24', 0, 0);
        wires += P([[x - w * .55, y], [x + w * .55, y], [x + w * .8, y + h * .35], [x + w * .55, y + h * .8], [x - w * .55, y + h * .8], [x - w * .8, y + h * .35]], '#ffd98a', 0, 0);
        for (const dx of [-.42, 0, .42]) wires += P([[x + dx * w - w * .12, y + 3], [x + dx * w + w * .12, y + 3], [x + dx * w + w * .14, y + h * .74], [x + dx * w - w * .14, y + h * .74]], col, 0, 0);
        wires += `<path d="M${f1(x - w * .55)} ${f1(y)}L${f1(x - w * .8)} ${f1(y + h * .35)}L${f1(x - w * .55)} ${f1(y + h * .8)}H${f1(x + w * .55)}L${f1(x + w * .8)} ${f1(y + h * .35)}L${f1(x + w * .55)} ${f1(y)}Z" fill="none" stroke="#3a2e24" stroke-width="1.4"/>`;
        wires += P([[x - w * .5, y + h * .8], [x + w * .5, y + h * .8], [x, y + h * 1.05]], '#3a2e24', 0, 0) + `<path d="M${f1(x)} ${f1(y + h * 1.05)}v${f1(10 * s)}" stroke="${col}" stroke-width="2"/>`;
        glows += `<circle cx="${f1(x)}" cy="${f1(y + h * .4)}" r="${f1(46 * s)}" fill="url(#glow)"/>`;
      }
      jobs.push(bake({ markup: glows, box: [X0, -10, XW, 300], k, tex: false, idle: true }).then(cv => { cv.classList.add('pulse', 'anim'); mount(JL.lights, cv, ox + X0 * k, -10 * k, 'glow', 1); }));
      put('lights', wires, [X0, -10, XW, 300], {}, 'wire', 2);

      /* the walk and the water channel, with reflections, a fountain, diyas on the edges and Mughal lamp posts */
      const persp = y => clamp((y - HZ) / (VH - HZ), 0, 1.2);
      const edge = (y, a, b) => { const t = persp(y); return VW / 2 + (a + (b - a) * t) * VW; };
      let pth = P([[edge(HZ, -.1, -.33), HZ + 6], [edge(HZ, .1, .33), HZ + 6], [edge(VH + 80, .1, .33), VH + 80], [edge(VH + 80, -.1, -.33), VH + 80]], '#b49a70', 1401, 1);
      for (let i = 1; i < 12; i++) { const y = HZ + 6 + (VH + 74 - HZ) * (i / 12) ** 1.5; pth += `<path d="M${f1(edge(y, -.1, -.33))} ${f1(y)}H${f1(edge(y, .1, .33))}" stroke="rgba(70,50,30,.28)" stroke-width="1"/>`; }
      pth += P([[edge(HZ, -.055, -.2), HZ + 12], [edge(HZ, .055, .2), HZ + 12], [edge(VH + 80, .055, .2), VH + 80], [edge(VH + 80, -.055, -.2), VH + 80]], '#1d3a52', 1402, 1);
      pth += P([[edge(HZ, -.045, -.17), HZ + 16], [edge(HZ, .045, .17), HZ + 16], [edge(VH + 80, .045, .17), VH + 80], [edge(VH + 80, -.045, -.17), VH + 80]], '#22445e', 1403, .8);
      const rr = rngf(1450);
      for (let i = 0; i < 26; i++) { const y = HZ + 20 + rr() * (VH - HZ - 20), half = edge(y, .045, .17) - VW / 2, x = VW / 2 + (rr() - .5) * half * 1.5, w = 2 + persp(y) * 7, h = 6 + persp(y) * 22; pth += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(w)}" ry="${f1(h * .18)}" fill="${rr() < .7 ? 'rgba(246,193,92,.55)' : 'rgba(230,240,255,.35)'}"/>`; }
      {
        const fy = HZ + (VH - HZ) * .55, s = .5 + persp(fy) * .7, fx = VW / 2;
        pth += `<ellipse cx="${f1(fx)}" cy="${f1(fy + 4 * s)}" rx="${f1(52 * s)}" ry="${f1(12 * s)}" fill="#a8916a"/><ellipse cx="${f1(fx)}" cy="${f1(fy + 2 * s)}" rx="${f1(45 * s)}" ry="${f1(8.5 * s)}" fill="#2b5470"/>`;
        pth += P(rect(fx - 6 * s, fy - 30 * s, 12 * s, 32 * s), '#c9b083', 0, 0) + `<ellipse cx="${f1(fx)}" cy="${f1(fy - 30 * s)}" rx="${f1(20 * s)}" ry="${f1(5 * s)}" fill="#c9b083"/>`;
        for (let q = -3; q <= 3; q++) pth += `<path d="M${f1(fx)} ${f1(fy - 34 * s)}q${f1(q * 10 * s)} ${f1(-34 * s)} ${f1(q * 17 * s)} ${f1(30 * s)}" fill="none" stroke="rgba(214,236,242,.85)" stroke-width="${f1(1.6 * s)}"/>`;
        pth += `<path d="M${f1(fx)} ${f1(fy - 34 * s)}v${f1(-38 * s)}" stroke="rgba(235,248,250,.9)" stroke-width="${f1(2.4 * s)}"/>`;
        for (let q = 0; q < 16; q++) pth += `<circle cx="${f1(fx + (rr() - .5) * 60 * s)}" cy="${f1(fy - 4 * s - rr() * 50 * s)}" r="${f1(.9 + rr() * .9)}" fill="rgba(235,248,250,.85)"/>`;
      }
      for (let i = 0; i < 9; i++) for (const sx of [-1, 1]) {
        const y = HZ + 16 + (VH - HZ) * (i / 8.4) ** 1.4, s = .35 + persp(y) * .85, x = sx > 0 ? edge(y, .058, .21) : edge(y, -.058, -.21);
        pth += `<circle cx="${f1(x)}" cy="${f1(y - 7 * s)}" r="${f1(12 * s)}" fill="url(#glow)"/>` + P([[x - 7 * s, y - 3 * s], [x + 7 * s, y - 3 * s], [x + 4 * s, y + 2 * s], [x - 4 * s, y + 2 * s]], '#a0522d', 0, 0) + P([[x, y - 13 * s], [x + 2.4 * s, y - 7 * s], [x, y - 3.4 * s], [x - 2.4 * s, y - 7 * s]], '#ffd98a', 0, 0);
      }
      for (const yy of [HZ + 40, HZ + 110, VH - 10]) for (const sx of [-1, 1]) {
        const s = .45 + persp(yy) * .75, x = sx > 0 ? edge(yy, .12, .4) : edge(yy, -.12, -.4), top = yy - 120 * s;
        pth += `<circle cx="${f1(x)}" cy="${f1(top + 10 * s)}" r="${f1(34 * s)}" fill="url(#glow)"/>` + P(rect(x - 2.4 * s, top + 22 * s, 4.8 * s, 98 * s), '#2a2420', 0, 0) + P(rect(x - 7 * s, yy - 6 * s, 14 * s, 6 * s), '#2a2420', 0, 0);
        pth += P([[x - 9 * s, top + 4 * s], [x + 9 * s, top + 4 * s], [x + 6 * s, top + 22 * s], [x - 6 * s, top + 22 * s]], '#ffd98a', 0, 0) + `<path d="M${f1(x - 9 * s)} ${f1(top + 4 * s)}H${f1(x + 9 * s)}L${f1(x + 6 * s)} ${f1(top + 22 * s)}H${f1(x - 6 * s)}ZM${f1(x)} ${f1(top + 4 * s)}V${f1(top + 22 * s)}" fill="none" stroke="#2a2420" stroke-width="${f1(1.6 * s)}"/>` + onion(x, top + 4 * s, 7 * s, '#2a2420', '#2a2420');
      }
      put('path', pth, clipX([VW * .1, HZ - 130, VW * .8, VH + 80 - HZ + 130]), { sh: SH.lay });
    }
    /* fireworks: each burst is one cut, launched and opened on the compositor */
    const made = [];
    {
      const cols = [['#e8b25a', '#efe2c4'], ['#c04e37', '#e8b25a'], ['#efe2c4', '#7fb3a8']];
      [[.2, 235, 80], [.58, 170, 62], [.86, 290, 72]].forEach(([fx, fy, Rr], b) => {
        let g = '';
        const [c1, c2] = cols[b], X = at(fx);
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * Math.PI * 2 + b, ri = Rr * .22, ro = Rr * (i % 2 ? .78 : 1), w = Rr * .05, mid = (ri + ro) / 2;
          const pts = [[Math.cos(a) * ri, Math.sin(a) * ri], [Math.cos(a) * mid - Math.sin(a) * w, Math.sin(a) * mid + Math.cos(a) * w], [Math.cos(a) * ro, Math.sin(a) * ro], [Math.cos(a) * mid + Math.sin(a) * w, Math.sin(a) * mid - Math.cos(a) * w]];
          g += P(pts.map(p => [p[0] + X, p[1] + fy]), i % 2 ? c2 : c1, 0, 0) + `<circle cx="${(X + Math.cos(a) * (ro + Rr * .1)).toFixed(1)}" cy="${(fy + Math.sin(a) * (ro + Rr * .1)).toFixed(1)}" r="${(Rr * .035).toFixed(1)}" fill="${c1}"/>`;
        }
        const box = [X - Rr * 1.25, fy - Rr * 1.25, Rr * 2.5, Rr * 2.5];
        jobs.push(bake({ markup: g, box, k, idle: true }).then(cv => {
          const el = document.createElement('div'), burstEl = document.createElement('div'), trail = document.createElement('i');
          el.className = 'fwb';
          el.style.cssText = `left:${(ox + X * k).toFixed(1)}px;top:${(fy * k).toFixed(1)}px;--cy:3.6s;--dl:${(-b * 1.25).toFixed(2)}s;--rise:${((HZ - 60 - fy) * k).toFixed(0)}px;--h:${(70 * k).toFixed(0)}px`;
          burstEl.className = 'burst anim';
          trail.className = 'trail anim';
          cv.classList.add('paper');
          cv.style.left = (-(Rr * 1.25) * k).toFixed(1) + 'px';
          cv.style.top = (-(Rr * 1.25) * k).toFixed(1) + 'px';
          burstEl.append(cv);
          el.append(trail, burstEl);
          made.push(el);
        }));
      });
    }
    await Promise.all(jobs);
    JL.fw.textContent = '';
    JL.fw.append(...made);
    JL.kites.textContent = '';
    JL.kites.insertAdjacentHTML('beforeend', `<svg class="kstr" viewBox="${X0} 0 ${XW} ${VH + 60}" preserveAspectRatio="none" style="left:${(ox + X0 * k).toFixed(1)}px;width:${(XW * k).toFixed(1)}px;height:${((VH + 60) * k).toFixed(1)}px" aria-hidden="true">${kiteStrings}</svg>`);
    JL.kites.append(...kiteEls);
    buildBirds(sw, k);
    JS = { sw, sh, k };
  }
  function drawBunt(t) {
    const B = BUNT;
    if (!B) return;
    const { c, cv, s } = B;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(s, 0, 0, s, -B.bx * s, -B.by * s);
    c.lineWidth = 1.5;
    c.strokeStyle = '#5e4330';
    c.lineJoin = 'round';
    for (const pts of B.strings) { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); }
    const sx = B.ss, cw = B.CW * sx, ch = B.CH * sx;
    for (const f of B.flags) {
      const a = f.rest + Math.sin(t * f.w + f.ph) * .11 + Math.sin(t * 1.4 - f.hx * .013) * .08;
      const cs = Math.cos(a), sn = Math.sin(a);
      c.setTransform(cs, sn, -sn, cs, (f.hx - B.bx) * s, (f.hy - B.by) * s);
      c.drawImage(B.sheet, f.col * cw + B.sp, f.row * ch + B.sp, cw, ch, -B.CW / 2 * s, -8 * s, B.CW * s, B.CH * s);
    }
  }
  function buildBirds(sw, k) {
    const host = JL.birds;
    host.textContent = '';
    (anims.get(host) || []).forEach(a => a.cancel());
    const r = rngf(606), list = [];
    for (let i = 0; i < 3; i++) {
      const b = document.createElement('i');
      b.className = 'bird';
      b.innerHTML = '<svg viewBox="0 0 44 18" aria-hidden="true"><path class="anim" d="M1 9C8 2 15 2 22 10C29 2 36 2 43 9C36 6 29 7 22 14C15 7 8 6 1 9Z" fill="#3a2a20"/></svg>';
      b.style.top = ((110 + r() * 170) * k).toFixed(0) + 'px';
      host.append(b);
      if (reduced) { b.style.transform = `translateX(${(sw * (.2 + i * .25)).toFixed(0)}px)`; continue; }
      const s = (.55 + r() * .5).toFixed(2), dur = 24000 + r() * 12000;
      list.push(b.animate([
        { transform: `translate3d(-60px,0,0) scale(${s})` },
        { transform: `translate3d(${(sw * .5).toFixed(0)}px,${(-20 - r() * 30).toFixed(0)}px,0) scale(${s})` },
        { transform: `translate3d(${(sw + 60).toFixed(0)}px,10px,0) scale(${s})` },
      ], { duration: dur, delay: -r() * dur, iterations: Infinity }));
    }
    anims.set(host, list);
  }

  /* corner flower clusters on the date sheet and the footer garland, baked once to size */
  async function buildCorners() {
    await Promise.all($$('.corner').map(async el => {
      const size = el.clientWidth, k = size / 300, a = +el.dataset.at, box = [a - 182, a - 182, 364, 364];
      const cv = await bake({ markup: cluster(a, a, 130, +el.dataset.seed), box, k, sh: SH.corner, idle: true });
      mount(el, cv, box[0] * k - cv._pad, box[1] * k - cv._pad);
    }));
  }
  async function buildGarland() {
    const el = $('#garland'), VW = Math.max(320, el.clientWidth), VH = Math.max(100, el.clientHeight);
    const pts = qbez([-30, 6], [VW / 2, VH * .95], [VW + 30, 6], 80);
    let s = `<path d="${openD(pts)}" fill="none" stroke="#5e4330" stroke-width="1.6"/>`;
    resample(pts, 22, false).forEach((p, i) => { s += flower(p[0], p[1], 13, i % 4 === 2 ? 'w' : i % 2 ? 'y' : 'm', 3000 + i); });
    [.08, .3, .7, .92].forEach((fx, j) => { const x = VW * fx, y0 = nearestX(pts, x)[1]; for (let q = 1; q <= 3; q++) s += flower(x, y0 + q * 22, 10, q === 3 ? 'r' : 'm', 3100 + j * 10 + q); });
    const box = [-20, -20, VW + 40, VH + 60], cv = await bake({ markup: s, box, k: 1, sh: SH.corner, idle: true });
    mount(el, cv, box[0] - cv._pad, box[1] - cv._pad);
  }


  /* ---------- the scroll engine: positions are measured once, each frame reads scrollY and eases toward it ---------- */
  const M = {}, SM = { cam: { v: 0 }, car: { v: 0 }, dusk: { v: 0 } };
  const corners = $$('.corner').map(el => ({ el, dp: +el.dataset.depth }));
  const cue = $('.cue'), shadeEl = $('#openShade'), plate = $('#plate'), pDay = $('#pDay'), pNight = $('#pNight'), duskEl = $('#duskline');
  let first = true, jLive = false, wcT = 0, cBurst = false, nBurst = false;
  function measure() {
    const top = el => el.getBoundingClientRect().top + window.scrollY;
    M.vh = stage.clientHeight;
    M.oTop = top($('#open'));
    M.travel = Math.max(1, $('#open').offsetHeight - 2 * M.vh);
    M.dTop = top($('#date')); M.dH = $('#date').offsetHeight;
    M.jTop = top(journey); M.jH = journey.offsetHeight; M.jvh = jstage.clientHeight;
    const gB = $('#gapB');
    M.bTop = gB ? top(gB) : 1e9; M.bH = gB ? gB.offsetHeight : 1;
    M.plateH = plate.offsetHeight;
  }
  const ease = (o, target, dt, tau) => {
    if (first) { o.v = target; return false; }
    o.v += (target - o.v) * (1 - Math.exp(-dt / tau));
    if (Math.abs(target - o.v) < 2e-4) o.v = target;
    return o.v !== target;
  };
  function tunnelFx(Y, dt) {
    const tp = reduced ? 0 : clamp((Y - M.oTop) / M.travel);
    const co = sealed ? 0 : 1 - clamp((tp - .065) / .06);
    css(cue, 'opacity', co.toFixed(3));
    css(cue, 'visibility', co > 0 ? 'visible' : 'hidden');
    if (reduced) { if (first) renderCam(CEND); return false; }
    const q = clamp(tp / .86);
    const busy = ease(SM.cam, CEND * (1 - .76 * eIO(q) - .24 * eOut(q)), dt, .14);
    if (SM.cam.v !== SM.cam.drawn) {
      SM.cam.drawn = SM.cam.v;
      renderCam(SM.cam.v);
      css(tcard, 'willChange', 'transform');
      clearTimeout(wcT);
      wcT = setTimeout(() => css(tcard, 'willChange', 'auto'), 260);
    }
    css(shadeEl, 'opacity', (.62 * clamp((Y - M.oTop - M.travel) / M.vh)).toFixed(3));
    return busy;
  }
  function dateFx(Y) {
    if (reduced) return;
    const rel = clamp((Y + M.vh - M.dTop) / (M.dH + M.vh));
    for (const c of corners) css(c.el, 'transform', `translate3d(0,${((c.dp - .4) * 110 * (1 - 2 * rel)).toFixed(1)}px,0)`);
  }
  const carX = cp => -((1 - cp) ** 3) * .9 * (JS ? JS.sw : 0);
  function journeyFx(Y, dt, now) {
    const vh = M.jvh, e = clamp((Y - (M.jTop - vh)) / vh), jp = clamp((Y - M.jTop) / Math.max(1, M.jH - vh));
    let busy = ease(SM.dusk, MODE === 'night' ? 1 : MODE === 'day' ? 0 : clamp((Y - (M.bTop - .55 * vh)) / Math.max(1, M.bH - .45 * vh)), dt, .12);
    busy = ease(SM.car, reduced ? 1 : clamp((Y - (M.jTop - .75 * vh)) / (1.05 * vh)), dt, .1) || busy;
    const d = SM.dusk.v, cp = SM.car.v, k = JS ? JS.k : 1;
    const dy = id => reduced ? 0 : -(DEPTH[id] || 0) * jp * 46 * k;
    css(world, 'transform', reduced ? 'none' : `scale(${(1 + .045 * jp).toFixed(4)})`);
    const op = (id, v, lift = 0) => {
      css(JL[id], 'opacity', v.toFixed(3));
      css(JL[id], 'transform', `translate3d(0,${(dy(id) + lift).toFixed(1)}px,0)`);
    };
    op('skyDay', 1); op('cityDay', 1); op('farDay', 1); op('grassDay', 1);
    op('cityNight', clamp((d - .3) / .4));
    op('kites', 1 - clamp(d / .3));
    op('skyDusk', clamp((d - .05) / .35));
    op('skyNight', clamp((d - .4) / .35));
    op('farNight', clamp((d - .3) / .4));
    op('grassNight', clamp((d - .3) / .4));
    const night = clamp((d - .5) / .3);
    op('starsA', night); op('starsB', night);
    op('jflies', clamp((d - .75) / .2));
    op('birds', 1 - clamp(d / .3));
    op('fw', clamp((d - .8) / .1));
    JL.fw.classList.toggle('go', d > .8);
    op('sun', d < .5 ? 1 : 0, reduced ? 0 : eIn(clamp(d / .5)) * 560 * k);
    op('moon', clamp((d - .45) / .08), reduced ? 0 : (1 - eOut(clamp((d - .45) / .4))) * 480 * k);
    /* the day's pieces stand up as the page arrives and fold flat at sunset, front first; the night's pop up back first */
    DAY.forEach(([id, dp], j) => {
      const pop = reduced ? 0 : 84 * (1 - eOut(clamp((e - .02) / (.38 + dp * .3))));
      const fold = reduced ? 0 : 90 * eIn(clamp((d - (.28 + j * .035)) / .16));
      const rot = Math.max(pop, fold), x = id === 'car' ? carX(cp) : 0;
      css(JL[id], 'transform', `translate3d(${x.toFixed(1)}px,${dy(id).toFixed(1)}px,0) rotateX(${(rot * (UP[id] || 1)).toFixed(2)}deg)`);
      css(JL[id], 'opacity', reduced ? (1 - clamp((d - .3) / .2)).toFixed(3) : rot > 89 ? '0' : '1');
    });
    NIGHT.forEach((id, j) => {
      const q = clamp((d - (.58 + j * .05)) / .2), entry = MODE === 'night' ? 84 * (1 - eOut(clamp((e - .02) / (.38 + j * .07)))) : 0, rot = reduced ? 0 : Math.max(84 * (1 - eOut(q)), entry);
      css(JL[id], 'transform', `translate3d(0,${dy(id).toFixed(1)}px,0) rotateX(${(rot * (UP[id] || 1)).toFixed(2)}deg)`);
      css(JL[id], 'opacity', reduced ? clamp((d - .55) / .2).toFixed(3) : q > 0 ? '1' : '0');
    });
    /* the sign is lowered on its string, then turns over from the ceremony to the reception */
    const pq = reduced ? 1 : eOut(clamp((e - .15) / .6));
    css(plate, 'transform', `translate3d(0,${(-(1 - pq) * (M.plateH + 80)).toFixed(1)}px,0)`);
    if (reduced) {
      if (pDay) css(pDay, 'opacity', d < .45 ? '1' : '0');
      if (pNight) css(pNight, 'opacity', d < .45 ? '0' : '1');
    } else {
      const a = 180 * eIO(clamp((d - .3) / .28));
      if (pDay) css(pDay, 'transform', `rotateY(${a.toFixed(2)}deg)`);
      if (pNight) css(pNight, 'transform', `rotateY(${(a - 180).toFixed(2)}deg)`);
    }
    /* while the sun goes down, a slip says what comes next */
    if (duskEl) {
      const dq = clamp((d - .1) / .12) * (1 - clamp((d - .44) / .06));
      css(duskEl, 'opacity', dq.toFixed(3));
      css(duskEl, 'transform', `translate3d(0,${reduced ? 0 : ((1 - eOut(clamp((d - .1) / .2))) * 26).toFixed(1)}px,0)`);
    }
    const isNight = d >= .45;
    if (pDay && pNight) {
      if (pNight._n !== undefined && pNight._n !== isNight && !first) SFX.play('slide', { gain: .45 });
      if (pNight._n !== isNight) { pNight._n = isNight; pNight.setAttribute('aria-hidden', String(!isNight)); pDay.setAttribute('aria-hidden', String(isNight)); }
    } else if (pNight) pNight.setAttribute('aria-hidden', 'false');
    /* the car rolls in: wheels turn with the distance driven, the body rocks on its springs */
    if (MODE !== 'night' && CAR && CAR.body && CAR.wheels.length) {
      const x = carX(cp);
      if (x !== CAR.lx) {
        CAR.lx = x;
        const ang = (x / CAR.rpx) * 180 / Math.PI;
        for (const w of CAR.wheels) css(w, 'transform', `rotate(${ang.toFixed(1)}deg)`);
        css(CAR.body, 'transform', `translateY(${(-Math.abs(Math.sin(x / 22)) * 1.6).toFixed(2)}px)`);
      }
      if (!first && cp >= .97 && !cBurst && SM.car.prev < .97) { cBurst = true; SFX.play('shimmer', { gain: .6 }); const r = CAR.body.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height * .25, 80); }
      if (cp < .6) cBurst = false;
      SM.car.prev = cp;
    }
    if (pNight && !first && d >= .93 && !nBurst && SM.dusk.prev < .93) { nBurst = true; SFX.play('sparkle', { gain: .6 }); const r = pNight.getBoundingClientRect(); burst(r.left + r.width / 2, r.bottom, 60, 'night'); }
    if (d < .7) nBurst = false;
    SM.dusk.prev = d;
    const flutter = !!BUNT && jLive && !reduced && d < .45 && e > 0;
    if (flutter) drawBunt(now / 1000);
    return busy || flutter;
  }
  let running = false, lastT = 0, lastY = -1;
  function frame(now) {
    const dt = Math.min(.1, Math.max(.001, (now - lastT) / 1000));
    lastT = now;
    const Y = window.scrollY, moved = Y !== lastY;
    lastY = Y;
    const a = tunnelFx(Y, dt);
    dateFx(Y);
    const b = journeyFx(Y, dt, now);
    first = false;
    if (a || b || moved) requestAnimationFrame(frame); else running = false;
  }
  function kick() { if (!running) { running = true; lastT = performance.now(); requestAnimationFrame(frame); } }
  addEventListener('scroll', kick, { passive: true });

  /* ambient motion runs only while its section is on screen */
  const liveObs = (el, cb) => new IntersectionObserver(es => { const v = es[0].isIntersecting; el.classList.toggle('idle', !v); cb && cb(v); if (v) kick(); }).observe(el);
  const playAll = (host, v) => (anims.get(host) || []).forEach(a => v ? a.play() : a.pause());
  liveObs(stage, v => playAll($('#flies'), v));
  liveObs($('#date'));
  liveObs(jstage, v => { jLive = v; playAll(JL.jflies, v); playAll(JL.birds, v); });
  const riseObs = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); riseObs.unobserve(e.target); } }, { threshold: .12 });
  $$('.rise').forEach(el => riseObs.observe(el));
  for (const b of $$('.opener')) b.addEventListener('click', () => {
    $('#dateHead').focus({ preventScroll: true });
    $('#date').scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' });
  });

  /* ---------- paper petals and gold flakes, at full frame rate ---------- */
  const pc = $('#petals'), px = pc.getContext('2d');
  let parts = [], pRun = false, pLast = 0, ambient = false, ambAcc = 0;
  const PET = ['#c1622d', '#d9822b', '#e8a73a', '#a8392a', '#f3ead6', '#e2a62f'], GOLD = ['#f1c75c', '#ffe2a0', '#e8b25a', '#efe2c4'];
  function burst(x, y, n, kind) {
    if (reduced) return;
    const r = rngf(Date.now() & 0xffff), pal = kind === 'night' ? GOLD : PET;
    for (let i = 0; i < n; i++) parts.push({ x, y, vx: (r() - .5) * 760, vy: -r() * 640 - 160, rot: r() * 6.28, vr: (r() - .5) * 8, s: 5 + r() * 7, c: pal[i % pal.length], ph: r() * 6.28, fl: 5 + r() * 6, g: 1 });
    startPetals();
  }
  function startPetals() { if (!pRun) { pRun = true; pLast = performance.now(); requestAnimationFrame(petalLoop); } }
  function petalLoop(now) {
    const dt = Math.min(.05, (now - pLast) / 1000), dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
    pLast = now;
    if (pc.width !== Math.round(W * dpr) || pc.height !== Math.round(H * dpr)) { pc.width = Math.round(W * dpr); pc.height = Math.round(H * dpr); }
    if (ambient) {
      ambAcc += dt;
      while (ambAcc > .22) { ambAcc -= .22; parts.push({ x: Math.random() * W, y: -16, vx: (Math.random() - .5) * 30, vy: 30 + Math.random() * 30, rot: Math.random() * 6.28, vr: (Math.random() - .5) * 3, s: 5 + Math.random() * 6, c: PET[(Math.random() * PET.length) | 0], ph: Math.random() * 6.28, fl: 3 + Math.random() * 4, g: .12 }); }
    }
    const drag = Math.exp(-3.2 * dt);
    for (const p of parts) {
      p.vy = (p.vy + 700 * p.g * dt) * drag;
      p.vx *= drag;
      p.x += (p.vx + Math.sin(now / 420 + p.ph) * 38) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    parts = parts.filter(p => p.y < H + 40);
    px.setTransform(dpr, 0, 0, dpr, 0, 0);
    px.clearRect(0, 0, W, H);
    const t = now / 1000;
    for (const p of parts) {
      px.setTransform(dpr, 0, 0, dpr, p.x * dpr, p.y * dpr);
      px.rotate(p.rot);
      px.scale(1, .3 + .7 * Math.abs(Math.cos(t * p.fl + p.ph)));
      px.fillStyle = p.c;
      px.beginPath(); px.moveTo(0, -p.s); px.bezierCurveTo(p.s * .8, -p.s * .6, p.s * .7, p.s * .7, 0, p.s); px.bezierCurveTo(-p.s * .7, p.s * .7, -p.s * .8, -p.s * .6, 0, -p.s); px.fill();
      px.strokeStyle = 'rgba(60,20,8,.35)'; px.lineWidth = .8; px.beginPath(); px.moveTo(0, -p.s * .7); px.lineTo(0, p.s * .7); px.stroke();
    }
    if (parts.length || ambient) requestAnimationFrame(petalLoop);
    else { pRun = false; px.setTransform(1, 0, 0, 1, 0, 0); px.clearRect(0, 0, pc.width, pc.height); }
  }
  new IntersectionObserver(es => { ambient = es[0].isIntersecting && !reduced; if (ambient) startPetals(); }).observe($('.foot .wrap'));

  /* ---------- build: the tunnel first (while the guest is at the envelope), then everything below it ---------- */
  let built = 0, tunnelDone, envDone;
  const tunnelPromise = new Promise(r => { tunnelDone = r; });
  const envPromise = new Promise(r => { envDone = r; });
  async function buildAll() {
    const g = ++built;
    try { await buildTunnel(); } catch (err) { console.error(err); }
    if (g !== built) return;
    measure(); first = true; kick();
    tunnelDone();
    while (penBusy) await penBusy;
    try { await buildCorners(); await buildJourney(); await buildGarland(); } catch (err) { console.error(err); }
    if (g !== built) return;
    measure(); first = true; kick();
  }
  /* ---------- gold sparkles thrown off by the pen ---------- */
  function makeSparkles(cv, rect) {
    const d = Math.min(devicePixelRatio || 1, 2), c = cv.getContext('2d');
    cv.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
    cv.width = Math.round(rect.width * d); cv.height = Math.round(rect.height * d);
    const sprite = (r, fn) => { const s = mkCanvas(r * 2, r * 2), x = s.getContext('2d'); x.translate(r, r); fn(x, r); return s; };
    const star = sprite(32, (x, r) => {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, 'rgba(255,246,220,1)'); g.addColorStop(.18, 'rgba(255,224,150,.8)'); g.addColorStop(.5, 'rgba(241,190,80,.18)'); g.addColorStop(1, 'rgba(241,190,80,0)');
      x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r);
      x.fillStyle = 'rgba(255,248,226,.95)';
      x.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .13 : r * .95; x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      x.fill();
    });
    const dot = sprite(10, (x, r) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(1, 'rgba(241,190,80,0)'); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); });
    let parts = [];
    return {
      emit(x, y, n, spread = 6) {
        for (let i = 0; i < n; i++) {
          const big = Math.random() < .45;
          parts.push({ x: x - rect.left + (Math.random() - .5) * spread, y: y - rect.top + (Math.random() - .5) * spread, vx: (Math.random() - .5) * 46, vy: (Math.random() - .65) * 46, age: 0, life: .45 + Math.random() * .7, s: big ? 5 + Math.random() * 7 : 2 + Math.random() * 3, rot: Math.random() * 3.14, vr: (Math.random() - .5) * 4, img: big ? star : dot });
        }
      },
      step(dt) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, cv.width, cv.height);
        c.globalCompositeOperation = 'lighter';
        for (const p of parts) {
          p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 22 * dt; p.rot += p.vr * dt;
          const q = p.age / p.life;
          if (q >= 1) continue;
          const tw = Math.sin(Math.PI * q) * (.75 + .25 * Math.sin(p.age * 26)), s = p.s * (.6 + .6 * Math.sin(Math.PI * q));
          c.globalAlpha = Math.max(0, tw);
          c.setTransform(d * Math.cos(p.rot), d * Math.sin(p.rot), -d * Math.sin(p.rot), d * Math.cos(p.rot), p.x * d, p.y * d);
          c.drawImage(p.img, -s, -s, 2 * s, 2 * s);
        }
        c.globalAlpha = 1;
        parts = parts.filter(p => p.age < p.life);
        return parts.length;
      }
    };
  }

  /* ---------- the envelope: tap, the seal breaks, the flap lifts, the card comes out and the names are written ---------- */
  const env = $('#env'), envBody = $('#envBody'), html = document.documentElement;
  const pageParts = ['#open', '#date', '#journey'].map(q => $(q));
  let sealed = false, opening = false, buildStarted = false, onTap = null;
  const startBuild = () => { if (!buildStarted) { buildStarted = true; buildAll(); } };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function seal() {
    sealed = true;
    env.classList.add('armed');
    html.classList.add('sealed');
    pageParts.forEach(el => { el.inert = true; });
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
  }
  function unseal() {
    if (!sealed) return;
    sealed = false;
    onTap = null;
    env.hidden = true;
    html.classList.remove('sealed');
    pageParts.forEach(el => { el.inert = false; });
    releasePaper();
    envDone();
    startBuild();
    measure(); first = true; kick();
  }
  // Move the actual page once, leaving the guest at the new position. Any input takes over.
  function hintScroll() {
    if (reduced || document.hidden || window.scrollY !== 0) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true, capture: true };
    const distance = Math.min(120, M.vh * .15);
    const start = performance.now() + 350;
    let frameId, lastY = 0;
    function stop() {
      cancelAnimationFrame(frameId);
      controller.abort();
    }
    for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'click', 'pagehide'])
      window.addEventListener(type, stop, options);
    document.addEventListener('visibilitychange', stop, options);
    function step(now) {
      if (window.scrollY !== lastY) return stop();
      const t = clamp((now - start) / 900);
      if (t > 0) {
        window.scrollTo(0, distance * eIO(t));
        lastY = window.scrollY;
      }
      if (t < 1) frameId = requestAnimationFrame(step);
      else stop();
    }
    frameId = requestAnimationFrame(step);
  }
  async function openEnvelope() {
    if (!sealed || opening) return;
    opening = true;
    try {
      await openSequence();
    } catch (err) {
      console.error(err);
      $('.names', tcard).style.visibility = 'visible';
      unseal();
      return;
    }
    unseal();
    hintScroll();
  }
  /* the copy of the tunnel's card that waits in the envelope, made once the tunnel is cut */
  let cardCopy = null;
  function makeCardCopy() {
    if (cardCopy) return cardCopy;
    const card = document.createElement('div');
    card.className = 'env-card';
    const copy = $('#tsway').cloneNode(true);
    copy.removeAttribute('id');
    copy.style.animation = 'none';
    $$('[id]', copy).forEach(e => e.removeAttribute('id'));
    $('.names', copy).style.visibility = 'hidden';
    card.append(copy);
    for (const v of ['--cw', '--u', '--vg']) card.style.setProperty(v, tcard.style.getPropertyValue(v));
    const slot = $('#eSlot');
    slot.append(card);
    const bh = envBody.offsetHeight, cw = card.offsetWidth;
    const sc0 = slot.offsetWidth * .84 / cw, x0 = (slot.offsetWidth - cw * sc0) / 2, y0 = bh * 2 + bh * .12;
    card.style.transform = `translate(${x0.toFixed(1)}px,${y0.toFixed(1)}px) scale(${sc0.toFixed(4)})`;
    cardCopy = { card, x0, y0, sc0 };
    return cardCopy;
  }
  async function openSequence() {
    const A = (el, kf, o) => el.animate(kf, { fill: 'forwards', easing: 'cubic-bezier(.45,0,.2,1)', ...o });
    const fin = a => a.finished.catch(() => {});
    const fade = (el, d = 300) => A(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: d });
    fade($('#envOpen'), 180); fade($('.e-note'), 220); fade($('#seal .ring'), 120);
    $('#envOpen').style.pointerEvents = 'none';
    if (reduced) {
      await tunnelPromise;
      await fin(A(env, [{ opacity: 1 }, { opacity: 0 }], { duration: 500 }));
      return;
    }
    let openFree;
    openBusy = new Promise(r => { openFree = r; });
    SFX.play('open', { gain: 1 });
    /* the seal pops in two and the flap flips away */
    const [hl, hr] = $$('#seal .half');
    A(hl, [{ transform: 'none', opacity: 1 }, { transform: 'translate(-34%,120%) rotate(-48deg)', opacity: 0 }], { duration: 440, easing: 'cubic-bezier(.4,0,.75,1)' });
    A(hr, [{ transform: 'none', opacity: 1 }, { transform: 'translate(38%,130%) rotate(42deg)', opacity: 0 }], { duration: 440, delay: 20, easing: 'cubic-bezier(.4,0,.75,1)' });
    A($('#seal .sprig'), [{ transform: 'rotate(-18deg)', opacity: 1 }, { transform: 'translate(-24%,140%) rotate(-70deg)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.4,0,.75,1)' });
    await wait(120);
    A($('#eFlap'), [{ transform: 'rotateX(0deg)', opacity: 1 }, { transform: 'rotateX(86deg)', opacity: 1, offset: .9 }, { transform: 'rotateX(90deg)', opacity: 0 }], { duration: 360, easing: 'cubic-bezier(.5,0,1,1)' });
    /* the card inside is a copy of the tunnel's card, with empty name slots for the pens */
    await tunnelPromise;
    const { card, x0, y0, sc0 } = cardCopy || makeCardCopy();
    const slot = $('#eSlot'), bh = envBody.offsetHeight, rise = bh * .3;
    const tf = (x, y, k) => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${k.toFixed(4)})`;
    await wait(110);
    setTimeout(() => SFX.play('slide', { gain: .85 }), 60);
    await fin(A(card, [{ transform: tf(x0, y0, sc0) }, { transform: tf(x0, y0 - rise, sc0) }], { duration: 480, easing: 'cubic-bezier(.3,0,.25,1)' }));
    /* it settles exactly where the tunnel's card hangs, as the envelope drops away and the night sky shows through */
    slot.style.overflow = 'visible';
    const C = card.getBoundingClientRect(), T = tcard.getBoundingClientRect();
    const x1 = x0 - rise * 0 + (T.left - C.left), y1 = y0 - rise + (T.top - C.top), s1 = sc0 * (T.width / C.width);
    const drop = [{ transform: 'none', opacity: 1 }, { transform: 'translate3d(0,80%,0) rotate(-3deg)', opacity: 1, offset: .75 }, { transform: 'translate3d(0,100%,0) rotate(-4deg)', opacity: 0 }];
    ['.e-inside', '.e-side.l', '.e-side.r', '.e-bottomw'].forEach((q, i) => A($(q), drop, { duration: 620, delay: i * 20, easing: 'cubic-bezier(.5,0,.8,.5)' }));
    A($('#envBg'), [{ opacity: 1 }, { opacity: 0 }], { duration: 560, delay: 120, easing: 'ease-in-out' });
    await fin(A(card, [{ transform: tf(x0, y0 - rise, sc0) }, { transform: tf(x1, y1, s1) }], { duration: 680, easing: 'cubic-bezier(.3,.6,.2,1)' }));
    env.hidden = true;
    openBusy = null;
    openFree();
    await revealNames();
  }

  // Reveal actual text, so new names never require traced glyphs or images.
  async function revealNames() {
    const title = $('.names', tcard);
    const runs = $$('span', title);
    const boxes = runs.map(el => el.getBoundingClientRect());
    const bounds = title.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    canvas.className = 'spark';
    document.body.append(canvas);
    const stars = makeSparkles(canvas, { left: bounds.left - 30, top: bounds.top - 30,
      width: bounds.width + 60, height: bounds.height + 60 });
    const widths = boxes.map(b => b.width);
    const total = widths.reduce((a, b) => a + b, 0);
    const rtl = runs.map(el => getComputedStyle(el).direction === 'rtl');
    let skip = false, release;
    onTap = () => { skip = true; };
    penBusy = new Promise(resolve => { release = resolve; });
    SFX.play('shimmer');
    try {
      const start = performance.now();
      let last = start, done = false;
      await new Promise(resolve => {
        const draw = now => {
          const elapsed = (now - start) / 1000;
          let remaining = total * (skip ? 1 : clamp(elapsed / 2.8));
          runs.forEach((el, i) => {
            const box = boxes[i];
            const fraction = clamp(remaining / Math.max(1, widths[i]));
            const edge = (1 - fraction) * 100;
            el.style.clipPath = rtl[i] ? 'inset(-30% -12% -30% ' + edge + '%)' : 'inset(-30% ' + edge + '% -30% -12%)';
            if (fraction === 1) el.style.clipPath = 'none';
            if (fraction > 0 && fraction < 1) {
              const x = box.left + (rtl[i] ? 1 - fraction : fraction) * box.width;
              stars.emit(x, box.top + box.height * (.55 + .14 * Math.sin(elapsed * 15)), 2);
            }
            remaining -= widths[i];
          });
          title.style.visibility = 'visible';
          if (!done && (elapsed >= 2.8 || skip)) {
            done = true;
            SFX.play('sparkle');
            for (const box of boxes) for (let i = 0; i < 9; i++)
              stars.emit(box.left + Math.random() * box.width, box.top + Math.random() * box.height, 1, 2);
          }
          const active = stars.step(Math.min(.05, (now - last) / 1000));
          last = now;
          if (done && (!active || skip)) resolve();
          else requestAnimationFrame(draw);
        };
        requestAnimationFrame(draw);
      });
    } finally {
      onTap = null;
      canvas.remove();
      title.style.visibility = 'visible';
      runs.forEach(el => el.style.removeProperty('clip-path'));
      penBusy = null;
      release();
    }
  }
  if (env) {
    const tap = () => { if (!opening) openEnvelope(); else if (onTap) onTap(); };
    env.addEventListener('click', tap);
    addEventListener('click', e => { if (sealed && opening && onTap && !e.target.closest('#snd')) onTap(); });
    const scrollOn = () => { if (!opening) openEnvelope(); else if (onTap) onTap(); };
    addEventListener('keydown', e => { if (sealed && ['ArrowDown', 'PageDown', 'Enter', ' '].includes(e.key)) { e.preventDefault(); scrollOn(); } });
    addEventListener('wheel', e => { if (sealed && e.deltaY > 4) scrollOn(); }, { passive: true });
    let ty = null;
    addEventListener('touchstart', e => { if (sealed) ty = e.touches[0].clientY; }, { passive: true });
    addEventListener('touchmove', e => { if (sealed && ty !== null && ty - e.touches[0].clientY > 24) { ty = null; scrollOn(); } }, { passive: true });
    $('#seal .sprig').innerHTML = `<svg viewBox="-70 -70 140 140">${leaf(0, 0, -2.75, 62, 20, '#3c6b5f', 71)}${leaf(0, 0, -2.05, 56, 18, '#4d7a62', 72)}${leaf(0, 0, 2.6, 50, 17, '#2f5a55', 73)}${flower(-30, -12, 19, 'm', 74)}${flower(-12, -36, 15, 'y', 75)}${flower(-44, -40, 12, 'r', 76)}${flower(-50, 2, 11, 'w', 77)}</svg>`;
    seal();
    if (!reduced) $('.names', tcard).style.visibility = 'hidden';
    startBuild();
    const ahead = () => { if (sealed && !opening) makeCardCopy(); };
    tunnelPromise.then(() => (window.requestIdleCallback ? requestIdleCallback(ahead, { timeout: 800 }) : setTimeout(ahead, 100)));
  } else {
    releasePaper();
    envDone();
    startBuild();
  }

  let lastW = innerWidth, lastH = innerHeight, rt = 0;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      measure(); kick();
      if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 140) return;
      lastW = innerWidth; lastH = innerHeight;
      buildAll();
    }, 250);
  });
  new ResizeObserver(() => { measure(); kick(); }).observe(document.body);
  if (document.fonts) document.fonts.ready.then(() => { fitNames(); measure(); kick(); });

  /* ---------- scratch card in brushed gold foil ---------- */
  const win = $('#card .window'), sc = $('#foil'), sctx = sc.getContext('2d', { willReadFrequently: true });
  let dpr = 1, scratched = false, done = false, moves = 0, last = null;
  const paintFoil = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = sc.clientWidth, h = sc.clientHeight, r = rngf(77);
    sc.width = w * dpr; sc.height = h * dpr;
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
    const g = sctx.createLinearGradient(0, 0, w, h * .4);
    [[0, '#9b7a3f'], [.24, '#e2c891'], [.44, '#b08a4e'], [.6, '#f1e0b4'], [.8, '#a8834a'], [1, '#d9bd85']].forEach(([o, c]) => g.addColorStop(o, c));
    sctx.fillStyle = g; sctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) { sctx.fillStyle = r() < .5 ? `rgba(255,246,222,${(r() * .14).toFixed(3)})` : `rgba(70,48,12,${(r() * .1).toFixed(3)})`; sctx.fillRect(0, y, w, 1); }
    sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
    sctx.font = `italic 400 ${Math.round(Math.min(32, w / 12))}px Fraunces, Georgia, serif`;
    sctx.fillStyle = 'rgba(255,246,222,.55)'; sctx.fillText('Scratch to reveal', w / 2 + .8, h / 2 + .8);
    sctx.fillStyle = '#5c4318'; sctx.fillText('Scratch to reveal', w / 2, h / 2);
  };
  paintFoil();
  if (document.fonts) document.fonts.ready.then(() => { if (!scratched) paintFoil(); });
  let frt;
  addEventListener('resize', () => { clearTimeout(frt); frt = setTimeout(() => { if (!scratched && !done) paintFoil(); }, 150); });
  const pos = e => { const r = sc.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const revealDate = () => {
    if (done) return;
    done = true;
    sc.classList.add('done');
    $('#revealBtn').hidden = true;
    const r = win.getBoundingClientRect();
    if (scr) { scr.stop(.08); scr = null; }
    SFX.play('sparkle', { gain: .8 });
    burst(r.left + r.width / 2, r.top + r.height / 2, 60);
  };
  const check = () => {
    if (done) return;
    const d = sctx.getImageData(0, 0, sc.width, sc.height).data;
    let clear = 0, tot = 0;
    for (let i = 3; i < d.length; i += 4 * 41) { tot++; if (d[i] < 100) clear++; }
    if (clear / tot > .45) revealDate();
  };
  const scratchLine = (a, b) => {
    scratched = true;
    sctx.globalCompositeOperation = 'destination-out'; sctx.lineCap = 'round'; sctx.lineWidth = 44;
    sctx.beginPath(); sctx.moveTo(a.x, a.y); sctx.lineTo(b.x + .01, b.y); sctx.stroke();
    if (++moves % 12 === 0) check();
  };
  let scr = null, scrT = 0;
  sc.addEventListener('pointerdown', e => { if (done) return; sc.setPointerCapture(e.pointerId); last = pos(e); scrT = performance.now(); scratchLine(last, last); scr = SFX.play('scratch', { loop: true, gain: .2 }); });
  sc.addEventListener('pointermove', e => {
    if (!last || done) return;
    const p = pos(e), now = performance.now(), v = Math.hypot(p.x - last.x, p.y - last.y) / Math.max(8, now - scrT) * 1000;
    if (scr) scr.gain(Math.min(1, .15 + v / 700), .03);
    scratchLine(last, p); last = p; scrT = now;
  });
  const endScratch = () => { last = null; if (scr) { scr.stop(.08); scr = null; } check(); };
  sc.addEventListener('pointerup', endScratch);
  sc.addEventListener('pointercancel', endScratch);
  $('#revealBtn').addEventListener('click', revealDate);

  /* ---------- events: directions, calendar, countdown ---------- */
  const stamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const events = $$('[data-ev]').map(el => ({ el, name: el.dataset.name, start: new Date(el.dataset.start), end: new Date(el.dataset.end) }));
  for (const ev of events) {
    const d = ev.el.dataset;
    ev.el.querySelector('[data-cal]').href = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: d.title, dates: stamp(ev.start) + '/' + stamp(ev.end), location: d.place });
  }
  const cdEls = ['cdd', 'cdh', 'cdm', 'cds'].map(id => $('#' + id));
  const pad = n => String(n).padStart(2, '0');
  const tickClock = () => {
    const now = Date.now(), next = events.find(e => e.start.getTime() > now);
    if (!next) {
      const live = events.find(e => e.end.getTime() > now);
      $('#cdKick').textContent = live ? 'The ' + live.name + ' is happening now' : 'Thank you for celebrating with us';
      $('#digits').hidden = true;
      return;
    }
    $('#cdKick').textContent = 'Counting down to the ' + next.name;
    let s = Math.floor((next.start.getTime() - now) / 1000);
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    [String(d), pad(h), pad(m), pad(s)].forEach((v, i) => { if (cdEls[i].textContent !== v) cdEls[i].textContent = v; });
  };
  tickClock();
  setInterval(tickClock, 1000);
}
