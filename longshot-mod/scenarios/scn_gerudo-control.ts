// The Gerudo's Card on Longshot (Willow Woods's oot_gerudo_card, bug 189, the coverage table's "to check"): an adult with
// the Card put before a fortress guard: is he caught? gerudo-control leaves the quest as it is; gerudo-set first sets
// Step_SageOfSpirit to Step02 by flags.set.
import { list } from "longshot/actors";
import { flags, state } from "longshot/game";
import player from "longshot/player";
import { age, control, quiet, give, go, note, put, shot, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number] };
const C = ({{checks}} as Check[]).find((c) => c.folder === "GerudoFortress" && c.name === "Chest (red rupee)")!;
const SET = false;
const STEP02 = 240843480;
const where = () => { const p = player.state()?.position; return [state().mode, state().map, p ? [p.x, p.y, p.z].map((v) => +v.toFixed(0)) : null]; };
const guards = () => { const p = player.state()?.position; return p ? list({ near: { position: p, within: 150 }, nearest: true, limit: 200 }).filter((a) => /Gerudo|Hylia_01[0-9]/i.test((a.type ?? "") + (a.file ?? "")) && a.position) : []; };
let g: [number, number, number] | null = null;

const steps: Step[] = [
  control(), ...quiet(), age("adult"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  give("Item_Token_Gerudo"),
  wait(2),
  note("the quest's step, its steps", () => [flags.enumValue("Step_SageOfSpirit"), flags.enumValues("Step_SageOfSpirit").slice(0, 5)]),
  ...(SET ? [note("flags.set Step_SageOfSpirit = Step02", () => flags.set("Step_SageOfSpirit", STEP02)), wait(1),
    note("the quest's step after", () => flags.enumValue("Step_SageOfSpirit"))] : []),
  go(C.name, C.folder, C.at, C.ages),
  soft(control(1, 30)),
  note("arrived", where),
  note("Gerudo near", () => guards().slice(0, 12).map((a) => [a.file, [a.position!.x, a.position!.y, a.position!.z].map((v) => +v.toFixed(0))])),
  { say: "the nearest Gerudo", done: () => { const a = guards()[0]; if (a) g = [a.position!.x, a.position!.y, a.position!.z]; return true; } },
  soft(put(() => (g ? [g[0] + 2.5, g[1] + 0.3, g[2]] as [number, number, number] : null), "2.5 m from the nearest Gerudo")),
  wait(2), shot("by-the-guard"), note("by the guard", where),
  wait(6), note("6 s later", where),
  wait(8), shot("after"), note("14 s later", where),
  note("the quest's step at the end", () => flags.enumValue("Step_SageOfSpirit")),
];
export default steps;
