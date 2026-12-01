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
  wordScore,
  type BestPlay,
} from "@/lib/tilemart";
import styles from "@/app/tilemart/tilemart.module.css";

type Phase = "shop" | "spell" | "done";
interface Saved {
  phase: Phase;
  basket: string[];
  word: string;
}

const fresh = (): Saved => ({ phase: "shop", basket: [], word: "" });
const storageKey = (date: string) => `tilemart:${date}`;

function load(date: string): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey(date)) ?? "null");
    if (s && (s.phase === "shop" || s.phase === "spell" || s.phase === "done") && Array.isArray(s.basket)) return s;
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
  const [confirmBuy, setConfirmBuy] = useState(false);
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
    setConfirmBuy(false);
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

  const { phase, basket, word } = state;
  const spent = lettersCost(basket);
  const left = BUDGET - spent;
  const owned = useMemo(() => new Set(basket), [basket]);
  const isWord = !!words && word.length >= MIN_WORD_LENGTH && words.valid.has(word);
  const score = isWord ? wordScore(word) : 0;
  const total = isWord ? finalScore(word, spent) : 0;

  const best = useMemo<{ mine: BestPlay | null; all: BestPlay | null } | null>(() => {
    if (phase !== "done" || !words) return null;
    return { mine: bestPlay(basket, words.common, spent), all: bestPlay(stall, words.common) };
  }, [phase, words, basket, stall, spent]);

  function toggle(letter: string) {
    if (phase !== "shop") return;
    setConfirmBuy(false);
    if (owned.has(letter)) {
      update({ ...state, basket: basket.filter((l) => l !== letter) });
      setMsg("");
    } else if (TILE_POINTS[letter] <= left) {
      update({ ...state, basket: [...basket, letter].sort() });
      setMsg("");
    } else {
      setMsg(`Not enough left for the ${up(letter)}.`);
    }
  }

  function buy() {
    if (!basket.length) return;
    if (!confirmBuy) {
      setConfirmBuy(true);
      setMsg("Once you buy, your letters are locked in.");
      return;
    }
    setConfirmBuy(false);
    setMsg("");
    update({ ...state, phase: "spell" });
  }

  const addLetter = useCallback(
    (letter: string) => {
      if (phase !== "spell" || !owned.has(letter) || word.length >= 15) return;
      update({ ...state, word: word + letter });
      setMsg("");
    },
    [phase, owned, word, state, update],
  );

  const removeAt = useCallback(
    (i: number) => {
      if (phase !== "spell") return;
      update({ ...state, word: word.slice(0, i) + word.slice(i + 1) });
      setMsg("");
    },
    [phase, word, state, update],
  );

  function submit() {
    if (!isWord) return;
    update({ ...state, phase: "done" });
  }

  function giveUp() {
    update({ ...state, word: "", phase: "done" });
  }

  // Typing: letters you own, Backspace, and Enter to submit.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (phase !== "spell" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (/^[a-z]$/.test(k)) {
        if (owned.has(k)) addLetter(k);
        else setMsg(`You didn't buy ${up(k)}.`);
        e.preventDefault();
      } else if (k === "backspace") {
        if (word) removeAt(word.length - 1);
        e.preventDefault();
      } else if (k === "enter" && !(e.target instanceof HTMLButtonElement)) {
        if (isWord) update({ ...state, phase: "done" });
        e.preventDefault();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, owned, word, isWord, state, addLetter, removeAt, update]);

  const status = !word
    ? ""
    : word.length < MIN_WORD_LENGTH
      ? "Too short"
      : !words
        ? ""
        : isWord
          ? `${score} pts`
          : "Not a word";
  // "9 letter points × 2 for 7+ letters + 10 unspent = 28", for the word being spelled.
  const math = (w: string) => {
    const b = wordBreakdown(w);
    const pts = b.doubled ? `${b.letters} letter points × 2 for ${LONG_WORD}+ letters` : `${b.letters} letter points`;
    return `${pts} + ${left} unspent = ${finalScore(w, spent)}`;
  };

  const letters = phase === "shop" ? stall : basket;
  // Shuffling only changes the order the tiles are shown in.
  const rack = order ? [...letters].sort((a, b) => order.indexOf(a) - order.indexOf(b)) : letters;

  function shuffle() {
    const next = [...rack];
    if (next.length < 2) return;
    do {
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
    } while (next.join("") === rack.join(""));
    setOrder(next);
  }
  const shuffleButton = (
    <button type="button" className={`${styles.btn} ${styles.ghost}`} onClick={shuffle} disabled={rack.length < 2}>
      Shuffle
    </button>
  );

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
            <small>{phase === "shop" ? "points to spend" : "unspent, added to your score"}</small>
          </div>
          <div className={styles.steps}>
            <span className={phase === "shop" ? styles.on : ""}>1 Shop</span>
            <span className={phase !== "shop" ? styles.on : ""}>2 Spell</span>
          </div>
        </div>

        <section className={styles.counter} aria-label={phase === "shop" ? "Stall" : "Your letters"}>
          {loaded && (
            <div className={styles.tiles}>
              {rack.map((l) => {
                const inBasket = phase === "shop" && owned.has(l);
                const cant = phase === "shop" && !inBasket && TILE_POINTS[l] > left;
                return (
                  <button
                    key={l}
                    type="button"
                    className={`${styles.tile} ${inBasket ? styles.inBasket : ""} ${cant ? styles.cant : ""}`}
                    onClick={() => (phase === "shop" ? toggle(l) : addLetter(l))}
                    disabled={phase === "done"}
                    aria-pressed={phase === "shop" ? inBasket : undefined}
                    aria-label={`${up(l)}, ${TILE_POINTS[l]} points`}
                  >
                    {up(l)}
                    <span className={styles.points}>{TILE_POINTS[l]}</span>
                  </button>
                );
              })}
            </div>
          )}
          {phase === "shop" && (
            <div className={styles.row}>
              <button type="button" className={styles.btn} onClick={buy} disabled={!basket.length}>
                {confirmBuy
                  ? "Tap again to lock it in"
                  : basket.length
                    ? `Buy ${basket.length} tile${basket.length > 1 ? "s" : ""} for ${spent}`
                    : "Buy tiles"}
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.ghost}`}
                onClick={() => {
                  update({ ...state, basket: [] });
                  setConfirmBuy(false);
                  setMsg("");
                }}
                disabled={!basket.length}
              >
                Clear
              </button>
              {shuffleButton}
            </div>
          )}
          {phase === "spell" && <div className={styles.row}>{shuffleButton}</div>}
          {phase === "shop" && <p className={styles.msg}>{msg}</p>}
        </section>

        {phase !== "shop" && (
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
                      disabled={phase === "done"}
                      aria-label={`Remove ${up(l)}`}
                    >
                      {up(l)}
                      <i>{TILE_POINTS[l]}</i>
                    </button>
                  ))
                ) : (
                  <span className={styles.empty}>{phase === "done" ? "No word" : "Spell your word"}</span>
                )}
              </div>
              {status && <span className={`${styles.status} ${isWord ? styles.ok : styles.bad}`}>{status}</span>}
            </div>
            {phase === "spell" && (
              <p className={styles.math}>
                {isWord ? math(word) : `Words of ${LONG_WORD}+ letters score double, like a Scrabble bingo. Unspent points are added to your score.`}
              </p>
            )}
            {phase === "spell" && (
              <>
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
                  <button type="button" className={`${styles.btn} ${styles.ghost}`} onClick={giveUp}>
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

        {phase === "done" && (
          <section className={styles.result} aria-live="polite">
            {!best ? (
              <p>{wordsError ? "The word list didn't load. Reload the page to try again." : "Checking the best words…"}</p>
            ) : (
              <>
                <h2>
                  {best.all && total >= best.all.total
                    ? `${total} points. That's the best possible!`
                    : `${total} point${total === 1 ? "" : "s"} out of a possible ${best.all?.total ?? 0}`}
                </h2>
                <p>{isWord ? `${up(word)}: ${math(word)}.` : "No word, so no points."}</p>
                <p>
                  <b>With your letters ({up(basket.join(""))}):</b>{" "}
                  {best.mine
                    ? `the best was ${up(best.mine.word)} (${best.mine.wordScore} + ${BUDGET - best.mine.cost} unspent = ${best.mine.total}).`
                    : "no common word fits."}
                </p>
                {best.all && (
                  <p>
                    <b>Best possible:</b> buy {up(best.all.letters.join(""))} for {best.all.cost} and spell{" "}
                    {up(best.all.word)} ({best.all.wordScore} + {BUDGET - best.all.cost} unspent = {best.all.total}).
                  </p>
                )}
                <ShareButton
                  className={`${styles.btn} ${styles.share}`}
                  label="Share result"
                  getText={() =>
                    tilemartShareText({
                      date: practice ? null : today,
                      word: isWord ? word : "",
                      spent,
                      best: best.all?.total ?? 0,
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
          <b>How to play.</b> You have {BUDGET} points to spend, and each letter costs its Scrabble value. Buy your
          letters first; your purchase locks before you spell. Then spell <b>one word</b> of {MIN_WORD_LENGTH}+ letters,
          using your letters as often as you like. Your score is the word&apos;s Scrabble points, <b>doubled for words of{" "}
          {LONG_WORD}+ letters</b> (like a Scrabble bingo), plus <b>every point you didn&apos;t spend</b>. At the end you&apos;ll see the best
          your letters could do, and the best possible buy.
          A new stall opens at midnight Eastern.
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
