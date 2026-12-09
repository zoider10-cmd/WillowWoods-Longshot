// Dungeon items in every kind of spot that may hold one (chest, pot, Gold Skulltula), Key rings off: a small key, a Boss
// Key, a map and a compass in each, got, pictured beside Link and held up (their sizes), counted for their dungeon and
// ticked (dungeon_items_lib.ts). The owner, 2026-12-09.
// needs: rando_keys=2 rando_boss_keys=1 rando_maps=1 rando_keyrings=0
// pins: Goron City: Chest (blue rupee) #2 = Item_Dungeon_Compass@DodongoCavern
// pins: Kokiri Forest: Chest (blue rupee), by the Lost Woods exit #2 = Item_Dungeon_BossKey@InsideGanonCastle
// pins: Kakariko Village: Chest (blue rupee) = Item_Dungeon_Map@InsideTheDekuTree
// pins: Goron City: Chest (blue rupee) #1 = Item_Dungeon_SmallKey@ForestTemple#3
// pins: Market: Pot #1 = Item_Dungeon_SmallKey@FireTemple#2
// pins: Market: Pot #2 = Item_Dungeon_BossKey@ForestTemple
// pins: Market: Pot #4 = Item_Dungeon_Map@DodongoCavern
// pins: Market: Pot #5 = Item_Dungeon_Compass@InsideTheDekuTree
// pins: Kokiri Forest: Gold Skulltula, bean soil = Item_Dungeon_SmallKey@ShadowTemple#2
// pins: Lost Woods: Gold Skulltula, bean soil #1 = Item_Dungeon_Map@ForestTemple
// pins: Lost Woods: Gold Skulltula, bean soil #2 = Item_Dungeon_BossKey@FireTemple
// pins: Graveyard: Gold Skulltula, bean soil, by the Kakariko Village exit = Item_Dungeon_Compass@FireTemple
// within: 1500
import { state } from "longshot/game";
import { age, control, quiet, setFlag, until, wait, type Step } from "./scn_lib.ts";
import { chest, pot, skull, warmUp, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  setFlag("IsGet.Item_Bottle", 1),   // (the bean-soil Skulltulas come out once a bottle is got, bug 261)
  wait(2),
  // (a run's first chest is never opened by these steps, whichever it is: a chest of no matter first)
  ...chest(ALL, "KokiriForest", "Chest (blue rupee), by the Lost Woods exit #3", "TBox_Rupee_Red"),
  ...chest(ALL, "GoronCity", "Chest (blue rupee) #1", "Item_Dungeon_SmallKey"),
  ...chest(ALL, "KokiriForest", "Chest (blue rupee), by the Lost Woods exit #2", "Item_Dungeon_BossKey"),
  ...chest(ALL, "KakarikoVillage", "Chest (blue rupee)", "Item_Dungeon_Map"),
  ...chest(ALL, "GoronCity", "Chest (blue rupee) #2", "Item_Dungeon_Compass"),
  ...pot(ALL, "Market", "Pot #1", "Item_Dungeon_SmallKey"),
  ...pot(ALL, "Market", "Pot #2", "Item_Dungeon_BossKey"),
  ...pot(ALL, "Market", "Pot #4", "Item_Dungeon_Map"),
  ...pot(ALL, "Market", "Pot #5", "Item_Dungeon_Compass"),
  ...skull(ALL, "KokiriForest", "Gold Skulltula, bean soil", "Item_Dungeon_SmallKey"),
  ...skull(ALL, "LostWood", "Gold Skulltula, bean soil #1", "Item_Dungeon_Map"),
  ...skull(ALL, "LostWood", "Gold Skulltula, bean soil #2", "Item_Dungeon_BossKey"),
  ...skull(ALL, "Graveyard", "Gold Skulltula, bean soil, by the Kakariko Village exit", "Item_Dungeon_Compass"),
];
export default steps;
