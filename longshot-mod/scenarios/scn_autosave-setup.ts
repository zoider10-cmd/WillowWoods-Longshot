// The setup for the owner's autosave check of Longshot #3766 (2026-12-10): run with --keep; the Forest Temple's key from
// Goron City's chest #1 counted (the mod raises SmallKeyNum 0 -> 1 with game.flags.set), then the game is the owner's:
// they walk Link out through a real doorway (the game autosaves there; Go there's trip doesn't), then load that autosave
// from the pause menu (a restart's skip-title loads the profile's own slot, not the autosave), and the count is read
// again.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// pins: Goron City: Chest (blue rupee) #1 = Item_Dungeon_SmallKey@ForestTemple#3
// needs: rando_keys=2 rando_keyrings=0
// within: 300
import { flags, state } from "longshot/game";
import { save } from "longshot/storage";
import { age, control, quiet, judge, note, release, wait, type Step } from "./scn_lib.ts";
import { chest, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const KEYS = "DungeonInfo.ForestTemple.SmallKeyNum";

const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  ...chest(ALL, "GoronCity", "Chest (blue rupee) #1", "Item_Dungeon_SmallKey"),
  wait(3),
  note("keys, slot, map with the key taken", () => [flags.get(KEYS), save.slot(), state().map]),
  judge("the key is counted", () => (flags.get(KEYS) === 1 ? true : `the count is ${flags.get(KEYS)}`)),
  release(),
];
export default steps;
