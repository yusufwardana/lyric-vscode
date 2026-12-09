import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ffprobeVideo, probeAudio, slugifyTitle, checkTimelineQuality } from "../scripts/editorial.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function makeWav(t, seconds = 2) {
  // Fixture harus berada di dalam repo root: renderer menolak path di luar
  // root (pencegahan traversal). output/ sudah di .gitignore.
  const dir = await fs.mkdtemp(path.join(repo, "output", ".editorial-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const wav = path.join(dir, "vo.wav");
  const r = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`,
    "-ar", "48000", "-ac", "1", wav], { encoding: "utf8" });
  assert.equal(r.status, 0, "ffmpeg harus bisa membuat WAV dummy: " + r.stderr);
  return { dir, wav };
}

function twoSecondTimeline() {
  return {
    version: 2, title: "Tes", width: 1080, height: 1920, fps: 30, durationMs: 2000,
    scenes: [
      { id: "a", startMs: 0, endMs: 1000, role: "hook", voiceText: "Satu.", screenText: ["SATU."], layout: "left", motion: "fade", holdMs: 100 },
      { id: "b", startMs: 1000, endMs: 2000, role: "punchline", voiceText: "Dua kalimat punchline.", screenText: ["DUA", "KALIMAT."], layout: "left", motion: "punchline-hold", holdMs: 400 },
    ],
  };
}

test("editorial helpers: slug, probe audio, dan quality check", async (t) => {
  assert.equal(slugifyTitle("In This Economy? — Episode 001"), "in-this-economy-episode-001");
  const { wav } = await makeWav(t, 2);
  const audio = probeAudio(wav);
  assert.equal(audio.durationMs, 2000);
  assert.equal(audio.sampleRate, 48000);
  const { errors } = checkTimelineQuality(twoSecondTimeline());
  assert.deepEqual(errors, []);
  const bad = twoSecondTimeline();
  bad.scenes[0].screenText = ["BARIS YANG SANGAT PANJANG SEKALI MELEBIHI BATAS"];
  assert.ok(checkTimelineQuality(bad).errors.length > 0, "baris > 32 karakter harus ditolak QA");
});

test("editorial render: 2 detik @30fps jadi MP4 1080x1920 + contact sheet", async (t) => {
  const { dir, wav } = await makeWav(t, 2);
  const timelinePath = path.join(dir, "timeline.json");
  await fs.writeFile(timelinePath, JSON.stringify(twoSecondTimeline(), null, 2));
  const out = path.join(dir, "episode.mp4");
  const r = spawnSync(process.execPath, ["scripts/editorial_render.mjs",
    "--timeline", path.relative(repo, timelinePath), "--audio", path.relative(repo, wav),
    "--out", path.relative(repo, out), "--fps", "30",
    "--preview-dir", path.relative(repo, path.join(dir, "preview"))],
    { cwd: repo, encoding: "utf8" });
  assert.equal(r.status, 0, "render harus sukses: " + (r.stderr || r.stdout).slice(-2000));
  const summary = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
  assert.equal(summary.resolution, "1080x1920");
  assert.equal(summary.fps, 30);
  const probe = ffprobeVideo(out);
  assert.equal(probe.width, 1080);
  assert.equal(probe.height, 1920);
  assert.equal(probe.fps, "30/1");
  assert.ok(Math.abs(probe.durationSec - 2) <= 0.5, "durasi video ~2 dtk, dapat " + probe.durationSec);
  assert.ok(probe.audio, "video harus punya stream audio");
  assert.ok(await fs.stat(path.join(dir, "preview", "contact_sheet.jpg")).then((s) => s.size > 1000));
  const frames = (await fs.readdir(path.join(dir, "preview"))).filter((f) => /^seq_\d+\.png$/.test(f));
  assert.equal(frames.length, 12, "contact sheet harus dari 12 frame");
});

test("editorial CLI smoke: status done + REPORT + QA lolos", async (t) => {
  const { dir, wav } = await makeWav(t, 2);
  const timelinePath = path.join(dir, "timeline.json");
  await fs.writeFile(timelinePath, JSON.stringify(twoSecondTimeline(), null, 2));
  const outDir = path.join(dir, "out");
  const r = spawnSync(process.execPath, ["editorial.mjs", "--slug", "tes-episode",
    "--timeline", path.relative(repo, timelinePath), "--audio", path.relative(repo, wav),
    "--title", "Tes Episode", "--out", path.relative(repo, outDir), "--smoke-frames", "30", "--force"],
    { cwd: repo, encoding: "utf8" });
  assert.equal(r.status, 0, "CLI editorial harus sukses: " + (r.stderr || r.stdout).slice(-2000));
  const status = JSON.parse(await fs.readFile(path.join(outDir, "status.json"), "utf8"));
  assert.equal(status.done, true);
  assert.equal(status.error, null);
  const report = JSON.parse(await fs.readFile(path.join(outDir, "report.json"), "utf8"));
  assert.equal(report.qa.filter((c) => !c.ok).length, 0, "semua check QA harus lolos");
  assert.ok(report.qa.length >= 8);
  const md = await fs.readFile(path.join(outDir, "REPORT.md"), "utf8");
  assert.match(md, /Tes Episode/);
  assert.match(md, /1080x1920/);
});
