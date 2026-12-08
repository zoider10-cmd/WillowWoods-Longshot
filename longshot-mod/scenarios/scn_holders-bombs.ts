// Bombs got before the Bomb Bag are taken again: no empty 0/0 slot (25a7177d, src/holders.ts; Willow Woods bug 42).
// The game's own give may hand out no bombs without a bag (then nothing is left to take): the note after the give says
// which, and the report's holders line ("bombs taken") shows the mod took some.
import { give, has, hasAny, note, skipIf, until, wait, type Step } from "./scn_lib.ts";
import { BOMB_BAGS } from "./src/holders.ts";

const steps: Step[] = [
  skipIf("this save holds a Bomb Bag", () => hasAny(BOMB_BAGS)),
  give("Item_Bomb", 5),
  note("bombs held right after the give", () => has("Item_Bomb")),
  // (2026-12-07: none held right after it, with no bag: the game's give hands out no bombs then, and nothing is left to
  // take. A SKIP that says so; bombs from a check before the bag, in play, are the test then.)
  skipIf("the give made no bombs without a bag: bombs from a check before the bag, in play, are the test", () => has("Item_Bomb") === 0),
  wait(1),
  until("no bombs held (taken again, or never given)", () => has("Item_Bomb") === 0, 10),
];
export default steps;
