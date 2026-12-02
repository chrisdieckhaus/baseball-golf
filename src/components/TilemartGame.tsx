"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import ShareButton from "@/components/ShareButton";
import {
  BELT_SIZE,
  BUDGET,
  bestPlay,
  finalScore,
  lettersCost,
  LONG_WORD,
  makeBelt,
  MIN_WORD_LENGTH,
  TILE_POINTS,
  tilemartNumber,
  tilemartShareText,
  wordBreakdown,
} from "@/lib/tilemart";
import styles from "@/app/tilemart/tilemart.module.css";

interface Saved {
  /** How many tiles have gone by. */
  pos: number;
  /** Letters bought, in the order they came. */
  bought: string[];
  word: string;
  done: boolean;
}

const MAX_WORD = 15;
const fresh = (): Saved => ({ pos: 0, bought: [], word: "", done: false });
// v3: the conveyor belt. Older saves (v1, v2) were for earlier versions of the game.
const storageKey = (date: string) => `tilemart:v3:${date}`;

function load(date: string): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey(date)) ?? "null");
    if (
      s &&
      typeof s.pos === "number" &&
      Array.isArray(s.bought) &&
      typeof s.word === "string" &&
      typeof s.done === "boolean"
    ) {
      return s;
    }
  } catch {
    // Storage off or unreadable: start fresh.
  }
  return fresh();
}

/** The word lists, fetched once per page. */
let wordsPromise: Promise<{ common: string[]; valid: Set<string> }> | null = null;
function loadWords() {
  wordsPromise ??= Promise.all(
    ["/tilemart/common.txt", "/tilemart/words.txt"].map((f) =>
      fetch(f).then((r) => {
        if (!r.ok) throw new Error(f);
        return r.text();
      }),
    ),
  ).then(([c, w]) => {
    const common = c.split("\n").filter(Boolean);
    return { common, valid: new Set([...common, ...w.split("\n").filter(Boolean)]) };
  });
  wordsPromise.catch(() => {
    wordsPromise = null;
  });
  return wordsPromise;
}

const up = (s: string) => s.toUpperCase();

/** "17 letter points × 2 for 7+ letters + 3 unspent = 37" */
function scoreMath(word: string, spent: number): string {
  const { letters, doubled } = wordBreakdown(word);
  const pts = doubled ? `${letters} letter points × 2 for ${LONG_WORD}+ letters` : `${letters} letter points`;
  return `${pts} + ${BUDGET - spent} unspent = ${finalScore(word, spent)}`;
}

export default function TilemartGame({ today }: { today: string }) {
  // A practice belt has a random seed and isn't saved.
  const [practice, setPractice] = useState<string | null>(null);
  const belt = useMemo(() => makeBelt(practice ?? today), [practice, today]);
  const [state, setState] = useState<Saved>(fresh);
  const [loaded, setLoaded] = useState(false);
  const [words, setWords] = useState<{ common: string[]; valid: Set<string> } | null>(null);
  const [wordsError, setWordsError] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    loadWords().then(setWords, () => setWordsError(true));
  }, []);

  // Restore today's progress (after mount, so the server and browser render the same thing).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring from localStorage after hydration
    setState(practice ? fresh() : load(today));
    setLoaded(true);
    setMsg("");
  }, [practice, today]);

  const update = useCallback(
    (next: Saved) => {
      setState(next);
      if (!practice) {
        try {
          localStorage.setItem(storageKey(today), JSON.stringify(next));
        } catch {
          // Storage off: the round still works, it just won't survive a reload.
        }
      }
    },
    [practice, today],
  );

  const { pos, bought, word, done } = state;
  const spent = lettersCost(bought);
  const left = BUDGET - spent;
  // The belt stops at the end, or as soon as you're out of points.
  const shopping = loaded && !done && pos < BELT_SIZE && left > 0;
  const current = shopping ? belt[pos] : null;
  const owned = useMemo(() => new Set(bought), [bought]);
  const isWord = !!words && word.length >= MIN_WORD_LENGTH && words.valid.has(word);
  const total = isWord ? finalScore(word, spent) : 0;

  const best = useMemo(() => {
    if (!done || !words) return null;
    return { mine: bestPlay(bought, words.common, spent), all: bestPlay(belt, words.common) };
  }, [done, words, bought, spent, belt]);

  const buy = useCallback(() => {
    if (!current || TILE_POINTS[current] > left) return;
    update({ ...state, pos: pos + 1, bought: [...bought, current] });
  }, [current, left, state, pos, bought, update]);

  const pass = useCallback(() => {
    if (!current) return;
    update({ ...state, pos: pos + 1 });
  }, [current, state, pos, update]);

  const addLetter = useCallback(
    (letter: string) => {
      if (shopping || done || word.length >= MAX_WORD) return;
      if (!owned.has(letter)) {
        setMsg(`You didn't buy ${up(letter)}.`);
        return;
      }
      update({ ...state, word: word + letter });
      setMsg("");
    },
    [shopping, done, word, owned, state, update],
  );

  const removeAt = useCallback(
    (i: number) => {
      if (shopping || done || i < 0) return;
      update({ ...state, word: word.slice(0, i) + word.slice(i + 1) });
      setMsg("");
    },
    [shopping, done, word, state, update],
  );

  const submit = useCallback(() => {
    if (isWord) update({ ...state, done: true });
  }, [isWord, state, update]);

  // Keys: B / P (or ↑ / →) on the belt; letters, Backspace and Enter when spelling.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (shopping) {
        if (k === "b" || k === "arrowup") buy();
        else if (k === "p" || k === "arrowright") pass();
        else return;
        e.preventDefault();
        return;
      }
      if (/^[a-z]$/.test(k)) addLetter(k);
      else if (k === "backspace") removeAt(word.length - 1);
      else if (k === "enter" && !(e.target instanceof HTMLButtonElement)) submit();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, shopping, word, buy, pass, addLetter, removeAt, submit]);

  const slot = (l: string, key: number) => (
    <span key={key} className={`${styles.slot} ${owned.has(l) ? styles.got : styles.gone}`} aria-hidden="true">
      {up(l)}
      <i>{TILE_POINTS[l]}</i>
    </span>
  );

  // Shown under the word box for a word that doesn't count (yet).
  const status = !word || isWord ? "" : word.length < MIN_WORD_LENGTH ? "Too short" : !words ? "" : "Not a word";

  return (
    <div className={styles.root}>
      <div className={styles.awning} aria-hidden="true" />
      <div className={styles.scallop} aria-hidden="true" />
      <main className={styles.main}>
        <header className={styles.header}>
          <h1 className={styles.title}>Tilemart</h1>
          <span className={styles.meta}>
            {practice
              ? "Practice belt"
              : `#${tilemartNumber(today)} · ${new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                })}`}
          </span>
        </header>

        <div className={styles.bar}>
          <div className={styles.coins}>
            <span className={styles.coin} aria-hidden="true" />
            <span>{left}</span>
            <small>{shopping || !loaded ? "points to spend" : "unspent, added to your score"}</small>
          </div>
          {loaded && (
            <span className={styles.count}>
              {shopping ? `Tile ${pos + 1} of ${BELT_SIZE} · ${BELT_SIZE - pos - 1} more coming` : "The belt has stopped"}
            </span>
          )}
        </div>

        <section className={styles.counter} aria-label="Conveyor belt">
          <div className={styles.belt}>
            {loaded && (
              <div className={`${styles.track} ${shopping ? "" : styles.stopped}`}>
                {shopping && current ? (
                  <>
                    {belt.slice(Math.max(0, pos - 2), pos).map((l, i) => slot(l, i))}
                    <span key={`now-${pos}`} className={styles.now} role="img" aria-label={`${up(current)}, costs ${TILE_POINTS[current]}`}>
                      {up(current)}
                      <i>{TILE_POINTS[current]}</i>
                    </span>
                    {belt.slice(pos + 1, pos + 4).map((_, i) => (
                      <span key={`back-${i}`} className={`${styles.slot} ${styles.back}`} aria-hidden="true" />
                    ))}
                  </>
                ) : (
                  belt.map((l, i) => slot(l, i))
                )}
              </div>
            )}
          </div>

          {shopping && current && (
            <div className={styles.row}>
              <button
                type="button"
                className={`${styles.btn} ${styles.big}`}
                onClick={buy}
                disabled={TILE_POINTS[current] > left}
              >
                {TILE_POINTS[current] > left ? `Can't afford ${up(current)}` : `Buy ${up(current)} for ${TILE_POINTS[current]}`}
              </button>
              <button type="button" className={`${styles.btn} ${styles.ghost} ${styles.big}`} onClick={pass}>
                Pass
              </button>
            </div>
          )}

          <p className={styles.label}>Your letters (use each as often as you like)</p>
          <div className={styles.tiles}>
            {bought.length ? (
              bought.map((l) => (
                <button
                  key={l}
                  type="button"
                  className={styles.tile}
                  onClick={() => addLetter(l)}
                  disabled={shopping || done}
                  aria-label={`${up(l)}, ${TILE_POINTS[l]} points`}
                >
                  {up(l)}
                  <span className={styles.points}>{TILE_POINTS[l]}</span>
                </button>
              ))
            ) : (
              <span className={styles.empty}>Nothing yet.</span>
            )}
          </div>
        </section>

        {loaded && !shopping && (
          <section aria-label="Your word">
            <div className={styles.wordBox}>
              <div className={styles.wordTiles} style={{ "--n": Math.max(word.length, 1) } as CSSProperties}>
                {word ? (
                  [...word].map((l, i) => (
                    <button
                      key={i}
                      type="button"
                      className={styles.mini}
                      onClick={() => removeAt(i)}
                      disabled={done}
                      aria-label={`Remove ${up(l)}`}
                    >
                      {up(l)}
                      <i>{TILE_POINTS[l]}</i>
                    </button>
                  ))
                ) : (
                  <span className={styles.empty}>
                    {done ? "No word" : bought.length ? "Tap your letters to spell a word" : "You didn't buy any letters."}
                  </span>
                )}
              </div>
            </div>
            {!done && (
              <>
                {/* Feedback sits below the box (fixed height) so the box never changes size. */}
                <p className={styles.math} aria-live="polite">
                  {isWord ? (
                    <>
                      <span className={`${styles.status} ${styles.ok}`}>{total} pts.</span> {scoreMath(word, spent)}
                    </>
                  ) : status ? (
                    <span className={`${styles.status} ${styles.bad}`}>{status}</span>
                  ) : (
                    `${LONG_WORD}+ letter words score double. Unspent points are added to your score.`
                  )}
                </p>
                <div className={styles.row}>
                  <button type="button" className={styles.btn} onClick={submit} disabled={!isWord}>
                    Submit word
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.ghost}`}
                    onClick={() => {
                      update({ ...state, word: "" });
                      setMsg("");
                    }}
                    disabled={!word}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.ghost}`}
                    onClick={() => update({ ...state, word: "", done: true })}
                  >
                    I&apos;m stuck
                  </button>
                </div>
                <p className={styles.msg} aria-live="polite">
                  {wordsError ? "The word list didn't load. Reload the page to try again." : msg}
                </p>
              </>
            )}
          </section>
        )}

        {done && (
          <section className={styles.result} aria-live="polite">
            {!best || !best.all ? (
              <p>{wordsError ? "The word list didn't load. Reload the page to try again." : "Checking the best words…"}</p>
            ) : (
              <>
                <h2>
                  {total >= best.all.total
                    ? `${total} points. That's the best possible!`
                    : `${total} point${total === 1 ? "" : "s"} out of a possible ${best.all.total}`}
                </h2>
                <p>{isWord ? `${up(word)}: ${scoreMath(word, spent)}.` : "No word, so no points."}</p>
                {best.mine && best.mine.total > total && (
                  <p>
                    <b>Best with your letters:</b> {up(best.mine.word)} ({scoreMath(best.mine.word, spent)}).
                  </p>
                )}
                {total < best.all.total && (
                  <p>
                    <b>If you&apos;d known the whole belt:</b> buy {up(best.all.letters.join(" "))} and spell{" "}
                    {up(best.all.word)} ({scoreMath(best.all.word, best.all.cost)}).
                  </p>
                )}
                <ShareButton
                  className={`${styles.btn} ${styles.share}`}
                  label="Share result"
                  getText={() =>
                    tilemartShareText({
                      date: practice ? null : today,
                      score: total,
                      best: best.all!.total,
                      url: `${window.location.origin}/tilemart`,
                    })
                  }
                />
              </>
            )}
          </section>
        )}

        <div className={styles.row}>
          {practice ? (
            <button type="button" className={`${styles.btn} ${styles.ghost}`} onClick={() => setPractice(null)}>
              Back to today
            </button>
          ) : null}
          <button
            type="button"
            className={`${styles.btn} ${styles.ghost}`}
            onClick={() => setPractice(Math.random().toString(36).slice(2, 10))}
          >
            {practice ? "Another practice belt" : "Practice belt"}
          </button>
        </div>

        <p className={styles.how}>
          <b>How to play.</b> {BELT_SIZE} letter tiles ride the belt one at a time. <b>Buy or pass each one</b> before
          you see the next, and there&apos;s no going back. Each tile costs its Scrabble value, and you have {BUDGET}{" "}
          points. When the belt stops, spell <b>one word</b> of {MIN_WORD_LENGTH}+ letters from what you bought, using
          each letter as often as you like. Your score is the word&apos;s Scrabble points,{" "}
          <b>doubled for {LONG_WORD}+ letters</b> (like a Scrabble bingo), plus <b>every point you didn&apos;t spend</b>.
          A new belt runs at midnight Eastern.
        </p>
        <p className={styles.credit}>
          Playtest. Word lists from SCOWL, © 2000–2016 Kevin Atkinson (
          <a href="/tilemart/SCOWL-COPYRIGHT.txt">license</a>). Best scores use common words; any listed word counts
          for you.
        </p>
      </main>
    </div>
  );
}
