// Draws a letter and plays it, lighting up the words as they are spoken.
import { wordTimes } from './lips.js';

export const DESIGNS = { inland: 'Inland letter', marigold: 'Marigold', monsoon: 'Monsoon', truck: 'Truck art' };
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l14 8-14 8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
};
const STAMPS = {
  inland: '<path d="M8 40h36M12 40V24l14-10 14 10v16M21 40V29h10v11" fill="none" stroke="#fff" stroke-width="3"/>',
  marigold: '<g fill="#ffc21a"><circle cx="26" cy="18" r="8"/><circle cx="38" cy="29" r="8"/><circle cx="33" cy="43" r="8"/><circle cx="19" cy="43" r="8"/><circle cx="14" cy="29" r="8"/></g><circle cx="26" cy="32" r="8" fill="#fff0c9"/>',
  monsoon: '<path d="M8 32a18 18 0 0 1 36 0z" fill="#fff"/><path d="M26 32v14q0 5 5 5t5-5" fill="none" stroke="#fff" stroke-width="3"/>',
  truck: '<path d="M26 12l5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1z" fill="#ffd52e"/>',
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export function toAudioFile(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new File([bytes], 'bolchitthi.mp3', { type: 'audio/mpeg' });
}

// 24 kHz mono samples -> WAV file.
export function toWav(samples) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const write = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true); view.setUint32(28, 48000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([view], { type: 'audio/wav' });
}

// The letter's voice, evened out and louder, as an uncompressed file that phones start and play without hiccups.
export async function loudVoice(base64) {
  const original = toAudioFile(base64);
  const louder = (async () => {
    const decoded = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await original.arrayBuffer());
    const offline = new OfflineAudioContext(1, decoded.length, 24000), source = offline.createBufferSource(), press = offline.createDynamicsCompressor();
    source.buffer = decoded;
    Object.entries({ threshold: -26, knee: 12, ratio: 5, attack: 0.004, release: 0.18 }).forEach(([k, v]) => { press[k].value = v; });
    source.connect(press).connect(offline.destination);
    source.start();
    const samples = (await offline.startRendering()).getChannelData(0);
    let sum = 0, n = 0;
    for (const s of samples) if (Math.abs(s) > 0.02) { sum += s * s; n++; }
    const gain = Math.min(8, 0.42 / (Math.sqrt(sum / (n || 1)) || 1));
    return toWav(samples.map((s) => Math.tanh(s * gain * 1.1) * 0.98));
  })().catch((err) => { console.error(err); return original; });
  return Promise.race([louder, new Promise((done) => setTimeout(done, 3000, original))]);
}

// card: { to, from, message, language, design, photo, cloned, createdAt }. audio: an Audio element, or null for a preview.
// figure: the sender's talking drawing, if they made one.
export function drawLetter(card, audio, figure) {
  const root = el('article', `letter d-${card.design}`);
  const top = el('div', 'lt-top');
  const post = el('div', 'lt-post');
  const mark = el('div', 'lt-mark');
  const date = card.createdAt ? new Date(card.createdAt) : new Date();
  mark.append(el('span', '', date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase()), el('span', '', String(date.getFullYear())));
  const stamp = el('div', 'lt-stamp');
  stamp.innerHTML = `<svg viewBox="0 0 52 64" aria-hidden="true">${STAMPS[card.design]}</svg>`;
  post.append(mark, stamp);
  post.setAttribute('aria-hidden', 'true');
  top.append(el('p', 'lt-to', card.to), post);
  root.append(top);

  if (figure) {
    root.append(figure.el);
    figure.start();
  } else if (card.avatar) {
    // The moving drawing is not available here, so show the still picture.
    const still = el('img', 'lt-photo');
    still.src = card.avatar.still;
    still.alt = card.from;
    root.append(still);
  }
  if (card.photo) {
    const photo = el('img', 'lt-photo');
    photo.src = card.photo;
    photo.alt = `Photo from ${card.from}`;
    root.append(photo);
  }

  const text = el('p', 'lt-text');
  text.lang = card.language;
  const words = [];
  for (const part of card.message.split(/(\s+)/)) {
    if (!part.trim()) { text.append(part); continue; }
    const span = el('span', '', part);
    words.push({ span });
    text.append(span);
  }
  root.append(text, el('p', 'lt-from', card.from));

  if (audio) {
    const player = el('div', 'lt-player');
    const button = el('button', 'lt-play');
    button.type = 'button';
    const bar = el('div', 'lt-bar');
    const fill = el('i', '');
    bar.append(fill);
    player.append(button, bar);
    root.append(player, el('p', 'lt-voice', [card.cloned ? `AI-made from ${card.from}’s own voice` : 'AI voice', card.avatar && 'Drawing made from a selfie'].filter(Boolean).join(' · ')));

    const show = () => {
      button.innerHTML = audio.paused ? ICON.play : ICON.pause;
      button.setAttribute('aria-label', audio.paused ? 'Play' : 'Pause');
      root.classList.toggle('playing', !audio.paused);
    };
    let times = null;
    const frame = () => {
      if (!times && audio.duration) times = wordTimes(words.map((w) => w.span.textContent), card.timings, audio.duration);
      const done = audio.duration ? audio.currentTime / audio.duration : 0;
      fill.style.transform = `scaleX(${done})`;
      words.forEach(({ span }, i) => span.classList.toggle('said', done === 1 || !!times && times[i][0] <= audio.currentTime + 0.05));
      if (!audio.paused) requestAnimationFrame(frame);
    };
    button.onclick = () => { audio.paused ? audio.play() : audio.pause(); };
    audio.onplay = () => { show(); frame(); };
    audio.onpause = audio.onended = () => { show(); frame(); };
    show();
    frame();
  }
  return root;
}
