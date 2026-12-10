// A heart given too many is owed and paid with the next pieces (the overnight run 2026-12-09, items-pieces: most life
// 16 -> 20, as PlayerStatus.MaxLife is on Longshot's deny list and the old undo was refused). Link holds three pieces
// and takes Lon Lon Ranch's lying piece, the seed's Boomerang there: the game makes a heart of the four, and it stands;
// one piece is owed (src/pieces.ts). A piece given after is taken at once, so his pieces never reach four again; a
// second one, with nothing owed, stays.
// pins: Hyrule Field: Piece of Heart, Lon Lon Ranch = Item_Boomerang
// needs: rando_heart_pieces=1
// expect-log: stands \(no mod may lower it\): 1 pieces owed, 1 in all
// expect-log: pieces: 1 pieces taken for the heart given too many \(0 still owed\)
import player from "longshot/player";
import { held } from "longshot/items";
import { state } from "longshot/game";
import { age, done, expect, give, go, note, press, skipIf, until, wait, type Step } from "./scn_lib.ts";

const C = {{check:Piece of Heart, Lon Lon Ranch}} as { id: string; folder: string; at: [number, number, number]; swap?: { gives: string } };
const PIECE = "Obj_Heart_Piece";
const pieces = (): number => { try { return held(PIECE) ?? 0; } catch { return 0; } };
const most = (): number | null => player.state()?.maxLife ?? null;
let mostBefore: number | null = null;

const steps: Step[] = [
  skipIf("the seed put a Piece of Heart there (nothing to swap)", () => !C.swap),
  skipIf("this save took the piece already", () => done(C.id) === true),
  age("child"),
  note("the seed's item there", () => C.swap?.gives),
  skipIf("this save holds pieces already (an empty save wanted)", () => pieces() !== 0),
  give(PIECE, 3),
  until("three pieces held", () => pieces() === 3, 5),
  note("pieces, most life before", () => [pieces(), (mostBefore = most())]),
  go("Lon Lon Ranch's piece", C.folder, C.at, "C"),
  wait(1),
  press("A"),
  wait(3), press("A"),
  until("back in play", () => state().mode === "play", 30, true),
  wait(4),
  expect("the piece's check done", () => done(C.id) === true),
  note("pieces, most life after the fourth", () => [pieces(), most()]),
  expect("a heart made of the four (it stands)", () => most() === (mostBefore ?? -99) + 4),
  expect("no piece left", () => pieces() === 0),
  give(PIECE, 1),
  until("the piece given is taken for the debt", () => pieces() === 0, 8),
  wait(2),
  give(PIECE, 1),
  wait(4),
  expect("nothing owed now: the next piece stays", () => pieces() === 1),
  expect("most life as after the fourth", () => most() === (mostBefore ?? -99) + 4),
];
export default steps;
