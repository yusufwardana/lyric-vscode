# Renderer Spike v1

A standalone, isolated Canvas 2D proof-of-concept for UNSOLICITED. It does not modify the lyric/WebGL renderer or the existing UGC pipeline.

## Run locally

From the repository root:

```bash
node templates/server.mjs
```

Open [http://127.0.0.1:4174/editorial/spike-v1/](http://127.0.0.1:4174/editorial/spike-v1/index.html).

The existing lightweight template server serves repository files and keeps the experiment isolated from the main application UI.

## Scope

- 1080 × 1920 logical canvas (9:16).
- 10-second deterministic timeline.
- Obsidian / off-white / warning red palette.
- Opening, mask reveal, word stagger, hard cut, punchline hold.
- Play, pause, restart, seek, and frame-step controls.
- No network fonts, TTS, API, FFmpeg, or production export in this spike.

## Acceptance checks

1. Canvas reports 1080 × 1920 and is displayed at 9:16.
2. Seeking to a timestamp always draws the same frame.
3. Scene labels change at 1.2s, 3.35s, 6.55s, and 8.15s.
4. Existing lyric pipeline and `templates/engine.js` remain untouched.
5. This spike is a visual proof, not an MP4 export feature.
