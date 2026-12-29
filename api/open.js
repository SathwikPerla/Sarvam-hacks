import { readCard } from '../lib/cards.js';

const SITE = 'https://bolchitthi.vercel.app';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The page behind a shared link. Rendered here so WhatsApp can show names in its preview.
export async function GET(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id') ?? url.pathname.match(/^\/c\/([\w-]+)$/)?.[1];
  let card = null;
  let failed = false;
  try {
    card = await readCard(id);
  } catch (err) {
    console.error(err);
    failed = true;
  }
  const title = card ? `${card.to}, a letter from ${card.from}` : 'BolChitthi';
  const missing = failed ? 'This letter could not be opened right now. Please try again.' : 'This letter does not exist, or its sender deleted it.';
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="robots" content="noindex">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="Open it to hear the message in your language.">
<meta property="og:image" content="${card?.avatar ? `${SITE}/api/still?id=${esc(id)}` : `${SITE}/og-${card ? card.design : 'inland'}.jpg`}">
<meta property="og:image:width" content="${card?.avatar ? 800 : 1200}">
<meta property="og:image:height" content="${card?.avatar ? 420 : 630}">
<link rel="icon" href="/icon.svg">
<link rel="stylesheet" href="/card.css">
</head>
<body class="reader ${card ? 'd-' + card.design : 'd-inland'}">
${card ? `<main id="reader" data-id="${esc(id)}"></main><script type="module" src="/open.js"></script>` : `<main class="missing"><p>${missing}</p><a class="btn" href="/">Send a letter of your own</a></main>`}
</body>
</html>`;
  return new Response(html, {
    status: card ? 200 : failed ? 500 : 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}
