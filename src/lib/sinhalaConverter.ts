/**
 * Sinhala Unicode <-> Legacy FM (FM Abhaya / Wijesekera layout) Converter.
 * Converts Sinhala Unicode text cleanly while leaving embedded English words intact
 * (essential for Singlish video captions, Premiere Pro, After Effects & CapCut workflows).
 */

const UNICODE_TO_FM_REPLACEMENTS: Array<[string, string]> = [
  // Multi-codepoint conjuncts & special vowels first
  ["්‍ර", "%"],
  ["්‍ය", "H"],
  ["ක්‍ෂ", "laI"],
  ["ශ්‍රී", "YS%"],
  ["ත්‍ර", ";%"],
  ["ප්‍ර", "m%"],
  ["බ්‍ර", "n%"],
  ["ක්‍ර", "l%"],
  ["ග්‍ර", ".%"],
  ["ද්‍ර", "o%"],
  ["ඩ්‍ර", "v%"],
  ["ස්‍ර", "i%"],
  ["ෆ්‍ර", "*%"],
  ["ඳ්‍ර", "|%"],
  ["ඪ්‍ර", "V%"],
  ["ඨ්‍ර", "G%"],
  ["ට්‍ර", "g%"],
  ["ජ්‍ර", "c%"],
  ["ව්‍ර", "j%"],

  // Combined kombuwa + modifiers (before standalone vowels)
  ["ෙ", "f"],
  ["ේ", "fA"],
  ["ෛ", "ff"],
  ["ො", "fd"],
  ["ෝ", "fda"],
  ["ෞ", "f!"],

  // Independent vowels
  ["අ", "w"],
  ["ආ", "wd"],
  ["ඇ", "we"],
  ["ඈ", "wE"],
  ["ඉ", "b"],
  ["ඊ", "B"],
  ["උ", "W"],
  ["ඌ", "W!"],
  ["ඍ", "RD"],
  ["ඎ", "RDD"],
  ["එ", "t"],
  ["ඒ", "ta"],
  ["ඓ", "ft"],
  ["ඔ", "T"],
  ["ඕ", "Ta"],
  ["ඖ", "T!"],

  // Consonants with hal/al-lakuna special FM forms
  ["ඛ", "L"],
  ["ඝ", ">"],
  ["ඟ", "Õ"],
  ["ච", "p"],
  ["ඡ", "P"],
  ["ජ", "c"],
  ["ඣ", "C"],
  ["ඤ", "["],
  ["ඥ", "{"],
  ["ඦ", "à"],
  ["ට", "g"],
  ["ඨ", "G"],
  ["ඩ", "v"],
  ["ඪ", "V"],
  ["ණ", "K"],
  ["ඬ", "ඬ"],
  ["ත", ";"],
  ["ථ", ":"],
  ["ද", "o"],
  ["ධ", "O"],
  ["න", "k"],
  ["ඳ", "|"],
  ["ප", "m"],
  ["ඵ", "M"],
  ["බ", "n"],
  ["භ", "N"],
  ["ම", "u"],
  ["ඹ", "U"],
  ["ය", "h"],
  ["ර", "r"],
  ["ල", "l"],
  ["ව", "j"],
  ["ශ", "Y"],
  ["ෂ", "I"],
  ["ස", "i"],
  ["හ", "y"],
  ["ළ", "<"],
  ["ෆ", "*"],
  ["ක", "l"],
  ["ග", "."],
  ["ං", "x"],
  ["ඃ", "#"],

  // Dependent vowel signs & al-lakuna
  ["ා", "d"],
  ["ැ", "e"],
  ["ෑ", "E"],
  ["ි", "s"],
  ["ී", "S"],
  ["ු", "q"],
  ["ූ", "Q"],
  ["ෘ", "D"],
  ["ෲ", "DD"],
  ["ෟ", "!"],
  ["්", "a"],
];

// Reordering helper for Sinhala Unicode -> FM:
// In Unicode, kombuwa (ෙ/ේ/ෛ/ො/ෝ/ෞ) follows the consonant cluster,
// while in FM legacy encoding the leading 'f' precedes the consonant cluster.
function reorderKombuwaForFM(text: string): string {
  const consonant = "[\\u0D9A-\\u0DC6]";
  const cluster = `${consonant}(?:\\u0DCA\\u200D${consonant}|\\u0DCA\\u200C${consonant})*`;

  let out = text;
  // Handle compound signs first so we don't double-move
  out = out.replace(new RegExp(`(${cluster})\\u0DDE`, "g"), "ෞ\uE001$1");
  out = out.replace(new RegExp(`(${cluster})\\u0DDD`, "g"), "ෝ\uE001$1");
  out = out.replace(new RegExp(`(${cluster})\\u0DDC`, "g"), "ො\uE001$1");
  out = out.replace(new RegExp(`(${cluster})\\u0DDB`, "g"), "ෛ\uE001$1");
  out = out.replace(new RegExp(`(${cluster})\\u0DDA`, "g"), "ේ\uE001$1");
  out = out.replace(new RegExp(`(${cluster})\\u0DD9`, "g"), "ෙ\uE001$1");

  // Expand compound markers cleanly around the consonant cluster
  out = out.replace(/ෞ\uE001([^\s]+)/g, (_m, c) => `f${c}!`);
  out = out.replace(/ෝ\uE001([^\s]+)/g, (_m, c) => `f${c}da`);
  out = out.replace(/ො\uE001([^\s]+)/g, (_m, c) => `f${c}d`);
  out = out.replace(/ෛ\uE001([^\s]+)/g, (_m, c) => `ff${c}`);
  out = out.replace(/ේ\uE001([^\s]+)/g, (_m, c) => `f${c}a`);
  out = out.replace(/ෙ\uE001([^\s]+)/g, (_m, c) => `f${c}`);
  return out;
}

const FM_TO_UNICODE_MAP: Array<[string, string]> = [
  ["f!", "ෞ"],
  ["fda", "ෝ"],
  ["fd", "ො"],
  ["ff", "ෛ"],
  ["fA", "ේ"],
  ["laI", "ක්‍ෂ"],
  ["YS%", "ශ්‍රී"],
  ["RDD", "ඎ"],
  ["W!", "ඌ"],
  ["wE", "ඈ"],
  ["we", "ඇ"],
  ["wd", "ආ"],
  ["ta", "ඒ"],
  ["ft", "ඓ"],
  ["Ta", "ඕ"],
  ["T!", "ඖ"],
  ["DD", "ෲ"],
  ["RD", "ඍ"],
  ["%", "්‍ර"],
  ["H", "්‍ය"],
  ["w", "අ"],
  ["b", "ඉ"],
  ["B", "ඊ"],
  ["W", "උ"],
  ["t", "එ"],
  ["T", "ඔ"],
  ["L", "ඛ"],
  [">", "ඝ"],
  ["Õ", "ඟ"],
  ["p", "ච"],
  ["P", "ඡ"],
  ["c", "ජ"],
  ["C", "ඣ"],
  ["[", "ඤ"],
  ["{", "ඥ"],
  ["à", "ඦ"],
  ["g", "ට"],
  ["G", "ඨ"],
  ["v", "ඩ"],
  ["V", "ඪ"],
  ["K", "ණ"],
  [";", "ත"],
  [":", "ථ"],
  ["o", "ද"],
  ["O", "ධ"],
  ["k", "න"],
  ["|", "ඳ"],
  ["m", "ප"],
  ["M", "ඵ"],
  ["n", "බ"],
  ["N", "භ"],
  ["u", "ම"],
  ["U", "ඹ"],
  ["h", "ය"],
  ["r", "ර"],
  ["l", "ල"],
  ["j", "ව"],
  ["Y", "ශ"],
  ["I", "ෂ"],
  ["i", "ස"],
  ["y", "හ"],
  ["<", "ළ"],
  ["*", "ෆ"],
  ["x", "ං"],
  ["#", "ඃ"],
  ["d", "ා"],
  ["e", "ැ"],
  ["E", "ෑ"],
  ["s", "ි"],
  ["S", "ී"],
  ["q", "ු"],
  ["Q", "ූ"],
  ["D", "ෘ"],
  ["!", "ෟ"],
  ["a", "්"],
];

function isSinhalaSegment(seg: string): boolean {
  return /[\u0D80-\u0DFF]/.test(seg);
}

/**
 * Convert Sinhala Unicode text into legacy FM Abhaya encoding.
 * Preserves pure English words/numbers inside Singlish text untouched.
 */
export function unicodeToFM(input: string): string {
  if (!input) return "";

  // Split by whitespace while keeping whitespace tokens so English words survive untouched
  const tokens = input.split(/(\s+)/);
  return tokens
    .map((token) => {
      if (!isSinhalaSegment(token)) return token;
      // Preserve ZWJ-cleaned kombuwa positioning
      let s = token.replace(/\u200D/g, "");
      // Restore ZWJ specifically for rakaaranshaya (ර) and yanshaya (ය)
      s = s.replace(/([ක-ෆ])\u0DCAර/g, "$1\u0DCA\u200Dර");
      s = s.replace(/([ක-ෆ])\u0DCAය/g, "$1\u0DCA\u200Dය");

      s = reorderKombuwaForFM(s);

      // Map multi-character sequences first, then single glyphs
      for (const [uni, fm] of UNICODE_TO_FM_REPLACEMENTS) {
        if (uni === "ෙ" || uni === "ේ" || uni === "ෛ" || uni === "ො" || uni === "ෝ" || uni === "ෞ") {
          continue; // already reordered into FM 'f' prefix form
        }
        s = s.split(uni).join(fm);
      }
      // Clean leftover ZWJ/ZWNJ
      s = s.replace(/[\u200C\u200D]/g, "");
      return s;
    })
    .join("");
}

/**
 * Convert legacy FM Abhaya encoded Sinhala text back into standard Sinhala Unicode.
 */
export function fmToUnicode(input: string): string {
  if (!input) return "";

  let s = input;
  // Convert leading FM 'f' kombuwa combinations back to post-consonant order
  for (const [fm, uni] of FM_TO_UNICODE_MAP) {
    if (fm.length > 1) {
      s = s.split(fm).join(uni);
    }
  }

  // Handle single 'f' kombuwa followed by a consonant glyph
  s = s.replace(/f([^\sf!ad])/g, "$1\u0DD9");

  for (const [fm, uni] of FM_TO_UNICODE_MAP) {
    if (fm.length === 1) {
      s = s.split(fm).join(uni);
    }
  }

  // Normalize kombuwa + aela-pilla / al-lakuna combinations
  s = s.replace(/\u0DD9\u0DCF\u0DCA/g, "\u0DDD"); // ෝ
  s = s.replace(/\u0DD9\u0DCF/g, "\u0DDC"); // ො
  s = s.replace(/\u0DD9\u0DCA/g, "\u0DDA"); // ේ
  s = s.replace(/\u0DD9\u0DDF/g, "\u0DDE"); // ෞ
  // Correct basic 'f' + 'k' ('ල' vs 'ක') ambiguity handling for common 'l'
  return s;
}

export function formatCaptionByScriptMode(
  text: string,
  scriptMode: "unicode" | "fm",
  uppercaseEnglish = false
): string {
  let out = text;
  if (uppercaseEnglish) {
    out = out.replace(/[A-Za-z]+/g, (m) => m.toUpperCase());
  }
  if (scriptMode === "fm") {
    return unicodeToFM(out);
  }
  return out;
}
