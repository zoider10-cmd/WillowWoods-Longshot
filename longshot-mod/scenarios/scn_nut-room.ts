// How many nuts does the first nut bag hold? (scn_pot-bag: a second nut pot left 3 of 3.) A bag and a bundle given, then
// two more bundles: the count after each.
// within: 60
import { state } from "longshot/game";
import { held } from "longshot/items";
import { age, give, note, until, wait, type Step } from "./scn_lib.ts";
const n = () => [held("Item_DekuNut"), held("Item_NutBag_Small")];
const steps: Step[] = [
  age("child"), until("in play", () => state().mode === "play" && !state().loading, 30),
  note("at the start", n), give("Item_NutBag_Small"), wait(2), note("after the bag", n),
  give("TBox_DekuNutBundle"), wait(2), note("after one bundle", n),
  give("TBox_DekuNutBundle"), wait(2), note("after two", n),
  give("Item_DekuNut", 5), wait(2), note("after 5 nuts more", n),
];
export default steps;
