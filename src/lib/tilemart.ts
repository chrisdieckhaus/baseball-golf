// Tilemart: a daily word game (playtest). Each day everyone gets the same
// stall of letter tiles. Each tile costs its Scrabble value. Spend up to the
// budget, then spell one word with the letters you bought, using each as often
// as you like. The word scores its Scrabble value, doubled at 6+ letters.
//
// Everything runs in the browser: the stall comes from the date, and the word
// lists are static files in public/tilemart/ (scripts/build_tilemart_words.mjs).

/** Points per letter (standard Scrabble values). A tile costs the same. */
export const TILE_POINTS: Readonly<Record<string, number>> = {
  a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3,
  n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10,
};

/** Points to spend each day. 15 makes the 8–10 point letters worth buying about half the time. */
export const BUDGET = 15;
/** Tiles in the stall. With a budget of 15 you can afford about two-thirds of them. */
export const STALL_SIZE = 10;
export const STALL_VOWELS = 3;
export const MIN_WORD_LENGTH = 3;
/** Words this long or longer score double. */
export const LONG_WORD = 6;
/** Round #1. */
export const TILEMART_LAUNCH_DATE = "2026-11-30";

const VOWELS = "aeiou";
// Consonants weighted like a Scrabble bag, so common letters show up more.
const CONSONANT_BAG = "bbccddddffggghhjkllllmmnnnnnnpprrrrrrssssttttttvvwwxyyz";

/** A small, fast seeded random number generator (mulberry32). */
function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turns any string (a date, a practice code) into a 32-bit seed (FNV-1a). */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The stall for a seed: STALL_SIZE different letters, sorted, with exactly
 * STALL_VOWELS vowels and at least two letters worth 4 or more.
 */
export function makeStall(seed: string): string[] {
  const r = rng(hashSeed(`tilemart:${seed}`));
  for (;;) {
    const vowels = [...VOWELS];
    const picked: string[] = [];
    while (picked.length < STALL_VOWELS) picked.push(vowels.splice(Math.floor(r() * vowels.length), 1)[0]);
    const consonants = new Set<string>();
    while (consonants.size < STALL_SIZE - STALL_VOWELS) {
      consonants.add(CONSONANT_BAG[Math.floor(r() * CONSONANT_BAG.length)]);
    }
    const letters = [...picked, ...consonants].sort();
    if (letters.filter((l) => TILE_POINTS[l] >= 4).length >= 2) return letters;
  }
}

/** What a set of letters costs: each letter once. */
export function lettersCost(letters: Iterable<string>): number {
  let total = 0;
  for (const l of new Set(letters)) total += TILE_POINTS[l] ?? 0;
  return total;
}

/** A word's score: its Scrabble value, doubled at LONG_WORD letters or more. */
export function wordScore(word: string): number {
  let total = 0;
  for (const c of word) total += TILE_POINTS[c] ?? 0;
  return word.length >= LONG_WORD ? total * 2 : total;
}

/** Whether a word can be spelled from these letters, each usable any number of times. */
export function canSpell(word: string, letters: ReadonlySet<string>): boolean {
  if (word.length < MIN_WORD_LENGTH) return false;
  for (const c of word) if (!letters.has(c)) return false;
  return true;
}

export interface BestWord {
  word: string;
  score: number;
  /** The letters it needs, sorted (what to buy). */
  letters: string[];
  cost: number;
}

/**
 * The highest-scoring word in `words` that can be spelled from `letters`
 * without its letters costing more than `budget`. Ties go to the word found
 * first. Null if nothing can be spelled.
 */
export function bestWord(letters: Iterable<string>, words: Iterable<string>, budget = BUDGET): BestWord | null {
  const have = new Set(letters);
  let best: BestWord | null = null;
  for (const w of words) {
    if (!canSpell(w, have)) continue;
    const score = wordScore(w);
    if (best && score <= best.score) continue;
    const needed = [...new Set(w)].sort();
    const cost = lettersCost(needed);
    if (cost > budget) continue;
    best = { word: w, score, letters: needed, cost };
  }
  return best;
}

/** The day's number: #1 on TILEMART_LAUNCH_DATE. */
export function tilemartNumber(date: string): number {
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${TILEMART_LAUNCH_DATE}T00:00:00Z`)) / 86_400_000;
  return Math.round(days) + 1;
}

/**
 * The text a player pastes into a group chat. Spoiler-free: the word's length
 * and score, never its letters.
 *
 *   Tilemart #1 · Nov 30, 2026
 *   🟧🟧🟧🟧🟧🟧🟧 28
 *   28 of a possible 34 · spent 13/15
 *   https://dailydugout.com/tilemart
 */
export function tilemartShareText(input: {
  date: string | null; // null for a practice stall
  word: string;
  score: number;
  best: number;
  spent: number;
  url: string;
}): string {
  const { date, word, score, best, spent, url } = input;
  const title = date
    ? `Tilemart #${tilemartNumber(date)} · ${new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })}`
    : "Tilemart · practice";
  const squares = word ? `${(score > 0 ? "🟧" : "⬜").repeat(word.length)} ${score}` : "⬜ no word";
  const verdict = score >= best ? `${score} · best possible! 🏆` : `${score} of a possible ${best}`;
  return [title, squares, `${verdict} · spent ${spent}/${BUDGET}`, url].join("\n");
}
