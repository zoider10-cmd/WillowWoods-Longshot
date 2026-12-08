// A lying Piece of Heart gives the seed's item, not a piece (84eccb50): Lon Lon Ranch's, taken as a child. The
// Willow Woods mod sees the game's own give, takes the piece back and grants the seed's item (src/pieces.ts). Link
// is hurt first: the piece's heal is taken back (bug 4 on Longshot, 365b81d6), his life no higher after.
// needs: rando_heart_pieces=1
// expect-log: pieces: \S+ for Piece of Heart, Lon Lon Ranch
import player from "longshot/player";
import { state } from "longshot/game";
import { age, done, expect, go, note, press, skipIf, until, wait, type Step } from "./scn_lib.ts";

const C = {{check:Piece of Heart, Lon Lon Ranch}} as { id: string; folder: string; at: [number, number, number]; swap?: { gives: string } };
let before: number | null = null;
let hurt: number | null = null;
const life = (): number | null => player.state()?.life ?? null;
const pieces = (): number | null => player.state()?.heartPieces ?? null;

const steps: Step[] = [
  skipIf("the seed put a Piece of Heart there (nothing to swap)", () => !C.swap),
  skipIf("this save took the piece already", () => done(C.id) === true),
  age("child"),
  note("the seed's item there", () => C.swap?.gives),
  { say: "pieces counted", done: () => { before = pieces(); return true; } },
  go("Lon Lon Ranch's piece", C.folder, C.at, "C"),
  wait(1),
  { say: "Link hurt to a heart", done: () => { player.set({ life: 4 }); hurt = 4; return true; } },
  until("his life a heart", () => life() === 4, 5),
  press("A"),   // (Take: it lies at his feet, shown as the seed's item)
  wait(3), press("A"),   // (the get scene's words)
  until("back in play", () => state().mode === "play", 30, true),
  wait(4),
  expect("the piece's check done", () => done(C.id) === true),
  note("pieces before and after", () => [before, pieces()]),
  note("life before and after (quarters)", () => [hurt, life()]),
  expect("no heal from the piece", () => (life() ?? 99) <= (hurt ?? 0)),
  // (heartPieces is null on a Longshot build without it: then the report says so, and it is not counted as seen)
  { say: "no piece added (the seed's item given instead)",
    done: () => { if (before === null && pieces() === null) { note("pieces NOT CHECKED: this build does not say Link's pieces", () => null).done!(); return true; }
                  return pieces() === before ? true : `pieces went from ${before} to ${pieces()}`; } },
];
export default steps;
