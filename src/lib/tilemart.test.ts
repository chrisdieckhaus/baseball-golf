import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUDGET,
  bestWord,
  canSpell,
  lettersCost,
  makeStall,
  STALL_SIZE,
  STALL_VOWELS,
  TILE_POINTS,
  tilemartNumber,
  tilemartShareText,
  wordScore,
} from "./tilemart";

const dateAt = (i: number) => new Date(Date.UTC(2026, 10, 30 + i)).toISOString().slice(0, 10);
const readList = (name: string) =>
  fs.readFileSync(path.join(import.meta.dirname, "../../public/tilemart", name), "utf8").split("\n").filter(Boolean);
const common = readList("common.txt");

describe("Tilemart stalls", () => {
  it("are the same for everyone on a date, and differ day to day", () => {
    expect(makeStall("2026-11-30")).toEqual(makeStall("2026-11-30"));
    expect(makeStall("2026-11-30")).not.toEqual(makeStall("2026-12-01"));
  });

  it("have 10 different sorted letters, 3 vowels and at least two letters worth 4+", () => {
    for (let i = 0; i < 365; i++) {
      const s = makeStall(dateAt(i));
      expect(s).toHaveLength(STALL_SIZE);
      expect(new Set(s).size).toBe(STALL_SIZE);
      expect([...s].sort()).toEqual(s);
      expect(s.filter((l) => "aeiou".includes(l))).toHaveLength(STALL_VOWELS);
      expect(s.filter((l) => TILE_POINTS[l] >= 4).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("never let you buy the whole stall", () => {
    for (let i = 0; i < 365; i++) expect(lettersCost(makeStall(dateAt(i)))).toBeGreaterThan(BUDGET);
  });

  it("always have a common word you can afford", () => {
    for (let i = 0; i < 60; i++) {
      const best = bestWord(makeStall(dateAt(i)), common);
      expect(best).not.toBeNull();
      expect(best!.cost).toBeLessThanOrEqual(BUDGET);
      expect(best!.score).toBeGreaterThanOrEqual(15);
    }
  });
});

describe("Tilemart scoring", () => {
  it("scores Scrabble points, doubled at 6+ letters", () => {
    expect(wordScore("cat")).toBe(5);
    expect(wordScore("quiz")).toBe(22);
    expect(wordScore("breeze")).toBe(34); // 17 × 2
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

  it("finds the best affordable word", () => {
    const words = ["cat", "breeze", "zebra", "bee"];
    expect(bestWord("abcertz", words)?.word).toBe("breeze"); // b e r z = 15
    expect(bestWord("abcertz", words, 14)?.word).toBe("cat"); // zebra costs 16, breeze 15
    expect(bestWord("xyz", words)).toBeNull();
  });
});

describe("Tilemart share text", () => {
  it("numbers days from Nov 30, 2026", () => {
    expect(tilemartNumber("2026-11-30")).toBe(1);
    expect(tilemartNumber("2026-12-25")).toBe(26);
  });

  it("shows length and score, never the word", () => {
    const text = tilemartShareText({ date: "2026-11-30", word: "breeze", score: 34, best: 34, spent: 15, url: "https://dailydugout.com/tilemart" });
    expect(text).toBe("Tilemart #1 · Nov 30, 2026\n🟧🟧🟧🟧🟧🟧 34\n34 · best possible! 🏆 · spent 15/15\nhttps://dailydugout.com/tilemart");
    expect(text).not.toMatch(/breeze/i);
  });
});
