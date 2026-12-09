# UNSOLICITED. Editorial Studio — IMPLEMENTATION

Status: terintegrasi ke server utama dan terverifikasi end-to-end (CLI + HTTP),
9 Des 2026. Branch `feature/unsolicited-editorial-studio`. Pipeline lirik tidak
diubah; editorial adalah pipeline paralel (lihat `TECHNICAL_AUDIT.md`).

## Arsitektur

```
timeline.json + voiceover (upload)
  → POST /api/editorial/prepare   (validasi timeline, ffprobe durasi audio,
                                   rescale bila selisih > 50 ms)
  → /editorial/preview.html?slug= (preview + deteksi jeda + edit JSON + simpan)
  → POST /api/editorial/generate  (spawn editorial.mjs sebagai job)
  → editorial.mjs                 (7 langkah: prepare → render → QA → report)
  → scripts/editorial_render.mjs  (Playwright frame-by-frame → FFmpeg H.264 + AAC)
  → scripts/editorial_qa.mjs      (gate JSON: readability, resolusi, fps, durasi,
                                   audio, codec, contact sheet 12 frame)
  → output/editorial/<slug>/      (MP4, REPORT.md, report.json, contact sheet)
```

Reuse dari pipeline lirik (batas jelas): job lifecycle server (`startJob`,
`statusResponse`, `cancelResponse`, `runningJob` — satu job aktif dalam satu
waktu), pola browser automation Playwright, FFmpeg/ffprobe, konvensi
`output/<slug>/` + `status.json` + `REPORT.md`.

## File

| File | Peran |
|---|---|
| `editorial.mjs` | CLI orchestrator (paralel `ugc.mjs`): `--slug --timeline --audio --title --fps 30 --out output/editorial/<slug> --smoke-frames N --force` |
| `scripts/editorial.mjs` | Helper bersama: slug, ffprobe audio/video, validasi + quality check timeline, parse/rescale/reconcile timeline, `writeStatus` |
| `scripts/editorial_render.mjs` | Renderer deterministik: static server 127.0.0.1:0, viewport 1080×1920, `__seek(t)` frame-by-frame, pipe PNG ke FFmpeg (libx264 High L4.2, CRF 18, bt709, yuv420p, faststart; AAC 192k 48 kHz) |
| `scripts/editorial_qa.mjs` | QA gate JSON (exit 1 bila ada check gagal) |
| `editorial/render.html` | Halaman render headless (import `spike-v2/renderer.mjs`, expose `window.__seek` / `window.__editorial`) |
| `editorial/preview.html` | Preview episode tersimpan: muat timeline + audio dari server, waveform + deteksi jeda sunyi (`spike-v3/audio-timeline.mjs`), snap cut ke jeda, editor JSON + simpan ke server |
| `public/editorial.html` | Wizard: judul + upload VO + textarea timeline (prefill contoh spike-v2) → prepare → generate (fps 30/60, smoke opsional) → polling status → video + contact sheet + laporan |
| `server.mjs` | Route editorial + refactor handler status/cancel lirik ke helper bersama (`statusResponse`, `cancelResponse`) |
| `tests/editorial-render.test.mjs` | Helper + render 2 dtk @30fps + CLI smoke |
| `tests/editorial-server.test.mjs` | Endpoint prepare/timeline/generate/status/jobs + penolakan input |
| `tests/editorial-renderer-v2.test.mjs` | Regresi perbaikan renderer (ruang pixel, tracking, bar punchline, overflow) |

## Endpoint server

| Method + path | Keterangan |
|---|---|
| `GET /editorial`, `GET /editorial.html` | Wizard Studio |
| `GET /editorial/preview.html` | Preview episode (`?slug=`) |
| `GET /editorial/*` | File statis eksperimen (spike-v1/v2/v3, renderer, render page); traversal ditolak |
| `GET /api/editorial/jobs` | Daftar episode editorial + job yang sedang berjalan |
| `POST /api/editorial/prepare` | Multipart `title` (wajib), `timeline` (field teks atau file, wajib), `audio` (file wav/mp3/m4a/aac/ogg, maks 50 MB, wajib). Validasi timeline, ffprobe, reconcile, simpan `timeline.json` + `voiceover.<ext>` + `prepare.json` + `status.json` (done). 409 bila job editorial dengan slug sama sedang berjalan. |
| `GET /api/editorial/jobs/:slug/timeline` | Timeline tersimpan |
| `POST /api/editorial/jobs/:slug/timeline` | Simpan timeline edit; rescale otomatis bila durasi ≠ durasi audio (respons `rescaled: true/false`). 409 bila job berjalan. |
| `POST /api/editorial/generate` | JSON `{slug, fps?, smokeFrames?}`. 404 bila belum prepare; 409 bila ada job apa pun berjalan. Spawn `editorial.mjs` kind `editorial`. |
| `GET /api/editorial/jobs/:slug/status` | Status diperkaya (`stepElapsedSec`, `alive`, `stalled`) — helper sama dengan lirik |
| `POST /api/editorial/jobs/:slug/cancel` | Batalkan job (kill process group + tandai status) |

`GET /api/jobs` (lirik) melewatkan direktori `editorial`, jadi folder editorial
tidak muncul sebagai job lirik. File hasil editorial terlayani route `/output/`
yang sudah ada.

## Perbaikan renderer (spike-v2) selama implementasi

Renderer awal menggambar teks dalam ruang ternormalisasi di bawah
`ctx.scale(1080,1920)` — transform non-uniform membuat advance glyph tidak
sebanding dengan ukuran font (baris panjang jadi bubur) dan spacing tracking
header hanya menampilkan huruf pertama. Perbaikan di
`editorial/spike-v2/renderer.mjs`: teks digambar di ruang pixel
(`drawText`/`drawTracking`/`fillRect` via helper `px()`/`py()`), `ctx.scale`
dihapus, angka layout ternormalisasi tidak berubah. Perbaikan terkait: bar
punchline mengikuti blok teks (tidak menimpa huruf pertama), scene ≥ 4 baris
digeser ke atas agar tidak menabrak footer. Perbaikan tracking yang sama
diterapkan ke `editorial/spike-v1/renderer.mjs` (spike saja; smear baris panjang
v1 dibiarkan sebagai keterbatasan spike yang diketahui).

## Verifikasi (9 Des 2026)

- `npm test`: 74 lulus, 0 gagal (termasuk 3 file tes editorial baru:
  `editorial-render`, `editorial-server`, `editorial-renderer-v2`).
- Smoke CLI episode contoh (`editorial/spike-v2/timeline.json`, 10 dtk, VO
  dummy WAV 10 dtk): MP4 1080×1920 @30fps, durasi 1 dtk (smoke 30 frame),
  QA 12/12 frame lolos.
- Render penuh 10 dtk @30fps (300 frame) via CLI: MP4 1080×1920, 30/1 fps,
  durasi 10,00 dtk, H.264 + AAC, contact sheet 12 frame — lihat REPORT di
  `output/editorial/in-this-economy-ep001/` (gitignored, lokal).
- E2E HTTP (server lokal): prepare → generate → status → MP4 + contact sheet
  berhasil; penolakan input (timeline rusak, audio hilang, format salah,
  fps invalid, slug tidak ada) terverifikasi lewat tes.

## Efek motion baru (9 Des 2026, belum di-push)

`editorial/spike-v2/renderer.mjs` (`MOTIONS` + `validateTimeline` +
`renderFrame`): `glitch`, `scale-punch`, `char-stagger` — semuanya
deterministik (frame sama di timestamp sama, tanpa `Math.random`).

- **`glitch`**: bayangan merah bergeser 4–8 px (dari indeks scene) hanya di
  jendela 30–33% dan 68–71% durasi scene; header/footer tidak ikut.
- **`scale-punch`**: scale 0.92 → 1.0 (easeOut, 25% awal scene) di sekitar
  titik jangkar baris; posisi akhir sama dengan motion lain. Dijaga dengan
  `typeof ctx.scale` agar mock lama tanpa `scale` tidak pecah.
- **`char-stagger`**: per karakter (30 ms/karakter, reveal 150 ms/karakter),
  posisi karakter diukur dulu supaya tidak bergeser. Validator menolak baris
  > 12 karakter (`CHAR_STAGGER_MAX_LINE`), tanpa fallback diam-diam.
- 5 motion lama tidak diubah. Tes: `tests/editorial-effects.test.mjs`
  (9 tes: validator, determinisme glitch/frame, posisi akhir scale-punch,
  progres per karakter, tanpa clipping). Contoh: timeline
  `editorial/spike-v2/timeline-effects.json` (satu scene per efek).
- Verifikasi: `npm test` 83 lulus, 0 gagal (74 baseline + 9 baru); render
  contoh `efek-baru-ep001` (VO v2 14,64 dtk): MP4 1080×1920 @30fps,
  14,63 dtk, QA 11/11, contact sheet diperiksa visual (glitch 1 frame,
  PUNCH! utuh, char-stagger "IN" → "IN THIS?").

## Yang belum ada (butuh keputusan / kerja lanjut)

1. **TTS** — provider belum dipilih (budget $0; jangan commit kunci/API).
   Voice-over saat ini diunggah sebagai file audio.
2. **Alignment kata** — timing scene masih manual dari timeline; belum ada
   alignment kata-ke-kata dari audio.
3. **Episode penuh 45–60 detik** — episode contoh 10 detik; belum ada episode
   produksi, belum ada end card.
4. **60 fps** — didukung (`--fps 60`, pilihan di wizard) tapi belum di-benchmark
   penuh; default 30 fps.
