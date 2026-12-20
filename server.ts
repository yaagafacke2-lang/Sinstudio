import express, { Request, Response } from "express";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import os from "os";
import crypto from "crypto";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Shared client for text, structured JSON alignment, and scriptwriting.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for transcription and TTS models.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp3",
  "audio/mpeg",
  "audio/webm",
  "audio/ogg",
  "audio/m4a",
  "audio/mp4",
  "audio/flac",
  "audio/aac",
]);

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? "Unexpected server error");
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return { status: 400, message: "Invalid API key configuration. Please verify GEMINI_API_KEY in Settings > Secrets." };
  }
  if (/PERMISSION_DENIED/i.test(raw)) {
    return { status: 403, message: "API permission denied. Please check your key in Settings > Secrets." };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return { status: 429, message: "Rate limit reached. Please wait a moment and try again." };
  }
  return { status: 500, message: raw };
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: "GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.",
    });
    return false;
  }
  return true;
}

interface RawWord {
  word: string;
  start: number;
  end: number;
}

interface RawCue {
  start: number;
  end: number;
  text: string;
  words?: RawWord[];
}

function sanitizeCues(rawCues: RawCue[], fallbackDuration: number): RawCue[] {
  const dur = Math.max(0.5, Number.isFinite(fallbackDuration) ? fallbackDuration : 30);
  const cleaned = rawCues
    .filter((c) => c && typeof c.text === "string" && c.text.trim().length > 0)
    .map((c) => {
      const start = Math.max(0, Number.isFinite(Number(c.start)) ? Number(c.start) : 0);
      const endRaw = Number.isFinite(Number(c.end)) ? Number(c.end) : start + 2.5;
      const end = Math.max(start + 0.25, Math.min(dur + 5, endRaw));
      const text = c.text.trim();
      const tokens = text.split(/\s+/).filter(Boolean);
      let words: RawWord[] = [];
      if (Array.isArray(c.words) && c.words.length > 0) {
        words = c.words
          .filter((w) => w && typeof w.word === "string" && w.word.trim().length > 0)
          .map((w, idx, arr) => {
            const ws = Number.isFinite(Number(w.start)) ? Number(w.start) : start + ((end - start) * idx) / arr.length;
            const we = Number.isFinite(Number(w.end)) ? Number(w.end) : start + ((end - start) * (idx + 1)) / arr.length;
            return {
              word: w.word.trim(),
              start: Math.max(start, Math.min(end - 0.05, ws)),
              end: Math.max(Math.min(end, ws + 0.05), Math.min(end, we)),
            };
          });
      }
      if (words.length === 0 && tokens.length > 0) {
        const span = Math.max(0.25, end - start);
        words = tokens.map((tok, idx) => ({
          word: tok,
          start: Number((start + (span * idx) / tokens.length).toFixed(3)),
          end: Number((start + (span * (idx + 1)) / tokens.length).toFixed(3)),
        }));
      }
      return {
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        text,
        words,
      };
    });

  return cleaned.sort((a, b) => a.start - b.start);
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "25mb" }));

const TRANSCODE_DIR = path.resolve(os.tmpdir(), "sinstudio-transcode");
const ALLOWED_VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".3gp"]);
const MAX_CONVERT_BYTES = 150 * 1024 * 1024; // 150 MB cap
const MAX_CONCURRENT_TRANSCODES = 2;
let activeTranscodes = 0;

function safeTempPath(fileName: string): string {
  const resolved = path.resolve(TRANSCODE_DIR, fileName);
  if (!resolved.startsWith(TRANSCODE_DIR + path.sep)) {
    throw new Error("Invalid temporary file path.");
  }
  return resolved;
}

function removeFileQuietly(filePath: string): void {
  fs.promises.unlink(filePath).catch(() => undefined);
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get("/api/config-status", (_req: Request, res: Response) => {
  res.json({ configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) });
});

// 0. Browser-compatibility video converter (HEVC/H.265/HDR/MKV -> 8-bit H.264/AAC MP4)
app.post("/api/convert-video", async (req: Request, res: Response) => {
  if (process.env.VERCEL) {
    res.status(501).json({
      error: "Server-side video conversion requires ffmpeg and is unavailable on Vercel. Please upload a browser-compatible H.264 MP4 or WebM file.",
    });
    return;
  }

  const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("video/") && contentType !== "application/octet-stream") {
    res.status(415).json({ error: "Please upload a valid video file." });
    return;
  }

  const declaredLen = Number(req.headers["content-length"] || 0);
  if (Number.isFinite(declaredLen) && declaredLen > MAX_CONVERT_BYTES) {
    res.status(413).json({ error: "Video is larger than the 150 MB conversion limit." });
    return;
  }

  if (activeTranscodes >= MAX_CONCURRENT_TRANSCODES) {
    res.status(429).json({ error: "Server is busy converting another video. Please try again in a few seconds." });
    return;
  }

  const rawExt = String(req.headers["x-file-ext"] || ".mp4").trim().toLowerCase();
  const safeExt = ALLOWED_VIDEO_EXTS.has(rawExt) ? rawExt : ".mp4";

  await fs.promises.mkdir(TRANSCODE_DIR, { recursive: true });
  const jobId = crypto.randomUUID();
  const inputPath = safeTempPath(`${jobId}-in${safeExt}`);
  const outputPath = safeTempPath(`${jobId}-out.mp4`);

  activeTranscodes += 1;
  let cleaned = false;
  let activeProc: ReturnType<typeof spawn> | null = null;
  let timeoutId: NodeJS.Timeout | null = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    activeTranscodes = Math.max(0, activeTranscodes - 1);
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    removeFileQuietly(inputPath);
    removeFileQuietly(outputPath);
  };

  const onClientDisconnect = () => {
    if (activeProc && !activeProc.killed) {
      activeProc.kill("SIGKILL");
    }
    cleanup();
  };

  req.on("aborted", onClientDisconnect);
  res.on("close", () => {
    if (!res.writableEnded) {
      onClientDisconnect();
    }
  });

  try {
    // Stream upload directly to disk with strict byte limit
    await new Promise<void>((resolve, reject) => {
      let received = 0;
      let settled = false;
      const writer = fs.createWriteStream(inputPath, { flags: "wx", mode: 0o600 });

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        writer.destroy();
        reject(err);
      };

      req.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received > MAX_CONVERT_BYTES) {
          req.destroy();
          fail(Object.assign(new Error("Video is larger than the 150 MB conversion limit."), { status: 413 }));
          return;
        }
        if (!writer.write(chunk)) {
          req.pause();
          writer.once("drain", () => req.resume());
        }
      });

      req.on("error", (err) => fail(err));
      req.on("end", () => {
        if (received < 1024) {
          fail(Object.assign(new Error("Uploaded video file appears empty or incomplete."), { status: 400 }));
          return;
        }
        writer.end();
      });
      writer.on("finish", () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
      writer.on("error", (err) => fail(err));
    });

    // Convert using FFmpeg with shell: false (no command interpolation)
    const ffmpegArgs = [
      "-y",
      "-hide_banner",
      "-loglevel", "error",
      "-i", inputPath,
      "-map", "0:v:0",
      "-map", "0:a:0?",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "22",
      "-pix_fmt", "yuv420p",
      "-vf", "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'",
      "-c:a", "aac",
      "-b:a", "128k",
      "-ac", "2",
      "-movflags", "+faststart",
      "-f", "mp4",
      outputPath,
    ];

    await new Promise<void>((resolve, reject) => {
      let stderr = "";
      const proc = spawn("ffmpeg", ffmpegArgs, { shell: false, stdio: ["ignore", "ignore", "pipe"] });
      activeProc = proc;

      timeoutId = setTimeout(() => {
        if (!proc.killed) proc.kill("SIGKILL");
        reject(Object.assign(new Error("Video conversion timed out. Try a shorter clip."), { status: 504 }));
      }, 120_000);

      proc.stderr?.on("data", (d: Buffer) => {
        if (stderr.length < 4000) stderr += d.toString("utf8");
      });
      proc.on("error", () => {
        reject(Object.assign(new Error("Video converter is unavailable on this server."), { status: 503 }));
      });
      proc.on("close", (code) => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        activeProc = null;
        if (code === 0) {
          resolve();
        } else {
          const detail = stderr.trim().split("\n").pop() || "";
          const msg = detail
            ? `Could not convert video stream (${detail.slice(0, 140)}).`
            : "Could not convert this video file. Please verify it contains a valid video track.";
          reject(Object.assign(new Error(msg), { status: 422 }));
        }
      });
    });

    const stat = await fs.promises.stat(outputPath);
    if (!stat.size || stat.size < 256) {
      res.status(422).json({ error: "Converted video was empty. The source file may not have a video track." });
      cleanup();
      return;
    }

    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Length", String(stat.size));
    res.setHeader("Cache-Control", "no-store");

    const reader = fs.createReadStream(outputPath);
    reader.on("error", () => {
      if (!res.headersSent) res.status(500).json({ error: "Failed to stream converted video." });
      cleanup();
    });
    res.on("close", cleanup);
    res.on("finish", cleanup);
    reader.pipe(res);
  } catch (err) {
    const status = typeof (err as { status?: number })?.status === "number" ? (err as { status: number }).status : 500;
    const message = err instanceof Error ? err.message : "Failed to convert video.";
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
    cleanup();
  }
});

// 1. Mixed Sinhala + English (Singlish) Audio Transcription + Word-Level Karaoke Timing
app.post("/api/transcribe", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const { audioBase64, mimeType, languageMode = "singlish", durationSec = 30 } = req.body ?? {};

    if (typeof audioBase64 !== "string" || audioBase64.length < 32) {
      res.status(400).json({ error: "Please provide valid extracted audio data." });
      return;
    }
    const cleanMime = typeof mimeType === "string" ? mimeType.split(";")[0].trim().toLowerCase() : "audio/wav";
    if (!ALLOWED_AUDIO_MIMES.has(cleanMime)) {
      res.status(400).json({ error: `Unsupported audio MIME type: ${cleanMime}` });
      return;
    }
    const mode = ["singlish", "sinhala", "english", "romanized"].includes(languageMode)
      ? languageMode
      : "singlish";
    const parsedDuration = Math.max(1, Math.min(3600, Number(durationSec) || 30));

    const languageInstruction =
      mode === "sinhala"
        ? "Transcribe accurately in Sinhala Unicode script (සිංහල). Keep proper nouns or unavoidable technical acronyms natural."
        : mode === "english"
          ? "Transcribe accurately in English. If Sinhala phrases appear, translate or write them clearly in English."
          : mode === "romanized"
            ? "Transcribe spoken Sinhala + English in natural Romanized Singlish (Latin alphabet, e.g., 'Ada api katha karanne...')."
            : "Transcribe spoken Sinhala + English code-switching naturally: write Sinhala words in accurate Sinhala Unicode script (සිංහල) and keep naturally spoken English words in English letters (e.g., 'අද අපි video editing ගැන කතා කරමු'). Do NOT translate English words into awkward Sinhala.";

    // Step A: High-accuracy transcription via gemini-3.5-transcribe (v1beta)
    let rawTranscript = "";
    try {
      const tx = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: cleanMime,
          },
          {
            type: "text",
            text: `Transcribe this spoken audio accurately. ${languageInstruction} Output only the spoken transcript.`,
          },
        ],
        store: false,
      });
      rawTranscript = (tx.output_text ?? "").trim();
    } catch (txErr) {
      // Fall back directly to multimodal gemini-helium if transcribe rejects a container
      console.warn("gemini-3.5-transcribe fallback to gemini-helium:", txErr instanceof Error ? txErr.message : txErr);
    }

    // Step B: Structured word-level karaoke cues via gemini-helium listening directly to the audio
    const alignmentPrompt = rawTranscript
      ? `You are an expert Sinhala + English subtitle timer. Listen carefully to the audio (total duration ~${parsedDuration.toFixed(1)} seconds) and align this transcript into tight, readable short-form subtitle cues (3 to 7 words per cue) with accurate word-level start and end timestamps in seconds.\n\nLanguage rule: ${languageInstruction}\n\nReference transcript:\n"""${rawTranscript}"""\n\nReturn strict JSON matching the schema. Every cue must have start < end, stay within 0..${parsedDuration.toFixed(1)}, and include a words array where every word matches the cue text in exact order with timestamps inside [cue.start, cue.end].`
      : `You are an expert Sinhala + English auto-captioner. Listen carefully to the audio (total duration ~${parsedDuration.toFixed(1)} seconds). ${languageInstruction}\n\nSplit the speech into tight short-form subtitle cues (3 to 7 words per cue) with accurate word-level start and end timestamps in seconds. Every cue must have start < end, stay within 0..${parsedDuration.toFixed(1)}, and include a words array matching the cue text in exact order.`;

    const aligned = await ai.interactions.create({
      model: "gemini-helium",
      input: [
        {
          type: "audio",
          data: audioBase64,
          mime_type: cleanMime,
        },
        {
          type: "text",
          text: alignmentPrompt,
        },
      ],
      generation_config: {
        thinking_level: "low",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            transcript: { type: "string" },
            cues: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  start: { type: "number" },
                  end: { type: "number" },
                  text: { type: "string" },
                  words: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        word: { type: "string" },
                        start: { type: "number" },
                        end: { type: "number" },
                      },
                      required: ["word", "start", "end"],
                    },
                  },
                },
                required: ["start", "end", "text", "words"],
              },
            },
          },
          required: ["cues"],
        },
      },
      store: false,
    });

    const jsonStr = (aligned.output_text ?? "{}").trim();
    const parsed = JSON.parse(jsonStr) as { transcript?: string; cues?: RawCue[] };
    const cues = sanitizeCues(Array.isArray(parsed.cues) ? parsed.cues : [], parsedDuration);

    res.json({
      transcript: parsed.transcript || rawTranscript || cues.map((c) => c.text).join(" "),
      cues,
    });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 2. Polish / Fix Singlish / Translate Caption Cue
app.post("/api/polish-caption", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const { text, action = "fix-singlish" } = req.body ?? {};
    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Caption text is required." });
      return;
    }

    const directives: Record<string, string> = {
      "fix-singlish":
        "Clean up spelling and natural code-switching so Sinhala words use accurate Sinhala Unicode and English words stay in clean English letters. Preserve the exact meaning and casual spoken rhythm. Return only the rewritten line.",
      "to-sinhala":
        "Convert the text cleanly into natural Sinhala Unicode script (සිංහල). Return only the rewritten line.",
      "to-english":
        "Translate the text into natural, concise spoken English suitable for video captions. Return only the rewritten line.",
      "to-romanized":
        "Transliterate the Sinhala words into easy-to-read Romanized Singlish (Latin letters) while keeping English words intact. Return only the rewritten line.",
      "tighten":
        "Shorten the caption so it is punchier for short-form Reels/TikTok subtitles while keeping the same language mix and meaning. Return only the rewritten line.",
    };

    const instruction = directives[action] || directives["fix-singlish"];
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `${instruction}\n\nCaption:\n${text.trim()}`,
      generation_config: { thinking_level: "minimal" },
      store: false,
    });

    const result = (interaction.output_text ?? "").trim().replace(/^["']|["']$/g, "");
    res.json({ text: result || text.trim() });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

const ALLOWED_FONT_IDS = new Set([
  "noto-sans-sinhala",
  "gemunu-libre",
  "yaldevi",
  "abhaya-libre",
  "noto-serif-sinhala",
  "maname",
  "stick-no-bills",
  "poppins",
  "anton",
  "archivo-black",
  "playfair-display",
]);

const ALLOWED_EFFECTS = new Set([
  "none",
  "neon-glow",
  "metallic-gold",
  "chrome",
  "light-sweep",
  "glitch",
  "gradient-sunset",
  "hard-shadow",
]);

const ALLOWED_ANIMATIONS = new Set([
  "none",
  "pop",
  "bounce",
  "slide-up",
  "fade",
  "typewriter",
  "zoom",
  "wave",
]);

const ALLOWED_KARAOKE = new Set([
  "word-highlight",
  "word-pop",
  "sweep-fill",
  "underline",
  "box",
  "dim-inactive",
  "classic",
]);

function isValidHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
}

// 2b. AI Multimodal Caption Art Director (auto-picks positions, fonts, effects & animations per cue)
app.post("/api/auto-style-captions", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const { cues, frames = [], aspectRatio = "9:16" } = req.body ?? {};
    if (!Array.isArray(cues) || cues.length === 0) {
      res.status(400).json({ error: "Add or generate at least one caption before running AI Auto-Style." });
      return;
    }

    const safeAspect = ["9:16", "1:1", "16:9"].includes(aspectRatio) ? aspectRatio : "9:16";
    const safeCues = cues
      .slice(0, 60)
      .filter((c) => c && typeof c.id === "string" && typeof c.text === "string")
      .map((c, idx) => ({
        id: String(c.id).slice(0, 80),
        index: idx,
        start: Number(c.start) || 0,
        end: Number(c.end) || 1,
        text: String(c.text).trim().slice(0, 240),
      }));

    if (safeCues.length === 0) {
      res.status(400).json({ error: "No valid captions found to style." });
      return;
    }

    const safeFrames = Array.isArray(frames)
      ? frames
          .slice(0, 8)
          .filter(
            (f) =>
              f &&
              typeof f.cueId === "string" &&
              typeof f.jpegBase64 === "string" &&
              f.jpegBase64.length > 100 &&
              f.jpegBase64.length < 400_000
          )
      : [];

    const cueListText = safeCues
      .map((c) => `- id="${c.id}" [${c.start.toFixed(1)}s–${c.end.toFixed(1)}s]: ${c.text}`)
      .join("\n");

    const contentBlocks: Array<
      | { type: "text"; text: string }
      | { type: "image"; mime_type: "image/jpeg"; data: string }
    > = [];

    for (const f of safeFrames) {
      contentBlocks.push({
        type: "text",
        text: `Video frame for cue id="${f.cueId}" at t=${Number(f.timestamp || 0).toFixed(1)}s:`,
      });
      contentBlocks.push({
        type: "image",
        mime_type: "image/jpeg",
        data: f.jpegBase64,
      });
    }

    contentBlocks.push({
      type: "text",
      text: `You are an elite Sri Lankan short-form video caption art director (Reels/TikTok/Shorts/YouTube).
Video aspect ratio: ${safeAspect}.
${safeFrames.length > 0 ? `I attached ${safeFrames.length} sampled frames from the video so you can inspect where faces, subjects, hands, and bright/dark areas sit.` : "No video frames were provided (audio/demo mode), so style based on script pacing, emotion, hooks, and readability."}

Captions to design:
${cueListText}

Available fontId values:
- "noto-sans-sinhala" (clean modern Sinhala + English default)
- "gemunu-libre" (bold energetic Reels hook/punchline display)
- "yaldevi" (crisp balanced modern Singlish)
- "abhaya-libre" (classic cinematic Sinhala serif)
- "noto-serif-sinhala" (refined editorial/storytelling serif)

Available textEffect values:
- "none", "neon-glow", "metallic-gold", "chrome", "light-sweep", "glitch", "gradient-sunset", "hard-shadow"

Available animation values:
- "none", "pop", "bounce", "slide-up", "fade", "typewriter", "zoom", "wave"

Available karaokeMode values:
- "word-highlight", "word-pop", "sweep-fill", "underline", "box", "dim-inactive", "classic"

Design rules:
1. Place captions (positionX: 20..80, positionY: 16..84) in clean empty space WITHOUT covering a speaker's face, eyes, or main subject. In 9:16 Reels, avoid very bottom (<84%) and very top (<16%).
2. Vary effects/animations purposefully while keeping the video cohesive: e.g., bold "pop" or "metallic-gold"/"gradient-sunset" on opening hook & key punchlines, clean "hard-shadow" or "light-sweep" or "neon-glow" (on dark frames) on body lines, "typewriter" on storytelling buildup, "fade" on calm closing lines.
3. Choose high-contrast highlightColor hex values matching scene lighting (e.g., "#F59E0B", "#38BDF8", "#10B981", "#FDE047", "#F43F5E", "#FFFFFF").
4. Return an entry in cueStyles for EVERY caption id above, including:
   - emphasisWordIndex: the 0-based index of the single MOST important/impactful word in that caption's text (skip filler words like "ගැන", "එක", "මේ", "වෙන", "the", "of", "and").
   - reason: a short plain-language reason (max 8 words).
5. Return strict JSON matching the schema.`,
    });

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: contentBlocks,
      generation_config: {
        thinking_level: "low",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            globalStyle: {
              type: "object",
              properties: {
                fontId: { type: "string" },
                textEffect: { type: "string" },
                animation: { type: "string" },
                karaokeMode: { type: "string" },
                highlightColor: { type: "string" },
                positionX: { type: "number" },
                positionY: { type: "number" },
              },
              required: ["fontId", "textEffect", "animation", "karaokeMode", "highlightColor", "positionX", "positionY"],
            },
            cueStyles: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  fontId: { type: "string" },
                  textEffect: { type: "string" },
                  animation: { type: "string" },
                  karaokeMode: { type: "string" },
                  highlightColor: { type: "string" },
                  positionX: { type: "number" },
                  positionY: { type: "number" },
                  emphasisWordIndex: { type: "number" },
                  reason: { type: "string" },
                },
                required: ["id", "fontId", "textEffect", "animation", "karaokeMode", "highlightColor", "positionX", "positionY", "emphasisWordIndex", "reason"],
              },
            },
          },
          required: ["summary", "globalStyle", "cueStyles"],
        },
      },
      store: false,
    });

    const parsed = JSON.parse((interaction.output_text ?? "{}").trim()) as {
      summary?: string;
      globalStyle?: Record<string, unknown>;
      cueStyles?: Array<Record<string, unknown>>;
    };

    const g = parsed.globalStyle ?? {};
    const clampX = (v: unknown) => Math.max(15, Math.min(85, Math.round(Number.isFinite(Number(v)) ? Number(v) : 50)));
    const clampY = (v: unknown) => Math.max(14, Math.min(86, Math.round(Number.isFinite(Number(v)) ? Number(v) : 76)));

    const cleanGlobal = {
      fontId: ALLOWED_FONT_IDS.has(String(g.fontId)) ? String(g.fontId) : "noto-sans-sinhala",
      textEffect: ALLOWED_EFFECTS.has(String(g.textEffect)) ? String(g.textEffect) : "none",
      animation: ALLOWED_ANIMATIONS.has(String(g.animation)) ? String(g.animation) : "pop",
      karaokeMode: ALLOWED_KARAOKE.has(String(g.karaokeMode)) ? String(g.karaokeMode) : "word-pop",
      highlightColor: isValidHexColor(g.highlightColor) ? g.highlightColor : "#F59E0B",
      positionX: clampX(g.positionX),
      positionY: clampY(g.positionY),
    };

    const cueById = new Map(safeCues.map((c) => [c.id, c]));
    const cleanCues = Array.isArray(parsed.cueStyles)
      ? parsed.cueStyles
          .filter((cs) => cs && typeof cs.id === "string" && cueById.has(cs.id))
          .map((cs) => {
            const cueData = cueById.get(String(cs.id))!;
            const wordCount = Math.max(1, cueData.text.split(/\s+/).filter(Boolean).length);
            const rawIdx = Math.floor(Number(cs.emphasisWordIndex));
            const emphasisWordIndex = Number.isFinite(rawIdx)
              ? Math.max(0, Math.min(wordCount - 1, rawIdx))
              : 0;
            return {
              id: String(cs.id),
              fontId: ALLOWED_FONT_IDS.has(String(cs.fontId)) ? String(cs.fontId) : cleanGlobal.fontId,
              textEffect: ALLOWED_EFFECTS.has(String(cs.textEffect)) ? String(cs.textEffect) : cleanGlobal.textEffect,
              animation: ALLOWED_ANIMATIONS.has(String(cs.animation)) ? String(cs.animation) : cleanGlobal.animation,
              karaokeMode: ALLOWED_KARAOKE.has(String(cs.karaokeMode)) ? String(cs.karaokeMode) : cleanGlobal.karaokeMode,
              highlightColor: isValidHexColor(cs.highlightColor) ? cs.highlightColor : cleanGlobal.highlightColor,
              positionX: clampX(cs.positionX),
              positionY: clampY(cs.positionY),
              emphasisWordIndex,
              reason: typeof cs.reason === "string" ? cs.reason.trim().slice(0, 80) : "",
            };
          })
      : [];

    res.json({
      summary:
        typeof parsed.summary === "string" && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 220)
          : `Auto-styled ${cleanCues.length} captions with matched fonts, effects, and placement.`,
      globalStyle: cleanGlobal,
      cueStyles: cleanCues,
      framesAnalyzed: safeFrames.length,
    });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 3. AI Scriptwriter (Sinhala / English / Singlish)
app.post("/api/script", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const {
      topic,
      platform = "Reels / TikTok",
      tone = "Energetic & Friendly",
      language = "singlish",
      durationSec = 60,
      audience = "Sri Lankan creators and everyday viewers",
    } = req.body ?? {};

    if (typeof topic !== "string" || topic.trim().length < 3) {
      res.status(400).json({ error: "Please enter a video topic (at least 3 characters)." });
      return;
    }

    const langRule =
      language === "sinhala"
        ? "Write strictly in natural spoken Sinhala Unicode script (සිංහල), avoiding overly stiff literary grammar."
        : language === "english"
          ? "Write in natural, punchy conversational English suitable for Sri Lankan and global audiences."
          : language === "romanized"
            ? "Write in clear Romanized Singlish (Latin alphabet, like 'Ada api balamu kohomada...')."
            : "Write in natural Sri Lankan Singlish code-switching: use accurate Sinhala Unicode script (සිංහල) for Sinhala words and keep commonly spoken English terms (like 'video', 'app', 'tips', 'subscribe', 'lighting') in English letters.";

    const dur = Math.max(15, Math.min(900, Number(durationSec) || 60));

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction:
        "You are an experienced Sri Lankan social-media scriptwriter and producer. You write engaging, human-sounding video scripts that hold retention from the very first second. Never include markdown code fences.",
      input: `Create a ready-to-record video script with these details:
- Topic: ${topic.trim()}
- Platform: ${platform}
- Tone: ${tone}
- Target Audience: ${audience}
- Target Duration: ~${dur} seconds
- Language Style: ${langRule}

Include:
1. A crisp title
2. Three distinct scroll-stopping opening hooks
3. The full spoken script formatted cleanly for a teleprompter (with brief optional [Visual Cue] notes)
4. A short closing CTA
5. A suggested social caption with relevant hashtags.`,
      generation_config: {
        thinking_level: "low",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            hooks: { type: "array", items: { type: "string" } },
            body: { type: "string" },
            cta: { type: "string" },
            socialCaption: { type: "string" },
          },
          required: ["title", "hooks", "body", "cta", "socialCaption"],
        },
      },
      store: false,
    });

    const jsonStr = (interaction.output_text ?? "{}").trim();
    const parsed = JSON.parse(jsonStr);
    res.json(parsed);
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 4. AI Voiceover Studio (Single-Speaker & Dual-Speaker Podcast WAV)
app.post("/api/voiceover", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const {
      mode = "single",
      text,
      voice = "Kore",
      secondaryVoice = "Puck",
      speakerA = "Host",
      speakerB = "Guest",
      stylePrompt = "Clear, warm, natural creator voice",
      language = "en-US",
      dialogueLines,
    } = req.body ?? {};

    const allowedVoices = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);
    const primaryVoice = allowedVoices.has(voice) ? voice : "Kore";
    const secondVoice = allowedVoices.has(secondaryVoice) ? secondaryVoice : "Puck";

    if (mode === "dual") {
      const lines: Array<{ speaker: string; text: string; style?: string }> = Array.isArray(dialogueLines)
        ? dialogueLines.filter((l) => l && typeof l.text === "string" && l.text.trim().length > 0)
        : [];

      if (lines.length === 0) {
        res.status(400).json({ error: "Please add at least one dialogue line." });
        return;
      }

      const cleanSpeakerA = String(speakerA || "Host").trim() || "Host";
      const cleanSpeakerB = String(speakerB || "Guest").trim() || "Guest";

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-tts",
        input: lines.map((line) => {
          const spk = line.speaker === cleanSpeakerB ? cleanSpeakerB : cleanSpeakerA;
          return {
            type: "text",
            text: `${spk}: ${line.text.trim()}`,
            annotations: [
              {
                type: "speech_metadata",
                speaker: spk,
                style: line.style?.trim() || stylePrompt || "Natural conversational podcast host",
              },
            ],
          };
        }),
        response_format: { type: "audio" },
        generation_config: {
          speech_config: {
            speakers: [
              { speaker: cleanSpeakerA, voice: primaryVoice },
              { speaker: cleanSpeakerB, voice: secondVoice },
            ],
          },
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "The voice model did not return audio data. Please try again." });
        return;
      }
      res.json({ audioBase64: audio.data, mimeType: audio.mime_type || "audio/wav" });
      return;
    }

    if (typeof text !== "string" || text.trim().length < 2) {
      res.status(400).json({ error: "Please enter text to generate a voiceover." });
      return;
    }
    if (text.length > 6000) {
      res.status(400).json({ error: "Please keep single voiceover scripts under 6,000 characters." });
      return;
    }

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-lite-tts",
      input: [
        {
          type: "text",
          text: text.trim(),
          annotations: [
            {
              type: "speech_metadata",
              style: String(stylePrompt || "Clear, warm, engaging narrator").slice(0, 200),
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language: typeof language === "string" && language.trim() ? language.trim() : "en-US",
            voice: primaryVoice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: "The voice model did not return audio data. Please try again." });
      return;
    }

    res.json({ audioBase64: audio.data, mimeType: audio.mime_type || "audio/wav" });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const clientDir = fs.existsSync(path.join(distDir, "index.html"))
      ? distDir
      : path.resolve(__dirname, "dist");
    app.use(express.static(clientDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(clientDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SinStudio server listening on http://0.0.0.0:${PORT}`);
  });
}

export default app;

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
