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

// Mouth shape for every frame. samples: the voice, used only to keep the mouth shut in silence.
export function mouthTrack(message, timings, samples, rate) {
  const duration = samples.length / rate, count = Math.ceil(duration * FPS) + 1, hop = rate / FPS;
  const loud = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    const from = Math.max(0, Math.round((f - 1) * hop)), to = Math.min(samples.length, Math.round((f + 1) * hop));
    for (let i = from; i < to; i++) sum += samples[i] ** 2;
    loud[f] = Math.sqrt(sum / Math.max(1, to - from));
  }
  const peak = [...loud].sort((a, b) => a - b)[Math.floor(count * 0.92)] || 1;

  const words = message.split(/\s+/).filter(Boolean), times = wordTimes(words, timings, duration);
  const keys = [[0, 0, 0]]; // time, open, wide
  words.forEach((word, w) => {
    const shapes = shapesOf(word), [start, end] = times[w];
    if (!shapes.length || end <= start) return;
    const total = shapes.reduce((n, s) => n + s[2], 0);
    if (start - keys.at(-1)[0] > 0.18) keys.push([keys.at(-1)[0] + 0.09, 0, 0], [start - 0.05, 0, 0]);
    let t = start;
    shapes.forEach(([open, wide, length], i) => {
      const span = (end - start) * length / total;
      // Tongue and throat sounds take on the shape of the vowel beside them. Lip sounds never do.
      const near = shapes[i + 1] ?? shapes[i - 1];
      const loose = near && (shapes[i] === TONGUE || shapes[i] === BACK);
      const o = loose ? (open + near[0] * 0.5) / 1.5 : open, d = loose ? (wide + near[1]) / 2 : wide;
      if (span > 0.09 || shapes[i] === LIPS) keys.push([t + span * 0.3, o, d], [t + span * 0.7, o, d]);
      else keys.push([t + span / 2, o, d]);
      t += span;
    });
  });
  keys.push([keys.at(-1)[0] + 0.1, 0, 0]);

  const open = new Float32Array(count), wide = new Float32Array(count);
  for (let f = 0, k = 0; f < count; f++) {
    const t = f / FPS + 0.03; // lips move just before the sound
    while (k < keys.length - 2 && keys[k + 1][0] <= t) k++;
    const [t0, o0, w0] = keys[k], [t1, o1, w1] = keys[k + 1];
    let m = clamp((t - t0) / (t1 - t0 || 1));
    m = m * m * (3 - 2 * m);
    const voiced = clamp((loud[f] / peak - 0.03) / 0.12);
    open[f] = (o0 + (o1 - o0) * m) * voiced;
    wide[f] = (w0 + (w1 - w0) * m) * (0.4 + 0.6 * voiced);
  }
  return { open, wide };
}
