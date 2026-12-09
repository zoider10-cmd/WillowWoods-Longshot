// Rechecks a report for Longshot's makers (share/longshot-bug-report-2026-12-08.md part 2): on 4.0 a reward by
// placement (rules.rewards, where.location) did not change a chest's item. Here the location is the id items.checked
// names (the docs' form), set before the chest's map is loaded again: a Kokiri Forest chest of the item test seed
// (TBox_DekuNutBundle) is to give the Boomerang. Link is taken to Kakariko first, so the forest loads after the rule.
// within: 300
import { rewards } from "longshot/rules";
import { held } from "longshot/items";
import { age, control, quiet, go, put, turn, press, shot, note, soft, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face: [number, number, number] };
const ALL = {{checks}} as Check[];
const near = (folder: string, p: [number, number, number]) =>
  ALL.find((c) => c.folder === folder && c.face && Math.hypot(c.face[0] - p[0], c.face[1] - p[1], c.face[2] - p[2]) < 0.3);
const c = near("KokiriForest", [-49.3, 112.3, -40.9])!;
const k = near("KakarikoVillage", [-41.7, 79.7, 11.4])!;
const GIVE = "Item_Boomerang";   // (a real actor: Item_Bottle_Empty is no actor of this game)
let made: unknown = null;
const what = () => ({ boomerang: held(GIVE), nuts: held("Item_DekuNut"), nutBag: held("Item_NutBag_Small") });

const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  note("the chest", () => c ? `${c.name} id ${c.id}` : "NOT FOUND"),
  { say: "reward added by id", done: () => { try { made = rewards.add({ where: { location: c.id }, give: { item: GIVE } }) ? "added" : "no rule"; } catch (e) { made = `threw ${e}`; } return true; }, within: 2 },
  note("reward", () => made),
  soft(go(k.name, k.folder, k.at, k.ages)), control(2, 40),
  note("before", what),
  soft(go(c.name, c.folder, c.at, c.ages)),
  soft(put(() => { const d = Math.hypot(c.at[0] - c.face[0], c.at[2] - c.face[2]) || 1;
    return [c.face[0] + ((c.at[0] - c.face[0]) / d) * 0.9, c.at[1], c.face[2] + ((c.at[2] - c.face[2]) / d) * 0.9]; })),
  soft(turn(c.face)),
  wait(1), press("A"), wait(3), shot("reward-get"),
  soft(control(2, 40)), wait(2),
  note("after", what),
];
export default steps;
