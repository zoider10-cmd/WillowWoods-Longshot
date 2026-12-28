// @way2-check suite=rules needs=data seconds=15 why="every Gold Skulltula the Hookshot list names asks for it by its own rule too, the one the token count reads"
// HOOK_SKULLS names the Gold Skulltulas that need the Hookshot (or the Longshot). A Skulltula's own rule (skullAsks) is
// what the counted tokens and the Tracker read when the Skulltula is not a shuffled check. The step that adds the
// Hookshot to it sat BEFORE the overworld's own routes, which replace the rule for every overworld Skulltula: so an
// overworld entry of the list could lose its Hookshot on that path.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const problems: string[] = [];
let looked = 0;
for (const [name, settings] of [["Standard", presetSettings(2, false)], ["Beginner", presetSettings(1, false)],
  ["Standard, Gold Skulltulas not shuffled", { ...presetSettings(2, false), rando_skulltulas: 0 }]] as const) {
  const run = observe69(1, settings) as any;
  const HOOK = run.raw.HOOK as string, LONG = run.raw.LONG as string, also = run.raw.HOOK_OR as Map<string, string>;
  for (const h of run.raw.HOOK_SKULLS.a as string[]) {
    const s = run.w.skulls.get(h);
    if (!s) continue;
    for (const [who, rule] of [["own rule", run.made.skullAsks(h, s[0])], ["seed maker", run.made.needs.get(h)]] as const) {
      if (rule == null) continue;
      looked++;
      const loose = (waysOf(rule) as any[]).filter(w => !w.has(HOOK) && !w.has(LONG) && !(also.has(h) && w.has(also.get(h)!)));
      if (loose.length) problems.push(`${name}: Gold Skulltula ${h} in ${s[0]} (${who}) has a way with no Hookshot: ${loose[0].a.join(", ") || "nothing asked"}`);
    }
  }
}
assert.deepEqual(problems, []);
assert.ok(looked >= 24, "looked at " + looked);
console.log("hook_skulls: ok", looked);

// Bug 811: one of the list hangs 12.2 m from the best place to stand, on the bridge (11.7 to its hit box), and the longest pull
// of the plain Hookshot that was seen is 11.07 m from the shoulder. That it falls short there is not seen: to the strict side
// the Longshot, on every way, and so every pot that has its row. The others of the list keep "either one".
const FAR = "8325fea55edfbe97";
const near: string[] = [], met = { far: 0, pots: 0, others: 0, judged: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_pots: 1 }, { rando_open_door: 0 }, { rando_open_door: 1, rando_open_forest: 0 }, { rando_progressive: 0 }, { rando_skulltulas: 0 }, { rando_songs: 0, rando_pots: 1 }, { rando_start_items: "HS" }]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more } as any) as any, LONG = run.raw.LONG as string, who = `preset ${g} ${JSON.stringify(more)}`;
  const lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]);
  const like = [...(run.made.place.ruleAs ?? [])].filter(([, src]: any[]) => String(src).split("|").includes(FAR)).map(([pot]: any[]) => pot);
  for (const h of [FAR, ...like]) for (const [what, rule] of [["its rule", run.made.needs.get(h)], ["its Tracker line", lines.get(h)], ["its own rule", h === FAR ? run.made.skullAsks(h, "ZoraRiver") : null]] as [string, any][]) {
    if (rule == null) continue;
    met[h === FAR ? "far" : "pots"]++;
    const loose = (waysOf(rule) as any[]).find((w) => !w.has(LONG));
    if (loose) near.push(`${who}: ${h}, ${what} has a way without the Longshot: ${loose.a.join(" + ")}`);
  }
  for (const h of run.raw.HOOK_SKULLS.a as string[]) if (h !== FAR && run.made.needs.get(h) != null && (waysOf(run.made.needs.get(h)) as any[]).some((w) => w.has(run.raw.HOOK) && !w.has(LONG))) met.others++;
}
for (const g of [1, 2, 3]) {
  const seed = (huntOne(1, { ...presetSettings(g, false), rando_pots: 1 }) as any).seedInput, places = judge(raw, seed).places;
  const like = seed.potSources.filter(([, from]: [string, string[]]) => from.includes(FAR)).map(([pot]: [string]) => pot);
  for (const h of [FAR, ...like]) { met.judged++; if (!places.get(h).ways.length || !places.get(h).ways.every((w: any[]) => w.some((x) => x.w === "Progressive Hookshot" && x.l === 2))) near.push(`preset ${g}: the second judge lets the plain Hookshot do for ${h}`); }
}
assert.deepEqual(near.slice(0, 8), [], near.length + " problems at the river's far Skulltula");
assert.ok(met.far > 50 && met.others > 100 && met.judged >= 3, JSON.stringify(met));
console.log("hook_skulls: the river's far one ok", JSON.stringify(met));

// Bug 818: the Deku Tree's Skulltula on the vine wall over the basement pool hangs 4.8 m above the water, and about 7 m from
// the nearest dry rim. Its row, which it shares with the one on the gate, let a Bomb Bag alone do. That a bomb falls short is
// worked out, not seen: to the strict side something that shoots or flies, on every way. Nor Din's Fire (bug 868): the spider is
// some 8.4 m from where a child can stand, and how far the fire burns was never measured. Fire that is not shuffled is written
// in a rule as what its fountain takes, the Lullaby or bombs: no way of that kind either. The one on the gate asks no more than
// the climb that comes before both (bug 866, floor_web.ts): the Slingshot alone, the Boomerang alone.
const VINE = "df73f3739cef466b", GATE = "fad8931a0011e1d4", REACH = ["Item_Range_SlingShot", "Item_Boomerang", "Item_Range_Bow", "Item_Hookshot", "Item_Longshot"];
const vine: string[] = [], hung = { ways: 0, gate: 0, judged: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_skulltulas: 3 }, { rando_skulltulas: 0 }, { rando_skulltulas: 3, rando_quests: 1, rando_open_door: 1 }, { rando_skulltulas: 3, rando_entrances: 4, rando_adult_doors: 3, rando_open_door: 1 }, { rando_skulltulas: 3, rando_master_sword: 1, rando_open_door: 1 }, { rando_skulltulas: 3, rando_progressive: 0, rando_open_forest: 1 }]) for (const seed of [1, 2]) {
  const run = observe69(seed, { ...presetSettings(g, false), ...more } as any) as any, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  const lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]);
  for (const [what, rule] of [["its rule", run.made.needs.get(VINE)], ["its Tracker line", lines.get(VINE)], ["its own rule", run.made.skullAsks(VINE, "InsideTheDekuTree")]] as [string, any][]) for (const w of rule == null ? [] : waysOf(rule) as any[]) {
    hung.ways++;
    if (!REACH.some((i) => w.has(i))) vine.push(`${who}: ${what} has a way with nothing that reaches it: ${w.a.join(" + ")}`);
  }
  const gate = waysOf(run.made.skullAsks(GATE, "InsideTheDekuTree")) as any[], alone = (i: string) => gate.some((w) => w.has(i) && !REACH.some((j) => j !== i && w.has(j)));
  if (alone("Item_Range_SlingShot") && alone("Item_Boomerang")) hung.gate++;
}
for (const g of [1, 2, 3]) {
  const places = judge(raw, (huntOne(1, { ...presetSettings(g, false), rando_skulltulas: 3 }) as any).seedInput).places, arms = ["Slingshot", "Boomerang", "Bow", "Progressive Hookshot"], asked = (w: any[]): boolean => w.some((x) => arms.includes(x.w));
  hung.judged++;
  if (!places.get(VINE).ways.length || !places.get(VINE).ways.every(asked)) vine.push(`preset ${g}: the second judge lets a bomb or Din's Fire alone do for the vine's`);
  if (!["Slingshot", "Boomerang"].every((i) => places.get(GATE).ways.some((w: any[]) => !w.some((x) => arms.includes(x.w) && x.w !== i)))) vine.push(`preset ${g}: the second judge asks the gate's more than the climb and its row do`);
}
for (const seed of [140, 238]) { const h = huntOne(seed, presetSettings(1, false)) as any; if (!h.possible) vine.push(`Beginner ${seed}: cannot be finished: ${h.notMade ?? "the second judge finds no order"}`); }
assert.deepEqual(vine.slice(0, 8), [], vine.length + " problems at the vine's Skulltula");
assert.ok(hung.ways > 150 && hung.gate > 20 && hung.judged === 3, JSON.stringify(hung));
console.log("hook_skulls: the Deku Tree's vine ok", JSON.stringify(hung));

// Bugs 823 and 825: what matters is how the TOKEN is had, which stays where the Skulltula hung. The Spirit Temple's on the metal
// fence hangs over the chasm: the Boomerang alone brings it, a Slingshot only kills the spider. Zora's Domain's by the frozen
// falls hangs 11.5 m over the floor: a Hookshot, not the Bow. Neither is seen in the game: to the strict side.
const HELD: Array<[string, string, string[], string, string]> = [["9222e742b73d3d2c", "SpiritTemple", ["Item_Boomerang"], "Boomerang", "the metal fence's"],
  ["853b892663c0215d", "ZoraDomain", ["Item_Hookshot", "Item_Longshot"], "Progressive Hookshot", "the frozen falls'"]];
const tokens: string[] = [], taken = { ways: 0, judged: 0, none: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_skulltulas: 3 }, { rando_skulltulas: 0 }, { rando_skulltulas: 3, rando_open_door: 1 }, { rando_skulltulas: 3, rando_open_door: 0, rando_songs: 0 }, { rando_skulltulas: 3, rando_entrances: 4, rando_adult_doors: 3 }, { rando_skulltulas: 3, rando_master_sword: 1, rando_open_door: 1 }, { rando_skulltulas: 3, rando_progressive: 0 }]) {
  const settings = { ...presetSettings(g, false), ...more } as any, run = observe69(1, settings) as any, who = `preset ${g} ${JSON.stringify(more)}`;
  const lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]), places = judge(raw, (huntOne(1, settings) as any).seedInput).places;
  for (const [id, folder, items, word, name] of HELD) {
    for (const [what, rule] of [["its rule", run.made.needs.get(id)], ["its Tracker line", lines.get(id)], ["its own rule", run.made.skullAsks(id, folder)]] as [string, any][]) {
      if (rule == null) { taken.none++; continue; }
      const ways = waysOf(rule) as any[];
      assert.ok(ways.length, `${who}: ${name}: no way`);
      taken.ways += ways.length;
      const loose = ways.find((w) => !items.some((i) => w.has(i)));
      if (loose) tokens.push(`${who}: ${name}, ${what} has a way without the ${word}: ${loose.a.join(" + ")}`);
    }
    const at = places.get(id);
    if (!at) continue;
    taken.judged++;
    if (!at.ways.length || !at.ways.every((w: any[]) => w.some((x) => x.w === word))) tokens.push(`${who}: ${name}, the second judge: ${at.ways.length ? "a way without the " + word : "no way"}`);
  }
}
assert.deepEqual(tokens.slice(0, 8), [], tokens.length + " problems at the two tokens");
assert.ok(taken.ways > 500 && taken.judged > 40, JSON.stringify(taken));
console.log("hook_skulls: the fence's and the falls' ok", JSON.stringify(taken));

// Those two and the windmill's heart (bug 824) are out of the hand's reach; the pots that borrow their rows stand on floors and
// are not. So the pots keep the row as it is: with the Door of Time shut, the two by Kakariko's houses in the child's map alone
// asked an adult for a while, and a seed (WW84-830000, judge_strict.ts) could not be finished.
const floor: string[] = [], pots = { child: 0, falls: 0, fence: 0 };
for (const g of [1, 2, 3]) for (const door of [0, 1]) {
  const settings = { ...presetSettings(g, false), rando_pots: 1, rando_open_door: door } as any, run = observe69(1, settings) as any, who = `preset ${g}, door ${door}`, places = judge(raw, (huntOne(1, settings) as any).seedInput).places;
  const from = (id: string) => [...run.made.place.ruleAs].filter(([, src]: any[]) => String(src).split("|").includes(id)).map(([pot]: any[]) => pot as string);
  const child = from("b9d0070b468f26d2").filter((pot) => (raw.world as any[]).filter((f) => f.actors.some((x: any) => x.h === pot)).every((f) => /_Child_/.test(f.rel)));
  for (const pot of child) { pots.child++; if (!places.get(pot).ways.some((w: any[]) => !w.some((x) => x.e === "@adult" || x.w === "Progressive Hookshot"))) floor.push(`${who}: the child's pot ${pot} asks an adult, says the judge`); if (!(waysOf(run.made.needs.get(pot)) as any[]).some((w) => !w.has(run.raw.HOOK) && !w.has("Item_Melody_TimeSong"))) floor.push(`${who}: the child's pot ${pot} asks an adult`); }
  for (const pot of from("853b892663c0215d")) { pots.falls++; if (!places.get(pot).ways.some((w: any[]) => w.some((x) => x.w === "Bow") && !w.some((x) => x.w === "Progressive Hookshot"))) floor.push(`${who}: the Domain's pot ${pot} asks a Hookshot, says the judge`); }
  for (const pot of from("9222e742b73d3d2c")) { pots.fence++; if (!places.get(pot).ways.some((w: any[]) => w.some((x) => x.w === "Slingshot") && !w.some((x) => x.w === "Boomerang"))) floor.push(`${who}: the Spirit Temple's pot ${pot} asks the Boomerang, says the judge`); }
}
// (no pot takes the fence's row alone today, both take it beside another; one given it alone, in the tables of these seeds
//  only, asks what the row asks, the Slingshot or the Bow as well as the Boomerang, and the Skulltula the Boomerang still)
const LONE = "6e584d7f5a1ee3e2", FENCE = "9222e742b73d3d2c";
for (const g of [1, 2, 3]) {
  const run = observe69(1, { ...presetSettings(g, false), rando_pots: 1, rando_skulltulas: 3 } as any, undefined, false, {}, 0, (consts) => ({ RULE_FIXED: { m: [...consts.RULE_FIXED.m, [{ h: LONE }, { h: FENCE }]] } })) as any;
  const other = (id: string) => (waysOf(run.made.needs.get(id)) as any[]).some((w) => !w.has("Item_Boomerang"));
  assert.equal(run.made.place.ruleAs.get(LONE), FENCE);
  if (!other(LONE)) floor.push(`preset ${g}: a pot with the fence's row alone asks the Boomerang on every way`);
  if (other(FENCE)) floor.push(`preset ${g}: the fence's Skulltula has a way without the Boomerang`);
}
assert.deepEqual(floor.slice(0, 8), [], floor.length + " problems at the pots that borrow");
assert.ok(pots.child >= 12 && pots.falls >= 30 && pots.fence >= 12, JSON.stringify(pots));
console.log("hook_skulls: the pots that borrow ok", JSON.stringify(pots));
