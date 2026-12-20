import { CaptionStyle, PlannerItem, ScriptItem } from "../types";

export interface FontOption {
  id: string;
  label: string;
  family: string;
  sample: string;
  category: "Sinhala + English" | "Display" | "Serif";
}

export const STUDIO_FONTS: FontOption[] = [
  {
    id: "noto-sans-sinhala",
    label: "Noto Sans Sinhala",
    family: '"Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif',
    sample: "සිංහල + English",
    category: "Sinhala + English",
  },
  {
    id: "gemunu-libre",
    label: "Gemunu Libre",
    family: '"Gemunu Libre", "Plus Jakarta Sans", sans-serif',
    sample: "සුපිරි Reels Style",
    category: "Display",
  },
  {
    id: "yaldevi",
    label: "Yaldevi Bold",
    family: '"Yaldevi", "DM Sans", sans-serif',
    sample: "පැහැදිලි Modern",
    category: "Sinhala + English",
  },
  {
    id: "abhaya-libre",
    label: "Abhaya Libre",
    family: '"Abhaya Libre", "DM Sans", serif',
    sample: "Classic සිංහල",
    category: "Serif",
  },
  {
    id: "noto-serif-sinhala",
    label: "Noto Serif Sinhala",
    family: '"Noto Serif Sinhala", Georgia, serif',
    sample: "Editorial Style",
    category: "Serif",
  },
];

export interface StylePreset {
  id: string;
  name: string;
  description: string;
  badge: string;
  style: CaptionStyle;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "saffron-pop",
    name: "Saffron Pop",
    description: "Bold amber bounce pop for Reels & Shorts",
    badge: "Pop · Karaoke",
    style: {
      presetId: "saffron-pop",
      fontFamily: '"Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 60,
      fontWeight: 800,
      textColor: "#FFFFFF",
      highlightColor: "#F59E0B",
      strokeColor: "#090B10",
      strokeWidth: 7,
      bgColor: "#000000",
      bgOpacity: 0,
      positionY: 74,
      karaokeMode: "word-pop",
      textEffect: "none",
      effectIntensity: 60,
      glowColor: "#F59E0B",
      animation: "pop",
      animationSpeed: 1,
      maxWordsPerLine: 4,
      uppercaseEnglish: false,
    },
  },
  {
    id: "metallic-gold",
    name: "Metallic Gold",
    description: "Rich gold foil finish with animated light sheen",
    badge: "Gold · Sweep",
    style: {
      presetId: "metallic-gold",
      fontFamily: '"Gemunu Libre", "Plus Jakarta Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 64,
      fontWeight: 800,
      textColor: "#FDE68A",
      highlightColor: "#F59E0B",
      strokeColor: "#140D02",
      strokeWidth: 6,
      bgColor: "#000000",
      bgOpacity: 0,
      positionY: 75,
      karaokeMode: "word-pop",
      textEffect: "metallic-gold",
      effectIntensity: 85,
      glowColor: "#F59E0B",
      animation: "slide-up",
      animationSpeed: 1,
      maxWordsPerLine: 4,
      uppercaseEnglish: false,
    },
  },
  {
    id: "neon-glow",
    name: "Neon Glow",
    description: "Luminous halo bloom built for dark edits & hooks",
    badge: "Glow · Bounce",
    style: {
      presetId: "neon-glow",
      fontFamily: '"Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 60,
      fontWeight: 800,
      textColor: "#FFFFFF",
      highlightColor: "#38BDF8",
      strokeColor: "#06131F",
      strokeWidth: 4,
      bgColor: "#000000",
      bgOpacity: 0,
      positionY: 75,
      karaokeMode: "word-highlight",
      textEffect: "neon-glow",
      effectIntensity: 85,
      glowColor: "#38BDF8",
      animation: "bounce",
      animationSpeed: 1.1,
      maxWordsPerLine: 4,
      uppercaseEnglish: false,
    },
  },
  {
    id: "liquid-chrome",
    name: "Liquid Chrome",
    description: "Reflective silver chrome text with crisp zoom-in",
    badge: "Chrome · Zoom",
    style: {
      presetId: "liquid-chrome",
      fontFamily: '"Gemunu Libre", "Plus Jakarta Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 64,
      fontWeight: 800,
      textColor: "#E2E8F0",
      highlightColor: "#FFFFFF",
      strokeColor: "#090B10",
      strokeWidth: 6,
      bgColor: "#000000",
      bgOpacity: 0,
      positionY: 74,
      karaokeMode: "word-pop",
      textEffect: "chrome",
      effectIntensity: 80,
      glowColor: "#CBD5E1",
      animation: "zoom",
      animationSpeed: 1,
      maxWordsPerLine: 4,
      uppercaseEnglish: true,
    },
  },
  {
    id: "digital-glitch",
    name: "Digital Glitch",
    description: "RGB chromatic split effect with punchy word box",
    badge: "Glitch · Box",
    style: {
      presetId: "digital-glitch",
      fontFamily: '"Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 58,
      fontWeight: 800,
      textColor: "#FFFFFF",
      highlightColor: "#F43F5E",
      strokeColor: "#090B10",
      strokeWidth: 5,
      bgColor: "#000000",
      bgOpacity: 0,
      positionY: 74,
      karaokeMode: "box",
      textEffect: "glitch",
      effectIntensity: 75,
      glowColor: "#38BDF8",
      animation: "pop",
      animationSpeed: 1.3,
      maxWordsPerLine: 4,
      uppercaseEnglish: true,
    },
  },
  {
    id: "light-sweep-pro",
    name: "Light Sweep",
    description: "Smooth specular shine sweeping across karaoke fill",
    badge: "Sweep Fill",
    style: {
      presetId: "light-sweep-pro",
      fontFamily: '"Yaldevi", "DM Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 60,
      fontWeight: 700,
      textColor: "#E5E7EB",
      highlightColor: "#F59E0B",
      strokeColor: "#090B10",
      strokeWidth: 6,
      bgColor: "#000000",
      bgOpacity: 0.25,
      positionY: 76,
      karaokeMode: "sweep-fill",
      textEffect: "light-sweep",
      effectIntensity: 80,
      glowColor: "#FFFFFF",
      animation: "slide-up",
      animationSpeed: 1,
      maxWordsPerLine: 4,
      uppercaseEnglish: false,
    },
  },
  {
    id: "typewriter-story",
    name: "Typewriter Story",
    description: "Live character reveal synced for storytelling reels",
    badge: "Typewriter",
    style: {
      presetId: "typewriter-story",
      fontFamily: '"Yaldevi", "DM Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 54,
      fontWeight: 700,
      textColor: "#F8FAFC",
      highlightColor: "#FDE047",
      strokeColor: "#0B0D11",
      strokeWidth: 3,
      bgColor: "#0B0D11",
      bgOpacity: 0.72,
      positionY: 78,
      karaokeMode: "classic",
      textEffect: "none",
      effectIntensity: 50,
      glowColor: "#FDE047",
      animation: "typewriter",
      animationSpeed: 1,
      maxWordsPerLine: 5,
      uppercaseEnglish: false,
    },
  },
  {
    id: "focus-spotlight",
    name: "Focus Spotlight",
    description: "Dims inactive words so the spoken word stands out",
    badge: "Underline · Fade",
    style: {
      presetId: "focus-spotlight",
      fontFamily: '"Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 58,
      fontWeight: 800,
      textColor: "#FFFFFF",
      highlightColor: "#10B981",
      strokeColor: "#090B10",
      strokeWidth: 6,
      bgColor: "#000000",
      bgOpacity: 0.3,
      positionY: 76,
      karaokeMode: "dim-inactive",
      textEffect: "none",
      effectIntensity: 60,
      glowColor: "#10B981",
      animation: "fade",
      animationSpeed: 1,
      maxWordsPerLine: 5,
      uppercaseEnglish: false,
    },
  },
  {
    id: "sunset-reels",
    name: "Sunset Wave",
    description: "Warm amber-coral gradient with hard 3D drop shadow",
    badge: "Gradient · Wave",
    style: {
      presetId: "sunset-reels",
      fontFamily: '"Gemunu Libre", "Plus Jakarta Sans", sans-serif',
      scriptMode: "unicode",
      fontSize: 64,
      fontWeight: 800,
      textColor: "#FFFFFF",
      highlightColor: "#FB923C",
      strokeColor: "#1F0906",
      strokeWidth: 5,
      bgColor: "#000000",
      bgOpacity: 0,
      positionY: 74,
      karaokeMode: "word-pop",
      textEffect: "gradient-sunset",
      effectIntensity: 80,
      glowColor: "#F97316",
      animation: "wave",
      animationSpeed: 1,
      maxWordsPerLine: 4,
      uppercaseEnglish: false,
    },
  },
  {
    id: "cinema-classic",
    name: "Cinema Classic",
    description: "Minimal warm subtitles ideal for YouTube & docs",
    badge: "Clean · Fade",
    style: {
      presetId: "cinema-classic",
      fontFamily: '"Abhaya Libre", "DM Sans", serif',
      scriptMode: "unicode",
      fontSize: 48,
      fontWeight: 600,
      textColor: "#FFFDF5",
      highlightColor: "#FDE68A",
      strokeColor: "#000000",
      strokeWidth: 4,
      bgColor: "#0B0D11",
      bgOpacity: 0.62,
      positionY: 84,
      karaokeMode: "classic",
      textEffect: "hard-shadow",
      effectIntensity: 45,
      glowColor: "#FDE68A",
      animation: "fade",
      animationSpeed: 0.9,
      maxWordsPerLine: 6,
      uppercaseEnglish: false,
    },
  },
];

export const VOICE_PERSONAS = [
  { id: "Kore", name: "Kore", description: "Warm, balanced, clear presenter" },
  { id: "Puck", name: "Puck", description: "Bright, upbeat, energetic host" },
  { id: "Charon", name: "Charon", description: "Calm, deep, documentary narrator" },
  { id: "Fenrir", name: "Fenrir", description: "Confident, punchy, commercial tone" },
  { id: "Zephyr", name: "Zephyr", description: "Soft, natural, friendly storyteller" },
];

export const SAMPLE_CONVERTER_TEXTS = [
  {
    label: "YouTube Intro",
    unicode: "ආයුබෝවන්! අද අපි කතා කරන්නේ video editing සහ Sinhala subtitles හරියටම හදන විදිය ගැන.",
  },
  {
    label: "Reel Hook",
    unicode: "මේ trick එක දන්නේ නැත්නම් ඔයාගේ content views අඩු වෙන්න පුළුවන්!",
  },
  {
    label: "Business Promo",
    unicode: "ඔබේ ව්‍යාපාරයට අලුත්ම design සහ ශ්‍රී ලාංකික ගුණාත්මක සේවාවක් දැන් ලබාගන්න.",
  },
];

export const INITIAL_SCRIPTS: ScriptItem[] = [
  {
    id: "script-welcome-1",
    title: "3 Quick Lighting Tips for Sri Lankan Creators",
    topic: "Simple phone video lighting setup at home",
    platform: "Reels / TikTok",
    tone: "Energetic & Friendly",
    language: "singlish",
    durationSec: 45,
    hooks: [
      "ඔයාගේ phone camera එක නෙවෙයි අවුල—මේ lighting mistake එක තමයි!",
      "Budget lighting එකකින් studio look එකක් ගන්න 3 steps මෙන්න.",
      "Stop filming with your back to the window!",
    ],
    body: `[Visual: Close-up holding phone in dim room]
ඔයාගේ video quality එක අඩුයි වගේ දැනෙනවා නම්, අලුත් camera එකක් ගන්න කලින් මේ tips 3 try කරලා බලන්න.

[Visual: Move beside a window]
පළවෙනි එක: ජනේලයට මුහුණ දාලා record කරන්න. Soft natural light එකෙන් skin tone එක සුපිරියට එනවා.

[Visual: Turn off harsh ceiling tube light]
දෙවෙනි එක: කාමරේ උඩ තියෙන white tube light එක off කරන්න—ඒකෙන් harsh shadows එනවා.

[Visual: Place a warm desk lamp slightly behind]
තුන්වෙනි එක: පිටිපස්සෙන් පොඩි warm lamp එකක් දැම්මම background එකෙන් ඔයාව ලස්සනට pop වෙලා පේනවා.`,
    cta: "මේ tips save කරගෙන ඊළඟ video එකේ try කරලා comment එකක් දාන්න!",
    socialCaption: "Phone එකෙන් studio look එකක් ගන්න simple lighting tips 3ක්! #SriLankaCreators #VideoTips #FilmmakingSL",
    createdAt: Date.now() - 86400000 * 2,
  },
];

function formatOffsetDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const INITIAL_PLANNER_ITEMS: PlannerItem[] = [
  {
    id: "plan-1",
    title: "3 Quick Lighting Tips (Singlish Reel)",
    platform: "Instagram Reels",
    status: "scripted",
    scheduledDate: formatOffsetDate(0),
    notes: "Shoot near bedroom window at 9 AM with warm desk lamp behind.",
    linkedScriptId: "script-welcome-1",
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: "plan-2",
    title: "Best Free Audio Apps for Podcasters",
    platform: "YouTube",
    status: "idea",
    scheduledDate: formatOffsetDate(2),
    notes: "Compare mic cleanup workflows for Sinhala voiceovers.",
    createdAt: Date.now() - 86400000,
  },
  {
    id: "plan-3",
    title: "Behind the Scenes: Editing Karaoke Captions",
    platform: "TikTok",
    status: "captioned",
    scheduledDate: formatOffsetDate(4),
    notes: "Export 1080p burned-in clip using Saffron Pop preset.",
    createdAt: Date.now() - 3600000 * 12,
  },
  {
    id: "plan-4",
    title: "Colombo Street Food Mini-Vlog",
    platform: "YouTube",
    status: "filmed",
    scheduledDate: formatOffsetDate(-1),
    notes: "Run auto-captioning in Singlish mode and export SRT for YouTube.",
    createdAt: Date.now() - 86400000 * 3,
  },
];
