// The game fixes mod (2026-12-10, five mods made one: willow-woods-fixes) and the code patches mod with the tunics'
// patch in it: on a seed made with each part's setting, each part is on (the game's log says so: "game fixes: on for
// this seed: ..."), and what can be seen of them here is: Kakariko's gate open for a child (story steps), Ganon's
// Castle bridge Open (its rainbow marked played), and the Scarecrow's Song Link's. Young Link's boots and tunics are
// given to see the game take them with the patch on (their look, the owner's to check by hand).
// needs: rando_ganon_bridge=1
// needs: rando_letter=2
// needs: rando_ageless_items=1
// needs: rando_ageless_tunics=1
// needs: rando_fast_crawl=1
// needs: rando_free_scarecrow=1
// needs: rando_pots=1
import { running } from "longshot/mods";
import { age, control, expect, flag, give, has, judge, note, until, wait, type Step } from "./scn_lib.ts";

const steps: Step[] = [
  control(),
  // (the gate's and the bridge's flags are the Willow Woods mod's too, as a seed's open flags: the fixes mod must run)
  expect("the game fixes mod runs (accepted in the Mods tab)", () => running("willowwoods/game-fixes")),
  age("child"),
  control(),
  wait(3),
  until("Kakariko's gate open for a child (story steps: Kakariko gate Open)", () => flag("Npc_Hylia_Soldier_003_GateOpen") === 1, 15),
  until("Ganon's Castle bridge Open (story steps: the rainbow marked played)", () => flag("HavePlayedEvent.GanonCastle_Adult_Field_Rainbow") === 1, 15),
  expect("the Scarecrow's Song is Link's", () => flag("IsGet.Item_Melody_ScarecrowSong") === 1),
  give("Armor_Adult_HeavyBoot"),
  give("Armor_Adult_Goron"),
  wait(2),
  judge("young Link holds the Iron Boots and the Goron Tunic", () => has("Armor_Adult_HeavyBoot") > 0 && has("Armor_Adult_Goron") > 0 || `boots ${has("Armor_Adult_HeavyBoot")}, tunic ${has("Armor_Adult_Goron")}`),
  note("the boots' and the tunic's flags", () => ({ boots: flag("IsGet.Armor_Adult_HeavyBoot"), tunic: flag("IsGet.Armor_Adult_Goron") })),
];
export default steps;
