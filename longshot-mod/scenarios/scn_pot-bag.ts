// A pot giving nuts, then another, from a new game with no nut bag (Willow Woods's bug 139, the coverage table's "to
// check": a bag-giving pot's get scene played again and again once Link held the bag, until he left the area). The first
// pot's nuts come with their first bag (pots.ts bundleBagless, holders.ts); then 12 s in the Market with the bag held:
// Link stays in play; then the second pot's nuts are the game's own.
// pins: Market: Pot #1 = TBox_DekuNutBundle
// pins: Market: Pot #2 = TBox_DekuNutBundle
// within: 300
import { state } from "longshot/game";
import { held } from "longshot/items";
import { age, control, quiet, judge, note, until, wait, type Step } from "./scn_lib.ts";
import { pot, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const have = () => [held("Item_DekuNut"), held("Item_NutBag_Small")];
let movies = 0, looks = 0;
const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("nuts, nut bag at the start", have),
  ...pot(ALL, "Market", "Pot #1", "TBox_DekuNutBundle"),
  wait(3),
  note("nuts, nut bag after the first pot", have),
  judge("the first pot's nuts came with a bag", () => ((held("Item_NutBag_Small") ?? 0) > 0 && (held("Item_DekuNut") ?? 0) > 0 ? true : `nuts ${held("Item_DekuNut")}, bag ${held("Item_NutBag_Small")}`)),
  { say: "12 s in the Market with the bag: no scene plays again", done: () => { looks++; if (state().mode !== "play") movies++; return looks > 12 * 60; }, within: 30, anyMode: true },
  judge("no get scene played again", () => (movies < 30 ? true : `${movies} frames of ${looks} were not play`)),
  ...pot(ALL, "Market", "Pot #2", "TBox_DekuNutBundle"),
  wait(3),
  note("nuts, nut bag after the second pot", have),
];
export default steps;
