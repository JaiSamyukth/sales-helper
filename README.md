# Sales Helper

Talk to your client; the answer from your brochures appears on your laptop.

Sales Helper listens to your microphone the whole time you are on a call. When you repeat the client's question out loud ("you want to know about detailing?", "what does ceramic coating do?"), it finds that part of your PDFs and shows it, usually before you finish the sentence.

It runs **completely offline**. Speech recognition, PDF reading and search all happen on your laptop. Nothing is uploaded, there is no account, and it costs nothing. Internet is needed only once, for the first setup.

## Start it

**Windows:** unzip the folder and double-click `start.bat`. That is the only step.

The first time, it downloads what it needs into the folder (Node.js, the app's packages and two speech models, about 150 MB in total) and then opens the app. Nothing is installed on the PC and no admin rights are needed. From the second time on it starts in a few seconds with no internet.

**macOS / Linux:** install [Node.js](https://nodejs.org) 18 or newer, then run `./start.sh`.

Your browser opens at `http://localhost:4173`. Use **Chrome or Edge**, and click **Allow** when it asks for the microphone. Keep the black window open while you use the app; close it to stop.

## Use it

1. Click **Add PDFs** (or drop files on the window) and add your brochures. They are remembered next time. A sample is in `samples/sample-brochure.pdf`.
2. Talk. The green **Listening** dot and the level bar show the mic is live.
3. Repeat the client's question, and the answer appears with the brochure page beside it.

### When it switches and when it stays

The app uses two signals. Timing and silence play no part.

| What you say | What happens |
|---|---|
| A question about a **different** topic: "you want to know about pricing", "what does X do", "how much is…", "and what about marketing" | The view **switches** to that answer |
| You explain the answer on screen, even if you name other topics on the way ("the gold package includes detailing and wax") | The view **stays**. Topics you named appear as small chips at the top |
| A question about the topic already on screen ("how long does the detailing take") | The view **stays** |
| Something that isn't in your brochures | Nothing changes |

### If it guesses wrong

| Do this | To |
|---|---|
| Tap **Right Ctrl** | Go to the first suggestion chip |
| Press **1**–**4**, or click a chip | Go to that chip |
| Press **Backspace** | Go back to the previous answer |
| Press **/** and type | Search by typing |

Click the **Listening** button to pause the microphone, and again to resume.

## Things to know

- **Speech model.** The menu at the top switches between *English (India)* and *English (US)*. It starts on English (US). Try both with your own voice and keep the one that hears you better. Your choice is remembered.
- **Microphone.** A quiet room and the laptop mic work. A headset mic works better.
- **Scanned PDFs.** The app reads the text inside a PDF. Pages that are only pictures (scans, or brochures exported as images) have no text to search, and the app tells you which files have such pages.
- **Unusual product names.** The speech models know ordinary English words. An invented brand name may be misheard; the search tolerates small mishearings ("ceramic coding" still finds *Ceramic Coating*), and the typed search always works.
- **Answers follow your headings.** Each heading in a brochure, with the text under it, is one answer. A page with no headings is one answer.

## For developers

```bash
npm install
npm run setup   # downloads the speech models into models/
npm start       # http://localhost:4173
npm test
```

- `public/core/engine.js` decides switch / stay / suggest for everything heard.
- `public/core/sections.js` splits PDF text into answers; `public/core/search.js` is the in-memory index (MiniSearch).
- `public/app.js` wires the microphone (Vosk, in WebAssembly) and pdf.js to the screen.
- `server/server.js` is a static file server bound to `127.0.0.1`.
