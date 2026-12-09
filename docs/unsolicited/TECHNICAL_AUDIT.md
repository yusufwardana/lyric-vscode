# Technical Audit — Existing Lyric Pipeline vs Editorial Studio

**Date:** 2026-12-09  
**Branch audited:** `feature/unsolicited-editorial-studio`  
**Audit type:** Static source review through GitHub. No application commands or tests were executed in this audit.

## Executive finding

The repository already has valuable local production infrastructure: a Node.js ESM server, a single-job queue, deterministic browser rendering, FFmpeg encoding, Playwright frame capture, output artifacts, status tracking, cancellation, and pipeline tests.

However, its creative engine is deeply specialized for lyric videos presented inside a cinematic 3D VS Code monitor. It is not a neutral motion-graphics engine. Replacing its choreography generator in place would create unnecessary regression risk.

**Recommendation:** preserve the lyric workflow intact and add a parallel UNSOLICITED editorial pipeline that reuses infrastructure at clear boundaries (job lifecycle, browser automation patterns, FFmpeg encoding, output/report conventions), while introducing its own scene schema, 2D editorial renderer, audio timing adapter, and QA rules.

## 1. Existing architecture observed

### Runtime and application

- Node.js ESM; package declares Node >=20.
- Browser UI served by a dependency-light Node HTTP server.
- Existing server listens on `127.0.0.1`.
- One active generation job at a time.
- Jobs run as child Node processes; status is persisted to JSON.
- API supports job listing, preparation, generation, status, cancellation, and output file serving.
- Output files are served with range-request support, useful for browser video playback.

### Existing production pipeline

Observed from `ugc.mjs`, scripts, and vendor tools:

1. Fetch/download audio (yt-dlp or supplied audio).
2. Resolve synced lyrics through LRCLIB or a supported fallback.
3. Select a clip window.
4. Extract beat/envelope information.
5. Transcribe/align words using faster-whisper.
6. Generate `choreography.js`.
7. Run the lyric-specific choreography quality gate.
8. Start a local preview server and capture a contact sheet with Playwright.
9. Render frames in headless Chromium and encode with FFmpeg.
10. Prepare TikTok output, verify media, and write reports.

The existing pipeline is not just a UI template; it contains a full audio/lyrics acquisition and alignment workflow.

## 2. Component compatibility assessment

| Component | Existing responsibility | Editorial reuse |
|---|---|---|
| `server.mjs` | Local HTTP server, job queue, status, cancellation, output serving, LRCLIB routes | Reuse lifecycle patterns; add isolated editorial endpoints rather than changing lyric routes |
| `ugc.mjs` | Song/lyrics/audio acquisition and lyric video orchestration | Do not repurpose; create a separate editorial orchestrator |
| `generate_choreography.mjs` | Maps LRCLIB lyrics to Whisper word timings, then emits IDE choreography | Do not reuse as-is; lyric assumptions are pervasive |
| `templates/engine.js` | WebGL2 3D monitor, IDE composition, camera simulation, cinematic post-processing | Keep for lyric mode; create a dedicated 2D editorial engine |
| `vendor/render_120fps.mjs` | Deterministic browser frame capture + FFmpeg mux/encode | Reuse the proven frame-pipe pattern, but parameterize renderer URL, dimensions, FPS, duration, and audio validation for editorial mode |
| `scripts/qa_capture.mjs` | Chooses frames from lyric line/token and camera metadata | Reuse Playwright capture pattern; create scene-aware editorial QA |
| `scripts/pipeline_cache.mjs` | Caching and media/pipeline helper functions | Review individual functions before reuse; avoid coupling editorial cache keys to lyric/Whisper inputs |
| `tests/*` | Node test suite for lyric generation, server, wizard lifecycle, and pipeline | Preserve as regression suite; add separate editorial tests |

## 3. Why the choreography generator is not reusable as-is

The generator's core input contract is lyric-centric:

- `lyricsLines` from synced lyrics.
- `words` with Whisper-derived `t0` and `t1`.
- Song metadata such as artist, BPM, beat phase, clip start, and duration.
- Word alignment and interpolation between lyric/Whisper matches.
- Output constraints tied to TypeScript syntax and VS Code UI.

Its generated output includes lyric-specific structures such as:

- `LINES` with token arrays and per-token timings.
- `CAMERA_SHOTS` for the 3D monitor camera.
- IDE-specific explorer, terminal, autocomplete, tooltip, ghost text, squiggle, and code-editor state.
- Metadata tied to song title, artist, BPM, and lyric clip duration.

Editorial scripts are not sung lyrics and do not need a simulated IDE. They need independent scene intervals, screen-text hierarchy, motion primitives, holds, and optional narration anchors. A separate schema is cleaner and safer than overloading `LINES.tokens`.

## 4. Renderer findings

The current engine imports `choreography.js` and expects `META`, `PALETTE`, `LINES`, and `CAMERA_SHOTS`. It initializes WebGL2 and renders a 3D curved monitor / VS Code scene with camera and post-processing effects.

This is visually sophisticated but mismatched to the UNSOLICITED design language: editorial typography on a flat, dark canvas with restrained geometric accents, hard cuts, mask reveals, scale punches, and intentional stillness.

**Recommendation:** create an editorial renderer that uses Canvas 2D or DOM/CSS (decision to be validated against current browser capture and performance). It should not import the lyric engine's WebGL scene graph or its choreography data contract.

The rendering contract should remain deterministic: given a scene document and timestamp, return the same frame. Keep a seek function compatible with the current headless capture pattern (e.g. `window.__seek(timeSeconds)`) so Playwright/FFmpeg infrastructure can be adapted.

## 5. Audio and timeline design

The existing renderer accepts an audio file and muxes it with a fixed frame count derived from the renderer's metadata or environment duration. It does not, by itself, establish a full editorial scene timeline from the final narration audio.

For UNSOLICITED:

1. Generate or import the final approved Indonesian voice-over.
2. Inspect the actual audio stream with `ffprobe` (duration, codec, sample rate, channels).
3. Use actual audio duration as the timeline boundary.
4. Store optional word/phrase timing anchors from a TTS provider or speech-alignment stage.
5. Align scene intervals to those anchors, with manual override support.
6. Validate no scene starts before zero or extends beyond the audio duration (except an explicitly configured end card/tail).
7. Mux audio only after the rendered video duration and audio duration have been reconciled.

Do not infer precise word timing from character count or script length. If the TTS provider cannot return timestamps, use a replaceable alignment adapter; retain manual timing correction as a fallback.

The current 120fps renderer is technically capable but likely excessive for short-form social output. Benchmark 30fps and 60fps for the new renderer; choose quality and render time based on actual motion. Keep the existing 120fps path unchanged for lyric mode.

## 6. Server and job model

The existing server has useful patterns:

- One active job prevents resource contention.
- Child process isolation.
- Persistent status JSON.
- Explicit cancellation.
- Stalled-job detection.
- Output path validation and range serving.

Editorial work should use a distinct job type and output directory, for example `output/editorial/<project-slug>/`. The server should validate a strict request schema and never accept arbitrary shell commands or executable script content from the browser.

Potential API shape (proposal only):

- `POST /api/editorial/projects` — create project from title/premise.
- `POST /api/editorial/projects/:id/script` — save approved script and scene draft.
- `POST /api/editorial/projects/:id/voiceover` — start TTS job through a provider adapter.
- `POST /api/editorial/projects/:id/render` — render a validated scene document with a selected audio asset.
- `GET /api/editorial/jobs/:id/status` — inspect progress.
- `POST /api/editorial/jobs/:id/cancel` — cancel a job.

This is an architectural proposal, not an implemented API.

## 7. Proposed editorial data contracts

### Project document

- `schemaVersion`
- `projectId`
- `title`
- `premise`
- `language` (initially `id-ID`)
- `brand` (UNSOLICITED.)
- `targetDurationMs`
- `scriptVersion`
- `voiceoverAsset` (path/id, duration, format, sample rate, provider metadata)
- `scenes[]`

### Scene document

- `id`
- `startMs`, `endMs`
- `role` (hook, setup, escalation, turn, punchline, end-card)
- `voiceText` (optional narration anchor)
- `screenText[]` (text, emphasis, line breaks, placement)
- `layout` (safe-zone-aware position and scale)
- `motion` (allowlisted preset and validated parameters)
- `holdMs`
- `notes`

### Validation rules

- Scene IDs are unique.
- All times are finite integers and `endMs > startMs`.
- Scene bounds fit the audio timeline unless an explicit tail is configured.
- Motion presets are allowlisted; no executable expressions.
- Screen text has bounded lengths and supported typography tokens.
- Text safe zones are respected.
- Overlap is explicit; accidental overlapping hero scenes are rejected or warned.
- The renderer can seek to every scene boundary without non-finite values.

## 8. Important risks and decisions

### High risk: renderer coupling

Changing the existing engine or choreography contract in place can break lyric projects and historical outputs. Keep the current mode stable and isolate editorial rendering.

### Medium risk: audio timing

TTS duration alone gives the total timeline, not word-level timing. A timing adapter or manual correction UI is needed for accurate kinetic typography.

### Medium risk: server exposure

The current server binds to loopback. Codespaces port forwarding changes the exposure context. Before using a public forwarded port, review authentication, request origin/CSRF protections, and access to generated files. Do not assume loopback-only protections remain sufficient when forwarded.

### Medium risk: performance

A 120fps 1080x1920 render can be expensive. Benchmark 30/60fps on actual target hardware before choosing defaults.

### Open decision: visual implementation

Canvas 2D versus DOM/CSS should be decided with a small renderer spike. Canvas offers deterministic pixel composition; DOM/CSS offers native text layout and CSS masks. The spike should compare text metrics, animation fidelity, capture determinism, font rendering, and render throughput.

### Open decision: TTS engine

No provider is selected. Compare Indonesian pronunciation, naturalness, latency, local resource requirements, timestamp support, and commercial-use rights before implementation.

## 9. Recommended implementation sequence

1. Preserve current lyric mode and add regression protection.
2. Add editorial project/scene schema plus pure validation tests.
3. Build a small 9:16 renderer spike using the brand palette and typography.
4. Add audio inspection and timeline validation.
5. Add editorial preview and deterministic scene seeking.
6. Add editorial contact-sheet and automated render QA.
7. Integrate TTS behind a provider adapter after benchmarking.
8. Add a complete first-episode golden fixture and verify output.
9. Only then consider shared UI polish and further integration.

## 10. Audit limits

- This was a static source review using repository file contents.
- No Codespaces terminal, local Windows runtime, or shell execution was available to this audit.
- No `npm install`, `npm test`, FFmpeg render, Playwright run, or live UI test was performed.
- Existing test files were inspected, but their current pass status was not established.
- Recommendations should be validated with a minimal proof-of-concept before broader implementation.
