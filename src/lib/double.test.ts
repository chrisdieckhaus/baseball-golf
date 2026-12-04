import { describe, expect, it } from "vitest";
import {
  cleanName,
  codeFromBytes,
  CODE_ALPHABET,
  doubleShareText,
  isGameCode,
  resolveInning,
  usedPlayerIds,
  type DoubleInning,
} from "./double";
import { categoryLabel, categoryPlayerIds, dailyCategory, DOUBLE_CATEGORIES, famousCount, fitsCategory, isCategory, MIN_FAMOUS } from "./double-category";

const inning = (n: number, host: string, guest: string): DoubleInning => ({
  inning: n,
  host: { id: host, name: host },
  guest: { id: guest, name: guest },
});

describe("Double Play rules", () => {
  it("ends on a match, moves on otherwise, and stops at the cap", () => {
    expect(resolveInning(3, "jeterde01", "jeterde01")).toEqual({ status: "matched", inning: 3 });
    expect(resolveInning(3, "jeterde01", "troutmi01")).toEqual({ status: "active", inning: 4 });
    expect(resolveInning(8, "jeterde01", "troutmi01")).toEqual({ status: "active", inning: 9 });
    expect(resolveInning(9, "jeterde01", "troutmi01")).toEqual({ status: "no_match", inning: 9 });
    expect(resolveInning(9, "jeterde01", "jeterde01")).toEqual({ status: "matched", inning: 9 });
  });

  it("collects every name from both sides", () => {
    expect([...usedPlayerIds([inning(1, "a", "b"), inning(2, "c", "d")])].sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("makes readable game codes", () => {
    const code = codeFromBytes(new Uint8Array([0, 1, 2, 3, 250, 255, 9, 9]));
    expect(code).toHaveLength(6);
    expect(isGameCode(code)).toBe(true);
    expect([...code].every((c) => CODE_ALPHABET.includes(c))).toBe(true);
    expect(isGameCode("ABC0EF")).toBe(false); // no zeros
    expect(isGameCode("abcdef")).toBe(false);
  });

  it("cleans display names", () => {
    expect(cleanName("  Chris   D \u0007 ")).toBe("Chris D");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName(42)).toBeNull();
    expect(cleanName("x".repeat(40))).toHaveLength(20);
  });

  it("shares squares and the result, never names", () => {
    const text = doubleShareText(
      {
        category: { kind: "award", key: "HOF", label: "Hall of Famer" },
        status: "matched",
        innings: [inning(1, "jeterde01", "troutmi01"), inning(2, "ripkeca01", "ripkeca01")],
      },
      "https://dailydugout.com/double",
    );
    expect(text).toBe("Double Play ⚾ Hall of Famer\n⬛🟨 Matched in 2\nhttps://dailydugout.com/double");
    expect(text).not.toContain("ripkeca01");
  });
});

describe("Double Play categories", () => {
  it("is the same all day and changes across days", () => {
    expect(dailyCategory("2026-12-03")).toEqual(dailyCategory("2026-12-03"));
    const days = Array.from({ length: 30 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
    const keys = new Set(days.map((d) => JSON.stringify(dailyCategory(d))));
    expect(keys.size).toBeGreaterThan(10);
    for (const d of days) expect(isCategory(dailyCategory(d))).toBe(true);
  });

  it("only draws categories with enough well-known players", () => {
    for (let i = 1; i <= 60; i++) {
      const date = `2027-01-${String((i % 28) + 1).padStart(2, "0")}`;
      expect(famousCount(dailyCategory(date))).toBeGreaterThanOrEqual(MIN_FAMOUS);
    }
  });

  it("checks players against the category", () => {
    const yankees = { kind: "team" as const, key: "NYY" };
    expect(categoryLabel(yankees)).toBe("Played for the Yankees");
    expect(fitsCategory("jeterde01", yankees)).toBe(true);
    expect(fitsCategory("troutmi01", yankees)).toBe(false);
    expect(categoryPlayerIds(yankees)).toContain("jeterde01");
    expect(isCategory({ kind: "team", key: "NOPE" })).toBe(false);
    expect(DOUBLE_CATEGORIES.length).toBeGreaterThan(40);
  });
});
