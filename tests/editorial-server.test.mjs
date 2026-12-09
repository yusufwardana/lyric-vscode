import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fixtureServer, post } from "./helpers/server.mjs";

function timelineFixture(durationMs = 2000) {
  const half = Math.floor(durationMs / 2);
  return {
    version: 2, title: "Tes", width: 1080, height: 1920, fps: 30, durationMs,
    scenes: [
      { id: "a", startMs: 0, endMs: half, role: "hook", voiceText: "Satu.", screenText: ["SATU."], layout: "left", motion: "fade", holdMs: 100 },
      { id: "b", startMs: half, endMs: durationMs, role: "punchline", voiceText: "Dua.", screenText: ["DUA."], layout: "left", motion: "punchline-hold", holdMs: 200 },
    ],
  };
}

async function makeWavBuffer(seconds = 2) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "editorial-server-"));
  const wav = path.join(dir, "vo.wav");
  const r = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`,
    "-ar", "48000", "-ac", "1", wav], { encoding: "utf8" });
  assert.equal(r.status, 0, "ffmpeg harus bisa membuat WAV dummy");
  const buf = await fs.readFile(wav);
  await fs.rm(dir, { recursive: true, force: true });
  return buf;
}

async function prepareOk(base, title = "Tes Episode") {
  const wav = await makeWavBuffer(2);
  const fd = new FormData();
  fd.append("title", title);
  fd.append("timeline", JSON.stringify(timelineFixture(2000)));
  fd.append("audio", new Blob([wav], { type: "audio/wav" }), "voiceover.wav");
  const r = await fetch(base + "/api/editorial/prepare", { method: "POST", body: fd });
  const body = await r.json();
  assert.equal(r.status, 200, "prepare harus sukses: " + JSON.stringify(body));
  return body;
}

test("editorial: halaman studio + file statis spike tersedia", async (t) => {
  const { base } = await fixtureServer(t);
  const page = await fetch(base + "/editorial.html");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Editorial Studio/);
  const renderer = await fetch(base + "/editorial/spike-v2/renderer.mjs");
  assert.equal(renderer.status, 200);
  assert.match(renderer.headers.get("content-type"), /javascript/);
  assert.equal((await fetch(base + "/editorial/../../server.mjs")).status, 404, "traversal keluar folder editorial harus ditolak");
});

test("editorial prepare menolak timeline rusak, audio hilang, dan format salah", async (t) => {
  const { base } = await fixtureServer(t);
  const wav = await makeWavBuffer(2);
  // Timeline bukan JSON.
  let fd = new FormData();
  fd.append("title", "Tes");
  fd.append("timeline", "{bukan json");
  fd.append("audio", new Blob([wav], { type: "audio/wav" }), "voiceover.wav");
  let r = await fetch(base + "/api/editorial/prepare", { method: "POST", body: fd });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Timeline/);
  // Tanpa audio.
  fd = new FormData();
  fd.append("title", "Tes");
  fd.append("timeline", JSON.stringify(timelineFixture(2000)));
  r = await fetch(base + "/api/editorial/prepare", { method: "POST", body: fd });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /audio/);
  // Format audio salah.
  fd = new FormData();
  fd.append("title", "Tes");
  fd.append("timeline", JSON.stringify(timelineFixture(2000)));
  fd.append("audio", new Blob([wav], { type: "audio/wav" }), "voiceover.txt");
  r = await fetch(base + "/api/editorial/prepare", { method: "POST", body: fd });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Format audio/);
  // Timeline tidak valid (scene overlap).
  const bad = timelineFixture(2000);
  bad.scenes[1].startMs = 500;
  fd = new FormData();
  fd.append("title", "Tes");
  fd.append("timeline", JSON.stringify(bad));
  fd.append("audio", new Blob([wav], { type: "audio/wav" }), "voiceover.wav");
  r = await fetch(base + "/api/editorial/prepare", { method: "POST", body: fd });
  assert.equal(r.status, 400);
});

test("editorial prepare + timeline round-trip + rescale + generate + jobs", async (t) => {
  const f = await fixtureServer(t);
  const prep = await prepareOk(f.base, "Tes Episode");
  assert.equal(prep.slug, "tes-episode");
  assert.equal(prep.durationMs, 2000);
  assert.equal(prep.scenes, 2);
  assert.equal(prep.rescaled, false);
  // Timeline tersimpan bisa dibaca kembali.
  const tl = await (await fetch(f.base + "/api/editorial/jobs/tes-episode/timeline")).json();
  assert.equal(tl.durationMs, 2000);
  assert.equal(tl.scenes.length, 2);
  // Simpan timeline yang durasinya tidak cocok -> di-rescale ke audio.
  const r = await post(f.base, "/api/editorial/jobs/tes-episode/timeline", { timeline: timelineFixture(5000) });
  assert.equal(r.status, 200, "simpan timeline harus sukses");
  const saved = await r.json();
  assert.equal(saved.rescaled, true);
  assert.equal(saved.durationMs, 2000);
  // Generate memakai CLI editorial (stub di fixture).
  const g = await post(f.base, "/api/editorial/generate", { slug: "tes-episode", fps: 30 });
  assert.equal(g.status, 200, "generate harus sukses: " + JSON.stringify(await g.json().catch(() => ({}))));
  const args = await f.editorialArgs();
  assert.equal(args[args.indexOf("--slug") + 1], "tes-episode");
  assert.equal(args[args.indexOf("--fps") + 1], "30");
  assert.ok(args.includes("--force"));
  for (let i = 0; i < 50; i++) {
    const s = await (await fetch(f.base + "/api/editorial/jobs/tes-episode/status")).json();
    if (s.done) { assert.equal(s.error, null); break; }
    await delay(100);
    if (i === 49) throw new Error("status editorial tidak selesai");
  }
  // Daftar job editorial memuat episode; daftar job lirik tidak tercemar
  // folder 'editorial'.
  const jobs = await (await fetch(f.base + "/api/editorial/jobs")).json();
  assert.equal(jobs.jobs[0].slug, "tes-episode");
  const lyricJobs = await (await fetch(f.base + "/api/jobs")).json();
  assert.ok(!lyricJobs.jobs.some((j) => j.slug === "editorial"), "folder editorial bukan job lirik");
  // Status/cancel untuk slug yang tidak ada.
  assert.equal((await fetch(f.base + "/api/editorial/jobs/tidak-ada/status")).status, 404);
  assert.equal((await post(f.base, "/api/editorial/jobs/tidak-ada/cancel", {})).status, 404);
  // Generate tanpa prepare -> 404.
  assert.equal((await post(f.base, "/api/editorial/generate", { slug: "belum-ada" })).status, 404);
  // fps tidak valid -> 400.
  assert.equal((await post(f.base, "/api/editorial/generate", { slug: "tes-episode", fps: 0 })).status, 400);
});
