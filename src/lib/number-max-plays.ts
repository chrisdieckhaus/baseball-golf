// Saved bonus-round plays ("Max it out" and "Deep Cuts"), one row per player
// per daily round in each, keyed by the same anonymous bg_player cookie as the
// main round.
import { deepBucket, MAX_BUCKETS, maxBucket, type BonusMode } from "./number-max";
import { percentBeaten, type Queryable } from "./plays";
import { table, type Sport } from "./sport";

export interface MaxPlay {
  ids: string[];
  slots: number[];
  total: number;
  done: boolean;
  /** Max: percent of the best. Deep Cuts: how far over the lowest possible. */
  percent: number | null;
}

export interface MaxStats {
  others: number;
  worse: number;
  tied: number;
  percentBeaten: number | null;
  finishers: number;
  /** Max: average percent of the max. Deep Cuts: average amount over the deepest. */
  average: number | null;
  /** Share who matched the best three. */
  perfectPercent: number;
  /** Players per bucket (see maxBucket / deepBucket). */
  distribution: number[];
}

const playsTable = (sport: Sport, mode: BonusMode) => table(sport, mode === "max" ? "number_max_plays" : "number_deep_plays");

function toPlay(r: Record<string, unknown>): MaxPlay {
  return {
    ids: (r.pick_ids as string[]) ?? [],
    slots: ((r.pick_slots as number[] | null) ?? []).map(Number),
    total: Number(r.total),
    done: Boolean(r.done),
    percent: r.percent === null || r.percent === undefined ? null : Number(r.percent),
  };
}

export async function getMaxPlay(
  db: Queryable,
  playerId: string,
  roundDate: string,
  sport: Sport,
  mode: BonusMode = "max",
): Promise<MaxPlay | null> {
  const { rows } = await db.query(
    `SELECT pick_ids, pick_slots, total, done, percent FROM ${playsTable(sport, mode)}
      WHERE player_id = $1 AND round_date = $2`,
    [playerId, roundDate],
  );
  return rows[0] ? toPlay(rows[0]) : null;
}

/** Save the picks. Picks only grow and a finished bonus round doesn't change (the WHERE guards both). */
export async function recordMaxPicks(
  db: Queryable,
  args: { playerId: string; roundDate: string; play: MaxPlay; isLive: boolean },
  sport: Sport,
  mode: BonusMode = "max",
): Promise<MaxPlay> {
  const { playerId, roundDate, play, isLive } = args;
  const t = playsTable(sport, mode);
  await db.query(`INSERT INTO players (id) VALUES ($1) ON CONFLICT DO NOTHING`, [playerId]);
  await db.query(
    `INSERT INTO ${t} (player_id, round_date, pick_ids, pick_slots, total, done, percent, is_live, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $6 THEN now() END)
     ON CONFLICT (player_id, round_date) DO UPDATE SET
       pick_ids = EXCLUDED.pick_ids, pick_slots = EXCLUDED.pick_slots, total = EXCLUDED.total,
       done = EXCLUDED.done, percent = EXCLUDED.percent,
       completed_at = COALESCE(${t}.completed_at, EXCLUDED.completed_at)
     WHERE NOT ${t}.done AND cardinality(EXCLUDED.pick_ids) > cardinality(${t}.pick_ids)`,
    [playerId, roundDate, play.ids, play.slots, play.total, play.done, play.percent, isLive],
  );
  return (await getMaxPlay(db, playerId, roundDate, sport, mode))!;
}

/**
 * How a finished bonus round compares with everyone who has finished it.
 * Max: a bigger total is better. Deep Cuts: a smaller one is.
 */
export async function getMaxStats(
  db: Queryable,
  roundDate: string,
  playerId: string,
  mine: { total: number },
  sport: Sport,
  mode: BonusMode = "max",
): Promise<MaxStats> {
  const { rows } = await db.query<{ total: string; percent: number; n: string; mine: string }>(
    `SELECT total, percent, count(*) AS n, count(*) FILTER (WHERE player_id = $2) AS mine
       FROM ${playsTable(sport, mode)} WHERE round_date = $1 AND done GROUP BY total, percent`,
    [roundDate, playerId],
  );
  const distribution = Array(MAX_BUCKETS).fill(0);
  let others = 0;
  let worse = 0;
  let tied = 0;
  let finishers = 0;
  let perfect = 0;
  let sum = 0;
  for (const r of rows) {
    const n = Number(r.n);
    const notMe = n - Number(r.mine);
    const total = Number(r.total);
    const score = Number(r.percent);
    finishers += n;
    sum += score * n;
    if (mode === "max" ? score >= 100 : score === 0) perfect += n;
    distribution[mode === "max" ? maxBucket(score) : deepBucket(score)] += n;
    others += notMe;
    if (mode === "max" ? total < mine.total : total > mine.total) worse += notMe;
    if (total === mine.total) tied += notMe;
  }
  return {
    others,
    worse,
    tied,
    percentBeaten: percentBeaten(worse, others),
    finishers,
    average: finishers ? Math.round(sum / finishers) : null,
    perfectPercent: finishers ? Math.round((perfect / finishers) * 100) : 0,
    distribution,
  };
}
