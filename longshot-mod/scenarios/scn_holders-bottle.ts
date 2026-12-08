// A bottle got filled counts as a bottle (25a7177d, src/holders.ts; Willow Woods bug 187): Talon's milk never set
// IsGet.Item_Bottle, which the bean-soil Gold Skulltulas wait for (Soil Skulltulas without bugs).
// needs: rando_soil_bottle=1
import { flags } from "longshot/game";
import { grant } from "longshot/items";
import { flag, has, hasAny, note, skipIf, until, wait, type Step } from "./scn_lib.ts";
import { BOTTLE_GOT, BOTTLES } from "./src/holders.ts";

let given = "not answered";
const steps: Step[] = [
  skipIf("this save has IsGet.Item_Bottle already", () => flag(BOTTLE_GOT) === 1),
  note("the flag in this build's list, and its value", () => [flags.has(BOTTLE_GOT), flag(BOTTLE_GOT)]),
  // (the give asked and not waited for: seen 2026-12-07, it once resolved with no bottle held, and once not in 20 s)
  { say: "give Item_Bottle_Milk (not waited for)", start: () => grant("Item_Bottle_Milk").then((r) => { given = `${r}`; }, (e) => { given = `refused: ${e}`; }) },
  wait(4),
  note("the give's answer, milk held, any bottle held", () => [given, has("Item_Bottle_Milk"), hasAny(BOTTLES)]),
  skipIf("the give made no bottle (Longshot gives no milk bottle this way): Talon's milk in play is the test", () => !hasAny(BOTTLES)),
  until("IsGet.Item_Bottle set", () => flag(BOTTLE_GOT) === 1, 10),
];
export default steps;
