"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DOUBLE_MAX_INNINGS, NAME_MAX, type DoubleGameSummary } from "@/lib/double";
import styles from "./Double.module.css";

export const NAME_KEY = "double:name";

/** The name this browser used last time, if any. */
export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Private mode: they'll type it again next time.
  }
}

function statusText(g: DoubleGameSummary): string {
  switch (g.status) {
    case "waiting":
      return "Waiting for a friend to join";
    case "matched":
      return `Matched in ${g.inning}`;
    case "no_match":
      return "No match";
    default:
      return g.yourTurn ? `Inning ${g.inning}: your pick` : `Inning ${g.inning}: waiting on them`;
  }
}

/** /double: today's category, starting a game, and this browser's games. */
export default function DoubleLobby({ categoryLabel }: { categoryLabel: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [games, setGames] = useState<DoubleGameSummary[] | null>(null);

  useEffect(() => {
    // localStorage is only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(savedName());
    fetch("/api/double")
      .then((r) => (r.ok ? r.json() : { games: [] }))
      .then((d: { games: DoubleGameSummary[] }) => setGames(d.games))
      .catch(() => setGames([]));
  }, []);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter your name first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/double", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Couldn't start a game.");
      saveName(trimmed);
      router.push(`/double/${d.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start a game.");
      setBusy(false);
    }
  }

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <p className={styles.kicker}>Today&apos;s inning-1 category</p>
        <h2 className={`${styles.heading} ${styles.category}`}>{categoryLabel}</h2>
        <ul className={styles.rules}>
          <li>You and a friend each name an MLB player. Picks stay hidden until you&apos;ve both locked in.</li>
          <li>
            Name the <strong>same player</strong> in as few innings as you can. No talking it over.
          </li>
          <li>
            <strong>Only inning 1</strong> has to fit the category. After that, any player goes.
          </li>
          <li>Nobody can name a player either of you has already named.</li>
          <li>No match after {DOUBLE_MAX_INNINGS} innings and the game&apos;s over.</li>
        </ul>
        <form className={styles.row} onSubmit={start}>
          <input
            className={styles.input}
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            aria-label="Your name"
            autoComplete="nickname"
          />
          <button className={styles.button} disabled={busy}>
            {busy ? "Starting…" : "Start a game"}
          </button>
        </form>
        {error && <p className={styles.error}>{error}</p>}
        <p className={styles.muted}>You&apos;ll get a link to send your friend. Play at your own pace; the game waits for both of you.</p>
      </section>

      {games && games.length > 0 && (
        <section className={styles.card}>
          <p className={styles.kicker}>Your games</p>
          <ul className={styles.games}>
            {games.map((g) => (
              <li key={g.code}>
                <Link href={`/double/${g.code}`} className={styles.gameLink}>
                  <span>
                    <span className={styles.gameName}>{g.opponent ? `vs. ${g.opponent}` : "Invite not accepted yet"}</span>
                    <span className={styles.gameMeta}>
                      {g.categoryLabel} · {statusText(g)}
                    </span>
                  </span>
                  <span className={`${styles.badge} ${g.yourTurn ? styles.badgeTurn : ""}`}>
                    {g.yourTurn ? "Your turn" : g.status === "active" || g.status === "waiting" ? "Waiting" : "Done"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
