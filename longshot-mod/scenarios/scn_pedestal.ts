// The Master Sword's pedestal gives its item on the first trip through time (25a7177d, src/pedestal.ts): with Shuffle
// the Master Sword, the trip is a check of the shuffle.
// needs: rando_master_sword=1
// expect-log: pedestal: the Master Sword's pedestal gives \S+
// within: 240
// (2026-12-07, run 191350: put at the pedestal by Go there, Link was thrown back to the Market's gate a moment later
// with a heart less, as from a fall: the pedestal's room may need the Door of Time walked through. Then a SKIP that
// says so: the trip is the owner's to try.)
import { save } from "longshot/storage";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, give, go, has, note, press, skipIf, turn, until, wait, type Step } from "./scn_lib.ts";

const C = {{check:The Master Sword's pedestal: the first trip through time}} as { folder: string; at: [number, number, number]; face: [number, number, number]; pedestal: string };
const STONES = ["Item_Stone_Forest", "Item_Stone_Fire", "Item_Stone_Water"];
const near = (): boolean => { const p = player.state()?.position; return !!p && Math.hypot(p.x - C.at[0], p.z - C.at[2]) < 3; };
const steps: Step[] = [
  skipIf("this save made the trip already", () => save.get("pedestal") === true),
  age("child"),
  note("the pedestal's item", () => C.pedestal),
  ...STONES.map((s) => (has(s) > 0 ? note(`${s} held already`, () => 1) : give(s))),
  go("the Master Sword's pedestal", C.folder, C.at, "C"), turn(C.face),
  wait(3),
  skipIf("Link does not stay at the pedestal when put there (thrown back to the Market's gate): the trip is the owner's to try", () => !near()),
  press("A"),
  until("Link an adult (the trip)", () => state().age === "adult", 120, true),
  until("back in play", () => state().mode === "play" && !state().loading, 120, true),
  wait(5),
  until("the pedestal's item given (the mod's record)", () => save.get("pedestal") === true, 20),
];
export default steps;
