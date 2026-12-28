// @way2-check suite=rules needs=data seconds=3 why="an overworld pot takes its rule from checks of its own area and age, the nearest of them among those it asks; none from another map"
// An overworld pot with no rule of its own took "the easiest check of its area for its age" (area_sources), and an
// adult's pot with none in its area "the easiest adult check anywhere". Two harms (the second judge, 2026-12-23):
//  - the Haunted Wasteland's four pots and two of Death Mountain Crater's took a Kokiri Forest house pot, another
//    map, that asks nothing, while the Wasteland Chest stands 5 m from one of them;
//  - of 122 pots only 20 took the nearest check of their age in their area: the easiest is a guess.
// Now: no source ever leaves the pot's area. The source it had (the easiest) is "doubtful" when it is not the nearest
// ruled check of the pot's age in its area, and the pot then asks BOTH (only stricter). With no easiest of its own
// age-only kind, it asks its three nearest checks of the area together (a check both ages share counts for an
// adult's pot); with none at all it has no source and falls to the area's own rule.
// Here, from the map data and the table alone: every source stands in the pot's area and fits its age, the nearest
// such check is among them, and a pot that asks several is held to each (its finished ways hold a way of each).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { checkAges } from "../src/needs.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { withVariants } from "../../mod/src/rulefiles.ts";
import { waysOf } from "../src/py.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL("../../mod/" + p, import.meta.url), "utf8"));
const hex = (d: string) => BigInt(d).toString(16).padStart(16, "0");
const VARIANTS = withVariants(65, read("data/rules65.json"), read).overworld.variants;
type TW = Record<string, number>;
let table = new Map<string, string>(), tableWays = new Map<string, TW[]>();   // a ruled overworld check -> its name, its ways
function readTable(key: string) {
  const V = VARIANTS[key];
  assert.ok(V, "the table's variant " + key);
  table = new Map(); tableWays = new Map();
  for (const [d, e] of Object.entries(V.by_actor) as [string, { names?: string[]; ways: TW[] }][]) { table.set(hex(d), e.names?.[0] ?? "a check"); tableWays.set(hex(d), e.ways); }
  for (const [d, w] of Object.entries(V.own ?? {}) as [string, TW[]][]) { table.set(hex(d), "a check of our own"); tableWays.set(hex(d), w); }
  for (const ws of Object.values(V.own_from ?? {})) for (const [d, w] of Object.entries(ws as object) as [string, TW[]][]) { table.set(hex(d), "a check of our own"); tableWays.set(hex(d), w); }
}
const name = (k: string) => `${table.get(k) ?? "?"} (${k})`;
const leaves = (k: string): string[] => {
  if (!k.startsWith("both|")) return [k];
  const rest = k.slice(5), cut = rest.lastIndexOf("|");
  return [...leaves(rest.slice(0, cut)), rest.slice(cut + 1)];
};
const SEEN_OWN_ROW = 162;   // (54 in each of the three seeds looked at)
const WASTELAND_POT = "528a957f26bcdd67", WASTELAND_CHEST = "7a7a8d591e365abe";
const problems: string[] = [];
const seen = { pots: 0, one: 0, several: 0, held: 0, noRule: 0, wasteland: 0, ownRow: 0, noSource: 0, oldKept: 0, three: 0 };
const unsourced: string[] = [];
// (Everything's table: forest open, the door by the Song of Time; and the closed forest's with the Door of Time closed)
const CASES: Array<[string, string, Record<string, number | string>, number]> = [
  ["Everything", "open,zelda,s", { ...presetSettings(3, false), rando_pots: 1 }, 1],
  ["Everything", "open,zelda,s", { ...presetSettings(3, false), rando_pots: 1 }, 3],
  ["forest and Door of Time closed", "closed,zelda,0", { ...nextSeedDefaults(), rando_pots: 1, rando_open_forest: 0, rando_open_deku: 0, rando_open_door: 0 }, 1],
];
for (const [group, variant, settings, seed] of CASES) {
  readTable(variant);
  const run = observe69(seed, settings) as any;
  const P = run.made.place, pots = run.w.pots as Map<string, [string, number[], string]>;
  const dungeons = new Set<string>(run.raw.DUNGEON_FOLDERS), fixed = run.raw.RULE_FIXED as Map<string, string>;
  const filesOf = new Map<string, string[]>(), posOf = new Map<string, number[]>();
  for (const [rel, rows] of run.w.placed as Map<string, [string, number[], unknown][]>) for (const [k, p] of rows) {
    (filesOf.get(k) ?? filesOf.set(k, []).get(k)!).push(rel);
    if (!posOf.has(k)) posOf.set(k, p);
  }
  const folder = (rel: string) => rel.slice(0, rel.lastIndexOf("/"));
  const items = new Map<string, string>(run.raw.OVERWORLD_AP_ITEMS);
  const ruleOf = (h: string): unknown => run.made.needs.get(h) ?? (run.w.skulls.has(h) ? run.made.skullAsks(h, run.w.skulls.get(h)[0])
    : pots.has(h) || run.w.pieces.has(h) ? run.made.heartAsks(h) : null);
  for (const [h, [area, at, rel]] of pots) {
    const src = P.ruleAs.get(h) as string | undefined;
    if (dungeons.has(area) || fixed.has(h)) continue;
    if (src === undefined) {   // a pot with no source: it must have a row of its own in the table (none is left with neither)
      if (table.has(h)) seen.ownRow++; else { seen.noSource++; unsourced.push(`${area} pot ${h} (${group} ${seed})`); }
      continue;
    }
    seen.pots++;
    const mine = checkAges(filesOf.get(h) ?? [rel]), where = `${area} pot ${h} (${mine === "A" ? "adult" : mine === "C" ? "child" : "both ages"}, ${group} ${seed})`;
    const fits = (k: string) => (mine === "A" ? checkAges(filesOf.get(k) ?? []).includes("A") : checkAges(filesOf.get(k) ?? []).includes("C"));
    const here = (k: string) => (filesOf.get(k) ?? []).some(x => folder(x) === folder(rel));
    const sources = leaves(src);
    if (sources.length > 1) seen.several++; else seen.one++;
    for (const s of sources) {
      if (!here(s)) problems.push(`${where}: takes ${name(s)}, which stands in another area (${(filesOf.get(s) ?? ["?"])[0].split("/")[1]})`);
      else if (!fits(s)) problems.push(`${where}: takes ${name(s)}, a check of the other age alone`);
    }
    const dist = (k: string) => { const p = posOf.get(k)!; let d = 0; for (let i = 0; i < 3; i++) d += (p[i] - at[i]) * (p[i] - at[i]); return d; };
    const cands = [...table.keys()].filter(k => k !== h && here(k) && fits(k) && ruleOf(k) != null).sort((x, y) => dist(x) - dist(y));
    if (cands.length && !sources.includes(cands[0]) && !sources.some(s => Math.abs(dist(s) - dist(cands[0])) < 1e-6))
      problems.push(`${where}: asks ${sources.map(name).join(" and ")}, and not the nearest check of its age in its area, ${name(cands[0])}, ${Math.sqrt(dist(cands[0])).toFixed(0)} m away`);
    // The source it had (the maker's own word for it, place.ruleEasiest: its area's easiest check of its kind, which
    // the rule weights decide and this check does not redo) is of the pot's area and kind and is still among its
    // sources. A pot without one asks the three nearest checks of its area, and only those.
    const old = P.ruleEasiest.get(h) as string | undefined;
    if (old !== undefined) {
      if (sources.includes(old) && here(old) && (mine === "A" ? checkAges(filesOf.get(old) ?? []) === "A" : fits(old))) seen.oldKept++;
      else problems.push(`${where}: the source it had, ${name(old)}, is not among ${sources.map(name).join(" and ")}, or is not of its area and kind`);
      if (sources.length > 2) problems.push(`${where}: asks ${sources.length} checks where the source it had and the nearest are two at most`);
    } else {
      seen.three++;
      if (mine === "A" && [...table.keys()].some(k => k !== h && here(k) && ruleOf(k) != null && checkAges(filesOf.get(k) ?? []) === "A"))
        problems.push(`${where}: has no "source it had" though an adult's own check stands in its area`);
      const want = cands.slice(0, 3);
      if (sources.length !== want.length || !want.every(k => sources.includes(k) || sources.some(x => Math.abs(dist(x) - dist(k)) < 1e-6)))
        problems.push(`${where}: has no easiest check of its kind and must ask its three nearest, ${want.map(name).join(", ")}; it asks ${sources.map(name).join(", ")}`);
    }
    // held to each source, by the table: each finished way holds one of the source's table ways, in the items the seed shuffles
    const mineRule = ruleOf(h), ways = mineRule == null ? [] : waysOf(mineRule as never) as any[];
    for (const s of sources) {
      const tw = tableWays.get(s);
      if (!tw || !tw.length) { seen.noRule++; continue; }
      seen.held++;
      const own = tw.map(w => Object.entries(w).map(([n, l]) => items.get(`${n}|${l}`)).filter((i): i is string => i !== undefined && run.made.progression.has(i)));
      const loose = ways.filter(w => !own.some(t => t.every(i => w.has(i))));
      if (loose.length) problems.push(`${where}: asks ${sources.map(name).join(" and ")}, and its way ${loose[0].a.join(", ") || "(nothing)"} holds no table way of ${name(s)}`);
    }
    if (h === WASTELAND_POT && sources.includes(WASTELAND_CHEST)) seen.wasteland++;
  }
}
assert.deepEqual(problems, []);
// No overworld pot is left with neither a source nor a row of its own (0); 54 a seed have a row of their own.
assert.deepEqual(unsourced, [], "overworld pots with no source and no row of their own");
assert.ok(seen.pots > 300 && seen.several > 100 && seen.held > 300 && seen.wasteland === 3 && seen.ownRow === SEEN_OWN_ROW && seen.oldKept > 300 && seen.three >= 12, JSON.stringify(seen));
console.log("pot_sources_over: ok", JSON.stringify(seen));
