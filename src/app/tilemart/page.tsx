import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import TilemartGame from "@/components/TilemartGame";
import { todayET } from "@/lib/round";
import { pageMetadata } from "@/lib/site";

// A playtest: unlisted (not in the nav or sitemap) and kept out of search.
export const metadata: Metadata = {
  ...pageMetadata({
    title: "Tilemart: Daily Word Game",
    description: "Letter tiles ride a conveyor belt: buy or pass each one with 15 points, then spell the best word you can.",
    path: "/tilemart",
  }),
  robots: { index: false },
};

async function Today() {
  // Render per request so the stall rolls over at midnight Eastern.
  await connection();
  return <TilemartGame today={todayET()} />;
}

/** Tilemart (/tilemart). Its own look; see tilemart.module.css. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <Today />
    </Suspense>
  );
}
