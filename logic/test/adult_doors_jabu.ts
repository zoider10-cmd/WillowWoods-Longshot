// @way2-check suite=rules needs=data seconds=1 why="adult doors on: nothing behind Jabu-Jabu's door is needed before the Silver Scale or the Deku Tree's stone (three pinned seeds)"
// Adult Link through the Deku Tree's and the Well's doors (rando_adult_doors 3), Songs not shuffled, the Door of Time
// Open, child dungeon doors: the Deku Tree can sit behind the Spirit Temple's door (or Dodongo's Cavern's) and adult Link fetch its stone
// with an item from behind Jabu-Jabu's door. But a child reaches Zora's Fountain by diving with the Silver Scale or by
// the Lullaby, Impa's lesson after Zelda, after the Deku Tree (bug 295's game gate, tools/songs_off_doors_sweep.mjs
// on claude/fix-295): so everything behind Jabu-Jabu's door waits for the Silver Scale or the Deku Tree's stone.
// Seeds 5 and 21 (forest open, ocarinas not shuffled) were made with that loop; seed 74 (ocarinas shuffled) the same
// with Jabu-Jabu's door not moved and the Deku Tree behind Dodongo's Cavern's door. All are fine with the setting off.
// This re-checks them with the gate.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults } from "../../mod/src/fixed.ts";
import { collect } from "../src/sweep.ts";
import { waysOf } from "../src/py.ts";

const JABU = "InsideJabuJabuBelly", DEKU = "InsideTheDekuTree", STONES = [DEKU, "DodongoCavern", JABU];

/** The stones and gating items the maker's sweep gets but not with Jabu-Jabu's gate (empty when the seed can be finished). */
function lostToJabu(seed: number, settings: Record<string, number | string>): string[] {
  const run = observe69(seed, settings) as any;
  const { world, list, ids } = run.sweep;
  const vocab = world.vocab, doorOf = run.made.place.doorOf, fights = run.made.place.fights, spots = run.made.place.spots;
  const word = (name: string) => { const id = vocab.id(name); world.progression[id] = 1; return id; };
  const stoneWords = STONES.map(d => word("@stone:" + d));
  const scale = vocab.id("Item_Scale_Silver");
  const behindJabu = (area: string | null | undefined) => area != null && (doorOf.get(area) ?? area) === JABU;
  const gated = (rule: Int32Array[]) => rule.flatMap(w => [scale, stoneWords[0]].map(x => Int32Array.from(new Set([...w, x]))));
  const compile = (rule: unknown) => waysOf(rule as never).map((w: any) => Int32Array.from(w.a, (x: string) => vocab.id(x)));
  const routes = STONES.map(d => [compile(run.stoneRoutes.get(d)), [...fights].find(([, boss]: any) => boss === d)?.[0] ?? d] as const);
  const plain = collect(world, list, false);
  const honest = list.map((p: any, k: number) => behindJabu(ids[k] ? spots.get(ids[k])?.[0] ?? null : null) ? { rule: gated(p.rule), item: p.item } : p);
  routes.forEach(([route, room], i) => honest.push({ rule: behindJabu(room) ? gated(route) : route, item: stoneWords[i] }));
  const after = collect(world, honest, false);
  const lost: string[] = [];
  for (let i = 0; i < plain.have.length; i++) if ((plain.have[i] || stoneWords.includes(i)) && world.progression[i] && !after.have[i]) lost.push(vocab.names[i]);
  return lost;
}

const base = { ...nextSeedDefaults(), rando_songs: 0, rando_ocarinas: 0, rando_open_forest: 1, rando_adult_doors: 3 };
const cases: Array<[string, Record<string, number | string>, number[]]> = [
  ["Door Open, child doors", { ...base, rando_open_door: 1, rando_entrances: 2 }, [5, 21]],
  ["Door Open, child doors, ocarinas shuffled", { ...base, rando_ocarinas: 1, rando_open_door: 1, rando_entrances: 2 }, [74]],
];
const stuck = cases.flatMap(([name, settings, seeds]) => seeds.map(seed => [`${name} ${seed}`, lostToJabu(seed, settings)] as const))
  .filter(([, lost]) => lost.length).map(([seed, lost]) => `${seed}: ${lost.slice(0, 4).join(" ")}`);
assert.deepEqual(stuck, [], "adult doors on, Songs not shuffled: seeds stuck behind Jabu-Jabu's door:\n" + stuck.join("\n"));
console.log("PASS adult doors on: nothing behind Jabu-Jabu's door is needed before the Silver Scale or the Deku Tree's stone");
