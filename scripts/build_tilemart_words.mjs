// Builds Tilemart's word lists from SCOWL (Kevin Atkinson's Spell Checker
// Oriented Word Lists), via the wordlist-english npm package.
//
//   cd /tmp && npm pack wordlist-english && tar -xzf wordlist-english-*.tgz
//   node scripts/build_tilemart_words.mjs /tmp/package
//
// Writes two files to public/tilemart/:
// - common.txt: everyday words (SCOWL sizes 10–35). The "best possible" scores
//   are worked out from these, so the best word is one most people know.
// - words.txt: less common words (sizes 40–60) that are also accepted.
// Both are lowercase a–z words of 3 to 12 letters, American and British
// spellings, one per line. SCOWL's copyright notice is copied beside them.
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, "english-words-10.json"))) {
  console.error("Usage: node scripts/build_tilemart_words.mjs <path to the unpacked wordlist-english package>");
  process.exit(1);
}

const COMMON_SIZES = [10, 20, 35];
const EXTRA_SIZES = [40, 50, 55, 60];
const VARIANTS = ["english", "american"];

function load(sizes) {
  const words = new Set();
  for (const size of sizes) {
    for (const v of VARIANTS) {
      for (const w of JSON.parse(fs.readFileSync(path.join(src, `${v}-words-${size}.json`), "utf8"))) {
        if (/^[a-z]{3,12}$/.test(w)) words.add(w);
      }
    }
  }
  return words;
}

const common = load(COMMON_SIZES);
const extra = [...load(EXTRA_SIZES)].filter((w) => !common.has(w));
const out = path.join(import.meta.dirname, "..", "public", "tilemart");
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "common.txt"), [...common].sort().join("\n") + "\n");
fs.writeFileSync(path.join(out, "words.txt"), extra.sort().join("\n") + "\n");
fs.copyFileSync(path.join(src, "Copyright"), path.join(out, "SCOWL-COPYRIGHT.txt"));
console.log(`common.txt: ${common.size} words, words.txt: ${extra.length} words`);
