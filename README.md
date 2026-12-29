# BolChitthi · बोल चिट्ठी

**A letter that speaks their language.** Speak in your language, and your family and friends hear it in theirs, in your own voice.

Live: https://bolchitthi.vercel.app

Built for the Sarvam Year-End Hackathon, track: **Call Family More**. (First shipped as "Voice Postcard".)

Many of us talk to grandparents, or to friends from other states, in a language that isn't home for one of us. BolChitthi turns a short voice note into a letter they can open, read in their own script, and hear in your voice.

## What it does

1. **Record** up to 28 seconds, in any language Sarvam understands. Typing works too.
2. **Choose** their language, one of four letter designs, and a photo if you like.
3. **Take a selfie or upload a picture** (optional) to add a paper cut-out of you that speaks the letter, with lips that follow the words.
4. **Send** a private link on WhatsApp.
5. **They open** an envelope that greets them in their language. The words light up as your voice speaks.
6. **They reply** in their voice, and you hear it in your language.

It also suggests a question to ask on your next call, so the letter leads to a conversation.

Letters can be sent in Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu and English.

## How it uses Sarvam

| Step | Sarvam product | File |
|---|---|---|
| Voice note to text, language detected | Saaras (`saaras:v4`) | `api/transcribe.js` |
| Tidy the message, suggest a question for the next call | Sarvam 105B (`sarvam-105b`) | `api/polish.js` |
| Translate to the reader's language | Mayura (`mayura:v1`) / Sarvam Translate (`sarvam-translate:v1`) | `api/translate.js` |
| Check the translation: family words, gender, script | Sarvam 105B | `api/translate.js` |
| Speak in the sender's own voice | Instant voice cloning | `api/speak.js` |
| Speak in a ready-made voice | Bulbul (`bulbul:v3`) | `api/speak.js` |
| Listen back to the finished voice: check it kept to the text (and record again if not), and time every word for the lips | Saaras word timestamps (`saaras:v4`) | `api/speak.js` |

## How the talking picture works

- `public/selfie.js` finds 468 face points in the selfie and cuts out the person, using MediaPipe in the sender's browser.
- `public/drawing.js` cuts the person out with a white paper edge and leaves the picture's colours as they are.
- `public/sketch.js` keeps the earlier drawn look for letters that were sent with it.
- `api/portrait.js` (optional, off by default) has Google's image model paint the selfie instead. Set `GEMINI_API_KEY` and `AI_PORTRAITS=on` to use it; Google charges for each picture. If it fails, the photo is used as it is. Uploaded pictures are never repainted. If you switch it on, say in the page footer that selfies go to Google.
- `public/cutting.js` plays the paper cutting scene: scissors go round the photo, the spare paper falls away, and the cut-out is left. If a painted portrait is on its way, a brush paints it in.
- `public/lips.js` moves the lips. Saaras gives the time of every word (`timestamp_granularity: word`), and the letters inside each word choose the mouth shapes. Indian scripts share one layout in Unicode, so one table covers them all: "Amma" closes the lips on the "m" in every script. Each sound is then lined up with the loudness and tone of the real audio.
- `public/figure.js` moves the lips, jaw and eyelids of the picture with WebGL.

## Run it locally

You need Node.js 24 and a Sarvam API key.

```bash
git clone https://github.com/SathwikPerla/Sarvam-hacks.git
cd Sarvam-hacks
npm install
cp .env.example .env   # then put your key in .env
npm run dev
```

Open http://localhost:3000. Making letters works with only the Sarvam key. Sharing links also needs a private Vercel Blob store: add its `BLOB_READ_WRITE_TOKEN` to `.env`.

## Deploy

Import the repo in Vercel, add `SARVAM_API_KEY`, connect a private Blob store, and deploy.

## Privacy

- Recordings and text go to Sarvam AI for processing. The API key stays on the server.
- Your voice clip is sent only with the request that makes your letter. The app does not save a voice profile.
- A letter is stored only when you send it or copy its link. Anyone with the link can open it.
- You can delete a letter from the browser that sent it.
- The selfie is processed in your browser. If painted portraits are switched on, it is also sent to Google to be painted. If you send the letter, the selfie and face points are stored with it, and the cut-out shows in the link preview. MediaPipe sends usage statistics to Google, not your photo.
- Letters are labelled as AI-made. Use only your own voice and face.
