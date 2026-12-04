import { cleanName, isGameCode } from "@/lib/double";
import { getDoubleGame, joinDoubleGame } from "@/lib/double-games";
import { getDb } from "@/lib/db";
import { ensurePlayerId, readPlayerId } from "@/lib/player-cookie";
import { errorResponse, fail, noDatabase, noStore, readJson } from "../shared";

/** The game as this browser sees it: { game }. The open inning's other pick is never included. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isGameCode(code)) return fail("That game doesn't exist.", 404);
  const db = getDb();
  if (!db) return noDatabase();
  try {
    const game = await getDoubleGame(db, code, await readPlayerId());
    if (!game) return fail("That game doesn't exist.", 404);
    return Response.json({ game }, { headers: noStore });
  } catch (e) {
    return errorResponse(e, "get");
  }
}

/** Join the game. Body: { name }. Returns { game }. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isGameCode(code)) return fail("That game doesn't exist.", 404);
  const db = getDb();
  if (!db) return noDatabase();
  const body = await readJson(request);
  const name = cleanName(body?.name);
  if (!name) return fail("Enter your name first.");
  try {
    const me = await ensurePlayerId();
    return Response.json({ game: await joinDoubleGame(db, code, me, name) }, { headers: noStore });
  } catch (e) {
    return errorResponse(e, "join");
  }
}
