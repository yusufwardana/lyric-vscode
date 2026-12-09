export function rescaleTimelineToDuration(timeline, durationMs) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("Durasi audio harus lebih dari nol.");
  const next = structuredClone(timeline);
  const oldDuration = next.durationMs;
  if (!Number.isFinite(oldDuration) || oldDuration <= 0) throw new Error("Durasi timeline sumber tidak valid.");
  const scale = durationMs / oldDuration;
  let cursor = 0;
  next.scenes.forEach((scene, index) => {
    const isLast = index === next.scenes.length - 1;
    const start = index === 0 ? 0 : Math.round(scene.startMs * scale);
    const end = isLast ? Math.round(durationMs) : Math.round(scene.endMs * scale);
    scene.startMs = cursor;
    scene.endMs = Math.max(cursor + 1, end);
    scene.holdMs = Math.min(scene.holdMs, scene.endMs - scene.startMs);
    cursor = scene.endMs;
  });
  next.durationMs = Math.round(durationMs);
  next.audio = { durationMs: next.durationMs, timingSource: "voice-over" };
  next.scenes.forEach(scene => {
    scene.holdMs = Math.min(scene.holdMs, scene.endMs - scene.startMs);
  });
  return next;
}

export function detectSilence(samples, sampleRate, options = {}) {
  if (!(samples instanceof Float32Array) || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new TypeError("samples harus Float32Array dan sampleRate harus positif.");
  }
  const thresholdDb = options.thresholdDb ?? -38;
  const minSilenceMs = options.minSilenceMs ?? 180;
  const windowMs = options.windowMs ?? 20;
  const windowSize = Math.max(1, Math.round(sampleRate * windowMs / 1000));
  const minWindows = Math.max(1, Math.ceil(minSilenceMs / windowMs));
  const threshold = Math.pow(10, thresholdDb / 20);
  const ranges = [];
  let quietStart = -1;
  for (let offset = 0, index = 0; offset < samples.length; offset += windowSize, index++) {
    const end = Math.min(samples.length, offset + windowSize);
    let sum = 0;
    for (let i = offset; i < end; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / Math.max(1, end - offset));
    const quiet = rms <= threshold;
    if (quiet && quietStart < 0) quietStart = index;
    if ((!quiet || end === samples.length) && quietStart >= 0) {
      const quietEnd = quiet ? index + 1 : index;
      if (quietEnd - quietStart >= minWindows) {
        ranges.push({ startMs: quietStart * windowMs, endMs: Math.min(samples.length / sampleRate * 1000, quietEnd * windowMs) });
      }
      quietStart = -1;
    }
  }
  return ranges;
}

export function snapSceneCutsToSilence(timeline, silenceRanges, options = {}) {
  const maxDistanceMs = options.maxDistanceMs ?? 900;
  const minSceneMs = options.minSceneMs ?? 350;
  const next = structuredClone(timeline);
  if (!Array.isArray(silenceRanges) || silenceRanges.length === 0) return next;
  const candidates = silenceRanges.map(range => Math.round((range.startMs + range.endMs) / 2));
  for (let i = 0; i < next.scenes.length - 1; i++) {
    const current = next.scenes[i];
    const following = next.scenes[i + 1];
    const target = current.endMs;
    const candidate = candidates
      .filter(point => Math.abs(point - target) <= maxDistanceMs)
      .filter(point => point - current.startMs >= minSceneMs)
      .filter(point => following.endMs - point >= minSceneMs)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
    if (candidate !== undefined) {
      current.endMs = candidate;
      following.startMs = candidate;
    }
  }
  next.scenes.forEach(scene => {
    scene.holdMs = Math.min(scene.holdMs, scene.endMs - scene.startMs);
  });
  return next;
}
