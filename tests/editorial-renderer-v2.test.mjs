import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderFrame, validateTimeline } from "../editorial/spike-v2/renderer.mjs";

const timeline = JSON.parse(await readFile(new URL("../editorial/spike-v2/timeline.json", import.meta.url), "utf8"));

function mockCtx() {
  const calls = [];
  const ctx = {
    calls,
    font: "",
    fillStyle: "",
    textAlign: "",
    textBaseline: "",
    globalAlpha: 1,
    save() { calls.push(["save"]); },
    restore() { calls.push(["restore"]); },
    setTransform() { calls.push(["setTransform", ...arguments]); },
    fillRect(x, y, w, h) { calls.push(["fillRect", x, y, w, h]); },
    beginPath() { calls.push(["beginPath"]); },
    rect(x, y, w, h) { calls.push(["rect", x, y, w, h]); },
    clip() { calls.push(["clip"]); },
    translate(x, y) { calls.push(["translate", x, y]); },
    fillText(text, x, y, maxWidth) { calls.push(["fillText", text, x, y, maxWidth, ctx.font]); },
    measureText() { return { width: 8 }; },
  };
  return ctx;
}

test("v2 renderer draws text in pixel space, not normalized units", () => {
  const ctx = mockCtx();
  renderFrame(ctx, timeline, 9500);
  const texts = ctx.calls.filter((c) => c[0] === "fillText");
  assert.ok(texts.length > 0);
  // Long punchline line: font is size .034 * 1920 = ~65px, x is in pixels.
  const punch = texts.find((c) => c[1] === "CUMA KAMU KEBANYAKAN KOMENTAR.");
  assert.ok(punch, "baris punchline harus digambar");
  assert.match(punch[5], /65\.28px/, "font baris panjang harus ~65px, bukan 0.034px");
  assert.ok(punch[2] > 90 && punch[2] < 200, "x baris punchline dalam pixel dan di kanan bar merah");
  // Nothing is drawn off-canvas to the right.
  for (const [, , x] of texts) assert.ok(x >= 0 && x <= 1080, `fillText x ${x} di luar canvas`);
});

test("v2 tracking header spells the whole brand, one character at a time", () => {
  const ctx = mockCtx();
  renderFrame(ctx, timeline, 500);
  const header = ctx.calls.filter((c) => c[0] === "fillText" && /^[A-Z.]$/.test(c[1]));
  // 12 karakter pertama = "UNSOLICITED."; string tracking berikutnya
  // (footer) mulai lagi dari kiri, jadi hanya urutan dalam satu string
  // yang harus monoton naik.
  const first = header.slice(0, 12).map((c) => c[2]);
  assert.equal(first.length, 12, "header UNSOLICITED. harus 12 karakter, bukan 1");
  for (let i = 1; i < first.length; i++) {
    assert.ok(first[i] > first[i - 1] && first[i] - first[i - 1] < 30, "karakter tracking maju sedikit, bukan melompat keluar canvas");
  }
  assert.ok(Math.max(...header.map((c) => c[2])) < 1080, "seluruh teks tracking muat di canvas");
});

test("v2 punchline bar never covers the first letter", () => {
  const ctx = mockCtx();
  renderFrame(ctx, timeline, 9500);
  const bars = ctx.calls.filter((c) => c[0] === "fillRect" && Math.abs(c[3] - 19.44) < 0.01);
  assert.ok(bars.length >= 1, "bar merah punchline harus digambar");
  const bar = bars[0];
  const texts = ctx.calls.filter((c) => c[0] === "fillText" && c[1] === "KADANG");
  assert.ok(texts.length === 1);
  assert.ok(texts[0][2] >= bar[1] + bar[3], "teks punchline mulai di kanan bar merah");
});

test("v2 long scenes stay above the footer rule", () => {
  const ctx = mockCtx();
  renderFrame(ctx, timeline, 9500);
  const texts = ctx.calls.filter((c) => c[0] === "fillText");
  const punchLast = texts.find((c) => c[1] === "CUMA KAMU KEBANYAKAN KOMENTAR.");
  assert.ok(punchLast, "baris terakhir punchline harus digambar");
  assert.ok(punchLast[3] > 1600 && punchLast[3] < 0.91 * 1920, `baseline baris terakhir ${punchLast[3]} harus di atas garis footer`);
  assert.deepEqual(validateTimeline(timeline), []);
});
