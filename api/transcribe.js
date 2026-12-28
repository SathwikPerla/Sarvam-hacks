import { callSarvam, handle, UserError } from '../lib/sarvam.js';

// Voice note -> text, with the spoken language detected (Saaras).
export const POST = handle(async (request) => {
  const audio = await request.arrayBuffer();
  if (!audio.byteLength) throw new UserError('No audio received.');
  if (audio.byteLength > 4_000_000) throw new UserError('That recording is too large. Keep it under 30 seconds.');
  // Drop codec details such as ";codecs=opus".
  const type = (request.headers.get('content-type') || 'audio/webm').split(';')[0];
  const ext = type.includes('mp4') ? 'mp4' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : 'webm';

  const form = new FormData();
  form.append('file', new Blob([audio], { type }), `note.${ext}`);
  form.append('model', 'saaras:v4');
  form.append('mode', 'transcribe');
  form.append('language_code', 'unknown');
  const out = await callSarvam('/speech-to-text', form);
  if (!out.transcript?.trim()) throw new UserError('I could not hear any words. Please try again.');
  return { text: out.transcript.trim(), language: out.language_code };
});
