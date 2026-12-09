import test from "node:test";
import assert from "node:assert/strict";
import {
  MOTIONS,
  CHAR_STAGGER_MAX_LINE,
  glitchState,
  renderFrame,
  validateTimeline,
} from "../editorial/spike-v2/renderer.mjs";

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
    scale(sx, sy) { calls.push(["scale", sx, sy]); },
    fillText(text, x, y, maxWidth) { calls.push(["fillText", text, x, y, maxWidth, ctx.font, ctx.fillStyle, ctx.globalAlpha]); },
    measureText() { return { width: 8 }; },
  };
  return ctx;
}

function mockCtxNoScale() {
  const ctx = mockCtx();
  delete ctx.scale;
  return ctx;
}

function scene(id, startMs, endMs, motion, screenText, role = "phrase") {
  return { id, startMs, endMs, role, voiceText: "Suara.", screenText, layout: "left", motion, holdMs: 0, notes: "" };
}

const effectsTimeline = {
  version: 2,
  title: "Efek baru",
  width: 1080,
  height: 1920,
  fps: 30,
  durationMs: 6000,
  scenes: [
    scene("g", 0, 2000, "glitch", ["GLITCH."]),
    scene("s", 2000, 4000, "scale-punch", ["PUNCH!"]),
    scene("c", 4000, 6000, "char-stagger", ["IN THIS?"]),
  ],
};

test("validator menerima 3 motion baru dan tetap menolak motion tidak dikenal", () => {
  assert.ok(MOTIONS.includes("glitch"));
  assert.ok(MOTIONS.includes("scale-punch"));
  assert.ok(MOTIONS.includes("char-stagger"));
  assert.equal(CHAR_STAGGER_MAX_LINE, 12);
  for (const motion of ["fade", "mask-reveal", "word-stagger", "hard-cut", "punchline-hold"]) {
    assert.ok(MOTIONS.includes(motion), `motion lama ${motion} harus tetap ada`);
  }
  assert.deepEqual(validateTimeline(effectsTimeline), []);
  const bad = structuredClone(effectsTimeline);
  bad.scenes[0].motion = "spin";
  assert.ok(validateTimeline(bad).some((e) => e.includes("motion tidak dikenal")));
});

test("char-stagger menolak baris panjang dan menerima batas 12 karakter", () => {
  const long = structuredClone(effectsTimeline);
  long.scenes[2].screenText = ["TERLALU PANJANG."];
  const errors = validateTimeline(long);
  assert.ok(errors.some((e) => e.includes("char-stagger") && e.includes("12")), errors.join(" "));
  const edge = structuredClone(effectsTimeline);
  edge.scenes[2].screenText = ["DUA BELAS CH"]; // tepat 12 karakter
  assert.deepEqual(validateTimeline(edge), []);
});

test("glitch deterministik: jendela tetap, di luar jendela tidak aktif", () => {
  // Scene 0–2000 ms: jendela 600–660 ms dan 1360–1420 ms.
  assert.equal(glitchState(effectsTimeline, 100).active, false);
  assert.equal(glitchState(effectsTimeline, 1000).active, false);
  assert.equal(glitchState(effectsTimeline, 1900).active, false);
  const a = glitchState(effectsTimeline, 630);
  const b = glitchState(effectsTimeline, 630);
  assert.deepEqual(a, b, "glitch di timestamp sama harus identik");
  assert.equal(a.active, true);
  assert.ok(a.dx !== 0, "glitch menggeser bayangan");
  assert.equal(glitchState(effectsTimeline, 1400).active, true);
  assert.equal(glitchState(effectsTimeline, 1400).dx, -a.dx, "jendela kedua bergeser ke arah berlawanan");
});

test("render deterministik: frame sama di timestamp sama untuk ketiga efek", () => {
  for (const t of [630, 2100, 4050, 5900]) {
    const c1 = mockCtx();
    const c2 = mockCtx();
    renderFrame(c1, effectsTimeline, t);
    renderFrame(c2, effectsTimeline, t);
    assert.deepEqual(c1.calls, c2.calls, `frame di t=${t} harus identik`);
  }
});

test("glitch hanya menambah bayangan merah di dalam jendela, teks utama tetap", () => {
  const off = mockCtx();
  renderFrame(off, effectsTimeline, 100);
  const offTexts = off.calls.filter((c) => c[0] === "fillText" && c[1] === "GLITCH.");
  assert.equal(offTexts.length, 1, "di luar jendela glitch hanya ada teks utama");

  const on = mockCtx();
  renderFrame(on, effectsTimeline, 630);
  const onTexts = on.calls.filter((c) => c[0] === "fillText" && c[1] === "GLITCH.");
  assert.equal(onTexts.length, 2, "di dalam jendela ada teks utama + bayangan glitch");
  // Mock tidak menerapkan transform ke koordinat fillText, jadi geseran
  // dibuktikan lewat panggilan translate (di canvas asli translate yang
  // menggeser bayangan). Bayangan harus lebih redup dari teks utama.
  assert.ok(on.calls.some((c) => c[0] === "translate" && c[1] === glitchState(effectsTimeline, 630).dx && c[2] === 0), "bayangan digambar dengan translate sebesar dx");
  assert.ok(onTexts[1][7] < 1, "bayangan lebih redup dari teks utama");
});

test("scale-punch masuk dari 0.92 ke 1.0 dan posisi akhir teks tidak berubah", () => {
  const early = mockCtx();
  renderFrame(early, effectsTimeline, 2100);
  const scales = early.calls.filter((c) => c[0] === "scale");
  assert.ok(scales.length >= 1, "scale-punch harus memanggil ctx.scale");
  for (const [, sx, sy] of scales) {
    assert.ok(sx >= 0.92 && sx <= 1, `scale ${sx} harus 0.92–1.0`);
    assert.equal(sx, sy, "scale seragam di x dan y");
  }
  assert.ok(scales[0][1] < 1, "di awal scene scale masih di bawah 1.0");

  const late = mockCtx();
  renderFrame(late, effectsTimeline, 3900);
  const lateScales = late.calls.filter((c) => c[0] === "scale");
  assert.ok(lateScales.every(([, sx]) => sx === 1), "di akhir scene scale harus tepat 1.0");

  // Posisi akhir teks sama dengan scene fade yang setara.
  const fadeTimeline = structuredClone(effectsTimeline);
  fadeTimeline.scenes[1].motion = "fade";
  const punch = mockCtx();
  renderFrame(punch, effectsTimeline, 3900);
  const faded = mockCtx();
  renderFrame(faded, fadeTimeline, 3900);
  const punchText = punch.calls.find((c) => c[0] === "fillText" && c[1] === "PUNCH!");
  const fadeText = faded.calls.find((c) => c[0] === "fillText" && c[1] === "PUNCH!");
  assert.deepEqual([punchText[2], punchText[3]], [fadeText[2], fadeText[3]], "posisi akhir scale-punch sama dengan fade");
});

test("scale-punch tidak pecah di mock lama tanpa ctx.scale", () => {
  const ctx = mockCtxNoScale();
  assert.doesNotThrow(() => renderFrame(ctx, effectsTimeline, 2100));
  assert.ok(ctx.calls.some((c) => c[0] === "fillText" && c[1] === "PUNCH!"));
});

test("char-stagger muncul per karakter, progresif dan berurutan", () => {
  // Header/footer tracking juga digambar per karakter, jadi saring hanya
  // baris scene (y sekitar 1018 px, jauh dari header ~128 px dan footer
  // ~1814 px).
  const sceneChars = (calls) => calls.filter((c) => c[0] === "fillText" && c[1].length === 1 && c[3] > 900 && c[3] < 1200);
  const early = mockCtx();
  renderFrame(early, effectsTimeline, 4050);
  const earlyChars = sceneChars(early.calls);
  assert.ok(earlyChars.length >= 1 && earlyChars.length < 8, `di awal scene hanya sebagian karakter muncul (${earlyChars.length}/8)`);
  assert.equal(earlyChars.map((c) => c[1]).join(""), "IN THIS?".slice(0, earlyChars.length), "karakter muncul dari kiri ke kanan");

  const late = mockCtx();
  renderFrame(late, effectsTimeline, 5900);
  const lateChars = sceneChars(late.calls);
  assert.equal(lateChars.length, 8, "di akhir scene semua 8 karakter muncul");
  assert.equal(lateChars.map((c) => c[1]).join(""), "IN THIS?");
  for (let i = 1; i < lateChars.length; i++) {
    assert.ok(lateChars[i][2] > lateChars[i - 1][2], "posisi karakter maju ke kanan");
  }
});

test("ketiga efek tidak menggambar di luar canvas", () => {
  for (const t of [0, 630, 1400, 2100, 3900, 4050, 5900, 5999]) {
    const ctx = mockCtx();
    renderFrame(ctx, effectsTimeline, t);
    for (const c of ctx.calls.filter((c) => c[0] === "fillText")) {
      assert.ok(c[2] >= 0 && c[2] <= 1080, `fillText x ${c[2]} di luar canvas pada t=${t}`);
      assert.ok(c[3] >= 0 && c[3] <= 1920, `fillText y ${c[3]} di luar canvas pada t=${t}`);
    }
  }
});
