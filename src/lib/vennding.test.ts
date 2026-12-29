import { describe, expect, it } from "vitest";
import { grade, solution, venndingNumber, venndingShareText, WORDS_PER_PUZZLE, type VennPuzzle } from "./vennding";
import { buildPuzzle, DAILY, puzzleForDate, WARM_UPS } from "./vennding-puzzles";

const all = [...DAILY, ...WARM_UPS];
const puzzle: VennPuzzle = buildPuzzle(WARM_UPS[0]);

describe("Vennding Machine puzzles", () => {
  it("each have seven different words, two or more in the overlap and some on each side", () => {
    for (const p of all) {
      const texts = [...p.onlyA, ...p.onlyB, ...p.both];
      expect(new Set(texts).size, p.a).toBe(WORDS_PER_PUZZLE);
      expect(texts, p.a).toHaveLength(WORDS_PER_PUZZLE);
      expect(p.both.length, p.a).toBeGreaterThanOrEqual(2);
      expect(Math.min(p.onlyA.length, p.onlyB.length), p.a).toBeGreaterThanOrEqual(2);
    }
  });

  it("never repeat a category", () => {
    const names = all.flatMap((p) => [p.a, p.b]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("are the same for everyone on a date, and start over once they've all run", () => {
    expect(puzzleForDate("2026-12-27")).toEqual(puzzleForDate("2026-12-27"));
    expect(puzzleForDate("2026-12-27").a).toBe(DAILY[0].a);
    expect(puzzleForDate("2026-12-28").a).toBe(DAILY[1].a);
    const later = new Date(Date.UTC(2026, 11, 27 + DAILY.length)).toISOString().slice(0, 10);
    expect(puzzleForDate(later)).toEqual(puzzleForDate("2026-12-27"));
  });
});

describe("Vennding Machine grading", () => {
  it("accepts the answer either way round", () => {
    expect(grade(puzzle, solution(puzzle, false))).toEqual({ right: 7, flipped: false });
    expect(grade(puzzle, solution(puzzle, true))).toEqual({ right: 7, flipped: true });
  });

  it("counts the words in the right place", () => {
    expect(grade(puzzle, { ...solution(puzzle, true), Shark: "left" })).toEqual({ right: 6, flipped: true });
    expect(grade(puzzle, {}).right).toBe(0);
  });
});

describe("Vennding Machine share text", () => {
  it("numbers days from Dec 27, 2026", () => {
    expect(venndingNumber("2026-12-27")).toBe(1);
    expect(venndingNumber("2027-01-01")).toBe(6);
  });

  it("shows the number of checks, a row for each, and no words", () => {
    expect(venndingShareText({ date: "2026-12-27", guesses: [4, 7], hint: false, url: "u" })).toBe(
      "Vennding Machine #1 · Dec 27, 2026\nSolved in 2 checks\n🟠🟠🟠🟠⚪⚪⚪\n🟠🟠🟠🟠🟠🟠🟠\nu",
    );
    expect(venndingShareText({ date: null, guesses: [7], hint: true, url: "u" })).toBe(
      "Vennding Machine · warm-up\nSolved in 1 check\n🟠🟠🟠🟠🟠🟠🟠\n💡 with the hint\nu",
    );
  });

  it("drops the rows after a lot of checks, and says when they gave up", () => {
    expect(venndingShareText({ date: null, guesses: [1, 2, 3, 4, 5, 5, 7], hint: false, url: "u" })).toBe(
      "Vennding Machine · warm-up\nSolved in 7 checks\nu",
    );
    expect(venndingShareText({ date: null, guesses: [], hint: false, url: "u" })).toBe(
      "Vennding Machine · warm-up\nGave up after 0 checks\nu",
    );
  });
});
