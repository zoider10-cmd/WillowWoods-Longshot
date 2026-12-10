// The Master Sword's pedestal: a press at the sword is the way through time (src/swordpull.ts: before the Door of Time
// quest's own step the game takes the press and does nothing; the mod switches the age), and with Shuffle the Master
// Sword the first trip gives the seed's pedestal item (25a7177d, src/pedestal.ts). Link is put back at the sword.
// needs: rando_master_sword=1
// expect-log: sword: pressed at the sword with no answer from the game: adult
// expect-log: pedestal: the Master Sword's pedestal gives \S+
// within: 240
// (2026-12-07: put at the place the seed keeps, 105.1 m up, Link fell through the temple floor and came back at the
// Market's gate with a heart less; 1.5 m higher he stood beside the sword and A did nothing. The map's own marker for
// the pull, Market_Child_Static's DestinationAnchor Dm_TimeTemple_Start, is west of the sword: Link stands there.)
import { save } from "longshot/storage";
import { state } from "longshot/game";
import player from "longshot/player";
import { shot, age, go, has, near, note, press, skipIf, turn, until, wait, type Step } from "./scn_lib.ts";
import { PULL_SPOT, atSword } from "./src/swordpull.ts";

const C = {{check:The Master Sword's pedestal: the first trip through time}} as { folder: string; at: [number, number, number]; face: [number, number, number]; pedestal: string };
const AT: [number, number, number] = [PULL_SPOT.x, PULL_SPOT.y, PULL_SPOT.z];
const there = (): boolean => { const p = player.state()?.position; return !!p && atSword(state().map, p.x, p.z); };
const steps: Step[] = [
  skipIf("this save made the trip already", () => save.get("pedestal") === true),
  age("child"),
  note("the pedestal's item", () => C.pedestal),
  go("the Master Sword's pedestal", C.folder, AT, "C"), turn(C.face),
  wait(2),
  until("Link at the sword", there, 5),
  note("the Master Sword before the trip", () => has("Weapon_Sword_Master")),
  press("A"),
  until("Link an adult (the trip)", () => state().age === "adult", 60, true),
  until("back in play in the adult's Market", () => state().mode === "play" && !state().loading && !!state().map?.includes("_Adult"), 60, true),
  wait(3),
  until("put back at the sword", there, 10),
  until("the pedestal's item given (the mod's record)", () => save.get("pedestal") === true, 20),
  // (bugs 185 and 106, Willow Woods's oot_sword_drop_step: after the trip an adult who never got the sword held one in his
  //  hand. Noted: the sword in the pouch, and a Master Sword actor on Link. Seed 654209111 starts with the sword (a
  //  starting item), and Longshot takes no sword away ("took 0"): a seed with the sword shuffled away shows it)
  note("the Master Sword: held in the pouch, an actor of it by Link", () => [has("Weapon_Sword_Master"), near(2).filter((a) => /Sword_Master/.test(a[1])).length]),
  shot("adult-after-trip"),
  press("B"), wait(1.5),   // (does he swing a sword he was never given?)
  shot("adult-b-pressed"),
  wait(2),
  // (and back: a press at the sword as an adult makes him a child again)
  press("A"),
  until("Link a child again", () => state().age === "child", 60, true),
  until("back in play in the child's Market", () => state().mode === "play" && !state().loading && !!state().map?.includes("_Child"), 60, true),
  wait(3),
  until("put back at the sword", there, 10),
];
export default steps;
