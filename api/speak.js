import { callSarvam, handle, readJson, requireText, SPOKEN, UserError } from '../lib/sarvam.js';

const VOICES = ['priya', 'shubh'];

// Translated message -> MP3 voice postcard (Bulbul).
export const POST = handle(async (request) => {
  const body = await readJson(request);
  const text = requireText(body.text, 2500);
  if (!SPOKEN.includes(body.language)) throw new UserError('Please choose a supported language.');
  const out = await callSarvam('/text-to-speech', {
    text,
    language_code: body.language,
    model: 'bulbul:v3',
    speaker: VOICES.includes(body.voice) ? body.voice : VOICES[0],
    pace: 0.95,
    output_audio_codec: 'mp3',
  });
  if (!out.audios?.[0]) throw new UserError('No audio came back. Please try again.', 502);
  return { audio: out.audios[0] };
});
