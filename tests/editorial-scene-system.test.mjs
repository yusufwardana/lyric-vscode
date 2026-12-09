import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { sceneAt, validateTimeline } from "../editorial/spike-v2/renderer.mjs";

const timeline = JSON.parse(await readFile(new URL("../editorial/spike-v2/timeline.json", import.meta.url), "utf8"));

test("v2 example timeline passes schema and timing validation", () => {
  assert.deepEqual(validateTimeline(timeline), []);
  assert.equal(timeline.scenes.length, 5);
});

test("scene selection follows exact boundaries and clamps", () => {
  assert.equal(sceneAt(timeline, 0).id, "opening");
  assert.equal(sceneAt(timeline, 1199).id, "opening");
  assert.equal(sceneAt(timeline, 1200).id, "mask-reveal");
  assert.equal(sceneAt(timeline, 3350).id, "word-stagger");
  assert.equal(sceneAt(timeline, 6550).id, "hard-cut");
  assert.equal(sceneAt(timeline, 8150).id, "punchline-hold");
  assert.equal(sceneAt(timeline, 10000).id, "punchline-hold");
  assert.equal(sceneAt(timeline, -100).id, "opening");
});

test("validator rejects duplicate IDs, timeline gaps, and unsupported motion", () => {
  const invalid = structuredClone(timeline);
  invalid.scenes[1].id = invalid.scenes[0].id;
  invalid.scenes[2].startMs += 100;
  invalid.scenes[3].motion = "spin-the-camera";
  const errors = validateTimeline(invalid);
  assert.ok(errors.some(error => error.includes("unik")));
  assert.ok(errors.some(error => error.includes("berurutan")));
  assert.ok(errors.some(error => error.includes("motion tidak dikenal")));
});

test("duration must match the final scene boundary", () => {
  const invalid = { ...timeline, durationMs: 11000 };
  assert.ok(validateTimeline(invalid).some(error => error.includes("scene terakhir")));
});
