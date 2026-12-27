import { ImageResponse } from "next/og";
import { OG_SIZE } from "@/lib/og-card";

export const alt = "Vennding Machine, a daily word puzzle with an unlabeled Venn diagram";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Its own card, to match the game. Spoiler-free: never the day's words. */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#cf3526", color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 520, paddingLeft: 64 }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 92, fontWeight: 700, lineHeight: 1 }}>
            <span>Vennding</span>
            <span>Machine</span>
          </div>
          <div style={{ display: "flex", fontSize: 36, lineHeight: 1.3, marginTop: 28 }}>Two circles. Two secret categories. Seven words.</div>
        </div>
        <div style={{ display: "flex", width: 640, height: 630, marginLeft: 40, background: "#141a3c" }}>
          <svg width="640" height="630" viewBox="0 0 640 630">
            <circle cx="230" cy="315" r="205" fill="#ff86ba" />
            <circle cx="410" cy="315" r="205" fill="#ffd91f" />
            <path d="M320 130.8 A205 205 0 0 1 320 499.2 A205 205 0 0 1 320 130.8 Z" fill="#ff7217" />
          </svg>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
