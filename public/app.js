import { DESIGNS, drawLetter, toAudioFile } from './card.js';
import { createFigure } from './figure.js';

const $ = (id) => document.getElementById(id);
const LANGS = { 'hi-IN': 'Hindi · हिन्दी', 'bn-IN': 'Bengali · বাংলা', 'gu-IN': 'Gujarati · ગુજરાતી', 'kn-IN': 'Kannada · ಕನ್ನಡ', 'ml-IN': 'Malayalam · മലയാളം', 'mr-IN': 'Marathi · मराठी', 'od-IN': 'Odia · ଓଡ଼ିଆ', 'pa-IN': 'Punjabi · ਪੰਜਾਬੀ', 'ta-IN': 'Tamil · தமிழ்', 'te-IN': 'Telugu · తెలుగు', 'en-IN': 'English' };
const langName = (code) => LANGS[code]?.split(' · ')[0];
for (const [code, name] of Object.entries(LANGS)) $('target').add(new Option(name, code));
for (const [key, name] of Object.entries(DESIGNS)) {
  const label = document.createElement('label');
  label.innerHTML = `<input type="radio" name="design" value="${key}"><span class="sw d-${key}">${name}</span>`;
  $('designs').append(label);
}
document.querySelector('[name=design]').checked = true;
const picked = (name) => document.querySelector(`[name=${name}]:checked`).value;

let recorder, timer, spokenLanguage = null, clip = null, photo = null;
let made = null;   // { message, language, senderLanguage, audio, cloned }
let player = null; // Audio element for the made letter
let voiceFile = null;
let avatar = null; // { points, image } from the selfie
let figure = null; // the talking drawing on screen
let shared = null; // { id, key } while the saved copy matches the preview
let version = 0;   // goes up with every change, so a slow save cannot bring back an old link

// Messages appear next to the control they are about. On a phone the page is several screens long.
const NOTES = ['status', 'namesNote', 'selfieNote', 'madeNote', 'sendNote', 'sentNote'];
function status(message, isError = false, place = 'status') {
  for (const id of NOTES) {
    $(id).textContent = id === place ? message : '';
    $(id).classList.toggle('error', id === place && isError);
  }
}
const sendStatus = (message, isError = false) => status(message, isError, 'sendNote');
function busy(on) { for (const id of ['make', 'record', 'whatsapp', 'copy']) $(id).disabled = on; }

async function call(path, options) {
  let res;
  try { res = await fetch('/api/' + path, options); } catch { throw new Error('No connection. Check your internet and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
const post = (path, body) => call(path, body instanceof Blob
  ? { method: 'POST', headers: { 'Content-Type': body.type }, body }
  : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/* ---------- Letter preview ---------- */
function currentCard() {
  return {
    to: $('to').value.trim() || 'Ammamma',
    from: $('from').value.trim() || 'Your name',
    design: picked('design'),
    photo,
    avatar,
    language: made?.language || 'en-IN',
    message: made?.message || 'Your message will appear here in their language, and light up word by word as they listen.',
    cloned: made?.cloned,
    timings: made?.timings,
  };
}
function draw() { $('preview').replaceChildren(drawLetter(currentCard(), made && player, figure)); }
// The saved copy no longer matches, so the next send saves a new one.
function changed() { version++; setShared(null); $('sendNote').textContent = ''; draw(); }
for (const id of ['to', 'from']) $(id).oninput = changed;
$('designs').onchange = changed;

$('pickPhoto').onclick = async () => {
  if (!photo) return $('photo').click();
  photo = null;
  $('pickPhoto').textContent = 'Add a photo';
  changed();
};
$('photo').onchange = async () => {
  const file = $('photo').files[0];
  $('photo').value = '';
  if (!file) return;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    photo = canvas.toDataURL('image/jpeg', 0.78);
    $('pickPhoto').textContent = 'Remove photo';
    changed();
  } catch { status('That photo could not be opened. Try a JPG or PNG.', true); }
};

/* ---------- Talking drawing from a selfie ---------- */
let camera = null;
let attempt = 0; // goes up when the camera closes, so a cancelled selfie is dropped
function closeCamera() {
  attempt++;
  camera?.getTracks().forEach((t) => t.stop());
  camera = null;
  $('camera').hidden = true;
  $('selfie').hidden = false;
}
function removeFigure() {
  figure?.destroy();
  figure = avatar = null;
  $('selfie').textContent = 'Draw me from a selfie';
}
const selfieStatus = (message, isError = false) => status(message, isError, 'selfieNote');
$('selfie').onclick = async () => {
  if (avatar) { removeFigure(); changed(); return selfieStatus(''); }
  $('selfie').disabled = true;
  try {
    camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } });
    $('video').srcObject = camera;
    $('selfie').hidden = true;
    $('camera').hidden = false;
    await $('video').play();
    selfieStatus('Fit your face in the oval.');
    import('./selfie.js').then((m) => m.loadTools()).catch(() => {}); // get a head start; errors show after the photo
  } catch { closeCamera(); selfieStatus('I need camera access to draw you. You can send the letter without one.', true); }
  $('selfie').disabled = false;
};
addEventListener('pagehide', closeCamera);
$('cancel').onclick = () => { closeCamera(); selfieStatus(''); };
$('snap').onclick = async () => {
  const video = $('video');
  if (!video.videoWidth) return;
  const shot = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
  shot.getContext('2d').drawImage(video, 0, 0);
  video.pause();
  $('snap').disabled = true;
  const mine = attempt;
  selfieStatus('Drawing you. The first time can take a few seconds…');
  await new Promise((done) => setTimeout(done, 50)); // let the message appear first
  try {
    const { buildAvatar } = await import('./selfie.js');
    const made3d = await buildAvatar(shot);
    if (mine !== attempt) return;
    const next = await createFigure(made3d, 'Drawing of you');
    if (mine !== attempt) return next.destroy();
    figure = next;
    avatar = made3d;
    if (player) figure.attach(player, voiceFile, made.message, made.timings).catch(console.error);
    closeCamera();
    $('selfie').textContent = 'Remove my drawing';
    changed();
    selfieStatus('Your drawing is in the letter.');
  } catch (e) {
    if (mine !== attempt) return;
    selfieStatus(e.message, true);
    video.play().catch(() => {});
  } finally { $('snap').disabled = false; }
};
// The figure on the letter's page colour, for the link preview.
function stillPicture() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 420 }), ctx = canvas.getContext('2d');
  ctx.fillStyle = getComputedStyle(document.querySelector('.letter')).getPropertyValue('--paper');
  ctx.fillRect(0, 0, 800, 420);
  const { picture } = figure;
  ctx.drawImage(picture, 0, 30, picture.width, picture.height * 0.93, 220, 0, 360, 420);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/* ---------- Recording ---------- */
// Any browser recording -> 24 kHz mono WAV, which every Sarvam speech API accepts.
async function toSamples(blob) {
  const context = new AudioContext();
  try {
    const source = await context.decodeAudioData(await blob.arrayBuffer());
    const offline = new OfflineAudioContext(1, Math.ceil(source.duration * 24000), 24000);
    const node = offline.createBufferSource();
    node.buffer = source;
    node.connect(offline.destination);
    node.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally { context.close(); }
}
function toWav(samples) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const write = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true); view.setUint32(28, 48000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([view], { type: 'audio/wav' });
}
const toBase64 = (blob) => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result.split(',')[1]);
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});
function setOwnVoice(newClip) {
  clip = newClip;
  const own = document.querySelector('[name=voice][value=own]');
  own.disabled = !clip;
  if (clip) own.checked = true;
  else if (own.checked) document.querySelector('[name=voice][value=priya]').checked = true;
  $('voiceHint').textContent = clip ? 'Your voice, speaking their language.' : 'Record at least 5 seconds to use your own voice.';
}

$('record').onclick = async () => {
  if (recorder?.state === 'recording') return recorder.stop();
  if (camera) closeCamera();
  busy(true);
  player?.pause();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
    busy(false);
    return status('I need microphone access to record. You can also type your message.', true);
  }
  try {
    recorder = new MediaRecorder(stream);
    recorder.start();
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    busy(false);
    return status('Recording is not supported here. Please type your message.', true);
  }
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = async () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    $('record').classList.remove('on');
    $('record').textContent = 'Record again';
    busy(true);
    status('Listening to you…');
    try {
      const samples = await toSamples(new Blob(chunks, { type: recorder.mimeType })).catch(() => { throw new Error('That was too short to hear. Please record again.'); });
      // Speech recognition can invent words from silence, so check for sound first.
      if (!samples.some((s) => Math.abs(s) > 0.01)) throw new Error('I could not hear anything. Check your microphone and try again.');
      const heard = await post('transcribe', toWav(samples));
      setOwnVoice(samples.length >= 24000 * 5 ? await toBase64(toWav(samples.subarray(0, 24000 * 14))) : null);
      $('text').value = heard.text;
      spokenLanguage = heard.language;
      status(`Heard ${langName(heard.language) || 'you'}. Fix anything that looks wrong, then make your letter.`);
    } catch (e) { status(e.message, true); }
    busy(false);
  };
  let left = 28;
  const tick = () => { $('record').textContent = `Stop recording (${left}s left)`; if (left-- <= 0 && recorder.state === 'recording') recorder.stop(); };
  tick();
  timer = setInterval(tick, 1000);
  $('record').classList.add('on');
  $('record').disabled = false;
  status('Recording. Talk as if they were on the phone.');
};
// Typing may change the language, so detect it again.
$('text').oninput = () => { spokenLanguage = null; };

/* ---------- Making the letter ---------- */
$('make').onclick = async () => {
  const text = $('text').value.trim();
  if (!text) return status('Record or type a message first.', true);
  const target = $('target').value, voice = picked('voice');
  if (camera) closeCamera();
  busy(true);
  player?.pause();
  try {
    status('Tidying up your words…');
    const polished = await post('polish', { text });
    status(`Writing it in ${langName(target)}…`);
    const translated = await post('translate', { text: polished.message, source: spokenLanguage, target, gender: $('gender').value });
    status(voice === 'own' ? `Teaching your voice ${langName(target)}…` : 'Recording the letter…');
    const spoken = await post('speak', { text: translated.text, language: target, voice, clip: voice === 'own' ? clip : undefined });

    made = { message: translated.text, language: target, senderLanguage: translated.source, audio: spoken.audio, cloned: spoken.cloned, timings: spoken.timings };
    const file = toAudioFile(spoken.audio);
    if (player) URL.revokeObjectURL(player.src);
    player = new Audio(URL.createObjectURL(file));
    voiceFile = file;
    figure?.attach(player, file, made.message, made.timings).catch(console.error);
    $('download').href = player.src;
    $('starter').textContent = polished.callStarter;
    $('starterBox').hidden = !polished.callStarter;
    $('send').hidden = false;
    changed();
    status(voice === 'own' && !spoken.cloned ? 'Your letter is ready. I could not copy your voice this time, so Priya is speaking. A longer, quieter recording helps.' : 'Your letter is ready. Press play to hear it.', false, 'madeNote');
    $('madeNote').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } catch (e) { status(e.message, true); }
  busy(false);
};

/* ---------- Letters already sent ---------- */
// Delete keys live only in this browser.
function sentLetters() { try { return JSON.parse(localStorage.getItem('sent')) || []; } catch { return []; } }
function remember(list) {
  try { localStorage.setItem('sent', JSON.stringify(list)); } catch { /* private browsing */ }
  showSent(list);
}
function showSent(list) {
  $('sentBox').hidden = !list.length;
  $('sent').replaceChildren(...list.map((letter) => {
    const row = document.createElement('li');
    const link = Object.assign(document.createElement('a'), { href: `/c/${letter.id}`, textContent: `${letter.to}, ${new Date(letter.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` });
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Delete' });
    button.setAttribute('aria-label', `Delete the letter to ${letter.to}`);
    button.onclick = async () => {
      button.disabled = true;
      try {
        await call(`card?id=${letter.id}`, { method: 'DELETE', headers: { 'x-card-key': letter.key } });
        if (shared?.id === letter.id) setShared(null);
        remember(sentLetters().filter((l) => l.id !== letter.id));
        status('Deleted. That link no longer works.', false, 'sentNote');
      } catch (e) { button.disabled = false; status(e.message, true, 'sentNote'); }
    };
    row.append(link, button);
    return row;
  }));
}
showSent(sentLetters());

/* ---------- Sending ---------- */
function hasNames() {
  const missing = ['to', 'from'].find((id) => !$(id).value.trim());
  if (!missing) return true;
  status('Add both names, then send your letter.', true, 'namesNote');
  $(missing).focus({ preventScroll: true });
  $(missing).scrollIntoView({ block: 'center' });
  return false;
}
const linkFor = (id) => `${location.origin}/c/${id}`;
// Once a letter is saved, a plain link replaces the send button. Browsers never block those.
function setShared(saved) {
  shared = saved;
  $('whatsapp').hidden = !!saved;
  $('openWhatsapp').hidden = !saved;
  if (saved) $('openWhatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(`${$('to').value.trim()}, ${$('from').value.trim()} sent you a letter you can hear.\n${linkFor(saved.id)}`);
}
async function getLink() {
  let sent = shared;
  if (!sent) {
    sendStatus('Sealing your letter…');
    const started = version, to = $('to').value.trim();
    sent = await post('card', { ...made, to, from: $('from').value, design: picked('design'), photo, avatar: avatar && { ...avatar, still: stillPicture() } });
    if (started === version) setShared(sent);
    remember([...sentLetters(), { ...sent, to, at: Date.now() }]);
    if (started !== version) throw new Error('You changed the letter while it was being sealed. Please try again.');
  }
  return linkFor(sent.id);
}
$('whatsapp').onclick = async () => {
  if (!hasNames()) return;
  busy(true);
  try {
    await getLink();
    // Safari may block this because the save came first. The Open WhatsApp link is always there as well.
    window.open($('openWhatsapp').href, '_blank');
    $('openWhatsapp').focus();
    sendStatus('Your letter is sealed. If WhatsApp did not open, tap Open WhatsApp.');
  } catch (e) { sendStatus(e.message, true); }
  busy(false);
};
$('copy').onclick = async () => {
  if (!hasNames()) return;
  busy(true);
  try {
    // Safari only allows copying that starts inside the tap, so hand it the pending link.
    const pending = getLink();
    let copied = null;
    try { copied = navigator.clipboard.write([new ClipboardItem({ 'text/plain': pending.then((l) => new Blob([l], { type: 'text/plain' })) })]).then(() => true, () => false); } catch { /* older browser */ }
    const link = await pending;
    const done = (await copied) || await navigator.clipboard.writeText(link).then(() => true, () => false);
    sendStatus(done ? 'Link copied.' : `Copy this link: ${link}`);
  } catch (e) { sendStatus(e.message, true); }
  busy(false);
};

/* ---------- Replying to a letter ---------- */
const reply = new URLSearchParams(location.hash.slice(1));
if (reply.has('to')) {
  $('to').value = reply.get('to').slice(0, 40);
  $('from').value = (reply.get('from') || '').slice(0, 40);
  if (LANGS[reply.get('lang')]) $('target').value = reply.get('lang');
  history.replaceState(null, '', '/');
}
draw();
