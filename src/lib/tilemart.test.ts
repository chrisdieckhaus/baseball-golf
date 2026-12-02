import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUDGET,
  bestPlay,
  canSpell,
  finalScore,
  lettersCost,
  BELT_SIZE,
  BELT_VOWELS,
  makeBelt,
  TILE_POINTS,
  tilemartNumber,
  tilemartShareText,
  wordScore,
} from "./tilemart";

const dateAt = (i: number) => new Date(Date.UTC(2026, 10, 30 + i)).toISOString().slice(0, 10);
const readList = (name: string) =>
  fs.readFileSync(path.join(import.meta.dirname, "../../public/tilemart", name), "utf8").split("\n").filter(Boolean);
const common = readList("common.txt");

describe("Tilemart belts", () => {
  it("are the same for everyone on a date, and differ day to day", () => {
    expect(makeBelt("2026-11-30")).toEqual(makeBelt("2026-11-30"));
    expect(makeBelt("2026-11-30")).not.toEqual(makeBelt("2026-12-01"));
  });

  it("match the prototype's belt for launch day", () => {
    expect(makeBelt("2026-11-30").join("")).toBe("txkiyhdoaren");
  });

  it("have 12 different letters, 4 vowels and at least two letters worth 4+, in shuffled order", () => {
    let sorted = 0;
    for (let i = 0; i < 365; i++) {
      const b = makeBelt(dateAt(i));
      expect(b).toHaveLength(BELT_SIZE);
      expect(new Set(b).size).toBe(BELT_SIZE);
      expect(b.filter((l) => "aeiou".includes(l))).toHaveLength(BELT_VOWELS);
      expect(b.filter((l) => TILE_POINTS[l] >= 4).length).toBeGreaterThanOrEqual(2);
      if (b.join("") === [...b].sort().join("")) sorted++;
    }
    expect(sorted).toBe(0);
  });

  it("never let you buy the whole belt", () => {
    for (let i = 0; i < 365; i++) expect(lettersCost(makeBelt(dateAt(i)))).toBeGreaterThan(BUDGET);
  });

  it("always have a good common word for someone who knew the whole belt", () => {
    for (let i = 0; i < 60; i++) {
      const best = bestPlay(makeBelt(dateAt(i)), common);
      expect(best).not.toBeNull();
      expect(best!.cost).toBeLessThanOrEqual(BUDGET);
      expect(best!.total).toBe(best!.wordScore + BUDGET - best!.cost);
      expect(best!.total).toBeGreaterThanOrEqual(20);
    }
  });
});

describe("Tilemart scoring", () => {
  it("scores Scrabble points, doubled at 7+ letters", () => {
    expect(wordScore("cat")).toBe(5);
    expect(wordScore("quiz")).toBe(22);
    expect(wordScore("breeze")).toBe(17); // 6 letters: not doubled
    expect(wordScore("babbled")).toBe(28); // 14 × 2
  });

  it("charges each letter once however often it's used", () => {
    expect(lettersCost("defrauded")).toBe(2 + 1 + 4 + 1 + 1 + 1); // a d e f r u
    expect(lettersCost(["z", "z"])).toBe(10);
  });

  it("lets letters repeat but needs 3+ letters", () => {
    const have = new Set("ader");
    expect(canSpell("dread", have)).toBe(true);
    expect(canSpell("red", have)).toBe(true);
    expect(canSpell("re", have)).toBe(false);
    expect(canSpell("dreads", have)).toBe(false);
  });

  it("adds unspent points to the word's score", () => {
    expect(finalScore("babbled")).toBe(28 + BUDGET - 8); // buys a b d e l for 8
    expect(finalScore("cat")).toBe(5 + BUDGET - 5); // c a t cost 5
    expect(finalScore("cat", 9)).toBe(5 + BUDGET - 9); // bought more than the word used
  });

  it("finds the best word, counting what's left unspent", () => {
    const words = ["cat", "bee", "bat", "bled", "dabbled", "babbled", "zebra"];
    // BABBLED: 28 + 2 left = 30. DABBLED: 26 + 2. BLED: 7 + 2. ZEBRA costs 16 (too much).
    expect(bestPlay("abcdeltrz", words)).toMatchObject({ word: "babbled", total: 28 + BUDGET - 8, cost: 8 });
    // BEE (5, buys b e for 4) beats CAT and BAT (5, buying three letters for 5).
    expect(bestPlay("abcet", words)).toMatchObject({ word: "bee", total: 5 + BUDGET - 4, letters: ["b", "e"] });
    // Letters already bought for 8: only the word matters (CAT, BEE and BAT tie at 5; the first wins).
    expect(bestPlay("abcet", words, 8)).toMatchObject({ word: "cat", total: 5 + BUDGET - 8, cost: 8 });
    expect(bestPlay("xyz", words)).toBeNull();
  });
});

describe("Tilemart share text", () => {
  it("numbers days from Nov 30, 2026", () => {
    expect(tilemartNumber("2026-11-30")).toBe(1);
    expect(tilemartNumber("2026-12-25")).toBe(26);
  });

  it("shows the score against the best possible", () => {
    const url = "https://dailydugout.com/tilemart";
    expect(tilemartShareText({ date: "2026-11-30", score: 15, best: 36, url })).toBe(
      `Tilemart #1 · Nov 30, 2026\n15 of a possible 36\n${url}`,
    );
    expect(tilemartShareText({ date: null, score: 37, best: 37, url: "u" })).toBe(
      "Tilemart · practice\n37 · the best possible! 🏆\nu",
    );
  });
});
