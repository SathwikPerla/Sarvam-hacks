// Storage for shared letters. Each letter is one private JSON blob with an unguessable name.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { del, get, put } from '@vercel/blob';
import { SPOKEN, UserError } from './sarvam.js';

export const DESIGNS = ['inland', 'marigold', 'monsoon', 'truck'];
const pathFor = (id) => `cards/${id}.json`;
const validId = (id) => typeof id === 'string' && /^[\w-]{16}$/.test(id);
const hash = (key) => createHash('sha256').update(String(key)).digest();

function name(value, label) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!text) throw new UserError(`Please add ${label}.`);
  if (text.length > 40) throw new UserError('Please keep names under 40 characters.');
  return text;
}

const isJpeg = (value, max) => typeof value === 'string' && value.length <= max && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);

// The talking drawing: 468 face points (x, y, z), the selfie with its cut-out, and a still picture.
function checkAvatar({ points, image, still, painted }) {
  const good = Array.isArray(points) && points.length === 468 * 3 && points.every((v) => Number.isInteger(v) && Math.abs(v) <= 4096);
  if (!good || !isJpeg(image, 400_000) || !isJpeg(still, 200_000)) throw new UserError('Your drawing could not be saved. Please take the selfie again.');
  return { points, image, still, painted: painted === true };
}

export async function saveCard(body) {
  const { message, language, design, audio, photo } = body;
  const card = { from: name(body.from, 'your name'), to: name(body.to, 'their name') };
  if (typeof message !== 'string' || !message.trim() || message.length > 2500) throw new UserError('The message is missing or too long.');
  if (!SPOKEN.includes(language)) throw new UserError('Please choose a supported language.');
  if (!DESIGNS.includes(design)) throw new UserError('Please choose a design.');
  if (typeof audio !== 'string' || audio.length > 2_500_000 || !/^[A-Za-z0-9+/]+=*$/.test(audio)) throw new UserError('The voice message is missing or too large.');
  if (photo && (typeof photo !== 'string' || photo.length > 900_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo))) throw new UserError('That photo could not be used.');
  const avatar = body.avatar ? checkAvatar(body.avatar) : null;
  const okTiming = (t) => Array.isArray(t) && t.length === 3 && t.every((v) => Number.isFinite(v) && v >= 0 && v < 1000);
  const timings = Array.isArray(body.timings) && body.timings.length <= 600 && body.timings.every(okTiming) ? body.timings : [];
  const senderLanguage = SPOKEN.includes(body.senderLanguage) ? body.senderLanguage : 'en-IN';

  const id = randomBytes(12).toString('base64url');
  const key = randomBytes(18).toString('base64url');
  const data = { ...card, message, language, senderLanguage, design, audio, photo: photo || null, avatar, timings, cloned: body.cloned === true, createdAt: new Date().toISOString(), keyHash: hash(key).toString('hex') };
  await put(pathFor(id), JSON.stringify(data), { access: 'private', contentType: 'application/json', addRandomSuffix: false, cacheControlMaxAge: 60 });
  return { id, key };
}

async function load(id) {
  if (!validId(id)) return null;
  const found = await get(pathFor(id), { access: 'private', useCache: false });
  if (!found?.stream) return null;
  return new Response(found.stream).json();
}

export async function readCard(id) {
  const card = await load(id);
  if (!card) return null;
  delete card.keyHash;
  return card;
}

export async function deleteCard(id, key) {
  const card = await load(id);
  if (!card) return;
  if (!key || !timingSafeEqual(hash(key), Buffer.from(card.keyHash, 'hex'))) throw new UserError('This letter can only be deleted by its sender.', 403);
  await del(pathFor(id));
}
