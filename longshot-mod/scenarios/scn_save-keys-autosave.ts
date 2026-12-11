// A small key counted from outside its dungeon, then an autosave and a restart (Longshot #3766, its Still to test: "an
// autosave instead of a menu save"). As scn_save-keys, but no menu save: the Forest Temple's key from Goron City's
// chest #1 is counted (the mod raises SmallKeyNum 0 -> 1 with game.flags.set), then Go there travels to Kakariko (a
// change of map: the game autosaves as it arrives; the run's log shows it as "fs: save: published"), and Longshot's
// relaunch starts a new process that loads the newest save (the test profile skips the title). After: the count again.
// On Longshot main the counter's write skips the game's Int adder, so the save keeps 0; with #3766 it keeps 1.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// pins: Goron City: Chest (blue rupee) #1 = Item_Dungeon_SmallKey@ForestTemple#3
// needs: rando_keys=2 rando_keyrings=0
// within: 900
// skip: Go there's trip does not autosave (seen 2026-12-10: the restart loaded an older slot; scn_save-restart says the same): it needs Link walked through a real doorway first
import { flags, state } from "longshot/game";
import { save } from "longshot/storage";
import { age, control, go, quiet, judge, note, relaunch, shot, until, wait, type Step } from "./scn_lib.ts";
import { chest, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const KEYS = "DungeonInfo.ForestTemple.SmallKeyNum";
const now = () => [flags.get(KEYS), save.slot(), state().map];
const inPlay = (words: string, s = 60): Step => until(words, () => state().mode === "play" && !state().loading, s, true);

const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  inPlay("in play", 30),
  ...chest(ALL, "KokiriForest", "Chest (blue rupee), by the Lost Woods exit #3", "TBox_Rupee_Red"),
  ...chest(ALL, "GoronCity", "Chest (blue rupee) #1", "Item_Dungeon_SmallKey"),
  wait(3),
  note("keys, slot, map after the chest", now),
  judge("the key is counted", () => (flags.get(KEYS) === 1 ? true : `the count is ${flags.get(KEYS)}`)),
  go("Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8], "C"),
  inPlay("in play in Kakariko", 60),
  wait(10), shot("kakariko"),
  note("keys, slot, map before the restart", now),
  relaunch(),
];

/** in the new process, once the newest save (the autosave) is loaded */
export const after: Step[] = [
  inPlay("in play after the restart", 120),
  wait(5), shot("after-restart"),
  note("keys, slot, map after the restart", now),
  judge("the autosave was loaded (Link in Kakariko)", () => (/Kakariko/.test(state().map ?? "") ? true : `the map is ${state().map}`)),
  judge("the autosave kept the key", () => (flags.get(KEYS) === 1 ? true : `the count is ${flags.get(KEYS)}`)),
];
export default steps;
