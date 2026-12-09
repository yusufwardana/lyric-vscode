export const WIDTH = 1080;
export const HEIGHT = 1920;
export const COLORS = Object.freeze({ bg: "#111111", paper: "#F2F0EB", red: "#D92D32", gray: "#777777" });
export const LAYOUTS = Object.freeze(["left", "center", "stack"]);
export const MOTIONS = Object.freeze(["fade", "mask-reveal", "word-stagger", "hard-cut", "punchline-hold", "glitch", "scale-punch", "char-stagger"]);
// char-stagger hanya untuk baris pendek: animasi per huruf 30 ms/karakter
// dengan reveal 150 ms/karakter. Baris lebih panjang dari ini tidak terbaca
// bila di-stagger per huruf, jadi validator menolaknya (tanpa fallback
// diam-diam) — lihat validateTimeline.
export const CHAR_STAGGER_MAX_LINE = 12;
export const CHAR_STAGGER_DELAY_MS = 30;
export const CHAR_STAGGER_REVEAL_MS = 150;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (v) => 1 - Math.pow(1 - clamp(v), 3);

// Glitch halus yang deterministik: dua jendela singkat per scene
// (30–33% dan 68–71% durasi scene, masing-masing 2–3 frame @30fps),
// bukan acak tiap frame dan bukan goyangan kamera. Di luar jendela,
// tidak ada glitch sama sekali. dx diturunkan dari indeks scene,
// jadi frame yang sama di timestamp yang sama selalu identik.
export function glitchState(data, timeMs) {
  const scene = sceneAt(data, timeMs);
  const index = data.scenes.indexOf(scene);
  const sceneDuration = scene.endMs - scene.startMs;
  const localMs = clamp(Number(timeMs) || 0, 0, data.durationMs) - scene.startMs;
  const windows = [
    [0.30 * sceneDuration, 0.33 * sceneDuration, 1],
    [0.68 * sceneDuration, 0.71 * sceneDuration, -1],
  ];
  for (const [start, end, sign] of windows) {
    if (localMs >= start && localMs < end) {
      const dx = sign * (4 + ((index * 3) % 3) * 2);
      return { active: true, dx, sceneId: scene.id };
    }
  }
  return { active: false, dx: 0, sceneId: scene.id };
}

export function validateTimeline(data) {
  const errors = [];
  if (!data || typeof data !== "object") return ["Timeline harus berupa object JSON."];
  if (data.version !== 2) errors.push("version harus bernilai 2.");
  if (data.width !== WIDTH || data.height !== HEIGHT) errors.push("Ukuran canvas harus 1080 × 1920.");
  if (!Number.isInteger(data.durationMs) || data.durationMs <= 0) errors.push("durationMs harus berupa integer positif.");
  if (!Number.isInteger(data.fps) || data.fps < 1 || data.fps > 120) errors.push("fps harus integer antara 1 dan 120.");
  if (!Array.isArray(data.scenes) || data.scenes.length === 0) return [...errors, "scenes harus berisi minimal satu scene."];
  const ids = new Set();
  let previousEnd = 0;
  data.scenes.forEach((scene, index) => {
    const label = scene?.id || `scene-${index + 1}`;
    if (!scene || typeof scene !== "object") { errors.push(`${label}: scene harus berupa object.`); return; }
    if (typeof scene.id !== "string" || !scene.id.trim() || ids.has(scene.id)) errors.push(`${label}: id wajib ada dan harus unik.`);
    ids.add(scene.id);
    if (!Number.isInteger(scene.startMs) || !Number.isInteger(scene.endMs) || scene.startMs < 0 || scene.endMs <= scene.startMs) errors.push(`${label}: rentang waktu tidak valid.`);
    if (scene.startMs !== previousEnd) errors.push(`${label}: timeline harus berurutan tanpa celah atau overlap (mulai di ${previousEnd}ms).`);
    previousEnd = scene.endMs;
    if (!Array.isArray(scene.screenText) || scene.screenText.length === 0 || scene.screenText.some(line => typeof line !== "string" || !line.trim())) errors.push(`${label}: screenText harus berupa array teks yang tidak kosong.`);
    if (typeof scene.voiceText !== "string") errors.push(`${label}: voiceText wajib berupa string.`);
    if (!LAYOUTS.includes(scene.layout)) errors.push(`${label}: layout tidak dikenal.`);
    if (!MOTIONS.includes(scene.motion)) errors.push(`${label}: motion tidak dikenal.`);
    if (scene.motion === "char-stagger" && scene.screenText.some((line) => line.length > CHAR_STAGGER_MAX_LINE)) {
      errors.push(`${label}: char-stagger hanya untuk baris pendek (<= ${CHAR_STAGGER_MAX_LINE} karakter per baris).`);
    }
    if (!Number.isInteger(scene.holdMs) || scene.holdMs < 0 || scene.holdMs > scene.endMs - scene.startMs) errors.push(`${label}: holdMs harus berada dalam durasi scene.`);
  });
  if (Number.isInteger(data.durationMs) && previousEnd !== data.durationMs) errors.push("endMs scene terakhir harus sama dengan durationMs.");
  return errors;
}

export function sceneAt(data, timeMs) {
  const t = clamp(Number(timeMs) || 0, 0, data.durationMs);
  return data.scenes.find(scene => t >= scene.startMs && (t < scene.endMs || t === data.durationMs && scene.endMs === data.durationMs)) || data.scenes[data.scenes.length - 1];
}

function drawText(ctx, value, x, y, size, color, align = "left", weight = 900) {
  // Gambar dalam ruang pixel, bukan ruang ternormalisasi: di bawah
  // ctx.scale(WIDTH, HEIGHT) yang lama, glyph 65px tapi advance hanya
  // ~12px/karakter, sehingga baris panjang (>23 karakter) jadi bubur
  // yang tidak terbaca. size/x/y tetap ternormalisasi di call site.
  ctx.save();
  ctx.font = `${weight} ${size * HEIGHT}px Impact, "Arial Narrow", "Helvetica Neue", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(value, x * WIDTH, y * HEIGHT, 930);
  ctx.restore();
}

function drawTracking(ctx, value, x, y, size, color) {
  ctx.save();
  ctx.font = `600 ${size * HEIGHT}px "Courier New", monospace`;
  ctx.fillStyle = color;
  let cursor = x * WIDTH;
  for (const char of value) { ctx.fillText(char, cursor, y * HEIGHT); cursor += ctx.measureText(char).width + 1.2; }
  ctx.restore();
}

export function renderFrame(ctx, data, timeMs) {
  const t = clamp(Number(timeMs) || 0, 0, data.durationMs);
  const scene = sceneAt(data, t);
  const local = (t - scene.startMs) / (scene.endMs - scene.startMs);
  ctx.save();
  ctx.setTransform(WIDTH, 0, 0, HEIGHT, 0, 0);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
  // Ruang pixel mulai di sini (lihat drawText): semua koordinat di bawah
  // tetap ternormalisasi 0..1 dan dikonversi ke pixel di tempat.
  const px = (v) => v * WIDTH;
  const py = (v) => v * HEIGHT;

  drawTracking(ctx, "UNSOLICITED.", .067, .067, .011, COLORS.paper);
  drawTracking(ctx, "OPINIONS DEPARTMENT", .067, .09, .008, COLORS.gray);
  drawTracking(ctx, `${String(data.scenes.indexOf(scene) + 1).padStart(2, "0")} / ${String(data.scenes.length).padStart(2, "0")}`, .82, .067, .008, COLORS.gray);
  ctx.globalAlpha = .45; ctx.fillStyle = COLORS.gray; ctx.fillRect(px(.067), py(.112), px(.866), py(.0012)); ctx.globalAlpha = 1;

  const lines = scene.screenText;
  const isStack = scene.layout === "stack";
  // Bar merah punchline digambar di kiri teks, jadi teksnya digeser ke
  // kanan selebar bar + celah — sebelumnya bar menimpa huruf pertama.
  const isPunch = scene.role === "punchline" && scene.layout !== "center";
  const align = scene.layout === "center" ? "center" : "left";
  const x = scene.layout === "center" ? .5 : .067 + (isPunch ? .032 : 0);
  // Jaga seluruh blok teks di atas garis footer (.91): scene 1–3 baris
  // mempertahankan posisi historisnya; blok yang lebih panjang naik.
  const baseY = scene.layout === "center" ? .52 - (lines.length - 1) * .07 : isStack ? .39 : Math.min(.53, .88 - (lines.length - 1) * .13);
  const gap = isStack ? .125 : scene.layout === "center" ? .14 : .13;
  const sceneDuration = scene.endMs - scene.startMs;
  const sceneIndex = data.scenes.indexOf(scene);
  const glitch = scene.motion === "glitch" ? glitchState(data, t) : { active: false, dx: 0 };
  const revealFraction = scene.motion === "punchline-hold" ? Math.max(.08, (sceneDuration - scene.holdMs) / sceneDuration) : .3;
  const startProgress = scene.motion === "hard-cut" ? 1 : easeOut(local / revealFraction);

  lines.forEach((line, index) => {
    const isPunchLine = index === lines.length - 1 && (scene.role === "punchline" || scene.motion === "word-stagger");
    const color = isPunchLine ? COLORS.red : COLORS.paper;
    const size = line.length > 23 ? .034 : line.length > 15 ? .066 : line.length > 10 ? .082 : .105;
    const y = baseY + index * gap;

    // char-stagger: gambar per karakter, masing-masing tertunda
    // CHAR_STAGGER_DELAY_MS dari karakter sebelumnya dan reveal
    // CHAR_STAGGER_REVEAL_MS. Posisi tiap karakter tetap (diukur dulu),
    // jadi teks tidak bergeser saat karakter muncul. Validator sudah
    // menolak baris > CHAR_STAGGER_MAX_LINE, jadi tidak ada fallback.
    if (scene.motion === "char-stagger") {
      const fontPx = size * HEIGHT;
      ctx.save();
      ctx.font = `900 ${fontPx}px Impact, "Arial Narrow", "Helvetica Neue", sans-serif`;
      const advances = [...line].map((ch) => ctx.measureText(ch).width + 2);
      const totalWidth = advances.reduce((a, b) => a + b, 0);
      let charX = align === "center" ? px(.5) - totalWidth / 2 : px(x);
      const tMs = local * sceneDuration;
      [...line].forEach((ch, charIndex) => {
        const charProgress = easeOut((tMs - charIndex * CHAR_STAGGER_DELAY_MS) / CHAR_STAGGER_REVEAL_MS);
        if (charProgress > 0) {
          ctx.save();
          ctx.globalAlpha = charProgress;
          drawText(ctx, ch, charX / WIDTH, y, size, color, "left");
          ctx.restore();
        }
        charX += advances[charIndex];
      });
      ctx.restore();
      return;
    }

    let progress = startProgress;
    if (scene.motion === "word-stagger") progress = easeOut((local - index * .13) / .28);
    if (scene.motion === "mask-reveal") progress = easeOut((local - index * .12) / .35);
    if (scene.motion === "fade") progress = easeOut(local / .4);
    const isPunch = isPunchLine;
    ctx.save();
    ctx.globalAlpha = progress;
    if (scene.motion === "word-stagger") ctx.translate((1 - progress) * -.035 * WIDTH, 0);
    if (scene.motion === "mask-reveal") {
      ctx.beginPath();
      ctx.rect(px(x - .008), py(y - size), px(.94 * progress), py(size + .035));
      ctx.clip();
    }
    if (scene.motion === "hard-cut") ctx.globalAlpha = 1;
    // scale-punch: scale 0.92 → 1.0 (easeOut, 25% awal scene) di sekitar
    // titik jangkar baris, jadi posisi akhir teks sama persis dengan
    // motion lain dan tidak ada clipping (scale < 1 hanya mengecil ke
    // arah jangkar). Dijaga dengan typeof agar mock lama tanpa scale
    // tidak pecah — di canvas asli ctx.scale selalu ada.
    if (scene.motion === "scale-punch" && typeof ctx.scale === "function") {
      const s = 0.92 + 0.08 * easeOut(local / 0.25);
      ctx.translate(px(x), py(y));
      ctx.scale(s, s);
      ctx.translate(-px(x), -py(y));
    }
    drawText(ctx, line, x, y, size, color, align);
    ctx.restore();
    // glitch: bayangan merah bergeser dx piksel, hanya di dalam jendela
    // glitchState (jarang, singkat) dan hanya pada blok teks — header/
    // footer tidak ikut. Alpha mengikuti progress baris supaya teks
    // tetap terbaca di luar jendela (tidak ada bayangan sama sekali).
    if (glitch.active) {
      ctx.save();
      ctx.globalAlpha = 0.45 * progress;
      ctx.translate(glitch.dx, 0);
      drawText(ctx, line, x, y, size, COLORS.red, align);
      ctx.restore();
    }
  });

  if (isPunch) {
    const lastY = baseY + (lines.length - 1) * gap;
    ctx.fillStyle = COLORS.red;
    ctx.fillRect(px(.067), py(baseY - .085), px(.018), py((lastY - baseY) + .105));
  }
  ctx.globalAlpha = .45; ctx.fillStyle = COLORS.gray; ctx.fillRect(px(.067), py(.91), px(.866), py(.0012)); ctx.globalAlpha = 1;
  drawTracking(ctx, "EVERYONE HAS AN OPINION.", .067, .945, .008, COLORS.gray);
  drawTracking(ctx, "NOT EVERY OPINION DESERVES A MIC.", .067, .963, .008, COLORS.gray);
}
