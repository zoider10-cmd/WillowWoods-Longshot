// Is the pedestal's item given twice after a pause-menu save? (bug 282: Longshot keeps no storage.save data with a menu
// save, and right after one the mod reads its records as empty; pedestal.ts gives the item on the first trip its record
// does not have.) The pedestal holds a Heart Container (Link's most life, 12 to 16, is easy to count): the trip, a menu
// save, back to a child and to an adult again; the most life after each.
// pins: Market|the Master Sword's pedestal = Obj_Heart_Container
// needs: rando_master_sword=1
// within: 400
import { flags, state } from "longshot/game";
import { save } from "longshot/storage";
import player from "longshot/player";
import { PULL_SPOT, atSword } from "./src/swordpull.ts";
import { age, control, quiet, go, judge, note, press, pressUntil, turn, until, wait, type Step } from "./scn_lib.ts";

const PED = {{check:The Master Sword's pedestal: the first trip through time}} as { folder: string; face: [number, number, number] };
const most = () => flags.get("PlayerStatus.MaxLife");
const now = () => [most(), state().age, save.get("pedestal")];
let after = 0;
const trip = (to: "adult" | "child"): Step[] => [
  go("the pedestal", PED.folder, [PULL_SPOT.x, PULL_SPOT.y, PULL_SPOT.z], to === "adult" ? "C" : "A"), turn(PED.face), wait(2),
  until("at the sword", () => { const p = player.state()?.position; return !!p && atSword(state().map, p.x, p.z); }, 5),
  press("A"), until(`now ${to}`, () => state().age === to, 60, true),
  until("in play", () => state().mode === "play" && !state().loading, 60, true), wait(6),
];
const menu: Step[] = [press("Plus"), wait(2), press("R"), wait(1.2), press("R"), wait(1.2), press("A"), wait(2), press("Up"), wait(0.8), press("A"), wait(4),
  pressUntil("back in play", ["B"], () => state().mode === "play", 2, 20), wait(3)];
const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("most life, age, record at the start", now),
  ...trip("adult"),
  note("after the first trip", now),
  { say: "the most life kept", done: () => { after = most(); return true; } },
  ...menu,
  note("after the menu save", now),
  ...trip("child"), note("back to a child", now),
  ...trip("adult"), note("an adult again", now),
  judge("the pedestal's item given once", () => (most() === after ? true : `most life ${after} after the first trip, ${most()} now`)),
];
export default steps;
