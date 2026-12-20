export type StudioTab =
  | "captions"
  | "scriptwriter"
  | "voiceover"
  | "planner"
  | "converter"
  | "projects";

export type AspectRatio = "9:16" | "1:1" | "16:9";

export type LanguageMode = "singlish" | "sinhala" | "english" | "romanized";

export type KaraokeMode =
  | "word-highlight"
  | "word-pop"
  | "sweep-fill"
  | "underline"
  | "box"
  | "dim-inactive"
  | "classic";

export type CaptionEffect =
  | "none"
  | "neon-glow"
  | "metallic-gold"
  | "chrome"
  | "light-sweep"
  | "glitch"
  | "gradient-sunset"
  | "hard-shadow";

export type CaptionAnimation =
  | "none"
  | "pop"
  | "bounce"
  | "slide-up"
  | "fade"
  | "typewriter"
  | "zoom"
  | "wave";

export interface CaptionWord {
  word: string;
  start: number;
  end: number;
}

export interface CaptionCueStyleOverride {
  fontFamily?: string;
  textColor?: string;
  highlightColor?: string;
  textEffect?: CaptionEffect;
  effectIntensity?: number;
  glowColor?: string;
  animation?: CaptionAnimation;
  animationSpeed?: number;
  karaokeMode?: KaraokeMode;
  fontSize?: number;
  editorialLayout?: boolean;
}

export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  words: CaptionWord[];
  positionX?: number; // optional per-cue override: 15..85 (% from left)
  positionY?: number; // optional per-cue override: 8..92 (% from top)
  emphasisWordIndices?: number[]; // optional AI or user-picked hero/special word indices
  styleOverride?: CaptionCueStyleOverride;
  aiReason?: string; // brief note explaining AI placement/style choice
}

export interface CaptionStyle {
  presetId: string;
  fontFamily: string;
  scriptMode: "unicode" | "fm";
  fontSize: number; // percentage scale factor, e.g. 42..96
  fontWeight: 600 | 700 | 800;
  fontStyle?: "normal" | "italic";
  textColor: string;
  highlightColor: string;
  strokeColor: string;
  strokeWidth: number;
  bgColor: string;
  bgOpacity: number; // 0..1
  bgGradient?: [string, string]; // optional two-stop background plate gradient
  bgBorderColor?: string; // optional pill/glass border color
  bgBorderWidth?: number; // px relative to 48px reference fontSize
  bgRadius?: number; // corner radius multiplier (default 0.26; pill ~1.4)
  ringColor?: string; // optional oval ring outline around the caption block
  accentBarColor?: string; // optional crisp bottom accent/marker bar
  editorialLayout?: boolean; // 3-row kinetic hero layout: outlined lead / HUGE hero keyword / outlined trail
  cursorBar?: boolean; // optional glowing caret bar for typewriter/sweep styles
  blurReveal?: boolean; // optional soft blur-to-sharp entrance animation
  positionX?: number; // 12..88 (% from left), default 50
  positionY: number; // 8..92 (% from top)
  letterSpacing?: number; // px relative to 48px reference fontSize (-4..20)
  lineHeight?: number; // multiplier (0.9..2.2), default 1.38
  karaokeMode: KaraokeMode;
  textEffect?: CaptionEffect;
  effectIntensity?: number; // 0..100
  glowColor?: string;
  animation?: CaptionAnimation;
  animationSpeed?: number; // 0.5..2.0
  maxWordsPerLine: number;
  uppercaseEnglish: boolean;
}

export interface MusicTrackSettings {
  id: string;
  name: string;
  originalBlobId: string;
  remixedBlobId?: string;
  mimeType: string;
  originalDuration: number;
  effectiveDuration: number;
  autoRemix: boolean;
  remixMode: "auto" | "loop" | "trim";
  remixVariant?: number;
  remixSummary?: string;
  cutPointsSec: number[];
  waveformPeaks: number[];
  volume: number; // 0..1.5 (default 0.25)
  muted: boolean;
  fadeIn: number; // seconds (0..8)
  fadeOut: number; // seconds (0..8)
}

export interface CaptionProject {
  id: string;
  title: string;
  updatedAt: number;
  aspectRatio: AspectRatio;
  duration: number;
  mediaId?: string;
  mediaName?: string;
  mediaType?: "video" | "audio" | "sample";
  mediaMime?: string;
  languageMode: LanguageMode;
  captions: CaptionCue[];
  style: CaptionStyle;
  musicTrack?: MusicTrackSettings;
  videoVolume?: number; // 0..1 (default 1)
}

export interface ScriptItem {
  id: string;
  title: string;
  topic: string;
  platform: string;
  tone: string;
  language: LanguageMode;
  durationSec: number;
  hooks: string[];
  body: string;
  cta: string;
  socialCaption: string;
  createdAt: number;
}

export interface DialogueLine {
  id: string;
  speaker: string;
  text: string;
  style?: string;
}

export interface VoiceoverItem {
  id: string;
  title: string;
  mode: "single" | "dual";
  voice: string;
  secondaryVoice?: string;
  speakerA?: string;
  speakerB?: string;
  stylePrompt: string;
  scriptText: string;
  audioBlobId: string;
  mimeType: string;
  durationSec: number;
  createdAt: number;
}

export type PlannerStatus =
  | "idea"
  | "scripted"
  | "filmed"
  | "captioned"
  | "published";

export interface PlannerItem {
  id: string;
  title: string;
  platform: "YouTube" | "TikTok" | "Instagram Reels" | "Facebook" | "Podcast";
  status: PlannerStatus;
  scheduledDate: string; // YYYY-MM-DD
  notes: string;
  linkedScriptId?: string;
  linkedProjectId?: string;
  createdAt: number;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: "success" | "error" | "info";
}
