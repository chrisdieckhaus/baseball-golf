// Hit the Number's bonus rounds, played on the day's stat and three slots once
// the main round is done:
//
//   1. "Max it out": the biggest total you can get.
//   2. "Deep Cuts" (opens after Max it out): the smallest total you can get,
//      but every pick needs at least 1 of the stat. A player with 0 can't be
//      picked; you're told and pick again.
//
// Each pick's career total and all-time rank are revealed as you go. Max is
// scored as a share of the best three possible; Deep Cuts by how far over the
// lowest possible total you finished. They open after the main round because
// they show the biggest (and smallest) names in each slot, which would give the
// main round away. Rounds without slot rules have no bonus rounds.
//
// No "server-only" import, so client components can use this file.
import { NUMBER_PICKS, numberRoundNumber, type NumberPick, type NumberRound } from "./number";

export type BonusMode = "max" | "deep";
export const BONUS_MODES: BonusMode[] = ["max", "deep"];

export interface MaxPickInput {
  id: string;
  slot: number;
}

export interface MaxState {
  picks: NumberPick[];
  total: number;
  done: boolean;
  /** Once done: the best three possible (biggest for Max, smallest for Deep Cuts), in slot order. */
  best: { total: number; picks: NumberPick[] } | null;
  /** Max, once done: the total as a whole percentage of the best (100 only when it's matched). */
  percent: number | null;
  /** Deep Cuts, once done: how far over the lowest possible total (0 = as deep as it gets). */
  over: number | null;
}

export function percentOfBest(total: number, best: number): number {
  if (best <= 0 || total >= best) return 100;
  return Math.min(99, Math.floor((total / best) * 100));
}

export function scoreMax(picks: NumberPick[], best: MaxState["best"], mode: BonusMode = "max"): MaxState {
  const total = picks.reduce((s, p) => s + p.value, 0);
  const done = picks.length === NUMBER_PICKS;
  const finished = done && best;
  return {
    picks,
    total,
    done,
    best: done ? best : null,
    percent: finished && mode === "max" ? percentOfBest(total, best.total) : null,
    over: finished && mode === "deep" ? Math.max(0, total - best.total) : null,
  };
}

/**
 * The best three: one player per slot, no one twice, everyone with at least 1
 * of the stat. Max wants the biggest total, Deep Cuts the smallest. Only a
 * slot's top (or bottom) three can matter, since the other two slots use at
 * most two of them, so trying every combination of those is exact.
 */
export function bestThree<P extends { id: string; value: number; fit: number }>(
  players: P[],
  mode: BonusMode = "max",
): { total: number; picks: (P | null)[] } {
  const dir = mode === "max" ? -1 : 1;
  const top = Array.from({ length: NUMBER_PICKS }, (_, s) =>
    players
      .filter((p) => p.value > 0 && p.fit & (1 << s))
      // Ties keep the input order (most games first), so the reveal shows the best-known names.
      .sort((a, b) => dir * (a.value - b.value))
      .slice(0, NUMBER_PICKS),
  );
  let best: { total: number; picks: (P | null)[] } | null = null;
  const pools = top.map((t) => (t.length ? t : [null]));
  for (const a of pools[0])
    for (const b of pools[1])
      for (const c of pools[2]) {
        const ids = [a, b, c].filter(Boolean).map((p) => p!.id);
        if (new Set(ids).size !== ids.length) continue;
        const total = (a?.value ?? 0) + (b?.value ?? 0) + (c?.value ?? 0);
        if (!best || dir * (total - best.total) < 0) best = { total, picks: [a, b, c] };
      }
  return best ?? { total: 0, picks: [null, null, null] };
}

/**
 * Your pick vs the best three's pick in the same slot.
 * Max: 🟩 as many, 🟨 at least half, ⬜ less. Deep Cuts: 🟩 as few, 🟨 at most double, ⬜ more.
 */
export function maxSquare(mine: number, best: number, mode: BonusMode = "max"): string {
  if (mode === "deep") {
    if (mine <= best) return "🟩";
    if (mine <= best * 2) return "🟨";
    return "⬜";
  }
  if (mine >= best) return "🟩";
  if (best > 0 && mine * 2 >= best) return "🟨";
  return "⬜";
}

/** Results-chart buckets. Max, by percent: 100, 90s … 50s, under 50. Deep Cuts, by how far over: 0, 1–2, 3–5, 6–10, 11–25, 26–100, more. */
export const MAX_BUCKETS = 7;
export function maxBucket(percent: number): number {
  if (percent >= 100) return 0;
  return Math.min(MAX_BUCKETS - 1, Math.max(1, 10 - Math.floor(percent / 10)));
}
const DEEP_LIMITS = [0, 2, 5, 10, 25, 100];
export function deepBucket(over: number): number {
  const i = DEEP_LIMITS.findIndex((limit) => over <= limit);
  return i === -1 ? MAX_BUCKETS - 1 : i;
}
export const BUCKET_LABELS: Record<BonusMode, { short: string[]; long: string[] }> = {
  max: {
    short: ["💯", "90s", "80s", "70s", "60s", "50s", "<50"],
    long: ["Maxed out", "90–99%", "80–89%", "70–79%", "60–69%", "50–59%", "Under 50%"],
  },
  deep: {
    short: ["💎", "+1–2", "+3–5", "+6–10", "+11–25", "+26–100", "100+"],
    long: ["As deep as it gets", "1–2 over", "3–5 over", "6–10 over", "11–25 over", "26–100 over", "More than 100 over"],
  },
};

const fmt = (n: number) => n.toLocaleString("en-US");

function shortDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Spoiler-free, like the main round's:
 *   Hit the Number #27 · Max · Nov 27, 2026         Hit the Number #27 · Deep Cuts · Nov 27, 2026
 *   🟩🟨🟩                                           🟩⬜🟨
 *   2,145 HR · 94% of the max                       9 RBIs · 6 over the deepest (3)
 *   https://dailydugout.com/number
 */
export function buildMaxShareText(round: NumberRound, state: MaxState, url: string, mode: BonusMode = "max"): string {
  const name = round.sport === "nba" ? "Hit the Number · NBA" : "Hit the Number";
  const title = `${name} #${numberRoundNumber(round.date)} · ${mode === "max" ? "Max" : "Deep Cuts"} · ${shortDate(round.date)}`;
  const bySlot = new Map(state.picks.map((p) => [p.slot, p]));
  const squares = Array.from({ length: NUMBER_PICKS }, (_, i) =>
    maxSquare(bySlot.get(i)?.value ?? 0, state.best?.picks[i]?.value ?? 0, mode),
  ).join("");
  let result: string;
  if (mode === "max") {
    result = state.percent === 100 ? "Maxed out! 💯" : `${state.percent ?? 0}% of the max`;
  } else {
    result =
      state.over === 0
        ? "As deep as it gets! 💎"
        : `${fmt(state.over ?? 0)} over the deepest (${fmt(state.best?.total ?? 0)})`;
  }
  return [title, squares, `${fmt(state.total)} ${round.short} · ${result}`, url].join("\n");
}
