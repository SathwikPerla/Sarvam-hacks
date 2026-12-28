import { callSarvam, handle, readJson, requireText, SPOKEN, UserError } from '../lib/sarvam.js';

// Message -> the family member's language (Mayura, or Sarvam Translate for languages Mayura lacks).
export const POST = handle(async (request) => {
  const body = await readJson(request);
  const text = requireText(body.text, 1000);
  const target = body.target;
  if (!SPOKEN.includes(target)) throw new UserError('Please choose a supported language.');

  // Typed messages have no detected language yet.
  let source = body.source;
  if (typeof source !== 'string' || !/^[a-z]{2,3}-IN$/.test(source)) {
    source = (await callSarvam('/text-lid', { input: text })).language_code;
  }
  if (!source) throw new UserError('I could not tell which language this is. Please add a few more words.');
  if (source === target) return { text, source };

  const colloquial = SPOKEN.includes(source);
  const out = await callSarvam('/translate', {
    input: text,
    source_language_code: source,
    target_language_code: target,
    model: colloquial ? 'mayura:v1' : 'sarvam-translate:v1',
    mode: colloquial ? 'modern-colloquial' : 'formal',
  });
  return { text: out.translated_text, source };
});
