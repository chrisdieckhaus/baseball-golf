import { cleanName, isGameCode } from "@/lib/double";
import { createDoubleGame, listDoubleGames, rematchDoubleGame } from "@/lib/double-games";
import { getDb } from "@/lib/db";
import { ensurePlayerId, readPlayerId } from "@/lib/player-cookie";
import { todayET } from "@/lib/round";
import { errorResponse, fail, noDatabase, noStore, readJson } from "./shared";

/** This browser's Double Play games: { games }. */
export async function GET() {
  const db = getDb();
  const me = await readPlayerId();
  if (!db || !me) return Response.json({ games: [] }, { headers: noStore });
  try {
    return Response.json({ games: await listDoubleGames(db, me) }, { headers: noStore });
  } catch (e) {
    return errorResponse(e, "list");
  }
}

/**
 * Start a game. Body: { name } for a new game with an invite link, or
 * { rematchOf: code } for a new game against the same friend. Returns { code }.
 */
export async function POST(request: Request) {
  const db = getDb();
  if (!db) return noDatabase();
  const body = await readJson(request);
  if (!body) return fail("Invalid JSON");
  try {
    const me = await ensurePlayerId();
    if (body.rematchOf !== undefined) {
      if (!isGameCode(body.rematchOf)) return fail("That game doesn't exist.", 404);
      return Response.json({ code: await rematchDoubleGame(db, body.rematchOf, me, todayET()) }, { headers: noStore });
    }
    const name = cleanName(body.name);
    if (!name) return fail("Enter your name first.");
    return Response.json({ code: await createDoubleGame(db, me, name, todayET()) }, { headers: noStore });
  } catch (e) {
    return errorResponse(e, "create");
  }
}
