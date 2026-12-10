// Rechecks a report for Longshot's makers (share/longshot-bug-report-2026-12-08.md part 3): items.remove answered true
// while Longshot logged "took 0" for every remove the mod made. Plain grants, no pick-up scene, no family of ours
// (src/progressive.ts reacts to the game's own pick-ups only): each item granted, removed, and read at once and later.
// within: 120
import { state } from "longshot/game";
import { grant, held, remove } from "longshot/items";
import { note, until, wait, type Step } from "./scn_lib.ts";

const one = (item: string): Step[] => {
  let r: unknown = null;
  return [
    { say: `${item} granted`, start: () => { grant(item, { count: 1 }).catch(() => {}); }, done: () => true, within: 2 },
    until(`${item} held`, () => (held(item) ?? 0) >= 1, 15),
    wait(2),
    note(`${item} held before`, () => held(item)),
    { say: `${item} removed`, done: () => { try { r = remove(item); } catch (e) { r = `threw ${e}`; } return true; }, within: 2 },
    note(`${item} remove answered`, () => r),
    note(`${item} held at once`, () => held(item)),
    wait(3),
    note(`${item} held 3 s later`, () => held(item)),
  ];
};

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(1),
  ...one("Item_Boomerang"),
  ...one("Item_Hammer"),   // (not the Longshot: with Progressive items on it becomes the Hookshot first, progressive.ts; the retest 2026-12-10)
];
export default steps;
