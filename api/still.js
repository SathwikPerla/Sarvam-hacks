import { readCard } from '../lib/cards.js';

// The sender's figure as a picture, for the WhatsApp link preview.
export async function GET(request) {
  const card = await readCard(new URL(request.url).searchParams.get('id')).catch((err) => { console.error(err); return null; });
  if (!card?.avatar) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(card.avatar.still.split(',')[1], 'base64'), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
