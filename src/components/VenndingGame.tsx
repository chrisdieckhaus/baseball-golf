"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import ShareButton from "@/components/ShareButton";
import {
  grade,
  MAX_GUESSES,
  solution,
  venndingNumber,
  venndingShareText,
  WORDS_PER_PUZZLE,
  type Circle,
  type Placement,
  type Spot,
  type VennPuzzle,
} from "@/lib/vennding";
import styles from "@/app/vennding/vennding.module.css";

interface Saved {
  placed: Placement;
  guesses: { placed: Placement; right: number }[];
  /** Asked to see how many words go in each spot. */
  hint: boolean;
  /** After solving: has seen the categories. */
  revealed: boolean;
}

const fresh = (): Saved => ({ placed: {}, guesses: [], hint: false, revealed: false });
const storageKey = (date: string) => `vennding:v1:${date}`;

function load(date: string): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey(date)) ?? "null");
    if (s && typeof s.placed === "object" && s.placed && Array.isArray(s.guesses)) return { ...fresh(), ...s };
  } catch {
    // Storage off or unreadable: start fresh.
  }
  return fresh();
}

const SPOTS: { spot: Spot; label: string; className: string }[] = [
  { spot: "left", label: "Left circle only", className: styles.left },
  { spot: "both", label: "Both circles", className: styles.both },
  { spot: "right", label: "Right circle only", className: styles.right },
];

/** The spot (or "tray") under a point on the screen. */
function dropTarget(x: number, y: number): Spot | "tray" | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-spot]");
  return (el?.dataset.spot as Spot | "tray" | undefined) ?? null;
}

interface Props {
  today: string;
  daily: VennPuzzle;
  warmUps: VennPuzzle[];
}

export default function VenndingGame({ today, daily, warmUps }: Props) {
  // null is today's puzzle; a number is a warm-up, which isn't saved.
  const [warmUp, setWarmUp] = useState<number | null>(null);
  const puzzle = warmUp === null ? daily : warmUps[warmUp];
  const [state, setState] = useState<Saved>(fresh);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [over, setOver] = useState<Spot | null>(null);
  const [msg, setMsg] = useState("");
  const drag = useRef<{ word: string; id: number; x: number; y: number; moved: boolean } | null>(null);
  // Set when a drag ends, so the click that follows it isn't taken as a tap.
  const skipClick = useRef(false);

  // Restore today's progress (after mount, so the server and browser render the same thing).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring from localStorage after hydration
    setState(warmUp === null ? load(today) : fresh());
    setLoaded(true);
    setSelected(null);
    setMsg("");
  }, [warmUp, today]);

  const update = useCallback(
    (next: Saved) => {
      setState(next);
      if (warmUp !== null) return;
      try {
        localStorage.setItem(storageKey(today), JSON.stringify(next));
      } catch {
        // Storage off: the puzzle still works, it just won't survive a reload.
      }
    },
    [warmUp, today],
  );

  const { placed, guesses, hint, revealed } = state;
  const won = guesses.at(-1)?.right === WORDS_PER_PUZZLE;
  const lost = !won && guesses.length >= MAX_GUESSES;
  const done = won || lost;
  const left = MAX_GUESSES - guesses.length;
  const { flipped } = grade(puzzle, lost ? guesses[guesses.length - 1].placed : placed);
  // Out of guesses: show the answer, the same way round as their last guess.
  const shown: Placement = lost ? solution(puzzle, flipped) : placed;
  const waiting = puzzle.words.filter((w) => !shown[w.text]);
  // The hint never says left or right: the circles work either way round.
  const count = (circle: Circle) => puzzle.words.filter((w) => w.circle === circle).length;
  const showNames = lost || (won && revealed);
  const names = flipped ? [puzzle.b, puzzle.a] : [puzzle.a, puzzle.b];

  function put(word: string, to: Spot | "tray") {
    if (done) return;
    const next = { ...placed };
    if (to === "tray") delete next[word];
    else next[word] = to;
    update({ ...state, placed: next });
    setSelected(null);
    setMsg("");
  }

  function tapWord(word: string) {
    if (skipClick.current || done) return;
    // Holding a new word and tapping one that's already placed: join it there.
    if (selected && !placed[selected] && placed[word]) return put(selected, placed[word]);
    setSelected(selected === word ? null : word);
    setMsg("");
  }

  function check() {
    if (guesses.some((g) => puzzle.words.every((w) => g.placed[w.text] === placed[w.text]))) {
      setMsg("You already tried that one.");
      return;
    }
    const { right } = grade(puzzle, placed);
    update({ ...state, guesses: [...guesses, { placed, right }] });
    setSelected(null);
    setMsg(right === WORDS_PER_PUZZLE ? "" : `${right} of ${WORDS_PER_PUZZLE} in the right place.`);
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>, word: string) {
    skipClick.current = false;
    if (e.button !== 0 || done) return;
    drag.current = { word, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  }
  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 7) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.classList.add(styles.dragging);
    }
    e.currentTarget.style.transform = `translate(${dx}px, ${dy}px)`;
    const target = dropTarget(e.clientX, e.clientY);
    setOver(target === "tray" ? null : target);
  }
  function endDrag(e: ReactPointerEvent<HTMLButtonElement>, drop: boolean) {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const target = drop ? dropTarget(e.clientX, e.clientY) : null;
    e.currentTarget.style.transform = "";
    e.currentTarget.classList.remove(styles.dragging);
    setOver(null);
    skipClick.current = true;
    setTimeout(() => (skipClick.current = false), 50);
    if (target) put(d.word, target);
  }

  const chip = (word: string) => (
    <button
      key={word}
      type="button"
      className={`${styles.word} ${selected === word ? styles.selected : ""}`}
      aria-pressed={selected === word}
      disabled={done}
      onClick={(e) => {
        e.stopPropagation();
        tapWord(word);
      }}
      onPointerDown={(e) => onPointerDown(e, word)}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, true)}
      onPointerCancel={(e) => endDrag(e, false)}
    >
      {word}
    </button>
  );

  const status = won
    ? revealed
      ? `Solved in ${guesses.length}!`
      : "All correct! Can you name both circles?"
    : lost
      ? "Out of coins. Here's the answer."
      : msg || (selected ? `Now tap where ${selected} goes.` : `${left} ${left === 1 ? "coin" : "coins"} left. Each check costs one.`);

  return (
    <div className={styles.root}>
      <main className={styles.main}>
        <div className={styles.machine}>
          <header className={styles.header}>
            <h1 className={styles.title}>Vennding Machine</h1>
            <span className={styles.meta}>
              {warmUp !== null
                ? `Warm-up ${warmUp + 1} of ${warmUps.length}`
                : `#${venndingNumber(today)} · ${new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}`}
            </span>
          </header>

          <section className={`${styles.glass} ${selected ? styles.armed : ""}`} aria-label="Venn diagram">
            <div className={styles.names}>
              <span>{showNames ? names[0] : "?"}</span>
              <span>{showNames ? names[1] : "?"}</span>
            </div>
            <div className={styles.venn}>
              <div className={styles.circles} aria-hidden="true">
                <i />
                <i />
              </div>
              {SPOTS.map(({ spot, label, className }) => {
                const here = puzzle.words.filter((w) => shown[w.text] === spot);
                return (
                  <div
                    key={spot}
                    data-spot={spot}
                    className={`${styles.spot} ${className} ${over === spot ? styles.over : ""}`}
                    role="group"
                    aria-label={label}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selected && !skipClick.current && put(selected, spot)}
                    onKeyDown={(e) => {
                      if (selected && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        put(selected, spot);
                      }
                    }}
                  >
                    {loaded && here.map((w) => chip(w.text))}
                  </div>
                );
              })}
            </div>
          </section>

          {hint && !done && (
            <p className={styles.hint}>
              Hint: {count("both")} in the overlap, {Math.max(count("a"), count("b"))} in one circle and{" "}
              {Math.min(count("a"), count("b"))} in the other.
            </p>
          )}
          <div className={styles.coins} role="img" aria-label={`${left} of ${MAX_GUESSES} coins left`}>
            {Array.from({ length: MAX_GUESSES }, (_, i) => (
              <span key={i} className={i < left ? styles.coin : styles.spent} />
            ))}
          </div>
          <p className={styles.status} aria-live="polite">
            {loaded ? status : ""}
          </p>

          {!done && (
            <div
              className={styles.tray}
              data-spot="tray"
              aria-label="Words to place"
              role="group"
              onClick={() => selected && !skipClick.current && put(selected, "tray")}
            >
              {loaded && (waiting.length ? waiting.map((w) => chip(w.text)) : <span>All placed. Ready to check?</span>)}
            </div>
          )}

          <div className={styles.row}>
            {!done && (
              <>
                <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={check} disabled={!loaded || waiting.length > 0}>
                  Check
                </button>
                <button type="button" className={styles.btn} onClick={() => { update({ ...state, placed: {} }); setSelected(null); setMsg(""); }} disabled={waiting.length === WORDS_PER_PUZZLE}>
                  Clear
                </button>
                {!hint && (
                  <button type="button" className={styles.btn} onClick={() => update({ ...state, hint: true })}>
                    Hint
                  </button>
                )}
              </>
            )}
            {won && !revealed && (
              <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={() => update({ ...state, revealed: true })}>
                Reveal the circles
              </button>
            )}
            {done && (
              <ShareButton
                className={`${styles.btn} ${won && !revealed ? "" : styles.primary}`}
                label="Share result"
                getText={() =>
                  venndingShareText({
                    date: warmUp === null ? today : null,
                    guesses: guesses.map((g) => g.right),
                    hint,
                    url: `${window.location.origin}/vennding`,
                  })
                }
              />
            )}
          </div>

          {guesses.length > 0 && (
            <ol className={styles.guesses} aria-label="Your guesses">
              {guesses.map((g, i) => (
                <li key={i}>
                  <button
                    type="button"
                    disabled={done}
                    aria-label={`Guess ${i + 1}: ${g.right} of ${WORDS_PER_PUZZLE} right. Put the words back this way.`}
                    onClick={() => {
                      update({ ...state, placed: g.placed });
                      setSelected(null);
                      setMsg(`Back to guess ${i + 1}: ${g.right} of ${WORDS_PER_PUZZLE} right.`);
                    }}
                  >
                    Guess {i + 1}: <b>{g.right} of {WORDS_PER_PUZZLE}</b>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className={styles.more}>
          {warmUp !== null && (
            <button type="button" className={styles.btn} onClick={() => setWarmUp(null)}>
              Back to today
            </button>
          )}
          <button type="button" className={styles.btn} onClick={() => setWarmUp(warmUp === null ? 0 : (warmUp + 1) % warmUps.length)}>
            {warmUp === null ? "Play a warm-up puzzle" : "Next warm-up"}
          </button>
        </div>

        <p className={styles.how}>
          <b>How to play.</b> Each circle hides a category. Drag every word into the left circle, the right circle, or the{" "}
          <b>overlap if it fits both</b> (or tap a word, then tap a spot). Each check tells you <b>how many</b> are right, not
          which, and you have {MAX_GUESSES}. It doesn&apos;t matter which circle is which. The hint says how many words go in
          the overlap and in each circle. A new puzzle drops at midnight Eastern.
        </p>
      </main>
    </div>
  );
}
