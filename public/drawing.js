// Redraws a selfie as a hand-coloured paper cut-out: flat washes of colour, ink lines, pencil shading, a white paper edge.
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function blur(src, w, h, r) { // two box passes, close to a soft gaussian
  let from = src;
  for (let pass = 0; pass < 2; pass++) for (const across of [true, false]) {
    const out = new Float32Array(w * h), lines = across ? h : w, n = across ? w : h, step = across ? 1 : w, jump = across ? w : 1;
    for (let l = 0; l < lines; l++) {
      const at = (i) => from[l * jump + clamp(i, 0, n - 1) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { out[l * jump + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    }
    from = out;
  }
  return from;
}

// Kuwahara filter: each pixel takes the colour of its calmest neighbouring patch, like a brush dab.
function dabs(rgb, w, h, r) {
  const W = w + 1, sums = [0, 1, 2, 3].map(() => new Float64Array(W * (h + 1)));
  for (let y = 0; y < h; y++) {
    const row = [0, 0, 0, 0];
    for (let x = 0; x < w; x++) {
      const i = y * w + x, v = [rgb[0][i], rgb[1][i], rgb[2][i]], l = (v[0] + v[1] + v[2]) / 3;
      [v[0], v[1], v[2], l * l].forEach((k, c) => { row[c] += k; sums[c][(y + 1) * W + x + 1] = sums[c][y * W + x + 1] + row[c]; });
    }
  }
  const out = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = Infinity, pick = null;
    for (const [ox, oy] of [[-r, -r], [0, -r], [-r, 0], [0, 0]]) {
      const x0 = clamp(x + ox, 0, w - 1), y0 = clamp(y + oy, 0, h - 1), x1 = Math.min(w, x + ox + r + 1), y1 = Math.min(h, y + oy + r + 1), n = (x1 - x0) * (y1 - y0);
      const [a, b, c, d] = [y1 * W + x1, y0 * W + x1, y1 * W + x0, y0 * W + x0];
      const mean = sums.map((s) => (s[a] - s[b] - s[c] + s[d]) / n), l = (mean[0] + mean[1] + mean[2]) / 3, spread = mean[3] - l * l;
      if (spread < best) { best = spread; pick = mean; }
    }
    const i = y * w + x;
    for (let c = 0; c < 3; c++) out[c][i] = pick[c];
  }
  return out;
}

const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LASHES = [[33, 246, 161, 160, 159, 158, 157, 173, 133], [263, 466, 388, 387, 386, 385, 384, 398, 362]];

// sheet: the selfie with its cut-out mask below it. Returns a canvas in the same layout. point(i): face point i, 0..1.
export function drawPortrait(sheet, point) {
  const face = { left: point(234)[0], right: point(454)[0], top: point(10)[1], bottom: point(152)[1] };
  const w = 720, h = 900, source = Object.assign(document.createElement('canvas'), { width: w, height: h * 2 });
  const ctx = source.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sheet, 0, 0, w, h * 2);
  const pixels = ctx.getImageData(0, 0, w, h * 2), data = pixels.data, size = w * h;
  let rgb = [0, 1, 2].map((c) => Float32Array.from({ length: size }, (_, i) => data[i * 4 + c] / 255));
  const mask = blur(Float32Array.from({ length: size }, (_, i) => data[(size + i) * 4] / 255), w, h, 2);

  // Even out the light, measured on the face.
  const light = [];
  for (let y = Math.round(face.top * h); y < face.bottom * h; y += 4) for (let x = Math.round(face.left * w); x < face.right * w; x += 4) { const i = y * w + x; light.push(rgb[0][i] * 0.3 + rgb[1][i] * 0.59 + rgb[2][i] * 0.11); }
  light.sort((a, b) => a - b);
  const middle = light[light.length >> 1] || 0.5, gamma = clamp(Math.log(0.62) / Math.log(clamp(middle, 0.05, 0.95)), 0.45, 1.25);
  rgb = rgb.map((channel) => channel.map((v) => v ** gamma));

  const grey = Float32Array.from({ length: size }, (_, i) => rgb[0][i] * 0.3 + rgb[1][i] * 0.59 + rgb[2][i] * 0.11);
  const fine = blur(grey, w, h, 1), broad = blur(grey, w, h, 4), soft = blur(grey, w, h, 2), wideBlur = blur(grey, w, h, 9);
  const dabbed = dabs(dabs(rgb, w, h, 6), w, h, 4), wash = dabbed.map((channel) => blur(channel, w, h, 5));
  const colour = dabbed.map((channel, c) => channel.map((v, i) => v * 0.5 + wash[c][i] * 0.5));
  const edge = blur(mask.map((v) => (v > 0.5 ? 1 : 0)), w, h, 7);

  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grain = blur(Float32Array.from({ length: size }, random), w, h, 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, at = i * 4;
    let c = [colour[0][i], colour[1][i], colour[2][i]];
    const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    // A few flat tones, lifted towards warm paper.
    const steps = Math.round(l * 7) / 7, tone = (l * 0.85 + steps * 0.15) * 0.76 + 0.19;
    c = c.map((v, k) => { const s = l + (v - l) * 1.2; return s * tone / Math.max(l, 0.08) * 0.92 + [0.99, 0.96, 0.9][k] * 0.08; });
    // Pencil strokes in the shade.
    const wobble = Math.sin(y * 0.05) * 1.5, stroke = 0.5 + 0.5 * Math.sin((x + y + wobble) * 0.9);
    const shade = (1 - smooth(0.25, 0.55, soft[i])) * 0.16 * stroke;
    // Ink where the picture gets darker than its surroundings.
    const ink = clamp(smooth(0.018, 0.08, broad[i] - fine[i]) * 0.7 + smooth(0.06, 0.2, wideBlur[i] - fine[i]) * 0.3);
    const paper = 1 + (grain[i] - 0.5) * 0.16;
    const inside = smooth(0.4, 0.62, mask[i]);
    // A pencil outline where the person meets the paper edge.
    const outline = Math.exp(-(((mask[i] - 0.5) / 0.22) ** 2)) * 0.7;
    for (let k = 0; k < 3; k++) {
      let v = c[k] * (1 - shade);
      v = v * (1 - ink) + [0.2, 0.13, 0.12][k] * ink;
      v = v * inside + [0.995, 0.985, 0.955][k] * (1 - inside);
      v = v * (1 - outline) + [0.25, 0.17, 0.15][k] * outline;
      data[at + k] = clamp(v * paper) * 255;
    }
    const cut = smooth(0.02, 0.06, edge[i]) * 255;
    for (let k = 0; k < 3; k++) data[(size + i) * 4 + k] = cut;
  }
  ctx.putImageData(pixels, 0, 0);

  // Redraw the parts that carry the expression: warm cheeks, clear lips, lash lines.
  const px = (i) => [point(i)[0] * w, point(i)[1] * h], unit = (face.right - face.left) * w;
  const path = (list) => { ctx.beginPath(); list.forEach((i, n) => ctx[n ? 'lineTo' : 'moveTo'](...px(i))); };
  for (const i of [205, 425]) {
    const [x, y] = px(i), glow = ctx.createRadialGradient(x, y, 0, x, y, unit * 0.17);
    glow.addColorStop(0, 'rgba(232,96,84,.2)');
    glow.addColorStop(1, 'rgba(232,96,84,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - unit * 0.2, y - unit * 0.2, unit * 0.4, unit * 0.4);
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  path(LIPS);
  ctx.closePath();
  ctx.fillStyle = 'rgba(190,78,74,.27)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(92,40,36,.45)';
  ctx.lineWidth = unit * 0.007;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(52,30,27,.8)';
  ctx.lineWidth = unit * 0.013;
  for (const lid of LASHES) { path(lid); ctx.stroke(); }
  return source;
}
