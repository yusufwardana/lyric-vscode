import test from "node:test";
import assert from "node:assert/strict";
import { DURATION_MS, WIDTH, HEIGHT, sceneAt } from "../editorial/spike-v1/renderer.mjs";

test("editorial renderer exposes vertical 1080p canvas and ten-second duration", () => {
  assert.equal(WIDTH, 1080);
  assert.equal(HEIGHT, 1920);
  assert.equal(DURATION_MS, 10000);
});

test("editorial scene boundaries are deterministic", () => {
  assert.equal(sceneAt(0), "opening");
  assert.equal(sceneAt(1199), "opening");
  assert.equal(sceneAt(1200), "mask-reveal");
  assert.equal(sceneAt(3350), "word-stagger");
  assert.equal(sceneAt(6550), "hard-cut");
  assert.equal(sceneAt(8150), "punchline-hold");
  assert.equal(sceneAt(10000), "punchline-hold");
});

test("editorial scene timeline clamps out-of-range seeks", () => {
  assert.equal(sceneAt(-100), "opening");
  assert.equal(sceneAt(50000), "punchline-hold");
});
