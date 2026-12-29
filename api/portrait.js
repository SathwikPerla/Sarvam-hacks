// Selfie -> hand-painted ink and watercolour portrait (Google's Nano Banana image model).
// Off unless AI_PORTRAITS=on. When it is off, or fails, the app draws the portrait itself.
import { createHmac } from 'node:crypto';
import { list, put } from '@vercel/blob';
import { handle, UserError } from '../lib/sarvam.js';

const MODEL = process.env.PORTRAIT_MODEL || 'gemini-nano-banana-2.1';
const DAILY_LIMIT = Math.min(1000, Number(process.env.PORTRAIT_DAILY_LIMIT) || 100); // every picture costs money
const PERSON_LIMIT = 8; // a day, for each internet address
const isOn = () => process.env.AI_PORTRAITS === 'on';
const PROMPT = `Redraw the person in this photo as a hand-drawn ink and watercolour portrait on textured white watercolour paper.
Keep an exact likeness: the same face shape, hairstyle and hair colour, skin tone, eyebrows, eyes, nose, lips, facial hair only if present, glasses only if present, and the exact clothing colours and style.
Keep the same front-facing pose and framing: head and shoulders, centred, with space above the hair.
Style: fine black ink outlines, soft layered watercolour washes, gentle natural colours, loose painted edges at the bottom of the clothing. Calm, friendly expression with the lips closed.
Plain white paper background. Never omit or invent features. No text, labels, borders or background objects.`;

async function fromGemini(photo) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inlineData: { mimeType: 'image/jpeg', data: photo } }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5' } },
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const part = (await res.json()).candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!part) throw new Error('Gemini sent no picture');
  return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
}

export const GET = handle(async () => ({ on: isOn() }));

export const POST = handle(async (request) => {
  if (!isOn() || !process.env.GEMINI_API_KEY) throw new UserError('Painted portraits are off.', 503);
  const photo = Buffer.from(await request.arrayBuffer());
  if (photo.length < 1000 || photo.length > 1_500_000 || photo[0] !== 0xff || photo[1] !== 0xd8) throw new UserError('That photo could not be used.');
  const today = `portraits/${new Date().toISOString().slice(0, 10)}/`;
  const address = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const person = `${today}${createHmac('sha256', process.env.GEMINI_API_KEY).update(today + address).digest('hex').slice(0, 16)}/`;
  // Count first, so requests sent together cannot slip past the limits. No part of the photo is kept.
  await put(`${person}${crypto.randomUUID()}`, '1', { access: 'private', addRandomSuffix: false });
  const [everyone, mine] = await Promise.all([list({ prefix: today, limit: 1000 }), list({ prefix: person, limit: 100 })]);
  if (everyone.hasMore || everyone.blobs.length > DAILY_LIMIT || mine.blobs.length > PERSON_LIMIT) throw new UserError('No painted portraits left today.', 429);
  const image = await fromGemini(photo.toString('base64'));
  if (image.length > 4_200_000) throw new Error('Picture too large to return'); // Vercel's response limit
  return { image };
});
