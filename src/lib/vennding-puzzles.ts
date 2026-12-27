import "server-only";
import { hashString, mulberry32 } from "./round";
import { venndingNumber, type Circle, type VennPuzzle } from "./vennding";

// Written by hand. Tips for new ones:
// - Every word has to be clearly in or clearly out of BOTH categories.
// - If one word gives away its whole category, swap it for a sneakier one.
// - At least two words in the overlap and one on each side, seven in all.
interface Source {
  a: string;
  b: string;
  onlyA: string[];
  onlyB: string[];
  both: string[];
}

/** One a day from VENNDING_LAUNCH_DATE, in this order. Add new ones at the end. */
export const DAILY: Source[] = [
  { a: "Things you blow", b: "Things you pop", onlyA: ["Kiss", "Whistle", "Fuse"], onlyB: ["Wheelie", "Question"], both: ["Balloon", "Bubble"] },
  { a: "Has a trunk", b: "Has tusks", onlyA: ["Tree", "Car"], onlyB: ["Walrus", "Boar", "Warthog"], both: ["Elephant", "Mammoth"] },
  { a: "Things you pick", b: "Things you tune", onlyA: ["Nose", "Fight"], onlyB: ["Piano", "Radio", "Engine"], both: ["Guitar", "Banjo"] },
  { a: "Has a bill", b: "Has feathers", onlyA: ["Congress", "Baseball Cap", "Restaurant"], onlyB: ["Arrow", "Pillow"], both: ["Duck", "Pelican"] },
  { a: "Palindromes", b: "Vehicles", onlyA: ["Noon", "Level"], onlyB: ["Canoe", "Truck", "Ferry"], both: ["Kayak", "Racecar"] },
  { a: "Has a court", b: "Has a net", onlyA: ["King", "Judge", "Mall"], onlyB: ["Fisherman", "Hockey"], both: ["Tennis", "Volleyball"] },
  { a: "Has wings", b: "Lays eggs", onlyA: ["Airplane", "Hospital"], onlyB: ["Turtle", "Salmon", "Platypus"], both: ["Penguin", "Butterfly"] },
  { a: "Things you break", b: "Things you make", onlyA: ["Curfew", "Leg"], onlyB: ["Mistake", "Wish", "Friend"], both: ["Promise", "Bread"] },
  { a: "Has a horn", b: "Has wheels", onlyA: ["Rhino", "Unicorn", "Orchestra"], onlyB: ["Skateboard", "Shopping Cart"], both: ["Truck", "Motorcycle"] },
  { a: "Things you save", b: "Things you spend", onlyA: ["File", "Face", "Date"], onlyB: ["Night", "Weekend"], both: ["Money", "Time"] },
  { a: "Has scales", b: "Has legs", onlyA: ["Map", "Goldfish"], onlyB: ["Table", "Spider", "Tripod"], both: ["Lizard", "Crocodile"] },
  { a: "Body parts", b: "Has a silent letter", onlyA: ["Hip", "Chin"], onlyB: ["Gnome", "Island", "Castle"], both: ["Thumb", "Knee"] },
  { a: "Has a cover", b: "Has pages", onlyA: ["Pool", "Manhole", "Grill"], onlyB: ["Website", "Senate"], both: ["Passport", "Magazine"] },
  { a: "Has a pit", b: "Has skin", onlyA: ["Racetrack", "Casino"], onlyB: ["Drum", "Potato", "Sausage"], both: ["Peach", "Avocado"] },
];

/** Always available, for anyone who wants more than one a day. */
export const WARM_UPS: Source[] = [
  { a: "Has teeth", b: "Has a tail", onlyA: ["Zipper", "Saw", "Gear"], onlyB: ["Kite", "Comet"], both: ["Shark", "Wolf"] },
  { a: "Has keys", b: "Has pedals", onlyA: ["Florida", "Laptop", "Map"], onlyB: ["Harp", "Bicycle"], both: ["Piano", "Organ"] },
  { a: "Things you catch", b: "Things you throw", onlyA: ["Flight", "Cold", "Bus"], onlyB: ["Party", "Tantrum"], both: ["Bouquet", "Frisbee"] },
  { a: "Has a mouth", b: "Has a head", onlyA: ["Cave", "Jar"], onlyB: ["Beer", "Hammer", "Nail"], both: ["River", "Snake"] },
  { a: "Has hands", b: "Has a face", onlyA: ["Ship", "Ranch"], onlyB: ["Cliff", "Coin", "Cube"], both: ["Clock", "Doll"] },
  { a: "Has roots", b: "Has a crown", onlyA: ["Word", "Hair", "Equation"], onlyB: ["Queen", "Rolex"], both: ["Tooth", "Tree"] },
  { a: "Has a neck", b: "Has a bridge", onlyA: ["Bottle", "Giraffe"], onlyB: ["Nose", "Song", "Ship"], both: ["Guitar", "Violin"] },
];

/** Builds the puzzle with its words in a shuffled order that's the same for everyone. */
export function buildPuzzle({ a, b, onlyA, onlyB, both }: Source): VennPuzzle {
  const tag = (texts: string[], circle: Circle) => texts.map((text) => ({ text, circle }));
  const words = [...tag(onlyA, "a"), ...tag(onlyB, "b"), ...tag(both, "both")];
  const rand = mulberry32(hashString(`vennding:${a}|${b}`));
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  return { a, b, words };
}

/** The day's puzzle. Once every puzzle has run, they start over from the first. */
export function puzzleForDate(date: string): VennPuzzle {
  const i = venndingNumber(date) - 1;
  return buildPuzzle(DAILY[((i % DAILY.length) + DAILY.length) % DAILY.length]);
}
