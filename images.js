// Turns a picked file into: a trimmed picture (up to 1000px), a small copy for the rows, and,
// when a white or checkerboard background was taken out, the untouched original.
{
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  const fit = (src, max, bg) => {
    const k = Math.min(1, max / Math.max(src.width, src.height)), c = canvas(src.width * k, src.height * k), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  };
  const blob = (c, type = 'image/webp', q = .9) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('encode')), type, q));

  async function open(file) {
    const url = URL.createObjectURL(file), img = new Image();
    try {
      img.src = url;
      await img.decode();
      const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, 1600 / Math.max(w, h)), c = canvas(w * k, h * k), x = c.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, c.width, c.height);
      return c;
    } catch {
      const heic = /hei[cf]/i.test(file.type + ' ' + file.name);
      throw new Error(heic
        ? `This browser can't open the iPhone photo “${file.name}” (HEIC). Add it from your phone, or save it as PNG or JPEG first.`
        : `“${file.name}” couldn't be opened as a picture. Try a PNG or JPEG.`);
    } finally { URL.revokeObjectURL(url); }
  }

  const pale = (d, i) => { const lo = Math.min(d[i], d[i + 1], d[i + 2]); return lo >= 185 && Math.max(d[i], d[i + 1], d[i + 2]) - lo <= 12; };

  // What surrounds the item: nothing, white, a drawn-on "transparent" checkerboard, or something else.
  function edges({ data: d, width: w, height: h }) {
    let clear = 0, white = 0, grey = 0, all = 0;
    const look = (x, y) => {
      const i = (y * w + x) * 4; all++;
      if (d[i + 3] < 16) clear++;
      else if (Math.min(d[i], d[i + 1], d[i + 2]) >= 238) white++;
      else if (pale(d, i)) grey++;
    };
    for (let x = 0; x < w; x++) { look(x, 0); look(x, h - 1); }
    for (let y = 1; y < h - 1; y++) { look(0, y); look(w - 1, y); }
    return clear / all > .3 ? 'clear' : white / all > .8 ? 'white'
      : (white + grey) / all > .9 && white / all > .2 && grey / all > .2 ? 'checks' : 'other';
  }

  // Removes the background from the edges inwards, so white inside the item stays.
  function cutOut(im, checks) {
    const { data: d, width: w, height: h } = im, out = new Uint8Array(w * h), stack = new Int32Array(w * h);
    let top = 0;
    const low = p => Math.min(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
    const visit = p => { if (!out[p] && (checks ? pale(d, p * 4) : low(p) >= 240)) { out[p] = 1; stack[top++] = p; } };
    for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
    while (top) {
      const p = stack[--top], x = p % w;
      if (x) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < w * (h - 1)) visit(p + w);
    }
    dropSpecks(out, stack, w, h);
    if (checks) {
      // If going by colour ate into the item, go by pattern.
      const shape = byPattern(im);
      let item = 0, eaten = 0;
      if (shape) for (let p = 0; p < w * h; p++) if (!shape[p]) { item++; if (out[p]) eaten++; }
      rim(d, eaten > item * .04 ? shape : out, w, h);
      return;
    }
    for (let p = 0; p < w * h; p++) {
      if (out[p]) { d[p * 4 + 3] = 0; continue; }
      const x = p % w;
      if (!((x && out[p - 1]) || (x < w - 1 && out[p + 1]) || out[p - w] || out[p + w])) continue;
      const a = Math.min(1, (255 - low(p)) / 60); // soften the pale rim left by the white
      for (let k = 0; k < 3; k++) d[p * 4 + k] = a ? Math.max(0, 255 - (255 - d[p * 4 + k]) / a) : 255;
      d[p * 4 + 3] = Math.round(255 * a);
    }
  }

  // Mean of a per-pixel value over a (2r+1) square.
  function boxMean(get, r, w, h) {
    const sum = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += get(y * w + x); sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const l = Math.max(0, x - r), t = Math.max(0, y - r), R = Math.min(w, x + r + 1), b = Math.min(h, y + r + 1);
      out[y * w + x] = (sum[b * (w + 1) + R] - sum[t * (w + 1) + R] - sum[b * (w + 1) + l] + sum[t * (w + 1) + l]) / ((R - l) * (b - t));
    }
    return out;
  }

  // White clothes on a drawn-on checkerboard are the same colours as the checks, so go by pattern instead:
  // the background is wherever white and grey squares alternate. Returns the background, or null if there's no clear item.
  function byPattern({ data: d, width: w, height: h }) {
    const N = w * h, low = p => Math.min(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]), spread = p => Math.max(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) - low(p);
    let turns = 0;
    for (const y of [2, h - 3]) for (let x = 1; x < w; x++) if (low(y * w + x) >= 236 !== low(y * w + x - 1) >= 236) turns++;
    for (const x of [2, w - 3]) for (let y = 1; y < h; y++) if (low(y * w + x) >= 236 !== low(y * w + x - w) >= 236) turns++;
    const tile = Math.min(60, Math.max(4, 2 * (w + h) / Math.max(1, turns))), r = Math.ceil(tile * 1.1);
    const white = boxMean(p => low(p) >= 246 ? 1 : 0, r, w, h), grey = boxMean(p => pale(d, p * 4) && low(p) < 233 ? 1 : 0, r, w, h);
    // Shading on white cloth can hold both tones too, but only checks change sharply both across and down.
    const jumps = by => boxMean(p => p >= 2 * by && p < N - 2 * by && Math.abs(low(p - 2 * by) - low(p + 2 * by)) > 18 && pale(d, (p - 2 * by) * 4) && pale(d, (p + 2 * by) * 4) ? 1 : 0, r, w, h);
    const across = jumps(1), down = jumps(w), usual = f => { let t = 0; for (let x = 0; x < w; x++) t += f[r * w + x] + f[(h - 1 - r) * w + x]; return t / (2 * w); };
    const enough = [usual(across) * .25, usual(down) * .25];
    const out = new Uint8Array(N), stack = new Int32Array(N);
    let top = 0;
    const visit = p => { if (!out[p] && Math.min(white[p], grey[p]) > .17 && across[p] > enough[0] && down[p] > enough[1]) { out[p] = 1; stack[top++] = p; } };
    for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
    while (top) {
      const p = stack[--top], x = p % w;
      if (x) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < N - w) visit(p + w);
    }
    // Shave off thin strands of smudged checks, then keep the item itself.
    const thin = boxMean(p => out[p], 4, w, h), core = boxMean(p => thin[p] < .01 ? 1 : 0, 4, w, h);
    for (let p = 0; p < N; p++) out[p] = core[p] > 0 ? 0 : 1;
    dropSpecks(out, stack, w, h, .1);
    if (out.every(v => v)) return null;

    const tint = boxMean(p => Math.max(-1, Math.min(3, d[p * 4] - d[p * 4 + 2])), 4, w, h);
    const checks = Float32Array.from(white, (v, p) => Math.min(1, 4 * Math.min(v, grey[p])));
    const light = boxMean(p => (d[p * 4] + d[p * 4 + 1] + d[p * 4 + 2]) / 3, 0, w, h), sat = boxMean(spread, 0, w, h);
    const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    for (let line of outlines(out, w, h)) {
      line = snap(line, 8, tile + 4); line = snap(line, 5, 5); line = snap(line, 3, 3);
      x.beginPath();
      for (const [px, py] of line) x.lineTo(px, py);
      x.fill();
    }
    const a = x.getImageData(0, 0, w, h).data;
    for (let p = 0; p < N; p++) out[p] = a[p * 4 + 3] < 128 ? 1 : 0;
    return out;

    // Slides an outline in or out to the nearest real edge: the thin shadow line, a coloured trim, or a change of tint.
    function snap(line, smooth, reach) {
      const len = [0];
      line.forEach((p, i) => { const q = line[(i + 1) % line.length]; len.push(len[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
      const n = Math.max(8, Math.floor(len[line.length])), step = len[line.length] / n, even = [];
      for (let i = 0, j = 0; i < n; i++) {
        while (len[j + 1] < i * step) j++;
        const p = line[j], q = line[(j + 1) % line.length], k = (i * step - len[j]) / (len[j + 1] - len[j] || 1);
        even.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
      }
      const X = soften(even.map(p => p[0]), smooth), Y = soften(even.map(p => p[1]), smooth);
      const K = Math.round(reach) * 4 + 1, off = k => (k - (K - 1) / 2) / 2, nx = [], ny = [], raw = new Float32Array(n * K);
      for (let i = 0; i < n; i++) { // the outline runs clockwise, so outwards is to its left
        const a = (i + n - smooth) % n, b = (i + smooth) % n, tx = X[b] - X[a], ty = Y[b] - Y[a], l = Math.hypot(tx, ty) || 1;
        nx[i] = ty / l; ny[i] = -tx / l;
        const at = (f, o) => sample(f, X[i] + nx[i] * o, Y[i] + ny[i] * o);
        for (let k = 0; k < K; k++) {
          const o = off(k), shade = at(sat, o) < 25 ? Math.min(30, Math.max(0, 212 - at(light, o))) : 0;
          // Colour only counts right beside checks, or stripes and labels inside the item would pull the line in.
          raw[i * K + k] = shade + 2 * at(checks, o) * Math.min(60, Math.max(0, at(sat, o - 1.5) - at(sat, o + 1.5))) + 8 * Math.max(-3, Math.min(3, at(tint, o - 3) - at(tint, o + 3))) - .5 * Math.abs(o);
        }
      }
      // Best path along the outline that never jumps more than half a pixel a step.
      const back = new Int8Array(n * K);
      let best = new Float64Array(K);
      for (let i = 0; i < n; i++) {
        const next = new Float64Array(K);
        for (let k = 0; k < K; k++) {
          let s = 0, from = best[k], move = 0;
          for (let j = -4; j <= 4; j++) s += raw[((i + j + n) % n) * K + k];
          if (k && best[k - 1] - 12 > from) { from = best[k - 1] - 12; move = -1; }
          if (k < K - 1 && best[k + 1] - 12 > from) { from = best[k + 1] - 12; move = 1; }
          next[k] = from + s / 9; back[i * K + k] = move;
        }
        best = next;
      }
      const shift = new Array(n);
      for (let i = n - 1, k = best.indexOf(Math.max(...best)); i >= 0; i--) { shift[i] = off(k); k += back[i * K + k]; }
      const even2 = soften(shift, 3);
      return X.map((v, i) => [v + nx[i] * even2[i], Y[i] + ny[i] * even2[i]]);
    }
    function sample(f, x, y) {
      x = Math.max(0, Math.min(w - 1.001, x - .5)); y = Math.max(0, Math.min(h - 1.001, y - .5));
      const l = x | 0, t = y | 0, a = x - l, b = y - t, p = t * w + l;
      return (f[p] * (1 - a) + f[p + 1] * a) * (1 - b) + (f[p + w] * (1 - a) + f[p + w + 1] * a) * b;
    }
  }

  // Gaussian smoothing round a closed loop.
  function soften(v, s) {
    const r = s * 3, k = [], n = v.length;
    for (let j = -r; j <= r; j++) k.push(Math.exp(-j * j / (2 * s * s)));
    const all = k.reduce((a, b) => a + b);
    return v.map((_, i) => { let t = 0; for (let j = -r; j <= r; j++) t += k[j + r] * v[(((i + j) % n) + n) % n]; return t / all; });
  }

  // The outer edge of each remaining piece, clockwise, as corner points between pixels.
  function outlines(out, w, h) {
    const seen = new Uint8Array(w * h), stack = [], lines = [], kept = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !out[y * w + x];
    for (let s = 0; s < w * h; s++) {
      if (out[s] || seen[s]) continue;
      seen[s] = 1; stack.push(s);
      while (stack.length) {
        const p = stack.pop(), x = p % w, y = (p - x) / w;
        for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (kept(a, b) && !seen[b * w + a]) { seen[b * w + a] = 1; stack.push(b * w + a); }
      }
      const sx = s % w, sy = (s - sx) / w, line = [];
      let x = sx, y = sy, dx = 1, dy = 0;
      do {
        line.push([x, y]); x += dx; y += dy;
        // The two pixels ahead: turn left if the left one is part of the item, right if neither is.
        const left = kept(x + (dx - 1 + dy) / 2, y + (dy - 1 - dx) / 2), right = kept(x + (dx - 1 - dy) / 2, y + (dy - 1 + dx) / 2);
        if (left && right) [dx, dy] = [dy, -dx]; else if (!right) [dx, dy] = [-dy, dx];
      } while (x !== sx || y !== sy);
      lines.push(line);
    }
    return lines;
  }

  // Leftover crumbs would spoil the trim. By default anything over 2% of the biggest piece stays, such as a second shoe.
  function dropSpecks(out, stack, w, h, share = .02) {
    const piece = new Int32Array(w * h), size = [0];
    for (let s = 0; s < w * h; s++) {
      if (out[s] || piece[s]) continue;
      const id = size.length; let top = 0, n = 0;
      const add = p => { if (!out[p] && !piece[p]) { piece[p] = id; stack[top++] = p; } };
      add(s);
      while (top) {
        const p = stack[--top], x = p % w; n++;
        if (x) add(p - 1);
        if (x < w - 1) add(p + 1);
        if (p >= w) add(p - w);
        if (p < w * (h - 1)) add(p + w);
      }
      size.push(n);
    }
    const least = size.reduce((a, b) => Math.max(a, b), 0) * share;
    for (let p = 0; p < w * h; p++) if (!out[p] && size[piece[p]] < least) out[p] = 1;
  }

  // Checks bleed into the outline, so the outer pixels go and the next ones take their colour from further in.
  function rim(d, out, w, h) {
    const depth = new Uint8Array(w * h).fill(9), near = p => { const x = p % w; return [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w < w * h ? p + w : -1].filter(q => q >= 0); };
    let ring = [];
    for (let p = 0; p < w * h; p++) if (out[p]) { depth[p] = 0; d[p * 4 + 3] = 0; }
    for (let p = 0; p < w * h; p++) if (!out[p] && near(p).some(q => out[q])) { depth[p] = 1; ring.push(p); }
    const rings = [ring];
    for (let n = 2; n <= 3; n++) { const next = []; for (const p of ring) for (const q of near(p)) if (depth[q] === 9) { depth[q] = n; next.push(q); } rings.push(ring = next); }
    for (let n = 3; n >= 1; n--) for (const p of rings[n - 1]) {
      const from = near(p).filter(q => depth[q] > n);
      if (from.length) for (let k = 0; k < 3; k++) d[p * 4 + k] = from.reduce((a, q) => a + d[q * 4 + k], 0) / from.length;
      d[p * 4 + 3] = n === 1 ? 0 : n === 2 ? 150 : 255;
    }
  }

  function trim(c, im) {
    const { data: d, width: w, height: h } = im;
    let l = w, t = h, r = -1, b = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) {
      if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
    }
    if (r < 0) return null;
    const o = canvas(r - l + 1, b - t + 1);
    o.getContext('2d').drawImage(c, -l, -t);
    return o;
  }

  window.prepareImage = async file => {
    const c = await open(file), x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height), kind = edges(im);
    let original = null, cut = c;
    if (kind === 'white' || kind === 'checks') {
      original = await blob(fit(c, 1000));
      cutOut(im, kind === 'checks');
      x.putImageData(im, 0, 0);
    }
    if (kind === 'clear') { // a faint haze in the empty area would show up as a grey shadow
      for (let i = 3; i < im.data.length; i += 4) if (im.data[i] < 20) im.data[i] = 0;
      x.putImageData(im, 0, 0);
    }
    if (kind !== 'other') cut = trim(c, im);
    if (!cut) {
      if (!original) throw new Error(`“${file.name}” looks completely empty.`);
      return { kind: 'other', full: original, thumb: original, original: null, look: original }; // nothing left after the cut: keep it whole
    }
    const full = fit(cut, 1000);
    return { kind, original, full: await blob(full), thumb: await blob(fit(full, 480)), look: await blob(fit(full, 700, '#dcdcdc'), 'image/jpeg', .85) };
  };
}
