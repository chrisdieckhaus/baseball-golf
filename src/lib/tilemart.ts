// Tilemart: a daily word game (playtest). Each day 12 letter tiles ride a
// conveyor belt, the same for everyone. You buy or pass each one before seeing
// the next, paying its Scrabble value out of 15 points. When the belt stops,
// you spell one word from what you bought, using each letter as often as you
// like. Your score is the word's Scrabble value, doubled at 7+ letters (like a
// Scrabble bingo), plus every point you didn't spend.
//
// Everything runs in the browser: the stall comes from the date, and the word
// lists are static files in public/tilemart/ (scripts/build_tilemart_words.mjs).

/** Points per letter (standard Scrabble values). A tile costs the same. */
export const TILE_POINTS: Readonly<Record<string, number>> = {
  a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3,
  n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10,
};

/**
 * Points to spend each day. You can't see what's coming, so 15 is tight
 * enough: over a year of belts, buying every cheap letter scores about 30 and
 * perfect foresight about 41.
 */
export const BUDGET = 15;
/** Tiles on the belt, all different letters. */
export const BELT_SIZE = 12;
export const BELT_VOWELS = 4;
export const MIN_WORD_LENGTH = 3;
/** Words this long or longer score double, like a Scrabble bingo (all 7 tiles). */
export const LONG_WORD = 7;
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
 * The belt for a seed: BELT_SIZE different letters in the order they come,
 * with exactly BELT_VOWELS vowels and at least two letters worth 4 or more.
 */
export function makeBelt(seed: string): string[] {
  const r = rng(hashSeed(`belt:${seed}`));
  for (;;) {
    const vowels = [...VOWELS];
    const picked: string[] = [];
    while (picked.length < BELT_VOWELS) picked.push(vowels.splice(Math.floor(r() * vowels.length), 1)[0]);
    const consonants = new Set<string>();
    while (consonants.size < BELT_SIZE - BELT_VOWELS) {
      consonants.add(CONSONANT_BAG[Math.floor(r() * CONSONANT_BAG.length)]);
    }
    const letters = [...picked, ...consonants];
    if (letters.filter((l) => TILE_POINTS[l] >= 4).length < 2) continue;
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    return letters;
  }
}

/** What a set of letters costs: each letter once. */
export function lettersCost(letters: Iterable<string>): number {
  let total = 0;
  for (const l of new Set(letters)) total += TILE_POINTS[l] ?? 0;
  return total;
}

/** A word's letter points, and whether it's long enough to double. */
export function wordBreakdown(word: string): { letters: number; doubled: boolean } {
  let letters = 0;
  for (const c of word) letters += TILE_POINTS[c] ?? 0;
  return { letters, doubled: word.length >= LONG_WORD };
}

/** A word's score: its Scrabble value, doubled at LONG_WORD letters or more. */
export function wordScore(word: string): number {
  const { letters, doubled } = wordBreakdown(word);
  return doubled ? letters * 2 : letters;
}

/**
 * A final score: the word's score plus every point left unspent. `spent` is
 * what you paid for your letters (by default, just this word's letters).
 */
export function finalScore(word: string, spent = lettersCost(word)): number {
  return wordScore(word) + BUDGET - spent;
}

/** Whether a word can be spelled from these letters, each usable any number of times. */
export function canSpell(word: string, letters: ReadonlySet<string>): boolean {
  if (word.length < MIN_WORD_LENGTH) return false;
  for (const c of word) if (!letters.has(c)) return false;
  return true;
}

export interface BestPlay {
  word: string;
  /** The word's score (letter points, doubled at 7+ letters). */
  wordScore: number;
  /** The letters it buys, sorted. */
  letters: string[];
  /** What they cost. */
  cost: number;
  /** Word score plus unspent points. */
  total: number;
}

/**
 * The best word in `words` from these letters: the highest word score plus
 * unspent points. Without `spent`, you'd buy just the word's letters, up to the
 * budget (the best possible with the whole belt). With it, the letters are
 * already bought for that much and only the word matters. Ties go to the word
 * found first. Null if nothing can be spelled.
 */
export function bestPlay(letters: Iterable<string>, words: Iterable<string>, spent?: number): BestPlay | null {
  const have = new Set(letters);
  let best: BestPlay | null = null;
  for (const w of words) {
    if (!canSpell(w, have)) continue;
    const needed = [...new Set(w)].sort();
    const cost = spent ?? lettersCost(needed);
    if (cost > BUDGET) continue;
    const ws = wordScore(w);
    const total = ws + BUDGET - cost;
    if (best && total <= best.total) continue;
    best = { word: w, wordScore: ws, letters: needed, cost, total };
  }
  return best;
}

/** The day's number: #1 on TILEMART_LAUNCH_DATE. */
export function tilemartNumber(date: string): number {
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${TILEMART_LAUNCH_DATE}T00:00:00Z`)) / 86_400_000;
  return Math.round(days) + 1;
}

/**
 * The text a player pastes into a group chat: your score against the best
 * possible. Spoiler-free.
 *
 *   Tilemart #1 · Nov 30, 2026
 *   15 of a possible 36
 *   https://dailydugout.com/tilemart
 */
export function tilemartShareText(input: {
  date: string | null; // null for a practice stall
  score: number; // final score (0 if they gave up)
  best: number; // the best possible score
  url: string;
}): string {
  const { date, score, best, url } = input;
  const title = date
    ? `Tilemart #${tilemartNumber(date)} · ${new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })}`
    : "Tilemart · practice";
  const line = score >= best ? `${score} · the best possible! 🏆` : `${score} of a possible ${best}`;
  return [title, line, url].join("\n");
}
