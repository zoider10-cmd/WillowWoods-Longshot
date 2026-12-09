// Key rings in every kind of spot that may hold one (chest, pot, Gold Skulltula), Key rings on: each dungeon's ring (its
// small key #1 of the shuffle) got, pictured beside Link and held up (its size), counted as all of its dungeon's keys and
// ticked (dungeon_items_lib.ts). The owner, 2026-12-09.
// needs: rando_keys=2 rando_boss_keys=1 rando_maps=1 rando_keyrings=1
// pins: Kokiri Forest: Chest (blue rupee), by the Lost Woods exit #1 = Item_Dungeon_SmallKey@ForestTemple#1
// pins: Market: Pot #1 = Item_Dungeon_SmallKey@FireTemple#1
// pins: Kokiri Forest: Gold Skulltula, bean soil = Item_Dungeon_SmallKey@ShadowTemple#1
// within: 1500
import { state } from "longshot/game";
import { age, control, quiet, setFlag, until, wait, type Step } from "./scn_lib.ts";
import { chest, pot, skull, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  setFlag("IsGet.Item_Bottle", 1),   // (the bean-soil Skulltulas come out once a bottle is got, bug 261)
  wait(2),
  ...chest(ALL, "KokiriForest", "Chest (blue rupee), by the Lost Woods exit #1", "Item_Dungeon_SmallKey"),
  ...pot(ALL, "Market", "Pot #1", "Item_Dungeon_SmallKey"),
  ...skull(ALL, "KokiriForest", "Gold Skulltula, bean soil", "Item_Dungeon_SmallKey"),
];
export default steps;
