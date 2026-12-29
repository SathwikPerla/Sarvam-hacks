import { drawLetter, loudVoice } from './card.js';
import { createFigure } from './figure.js';

// What the reader sees, in the reader's own language.
const WORDS = {
  'en-IN': ['A letter has arrived for you', 'Tap to open', 'Reply in your voice'],
  'hi-IN': ['आपकी चिट्ठी आई है', 'खोलने के लिए छुएँ', 'अपनी आवाज़ में जवाब दें'],
  'bn-IN': ['আপনার চিঠি এসেছে', 'খুলতে ছুঁয়ে দিন', 'নিজের গলায় উত্তর দিন'],
  'gu-IN': ['તમારી ચિઠ્ઠી આવી છે', 'ખોલવા માટે અડકો', 'તમારા અવાજમાં જવાબ આપો'],
  'kn-IN': ['ನಿಮಗೆ ಪತ್ರ ಬಂದಿದೆ', 'ತೆರೆಯಲು ಮುಟ್ಟಿ', 'ನಿಮ್ಮ ಧ್ವನಿಯಲ್ಲಿ ಉತ್ತರಿಸಿ'],
  'ml-IN': ['നിങ്ങൾക്ക് ഒരു കത്ത് വന്നിട്ടുണ്ട്', 'തുറക്കാൻ തൊടൂ', 'നിങ്ങളുടെ ശബ്ദത്തിൽ മറുപടി നൽകൂ'],
  'mr-IN': ['तुमची चिठ्ठी आली आहे', 'उघडण्यासाठी स्पर्श करा', 'तुमच्या आवाजात उत्तर द्या'],
  'od-IN': ['ଆପଣଙ୍କ ଚିଠି ଆସିଛି', 'ଖୋଲିବା ପାଇଁ ଛୁଅନ୍ତୁ', 'ନିଜ ସ୍ୱରରେ ଉତ୍ତର ଦିଅନ୍ତୁ'],
  'pa-IN': ['ਤੁਹਾਡੀ ਚਿੱਠੀ ਆਈ ਹੈ', 'ਖੋਲ੍ਹਣ ਲਈ ਛੂਹੋ', 'ਆਪਣੀ ਆਵਾਜ਼ ਵਿੱਚ ਜਵਾਬ ਦਿਓ'],
  'ta-IN': ['உங்களுக்கு ஒரு கடிதம் வந்திருக்கிறது', 'திறக்கத் தொடவும்', 'உங்கள் குரலில் பதில் சொல்லுங்கள்'],
  'te-IN': ['మీకు ఉత్తరం వచ్చింది', 'తెరవడానికి తాకండి', 'మీ గొంతుతో జవాబు ఇవ్వండి'],
};
const root = document.getElementById('reader');
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

try {
  const res = await fetch(`/api/card?id=${encodeURIComponent(root.dataset.id)}`);
  const card = await res.json();
  if (!res.ok) throw new Error(card.error);
  await showEnvelope(card);
} catch (err) {
  console.error(err);
  const again = make('button', '', 'Try again');
  again.onclick = () => location.reload();
  const after = make('div', 'after');
  after.append(again);
  root.replaceChildren(make('p', 'tap', 'This letter could not be opened. Check your internet and try again.'), after);
}

async function showEnvelope(card) {
  const [arrived, tap, reply] = WORDS[card.language];
  document.documentElement.lang = card.language;
  const file = await loudVoice(card.audio);
  const audio = new Audio(URL.createObjectURL(file));
  audio.preload = 'auto';
  // Built while the envelope is on screen, so it is ready when the letter opens.
  const figureReady = card.avatar ? createFigure(card.avatar, `Drawing of ${card.from}`).then((figure) => {
    figure.attach(audio, file, card.message, card.timings).catch(console.error);
    return figure;
  }).catch((err) => { console.error(err); return null; }) : null;

  const envelope = make('button', 'envelope');
  envelope.type = 'button';
  envelope.setAttribute('aria-label', `${tap}: ${card.from}`);
  envelope.append(make('span', 'back'), make('span', 'front'), make('span', 'names', card.to), make('span', 'flap'), make('span', 'seal', [...card.from][0].toUpperCase()));
  root.append(make('h1', 'arrived', arrived), envelope, make('p', 'tap', tap));

  envelope.onclick = async () => {
    envelope.disabled = true;
    // Start silently inside the tap, so phones allow the sound after the animation.
    audio.muted = true;
    const unlocked = audio.play().then(() => { audio.pause(); }, () => {});
    envelope.classList.add('opening');
    // Never keep the letter shut because the sound is slow to load.
    await Promise.all([Promise.race([unlocked, wait(1500)]), wait(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 750)]);
    audio.muted = false;
    audio.currentTime = 0;

    const letter = drawLetter(card, audio, await Promise.race([figureReady, wait(2500)]));
    letter.classList.add('rise');
    const after = make('div', 'after');
    const back = make('a', 'btn', reply);
    // The part after # never reaches a server.
    back.href = '/#' + new URLSearchParams({ to: card.from, from: card.to, lang: card.senderLanguage });
    const own = make('a', 'small', 'Made with BolChitthi');
    own.href = '/';
    after.append(back, own);
    root.replaceChildren(letter, after);
    root.style.justifyContent = 'flex-start';
    letter.querySelector('.lt-play').focus({ preventScroll: true });
    scrollTo(0, 0);
    await wait(500);
    audio.play().catch(() => {});
  };
}
