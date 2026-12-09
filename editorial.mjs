#!/usr/bin/env node
// UNSOLICITED. Editorial Studio — CLI orchestrator (parallel to ugc.mjs).
// Timeline + voice-over -> MP4 vertikal 1080x1920 @30fps + contact sheet +
// REPORT. Pipeline lirik tidak disentuh.
// Usage:
//   node editorial.mjs --slug in-this-economy-ep001 --timeline editorial/spike-v2/timeline.json
//     --audio voiceover.wav [--title "In This Economy? — Episode 001"]
//     [--fps 30] [--out output/editorial/<slug>] [--smoke-frames 30]
// Status ditulis ke <out>/status.json (langkah 0-6), laporan ke REPORT.md +
// report.json. Keluar non-zero bila ada langkah gagal.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  AUDIO_EXTS, checkTimelineQuality, isValidSlug, probeAudio, readTimelineFile,
  reconcileTimelineWithAudio, slugifyTitle, writeStatus,
} from './scripts/editorial.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
function arg(name, fallback = null) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
}
const slug = arg('--slug');
const timelineArg = arg('--timeline');
const audioArg = arg('--audio');
const title = arg('--title', '');
const FPS = Number(arg('--fps', '30'));
const smokeFrames = arg('--smoke-frames') ? Number(arg('--smoke-frames')) : null;
const outDir = path.resolve(ROOT, arg('--out', slug ? `output/editorial/${slug}` : 'output/editorial/episode'));
const force = argv.includes('--force');

if (!slug || !isValidSlug(slug)) { console.error('--slug wajib diisi (huruf kecil, angka, tanda -).'); process.exit(2); }
if (!timelineArg || !audioArg) { console.error('--timeline dan --audio wajib diisi.'); process.exit(2); }
if (!Number.isFinite(FPS) || FPS < 1 || FPS > 120) { console.error('fps harus 1–120.'); process.exit(2); }
if (smokeFrames !== null && (!Number.isInteger(smokeFrames) || smokeFrames < 1)) { console.error('--smoke-frames harus integer positif.'); process.exit(2); }

const TOTAL_STEPS = 7;
let status = { slug, title: title || slug, step: 0, totalSteps: TOTAL_STEPS, done: false, error: null, detail: 'Memulai job editorial', stepStartedAt: new Date().toISOString() };
function setStep(step, detail) {
  status = { ...status, step, detail, stepStartedAt: new Date().toISOString() };
  writeStatus(outDir, status);
}
function fail(message) {
  status = { ...status, done: true, error: message, detail: message };
  writeStatus(outDir, status);
  console.error(message);
  process.exit(1);
}
function runNode(script, args, label) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) fail(`${label} gagal: ` + (r.stderr || r.stdout || `exit ${r.status}`).trim().slice(-2000));
  return r.stdout;
}

fs.mkdirSync(outDir, { recursive: true });
if (!force && fs.existsSync(path.join(outDir, 'status.json'))) {
  try {
    const prev = JSON.parse(fs.readFileSync(path.join(outDir, 'status.json'), 'utf8'));
    if (prev && !prev.done) fail('Job editorial sebelumnya untuk slug ini belum selesai. Pakai --force untuk menimpa, atau slug lain.');
  } catch { /* status rusak -> timpa */ }
}
writeStatus(outDir, status);

// 1 — Validasi timeline.
setStep(1, 'Memvalidasi timeline');
let timeline;
try {
  timeline = readTimelineFile(path.resolve(ROOT, timelineArg));
  const { errors } = checkTimelineQuality(timeline);
  if (errors.length) throw new Error(errors.join(' '));
} catch (e) { fail('Timeline tidak valid: ' + e.message); }

// 2 — Inspeksi audio (ffprobe: durasi asli adalah otoritas timing).
setStep(2, 'Menginspeksi audio voice-over');
const audioSrc = path.resolve(ROOT, audioArg);
if (!fs.existsSync(audioSrc)) fail('Audio tidak ditemukan: ' + audioSrc);
const audioExt = path.extname(audioSrc).toLowerCase();
if (!AUDIO_EXTS.has(audioExt)) fail('Format audio tidak didukung (harus wav/mp3/m4a/aac/ogg): ' + audioExt);
let audio;
try { audio = probeAudio(audioSrc); } catch (e) { fail(e.message); }

// 3 — Samakan timeline dengan durasi audio; simpan artefak proyek.
setStep(3, 'Menyelaraskan timeline dengan durasi audio');
const { timeline: finalTimeline, rescaled } = reconcileTimelineWithAudio(timeline, audio.durationMs);
const timelineOut = path.join(outDir, 'timeline.json');
const audioOut = path.join(outDir, 'voiceover' + audioExt);
fs.writeFileSync(timelineOut, JSON.stringify(finalTimeline, null, 2) + '\n');
fs.copyFileSync(audioSrc, audioOut);
const prepare = {
  slug, title: title || slug, timeline: 'timeline.json', audio: path.basename(audioOut),
  durationMs: finalTimeline.durationMs, fps: FPS, scenes: finalTimeline.scenes.length,
  audioDurationMs: audio.durationMs, audioCodec: audio.codec, audioSampleRate: audio.sampleRate,
  rescaled, rescaledFromMs: rescaled ? timeline.durationMs : null,
};
fs.writeFileSync(path.join(outDir, 'prepare.json'), JSON.stringify(prepare, null, 2) + '\n');

// 4 — Render MP4 deterministik.
setStep(4, 'Merender video (Playwright + FFmpeg)');
const videoName = `${slug}_editorial_${FPS}fps.mp4`;
const videoPath = path.join(outDir, videoName);
const renderArgs = [
  'scripts/editorial_render.mjs',
  '--timeline', path.relative(ROOT, timelineOut),
  '--audio', path.relative(ROOT, audioOut),
  '--out', path.relative(ROOT, videoPath),
  '--fps', String(FPS),
  '--preview-dir', path.relative(ROOT, path.join(outDir, 'preview')),
];
if (smokeFrames) renderArgs.push('--frames', String(smokeFrames));
let renderSummary = null;
try {
  const out = runNode(renderArgs[0], renderArgs.slice(1), 'Render editorial');
  const jsonStart = out.indexOf('{');
  renderSummary = JSON.parse(out.slice(jsonStart));
} catch (e) { fail(e.message); }

// 5 — QA gate.
setStep(5, 'Menjalankan QA (timeline, audio, video, contact sheet)');
const qaArgs = ['scripts/editorial_qa.mjs', '--dir', path.relative(ROOT, outDir)];
if (smokeFrames) qaArgs.push('--smoke-frames', String(smokeFrames), '--fps', String(FPS));
const qa = spawnSync(process.execPath, qaArgs, { cwd: ROOT, encoding: 'utf8' });
let qaResult = null;
try { qaResult = JSON.parse(qa.stdout); } catch { /* fallthrough */ }
if (qa.status !== 0 || !qaResult) {
  fail('QA editorial gagal: ' + (qaResult ? qaResult.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`).join('; ') : (qa.stderr || qa.stdout || 'output QA tidak dapat dibaca').trim().slice(-1500)));
}

// 6 — Laporan.
setStep(6, 'Menulis laporan');
const report = {
  slug, title: title || slug, kind: 'editorial', fps: FPS,
  durationMs: finalTimeline.durationMs, durationSec: finalTimeline.durationMs / 1000,
  scenes: finalTimeline.scenes.length, rescaled,
  audio: { file: path.basename(audioOut), ...audio },
  video: { file: videoName, resolution: renderSummary.resolution, fps: renderSummary.fpsActual, durationSec: renderSummary.durationActualSec, sizeMB: renderSummary.sizeMB, codec: renderSummary.videoCodec },
  contactSheet: renderSummary.contactSheet || 'preview/contact_sheet.jpg',
  qa: qaResult.checks, smokeFrames: smokeFrames || null,
  generatedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
const md = [
  `# UNSOLICITED. Editorial Studio — ${report.title}`,
  ``,
  `- Slug: \`${slug}\``,
  `- Durasi: ${report.durationSec} dtk (${report.durationMs} ms), ${report.scenes} scene, ${FPS} fps`,
  `- Timeline ${rescaled ? `di-rescale dari ${timeline.durationMs} ms ke durasi audio ${audio.durationMs} ms` : 'sudah sama dengan durasi audio'} (${audio.codec}, ${audio.sampleRate} Hz)`,
  `- Video: \`${videoName}\` — ${renderSummary.resolution}, ${renderSummary.fpsActual}, ${renderSummary.durationActualSec} dtk, ${renderSummary.sizeMB} MB, ${renderSummary.videoCodec}`,
  `- Contact sheet: \`${report.contactSheet}\``,
  smokeFrames ? `- Mode smoke: hanya ${smokeFrames} frame pertama yang dirender.` : ``,
  ``,
  `## QA`,
  ``,
  ...qaResult.checks.map((c) => `- ${c.ok ? '✅' : '❌'} ${c.name}${c.detail ? ` — ${c.detail}` : ''}`),
  ``,
  `## Batasan`,
  ``,
  `- Voice-over disediakan sebagai file audio; belum ada TTS dan belum ada alignment kata.`,
  `- Deteksi jeda berbasis amplitudo (v3, di preview browser), bukan pengenalan ucapan.`,
  ``,
].join('\n');
fs.writeFileSync(path.join(outDir, 'REPORT.md'), md);

status = { ...status, step: TOTAL_STEPS, done: true, error: null, detail: 'Selesai: video + laporan editorial siap', stepStartedAt: status.stepStartedAt };
writeStatus(outDir, status);
console.log(JSON.stringify({ ok: true, slug, video: videoName, ...report.video, contactSheet: report.contactSheet }, null, 2));
