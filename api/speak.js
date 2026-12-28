import { callSarvam, handle, readJson, requireText, SPOKEN, UserError } from '../lib/sarvam.js';

const VOICES = ['priya', 'shubh'];

// Speak in the sender's own voice, copied from their recording (Sarvam voice cloning).
// The clip is sent with this one request; no voice profile is saved.
async function speakAsSender(text, language, clip) {
  const form = new FormData();
  form.append('ref_audio', new Blob([Buffer.from(clip, 'base64')], { type: 'audio/wav' }), 'voice.wav');
  form.append('text', text);
  form.append('language_code', language);
  form.append('output_audio_codec', 'mp3');
  form.append('remove_background_noise', 'true');
  return (await callSarvam('/voices/clone', form, 30000)).audio_b64;
}

// Speak in a ready-made voice (Bulbul).
async function speakAsNarrator(text, language, voice) {
  const out = await callSarvam('/text-to-speech', {
    text,
    language_code: language,
    model: 'bulbul:v3',
    speaker: VOICES.includes(voice) ? voice : VOICES[0],
    pace: 0.95,
    output_audio_codec: 'mp3',
  }, 25000);
  return out.audios?.[0];
}

// Translated message -> MP3. Returns cloned: false when a ready-made voice was used.
export const POST = handle(async (request) => {
  const body = await readJson(request);
  const text = requireText(body.text, 2500);
  if (!SPOKEN.includes(body.language)) throw new UserError('Please choose a supported language.');

  const clip = body.clip;
  if (typeof clip === 'string' && clip.length < 2_000_000 && text.length <= 1000) {
    try {
      const audio = await speakAsSender(text, body.language, clip);
      if (audio) return { audio, cloned: true };
    } catch (err) {
      console.error('Voice cloning failed, using a ready-made voice:', err.message);
    }
  }
  const audio = await speakAsNarrator(text, body.language, body.voice);
  if (!audio) throw new UserError('No audio came back. Please try again.', 502);
  return { audio, cloned: false };
});
