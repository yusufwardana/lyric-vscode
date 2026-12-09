// UNSOLICITED. Editorial Studio — shared server-side helpers.
// Used by the editorial CLI (editorial.mjs), the render/QA scripts, and
// server.mjs. Lyric pipeline is untouched: this module only reuses the
// spike-v2 timeline validator and the spike-v3 audio rescaler.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateTimeline } from '../editorial/spike-v2/renderer.mjs';
import { rescaleTimelineToDuration } from '../editorial/spike-v3/audio-timeline.mjs';

export { validateTimeline, rescaleTimelineToDuration };

export const EDITORIAL_WIDTH = 1080;
export const EDITORIAL_HEIGHT = 1920;
export const EDITORIAL_FPS_DEFAULT = 30;
// Timeline and audio must agree within this tolerance; larger gaps are
// fixed by rescaling the timeline to the real audio duration (v3 behaviour).
export const AUDIO_DURATION_TOLERANCE_MS = 50;
export const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
export const AUDIO_EXTS = new Set(['.wav', '.mp3', '.m4a', '.aac', '.ogg']);

export function slugifyTitle(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'episode';
}

export function isValidSlug(slug) {
  return typeof slug === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug);
}

// ffprobe the audio file. Returns { durationMs, codec, sampleRate, channels,
// format } or throws with a plain message.
export function probeAudio(file) {
  const probe = spawnSync('ffprobe', [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', file,
  ], { encoding: 'utf8' });
  if (probe.status !== 0) throw new Error('ffprobe gagal membaca audio: ' + (probe.stderr || '').trim().slice(0, 300));
  let meta;
  try { meta = JSON.parse(probe.stdout); } catch { throw new Error('ffprobe mengembalikan output yang tidak dapat dibaca.'); }
  const audio = (meta.streams || []).find((s) => s.codec_type === 'audio');
  if (!audio) throw new Error('File tidak mengandung stream audio.');
  const durationSec = Number(audio.duration ?? meta.format?.duration);
  if (!Number.isFinite(durationSec) || durationSec <= 0) throw new Error('Durasi audio tidak dapat ditentukan.');
  return {
    durationMs: Math.round(durationSec * 1000),
    codec: audio.codec_name || null,
    sampleRate: Number(audio.sample_rate) || null,
    channels: Number(audio.channels) || null,
    format: meta.format?.format_name || null,
  };
}

// Extra QA rules on top of validateTimeline: readability / safe-zone
// oriented checks the validator does not cover.
export function checkTimelineQuality(timeline) {
  const errors = validateTimeline(timeline);
  const warnings = [];
  if (errors.length) return { errors, warnings };
  for (const scene of timeline.scenes) {
    for (const line of scene.screenText) {
      if (line.length > 32) errors.push(`${scene.id}: baris "${line.slice(0, 24)}…" terlalu panjang (${line.length} karakter, maks 32) — berisiko terpotong.`);
    }
    if (scene.endMs - scene.startMs < 350) warnings.push(`${scene.id}: durasi scene hanya ${scene.endMs - scene.startMs} ms (< 350 ms) — sulit dibaca.`);
    if (scene.voiceText && scene.voiceText.length > 220) warnings.push(`${scene.id}: voiceText sangat panjang (${scene.voiceText.length} karakter).`);
  }
  return { errors, warnings };
}

// Parse + validate a timeline object. Returns { timeline, errors }.
export function parseTimeline(value) {
  let timeline = value;
  if (typeof timeline === 'string') {
    try { timeline = JSON.parse(timeline); } catch (e) { return { timeline: null, errors: ['Timeline bukan JSON yang valid: ' + e.message] }; }
  }
  if (!timeline || typeof timeline !== 'object' || Array.isArray(timeline)) {
    return { timeline: null, errors: ['Timeline harus berupa object JSON.'] };
  }
  const { errors } = checkTimelineQuality(timeline);
  return { timeline, errors };
}

// Reconcile a timeline with the real audio duration. Returns
// { timeline, rescaled: boolean, audioDurationMs }.
export function reconcileTimelineWithAudio(timeline, audioDurationMs) {
  if (Math.abs(timeline.durationMs - audioDurationMs) <= AUDIO_DURATION_TOLERANCE_MS) {
    return { timeline, rescaled: false, audioDurationMs };
  }
  return { timeline: rescaleTimelineToDuration(timeline, audioDurationMs), rescaled: true, audioDurationMs };
}

export function readTimelineFile(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { throw new Error('Timeline tidak ditemukan: ' + path.basename(file)); }
  const { timeline, errors } = parseTimeline(raw);
  if (errors.length) throw new Error('Timeline tidak valid: ' + errors.join(' '));
  return timeline;
}

export function writeStatus(dir, status) {
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({
    ...status, updatedAt: now,
  }, null, 2));
}

export function ffprobeVideo(file) {
  const probe = spawnSync('ffprobe', [
    '-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file,
  ], { encoding: 'utf8' });
  if (probe.status !== 0) throw new Error('ffprobe gagal membaca video: ' + (probe.stderr || '').trim().slice(0, 300));
  const meta = JSON.parse(probe.stdout);
  const video = (meta.streams || []).find((s) => s.codec_type === 'video');
  const audio = (meta.streams || []).find((s) => s.codec_type === 'audio');
  if (!video) throw new Error('File tidak mengandung stream video.');
  return {
    sizeBytes: Number(meta.format?.size) || 0,
    durationSec: Number(meta.format?.duration) || 0,
    width: video.width, height: video.height,
    fps: video.avg_frame_rate,
    frames: Number(video.nb_read_frames) || null,
    videoCodec: video.codec_name,
    audio: audio ? { codec: audio.codec_name, sampleRate: Number(audio.sample_rate), channels: Number(audio.channels) } : null,
  };
}
