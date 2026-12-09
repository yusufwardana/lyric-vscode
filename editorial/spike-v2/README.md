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
- Allowed motions: `fade`, `mask-reveal`, `word-stagger`, `hard-cut`, `punchline-hold`, `glitch`, `scale-punch`, `char-stagger`.

## Efek baru (Des 2026)

- **`glitch`** — glitch halus dan jarang: bayangan merah bergeser beberapa
  piksel hanya di dua jendela singkat per scene (30–33% dan 68–71% durasi
  scene), ditentukan dari waktu dan indeks scene — deterministik, bukan acak
  tiap frame. Di luar jendela tidak ada glitch. Teks tetap terbaca.
- **`scale-punch`** — teks masuk dengan scale 0.92 → 1.0 (easeOut, 25%
  awal scene) di sekitar titik jangkar baris, jadi posisi akhir teks sama
  persis dengan motion lain dan tidak ada clipping.
- **`char-stagger`** — animasi per huruf (30 ms/karakter, reveal 150
  ms/karakter). Hanya untuk baris pendek: validator menolak baris lebih dari
  12 karakter — tanpa fallback diam-diam. Lihat `tests/editorial-effects.test.mjs`.

## Validation

The timeline validator checks version, canvas size, unique scene IDs, valid sequential intervals, required text, supported layout/motion values, hold duration, and total duration consistency.

Voice-over alignment and MP4 export are intentionally not part of v2.
