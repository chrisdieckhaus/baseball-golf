import "server-only";
import { hashString, mulberry32 } from "./round";
import { venndingNumber, type Circle, type VennPuzzle } from "./vennding";

// Written by hand. Tips for new ones:
// - Every word has to be clearly in or clearly out of BOTH categories.
// - If one word gives away its whole category, swap it for a sneakier one.
// - Verbs work best ("Things you blow" / "Things you pop"): start from two that
//   share a couple of objects, then add idioms where the verb means something else.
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
  { a: "Things you run", b: "Things you win", onlyA: ["Fever", "Errand", "Red Light"], onlyB: ["Oscar", "Jackpot"], both: ["Race", "Marathon"] },
  { a: "Things you draw", b: "Things you pay", onlyA: ["Bath", "Blood", "Crowd"], onlyB: ["Compliment", "Visit"], both: ["Attention", "Salary"] },
  { a: "Has a bill", b: "Has feathers", onlyA: ["Congress", "Baseball Cap", "Restaurant"], onlyB: ["Arrow", "Pillow"], both: ["Duck", "Pelican"] },
  { a: "Things you tell", b: "Things you keep", onlyA: ["Lie", "Story", "Truth"], onlyB: ["Change", "Receipt"], both: ["Secret", "Time"] },
  { a: "Things you cut", b: "Things you skip", onlyA: ["Ribbon", "Corners", "Grass"], onlyB: ["Bail", "Breakfast"], both: ["Class", "Line"] },
  { a: "Palindromes", b: "Vehicles", onlyA: ["Noon", "Level"], onlyB: ["Canoe", "Truck", "Ferry"], both: ["Kayak", "Racecar"] },
  { a: "Things you kill", b: "Things you pass", onlyA: ["Mood", "Engine", "Lights"], onlyB: ["Gas", "Salt"], both: ["Time", "Bill"] },
  { a: "Things you drop", b: "Things you raise", onlyA: ["Hint", "Bombshell"], onlyB: ["Eyebrow", "Barn", "Alarm"], both: ["Anchor", "Price"] },
  { a: "Has a court", b: "Has a net", onlyA: ["King", "Judge", "Mall"], onlyB: ["Fisherman", "Hockey"], both: ["Tennis", "Volleyball"] },
  { a: "Things you cast", b: "Things you count", onlyA: ["Spell", "Shadow", "Doubt"], onlyB: ["Sheep", "Blessings"], both: ["Vote", "Ballot"] },
  { a: "Things you pick", b: "Things you tune", onlyA: ["Nose", "Fight"], onlyB: ["Piano", "Radio", "Engine"], both: ["Guitar", "Banjo"] },
  { a: "Things you take", b: "Things you miss", onlyA: ["Selfie", "Shower", "Oath"], onlyB: ["Deadline", "Target"], both: ["Bus", "Shot"] },
  { a: "Body parts", b: "Has a silent letter", onlyA: ["Hip", "Chin"], onlyB: ["Gnome", "Island", "Castle"], both: ["Thumb", "Knee"] },
  { a: "Things you crack", b: "Things you open", onlyA: ["Joke", "Knuckles", "Code"], onlyB: ["Umbrella", "Account"], both: ["Safe", "Window"] },
  { a: "Things you set", b: "Things you clear", onlyA: ["Sail", "Mood", "Example"], onlyB: ["Throat", "Air"], both: ["Table", "Stage"] },
  { a: "Has a cover", b: "Has pages", onlyA: ["Pool", "Manhole", "Grill"], onlyB: ["Website", "Senate"], both: ["Passport", "Magazine"] },
  { a: "Things you beat", b: "Things you play", onlyA: ["Eggs", "Traffic", "Rug"], onlyB: ["Hooky", "Flute"], both: ["Drum", "Video Game"] },
  { a: "Things you save", b: "Things you spend", onlyA: ["File", "Face", "Date"], onlyB: ["Night", "Weekend"], both: ["Money", "Time"] },
  { a: "Things you hold", b: "Things you lose", onlyA: ["Grudge", "Meeting", "Elevator"], onlyB: ["Appetite", "Sleep"], both: ["Job", "Lead"] },
  { a: "Things you roll", b: "Things you toss", onlyA: ["Eyes", "Sleeves", "Sushi"], onlyB: ["Salad", "Horseshoe"], both: ["Dice", "Dough"] },
  { a: "Has a pit", b: "Has skin", onlyA: ["Racetrack", "Casino"], onlyB: ["Drum", "Potato", "Sausage"], both: ["Peach", "Avocado"] },
  { a: "Things you follow", b: "Things you give", onlyA: ["Nose", "Trail", "Plot"], onlyB: ["Birth", "Hug"], both: ["Orders", "Advice"] },
  { a: "Things you land", b: "Things you fly", onlyA: ["Job", "Punch", "Client"], onlyB: ["Kite", "Flag"], both: ["Plane", "Drone"] },
  { a: "Things you break", b: "Things you make", onlyA: ["Curfew", "Leg"], onlyB: ["Mistake", "Wish", "Friend"], both: ["Promise", "Bread"] },
  { a: "Things you spread", b: "Things you start", onlyA: ["Butter", "Wings"], onlyB: ["Car", "Fight", "Diet"], both: ["Rumor", "Panic"] },
  { a: "Things you kick", b: "Things you score", onlyA: ["Habit", "Bucket", "Tires"], onlyB: ["Touchdown", "Discount"], both: ["Field Goal", "Extra Point"] },
  { a: "Things you pull", b: "Things you push", onlyA: ["Prank", "Muscle", "Tooth"], onlyB: ["Luck", "Button"], both: ["Door", "Cart"] },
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
