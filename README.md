# Voice Postcard

Speak in your language. Your family hears it in theirs.

Built for the Sarvam Year-End Hackathon, track: **Call Family More**. Many families are split across languages: grandchildren who think in English, grandparents who are most at home in Telugu or Bengali. Voice Postcard turns a short voice note into a spoken message in the listener's language, and suggests something to ask on your next call.

## How it works

| Step | Sarvam product | File |
|---|---|---|
| Voice note to text, language detected | Saaras (`saaras:v4`) | `api/transcribe.js` |
| Tidy the message, suggest a question for the next call | Sarvam 105B (`sarvam-105b`) | `api/polish.js` |
| Translate to the listener's language | Mayura (`mayura:v1`) / Sarvam Translate (`sarvam-translate:v1`) | `api/translate.js` |
| Speak the message | Bulbul (`bulbul:v3`) | `api/speak.js` |

Postcards can be made in Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu and English.

## Run it locally

You need Node.js 20.6 or newer and a Sarvam API key. There are no packages to install.

```bash
git clone https://github.com/SathwikPerla/Sarvam-hacks.git
cd Sarvam-hacks
cp .env.example .env   # then put your key in .env
npm run dev
```

Open http://localhost:3000.

## Deploy

Import the repo in Vercel, add `SARVAM_API_KEY` as an environment variable, and deploy.

## Privacy

Recordings and text go to Sarvam AI for processing. The app itself stores nothing, and the API key stays on the server.
