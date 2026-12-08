// A grant of another seed given again (src/staleguard.ts; the owner 2026-12-08, Longshot's shared grant file): a
// Boomerang granted with a key naming seed 1, not the test copy's: the guard takes it back, and says so in the log.
// expect-log: staleguard: Item_Boomerang x1 of start:1:Item_Boomerang:\d+ taken back
// within: 60
import { state } from "longshot/game";
import { grant } from "longshot/items";
import { has, skipIf, until, wait, type Step } from "./scn_lib.ts";

const key = `start:1:Item_Boomerang:${Date.now()}`;

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  skipIf("this save has a Boomerang already", () => has("Item_Boomerang") > 0),
  wait(3),   // (the guard's first look at what Link holds: no Boomerang)
  { say: "a Boomerang granted for seed 1", start: () => { void grant("Item_Boomerang", { key }); } },
  wait(2),
  until("the Boomerang taken back", () => has("Item_Boomerang") === 0, 15),
];
export default steps;
