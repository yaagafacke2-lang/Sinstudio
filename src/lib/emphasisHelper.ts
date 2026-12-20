import { CaptionCue } from "../types";

const STOP_WORDS = new Set([
  // Common Sinhala connectors / particles / short helpers
  "එක",
  "එකේ",
  "එකක්",
  "එකට",
  "එකෙන්",
  "මේ",
  "ඒ",
  "අර",
  "ඔය",
  "ගැන",
  "සහ",
  "හා",
  "හෝ",
  "නම්",
  "තමයි",
  "වගේ",
  "කියලා",
  "කියන්නේ",
  "කරන",
  "කරන්න",
  "වෙන",
  "වෙලා",
  "වුණා",
  "තියෙන",
  "තියෙන්නේ",
  "ඉන්න",
  "ඉන්නේ",
  "යන",
  "යන්න",
  "යන්නේ",
  "මම",
  "අපි",
  "ඔයා",
  "ඔයාගේ",
  "මගේ",
  "අපේ",
  "එයා",
  "ඔවුන්",
  "නෑ",
  "නැහැ",
  "නේද",
  "නෙවෙයි",
  "ඇයි",
  "දැන්",
  "ඉතින්",
  "හරි",
  "පොඩි",
  "හොඳ",
  "විතරයි",
  "ටිකක්",
  "වැඩි",
  "එක්ක",
  "වෙන්න",
  // Common English & Romanized Singlish stop words
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "of",
  "to",
  "in",
  "on",
  "at",
  "for",
  "with",
  "from",
  "by",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "i",
  "you",
  "we",
  "they",
  "he",
  "she",
  "me",
  "my",
  "your",
  "our",
  "so",
  "if",
  "not",
  "no",
  "do",
  "does",
  "did",
  "can",
  "will",
  "eka",
  "me",
  "api",
  "mama",
  "oya",
  "gana",
  "wage",
  "tamai",
  "na",
  "ne",
]);

function cleanWord(raw: string): string {
  return raw.replace(/[.,!?;:"'()[\]{}…\-—]/g, "").trim().toLowerCase();
}

function graphemeLength(text: string): number {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const Segmenter = (
      Intl as unknown as {
        Segmenter: new (loc: string, opts: { granularity: string }) => {
          segment: (s: string) => Iterable<{ segment: string }>;
        };
      }
    ).Segmenter;
    return Array.from(new Segmenter("si", { granularity: "grapheme" }).segment(text)).length;
  }
  return Array.from(text).length;
}

/**
 * Automatically selects the most impactful hero/keyword index in a caption cue.
 * Skips common Sinhala/Singlish/English filler words and favors punchy content words
 * near the center of the sentence.
 */
export function pickHeroWordIndex(words: string[]): number {
  if (words.length <= 1) return 0;

  let bestIdx = 0;
  let bestScore = -Infinity;

  words.forEach((raw, idx) => {
    const cleaned = cleanWord(raw);
    if (!cleaned) return;
    const isStop = STOP_WORDS.has(cleaned);
    const len = graphemeLength(cleaned);
    const hasNumber = /\d/.test(cleaned);
    const isAllCaps = /^[A-Z]{2,}$/.test(raw.replace(/[^A-Za-z]/g, ""));
    const centerBias = 1 - Math.abs(idx / Math.max(1, words.length - 1) - 0.5) * 0.6;

    let score = len * 2.2 * (0.75 + 0.25 * centerBias);
    if (isStop) score -= 18;
    if (hasNumber) score += 8;
    if (isAllCaps) score += 5;
    // Slight preference for words with punctuation emphasis (! or ?)
    if (/[!?]/.test(raw)) score += 3;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  return bestIdx;
}

/**
 * Returns the validated hero word index (or indices) for a cue, falling back
 * to automatic stop-word-aware keyword detection when none are manually or AI picked.
 */
export function getEffectiveHeroIndices(cue: CaptionCue, wordCount: number): number[] {
  if (wordCount <= 0) return [];
  if (Array.isArray(cue.emphasisWordIndices) && cue.emphasisWordIndices.length > 0) {
    const valid = cue.emphasisWordIndices
      .map((i) => Math.floor(Number(i)))
      .filter((i) => Number.isFinite(i) && i >= 0 && i < wordCount);
    if (valid.length > 0) return Array.from(new Set(valid)).sort((a, b) => a - b);
  }
  const sourceWords =
    cue.words && cue.words.length === wordCount
      ? cue.words.map((w) => w.word)
      : cue.text.trim().split(/\s+/).filter(Boolean);
  return [pickHeroWordIndex(sourceWords)];
}
