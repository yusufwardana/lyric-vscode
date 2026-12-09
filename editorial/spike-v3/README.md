# Editorial Studio V3 — Voice-over Driven Timeline

V3 uses the uploaded voice-over as the playback clock. The audio file stays in the browser session; it is not uploaded to the repository or server.

## Run

From repository root:

```bash
node templates/server.mjs
```

Open `http://127.0.0.1:4174/editorial/spike-v3/index.html`.

## Features

- Upload a local audio file (MP3, WAV, M4A, AAC, OGG, or browser-supported audio).
- Decode audio in-browser and read its real duration.
- Rescale scene intervals to the exact audio duration.
- Play/pause/seek audio and render frames against `audio.currentTime`.
- Analyze low-volume gaps and display silence suggestions.
- Snap existing scene cuts to nearby detected silence midpoints, subject to distance and minimum-scene constraints.
- Edit and validate JSON in the browser session.

## Important limits

Silence detection is amplitude-based, not speech recognition. It suggests pauses but cannot identify sentence or word boundaries reliably. Scene cuts still need editorial review. Audio is local to the current browser session; JSON edits are preview-only and are not saved back to GitHub. No TTS, word-level forced alignment, or MP4 export in V3.
