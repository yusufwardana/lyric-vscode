// Lyric //VSCode — web UI server (Node.js, tanpa dependensi).
// Satu halaman form -> antrean job (satu job jalan dalam satu waktu) ->
// polling status.json -> contact sheet + link download master/TikTok.
//   PORT=3000 node server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hasValue, normalizeRenderOptions } from './scripts/render_options.mjs';
import { searchLrclib, rankTracks, cleanAlbum } from './scripts/lrclib.mjs';
import {
  AUDIO_EXTS, MAX_AUDIO_BYTES, isValidSlug as isEditorialSlug,
  parseTimeline, probeAudio, reconcileTimelineWithAudio, slugifyTitle,
} from './scripts/editorial.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const OUTPUT = path.join(ROOT, 'output');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ttf': 'font/ttf', '.log': 'text/plain; charset=utf-8',
};

let runningJob = null; // { id, slug, proc, kind: 'lyric' | 'editorial' }

const editorialDir = (slug) => path.join(OUTPUT, 'editorial', slug);

const slugifySong = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'song';
function startJob(args, slug, opts = {}) {
  const id = `${slug}-${Date.now().toString(36)}`;
  // detached: job jalan sebagai process-group sendiri — cancel bisa kill
  // SELURUH grup (ugc.mjs + preview server + Whisper/Playwright) sekaligus.
  // Tanpa ini, SIGTERM ke node yang sedang spawnSync (QA/yt-dlp/outro)
  // tidak diproses sampai subprocess selesai, dan preview server bisa yatim.
  const dir = opts.dir || path.join(OUTPUT, slug);
  const label = opts.label ?? (args.includes('--song') ? args[args.indexOf('--song') + 1] : slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ slug, song: label, step: 0, totalSteps: opts.totalSteps || 11, done: false, error: null, detail: 'Memulai job', updatedAt: new Date().toISOString() }));
  const proc = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
  // Drain stdout/stderr — tanpa consumer, pipe penuh (64 KB) bisa memblokir
  // child yang banyak print (ugc.mjs menulis log ke console).
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  runningJob = { id, slug, proc, kind: opts.kind || 'lyric' };
  proc.on('exit', () => { if (runningJob && runningJob.id === id) runningJob = null; });
  proc.on('error', (error) => {
    if (runningJob && runningJob.id === id) runningJob = null;
    fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ slug, done: true, error: 'Tidak dapat memulai job: ' + error.message, updatedAt: new Date().toISOString() }));
  });
  return { jobId: id, slug };
}
// Bunuh proses job beserta SEMUA anaknya (grup). Di Windows tidak ada process
// group kill (kill(-pid) tidak berlaku) — fallback ke proc.kill biasa.
function killJobProc(proc, sig) {
  if (process.platform !== 'win32' && proc.pid) {
    try { process.kill(-proc.pid, sig); return; } catch { /* fallback di bawah */ }
  }
  try { proc.kill(sig); } catch { /* already dead */ }
}
function readJsonBody(req, res, onData) {
  let body = '', tooLarge = false;
  req.setEncoding('utf8');
  req.on('data', (c) => {
    if (tooLarge) return;
    body += c;
    if (Buffer.byteLength(body) > 100000) { tooLarge = true; body = ''; send(res, 413, JSON.stringify({ error: 'Request terlalu besar' })); }
  });
  req.on('end', () => {
    if (tooLarge) return;
    let data;
    try {
      data = JSON.parse(body || '{}');
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('JSON harus berupa object');
      data = normalizeRenderOptions(data);
    } catch (error) { return send(res, 400, JSON.stringify({ error: error.message })); }
    // Check after the complete body has arrived; two uploads must not start two jobs.
    if (runningJob) return send(res, 409, JSON.stringify({ error: 'Ada job yang sedang berjalan: ' + runningJob.id + '. Tunggu sampai selesai.' }));
    try { onData(data); } catch { send(res, 500, JSON.stringify({ error: 'Gagal memproses request' })); }
  });
}

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
}
function sendFile(req, res, file) {
  const mime = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const { size } = fs.statSync(file);
  const headers = { 'Content-Type': mime, 'Content-Length': size, 'Accept-Ranges': 'bytes' };
  // Range applies only to GET. HEAD exposes full representation metadata.
  if (req.method === 'HEAD') { res.writeHead(200, headers); return res.end(); }
  const match = req.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = size - 1, status = 200;
  if (match && (match[1] || match[2])) {
    const first = match[1] ? Number(match[1]) : null;
    const last = match[2] ? Number(match[2]) : null;
    // Oversized integers cannot identify a byte accurately; ignore that header.
    if ((first === null || Number.isSafeInteger(first)) && (last === null || Number.isSafeInteger(last))) {
      start = first === null ? Math.max(0, size - last) : first;
      end = first === null || last === null ? size - 1 : Math.min(last, size - 1);
      if (!size || start >= size || start > end) {
        res.writeHead(416, { ...headers, 'Content-Length': 0, 'Content-Range': 'bytes */' + size });
        return res.end();
      }
      status = 206;
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
      headers['Content-Length'] = end - start + 1;
    }
  }
  res.writeHead(status, headers);
  if (!size) return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}
function inside(base, file) {
  const rel = path.relative(base, file);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
function outputFile(rel) {
  const file = path.resolve(OUTPUT, rel);
  if (!inside(OUTPUT, file) || !fs.existsSync(file)) return null;
  const real = fs.realpathSync(file);
  return inside(fs.realpathSync(OUTPUT), real) && fs.statSync(real).isFile() ? real : null;
}
function pushRenderOpts(args, data) {
  if (data.res) args.push('--res', String(data.res));
  if (data.full) args.push('--full');
  if (data.smoke) args.push('--smoke', String(data.smoke));
  if (data.outro) args.push('--outro');
  if (data.whisperModel) args.push('--whisper-model', String(data.whisperModel));
  if (data.theme) args.push('--theme', String(data.theme));
  if (data.branch) args.push('--branch', String(data.branch));
  if (data.termNote) args.push('--term-note', String(data.termNote));
}
function listJobs() {
  if (!fs.existsSync(OUTPUT)) return [];
  return fs.readdirSync(OUTPUT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'editorial')
    .map((d) => {
      const s = path.join(OUTPUT, d.name, 'status.json');
      if (!fs.existsSync(s)) return { id: d.name, slug: d.name };
      try { return { ...JSON.parse(fs.readFileSync(s, 'utf8')), slug: d.name }; } catch { return { id: d.name, slug: d.name }; }
    })
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}
// Pencarian lagu: HANYA track dengan lirik synced di LRCLIB yang dikembalikan,
// diurutkan oleh peringkat yang sama dengan ugc.mjs. Cache 10 menit supaya
// mengetik di UI tidak membanjiri lrclib.net.
const lrclibCache = new Map();
const LRCLIB_CACHE_TTL = 10 * 60 * 1000;
async function searchTracks(query) {
  const key = query.toLowerCase();
  const hit = lrclibCache.get(key);
  if (hit && Date.now() - hit.at < LRCLIB_CACHE_TTL) return hit.value;
  const tracks = await searchLrclib(query, { limit: 40 });
  const results = rankTracks(tracks, { query })
    .filter((entry) => entry.acceptable)
    .slice(0, 8)
    .map((entry) => ({
      id: entry.track.id,
      trackName: entry.track.trackName,
      artistName: entry.track.artistName,
      albumName: cleanAlbum(entry.track.albumName),
      duration: Number(entry.track.duration) || null,
      score: entry.score,
      synced: true,
    }));
  lrclibCache.set(key, { at: Date.now(), value: results });
  return results;
}

// ---- Status & cancel bersama (dipakai job lirik dan job editorial) ----
// Status diperkaya (tanpa mengubah isi file status.json):
// - stepElapsedSec, alive (server masih memantau proses job ini), stalled
//   (belum selesai tapi prosesnya tidak terpantau — job tidak akan lanjut).
function statusResponse(dir, slug, kind, res) {
  const f = path.join(dir, 'status.json');
  if (!fs.existsSync(f)) return send(res, 404, JSON.stringify({ error: 'Job tidak ditemukan' }));
  let s;
  try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return send(res, 500, JSON.stringify({ error: 'status.json rusak' })); }
  const alive = !!(runningJob && runningJob.slug === slug && runningJob.kind === kind);
  const since = s.stepStartedAt || s.updatedAt;
  const stepElapsedSec = since ? Math.max(0, Math.round((Date.now() - new Date(since).getTime()) / 1000)) : null;
  const stalled = !s.done && !alive;
  return send(res, 200, JSON.stringify({ ...s, stepElapsedSec, alive, stalled }));
}
function cancelResponse(dir, slug, kind, res) {
  const f = path.join(dir, 'status.json');
  if (!fs.existsSync(f)) return send(res, 404, JSON.stringify({ error: 'Job tidak ditemukan: ' + slug }));
  let s;
  try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return send(res, 500, JSON.stringify({ error: 'status.json rusak' })); }
  if (s.done) return send(res, 409, JSON.stringify({ error: 'Job sudah selesai (' + (s.error ? 'gagal: ' + s.error : 'selesai') + ') — tidak ada yang dibatalkan.' }));
  const job = runningJob && runningJob.slug === slug && runningJob.kind === kind ? runningJob : null;
  if (job) {
    killJobProc(job.proc, 'SIGTERM');
    setTimeout(() => { killJobProc(job.proc, 'SIGKILL'); }, 5000);
  }
  const cancelled = { ...s, detail: 'Dibatalkan user', updatedAt: new Date().toISOString(), done: true, error: 'Dibatalkan user' };
  fs.writeFileSync(f, JSON.stringify(cancelled, null, 2));
  return send(res, 200, JSON.stringify({ ok: true, slug, cancelled: true, wasRunning: !!job }));
}
function listEditorialJobs() {
  const base = path.join(OUTPUT, 'editorial');
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const s = path.join(base, d.name, 'status.json');
      if (!fs.existsSync(s)) return { id: d.name, slug: d.name };
      try { return { ...JSON.parse(fs.readFileSync(s, 'utf8')), slug: d.name }; } catch { return { id: d.name, slug: d.name }; }
    })
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}
// Parser multipart/form-data minimal (hanya untuk upload audio editorial):
// field teks + file, batas total 50 MB + overhead. Bukan parser umum.
function parseMultipart(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const m = /multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;]+))/.exec(req.headers['content-type'] || '');
    if (!m) return reject(Object.assign(new Error('Content-Type harus multipart/form-data'), { status: 400 }));
    const boundary = Buffer.from('--' + (m[1] || m[2]).trim());
    const chunks = [];
    let size = 0, tooLarge = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) { tooLarge = true; req.destroy(); } else chunks.push(c);
    });
    req.on('error', reject);
    req.on('end', () => {
      if (tooLarge) return reject(Object.assign(new Error('Upload terlalu besar (maks 50 MB)'), { status: 413 }));
      try { resolve(splitMultipart(Buffer.concat(chunks), boundary)); }
      catch (e) { reject(Object.assign(new Error('Body multipart tidak dapat dibaca: ' + e.message), { status: 400 })); }
    });
  });
}
function splitMultipart(buf, boundary) {
  const fields = {}, files = [];
  let pos = buf.indexOf(boundary);
  if (pos < 0) throw new Error('boundary tidak ditemukan');
  while (true) {
    const headStart = pos + boundary.length + 2; // lewati boundary + CRLF
    const headEnd = buf.indexOf('\r\n\r\n', headStart);
    if (headEnd < 0) break;
    const headers = buf.subarray(headStart, headEnd).toString('utf8');
    const nameMatch = /name="([^"]+)"/.exec(headers);
    const fileMatch = /filename="([^"]*)"/.exec(headers);
    const next = buf.indexOf(boundary, headEnd + 4);
    if (next < 0) break;
    const body = buf.subarray(headEnd + 4, next - 2); // buang CRLF sebelum boundary
    if (nameMatch) {
      if (fileMatch && fileMatch[1] !== '') {
        files.push({ name: nameMatch[1], filename: fileMatch[1], data: Buffer.from(body) });
      } else {
        fields[nameMatch[1]] = body.toString('utf8');
      }
    }
    // boundary penutup diakhiri "--"; berhenti setelahnya.
    pos = next;
    if (buf.subarray(next + boundary.length, next + boundary.length + 2).toString() === '--') break;
  }
  return { fields, files };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;
  try { decodeURIComponent(p); } catch { return send(res, 400, JSON.stringify({ error: 'URL tidak valid' })); }

  if (p === '/' || p === '/index.html') {
    return sendFile(req, res, path.join(ROOT, 'public', 'index.html'));
  }
  if (p === '/api/jobs' && req.method === 'GET') {
    return send(res, 200, JSON.stringify({ jobs: listJobs(), running: runningJob ? runningJob.id : null }));
  }
  // Pencarian lagu di katalog LRCLIB — hanya track dengan lirik synced.
  if (p === '/api/lrclib/search' && req.method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2) return send(res, 400, JSON.stringify({ error: 'Kata kunci minimal 2 karakter' }));
    if (q.length > 120) return send(res, 400, JSON.stringify({ error: 'Kata kunci terlalu panjang' }));
    try {
      return send(res, 200, JSON.stringify({ query: q, results: await searchTracks(q) }));
    } catch (error) {
      return send(res, 502, JSON.stringify({ error: 'Pencarian LRCLIB gagal: ' + error.message }));
    }
  }
  // Wizard langkah 1: prepare — hanya langkah 1-3 ugc.mjs (audio + lirik +
  // jendela). Balas langsung; progress lewat GET /api/jobs/:slug/status.
  if (p === '/api/prepare' && req.method === 'POST') {
    if (runningJob) return send(res, 409, JSON.stringify({ error: 'Ada job yang sedang berjalan: ' + runningJob.id + '. Tunggu sampai selesai.' }));
    return readJsonBody(req, res, (data) => {
      if (!data.song || !String(data.song).trim()) return send(res, 400, JSON.stringify({ error: 'Judul lagu wajib diisi (mis. "Denny Caknan - Sinarengan").' }));
      const slug = slugifySong(data.song);
      const args = ['ugc.mjs', '--song', String(data.song), '--prepare-only'];
      if (data.artist) args.push('--artist', String(data.artist));
      if (data.title) args.push('--title', String(data.title));
      if (data.lrclibId) args.push('--lrclib-id', String(data.lrclibId));
      if (data.trackDuration) args.push('--lrclib-duration', String(data.trackDuration));
      // Default wizard: lirik WAJIB dari LRCLIB (synced). Checkbox
      // "Lanjut tanpa LRCLIB" mengizinkan fallback transkrip Whisper.
      if (data.allowWhisper !== true) args.push('--lrclib-only');
      if (data.url) args.push('--url', String(data.url));
      if (data.ts) args.push('--ts', String(data.ts));
      if (hasValue(data.start)) args.push('--start', String(data.start));
      if (hasValue(data.duration)) args.push('--duration', String(data.duration));
      if (data.res) args.push('--res', String(data.res));
      args.push('--out', path.join(OUTPUT, slug));
      return send(res, 200, JSON.stringify(startJob(args, slug)));
    });
  }
  // Wizard langkah 2: ambil hasil prepare (lirik + jendela) untuk diedit.
  if (p.startsWith('/api/jobs/') && p.endsWith('/prepare') && req.method === 'GET') {
    const slug = decodeURIComponent(p.split('/')[3]);
    if (!/^[a-z0-9-]+$/.test(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
    const f = path.join(OUTPUT, slug, 'prepare.json');
    if (!fs.existsSync(f)) return send(res, 404, JSON.stringify({ error: 'Prepare belum selesai / tidak ditemukan — jalankan langkah 1 dulu.' }));
    return send(res, 200, fs.readFileSync(f, 'utf8'));
  }
  if (p === '/api/generate' && req.method === 'POST') {
    if (runningJob) return send(res, 409, JSON.stringify({ error: 'Ada job yang sedang berjalan: ' + runningJob.id + '. Tunggu sampai selesai.' }));
    return readJsonBody(req, res, (data) => {
      // Wizard langkah 3: {slug, lyrics, ts?, start?, duration?, res?, full?}
      // Lirik hasil edit dipakai sebagai ground truth (via --lyrics-file),
      // audio dipakai ulang dari hasil prepare (via --reuse) — tanpa download ulang.
      if (data.slug && data.lyrics !== undefined) {
        const slug = String(data.slug);
        if (!/^[a-z0-9-]+$/.test(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
        const prepFile = path.join(OUTPUT, slug, 'prepare.json');
        if (!fs.existsSync(prepFile)) return send(res, 404, JSON.stringify({ error: 'Prepare tidak ditemukan — jalankan langkah 1 dulu.' }));
        let prep;
        try { prep = JSON.parse(fs.readFileSync(prepFile, 'utf8')); } catch { return send(res, 400, JSON.stringify({ error: 'prepare.json rusak' })); }
        const lyricsText = String(data.lyrics);
        const args = ['ugc.mjs', '--song', String(prep.song), '--reuse', path.join(OUTPUT, slug, 'project')];
        // Lirik kosong = tidak ada edit -> pakai lirik asli (LRCLIB/Whisper)
        // dari hasil prepare; lirik berisi -> tulis & pakai sebagai --lyrics-file.
        if (lyricsText.trim()) {
          fs.writeFileSync(path.join(OUTPUT, slug, 'lyrics_edit.txt'), lyricsText.endsWith('\n') ? lyricsText : lyricsText + '\n');
          args.push('--lyrics-file', path.join(OUTPUT, slug, 'lyrics_edit.txt'));
        }
        const ts = data.ts ? String(data.ts) : (prep.tsFile || '');
        if (ts) args.push('--ts', ts);
        const start = hasValue(data.start) ? String(data.start) : String(prep.winStart);
        const dur = hasValue(data.duration) ? String(data.duration) : String(prep.winDur);
        if (start) args.push('--start', start);
        if (dur) args.push('--duration', dur);
        pushRenderOpts(args, data);
        args.push('--out', path.join(OUTPUT, slug));
        return send(res, 200, JSON.stringify(startJob(args, slug)));
      }
      // Alur lama (langsung generate penuh dari judul lagu) — dipertahankan.
      if (!data.song || !String(data.song).trim()) return send(res, 400, JSON.stringify({ error: 'Judul lagu wajib diisi (mis. "Denny Caknan - Sinarengan").' }));
      const slug = slugifySong(data.song);
      const args = ['ugc.mjs', '--song', String(data.song)];
      if (data.url) args.push('--url', String(data.url));
      if (data.ts) args.push('--ts', String(data.ts));
      if (hasValue(data.start)) args.push('--start', String(data.start));
      if (hasValue(data.duration)) args.push('--duration', String(data.duration));
      pushRenderOpts(args, data);
      args.push('--out', path.join(OUTPUT, slug));
      return send(res, 200, JSON.stringify(startJob(args, slug)));
    });
  }
  // Status diperkaya (tanpa mengubah isi file status.json):
  // - stepElapsedSec: detik sejak langkah aktif mulai (dari stepStartedAt,
  //   fallback updatedAt) — UI menampilkan "sudah X mnt" + banner macet.
  // - alive: true bila server masih memantau proses job ini (runningJob).
  // - stalled: true bila job belum selesai TAPI prosesnya tidak terpantau
  //   server (server restart / proses mati / dibunuh / PC sleep) — job ini
  //   tidak akan lanjut; UI menampilkan banner stalled + tombol mulai ulang.
  if (p.startsWith('/api/jobs/') && p.endsWith('/status') && req.method === 'GET') {
    const slug = decodeURIComponent(p.split('/')[3]);
    if (!/^[a-z0-9-]+$/.test(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
    return statusResponse(path.join(OUTPUT, slug), slug, 'lyric', res);
  }
  // Batalkan job: kill proses bila masih terpantau server, lalu tandai
  // status.json sebagai dibatalkan supaya UI berhenti polling dan user bisa
  // mulai ulang. Hanya menyentuh job dengan slug ini — job lain aman.
  // - 404: slug/status tidak ada. 409: job sudah selesai (tidak ada yang dibatalkan).
  // - Job stalled (tidak ada proses berjalan tapi belum selesai) BOLEH dibatalkan:
  //   itu justru jalan keluar dari banner stalled.
  if (p.startsWith('/api/jobs/') && p.endsWith('/cancel') && req.method === 'POST') {
    const slug = decodeURIComponent(p.split('/')[3]);
    if (!/^[a-z0-9-]+$/.test(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
    return cancelResponse(path.join(OUTPUT, slug), slug, 'lyric', res);
  }
  // ---- UNSOLICITED. Editorial Studio (pipeline paralel, lirik tidak diubah) ----
  if (p === '/editorial' || p === '/editorial.html') {
    return sendFile(req, res, path.join(ROOT, 'public', 'editorial.html'));
  }
  if (p === '/editorial/preview.html') {
    return sendFile(req, res, path.join(ROOT, 'editorial', 'preview.html'));
  }
  // File statis eksperimen editorial (spike-v1/v2/v3, renderer, render page).
  if (p.startsWith('/editorial/')) {
    const rel = decodeURIComponent(p.slice('/editorial/'.length));
    const full = path.resolve(ROOT, 'editorial', rel);
    if (!inside(path.join(ROOT, 'editorial'), full) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
      return send(res, 404, JSON.stringify({ error: 'File tidak ditemukan' }));
    }
    return sendFile(req, res, full);
  }
  if (p === '/api/editorial/jobs' && req.method === 'GET') {
    return send(res, 200, JSON.stringify({ jobs: listEditorialJobs(), running: runningJob && runningJob.kind === 'editorial' ? runningJob.id : null }));
  }
  // Prepare editorial: upload voice-over + timeline JSON (multipart).
  // Validasi timeline, inspeksi durasi audio asli (ffprobe), samakan timeline
  // dengan durasi audio bila selisih > 50 ms, lalu simpan artefak proyek.
  // Tidak menjalankan job render — itu tugas /api/editorial/generate.
  if (p === '/api/editorial/prepare' && req.method === 'POST') {
    let parsed;
    try { parsed = await parseMultipart(req, MAX_AUDIO_BYTES + 1024 * 1024); }
    catch (e) { return send(res, e.status || 400, JSON.stringify({ error: e.message })); }
    const title = (parsed.fields.title || '').trim();
    if (!title) return send(res, 400, JSON.stringify({ error: 'Judul episode wajib diisi.' }));
    const slug = slugifyTitle(title);
    if (!isEditorialSlug(slug)) return send(res, 400, JSON.stringify({ error: 'Judul episode tidak menghasilkan slug yang valid.' }));
    const tlFile = parsed.files.find((f) => f.name === 'timeline');
    const timelineRaw = tlFile ? tlFile.data.toString('utf8') : (parsed.fields.timeline || '');
    if (!timelineRaw.trim()) return send(res, 400, JSON.stringify({ error: 'Timeline JSON wajib diisi (field timeline atau file timeline.json).' }));
    const { timeline, errors } = parseTimeline(timelineRaw);
    if (errors.length) return send(res, 400, JSON.stringify({ error: 'Timeline tidak valid: ' + errors.join(' ') }));
    const audioFile = parsed.files.find((f) => f.name === 'audio');
    if (!audioFile) return send(res, 400, JSON.stringify({ error: 'File audio voice-over wajib diunggah.' }));
    const ext = path.extname(audioFile.filename || '').toLowerCase();
    if (!AUDIO_EXTS.has(ext)) return send(res, 400, JSON.stringify({ error: 'Format audio tidak didukung (harus wav/mp3/m4a/aac/ogg).' }));
    if (audioFile.data.length > MAX_AUDIO_BYTES) return send(res, 413, JSON.stringify({ error: 'Audio terlalu besar (maks 50 MB).' }));
    if (runningJob && runningJob.kind === 'editorial' && runningJob.slug === slug) {
      return send(res, 409, JSON.stringify({ error: 'Ada job editorial yang sedang berjalan untuk slug ini: ' + runningJob.id }));
    }
    const dir = editorialDir(slug);
    fs.mkdirSync(dir, { recursive: true });
    const audioOut = path.join(dir, 'voiceover' + ext);
    fs.writeFileSync(audioOut, audioFile.data);
    let audio;
    try { audio = probeAudio(audioOut); }
    catch (e) { fs.rmSync(audioOut, { force: true }); return send(res, 400, JSON.stringify({ error: e.message })); }
    const { timeline: finalTimeline, rescaled } = reconcileTimelineWithAudio(timeline, audio.durationMs);
    fs.writeFileSync(path.join(dir, 'timeline.json'), JSON.stringify(finalTimeline, null, 2) + '\n');
    const prepare = {
      slug, title, timeline: 'timeline.json', audio: path.basename(audioOut),
      durationMs: finalTimeline.durationMs, fps: finalTimeline.fps, scenes: finalTimeline.scenes.length,
      audioDurationMs: audio.durationMs, audioCodec: audio.codec, audioSampleRate: audio.sampleRate,
      rescaled, rescaledFromMs: rescaled ? timeline.durationMs : null,
    };
    fs.writeFileSync(path.join(dir, 'prepare.json'), JSON.stringify(prepare, null, 2) + '\n');
    fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({
      slug, song: title, step: 0, totalSteps: 7, done: true, error: null,
      detail: 'Prepare selesai — timeline + audio tersimpan, siap digenerate',
      updatedAt: new Date().toISOString(),
    }, null, 2));
    return send(res, 200, JSON.stringify(prepare));
  }
  if (p.startsWith('/api/editorial/jobs/') && p.endsWith('/timeline') && req.method === 'GET') {
    const slug = decodeURIComponent(p.split('/')[4]);
    if (!isEditorialSlug(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
    const f = path.join(editorialDir(slug), 'timeline.json');
    if (!fs.existsSync(f)) return send(res, 404, JSON.stringify({ error: 'Timeline tidak ditemukan — jalankan prepare dulu.' }));
    return send(res, 200, fs.readFileSync(f, 'utf8'));
  }
  // Simpan timeline hasil edit. Bila durasi tidak cocok dengan audio,
  // timeline di-rescale otomatis (perilaku v3) dan hasilnya dikembalikan.
  if (p.startsWith('/api/editorial/jobs/') && p.endsWith('/timeline') && req.method === 'POST') {
    const slug = decodeURIComponent(p.split('/')[4]);
    if (!isEditorialSlug(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
    if (runningJob && runningJob.kind === 'editorial' && runningJob.slug === slug) {
      return send(res, 409, JSON.stringify({ error: 'Ada job editorial yang sedang berjalan untuk slug ini.' }));
    }
    return readJsonBody(req, res, (data) => {
      const dir = editorialDir(slug);
      const audioCandidates = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^voiceover\.(wav|mp3|m4a|aac|ogg)$/i.test(f)) : [];
      if (!fs.existsSync(path.join(dir, 'timeline.json')) || !audioCandidates.length) {
        return send(res, 404, JSON.stringify({ error: 'Proyek editorial tidak ditemukan — jalankan prepare dulu.' }));
      }
      const { timeline, errors } = parseTimeline(data.timeline);
      if (errors.length) return send(res, 400, JSON.stringify({ error: 'Timeline tidak valid: ' + errors.join(' ') }));
      let audio;
      try { audio = probeAudio(path.join(dir, audioCandidates[0])); }
      catch (e) { return send(res, 400, JSON.stringify({ error: e.message })); }
      const { timeline: finalTimeline, rescaled } = reconcileTimelineWithAudio(timeline, audio.durationMs);
      fs.writeFileSync(path.join(dir, 'timeline.json'), JSON.stringify(finalTimeline, null, 2) + '\n');
      return send(res, 200, JSON.stringify({ slug, durationMs: finalTimeline.durationMs, scenes: finalTimeline.scenes.length, rescaled, timeline: finalTimeline }));
    });
  }
  if (p === '/api/editorial/generate' && req.method === 'POST') {
    if (runningJob) return send(res, 409, JSON.stringify({ error: 'Ada job yang sedang berjalan: ' + runningJob.id + '. Tunggu sampai selesai.' }));
    return readJsonBody(req, res, (data) => {
      const slug = String(data.slug || '');
      if (!isEditorialSlug(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid.' }));
      const dir = editorialDir(slug);
      if (!fs.existsSync(path.join(dir, 'timeline.json')) || !fs.existsSync(path.join(dir, 'prepare.json'))) {
        return send(res, 404, JSON.stringify({ error: 'Proyek editorial tidak ditemukan — jalankan prepare dulu.' }));
      }
      const fps = data.fps === undefined || data.fps === '' ? 30 : Number(data.fps);
      if (!Number.isInteger(fps) || fps < 1 || fps > 120) return send(res, 400, JSON.stringify({ error: 'fps harus integer 1–120.' }));
      const smokeFrames = data.smokeFrames === undefined || data.smokeFrames === '' ? null : Number(data.smokeFrames);
      if (smokeFrames !== null && (!Number.isInteger(smokeFrames) || smokeFrames < 1)) return send(res, 400, JSON.stringify({ error: 'smokeFrames harus integer positif.' }));
      let prep;
      try { prep = JSON.parse(fs.readFileSync(path.join(dir, 'prepare.json'), 'utf8')); } catch { return send(res, 400, JSON.stringify({ error: 'prepare.json rusak' })); }
      const args = ['editorial.mjs', '--slug', slug,
        '--timeline', path.join(dir, 'timeline.json'),
        '--audio', path.join(dir, prep.audio || 'voiceover.wav'),
        '--title', String(prep.title || slug),
        '--fps', String(fps),
        '--out', dir, '--force'];
      if (smokeFrames) args.push('--smoke-frames', String(smokeFrames));
      return send(res, 200, JSON.stringify(startJob(args, slug, { dir, label: prep.title || slug, totalSteps: 7, kind: 'editorial' })));
    });
  }
  if (p.startsWith('/api/editorial/jobs/') && p.endsWith('/status') && req.method === 'GET') {
    const slug = decodeURIComponent(p.split('/')[4]);
    if (!isEditorialSlug(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
    return statusResponse(editorialDir(slug), slug, 'editorial', res);
  }
  if (p.startsWith('/api/editorial/jobs/') && p.endsWith('/cancel') && req.method === 'POST') {
    const slug = decodeURIComponent(p.split('/')[4]);
    if (!isEditorialSlug(slug)) return send(res, 400, JSON.stringify({ error: 'Slug tidak valid' }));
    return cancelResponse(editorialDir(slug), slug, 'editorial', res);
  }
  if (p.startsWith('/output/')) {
    const rel = decodeURIComponent(p.slice('/output/'.length));
    const full = outputFile(rel);
    if (!full) {
      return send(res, 404, JSON.stringify({ error: 'File tidak ditemukan' }));
    }
    return sendFile(req, res, full);
  }
  return send(res, 404, JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Lyric //VSCode UI: http://127.0.0.1:${PORT}/`);
});
