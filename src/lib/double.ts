// Double Play (/double): two friends each name an MLB player every inning, at
// the same time, until they name the same one. Inning 1 has to fit the day's
// category; after that anyone goes. Nobody can name a player either of them has
// already named.
//
// This file is shared by the server and the browser: rules, the game's shape as
// the API sends it, and the share text. No data imports and no "server-only".
import type { SlotKind } from "./number";

/** A game ends with no match after this many innings: a full nine. */
export const DOUBLE_MAX_INNINGS = 9;

/** How often an open game page asks the server for news, in milliseconds. */
export const DOUBLE_POLL_MS = 4000;

export type DoubleStatus = "waiting" | "active" | "matched" | "no_match";
export type DoubleSeat = "host" | "guest";

export interface DoublePick {
  id: string;
  name: string;
}

/** A revealed inning: both picks are in. */
export interface DoubleInning {
  inning: number;
  host: DoublePick;
  guest: DoublePick;
}

/** A game as one viewer sees it. The other player's pick for an open inning is never in here. */
export interface DoubleGameView {
  code: string;
  category: { kind: SlotKind; key: string; label: string };
  status: DoubleStatus;
  /** The inning being played, or the last inning once the game is over. */
  inning: number;
  maxInnings: number;
  hostName: string;
  guestName: string | null;
  /** The viewer's seat, or null for someone who isn't in the game. */
  seat: DoubleSeat | null;
  innings: DoubleInning[];
  /** The open inning, while the game is active. */
  current: { hostLocked: boolean; guestLocked: boolean; mine: DoublePick | null } | null;
}

/** One line in "Your games". */
export interface DoubleGameSummary {
  code: string;
  opponent: string | null;
  categoryLabel: string;
  status: DoubleStatus;
  inning: number;
  yourTurn: boolean;
  updatedAt: string;
}

/** Invite codes: no 0/O, 1/I/L, so they read and type cleanly. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

export function isGameCode(s: unknown): s is string {
  return typeof s === "string" && s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c));
}

/** A code from random bytes (one byte per character). */
export function codeFromBytes(bytes: Uint8Array): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

export const NAME_MAX = 20;

/** A display name, cleaned: control characters out, spaces collapsed, trimmed. Null if nothing usable is left. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
  return name.length > 0 ? name : null;
}

/** Every player named in revealed innings, by either person. */
export function usedPlayerIds(innings: DoubleInning[]): Set<string> {
  const used = new Set<string>();
  for (const i of innings) {
    used.add(i.host.id);
    used.add(i.guest.id);
  }
  return used;
}

/** What happens once both picks for an inning are in. */
export function resolveInning(
  inning: number,
  hostPick: string,
  guestPick: string,
  maxInnings = DOUBLE_MAX_INNINGS,
): { status: DoubleStatus; inning: number } {
  if (hostPick === guestPick) return { status: "matched", inning };
  if (inning >= maxInnings) return { status: "no_match", inning };
  return { status: "active", inning: inning + 1 };
}

/** The text people share: the category and one square per inning, never the names. */
export function doubleShareText(view: Pick<DoubleGameView, "category" | "status" | "innings">, url: string): string {
  const squares = view.innings.map((i) => (i.host.id === i.guest.id ? "🟨" : "⬛")).join("");
  const result =
    view.status === "matched" ? `Matched in ${view.innings.length}` : view.status === "no_match" ? "No match" : "In progress";
  return `Double Play ⚾ ${view.category.label}\n${squares} ${result}\n${url}`;
}
