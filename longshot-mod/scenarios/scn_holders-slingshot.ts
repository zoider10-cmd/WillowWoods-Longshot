// A Slingshot got with no Bullet Bag comes with one (25a7177d, src/holders.ts; Willow Woods bug 22): a Slingshot from a chest or shelf shot nothing.
import { give, hasAny, skipIf, until, wait, type Step } from "./scn_lib.ts";
import { SLINGSHOTS, SEED_BAGS } from "./src/holders.ts";

const steps: Step[] = [
  skipIf("this save holds a Bullet Bag already", () => hasAny(SEED_BAGS)),
  skipIf("this save holds a Slingshot already (the mod gave its holder then, or will now)", () => hasAny(SLINGSHOTS)),
  give("Item_Range_SlingShot"),
  wait(2),
  until("a Bullet Bag given", () => hasAny(SEED_BAGS), 10),
];
export default steps;
