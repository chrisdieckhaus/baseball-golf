"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import ShareButton from "@/components/ShareButton";
import {
  BUDGET,
  bestPlay,
  finalScore,
  lettersCost,
  LONG_WORD,
  makeStall,
  MIN_WORD_LENGTH,
  TILE_POINTS,
  tilemartNumber,
  tilemartShareText,
  wordBreakdown,
  type BestPlay,
} from "@/lib/tilemart";
import styles from "@/app/tilemart/tilemart.module.css";

interface Saved {
  word: string;
  done: boolean;
}

const MAX_WORD = 15;
const fresh = (): Saved => ({ word: "", done: false });
// v2: one step (spell straight from the stall). v1 saves had a separate shopping step.
const storageKey = (date: string) => `tilemart:v2:${date}`;

function load(date: string): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey(date)) ?? "null");
    if (s && typeof s.word === "string" && typeof s.done === "boolean") return s;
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
const lettersOf = (w: string) => [...new Set(w)].sort();

/** "Buys G I J N for 12 · 17 letter points × 2 for 7+ letters + 3 unspent = 37" */
function scoreMath(word: string): string {
  const { letters, doubled } = wordBreakdown(word);
  const cost = lettersCost(word);
  const pts = doubled ? `${letters} letter points × 2 for ${LONG_WORD}+ letters` : `${letters} letter points`;
  return `Buys ${up(lettersOf(word).join(" "))} for ${cost} · ${pts} + ${BUDGET - cost} unspent = ${finalScore(word)}`;
}

export default function TilemartGame({ today }: { today: string }) {
  // A practice stall has a random seed and isn't saved.
  const [practice, setPractice] = useState<string | null>(null);
  const seed = practice ?? today;
  const stall = useMemo(() => makeStall(seed), [seed]);
  const [state, setState] = useState<Saved>(fresh);
  const [loaded, setLoaded] = useState(false);
  const [words, setWords] = useState<{ common: string[]; valid: Set<string> } | null>(null);
  const [wordsError, setWordsError] = useState(false);
  const [msg, setMsg] = useState("");
  const [order, setOrder] = useState<string[] | null>(null);

  useEffect(() => {
    loadWords().then(setWords, () => setWordsError(true));
  }, []);

  // Restore today's progress (after mount, so the server and browser render the same thing).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring from localStorage after hydration
    setState(practice ? fresh() : load(today));
    setLoaded(true);
    setMsg("");
    setOrder(null);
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

  const { word, done } = state;
  const used = useMemo(() => new Set(word), [word]);
  const left = BUDGET - lettersCost(used);
  const isWord = !!words && word.length >= MIN_WORD_LENGTH && words.valid.has(word);
  const total = isWord ? finalScore(word) : 0;

  const best = useMemo<BestPlay | null>(
    () => (done && words ? bestPlay(stall, words.common) : null),
    [done, words, stall],
  );

  const addLetter = useCallback(
    (letter: string) => {
      if (done || !stall.includes(letter) || word.length >= MAX_WORD) return;
      if (!used.has(letter) && TILE_POINTS[letter] > left) {
        setMsg(`The ${up(letter)} costs ${TILE_POINTS[letter]}, and you have ${left} left.`);
        return;
      }
      update({ ...state, word: word + letter });
      setMsg("");
    },
    [done, stall, word, used, left, state, update],
  );

  const removeAt = useCallback(
    (i: number) => {
      if (done || i < 0) return;
      update({ ...state, word: word.slice(0, i) + word.slice(i + 1) });
      setMsg("");
    },
    [done, word, state, update],
  );

  const submit = useCallback(() => {
    if (isWord) update({ ...state, done: true });
  }, [isWord, state, update]);

  // Typing: stall letters, Backspace, and Enter to submit.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (/^[a-z]$/.test(k)) {
        if (stall.includes(k)) addLetter(k);
        else setMsg(`There's no ${up(k)} in today's stall.`);
        e.preventDefault();
      } else if (k === "backspace") {
        removeAt(word.length - 1);
        e.preventDefault();
      } else if (k === "enter" && !(e.target instanceof HTMLButtonElement)) {
        submit();
        e.preventDefault();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, stall, word, addLetter, removeAt, submit]);

  // Shuffling only changes the order the tiles are shown in.
  const rack = order ? [...stall].sort((a, b) => order.indexOf(a) - order.indexOf(b)) : stall;
  function shuffle() {
    const next = [...rack];
    do {
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
    } while (next.join("") === rack.join(""));
    setOrder(next);
  }

  const status = !word
    ? ""
    : word.length < MIN_WORD_LENGTH
      ? "Too short"
      : !words
        ? ""
        : isWord
          ? `${total} pts`
          : "Not a word";

  return (
    <div className={styles.root}>
      <div className={styles.awning} aria-hidden="true" />
      <div className={styles.scallop} aria-hidden="true" />
      <main className={styles.main}>
        <header className={styles.header}>
          <h1 className={styles.title}>Tilemart</h1>
          <span className={styles.meta}>
            {practice
              ? "Practice stall"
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
            <small>points left, added to your score</small>
          </div>
        </div>

        <section className={styles.counter} aria-label="Stall">
          {loaded && (
            <div className={styles.tiles}>
              {rack.map((l) => {
                const bought = used.has(l);
                const cant = !done && !bought && TILE_POINTS[l] > left;
                return (
                  <button
                    key={l}
                    type="button"
                    className={`${styles.tile} ${bought ? styles.inBasket : ""} ${cant ? styles.cant : ""}`}
                    onClick={() => addLetter(l)}
                    disabled={done}
                    aria-label={`${up(l)}, ${TILE_POINTS[l]} points${bought ? ", in your word" : ""}`}
                  >
                    {up(l)}
                    <span className={styles.points}>{TILE_POINTS[l]}</span>
                  </button>
                );
              })}
            </div>
          )}
          {!done && (
            <div className={styles.row}>
              <button type="button" className={`${styles.btn} ${styles.ghost}`} onClick={shuffle}>
                Shuffle
              </button>
            </div>
          )}
        </section>

        <section aria-label="Your word">
          <div className={styles.wordBox}>
            <div className={styles.wordTiles}>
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
                <span className={styles.empty}>{done ? "No word" : "Tap tiles to spell your word"}</span>
              )}
            </div>
            {status && <span className={`${styles.status} ${isWord ? styles.ok : styles.bad}`}>{status}</span>}
          </div>
          {!done && (
            <>
              <p className={styles.math}>
                {isWord
                  ? scoreMath(word)
                  : `Each letter in your word is bought once, at its point value. ${LONG_WORD}+ letter words score double.`}
              </p>
              <div className={styles.row}>
                <button type="button" className={styles.btn} onClick={submit} disabled={!isWord}>
                  Submit word
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.ghost}`}
                  onClick={() => removeAt(word.length - 1)}
                  disabled={!word}
                >
                  Delete
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.ghost}`}
                  onClick={() => update({ word: "", done: true })}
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

        {done && (
          <section className={styles.result} aria-live="polite">
            {!best ? (
              <p>{wordsError ? "The word list didn't load. Reload the page to try again." : "Checking the best words…"}</p>
            ) : (
              <>
                <h2>
                  {total >= best.total
                    ? `${total} points. That's the best possible!`
                    : `${total} point${total === 1 ? "" : "s"} out of a possible ${best.total}`}
                </h2>
                <p>{isWord ? `${up(word)}: ${scoreMath(word)}.` : "No word, so no points."}</p>
                {total < best.total && (
                  <p>
                    <b>Best possible:</b> {up(best.word)}: {scoreMath(best.word)}.
                  </p>
                )}
                <ShareButton
                  className={`${styles.btn} ${styles.share}`}
                  label="Share result"
                  getText={() =>
                    tilemartShareText({
                      date: practice ? null : today,
                      score: total,
                      best: best.total,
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
            {practice ? "Another practice stall" : "Practice stall"}
          </button>
        </div>

        <p className={styles.how}>
          <b>How to play.</b> Spell <b>one word</b> of {MIN_WORD_LENGTH}+ letters from today&apos;s stall, using each
          letter as often as you like. Every letter in your word is bought once at its Scrabble value, and you have{" "}
          {BUDGET} points to spend. Your score is the word&apos;s Scrabble points, <b>doubled for words of {LONG_WORD}+
          letters</b> (like a Scrabble bingo), plus <b>every point you didn&apos;t spend</b>. Tap or type letters; tap a
          letter in your word to take it back. A new stall opens at midnight Eastern.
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
