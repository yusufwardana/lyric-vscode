#!/usr/bin/env node
// UNSOLICITED. Editorial Studio — QA gate for a rendered episode.
// Checks the timeline, the voice-over audio, the rendered MP4 and the
// contact sheet, then prints a JSON verdict. No rendering happens here.
// Usage:
//   node scripts/editorial_qa.mjs --dir output/editorial/<slug>
//   (expects timeline.json, voiceover.*, <slug>_editorial_30fps.mp4,
//    preview/contact_sheet.jpg inside --dir; paths can be overridden
//    with --timeline/--audio/--video/--contact-sheet)
import fs from 'node:fs';
import path from 'node:path';
import { checkTimelineQuality, ffprobeVideo, probeAudio, readTimelineFile } from './editorial.mjs';

const argv = process.argv.slice(2);
function arg(name, fallback = null) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
}
const dir = arg('--dir');
if (!dir) { console.error('Usage: node scripts/editorial_qa.mjs --dir output/editorial/<slug>'); process.exit(2); }
const root = path.resolve(dir);
const checks = [];
function check(name, ok, detail = '') { checks.push({ name, ok: !!ok, detail: String(detail || '') }); }

let timeline = null;
const timelinePath = arg('--timeline', path.join(root, 'timeline.json'));
try {
  timeline = readTimelineFile(timelinePath);
  check('timeline valid (Quality Gate v2)', true, `${timeline.scenes.length} scene, ${timeline.durationMs} ms, ${timeline.fps} fps`);
} catch (e) {
  check('timeline valid (Quality Gate v2)', false, e.message);
}
if (timeline) {
  const { errors, warnings } = checkTimelineQuality(timeline);
  check('readability: tidak ada baris > 32 karakter', errors.length === 0, errors.join(' ') || 'semua baris <= 32 karakter');
  for (const w of warnings) checks.push({ name: 'peringatan: ' + w, ok: true, detail: 'warning' });
  const audioPath = arg('--audio', findAudio(root));
  if (!audioPath || !fs.existsSync(audioPath)) {
    check('audio voice-over ditemukan', false, 'tidak ada file voiceover.* di ' + root);
  } else {
    try {
      const audio = probeAudio(audioPath);
      check('audio voice-over ditemukan', true, `${audio.codec} ${audio.sampleRate} Hz, ${audio.durationMs} ms`);
      const diff = Math.abs(audio.durationMs - timeline.durationMs);
      check('durasi timeline = durasi audio (±50 ms)', diff <= 50, `selisih ${diff} ms`);
    } catch (e) { check('audio voice-over dapat dibaca (ffprobe)', false, e.message); }
  }
  const videoPath = arg('--video', findVideo(root));
  const smokeFrames = arg('--smoke-frames') ? Number(arg('--smoke-frames')) : null;
  const qaFps = Number(arg('--fps', String(timeline.fps)));
  const expectedVideoSec = smokeFrames ? smokeFrames / qaFps : timeline.durationMs / 1000;
  if (!videoPath || !fs.existsSync(videoPath)) {
    check('video MP4 hasil render ditemukan', false, 'tidak ada file *_editorial_*.mp4 di ' + root);
  } else {
    try {
      const v = ffprobeVideo(videoPath);
      check('video 1080x1920', v.width === 1080 && v.height === 1920, `${v.width}x${v.height}`);
      check('video fps = timeline fps', String(v.fps) === `${timeline.fps}/1`, `ffprobe ${v.fps}, timeline ${timeline.fps} fps`);
      check(smokeFrames ? `durasi video = ${smokeFrames} frame smoke (±0,5 dtk)` : 'durasi video = durasi timeline (±0,5 dtk)', Math.abs(v.durationSec - expectedVideoSec) <= 0.5, `${v.durationSec} dtk vs ${expectedVideoSec} dtk`);
      check('video punya stream audio', !!v.audio, v.audio ? `${v.audio.codec} ${v.audio.sampleRate} Hz` : 'tidak ada audio');
      check('video codec H.264', v.videoCodec === 'h264', v.videoCodec);
    } catch (e) { check('video dapat dibaca (ffprobe)', false, e.message); }
  }
  const sheet = arg('--contact-sheet', path.join(root, 'preview', 'contact_sheet.jpg'));
  check('contact sheet tersedia', fs.existsSync(sheet), fs.existsSync(sheet) ? `${(fs.statSync(sheet).size / 1024).toFixed(0)} KB` : 'preview/contact_sheet.jpg tidak ditemukan');
  const frames = fs.existsSync(path.join(root, 'preview')) ? fs.readdirSync(path.join(root, 'preview')).filter((f) => /^seq_\d+\.png$/.test(f)).length : 0;
  check('12 frame QA tertangkap', frames === 12, `${frames}/12 frame seq_*.png`);
}

function findAudio(d) {
  if (!fs.existsSync(d)) return null;
  return fs.readdirSync(d).map((f) => path.join(d, f)).find((f) => /^voiceover\.(wav|mp3|m4a|aac|ogg)$/i.test(path.basename(f))) || null;
}
function findVideo(d) {
  if (!fs.existsSync(d)) return null;
  return fs.readdirSync(d).map((f) => path.join(d, f)).find((f) => /_editorial_\d+fps\.mp4$/.test(path.basename(f))) || null;
}

const failed = checks.filter((c) => !c.ok);
console.log(JSON.stringify({ passed: failed.length === 0, checks }, null, 2));
process.exit(failed.length ? 1 : 0);
