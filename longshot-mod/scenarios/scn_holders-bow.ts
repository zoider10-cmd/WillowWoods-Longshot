// A bow got with no quiver comes with one (25a7177d, src/holders.ts; Willow Woods bug 22): a bow from a chest or shelf shot nothing.
import { give, hasAny, skipIf, until, wait, type Step } from "./scn_lib.ts";
import { BOWS, QUIVERS } from "./src/holders.ts";

const steps: Step[] = [
  skipIf("this save holds a quiver already", () => hasAny(QUIVERS)),
  skipIf("this save holds a bow already (the mod gave its holder then, or will now)", () => hasAny(BOWS)),
  give("Item_Range_Bow"),
  wait(2),
  until("a quiver given", () => hasAny(QUIVERS), 10),
];
export default steps;
