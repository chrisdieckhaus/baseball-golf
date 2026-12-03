import { isGameCode } from "@/lib/double";
import { pickDouble } from "@/lib/double-games";
import { getDb } from "@/lib/db";
import { readPlayerId } from "@/lib/player-cookie";
import { errorResponse, fail, noDatabase, noStore, readJson } from "../../shared";

/** Lock in a pick for the open inning. Body: { playerId }. Returns { game }. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isGameCode(code)) return fail("That game doesn't exist.", 404);
  const db = getDb();
  if (!db) return noDatabase();
  const me = await readPlayerId();
  if (!me) return fail("You're not in this game.", 403);
  const body = await readJson(request);
  if (typeof body?.playerId !== "string") return fail("Pick a player from the list.");
  try {
    return Response.json({ game: await pickDouble(db, code, me, body.playerId) }, { headers: noStore });
  } catch (e) {
    return errorResponse(e, "pick");
  }
}
