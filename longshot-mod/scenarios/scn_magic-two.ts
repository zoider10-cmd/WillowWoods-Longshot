// Two Gifts of Doubled Magic got the real way, from a chest and a pot (src/magic.ts counts the gifts held: one is the first
// meter, 240, two the doubled one, 480; bug 254). scn_magic-count's second grant by the mod API left one held and the
// meter at 240 (2026-12-09): does the pouch hold a second one when the game gives it? The meter and the count are noted
// after each chest.
// needs: rando_magic=1
// pins: Kokiri Forest: Chest (blue rupee), by the Lost Woods exit #2 = Item_FairyBless_MPDouble
// pins: Market: Pot #2 = Item_FairyBless_MPDouble
// within: 300
import { flags, state } from "longshot/game";
import { held } from "longshot/items";
import { age, control, quiet, judge, note, until, wait, type Step } from "./scn_lib.ts";
import { chest, pot, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const MAX = "PlayerStatus.MPMax", DOUBLE = "Item_FairyBless_MPDouble";
const now = () => [held(DOUBLE), flags.has(MAX) ? flags.get(MAX) : null];

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("Doubled Magic held, the meter, at the start", now),
  // (a run's first chest is never opened by these steps: a chest of no matter first)
  ...chest(ALL, "KokiriForest", "Chest (blue rupee), by the Lost Woods exit #3", "TBox_Rupee_Red"),
  ...chest(ALL, "KokiriForest", "Chest (blue rupee), by the Lost Woods exit #2", DOUBLE),
  wait(4),
  note("Doubled Magic held, the meter, after the first", now),
  judge("one gift: the first meter, 240", () => (flags.get(MAX) === 240 ? true : `the meter is ${flags.get(MAX)}`)),
  ...pot(ALL, "Market", "Pot #2", DOUBLE),
  wait(6),
  note("Doubled Magic held, the meter, after the second", now),
  judge("two gifts: the doubled meter, 480", () => (flags.get(MAX) === 480 ? true : `the meter is ${flags.get(MAX)}, ${held(DOUBLE)} held`)),
];
export default steps;
