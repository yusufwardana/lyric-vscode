# Editorial Scene System v2

A separate, data-driven Canvas 2D editor for UNSOLICITED. Keeps the v1 renderer untouched.

## Run

From the repository root:

```bash
node templates/server.mjs
```

Open `http://127.0.0.1:4174/editorial/spike-v2/index.html`.

## What's new

- Scene content and timing live in `timeline.json`.
- Each scene includes `id`, `startMs`, `endMs`, `role`, `voiceText`, `screenText`, `layout`, `motion`, `holdMs`, and `notes`.
- Preview scene navigation, deterministic seek, play/pause, restart, and frame-step.
- JSON editor with validation before applying changes.
- Allowed layouts: `left`, `center`, `stack`.
- Allowed motions: `fade`, `mask-reveal`, `word-stagger`, `hard-cut`, `punchline-hold`.

## Validation

The timeline validator checks version, canvas size, unique scene IDs, valid sequential intervals, required text, supported layout/motion values, hold duration, and total duration consistency.

Voice-over alignment and MP4 export are intentionally not part of v2.
