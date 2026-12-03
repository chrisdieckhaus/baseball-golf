"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DOUBLE_POLL_MS,
  doubleShareText,
  NAME_MAX,
  usedPlayerIds,
  type DoubleGameView,
  type DoubleSeat,
} from "@/lib/double";
import type { PlayerIndexEntry } from "@/lib/types";
import { saveName, savedName } from "./DoubleLobby";
import PlayerSearch from "./PlayerSearch";
import ShareButton from "./ShareButton";
import styles from "./Double.module.css";

const isOver = (g: DoubleGameView) => g.status === "matched" || g.status === "no_match";

async function call(url: string, body?: unknown): Promise<DoubleGameView> {
  const r = await fetch(url, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "Something went wrong. Try again.");
  return d.game as DoubleGameView;
}

/**
 * One game of Double Play (/double/[code]). The page asks the server for news
 * every few seconds while it's open and the game isn't over.
 *
 * categoryIds: everyone who fits the inning-1 category, so the autocomplete can
 * say who doesn't before anyone locks in. The server checks it again.
 */
export default function DoubleGame({ initial, categoryIds }: { initial: DoubleGameView; categoryIds: string[] | null }) {
  const router = useRouter();
  const [game, setGame] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [flipFrom, setFlipFrom] = useState(initial.innings.length);
  const seen = useRef(initial.innings.length);

  const eligible = useMemo(() => (categoryIds ? new Set(categoryIds) : null), [categoryIds]);
  const used = useMemo(() => usedPlayerIds(game.innings), [game.innings]);

  // New innings flip in; ones already on the board when the page opened don't.
  const update = useCallback((next: DoubleGameView) => {
    setGame(next);
    if (next.innings.length > seen.current) {
      setFlipFrom(seen.current);
      seen.current = next.innings.length;
    }
  }, []);

  useEffect(() => {
    // localStorage is only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(savedName());
  }, []);

  // Poll for the other player's moves while the game is live and the tab is visible.
  useEffect(() => {
    if (isOver(game)) return;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await call(`/api/double/${game.code}`);
        if (!stopped) update(next);
      } catch {
        // A missed poll is fine; the next one catches up.
      }
    };
    const timer = setInterval(tick, DOUBLE_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [game, update]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("Enter your name first.");
    return run(async () => {
      update(await call(`/api/double/${game.code}`, { name: trimmed }));
      saveName(trimmed);
    });
  };

  const pick = (p: PlayerIndexEntry) =>
    run(async () => update(await call(`/api/double/${game.code}/pick`, { playerId: p.id })));

  const rematch = () =>
    run(async () => {
      const r = await fetch("/api/double", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rematchOf: game.code }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Couldn't start a rematch.");
      router.push(`/double/${d.code}`);
    });

  const me: DoubleSeat = game.seat ?? "host";
  const them: DoubleSeat = me === "host" ? "guest" : "host";
  const myLabel = game.seat ? "You" : game.hostName;
  const theirName = (me === "host" ? game.guestName : game.hostName) ?? "Your friend";
  const current = game.current;
  const myLock = current ? (me === "host" ? current.hostLocked : current.guestLocked) : false;
  const theirLock = current ? (them === "host" ? current.hostLocked : current.guestLocked) : false;

  const catRow = (
    <tr className={styles.note}>
      <td colSpan={3}>Inning 1 · {game.category.label}</td>
    </tr>
  );
  const openRow = (
    <tr className={`${styles.note} ${styles.open}`}>
      <td colSpan={3}>Inning 2 on · any player not yet named</td>
    </tr>
  );

  // ---- Status line under the board ----
  let status: React.ReactNode = null;
  if (game.status === "waiting") {
    status = game.seat === "host" ? "Waiting for your friend to join…" : "Join to play.";
  } else if (game.status === "active" && game.seat) {
    if (myLock && !theirLock) status = <>Locked in. Waiting on <strong>{theirName}</strong>…</>;
    else if (!myLock && theirLock) status = <><strong>{theirName}</strong> has locked in. Your pick.</>;
    else if (!myLock && game.inning === 2)
      status = <><strong>The category is done.</strong> Anyone goes from here. Use both names as clues.</>;
    else if (!myLock && game.inning > 1) status = "No match. Use both names as clues.";
    else if (!myLock) status = <>Inning 1 has to be: <strong>{game.category.label}</strong></>;
  } else if (game.status === "active") {
    status = "You're watching. Picks show once both players lock in.";
  }

  const inviteUrl = typeof window === "undefined" ? `/double/${game.code}` : `${window.location.origin}/double/${game.code}`;

  return (
    <div className={styles.stack}>
      {game.status === "waiting" && game.seat === "host" && (
        <section className={styles.card}>
          <p className={styles.kicker}>Invite a friend</p>
          <h2 className={styles.heading}>Send them this link</h2>
          <code className={styles.invite}>{inviteUrl}</code>
          <div className={styles.row}>
            <ShareButton
              className={styles.button}
              label="Share invite"
              getText={() =>
                `Play Double Play with me: we each name an MLB player until we name the same one.\n${window.location.origin}/double/${game.code}`
              }
            />
          </div>
          <p className={styles.muted}>This page updates on its own when they join.</p>
        </section>
      )}

      {game.status === "waiting" && !game.seat && (
        <section className={styles.card}>
          <p className={styles.kicker}>{game.hostName} invited you</p>
          <h2 className={styles.heading}>Name the same player in as few innings as you can</h2>
          <p className={styles.muted}>
            Each inning you both name an MLB player, hidden until you&apos;ve both locked in. Inning 1 has to be{" "}
            <strong>{game.category.label}</strong>; after that anyone goes. No repeats.
          </p>
          <form className={styles.row} onSubmit={join}>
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
              {busy ? "Joining…" : "Join game"}
            </button>
          </form>
          {error && <p className={styles.error}>{error}</p>}
        </section>
      )}

      <section className={styles.board} aria-label="Scoreboard">
        <table>
          <thead>
            <tr>
              <th className={styles.inn}>Inn</th>
              <th>{myLabel}</th>
              <th>{game.seat ? theirName : (game.guestName ?? "Guest")}</th>
            </tr>
          </thead>
          <tbody>
            {game.innings.length === 0 && !current && (
              <>
                {catRow}
                <tr className={styles.empty}>
                  <td colSpan={3}>The first pitch comes once you&apos;re both here.</td>
                </tr>
              </>
            )}
            {game.innings.map((i, idx) => {
              const mine = i[me];
              const theirs = i[them];
              const flip = idx >= flipFrom ? styles.flip : "";
              return (
                <InningRows key={i.inning} first={idx === 0} second={idx === 1} catRow={catRow} openRow={openRow}>
                  <tr className={mine.id === theirs.id ? styles.match : ""}>
                    <td className={styles.inn}>{i.inning}</td>
                    <td className={flip}>{mine.name}</td>
                    <td className={flip}>{theirs.name}</td>
                  </tr>
                </InningRows>
              );
            })}
            {current && (
              <InningRows first={game.inning === 1} second={game.inning === 2} catRow={catRow} openRow={openRow}>
                <tr>
                  <td className={styles.inn}>{game.inning}</td>
                  <td>
                    {current.mine ? (
                      <span className={styles.locked}>{current.mine.name}</span>
                    ) : myLock ? (
                      <span className={styles.locked}>Locked in</span>
                    ) : (
                      <span className={styles.waiting}>{game.seat ? "Your pick…" : "Thinking…"}</span>
                    )}
                  </td>
                  <td>
                    {theirLock ? (
                      <span className={styles.locked}>Locked in</span>
                    ) : (
                      <span className={styles.waiting}>Thinking…</span>
                    )}
                  </td>
                </tr>
              </InningRows>
            )}
          </tbody>
        </table>
      </section>

      {status && <p className={styles.status}>{status}</p>}

      {game.status === "active" && game.seat && !myLock && (
        <section className={styles.card}>
          <p className={styles.kicker}>
            Inning {game.inning} of {game.maxInnings}
          </p>
          <h2 className={styles.heading}>
            {game.inning === 1 ? (
              <>
                Name a player: <span className={styles.category}>{game.category.label}</span>
              </>
            ) : (
              "Name any player not yet named"
            )}
          </h2>
          <PlayerSearch
            key={game.inning}
            usedIds={used}
            disabled={busy}
            onSubmit={pick}
            submitLabel={busy ? "Locking…" : "Lock in"}
            usedLabel="Already named"
            blockedLabel={(p) =>
              game.inning === 1 && eligible && !eligible.has(p.id) ? "Not in today's category" : null
            }
          />
          {error && <p className={styles.error}>{error}</p>}
        </section>
      )}

      {isOver(game) && (
        <section className={`${styles.card} ${styles.result} ${game.status === "matched" ? styles.resultWin : ""}`}>
          <h2 className={styles.resultTitle}>
            {game.status === "matched" ? `Matched in ${game.innings.length}!` : "No match"}
          </h2>
          <p className={styles.muted} style={game.status === "matched" ? { color: "inherit" } : undefined}>
            {game.status === "matched"
              ? `You both said ${game.innings[game.innings.length - 1].host.name}.`
              : `${game.maxInnings} innings and never the same player.`}
          </p>
          <div className={styles.resultRow}>
            <ShareButton
              className={styles.button}
              label="Share result"
              getText={() => doubleShareText(game, `${window.location.origin}/double`)}
            />
            {game.seat && (
              <button className={`${styles.button} ${styles.buttonQuiet}`} onClick={rematch} disabled={busy}>
                Rematch
              </button>
            )}
          </div>
          {error && <p className={styles.error}>{error}</p>}
        </section>
      )}
    </div>
  );
}

/** An inning's row, with the category note above inning 1 and the "anyone goes" note above inning 2. */
function InningRows({
  first,
  second,
  catRow,
  openRow,
  children,
}: {
  first: boolean;
  second: boolean;
  catRow: React.ReactNode;
  openRow: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      {first && catRow}
      {second && openRow}
      {children}
    </>
  );
}
