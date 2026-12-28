import { deleteCard, readCard, saveCard } from '../lib/cards.js';
import { handle, readJson, UserError } from '../lib/sarvam.js';

const idOf = (request) => new URL(request.url).searchParams.get('id');

// Save a letter and get a private link.
export const POST = handle(async (request) => saveCard(await readJson(request)));

// Read a letter.
export const GET = handle(async (request) => {
  const card = await readCard(idOf(request));
  if (!card) throw new UserError('This letter does not exist, or its sender deleted it.', 404);
  return card;
});

// Delete a letter. Only the sender's browser has the key.
export const DELETE = handle(async (request) => {
  await deleteCard(idOf(request), request.headers.get('x-card-key'));
  return { deleted: true };
});
