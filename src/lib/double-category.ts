// Double Play's inning-1 categories: one a day (Eastern), the same for every
// game started that day. They reuse Hit the Number's slot rules and data
// ("Played for the Astros", "Played in the 1990s", "Hall of Famer"...), so a
// player fits on any appearance, and teams are franchises.
//
// Server code only (it reads every player's rule masks), but no "server-only"
// import, so the tests can use it.
import slotData from "../data/number-slots.json";
import index from "../../public/players.json";
import type { SlotRule } from "./number";
import { fitsSlot, slotLabel } from "./number-slots";
import { hashString, mulberry32 } from "./round";

/**
 * A category needs at least this many well-known players (All-Stars or Hall of
 * Famers) who fit, so inning 1 isn't over before it starts.
 */
export const MIN_FAMOUS = 40;

const PLAYERS = (index as unknown as { players: { id: string; n: string }[] }).players;
const NAMES = new Map(PLAYERS.map((p) => [p.id, p.n]));

/** The rules a day can use, grouped by kind. Positions are the ones people say ("a shortstop"). */
const KINDS: { weight: number; rules: SlotRule[] }[] = [
  {
    weight: 0.35,
    rules: (slotData as unknown as { teams: { key: string }[] }).teams.map((t) => ({ kind: "team", key: t.key })),
  },
  {
    weight: 0.25,
    rules: [1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map((y) => ({ kind: "decade", key: String(y) })),
  },
  { weight: 0.25, rules: ["HOF", "MVP", "CY", "ROY", "GG"].map((key) => ({ kind: "award", key })) },
  { weight: 0.15, rules: ["C", "2B", "SS"].map((key) => ({ kind: "position", key })) },
];

/** Every rule a day can draw, flat. */
export const DOUBLE_CATEGORIES: SlotRule[] = KINDS.flatMap((k) => k.rules);

const isFamous = (id: string) => fitsSlot(id, { kind: "award", key: "AS" }) || fitsSlot(id, { kind: "award", key: "HOF" });

/** How many well-known players fit a rule. */
export function famousCount(rule: SlotRule): number {
  let n = 0;
  for (const p of PLAYERS) if (fitsSlot(p.id, rule) && isFamous(p.id)) n++;
  return n;
}

const famousCache = new Map<string, number>();
function broadEnough(rule: SlotRule): boolean {
  const k = `${rule.kind}:${rule.key}`;
  if (!famousCache.has(k)) famousCache.set(k, famousCount(rule));
  return famousCache.get(k)! >= MIN_FAMOUS;
}

/** The category for games started on a date (YYYY-MM-DD, Eastern). Same date, same category. */
export function dailyCategory(date: string): SlotRule {
  const rand = mulberry32(hashString(`double:${date}`));
  for (let attempt = 0; attempt < 50; attempt++) {
    let r = rand();
    const kind = KINDS.find((k) => (r -= k.weight) < 0) ?? KINDS[KINDS.length - 1];
    const rule = kind.rules[Math.floor(rand() * kind.rules.length)];
    if (broadEnough(rule)) return rule;
  }
  return { kind: "award", key: "HOF" };
}

export function categoryLabel(rule: SlotRule): string {
  return slotLabel(rule);
}

/** Does a player fit the category? */
export function fitsCategory(playerId: string, rule: SlotRule): boolean {
  return fitsSlot(playerId, rule);
}

/** Every player id who fits, for the inning-1 autocomplete. */
export function categoryPlayerIds(rule: SlotRule): string[] {
  return PLAYERS.filter((p) => fitsSlot(p.id, rule)).map((p) => p.id);
}

/** A player's name as the autocomplete shows it, or null if he isn't in the index. */
export function playerName(id: string): string | null {
  return NAMES.get(id) ?? null;
}

export function isCategory(value: unknown): value is SlotRule {
  if (!value || typeof value !== "object") return false;
  const { kind, key } = value as Record<string, unknown>;
  return DOUBLE_CATEGORIES.some((r) => r.kind === kind && r.key === key);
}
