import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUDGET,
  bestPlay,
  canSpell,
  finalScore,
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
      const best = bestPlay(makeStall(dateAt(i)), common);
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
    expect(finalScore("babbled", 8)).toBe(28 + 7);
    expect(finalScore("cat", 5)).toBe(5 + 10);
  });

  it("finds the best play, counting what's left unspent", () => {
    const words = ["cat", "bee", "bat", "bled", "dabbled", "babbled", "zebra"];
    // BABBLED: 28 + 7 left = 35. DABBLED: 26 + 7. BLED: 7 + 7. ZEBRA costs 16 (too much).
    expect(bestPlay("abcdeltrz", words)).toMatchObject({ word: "babbled", total: 35, cost: 8 });
    // Without the Z: BEE (5 + 11 = 16) beats CAT (5 + 10) and BAT (5 + 10).
    expect(bestPlay("abcet", words)).toMatchObject({ word: "bee", total: 16, letters: ["b", "e"] });
    // Letters already bought for 8: only the word matters (CAT, BEE and BAT tie at 5; the first wins).
    expect(bestPlay("abcet", words, 8)).toMatchObject({ word: "cat", total: 5 + 7, cost: 8 });
    expect(bestPlay("xyz", words)).toBeNull();
  });
});

describe("Tilemart share text", () => {
  it("numbers days from Nov 30, 2026", () => {
    expect(tilemartNumber("2026-11-30")).toBe(1);
    expect(tilemartNumber("2026-12-25")).toBe(26);
  });

  it("shows the score against the best possible, with a bar", () => {
    const url = "https://dailydugout.com/tilemart";
    expect(tilemartShareText({ date: "2026-11-30", score: 15, best: 36, url })).toBe(
      `Tilemart #1 · Nov 30, 2026\n🟩🟩🟩🟩⬜⬜⬜⬜⬜⬜\n15 of a possible 36\n${url}`,
    );
    expect(tilemartShareText({ date: null, score: 37, best: 37, url: "u" })).toBe(
      "Tilemart · practice\n🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩\n37 · the best possible! 🏆\nu",
    );
    // Close but not the best never shows a full bar; anything above 0 shows a square.
    expect(tilemartShareText({ date: null, score: 36, best: 37, url: "u" }).split("\n")[1]).toBe("🟩".repeat(9) + "⬜");
    expect(tilemartShareText({ date: null, score: 1, best: 37, url: "u" }).split("\n")[1]).toBe("🟩" + "⬜".repeat(9));
    expect(tilemartShareText({ date: null, score: 0, best: 37, url: "u" }).split("\n")[1]).toBe("⬜".repeat(10));
  });
});
