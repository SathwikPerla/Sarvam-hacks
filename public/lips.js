// Turns the words of a letter into mouth shapes over time, in any of the letter's languages.
// Word times come from Saaras. Inside a word, the letters themselves decide the shapes.
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const FPS = 50;

// Mouth shapes: [open 0..1, wide -1 (rounded) .. 1 (stretched), relative length]
const A = [0.62, 0.1, 1], AA = [1, 0.05, 1.6], I = [0.28, 0.9, 1], II = [0.3, 1, 1.5], U = [0.26, -0.9, 1], UU = [0.26, -1, 1.5], E = [0.5, 0.7, 1.4], O = [0.58, -0.75, 1.4];
const LIPS = [0, 0, 0.9], BITE = [0.08, 0.25, 0.8], TEETH = [0.16, 0.45, 0.9], SH = [0.2, -0.45, 0.9], TONGUE = [0.26, 0.2, 0.7], BACK = [0.32, 0, 0.7], YA = [0.25, 0.7, 0.6];

// Indian scripts share one layout in Unicode, so the last 7 bits name the same sound in all of them.
const VOWELS = { 0x05: A, 0x06: AA, 0x07: I, 0x08: II, 0x09: U, 0x0a: UU, 0x0b: I, 0x0d: E, 0x0e: E, 0x0f: E, 0x10: [A, I], 0x11: O, 0x12: O, 0x13: O, 0x14: [A, U] };
const SIGNS = { 0x3e: AA, 0x3f: I, 0x40: II, 0x41: U, 0x42: UU, 0x43: I, 0x45: E, 0x46: E, 0x47: E, 0x48: [A, I], 0x49: O, 0x4a: O, 0x4b: O, 0x4c: [A, U], 0x57: [A, U] };
function consonant(k) {
  if (k >= 0x2a && k <= 0x2e) return LIPS; // pa pha ba bha ma
  if (k === 0x35) return BITE; // va
  if (k >= 0x1a && k <= 0x1e || k === 0x36 || k === 0x37) return SH; // cha group, sha
  if (k === 0x38) return TEETH; // sa
  if (k === 0x2f) return YA;
  if (k >= 0x15 && k <= 0x19 || k === 0x39) return BACK; // ka group, ha
  return TONGUE;
}
// Hindi, Bengali, Gurmukhi and Gujarati scripts drop the "a" at the end of a word.
const dropsFinalA = (code) => code < 0x0b00;

const ENGLISH = [
  [/^(tion|sion)/, [SH, A, TONGUE]], [/^(ee|ea|ie|ey)/, [II]], [/^(oo|ou|ew)/, [UU]], [/^(ow|oa|aw|au)/, [O]], [/^(ai|ay|ei)/, [E, I]], [/^igh/, [AA, I]], [/^(oy|oi)/, [O, I]],
  [/^(sh|ch)/, [SH]], [/^th/, [TEETH]], [/^(ph)/, [BITE]], [/^(ck|ng|gh)/, [BACK]], [/^wh?/, [U]], [/^qu/, [BACK, U]],
  [/^e$/, []], [/^a/, [A]], [/^e/, [E]], [/^i/, [I]], [/^y/, [I]], [/^o/, [O]], [/^u/, [A]],
  [/^[pbm]+/, [LIPS]], [/^[fv]+/, [BITE]], [/^[szx]+/, [TEETH]], [/^j/, [SH]], [/^[ckgqh]+/, [BACK]], [/^[a-z]/, [TONGUE]],
];

export function shapesOf(word) {
  const out = [];
  const add = (shape) => out.push(...(Array.isArray(shape[0]) ? shape : [shape]));
  const chars = [...word.toLowerCase().normalize('NFC')];
  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].codePointAt(0);
    if (code >= 0x0900 && code < 0x0d80) {
      const k = code & 0x7f, next = chars[i + 1]?.codePointAt(0) ?? 0, after = next & 0x7f;
      const nextIndic = next >= 0x0900 && next < 0x0d80;
      if (VOWELS[k]) add(VOWELS[k]);
      else if (SIGNS[k]) add(SIGNS[k]);
      else if (k === 0x02 || k === 0x01 || k === 0x70) add(TONGUE); // nasal
      else if (k >= 0x15 && k <= 0x39 || k >= 0x58 && k <= 0x5f || k >= 0x7a) {
        add(consonant(k));
        const joined = nextIndic && (SIGNS[after] || after === 0x4d || after === 0x3c);
        const last = !chars.slice(i + 1).some((c) => c.codePointAt(0) >= 0x0900 && c.codePointAt(0) < 0x0d80);
        if (!joined && k < 0x7a && !(last && out.length > 1 && dropsFinalA(code))) add(A);
      } else if (k === 0x3c && !(nextIndic && (SIGNS[after] || after === 0x4d))) add(A);
    } else if (/[a-z]/.test(chars[i])) {
      const rest = chars.slice(i).join('');
      const [pattern, shapes] = ENGLISH.find(([p]) => p.test(rest)) ?? [/^./, [TONGUE]];
      shapes.forEach(add);
      i += rest.match(pattern)[0].length - 1;
    } else if (/\p{N}/u.test(chars[i])) { add(TONGUE); add(E); add(TONGUE); }
  }
  return out;
}

const letters = (word) => [...word].filter((c) => /[\p{L}\p{N}\p{M}]/u.test(c)).length;

// Start and end time of each word. timings: [start, end, letters] for each word Saaras heard.
export function wordTimes(words, timings, duration) {
  const heard = timings?.length ? timings : [[duration * 0.03, duration * 0.97, 1]];
  const total = words.reduce((n, w) => n + letters(w), 0) || 1, heardTotal = heard.reduce((n, t) => n + t[2], 0) || 1;
  const same = heard.length === words.length;
  // Saaras may split or spell a word differently, so match by position in the text.
  const timeAt = (share, isEnd) => {
    let left = share * heardTotal;
    for (const [start, end, n] of heard) {
      if (left < n - 1e-6 || isEnd && left <= n + 1e-6) return start + (end - start) * clamp(left / (n || 1));
      left -= n;
    }
    return heard.at(-1)[1];
  };
  let done = 0;
  return words.map((word, i) => {
    const from = done / total;
    done += letters(word);
    return same ? [heard[i][0], heard[i][1]] : [timeAt(from, false), timeAt(done / total, true)];
  });
}

// How each kind of sound shows up in a recording: [loudness, brightness, hiss], all 0..1.
const SOUND = new Map([[A, [0.8, 0.45, 0.1]], [AA, [0.95, 0.45, 0.1]], [I, [0.65, 0.9, 0.15]], [II, [0.65, 1, 0.15]], [U, [0.6, 0.1, 0.05]], [UU, [0.6, 0.05, 0.05]], [E, [0.8, 0.75, 0.1]], [O, [0.85, 0.2, 0.05]],
  [LIPS, [0.15, 0.2, 0.05]], [BITE, [0.4, 0.4, 0.2]], [TEETH, [0.3, 0.7, 0.95]], [SH, [0.35, 0.8, 0.8]], [TONGUE, [0.4, 0.5, 0.2]], [BACK, [0.3, 0.4, 0.2]], [YA, [0.6, 0.85, 0.1]]]);

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) for (let k = 0; k < len / 2; k++) {
    const c = Math.cos(-2 * Math.PI * k / len), s = Math.sin(-2 * Math.PI * k / len);
    for (let p = k; p < n; p += len) { const q = p + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; }
  }
}
const percentile = (list, p) => { const v = [...list].sort((x, y) => x - y); return v[Math.floor((v.length - 1) * p)] ?? 0; };

// Loudness, brightness and hiss of the voice, frame by frame.
function listen(samples, rate) {
  const count = Math.ceil(samples.length / rate * FPS) + 1, hop = rate / FPS, N = 512;
  const loud = new Float32Array(count), bright = new Float32Array(count), hiss = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    const re = new Float32Array(N), im = new Float32Array(N), from = Math.round(f * hop - N / 2);
    let sum = 0;
    for (let i = 0; i < N; i++) { const v = samples[from + i] || 0; sum += v * v; re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); }
    fft(re, im);
    const band = (lo, hi) => { let e = 1e-9, c = 0; for (let k = Math.round(lo * N / rate); k < Math.min(N / 2, hi * N / rate); k++) { const m = Math.hypot(re[k], im[k]); e += m; c += m * k * rate / N; } return [e, c / e]; };
    loud[f] = Math.sqrt(sum / N);
    bright[f] = band(700, 3000)[1];
    hiss[f] = band(3500, 7500)[0] / band(100, 7500)[0];
  }
  const peak = percentile(loud, 0.92) || 1, spoken = [...loud.keys()].filter((f) => loud[f] > peak * 0.2);
  const level = (list) => { const v = spoken.map((f) => list[f]), lo = percentile(v, 0.08), hi = percentile(v, 0.92); return list.map((x) => clamp((x - lo) / (hi - lo || 1))); };
  return { count, peak, loud: loud.map((v) => clamp(v / peak)), bright: level(bright), hiss: level(hiss) };
}

// Split one word's frames between its sounds, choosing the split that best matches what is heard.
function fit(shapes, voice, first, last) {
  const frames = last - first, n = shapes.length;
  if (frames < n) return shapes.map((_, i) => [first + frames * i / n, first + frames * (i + 1) / n]);
  const total = shapes.reduce((sum, s) => sum + s[2], 0), cost = [], from = [];
  shapes.forEach((shape, i) => {
    const [l, b, h] = SOUND.get(shape), sums = [0];
    for (let f = 0; f < frames; f++) {
      const at = Math.min(voice.count - 1, first + f), dl = voice.loud[at] - l, db = voice.bright[at] - b, dh = voice.hiss[at] - h;
      sums.push(sums[f] + 2.2 * dl * dl + 0.9 * voice.loud[at] * db * db + 0.9 * dh * dh);
    }
    const usual = Math.max(1, frames * shape[2] / total);
    cost.push(new Float64Array(frames + 1).fill(Infinity)); from.push(new Int32Array(frames + 1));
    for (let end = i + 1; end <= frames - (n - 1 - i); end++) for (let start = i ? i : 0; start < end; start++) {
      if (i === 0 && start) break;
      const before = i ? cost[i - 1][start] : 0, odd = Math.log((end - start) / usual), c = before + sums[end] - sums[start] + 0.55 * odd * odd;
      if (c < cost[i][end]) { cost[i][end] = c; from[i][end] = start; }
    }
  });
  const out = [];
  for (let i = n - 1, end = frames; i >= 0; i--) { const start = from[i][end]; out.unshift([first + start, first + end]); end = start; }
  return out;
}

// Mouth shape for every frame, plus how strongly each moment is stressed.
export function mouthTrack(message, timings, samples, rate) {
  const voice = listen(samples, rate), { count } = voice;
  const words = message.split(/\s+/).filter(Boolean), times = wordTimes(words, timings, samples.length / rate);
  const keys = [[0, 0, 0]]; // time, open, wide
  const add = (t, open, wide) => { if (t > keys.at(-1)[0] + 1e-4) keys.push([t, open, wide]); };
  words.forEach((word, w) => {
    const shapes = shapesOf(word), [start, end] = times[w];
    if (!shapes.length || end <= start) return;
    if (start - keys.at(-1)[0] > 0.16) { add(keys.at(-1)[0] + 0.08, 0, 0); add(start - 0.05, 0, 0); }
    fit(shapes, voice, Math.round(start * FPS), Math.max(Math.round(end * FPS), Math.round(start * FPS) + 1)).forEach(([a, b], i) => {
      const [open, wide] = shapes[i], near = shapes[i + 1] ?? shapes[i - 1];
      // Tongue and throat sounds take on the shape of the vowel beside them. Lip sounds never do.
      const loose = near && near !== LIPS && (shapes[i] === TONGUE || shapes[i] === BACK);
      const o = loose ? open * 0.55 + near[0] * 0.35 : open, d = loose ? wide * 0.4 + near[1] * 0.6 : wide, t0 = a / FPS, span = (b - a) / FPS;
      if (span > 0.07 || shapes[i] === LIPS) { add(t0 + span * 0.3, o, d); add(t0 + span * 0.75, o, d); } else add(t0 + span / 2, o, d);
    });
  });
  add(keys.at(-1)[0] + 0.1, 0, 0);

  const open = new Float32Array(count), wide = new Float32Array(count), stress = new Float32Array(count);
  for (let f = 0, k = 0, s = 0; f < count; f++) {
    const t = f / FPS + 0.03; // lips move just before the sound
    while (k < keys.length - 2 && keys[k + 1][0] <= t) k++;
    const [t0, o0, w0] = keys[k], [t1, o1, w1] = keys[k + 1] ?? keys[k];
    let m = clamp((t - t0) / (t1 - t0 || 1));
    m = m * m * (3 - 2 * m);
    const heard = Math.max(voice.loud[f], voice.loud[Math.min(count - 1, f + 2)]), voiced = clamp((heard - 0.04) / 0.12);
    // Louder moments open the mouth wider, so shouting and whispering look different.
    open[f] = Math.min(1, (o0 + (o1 - o0) * m) * voiced * (0.7 + 0.45 * heard));
    wide[f] = (w0 + (w1 - w0) * m) * (0.4 + 0.6 * voiced);
    s += (voice.loud[f] ** 2 - s) * 0.09;
    stress[f] = s;
  }
  return { open, wide, stress };
}
