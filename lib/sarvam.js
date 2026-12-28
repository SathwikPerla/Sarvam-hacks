// Shared helpers for calling Sarvam APIs. The key stays on the server.
const BASE = 'https://api.sarvam.ai';

// Languages that Bulbul (text to speech) can speak.
export const SPOKEN = ['bn-IN', 'en-IN', 'gu-IN', 'hi-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN'];

export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function callSarvam(path, body, timeoutMs = 50000) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new UserError('The server has no SARVAM_API_KEY set.', 500);
  const isForm = body instanceof FormData;
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'api-subscription-key': key, ...(isForm ? {} : { 'Content-Type': 'application/json' }) },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    console.error('Sarvam error', path, res.status, (await res.text()).slice(0, 500));
    if (res.status === 429) throw new UserError('Too many requests right now. Please try again in a minute.', 429);
    throw new UserError(`Sarvam could not process this (${res.status}). Please try again.`, 502);
  }
  return res.json();
}

// Wraps a handler so every failure becomes a readable JSON error.
export const handle = (fn) => async (request) => {
  try {
    return Response.json(await fn(request));
  } catch (err) {
    if (err instanceof UserError) return Response.json({ error: err.message }, { status: err.status });
    console.error(err);
    return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
};

export async function readJson(request) {
  try {
    return (await request.json()) ?? {};
  } catch {
    throw new UserError('Invalid request.');
  }
}

export function requireText(value, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new UserError('The message is empty.');
  if (text.length > max) throw new UserError(`Please keep the message under ${max} characters.`);
  return text;
}
