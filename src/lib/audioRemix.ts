/**
 * Client-side Web Audio DSP helpers for background music decoding,
 * waveform visualization, fade envelope calculation, and beat/energy-aware
 * auto-remixing (smart phrase cuts + equal-power crossfade looping).
 */

export function computeMusicGain(
  t: number,
  totalDuration: number,
  volume: number,
  muted: boolean,
  fadeIn: number,
  fadeOut: number
): number {
  if (muted || volume <= 0) return 0;
  const dur = Math.max(0.1, totalDuration);
  const clampedT = Math.max(0, Math.min(dur, t));

  let env = 1;
  if (fadeIn > 0.01 && clampedT < fadeIn) {
    const p = clampedT / fadeIn;
    // Smooth cosine ease-in feels natural for music
    env = Math.min(env, 0.5 - 0.5 * Math.cos(Math.PI * p));
  }
  if (fadeOut > 0.01 && clampedT > dur - fadeOut) {
    const remain = Math.max(0, dur - clampedT);
    const p = remain / fadeOut;
    env = Math.min(env, 0.5 - 0.5 * Math.cos(Math.PI * p));
  }
  return Math.max(0, volume * env);
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const buf = await blob.arrayBuffer();
    return await ctx.decodeAudioData(buf.slice(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export function extractWaveformPeaks(buffer: AudioBuffer, buckets = 96): number[] {
  const len = buffer.length;
  const chCount = buffer.numberOfChannels;
  if (len === 0 || chCount === 0) return Array(buckets).fill(0.15);

  const step = Math.max(1, Math.floor(len / buckets));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < buckets; i++) {
    const start = i * step;
    const end = Math.min(len, start + step);
    let peak = 0;
    const stride = Math.max(1, Math.floor((end - start) / 128));
    for (let ch = 0; ch < chCount; ch++) {
      const data = buffer.getChannelData(ch);
      for (let s = start; s < end; s += stride) {
        const v = Math.abs(data[s]);
        if (v > peak) peak = v;
      }
    }
    if (peak > maxPeak) maxPeak = peak;
    peaks.push(peak);
  }

  return peaks.map((p) => Number(Math.max(0.08, Math.min(1, p / maxPeak)).toFixed(3)));
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const channels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const byteLength = 44 + length * channels * 2;
  const out = new ArrayBuffer(byteLength);
  const view = new DataView(out);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + length * channels * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, length * channels * 2, true);

  const chData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) chData.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, chData[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([out], { type: "audio/wav" });
}

/**
 * Resample AudioBuffer to a browser-friendly rate/channel count for fast mixing & storage.
 */
async function resampleBuffer(
  src: AudioBuffer,
  targetRate: number,
  maxChannels: number
): Promise<AudioBuffer> {
  const outChannels = Math.min(src.numberOfChannels, maxChannels);
  if (src.sampleRate === targetRate && src.numberOfChannels === outChannels) return src;
  const outFrames = Math.max(1, Math.round(src.duration * targetRate));
  const offline = new OfflineAudioContext(outChannels, outFrames, targetRate);
  const source = offline.createBufferSource();
  source.buffer = src;
  source.connect(offline.destination);
  source.start(0);
  return await offline.startRendering();
}

function computeEnergyEnvelope(buffer: AudioBuffer, windowSec = 0.05): number[] {
  const winSize = Math.max(1, Math.floor(buffer.sampleRate * windowSec));
  const count = Math.max(1, Math.floor(buffer.length / winSize));
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const env: number[] = new Array(count);

  for (let i = 0; i < count; i++) {
    const start = i * winSize;
    const end = Math.min(buffer.length, start + winSize);
    let sumSq = 0;
    for (let s = start; s < end; s++) {
      const sample = ch1 ? (ch0[s] + ch1[s]) * 0.5 : ch0[s];
      sumSq += sample * sample;
    }
    env[i] = Math.sqrt(sumSq / Math.max(1, end - start));
  }
  return env;
}

function findActiveBounds(env: number[], windowSec: number): { startSec: number; endSec: number } {
  const maxE = env.reduce((m, v) => (v > m ? v : m), 0.0001);
  const thresh = maxE * 0.08;
  let first = 0;
  let last = env.length - 1;
  while (first < env.length - 1 && env[first] < thresh) first++;
  while (last > first && env[last] < thresh) last--;
  return {
    startSec: Math.max(0, first * windowSec),
    endSec: Math.min(env.length * windowSec, (last + 1) * windowSec),
  };
}

/**
 * Find the best musical cut/transition point (low-energy dip or phrase boundary)
 * within [centerSec - searchRadiusSec, centerSec + searchRadiusSec].
 */
function findSmoothCutPoint(
  env: number[],
  windowSec: number,
  centerSec: number,
  searchRadiusSec: number,
  minSec: number,
  maxSec: number
): number {
  const lo = Math.max(Math.floor(minSec / windowSec), Math.floor((centerSec - searchRadiusSec) / windowSec));
  const hi = Math.min(Math.floor(maxSec / windowSec), env.length - 1, Math.floor((centerSec + searchRadiusSec) / windowSec));
  if (hi <= lo) return Math.max(minSec, Math.min(maxSec, centerSec));

  let bestIdx = Math.round((lo + hi) / 2);
  let bestScore = Infinity;

  for (let i = lo + 1; i < hi; i++) {
    // Prefer local energy troughs (between beats/bars) close to target time
    const localAvg = (env[i - 1] + env[i] + env[i + 1]) / 3;
    const distPenalty = Math.abs(i * windowSec - centerSec) * 0.015;
    const isDip = env[i] <= env[i - 1] && env[i] <= env[i + 1] ? -0.04 : 0;
    const score = localAvg + distPenalty + isDip;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx * windowSec;
}

export interface RemixOptions {
  mode?: "auto" | "loop" | "trim";
  variant?: number;
}

export interface RemixResult {
  blob: Blob;
  duration: number;
  originalDuration: number;
  cutPointsSec: number[];
  waveformPeaks: number[];
  summary: string;
}

/**
 * Automatically cut, loop, and crossfade a background music track so it fits
 * the exact target video duration cleanly.
 */
export async function remixAudioToDuration(
  sourceBlob: Blob,
  targetDuration: number,
  options: RemixOptions = {}
): Promise<RemixResult> {
  const mode = options.mode ?? "auto";
  const variant = Math.max(0, options.variant ?? 0);
  const rawBuffer = await decodeAudioBlob(sourceBlob);
  const originalDuration = rawBuffer.duration;
  const targetDur = Math.max(1, targetDuration);

  // Keep output fast and compact in IndexedDB while sounding crisp for music
  const targetRate = targetDur <= 120 ? 24000 : 22050;
  const maxChannels = targetDur <= 120 ? 2 : 1;
  const src = await resampleBuffer(rawBuffer, targetRate, maxChannels);

  const windowSec = 0.05;
  const env = computeEnergyEnvelope(src, windowSec);
  const bounds = findActiveBounds(env, windowSec);
  const activeSpan = Math.max(1, bounds.endSec - bounds.startSec);

  const outFrames = Math.max(1, Math.round(targetDur * src.sampleRate));
  const outCtx = new OfflineAudioContext(src.numberOfChannels, outFrames, src.sampleRate);
  const cutPointsSec: number[] = [];
  let summary = "";

  const scheduleSegment = (
    srcStart: number,
    srcEnd: number,
    destStart: number,
    fadeInDur: number,
    fadeOutDur: number
  ) => {
    const segDur = Math.max(0.05, srcEnd - srcStart);
    const node = outCtx.createBufferSource();
    node.buffer = src;
    const gain = outCtx.createGain();

    // Equal-power-like fade envelope to avoid clicks at stitch boundaries
    if (fadeInDur > 0.01) {
      gain.gain.setValueAtTime(0.0001, destStart);
      gain.gain.linearRampToValueAtTime(1, destStart + Math.min(fadeInDur, segDur * 0.45));
    } else {
      gain.gain.setValueAtTime(1, destStart);
    }

    const segEndTime = destStart + segDur;
    if (fadeOutDur > 0.01) {
      const fOut = Math.min(fadeOutDur, segDur * 0.45);
      gain.gain.setValueAtTime(1, Math.max(destStart, segEndTime - fOut));
      gain.gain.linearRampToValueAtTime(0.0001, segEndTime);
    }

    node.connect(gain);
    gain.connect(outCtx.destination);
    node.start(destStart, Math.max(0, srcStart), segDur);
  };

  if (mode === "trim" || (mode === "auto" && activeSpan >= targetDur * 1.02)) {
    // Music is longer than video -> pick a strong phrase window and cut cleanly at a low-energy boundary
    let maxStartOffset = Math.max(0, bounds.endSec - targetDur - 0.5);
    let chosenStart = bounds.startSec;

    if (mode === "auto" && maxStartOffset > 2) {
      // Shift start window across sections on each variant click (e.g. intro / verse / chorus)
      const candidates = [0, 0.28, 0.52, 0.14, 0.72];
      const frac = candidates[variant % candidates.length];
      const approxStart = bounds.startSec + maxStartOffset * frac;
      chosenStart = findSmoothCutPoint(
        env,
        windowSec,
        approxStart,
        Math.min(2.0, maxStartOffset * 0.35),
        bounds.startSec,
        bounds.endSec - targetDur
      );
    }

    const segEnd = Math.min(src.duration, chosenStart + targetDur);
    scheduleSegment(chosenStart, segEnd, 0, 0.05, 0.08);
    if (chosenStart > 0.15) cutPointsSec.push(0);
    summary =
      mode === "auto"
        ? `Smart cut from ${chosenStart.toFixed(1)}s to ${segEnd.toFixed(1)}s`
        : `Trimmed to ${targetDur.toFixed(1)}s`;
  } else {
    // Music is shorter than video -> seamlessly repeat best body section with crossfades
    const maxBodyStart = Math.max(bounds.startSec, bounds.endSec - Math.min(activeSpan, 4));
    const introOffset =
      variant % 3 === 0 ? 0 : variant % 3 === 1 ? Math.min(activeSpan * 0.15, 2.5) : Math.min(activeSpan * 0.28, 4.5);
    const loopStart = Math.min(
      maxBodyStart,
      findSmoothCutPoint(
        env,
        windowSec,
        bounds.startSec + introOffset,
        1.0,
        bounds.startSec,
        Math.max(bounds.startSec + 0.5, maxBodyStart)
      )
    );
    const loopEnd = findSmoothCutPoint(
      env,
      windowSec,
      bounds.endSec - 0.1,
      Math.min(1.5, activeSpan * 0.2),
      Math.min(bounds.endSec, loopStart + Math.max(2, activeSpan * 0.55)),
      bounds.endSec
    );

    const loopDur = Math.max(1.2, loopEnd - loopStart);
    const xfade = Math.min(1.2, Math.max(0.25, loopDur * 0.14));

    let cursor = 0;
    let segments = 0;
    while (cursor < targetDur && segments < 40) {
      const isFirst = segments === 0;
      const segSrcStart = isFirst ? bounds.startSec : loopStart;
      const availableDur = isFirst ? Math.max(1.2, loopEnd - bounds.startSec) : loopDur;
      const remain = targetDur - cursor;
      const takeDur = Math.min(availableDur, remain + (remain > availableDur ? xfade : 0));

      scheduleSegment(
        segSrcStart,
        Math.min(src.duration, segSrcStart + takeDur),
        cursor,
        isFirst ? 0.04 : xfade,
        cursor + takeDur < targetDur + 0.05 ? xfade : 0.06
      );

      if (!isFirst) {
        cutPointsSec.push(Number(cursor.toFixed(2)));
      }
      segments += 1;
      cursor += Math.max(0.4, takeDur - xfade);
      if (remain <= availableDur) break;
    }

    summary = `Looped ${segments}× with ${xfade.toFixed(1)}s crossfades`;
  }

  const rendered = await outCtx.startRendering();
  const blob = encodeAudioBufferToWav(rendered);
  const waveformPeaks = extractWaveformPeaks(rendered, 96);

  return {
    blob,
    duration: rendered.duration,
    originalDuration,
    cutPointsSec,
    waveformPeaks,
    summary,
  };
}
