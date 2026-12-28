// @way2-check suite=rules needs=data seconds=15 why="bug 760 (pots shuffled): Goron City's pot in Medigoron's room asks what opens the four cracked walls before it"
// Goron City's pot in Medigoron's room stands in the adult's map behind four cracked walls in a row
// (366a98c0, c24555c7, c20bc61a, 78d7ea19), which a bomb or the Hammer opens. Its row, borrowed from the Skulltula on the
// city's middle platform, let the Master Sword do. (The bomb flowers beside the first wall: not seen, not counted.) The
// child's pot on the same spot has a row of its own that names the walls.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

type Atom = { w?: string, l?: number, e?: string };
const say = (w: any) => w.a.join(" + ") || "nothing";
const files = new Map<string, string[]>();
for (const f of raw.world as any[]) for (const x of f.actors) files.set(x.h, [...(files.get(x.h) ?? []), f.rel]);
const POT = "bdfa5f6193eb849b", CHILDS = "45a78b80847f72ae", walls: string[] = [], pots = { ways: 0, lines: 0, own: 0, same: 0, judged: 0, child: 0 };
assert.ok(files.get(POT)!.every((f) => /GoronCity_Adult_/.test(f)) && files.get(CHILDS)!.every((f) => /GoronCity_Child_/.test(f)));
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_door: 1 }, { rando_open_door: 0 }, { rando_songs: 0 }, { rando_master_sword: 1, rando_open_door: 1 }, { rando_entrances: 4, rando_adult_doors: 3 }, { rando_start_items: "KS,HS" }]) for (const noLogic of [false, true]) {
  const settings = { ...presetSettings(g, noLogic), rando_pots: 1, ...more } as any, who = `preset ${g}${noLogic ? " No Logic" : ""} ${JSON.stringify(more)}`;
  const run = observe69(1, settings) as any, lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]), input = noLogic ? null : (huntOne(1, settings) as any).seedInput, places = input && judge(raw, input).places as any;
  for (const [what, rule] of [["its rule", run.made.needs.get(POT)], ["its Tracker line", lines.get(POT)], ["its own rule", run.made.heartAsks(POT)]] as [string, any][]) {
    // (each is there in every seed that shuffles the pots: a line that is missing would hide what the Tracker says)
    if (rule == null) { walls.push(`${who}: ${what} is missing`); continue; }
    if (what === "its rule") pots.ways += waysOf(rule).length; else if (what === "its Tracker line") pots.lines++; else pots.own++;
    const loose = (waysOf(rule) as any[]).find((w) => !w.has(run.raw.BB) && !w.has("Item_Hammer"));
    if (loose) walls.push(`${who}: ${what} opens no wall: ${say(loose)}`);
  }
  // (and the Tracker says what the maker asks, way for way)
  const text = (r: any) => (waysOf(r) as any[]).map((w) => [...w.a].sort().join("+")).sort().join(" | "), rule = run.made.needs.get(POT), line = lines.get(POT);
  if (rule != null && line != null) { pots.same++; if (text(rule) !== text(line)) walls.push(`${who}: the maker asks ${text(rule)}, the Tracker says ${text(line)}`); }
  if (!places) continue;
  const at = places.get(POT), child = places.get(CHILDS);
  if (at) { pots.judged++; if (!at.ways.length || !at.ways.every((w: Atom[]) => w.some((x) => x.w === "Bomb Bag" || x.w === "Megaton Hammer"))) walls.push(`${who}: the judge has a way that opens no wall`); }
  if (child) { pots.child++; if (!child.ways.every((w: Atom[]) => w.some((x) => x.w === "Bomb Bag" || x.w === "Progressive Strength Upgrade"))) walls.push(`${who}: the child's pot has a way that opens no wall`); }
}
assert.deepEqual(walls.slice(0, 8), [], walls.length + " problems at the pot behind the cracked walls");
assert.ok(pots.ways >= 56 && pots.lines === 56 && pots.own === 56 && pots.same === 56 && pots.judged === 28 && pots.child === 28, JSON.stringify(pots));
console.log("cracked_walls: ok", JSON.stringify(pots));
