import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import DoubleGame from "@/components/DoubleGame";
import { isGameCode } from "@/lib/double";
import { categoryPlayerIds } from "@/lib/double-category";
import { getDoubleGame } from "@/lib/double-games";
import { getDb } from "@/lib/db";
import { readPlayerId } from "@/lib/player-cookie";
import { pageMetadata } from "@/lib/site";
import styles from "@/app/page.module.css";

type Params = Promise<{ code: string }>;

// Game codes can't be known at build time, so the nav's usePathname() in the root
// layout can't prerender here. Let this route render at request time instead.
export const instant = false;

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Double Play: you're invited · Daily Dugout",
    description: "You and a friend each name an MLB player until you name the same one. Fewest innings wins.",
    path: "/double",
  }),
  robots: { index: false },
};

function Missing({ message }: { message: string }) {
  return (
    <p className={styles.loading}>
      {message} <Link href="/double">Start a new game</Link>
    </p>
  );
}

async function Game({ params }: { params: Params }) {
  await connection();
  const { code: raw } = await params;
  const code = raw.toUpperCase();
  if (!isGameCode(code)) return <Missing message="That game doesn't exist." />;
  const db = getDb();
  if (!db) return <Missing message="Double Play needs the database, and it isn't set up here." />;
  const game = await getDoubleGame(db, code, await readPlayerId());
  if (!game) return <Missing message="That game doesn't exist." />;
  // Only inning 1 has a category, so only then does the browser need its list.
  const categoryIds =
    game.status !== "matched" && game.status !== "no_match" && game.inning === 1 ? categoryPlayerIds(game.category) : null;
  return <DoubleGame key={game.code} initial={game} categoryIds={categoryIds} />;
}

/** One Double Play game. The code in the address is the invite. */
export default function Page({ params }: { params: Params }) {
  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <Link href="/double" style={{ color: "inherit", textDecoration: "none" }}>
            Double <span>Play</span>
          </Link>
        </h1>
      </header>
      <Suspense fallback={<p className={styles.loading}>Warming up…</p>}>
        <Game params={params} />
      </Suspense>
    </main>
  );
}
