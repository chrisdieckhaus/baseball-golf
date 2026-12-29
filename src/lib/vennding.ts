// Vennding Machine: a daily word puzzle (playtest). Two overlapping circles
// each hide a category. You're given seven words and put each one in the left
// circle, the right circle or the overlap, then check. A check only says how
// many are right. Check as often as you like; fewer is better.
//
// This file is browser-safe. The daily puzzles are in vennding-puzzles.ts,
// which stays on the server so upcoming days don't ship to the browser.

/** Which circle a word belongs in: the first category, the second, or both. */
export type Circle = "a" | "b" | "both";
/** Where a player puts a word. The circles have no names, so left and right are up to them. */
export type Spot = "left" | "right" | "both";

export interface VennPuzzle {
  /** The two hidden categories. */
  a: string;
  b: string;
  /** In the order the machine shows them. */
  words: { text: string; circle: Circle }[];
}

export type Placement = Readonly<Record<string, Spot>>;

export const WORDS_PER_PUZZLE = 7;
/** Share text shows a row per check up to this many, then just the count. */
export const MAX_SHARE_ROWS = 6;
/** Puzzle #1. */
export const VENNDING_LAUNCH_DATE = "2026-12-27";

/** Where a word goes when category `a` is on the left, or on the right if `flipped`. */
export function spotFor(circle: Circle, flipped: boolean): Spot {
  if (circle === "both") return "both";
  return (circle === "a") !== flipped ? "left" : "right";
}

/** The full answer, one way round or the other. */
export function solution(puzzle: VennPuzzle, flipped: boolean): Record<string, Spot> {
  return Object.fromEntries(puzzle.words.map((w) => [w.text, spotFor(w.circle, flipped)]));
}

/**
 * How many words are in the right place. The circles are unlabeled, so either
 * way round counts: this takes the better of the two, and says which it was.
 */
export function grade(puzzle: VennPuzzle, placed: Placement): { right: number; flipped: boolean } {
  const count = (flipped: boolean) => puzzle.words.filter((w) => placed[w.text] === spotFor(w.circle, flipped)).length;
  const normal = count(false);
  const swapped = count(true);
  return swapped > normal ? { right: swapped, flipped: true } : { right: normal, flipped: false };
}

/** The day's number: #1 on VENNDING_LAUNCH_DATE. */
export function venndingNumber(date: string): number {
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${VENNDING_LAUNCH_DATE}T00:00:00Z`)) / 86_400_000;
  return Math.round(days) + 1;
}

/**
 * The text a player pastes into a group chat: how many checks it took, and a
 * row for each showing how many were right but never which. Spoiler-free.
 *
 *   Vennding Machine #1 · Dec 27, 2026
 *   Solved in 2 checks
 *   🟠🟠🟠🟠⚪⚪⚪
 *   🟠🟠🟠🟠🟠🟠🟠
 *   https://dailydugout.com/vennding
 */
export function venndingShareText(input: {
  date: string | null; // null for a warm-up puzzle
  guesses: number[]; // how many were right, each check
  hint: boolean; // looked at the counts
  url: string;
}): string {
  const { date, guesses, hint, url } = input;
  const title = date
    ? `Vennding Machine #${venndingNumber(date)} · ${new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })}`
    : "Vennding Machine · warm-up";
  const checks = `${guesses.length} ${guesses.length === 1 ? "check" : "checks"}`;
  const result = guesses.at(-1) === WORDS_PER_PUZZLE ? `Solved in ${checks}` : `Gave up after ${checks}`;
  const rows =
    guesses.length <= MAX_SHARE_ROWS ? guesses.map((n) => "🟠".repeat(n) + "⚪".repeat(WORDS_PER_PUZZLE - n)) : [];
  return [title, result, ...rows, ...(hint ? ["💡 with the hint"] : []), url].join("\n");
}
