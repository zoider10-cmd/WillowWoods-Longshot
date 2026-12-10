// A nut pot broken with the nut bag held and room in it (scn_pot-bag, 2026-12-09: the second nut pot left 3 nuts of 3 and
// nothing lay there). The bag and 3 nuts given, Market Pot #2 (nuts) broken: every new actor near it, the nuts and the
// rupees before and after.
// pins: Market: Pot #2 = TBox_DekuNutBundle
// within: 200
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import { held } from "longshot/items";
import player from "longshot/player";
import { age, control, quiet, give, go, judge, note, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; potActor?: string };
const C = ({{checks}} as Check[]).find((c) => c.folder === "Market" && c.name === "Pot #2")!;
const at = { x: C.at[0], y: C.at[1], z: C.at[2] };
const near = () => list({ near: { position: at, within: 8 }, nearest: true, limit: 128 });
const have = () => [held("Item_DekuNut"), held("Item_NutBag_Small"), player.state()?.rupees];
let seen = new Set<string>(), nuts0 = 0;
const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  give("Item_NutBag_Small"), wait(2), give("TBox_DekuNutBundle"), wait(2),
  note("nuts, bag, rupees before", have),
  go(C.name, C.folder, C.at, C.ages), soft(control(1, 30)), wait(2),
  { say: "what is near noted", done: () => { seen = new Set(near().map((a) => a.key)); nuts0 = held("Item_DekuNut") ?? 0; return true; } },
  soft({ say: "the pot hit until it breaks", done: () => {
    const q = near().find((a) => a.file === C.potActor), m = list({ type: "Player", limit: 1 })[0];
    if (!q) return true;
    if (m) damage(q.actor, 10, m.actor);
    return false;
  }, within: 15, anyMode: true }),
  wait(1),
  note("new actors near 1 s after the break", () => near().filter((a) => !seen.has(a.key)).map((a) => [a.type, a.file])),
  wait(5),
  note("new actors near 6 s after", () => near().filter((a) => !seen.has(a.key)).map((a) => [a.type, a.file])),
  note("nuts, bag, rupees after", have),
  judge("the pot's nuts came", () => ((held("Item_DekuNut") ?? 0) > nuts0 || near().some((a) => !seen.has(a.key) && /Nut/.test(a.file ?? "")) ? true : `nuts ${nuts0} -> ${held("Item_DekuNut")}, none lying`)),
];
export default steps;
