/**
 * Checks and cleaning of candidate sentences.
 */

export const URDU_FULL_STOP = "۔";
export const URDU_QUESTION_MARK = "؟";
export const URDU_COMMA = "،";

const MAX_URDU_CHARS = 120;
const LEAK_CHARS = new Set("()[]{}<>:*#`_|\\");
const SENTENCE_END = ".!?" + URDU_FULL_STOP + URDU_QUESTION_MARK;

const LETTER = /^\p{L}$/u;
const ARABIC_BLOCK = /^[؀-ۿݐ-ݿ]$/;

/**
 * Number of Urdu-script letters and of Latin letters in a text.
 */
export function countLetters(text: string): { arabic: number; latin: number } {
  let arabic = 0;
  let latin = 0;
  for (const ch of text) {
    if (!LETTER.test(ch)) continue;
    if (ARABIC_BLOCK.test(ch)) arabic += 1;
    else if (ch.charCodeAt(0) < 128) latin += 1;
  }

  return { arabic, latin };
}

/**
 * A key for comparing sentences that ignores case, spacing and punctuation.
 */
export function comparisonKey(text: string): string {
  return Array.from(text.normalize("NFC").toLowerCase())
    .filter((ch) => /^[\p{L}\p{N}\p{M}]$/u.test(ch))
    .join("");
}

/**
 * The text of one Urdu candidate in a normal form, or null when it is not a clean sentence.
 */
export function cleanUrdu(input: string): string | null {
  const text = input.trim();
  if (!text || Array.from(text).length > MAX_URDU_CHARS || Array.from(text).some((ch) => LEAK_CHARS.has(ch))) {
    return null;
  }
  const { arabic, latin } = countLetters(text);
  if (arabic === 0 || latin > arabic) return null;

  const isQuestion = text.endsWith("?") || text.endsWith(URDU_QUESTION_MARK);
  let end = text.length;
  while (end > 0 && (SENTENCE_END.includes(text[end - 1]) || text[end - 1] === " ")) end -= 1;
  const body = text.slice(0, end).replaceAll(",", URDU_COMMA).replaceAll("?", URDU_QUESTION_MARK);
  if (!body) return null;

  return body + (isQuestion ? URDU_QUESTION_MARK : URDU_FULL_STOP);
}
