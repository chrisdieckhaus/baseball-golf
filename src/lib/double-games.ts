// Double Play's games and picks in Postgres (tables in scripts/migrate.mjs).
//
// Every change to a game runs in one transaction that locks the game's row, so
// two picks landing at the same moment can't both resolve the inning. A pick is
// never sent to the other player until both picks for its inning are in.
import "server-only";
import { randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  codeFromBytes,
  DOUBLE_MAX_INNINGS,
  resolveInning,
  type DoubleGameSummary,
  type DoubleGameView,
  type DoubleInning,
  type DoubleSeat,
  type DoubleStatus,
} from "./double";
import { categoryLabel, dailyCategory, fitsCategory, isCategory, playerName } from "./double-category";
import type { SlotRule } from "./number";

interface GameRow {
  code: string;
  category: SlotRule;
  host_id: string;
  host_name: string;
  guest_id: string | null;
  guest_name: string | null;
  status: DoubleStatus;
  inning: number;
}

interface PickRow {
  inning: number;
  player_id: string;
  pick_id: string;
  pick_name: string;
}

/** A refusal the player should see, e.g. "He's already been named." */
export class DoubleError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

async function inTransaction<T>(db: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const ensurePlayer = (c: PoolClient | Pool, id: string) =>
  c.query(`INSERT INTO players (id) VALUES ($1) ON CONFLICT DO NOTHING`, [id]);

function seatOf(game: GameRow, me: string | null): DoubleSeat | null {
  if (!me) return null;
  if (game.host_id === me) return "host";
  if (game.guest_id === me) return "guest";
  return null;
}

/** The game as `me` sees it. */
export function buildView(game: GameRow, picks: PickRow[], me: string | null): DoubleGameView {
  const seat = seatOf(game, me);
  const byInning = new Map<number, { host?: PickRow; guest?: PickRow }>();
  for (const p of picks) {
    const slot = byInning.get(p.inning) ?? {};
    if (p.player_id === game.host_id) slot.host = p;
    else if (p.player_id === game.guest_id) slot.guest = p;
    byInning.set(p.inning, slot);
  }
  const innings: DoubleInning[] = [];
  for (const [inning, s] of [...byInning].sort((a, b) => a[0] - b[0])) {
    if (s.host && s.guest) {
      innings.push({
        inning,
        host: { id: s.host.pick_id, name: s.host.pick_name },
        guest: { id: s.guest.pick_id, name: s.guest.pick_name },
      });
    }
  }
  let current: DoubleGameView["current"] = null;
  if (game.status === "active") {
    const open = byInning.get(game.inning) ?? {};
    const mineRow = seat === "host" ? open.host : seat === "guest" ? open.guest : undefined;
    current = {
      hostLocked: Boolean(open.host),
      guestLocked: Boolean(open.guest),
      mine: mineRow ? { id: mineRow.pick_id, name: mineRow.pick_name } : null,
    };
  }
  return {
    code: game.code,
    category: { ...game.category, label: categoryLabel(game.category) },
    status: game.status,
    inning: game.inning,
    maxInnings: DOUBLE_MAX_INNINGS,
    hostName: game.host_name,
    guestName: game.guest_name,
    seat,
    innings,
    current,
  };
}

async function loadGame(c: PoolClient | Pool, code: string, lock = false): Promise<GameRow | null> {
  const { rows } = await c.query<GameRow>(
    `SELECT code, category, host_id, host_name, guest_id, guest_name, status, inning
       FROM double_games WHERE code = $1 ${lock ? "FOR UPDATE" : ""}`,
    [code],
  );
  return rows[0] ?? null;
}

async function loadPicks(c: PoolClient | Pool, code: string): Promise<PickRow[]> {
  const { rows } = await c.query<PickRow>(
    `SELECT inning, player_id, pick_id, pick_name FROM double_picks WHERE game_code = $1 ORDER BY inning`,
    [code],
  );
  return rows;
}

/** A game as `me` sees it, or null if there's no such game. */
export async function getDoubleGame(db: Pool, code: string, me: string | null): Promise<DoubleGameView | null> {
  const game = await loadGame(db, code);
  if (!game) return null;
  return buildView(game, await loadPicks(db, code), me);
}

/** The game's inning-1 category, for the autocomplete. */
export async function getDoubleCategory(db: Pool, code: string): Promise<SlotRule | null> {
  return (await loadGame(db, code))?.category ?? null;
}

async function insertGame(
  db: Pool,
  fields: { categoryDate: string; hostId: string; hostName: string; guestId?: string; guestName?: string },
): Promise<string> {
  const category = dailyCategory(fields.categoryDate);
  const status: DoubleStatus = fields.guestId ? "active" : "waiting";
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = codeFromBytes(randomBytes(8));
    const { rowCount } = await db.query(
      `INSERT INTO double_games (code, category, category_date, host_id, host_name, guest_id, guest_name, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (code) DO NOTHING`,
      [
        code,
        JSON.stringify(category),
        fields.categoryDate,
        fields.hostId,
        fields.hostName,
        fields.guestId ?? null,
        fields.guestName ?? null,
        status,
      ],
    );
    if (rowCount) return code;
  }
  throw new Error("Couldn't find a free game code");
}

/** Start a game with today's category. Returns its code. */
export async function createDoubleGame(db: Pool, hostId: string, hostName: string, today: string): Promise<string> {
  await ensurePlayer(db, hostId);
  return insertGame(db, { categoryDate: today, hostId, hostName });
}

/**
 * A new game against the same opponent, ready to play (no invite needed). Only
 * someone who played the finished game can start one. The caller hosts it.
 */
export async function rematchDoubleGame(db: Pool, code: string, me: string, today: string): Promise<string> {
  const game = await loadGame(db, code);
  if (!game) throw new DoubleError("That game doesn't exist.", 404);
  const seat = seatOf(game, me);
  if (!seat) throw new DoubleError("Only the two players can start a rematch.", 403);
  if (game.status !== "matched" && game.status !== "no_match") throw new DoubleError("That game isn't over yet.");
  if (!game.guest_id || !game.guest_name) throw new DoubleError("That game never had a second player.");
  const [hostId, hostName, guestId, guestName] =
    seat === "host"
      ? [game.host_id, game.host_name, game.guest_id, game.guest_name]
      : [game.guest_id, game.guest_name, game.host_id, game.host_name];
  return insertGame(db, { categoryDate: today, hostId, hostName, guestId, guestName });
}

/** Take the open seat. Joining a game you're already in is a no-op. */
export async function joinDoubleGame(db: Pool, code: string, me: string, name: string): Promise<DoubleGameView> {
  return inTransaction(db, async (c) => {
    await ensurePlayer(c, me);
    const game = await loadGame(c, code, true);
    if (!game) throw new DoubleError("That game doesn't exist.", 404);
    if (!seatOf(game, me)) {
      if (game.guest_id) throw new DoubleError("This game already has two players.", 409);
      await c.query(
        `UPDATE double_games SET guest_id = $2, guest_name = $3, status = 'active', updated_at = now() WHERE code = $1`,
        [code, me, name],
      );
      game.guest_id = me;
      game.guest_name = name;
      game.status = "active";
    }
    return buildView(game, await loadPicks(c, code), me);
  });
}

/** Lock in `me`'s pick for the open inning. Resolves the inning if it's the second pick. */
export async function pickDouble(db: Pool, code: string, me: string, pickId: string): Promise<DoubleGameView> {
  const name = playerName(pickId);
  if (!name) throw new DoubleError("Pick a player from the list.");
  return inTransaction(db, async (c) => {
    const game = await loadGame(c, code, true);
    if (!game) throw new DoubleError("That game doesn't exist.", 404);
    const seat = seatOf(game, me);
    if (!seat) throw new DoubleError("You're not in this game.", 403);
    if (game.status === "waiting") throw new DoubleError("Your friend hasn't joined yet.");
    if (game.status !== "active") throw new DoubleError("This game is over.");
    if (!isCategory(game.category)) throw new Error(`Game ${code} has an unknown category`);

    const picks = await loadPicks(c, code);
    if (picks.some((p) => p.inning === game.inning && p.player_id === me)) {
      throw new DoubleError("You've already locked in this inning.", 409);
    }
    if (picks.some((p) => p.inning < game.inning && p.pick_id === pickId)) {
      throw new DoubleError(`${name} has already been named in this game.`);
    }
    if (game.inning === 1 && !fitsCategory(pickId, game.category)) {
      throw new DoubleError(`${name} doesn't fit today's category: ${categoryLabel(game.category)}.`);
    }

    await c.query(
      `INSERT INTO double_picks (game_code, inning, player_id, pick_id, pick_name) VALUES ($1, $2, $3, $4, $5)`,
      [code, game.inning, me, pickId, name],
    );
    const mine: PickRow = { inning: game.inning, player_id: me, pick_id: pickId, pick_name: name };
    picks.push(mine);

    const other = picks.find((p) => p.inning === game.inning && p.player_id !== me);
    if (other) {
      const hostPick = seat === "host" ? pickId : other.pick_id;
      const guestPick = seat === "host" ? other.pick_id : pickId;
      const next = resolveInning(game.inning, hostPick, guestPick);
      await c.query(
        `UPDATE double_games
            SET status = $2, inning = $3, updated_at = now(),
                finished_at = CASE WHEN $2 IN ('matched', 'no_match') THEN now() END
          WHERE code = $1`,
        [code, next.status, next.inning],
      );
      game.status = next.status;
      game.inning = next.inning;
    } else {
      await c.query(`UPDATE double_games SET updated_at = now() WHERE code = $1`, [code]);
    }
    return buildView(game, picks, me);
  });
}

/** `me`'s recent games, ones waiting on `me` first. */
export async function listDoubleGames(db: Pool, me: string): Promise<DoubleGameSummary[]> {
  const { rows } = await db.query<
    GameRow & { updated_at: Date; picked: boolean }
  >(
    `SELECT g.code, g.category, g.host_id, g.host_name, g.guest_id, g.guest_name, g.status, g.inning, g.updated_at,
            EXISTS (SELECT 1 FROM double_picks p
                     WHERE p.game_code = g.code AND p.inning = g.inning AND p.player_id = $1) AS picked
       FROM double_games g
      WHERE g.host_id = $1 OR g.guest_id = $1
      ORDER BY g.updated_at DESC
      LIMIT 30`,
    [me],
  );
  const out = rows.map((g) => ({
    code: g.code,
    opponent: g.host_id === me ? g.guest_name : g.host_name,
    categoryLabel: categoryLabel(g.category),
    status: g.status,
    inning: g.inning,
    yourTurn: g.status === "active" && !g.picked,
    updatedAt: g.updated_at.toISOString(),
  }));
  // Stable: your turn first, then everything else, newest first.
  return [...out.filter((g) => g.yourTurn), ...out.filter((g) => !g.yourTurn)];
}
