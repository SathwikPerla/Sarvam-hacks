// Cuts the person out of their picture, with a white paper edge. The picture's own colours are left alone.
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const PAPER = [254, 251, 244];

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

// sheet: the picture with its cut-out mask below it. Returns a canvas in the same layout.
export function cutOut(sheet) {
  const w = 720, h = 900, size = w * h, result = Object.assign(document.createElement('canvas'), { width: w, height: h * 2 });
  const ctx = result.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sheet, 0, 0, w, h * 2);
  const pixels = ctx.getImageData(0, 0, w, h * 2), data = pixels.data;
  const mask = blur(Float32Array.from({ length: size }, (_, i) => data[(size + i) * 4] / 255), w, h, 2);
  const edge = blur(mask.map((v) => (v > 0.5 ? 1 : 0)), w, h, 7);
  for (let i = 0; i < size; i++) {
    const inside = smooth(0.4, 0.75, mask[i]), cut = smooth(0.02, 0.06, edge[i]) * 255;
    for (let k = 0; k < 3; k++) {
      data[i * 4 + k] = data[i * 4 + k] * inside + PAPER[k] * (1 - inside);
      data[(size + i) * 4 + k] = cut;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return result;
}
