import { CaptionCue, CaptionProject, CaptionWord } from "../types";
import { STYLE_PRESETS } from "../data/presets";
import { unicodeToFM } from "./sinhalaConverter";

export function formatClock(seconds: number): string {
  const s = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const tenths = Math.floor((s % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatSrtTime(seconds: number, separator: "," | "." = ","): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe % 1) * 1000);
  const adjSecs = ms === 1000 ? secs + 1 : secs;
  const adjMs = ms === 1000 ? 0 : ms;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(adjSecs).padStart(2, "0")}${separator}${String(adjMs).padStart(3, "0")}`;
}

export function distributeWords(text: string, start: number, end: number): CaptionWord[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalSpan = Math.max(0.25, end - start);
  const weights = tokens.map((t) => Math.max(2, t.length));
  const weightSum = weights.reduce((a, b) => a + b, 0);

  let cursor = start;
  return tokens.map((word, idx) => {
    const share = (weights[idx] / weightSum) * totalSpan;
    const wStart = Number(cursor.toFixed(3));
    const wEnd = idx === tokens.length - 1 ? Number(end.toFixed(3)) : Number((cursor + share).toFixed(3));
    cursor += share;
    return { word, start: wStart, end: Math.max(wStart + 0.05, wEnd) };
  });
}

export function buildSrt(cues: CaptionCue[], useFM = false): string {
  return cues
    .map((cue, index) => {
      const text = useFM ? unicodeToFM(cue.text) : cue.text;
      return `${index + 1}\n${formatSrtTime(cue.start, ",")} --> ${formatSrtTime(cue.end, ",")}\n${text}`;
    })
    .join("\n\n");
}

export function buildVtt(cues: CaptionCue[], useFM = false): string {
  const body = cues
    .map((cue) => {
      const text = useFM ? unicodeToFM(cue.text) : cue.text;
      return `${formatSrtTime(cue.start, ".")} --> ${formatSrtTime(cue.end, ".")}\n${text}`;
    })
    .join("\n\n");
  return `WEBVTT\n\n${body}`;
}

export function buildPlainTranscript(cues: CaptionCue[], useFM = false): string {
  return cues.map((c) => (useFM ? unicodeToFM(c.text) : c.text)).join("\n");
}

function formatAssTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function hexToAssColor(hex: string, alphaHex = "00"): string {
  const clean = hex.replace("#", "").padEnd(6, "0").slice(0, 6);
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H${alphaHex}${b}${g}${r}`.toUpperCase();
}

export function buildAss(
  cues: CaptionCue[],
  options: {
    title: string;
    primaryColor: string;
    highlightColor: string;
    outlineColor: string;
    fontSize?: number;
    useFM?: boolean;
  }
): string {
  const primary = hexToAssColor(options.highlightColor);
  const secondary = hexToAssColor(options.primaryColor);
  const outline = hexToAssColor(options.outlineColor);
  const fontName = options.useFM ? "FM Abhaya" : "Noto Sans Sinhala";
  const fontSize = options.fontSize ?? 64;

  const header = `[Script Info]
Title: ${options.title}
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${fontSize},${primary},${secondary},${outline},&H80000000,-1,0,0,0,100,100,0,0,1,4,2,2,80,80,320,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const events = cues.map((cue) => {
    const words =
      cue.words && cue.words.length > 0
        ? cue.words
        : distributeWords(cue.text, cue.start, cue.end);
    const kLine = words
      .map((w) => {
        const cs = Math.max(5, Math.round((w.end - w.start) * 100));
        const txt = options.useFM ? unicodeToFM(w.word) : w.word;
        return `{\\kf${cs}}${txt}`;
      })
      .join(" ");
    return `Dialogue: 0,${formatAssTime(cue.start)},${formatAssTime(cue.end)},Default,,0,0,0,,${kLine}`;
  });

  return `${header}\n${events.join("\n")}\n`;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9_\-\s\u0D80-\u0DFF]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 64);
  return cleaned || "sinstudio-export";
}

export function downloadTextFile(content: string, filename: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function createSampleSinglishProject(): CaptionProject {
  const raw: Array<[number, number, string]> = [
    [0.2, 3.1, "ආයුබෝවන්! අද අපි SinStudio ගැන බලමු"],
    [3.2, 6.4, "ඔයාගේ Sinhala + English videos වලට"],
    [6.5, 9.7, "Auto-captions 100% free හදාගන්න පුළුවන්"],
    [9.8, 13.0, "Karaoke word highlights එක්ක super clean look"],
    [13.1, 16.4, "FM Abhaya export සහ SRT download තියෙනවා"],
    [16.5, 19.6, "Watermarks නැහැ — sign-in අවශ්‍යත් නැහැ!"],
  ];

  const captions: CaptionCue[] = raw.map(([start, end, text], idx) => ({
    id: `sample-cue-${idx + 1}`,
    start,
    end,
    text,
    words: distributeWords(text, start, end),
  }));

  return {
    id: `proj-sample-${Date.now()}`,
    title: "Singlish Demo — SinStudio Showcase",
    updatedAt: Date.now(),
    aspectRatio: "9:16",
    duration: 20,
    mediaType: "sample",
    mediaName: "Demo Preview Canvas (20s)",
    languageMode: "singlish",
    captions,
    style: { ...STYLE_PRESETS[0].style },
  };
}
