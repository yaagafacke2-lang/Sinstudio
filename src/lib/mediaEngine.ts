import { AspectRatio, CaptionCue, CaptionStyle } from "../types";
import { formatCaptionByScriptMode } from "./sinhalaConverter";
import { computeMusicGain } from "./audioRemix";

export function getCanvasDimensions(aspect: AspectRatio, resolution: "720p" | "1080p" = "1080p"): { w: number; h: number } {
  const isHD = resolution === "1080p";
  if (aspect === "9:16") return isHD ? { w: 1080, h: 1920 } : { w: 720, h: 1280 };
  if (aspect === "1:1") return isHD ? { w: 1080, h: 1080 } : { w: 720, h: 720 };
  return isHD ? { w: 1920, h: 1080 } : { w: 1280, h: 720 };
}

/**
 * Encode Float32 PCM audio buffer into a standard 16-bit mono WAV Blob.
 */
function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Could not read audio data."));
        return;
      }
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("Audio read failed."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Extract lightweight mono audio directly in the browser so user video files
 * never have to leave the device just to generate captions.
 */
export async function extractAudioForTranscription(
  fileOrBlob: Blob
): Promise<{ audioBase64: string; mimeType: string; durationSec: number }> {
  // If already a small audio file (< 8 MB), we can still read duration and send directly or downsample
  const arrayBuf = await fileOrBlob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const durationSec = decoded.duration;
    // Pick sample rate to stay comfortably under server JSON cap (~18MB base64 ≈ 13.5MB raw)
    // At 16kHz mono 16-bit PCM: 32KB/s => 180s = 5.7MB, 360s = 11.5MB
    const targetRate = durationSec > 300 ? 8000 : durationSec > 180 ? 12000 : 16000;
    const frameCount = Math.max(1, Math.floor(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    const channelData = rendered.getChannelData(0);
    const wavBlob = encodeMonoWav(channelData, targetRate);
    const audioBase64 = await blobToBase64(wavBlob);
    return { audioBase64, mimeType: "audio/wav", durationSec };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export function drawSampleBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  currentTime: number
): void {
  // Rich dark editorial studio canvas for demo mode (no neon slop)
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#10141D");
  grad.addColorStop(0.55, "#151924");
  grad.addColorStop(1, "#0B0D12");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle moving ambient amber studio spotlight
  const cx = width * (0.5 + 0.14 * Math.sin(currentTime * 0.6));
  const cy = height * (0.36 + 0.06 * Math.cos(currentTime * 0.45));
  const spot = ctx.createRadialGradient(cx, cy, width * 0.02, cx, cy, width * 0.68);
  spot.addColorStop(0, "rgba(245, 158, 11, 0.22)");
  spot.addColorStop(0.45, "rgba(217, 119, 6, 0.06)");
  spot.addColorStop(1, "rgba(11, 13, 18, 0)");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, width, height);

  // Minimal studio framing corner marks
  const margin = Math.round(Math.min(width, height) * 0.07);
  const arm = Math.round(Math.min(width, height) * 0.045);
  ctx.strokeStyle = "rgba(243, 245, 248, 0.16)";
  ctx.lineWidth = Math.max(2, width * 0.0025);
  const drawCorner = (x: number, y: number, dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(x + dx * arm, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * arm);
    ctx.stroke();
  };
  drawCorner(margin, margin, 1, 1);
  drawCorner(width - margin, margin, -1, 1);
  drawCorner(margin, height - margin, 1, -1);
  drawCorner(width - margin, height - margin, -1, -1);

  // Subtle animated audio waveform bars above caption zone
  const barCount = 24;
  const barGap = width * 0.012;
  const totalBarWidth = width * 0.46;
  const barW = (totalBarWidth - barGap * (barCount - 1)) / barCount;
  const startX = (width - totalBarWidth) / 2;
  const baseY = height * 0.44;
  for (let i = 0; i < barCount; i++) {
    const wave =
      0.22 +
      0.42 * Math.abs(Math.sin(currentTime * 4.2 + i * 0.55)) *
        (0.55 + 0.45 * Math.sin(currentTime * 1.4 + i * 0.25));
    const h = height * 0.08 * wave;
    ctx.fillStyle = i % 3 === 0 ? "rgba(245, 158, 11, 0.55)" : "rgba(243, 245, 248, 0.22)";
    const r = Math.max(2, barW * 0.4);
    ctx.beginPath();
    ctx.roundRect(startX + i * (barW + barGap), baseY - h / 2, barW, h, r);
    ctx.fill();
  }

  // Quiet label inside sample frame
  ctx.fillStyle = "rgba(148, 160, 180, 0.65)";
  ctx.font = `600 ${Math.round(Math.min(width, height) * 0.024)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("SinStudio · Live Caption Preview", width / 2, height * 0.3);
}

function splitGraphemes(text: string): string[] {
  // Use Intl.Segmenter when available so Sinhala combined ligatures reveal cleanly in typewriter mode
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const Segmenter = (Intl as unknown as { Segmenter: new (loc: string, opts: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
    const seg = new Segmenter("si", { granularity: "grapheme" });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
}

function buildEffectFill(
  ctx: CanvasRenderingContext2D,
  effect: NonNullable<CaptionStyle["textEffect"]>,
  x: number,
  y: number,
  w: number,
  fontSize: number,
  baseColor: string,
  currentTime: number,
  intensity: number
): string | CanvasGradient {
  const h = fontSize * 1.1;
  if (effect === "metallic-gold") {
    const grad = ctx.createLinearGradient(x, y - h * 0.55, x, y + h * 0.55);
    grad.addColorStop(0, "#FFF7C2");
    grad.addColorStop(0.28, "#FACC15");
    grad.addColorStop(0.52, "#B45309");
    grad.addColorStop(0.75, "#FDE047");
    grad.addColorStop(1, "#92400E");
    return grad;
  }
  if (effect === "chrome") {
    const grad = ctx.createLinearGradient(x, y - h * 0.55, x, y + h * 0.55);
    grad.addColorStop(0, "#FFFFFF");
    grad.addColorStop(0.32, "#CBD5E1");
    grad.addColorStop(0.5, "#475569");
    grad.addColorStop(0.68, "#F1F5F9");
    grad.addColorStop(1, "#94A3B8");
    return grad;
  }
  if (effect === "gradient-sunset") {
    const grad = ctx.createLinearGradient(x, y - h * 0.5, x + Math.max(40, w), y + h * 0.5);
    grad.addColorStop(0, "#FDE047");
    grad.addColorStop(0.5, "#FB923C");
    grad.addColorStop(1, "#F43F5E");
    return grad;
  }
  if (effect === "light-sweep") {
    const cycle = (currentTime * (0.55 + intensity * 0.6)) % 1;
    const sweepX = x - w * 0.5 + cycle * (w * 2.1);
    const grad = ctx.createLinearGradient(sweepX - fontSize * 0.8, y - h * 0.4, sweepX + fontSize * 0.8, y + h * 0.4);
    grad.addColorStop(0, baseColor);
    grad.addColorStop(0.5, "#FFFFFF");
    grad.addColorStop(1, baseColor);
    return grad;
  }
  return baseColor;
}

/**
 * Shared Canvas karaoke subtitle renderer — guarantees WYSIWYG parity between
 * the live preview canvas and the exported burned-in video file.
 */
export function drawCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cue: CaptionCue | null,
  currentTime: number,
  baseStyle: CaptionStyle
): void {
  if (!cue || !cue.text.trim()) return;

  const style: CaptionStyle = cue.styleOverride ? { ...baseStyle, ...cue.styleOverride } : baseStyle;

  const effect = style.textEffect ?? "none";
  const intensity = Math.max(0, Math.min(1, (style.effectIntensity ?? 70) / 100));
  const glowColor = style.glowColor || style.highlightColor;
  const animation = style.animation ?? "none";
  const speed = Math.max(0.5, Math.min(2, style.animationSpeed ?? 1));

  const cueDuration = Math.max(0.25, cue.end - cue.start);
  const cueElapsed = Math.max(0, currentTime - cue.start);
  const enterDur = Math.min(0.45 / speed, cueDuration * 0.45);
  const enterT = Math.max(0, Math.min(1, cueElapsed / Math.max(0.08, enterDur)));
  const exitRemain = Math.max(0, cue.end - currentTime);
  const exitT = animation === "fade" ? Math.min(1, exitRemain / Math.max(0.08, 0.18 / speed)) : 1;

  const baseUnit = Math.min(width, height);
  const fontSize = Math.round((style.fontSize / 1000) * baseUnit * 1.25);
  const lineSpacingMult = Math.max(0.85, Math.min(2.4, style.lineHeight ?? 1.38));
  const lineHeight = fontSize * lineSpacingMult;
  const letterSpacingPx = (style.letterSpacing ?? 0) * (fontSize / 48);
  const maxWidth = width * 0.84;

  const posX = cue.positionX ?? style.positionX ?? 50;
  const posY = cue.positionY ?? style.positionY;
  const anchorX = (Math.max(8, Math.min(92, posX)) / 100) * width;
  const anchorY = (Math.max(6, Math.min(94, posY)) / 100) * height;

  ctx.save();
  ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  // Apply native Canvas letterSpacing when supported (preserves Sinhala Unicode shaping in Chromium)
  const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in ctxWithSpacing) {
    ctxWithSpacing.letterSpacing = `${letterSpacingPx.toFixed(2)}px`;
  }

  // Cue-level entrance transforms (fade, slide-up, zoom, pop)
  let blockAlpha = 1;
  let blockOffsetY = 0;
  let blockScale = 1;

  if (animation === "fade") {
    blockAlpha = easeOutCubic(enterT) * exitT;
  } else if (animation === "slide-up") {
    blockAlpha = Math.min(1, enterT * 1.4);
    blockOffsetY = (1 - easeOutCubic(enterT)) * fontSize * 0.85;
  } else if (animation === "zoom") {
    blockAlpha = Math.min(1, enterT * 1.5);
    blockScale = 0.88 + 0.12 * easeOutCubic(enterT) + 0.03 * Math.min(1, cueElapsed / cueDuration);
  }

  ctx.globalAlpha = blockAlpha;
  ctx.translate(anchorX, anchorY + blockOffsetY);
  ctx.scale(blockScale, blockScale);
  ctx.translate(-anchorX, -anchorY);

  // Build render tokens preserving word timing
  const sourceWords =
    cue.words && cue.words.length > 0
      ? cue.words
      : cue.text
          .trim()
          .split(/\s+/)
          .map((w, i, arr) => ({
            word: w,
            start: cue.start + ((cue.end - cue.start) * i) / arr.length,
            end: cue.start + ((cue.end - cue.start) * (i + 1)) / arr.length,
          }));

  const displayTokens = sourceWords.map((w) => ({
    ...w,
    display: formatCaptionByScriptMode(w.word, style.scriptMode, style.uppercaseEnglish),
  }));

  // Wrap tokens into lines respecting both maxWidth and maxWordsPerLine
  const hasNativeSpacing = "letterSpacing" in ctxWithSpacing;
  const fallbackSpaceExtra = hasNativeSpacing ? 0 : Math.max(-fontSize * 0.1, letterSpacingPx * 1.5);
  const spaceW = Math.max(fontSize * 0.12, ctx.measureText(" ").width + fallbackSpaceExtra);
  type LineToken = (typeof displayTokens)[number] & { w: number };
  const lines: LineToken[][] = [];
  let currentLine: LineToken[] = [];
  let currentLineW = 0;

  for (const tok of displayTokens) {
    const w = ctx.measureText(tok.display).width;
    const wouldOverflow =
      currentLine.length > 0 &&
      (currentLineW + spaceW + w > maxWidth || currentLine.length >= Math.max(2, style.maxWordsPerLine));
    if (wouldOverflow) {
      lines.push(currentLine);
      currentLine = [];
      currentLineW = 0;
    }
    currentLine.push({ ...tok, w });
    currentLineW += (currentLine.length > 1 ? spaceW : 0) + w;
  }
  if (currentLine.length > 0) lines.push(currentLine);

  const blockHeight = lines.length * lineHeight;
  const startY = anchorY - blockHeight / 2 + lineHeight / 2;

  // Draw optional full caption background plate
  if (style.bgOpacity > 0.01) {
    let maxLineWidth = 0;
    for (const ln of lines) {
      const lw = ln.reduce((acc, t, idx) => acc + t.w + (idx > 0 ? spaceW : 0), 0);
      if (lw > maxLineWidth) maxLineWidth = lw;
    }
    const padX = fontSize * 0.48;
    const padY = fontSize * 0.28;
    ctx.save();
    ctx.globalAlpha = style.bgOpacity * blockAlpha;
    ctx.fillStyle = style.bgColor || "#0B0D11";
    ctx.beginPath();
    ctx.roundRect(
      anchorX - maxLineWidth / 2 - padX,
      anchorY - blockHeight / 2 - padY,
      maxLineWidth + padX * 2,
      blockHeight + padY * 2,
      fontSize * 0.26
    );
    ctx.fill();
    ctx.restore();
  }

  // Glitch periodic jitter trigger
  const glitchTick = Math.floor(currentTime * (12 * speed));
  const isGlitchBurst = effect === "glitch" && (glitchTick % 7 === 0 || glitchTick % 11 === 0);
  const glitchShift = isGlitchBurst ? Math.sin(glitchTick * 3.7) * fontSize * 0.09 * (0.5 + intensity) : 0;

  let globalWordIdx = 0;

  // Render each line and word with karaoke + effect + animation
  lines.forEach((line, lineIdx) => {
    const lineW = line.reduce((acc, t, idx) => acc + t.w + (idx > 0 ? spaceW : 0), 0);
    let cursorX = anchorX - lineW / 2;
    const baseY = startY + lineIdx * lineHeight;

    line.forEach((tok) => {
      const wordIdx = globalWordIdx++;
      const wordSpan = Math.max(0.08, tok.end - tok.start);
      const wordElapsed = currentTime - tok.start;
      const wordProgress = Math.max(0, Math.min(1, wordElapsed / wordSpan));
      const isActive = currentTime >= tok.start - 0.03 && currentTime <= tok.end + 0.06;
      const isPast = currentTime > tok.end + 0.06;
      const isFuture = currentTime < tok.start - 0.03;

      // Typewriter mode: hide future words and reveal active word grapheme-by-grapheme
      let renderText = tok.display;
      if (animation === "typewriter") {
        if (isFuture) {
          cursorX += tok.w + spaceW;
          return;
        }
        if (isActive) {
          const glyphs = splitGraphemes(tok.display);
          const count = Math.max(1, Math.ceil(wordProgress * glyphs.length));
          renderText = glyphs.slice(0, count).join("");
        }
      }

      ctx.save();
      const centerX = cursorX + tok.w / 2;
      let wordY = baseY;
      let wordScale = 1;
      let wordAlpha = blockAlpha;

      // Word-level entrance animations
      if (animation === "pop" && isActive) {
        const popT = Math.min(1, Math.max(0, wordElapsed / (0.18 / speed)));
        wordScale = 0.8 + 0.34 * easeOutBack(popT);
      } else if (animation === "bounce" && isActive) {
        const bT = Math.min(1, Math.max(0, wordElapsed / (0.28 / speed)));
        wordY = baseY - Math.sin(bT * Math.PI) * fontSize * 0.24;
        wordScale = 1 + Math.sin(bT * Math.PI) * 0.12;
      } else if (animation === "wave") {
        wordY = baseY + Math.sin(currentTime * 5.2 * speed + wordIdx * 0.85) * fontSize * 0.12;
      }

      if (isActive && style.karaokeMode === "word-pop" && animation !== "pop" && animation !== "bounce") {
        wordScale = 1.13;
      }

      if (style.karaokeMode === "dim-inactive" && !isActive) {
        wordAlpha *= isPast ? 0.52 : 0.36;
      }

      ctx.globalAlpha = wordAlpha;

      if (wordScale !== 1) {
        ctx.translate(centerX, wordY);
        ctx.scale(wordScale, wordScale);
        ctx.translate(-centerX, -wordY);
      }

      // Word highlight box
      if (isActive && style.karaokeMode === "box") {
        ctx.fillStyle = style.highlightColor;
        const bxPad = fontSize * 0.16;
        const byPad = fontSize * 0.1;
        ctx.beginPath();
        ctx.roundRect(
          cursorX - bxPad,
          wordY - fontSize * 0.56 - byPad,
          tok.w + bxPad * 2,
          fontSize * 1.12 + byPad * 2,
          fontSize * 0.18
        );
        ctx.fill();
      }

      // Chromatic glitch shadow passes
      if (effect === "glitch" && (isActive || isGlitchBurst)) {
        const offset = Math.max(2, fontSize * (0.04 + intensity * 0.045));
        ctx.save();
        ctx.globalAlpha = wordAlpha * 0.82;
        ctx.fillStyle = "#06B6D4";
        ctx.fillText(renderText, cursorX - offset + glitchShift, wordY);
        ctx.fillStyle = "#F43F5E";
        ctx.fillText(renderText, cursorX + offset - glitchShift, wordY);
        ctx.restore();
      }

      // Hard 3D stacked drop shadow
      if (effect === "hard-shadow") {
        const d = Math.max(2, fontSize * (0.055 + intensity * 0.04));
        ctx.fillStyle = "rgba(0, 0, 0, 0.88)";
        ctx.fillText(renderText, cursorX + d, wordY + d);
      }

      // Neon luminous glow pass
      if (effect === "neon-glow") {
        const blurBase = fontSize * (0.28 + intensity * 0.42);
        ctx.save();
        ctx.shadowColor = isActive ? style.highlightColor : glowColor;
        ctx.shadowBlur = isActive ? blurBase * 1.35 : blurBase * 0.7;
        ctx.fillStyle = isActive ? style.highlightColor : glowColor;
        ctx.fillText(renderText, cursorX, wordY);
        ctx.restore();
      }

      // Crisp outline stroke for contrast over footage
      if (style.strokeWidth > 0 && !(isActive && style.karaokeMode === "box")) {
        ctx.strokeStyle = style.strokeColor;
        ctx.lineWidth = Math.max(1.5, (style.strokeWidth / 100) * fontSize * 2.2);
        ctx.lineJoin = "round";
        ctx.miterLimit = 2;
        ctx.strokeText(renderText, cursorX + glitchShift, wordY);
      }

      // Determine primary fill (supports gradient/metallic/sweep effects)
      const baseWordColor =
        style.karaokeMode === "classic"
          ? style.textColor
          : style.karaokeMode === "box" && isActive
            ? "#0B0D11"
            : isActive && style.karaokeMode !== "sweep-fill"
              ? style.highlightColor
              : style.textColor;

      const useGradientEffect =
        effect !== "none" &&
        effect !== "neon-glow" &&
        effect !== "glitch" &&
        effect !== "hard-shadow" &&
        !(isActive && style.karaokeMode === "box");

      ctx.fillStyle = useGradientEffect
        ? buildEffectFill(ctx, effect, cursorX, wordY, tok.w, fontSize, baseWordColor, currentTime, intensity)
        : baseWordColor;

      ctx.fillText(renderText, cursorX + glitchShift, wordY);

      // Karaoke sweep-fill: progressively clips highlight color across the spoken word
      if (style.karaokeMode === "sweep-fill" && (isActive || isPast)) {
        const fillRatio = isPast ? 1 : wordProgress;
        ctx.save();
        ctx.beginPath();
        ctx.rect(cursorX - 2, wordY - fontSize * 0.85, (tok.w + 4) * fillRatio, fontSize * 1.7);
        ctx.clip();
        ctx.fillStyle = style.highlightColor;
        ctx.fillText(renderText, cursorX + glitchShift, wordY);
        ctx.restore();
      }

      // Animated metallic / foil shimmer glint for metallic-gold & chrome
      if (effect === "metallic-gold" || effect === "chrome") {
        const glintPos = ((currentTime * 0.85 * speed) % 1.8) - 0.4;
        const gx = cursorX + tok.w * glintPos;
        const glint = ctx.createLinearGradient(gx - fontSize * 0.4, wordY - fontSize * 0.6, gx + fontSize * 0.4, wordY + fontSize * 0.6);
        glint.addColorStop(0, "rgba(255,255,255,0)");
        glint.addColorStop(0.5, `rgba(255,255,255,${(0.45 * intensity).toFixed(2)})`);
        glint.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = glint;
        ctx.fillText(renderText, cursorX + glitchShift, wordY);
      }

      // Underline indicator
      if (isActive && (style.karaokeMode === "underline" || style.karaokeMode === "dim-inactive")) {
        ctx.fillStyle = style.highlightColor;
        const barH = Math.max(3, fontSize * 0.09);
        const barW = tok.w * (style.karaokeMode === "underline" ? Math.max(0.25, wordProgress) : 1);
        ctx.beginPath();
        ctx.roundRect(cursorX, wordY + fontSize * 0.54, barW, barH, barH / 2);
        ctx.fill();
      }

      ctx.restore();
      cursorX += tok.w + spaceW;
    });
  });

  ctx.restore();
}

export function pickSupportedVideoMime(): string {
  const candidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  if (typeof MediaRecorder === "undefined") return "video/webm";
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "video/webm";
}

export async function getMediaDuration(url: string, type: "video" | "audio"): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement(type);
    el.preload = "metadata";
    el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 10);
    el.onerror = () => resolve(10);
    el.src = url;
  });
}

export interface ExportVideoOptions {
  mediaUrl?: string;
  mediaType: "video" | "audio" | "sample";
  duration: number;
  aspectRatio: AspectRatio;
  resolution: "720p" | "1080p";
  cues: CaptionCue[];
  style: CaptionStyle;
  videoVolume?: number;
  music?: {
    url: string;
    volume: number;
    muted: boolean;
    fadeIn: number;
    fadeOut: number;
  };
  onProgress: (pct: number) => void;
  signal: AbortSignal;
}

/**
 * Render burned-in karaoke captions directly in the browser using Canvas + MediaRecorder.
 * Zero server uploads, zero watermarks, unlimited free exports.
 */
export async function exportBurnedInVideo(opts: ExportVideoOptions): Promise<{ blob: Blob; ext: string }> {
  const { w, h } = getCanvasDimensions(opts.aspectRatio, opts.resolution);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable.");

  const mimeType = pickSupportedVideoMime();
  const ext = mimeType.includes("mp4") ? "mp4" : "webm";

  const stream = canvas.captureStream(30);
  let mediaEl: HTMLMediaElement | null = null;
  let musicEl: HTMLAudioElement | null = null;
  let audioCtx: AudioContext | null = null;
  let dest: MediaStreamAudioDestinationNode | null = null;
  let musicGain: GainNode | null = null;

  const hasMainAudio = Boolean(opts.mediaUrl && (opts.mediaType === "video" || opts.mediaType === "audio"));
  const hasMusic = Boolean(opts.music && opts.music.url && !opts.music.muted && opts.music.volume > 0);

  if (opts.mediaUrl && (opts.mediaType === "video" || opts.mediaType === "audio")) {
    mediaEl = document.createElement(opts.mediaType);
    mediaEl.src = opts.mediaUrl;
    mediaEl.preload = "auto";
    mediaEl.crossOrigin = "anonymous";
    if (mediaEl instanceof HTMLVideoElement) {
      mediaEl.playsInline = true;
      mediaEl.style.position = "fixed";
      mediaEl.style.left = "0";
      mediaEl.style.top = "0";
      mediaEl.style.width = "4px";
      mediaEl.style.height = "4px";
      mediaEl.style.opacity = "0.001";
      mediaEl.style.zIndex = "-1";
      mediaEl.style.pointerEvents = "none";
      document.body.appendChild(mediaEl);
    }
    mediaEl.muted = false;

    await new Promise<void>((resolve, reject) => {
      mediaEl!.oncanplay = () => resolve();
      mediaEl!.onerror = () => reject(new Error("Could not load media for export."));
    });
  }

  if (hasMusic && opts.music) {
    musicEl = document.createElement("audio");
    musicEl.src = opts.music.url;
    musicEl.preload = "auto";
    musicEl.crossOrigin = "anonymous";
    musicEl.muted = false;
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      musicEl!.oncanplay = done;
      musicEl!.onerror = done;
      window.setTimeout(done, 4000);
    });
  }

  if (hasMainAudio || hasMusic) {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtx();
      dest = audioCtx.createMediaStreamDestination();

      if (mediaEl) {
        const videoSource = audioCtx.createMediaElementSource(mediaEl);
        const videoGain = audioCtx.createGain();
        videoGain.gain.value = Math.max(0, Math.min(1, opts.videoVolume ?? 1));
        videoSource.connect(videoGain);
        videoGain.connect(dest);
      }

      if (musicEl && opts.music) {
        const musicSource = audioCtx.createMediaElementSource(musicEl);
        musicGain = audioCtx.createGain();
        musicGain.gain.value = computeMusicGain(
          0,
          Math.max(0.5, opts.duration),
          opts.music.volume,
          opts.music.muted,
          opts.music.fadeIn,
          opts.music.fadeOut
        );
        musicSource.connect(musicGain);
        musicGain.connect(dest);
      }

      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {
      // Fallback: silent video export if audio routing is blocked
    }
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: opts.resolution === "1080p" ? 6_000_000 : 3_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const totalDuration = Math.max(0.5, mediaEl?.duration && Number.isFinite(mediaEl.duration) ? mediaEl.duration : opts.duration);

  return new Promise<{ blob: Blob; ext: string }>((resolve, reject) => {
    let rafId = 0;
    let cancelled = false;
    const startWall = performance.now();

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      if (mediaEl) {
        mediaEl.pause();
        mediaEl.src = "";
        if (mediaEl.parentNode) mediaEl.parentNode.removeChild(mediaEl);
      }
      if (musicEl) {
        musicEl.pause();
        musicEl.src = "";
      }
      if (audioCtx) {
        audioCtx.close().catch(() => undefined);
      }
    };

    const onAbort = () => {
      cancelled = true;
      if (recorder.state !== "inactive") recorder.stop();
      cleanup();
      reject(new Error("Export cancelled."));
    };
    opts.signal.addEventListener("abort", onAbort, { once: true });

    recorder.onstop = () => {
      opts.signal.removeEventListener("abort", onAbort);
      cleanup();
      if (cancelled) return;
      opts.onProgress(100);
      resolve({ blob: new Blob(chunks, { type: mimeType }), ext });
    };

    recorder.onerror = () => {
      opts.signal.removeEventListener("abort", onAbort);
      cleanup();
      reject(new Error("Browser video encoding failed."));
    };

    const renderFrame = () => {
      if (cancelled) return;
      const t = mediaEl ? mediaEl.currentTime : (performance.now() - startWall) / 1000;

      if (musicGain && opts.music) {
        musicGain.gain.value = computeMusicGain(
          t,
          totalDuration,
          opts.music.volume,
          opts.music.muted,
          opts.music.fadeIn,
          opts.music.fadeOut
        );
      }

      // Draw video cover-fit or clean dark backdrop for audio/sample
      if (mediaEl && opts.mediaType === "video" && (mediaEl as HTMLVideoElement).videoWidth > 0) {
        const video = mediaEl as HTMLVideoElement;
        const vr = video.videoWidth / video.videoHeight;
        const cr = w / h;
        let dw = w;
        let dh = h;
        let dx = 0;
        let dy = 0;
        if (vr > cr) {
          dw = h * vr;
          dx = (w - dw) / 2;
        } else {
          dh = w / vr;
          dy = (h - dh) / 2;
        }
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(video, dx, dy, dw, dh);
      } else {
        drawSampleBackdrop(ctx, w, h, t);
      }

      const activeCue = opts.cues.find((c) => t >= c.start && t <= c.end) ?? null;
      drawCaptionOverlay(ctx, w, h, activeCue, t, opts.style);

      const pct = Math.min(99, Math.round((t / totalDuration) * 100));
      opts.onProgress(pct);

      const ended = mediaEl ? mediaEl.ended || t >= totalDuration - 0.05 : t >= totalDuration;
      if (ended) {
        if (recorder.state !== "inactive") recorder.stop();
        return;
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    recorder.start(250);
    if (musicEl) {
      musicEl.currentTime = 0;
      musicEl.play().catch(() => undefined);
    }
    if (mediaEl) {
      mediaEl.currentTime = 0;
      mediaEl.play().then(() => {
        rafId = requestAnimationFrame(renderFrame);
      }).catch(() => {
        cleanup();
        reject(new Error("Playback blocked during export. Click Export again to start."));
      });
    } else {
      rafId = requestAnimationFrame(renderFrame);
    }
  });
}

/**
 * Sample compact JPEG keyframes at the midpoint of evenly spaced cues so the AI
 * art director can see faces, subjects, and scene brightness before choosing
 * caption positions, fonts, effects, and animations.
 */
export async function captureCueFramesForAI(
  videoUrl: string,
  cues: CaptionCue[],
  maxFrames = 8
): Promise<Array<{ cueId: string; timestamp: number; jpegBase64: string }>> {
  if (!videoUrl || cues.length === 0) return [];

  const picked: CaptionCue[] = [];
  if (cues.length <= maxFrames) {
    picked.push(...cues);
  } else {
    for (let i = 0; i < maxFrames; i++) {
      const idx = Math.round((i / (maxFrames - 1)) * (cues.length - 1));
      picked.push(cues[idx]);
    }
  }

  const video = document.createElement("video");
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.style.position = "fixed";
  video.style.left = "0";
  video.style.top = "0";
  video.style.width = "4px";
  video.style.height = "4px";
  video.style.opacity = "0.001";
  video.style.zIndex = "-1";
  video.style.pointerEvents = "none";
  document.body.appendChild(video);

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("Video frame probe timed out.")), 5000);
      video.onloadeddata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("Could not read video frames."));
      };
    });

    if (video.videoWidth === 0 || video.videoHeight === 0) {
      return [];
    }

    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const cw = Math.max(64, Math.round(video.videoWidth * scale));
    const ch = Math.max(64, Math.round(video.videoHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];

    const results: Array<{ cueId: string; timestamp: number; jpegBase64: string }> = [];
    for (const cue of picked) {
      const mid = Math.max(0.05, Math.min(Math.max(0.1, (video.duration || cue.end) - 0.05), (cue.start + cue.end) * 0.5));
      await new Promise<void>((resolve) => {
        const done = () => resolve();
        const t = window.setTimeout(done, 1500);
        video.onseeked = () => {
          window.clearTimeout(t);
          done();
        };
        video.currentTime = mid;
      });
      ctx.drawImage(video, 0, 0, cw, ch);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
      const comma = dataUrl.indexOf(",");
      if (comma >= 0) {
        results.push({
          cueId: cue.id,
          timestamp: Number(mid.toFixed(2)),
          jpegBase64: dataUrl.slice(comma + 1),
        });
      }
    }

    return results;
  } catch {
    return [];
  } finally {
    video.pause();
    video.src = "";
    if (video.parentNode) video.parentNode.removeChild(video);
  }
}
