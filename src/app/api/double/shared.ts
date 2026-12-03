// Small helpers shared by the Double Play API routes.
import { DoubleError } from "@/lib/double-games";

export const noStore = { "Cache-Control": "private, no-store" };

export const fail = (error: string, status = 400) => Response.json({ error }, { status, headers: noStore });

export const noDatabase = () => fail("Double Play needs the database, and it isn't set up here.", 503);

/** Turns a thrown error into a response: the message for refusals, a generic one otherwise. */
export function errorResponse(e: unknown, where: string): Response {
  if (e instanceof DoubleError) return fail(e.message, e.status);
  console.error(`[api/double] ${where} failed`, e);
  return fail("Something went wrong. Try again.", 500);
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
