import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import VenndingGame from "@/components/VenndingGame";
import { todayET } from "@/lib/round";
import { pageMetadata } from "@/lib/site";
import { buildPuzzle, puzzleForDate, WARM_UPS } from "@/lib/vennding-puzzles";

// A playtest: unlisted (not in the nav or sitemap) and kept out of search.
export const metadata: Metadata = {
  ...pageMetadata({
    title: "Vennding Machine: Daily Word Puzzle",
    description: "Two circles, two secret categories. Put seven words where they belong in a Venn diagram with no labels.",
    path: "/vennding",
  }),
  robots: { index: false },
};

async function Today() {
  // Render per request so the puzzle rolls over at midnight Eastern.
  await connection();
  const today = todayET();
  return <VenndingGame today={today} daily={puzzleForDate(today)} warmUps={WARM_UPS.map(buildPuzzle)} />;
}

/** Vennding Machine (/vennding). Its own look; see vennding.module.css. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <Today />
    </Suspense>
  );
}
