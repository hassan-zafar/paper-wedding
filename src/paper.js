/* paper grain and fibre, made once as small bitmap tiles: CSS paper and the baked cut-outs share them */
(function () {
  var d = document.documentElement;
  d.className += ' js';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) d.className += ' still reduce';
  try {
    var H = function (x, y, s) { var h = Math.imul(x ^ Math.imul(s, 0x27d4eb2d), 0x85ebca6b) ^ Math.imul(y + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
    var V = function (x, y, px, py, s) { var i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), i0 = i % px, j0 = j % py, i1 = (i + 1) % px, j1 = (j + 1) % py, a = H(i0, j0, s), b = H(i1, j0, s), c = H(i0, j1, s), e = H(i1, j1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v; };
    var tile = function (w, h, rgb, fn) { var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'), im = x.createImageData(w, h), p = im.data; for (var y = 0; y < h; y++) for (var X = 0; X < w; X++) { var o = (y * w + X) * 4; p[o] = rgb[0]; p[o + 1] = rgb[1]; p[o + 2] = rgb[2]; p[o + 3] = Math.round(255 * fn(X, y)); } x.putImageData(im, 0, 0); return c; };
    var grain = tile(220, 220, [77, 56, 31], function (x, y) { var n = .55 * H(x, y, 1) + .3 * V(x / 2, y / 2, 110, 110, 2) + .15 * V(x / 4, y / 4, 55, 55, 3); return .5 * (.22 + .56 * n); });
    /* the fibre tile is drawn at half size and shown at 400px: its streaks are soft anyway */
    var fibre = tile(200, 200, [89, 69, 41], function (x, y) { var a = Math.abs(2 * V(x * 5 / 200, y * 36 / 200, 5, 36, 4) - 1), b = Math.abs(2 * V(x * 10 / 200, y * 72 / 200, 10, 72, 5) - 1); return .22 * Math.min(1, .75 * (a + .5 * b)); });
    window.__paper = { grain: grain, fibre: fibre };
    d.style.setProperty('--grain', 'url(' + grain.toDataURL() + ')');
    d.style.setProperty('--fibre', 'url(' + fibre.toDataURL() + ')');
  } catch (e) {}
})();
