import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { detectSilence, rescaleTimelineToDuration, snapSceneCutsToSilence } from "../editorial/spike-v3/audio-timeline.mjs";

const source = JSON.parse(await readFile(new URL("../editorial/spike-v2/timeline.json", import.meta.url), "utf8"));

test("audio duration becomes the exact timeline duration", () => {
  const next = rescaleTimelineToDuration(source, 12345);
  assert.equal(next.durationMs, 12345);
  assert.equal(next.scenes[0].startMs, 0);
  assert.equal(next.scenes.at(-1).endMs, 12345);
  for (let i = 1; i < next.scenes.length; i++) assert.equal(next.scenes[i].startMs, next.scenes[i - 1].endMs);
  assert.equal(next.audio.timingSource, "voice-over");
});

test("silence detector finds a sustained low-amplitude interval", () => {
  const sampleRate = 1000;
  const samples = new Float32Array(1000);
  for (let i = 0; i < samples.length; i++) samples[i] = i < 300 || i >= 600 ? 0.2 : 0;
  const ranges = detectSilence(samples, sampleRate, { windowMs: 20, minSilenceMs: 100, thresholdDb: -38 });
  assert.equal(ranges.length, 1);
  assert.ok(ranges[0].startMs <= 300);
  assert.ok(ranges[0].endMs >= 600);
});

test("silence snapping moves a cut to a nearby pause without breaking continuity", () => {
  const scaled = rescaleTimelineToDuration(source, 10000);
  const snapped = snapSceneCutsToSilence(scaled, [{ startMs: 1400, endMs: 1600 }], { maxDistanceMs: 500 });
  assert.equal(snapped.scenes[0].endMs, 1500);
  assert.equal(snapped.scenes[1].startMs, 1500);
  for (let i = 1; i < snapped.scenes.length; i++) assert.equal(snapped.scenes[i].startMs, snapped.scenes[i - 1].endMs);
  for (const scene of snapped.scenes) assert.ok(scene.holdMs <= scene.endMs - scene.startMs);
});

test("rescaling rejects invalid audio duration", () => {
  assert.throws(() => rescaleTimelineToDuration(source, 0), /lebih dari nol/);
});
