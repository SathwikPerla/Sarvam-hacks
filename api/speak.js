import { callSarvam, handle, readJson, requireText, SPOKEN, UserError } from '../lib/sarvam.js';

const VOICES = ['priya', 'shubh'];

// Speak in the sender's own voice, copied from their recording (Sarvam voice cloning).
// The clip is sent with this one request; no voice profile is saved.
async function speakAsSender(text, language, clip, timeout) {
  const form = new FormData();
  form.append('ref_audio', new Blob([Buffer.from(clip, 'base64')], { type: 'audio/wav' }), 'voice.wav');
  form.append('text', text);
  form.append('language_code', language);
  form.append('output_audio_codec', 'mp3');
  // Noise removal chops the voice sample, and the copy then sounds chopped too. The quality check compares the result with the text.
  form.append('enable_qc', 'true');
  return (await callSarvam('/voices/clone', form, timeout)).audio_b64;
}

// Speak in a ready-made voice (Bulbul).
async function speakAsNarrator(text, language, voice, timeout) {
  const out = await callSarvam('/text-to-speech', {
    text,
    language_code: language,
    model: 'bulbul:v3',
    speaker: VOICES.includes(voice) ? voice : VOICES[0],
    output_audio_codec: 'mp3',
  }, timeout);
  return out.audios?.[0];
}

const lettersOf = (text) => (text.toLowerCase().match(/[\p{L}\p{N}\p{M}]/gu) || []);

// How closely the spoken words follow the letter, 0..1, from the letter pairs they share.
function likeness(a, b) {
  const pairs = (list) => list.slice(1).map((c, i) => list[i] + c), left = new Map();
  for (const p of pairs(a)) left.set(p, (left.get(p) || 0) + 1);
  let shared = 0;
  for (const p of pairs(b)) if (left.get(p) > 0) { shared++; left.set(p, left.get(p) - 1); }
  return (2 * shared) / Math.max(1, a.length + b.length - 2);
}

// Saaras listens back: it gives the time of every word for the lips, and shows whether the voice kept to the text.
async function listenBack(audio, language, text, timeout) {
  try {
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(audio, 'base64')], { type: 'audio/mpeg' }), 'letter.mp3');
    form.append('model', 'saaras:v4');
    form.append('mode', 'transcribe');
    form.append('language_code', language);
    form.append('timestamp_granularity', 'word');
    const words = (await callSarvam('/speech-to-text', form, timeout)).words || [];
    const timings = words.slice(0, 600).map((w) => [w.start, w.end, lettersOf(w.text).length]).filter(([start, end, n]) => end > start && n);
    return { timings, score: likeness(lettersOf(text), lettersOf(words.map((w) => w.text).join(''))) };
  } catch (err) {
    // The letter still works without this. The lips are only less exact.
    console.error('Listening back failed:', err.message);
    return { timings: [], score: null };
  }
}

// Translated message -> MP3. Returns cloned: false when a ready-made voice was used.
export const POST = handle(async (request) => {
  const deadline = Date.now() + 54000; // Vercel stops the function at 60 s
  const left = (most) => Math.max(1000, Math.min(most, deadline - Date.now()));
  const body = await readJson(request);
  const text = requireText(body.text, 2500);
  if (!SPOKEN.includes(body.language)) throw new UserError('Please choose a supported language.');
  const { clip, language, voice } = body;
  const canClone = typeof clip === 'string' && clip.length < 2_000_000 && text.length <= 1000;

  // Now and then a voice repeats, skips or adds words. Then record it again and keep the better take.
  async function bestTake(speak) {
    let best = null;
    for (let take = 0; take < 3; take++) {
      if (best && deadline - Date.now() < 22000) break;
      let audio;
      try { audio = await speak(); } catch (err) { if (best) break; throw err; }
      if (!audio) break;
      const heard = await listenBack(audio, language, text, left(10000));
      if (!best || (heard.score ?? 0) > (best.score ?? 0)) best = { audio, ...heard };
      if (heard.score === null || heard.score > 0.7) break;
      console.error('Take', take + 1, 'strayed from the text, score', heard.score.toFixed(2));
    }
    return best;
  }

  if (canClone) {
    try {
      const take = await bestTake(() => speakAsSender(text, language, clip, left(24000)));
      if (take) return { audio: take.audio, timings: take.timings, cloned: true };
    } catch (err) {
      console.error('Voice cloning failed, using a ready-made voice:', err.message);
    }
  }
  const take = await bestTake(() => speakAsNarrator(text, language, voice, left(20000)));
  if (!take) throw new UserError('No audio came back. Please try again.', 502);
  return { audio: take.audio, timings: take.timings, cloned: false };
});
