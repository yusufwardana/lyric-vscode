#!/usr/bin/env node
// UNSOLICITED. Editorial Studio — deterministic MP4 renderer.
// Reuses the lyric frame-pipe pattern (Playwright frame-by-frame capture
// via window.__seek + FFmpeg image2pipe mux), parameterized for editorial:
// 1080x1920, 30fps default, Canvas 2D renderer (no WebGL), voice-over audio.
// Usage:
//   node scripts/editorial_render.mjs --timeline <timeline.json> --audio <vo.wav>
//     --out <episode.mp4> [--fps 30] [--frames N] [--preview-dir <dir>] [--root <repo>]
// Prints a JSON summary to stdout on success; exits non-zero on failure.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ffprobeVideo, readTimelineFile } from './editorial.mjs';

const argv = process.argv.slice(2);
function arg(name, fallback = null) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
}
function hasFlag(name) { return argv.includes(name); }

const ROOT = path.resolve(arg('--root', process.cwd()));
const timelineArg = arg('--timeline');
const audioArg = arg('--audio');
const outArg = arg('--out');
const FPS = Number(arg('--fps', '30'));
const frameCap = arg('--frames') ? Number(arg('--frames')) : null;
const previewDir = arg('--preview-dir');

if (!timelineArg || !audioArg || !outArg) {
  console.error('Usage: node scripts/editorial_render.mjs --timeline <timeline.json> --audio <vo audio> --out <episode.mp4> [--fps 30] [--frames N] [--preview-dir <dir>]');
  process.exit(2);
}
if (!Number.isFinite(FPS) || FPS < 1 || FPS > 120) { console.error('fps harus 1–120.'); process.exit(2); }
const timelinePath = path.resolve(ROOT, timelineArg);
const audioPath = path.resolve(ROOT, audioArg);
const outPath = path.resolve(ROOT, outArg);
if (!fs.existsSync(timelinePath)) { console.error('Timeline tidak ditemukan: ' + timelinePath); process.exit(2); }
if (!fs.existsSync(audioPath)) { console.error('Audio tidak ditemukan: ' + audioPath); process.exit(2); }
const timeline = readTimelineFile(timelinePath);
const relTimeline = path.relative(ROOT, timelinePath).split(path.sep).join('/');
if (relTimeline.startsWith('..')) { console.error('Timeline harus berada di dalam repo root.'); process.exit(2); }

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.mp4': 'video/mp4',
};
function serveRoot() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const full = path.resolve(ROOT, '.' + urlPath);
      const rel = path.relative(ROOT, full);
      if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
        res.writeHead(404); res.end('Not Found'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const durationSec = timeline.durationMs / 1000;
const totalFrames = frameCap ? Math.min(frameCap, Math.round(FPS * durationSec)) : Math.round(FPS * durationSec);
const renderDurationSec = totalFrames / FPS;

let pwMod;
try { pwMod = await import('playwright'); }
catch { pwMod = await import(pathToFileURL(path.resolve(ROOT, 'node_modules/playwright/index.mjs')).href); }
const { chromium } = pwMod;

const server = await serveRoot();
const port = server.address().port;
const pageUrl = `http://127.0.0.1:${port}/editorial/render.html?timeline=${encodeURIComponent('/' + relTimeline)}&capture=1`;

let encoder = null;
let encoderExit = null;
let ffErr = '';
const summary = { fps: FPS, frames: totalFrames, durationSec: renderDurationSec, timeline: relTimeline };
try {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(pageUrl, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForFunction(() => window.__editorial?.ready === true || window.__editorialError, null, { timeout: 20000 });
    const loadError = await page.evaluate(() => window.__editorialError || null);
    if (loadError) throw new Error('Render page gagal memuat timeline: ' + loadError);
    if (errors.length) throw new Error('Browser error saat memuat render page: ' + errors[0]);

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const ffArgs = [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(FPS), '-vcodec', 'png', '-i', 'pipe:0',
      '-i', audioPath,
      '-map', '0:v:0', '-map', '1:a:0',
      '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
      '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.2', '-preset', 'medium', '-crf', '18',
      '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
      '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-r', String(FPS), '-frames:v', String(totalFrames),
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
      '-shortest', '-movflags', '+faststart',
      outPath,
    ];
    encoder = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    encoder.stderr.on('data', (d) => { ffErr = (ffErr + d.toString()).slice(-8000); });
    encoder.stdin.on('error', () => {});
    const encoderDone = new Promise((resolve) => {
      encoder.on('error', (e) => { encoderExit = -1; resolve({ code: -1, err: e.message }); });
      encoder.on('close', (code) => { encoderExit = code; resolve({ code }); });
    });

    const tStart = performance.now();
    for (let frame = 0; frame < totalFrames; frame++) {
      if (encoderExit !== null) throw new Error('FFmpeg berhenti lebih awal: ' + ffErr);
      const time = frame / FPS;
      const b64 = await page.evaluate((t) => {
        const diag = window.__seek(t);
        if (!diag?.finite) throw new Error('Frame tidak finite pada t=' + t);
        return document.getElementById('frame').toDataURL('image/png').split(',')[1];
      }, time);
      if (errors.length) throw new Error('Browser error saat render: ' + errors[0]);
      const buf = Buffer.from(b64, 'base64');
      if (!encoder.stdin.write(buf)) await new Promise((res) => encoder.stdin.once('drain', res));
      if ((frame + 1) % Math.max(1, Math.floor(totalFrames / 10)) === 0 || frame === totalFrames - 1) {
        console.error(`Rendered ${frame + 1}/${totalFrames} (${(((frame + 1) / totalFrames) * 100).toFixed(0)}%) | ${((performance.now() - tStart) / 1000).toFixed(1)}s`);
      }
    }
    encoder.stdin.end();
    const res = await encoderDone;
    if (res.code !== 0) throw new Error('FFmpeg gagal: ' + (res.err || ffErr));

    // Contact sheet: 12 frame tersebar (awal scene + merata), 6x2.
    if (previewDir) {
      const dir = path.resolve(ROOT, previewDir);
      fs.mkdirSync(dir, { recursive: true });
      const anchors = timeline.scenes.map((s) => s.startMs / 1000 + 0.05);
      const times = new Set(anchors);
      for (let k = 0; times.size < 12; k++) times.add(Number(((k + 1) * (durationSec / 13)).toFixed(2)));
      const picked = [...times].filter((t) => t >= 0.05 && t <= durationSec - 0.05).sort((a, b) => a - b).slice(0, 12);
      while (picked.length < 12) picked.push(Number(((picked.length + 1) * (durationSec / 13)).toFixed(2)));
      picked.sort((a, b) => a - b);
      for (let i = 0; i < picked.length; i++) {
        const b64 = await page.evaluate((t) => {
          window.__seek(t);
          return document.getElementById('frame').toDataURL('image/png').split(',')[1];
        }, picked[i]);
        fs.writeFileSync(path.join(dir, `seq_${String(i + 1).padStart(2, '0')}.png`), Buffer.from(b64, 'base64'));
      }
      summary.contactSheetTimes = picked;
      const tile = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', path.join(dir, 'seq_%02d.png'), '-vf', 'scale=270:480,tile=6x2', path.join(dir, 'contact_sheet.jpg')], { encoding: 'utf8' });
      if (tile.status !== 0) throw new Error('Gagal membuat contact sheet: ' + tile.stderr);
      summary.contactSheet = path.relative(ROOT, path.join(dir, 'contact_sheet.jpg'));
    }
  } finally {
    await browser.close();
  }
} finally {
  if (encoder && encoderExit === null) { try { encoder.stdin.destroy(); } catch {} encoder.kill(); }
  await new Promise((resolve) => server.close(resolve));
}

const probe = ffprobeVideo(outPath);
summary.output = path.relative(ROOT, outPath);
summary.sizeMB = Number((probe.sizeBytes / 1048576).toFixed(2));
summary.resolution = `${probe.width}x${probe.height}`;
summary.fpsActual = probe.fps;
summary.durationActualSec = Number(probe.durationSec.toFixed(3));
summary.videoCodec = probe.videoCodec;
summary.audio = probe.audio;
if (probe.width !== 1080 || probe.height !== 1920) throw new Error(`Resolusi hasil bukan 1080x1920: ${probe.width}x${probe.height}`);
if (Math.abs(probe.durationSec - renderDurationSec) > 0.5) throw new Error(`Durasi hasil ${probe.durationSec}s tidak cocok dengan render ${renderDurationSec}s`);
console.log(JSON.stringify(summary, null, 2));
