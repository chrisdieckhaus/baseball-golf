import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import DoubleLobby from "@/components/DoubleLobby";
import { categoryLabel, dailyCategory } from "@/lib/double-category";
import { todayET } from "@/lib/round";
import { pageMetadata } from "@/lib/site";
import styles from "@/app/page.module.css";

// A playtest: unlisted (not in the nav, home page or sitemap) and kept out of search.
export const metadata: Metadata = {
  ...pageMetadata({
    title: "Double Play: a two-player baseball game · Daily Dugout",
    description: "You and a friend each name an MLB player until you name the same one. Fewest innings wins.",
    path: "/double",
  }),
  robots: { index: false },
};

async function Lobby() {
  // Render per request so the category rolls over at midnight Eastern.
  await connection();
  return <DoubleLobby categoryLabel={categoryLabel(dailyCategory(todayET()))} />;
}

/** Double Play (/double): start a game or pick one up. Games live at /double/[code]. */
export default function Page() {
  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          Double <span>Play</span>
        </h1>
        <p className={styles.tagline}>Two friends, one player. Name the same one in as few innings as you can.</p>
      </header>
      <Suspense fallback={<p className={styles.loading}>Warming up…</p>}>
        <Lobby />
      </Suspense>
    </main>
  );
}
