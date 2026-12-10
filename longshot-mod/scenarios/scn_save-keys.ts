// A small key counted from outside its dungeon, then a menu save and a reload (bug 282, 2026-12-09: Longshot keeps no
// storage.save data with a menu save; keys.ts adds a key for each done check its record does not have). The Forest
// Temple's key from Goron City's chest #1: counted once; saved by the pause menu; the menu's Load of the top
// (newest) save; the count read again after the reload.
// pins: Goron City: Chest (blue rupee) #1 = Item_Dungeon_SmallKey@ForestTemple#3
// needs: rando_keys=2 rando_keyrings=0
// within: 400
import { flags, state } from "longshot/game";
import { save } from "longshot/storage";
import { age, control, quiet, judge, note, press, pressUntil, shot, until, wait, type Step } from "./scn_lib.ts";
import { chest, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const KEYS = "DungeonInfo.ForestTemple.SmallKeyNum";
const now = () => [flags.get(KEYS), save.slot(), save.get("keysGiven")];
let after = 0;
const menuTo = (label: string, downs: number): Step[] => [
  press("Plus"), wait(2), press("R"), wait(1.2), press("R"), wait(1.2),
  ...Array.from({ length: downs }, () => [press("Down"), wait(0.6)]).flat(),
  press("A"), wait(2), shot(`${label}-asked`),
];
const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  ...chest(ALL, "KokiriForest", "Chest (blue rupee), by the Lost Woods exit #3", "TBox_Rupee_Red"),
  ...chest(ALL, "GoronCity", "Chest (blue rupee) #1", "Item_Dungeon_SmallKey"),
  wait(3),
  note("keys, slot, record after the chest", now),
  { say: "the count kept", done: () => { after = flags.get(KEYS); return true; } },
  ...menuTo("save", 0), press("Up"), wait(0.8), press("A"), wait(4), shot("saved"),
  pressUntil("back in play after the save", ["B"], () => state().mode === "play", 2, 20),
  wait(3), note("keys, slot, record after the save", now),
  // (loaded by the menu's Load, the top save: the newest. Through the Title Screen, skip-title loaded its own slot, an
  //  older one, seen in scn_save-reload 2026-12-10)
  ...menuTo("load", 1),
  press("A"), wait(1.5), press("Up"), wait(0.8), press("A"), wait(2),
  until("the load begun", () => state().mode !== "paused" || state().loading, 20, true),
  until("the save loaded again", () => state().mode === "play" && !state().loading, 90, true),
  wait(8), shot("reloaded"),
  note("keys, slot, record after the reload", now),
  judge("the key is counted once", () => (flags.get(KEYS) === after ? true : `${after} before the save, ${flags.get(KEYS)} after the reload`)),
];
export default steps;
