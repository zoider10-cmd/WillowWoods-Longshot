// @way2-check suite=rules needs=data seconds=30 why="the Well as an adult: its three Gold Skulltulas ask the Hookshot of him, no Boomerang, the two pots in coffins a fire, and the ten places behind its two crawl holes are the ten a second reading of the map found"
// 2026-12-25: a body moved through the Well's wall data in every direction, with all that
// can be opened taken away, comes near everything but these ten; written down before the rules' own list was looked at. None of it
// was seen in the game. There too: the coffins' lids are wood that only burns (the drop's flag BurnedAny), and the Deku Stick and the
// Boomerang are a child's. The judge let an adult have the Skulltulas by the Boomerang and the two pots by nothing.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const WELL = "BottomOfTheWell";
// The two crawl holes' mouths on the far side, by hunt 29's own reading (two anchors each), and what lies past them: all of the map beyond the
// one in the pool, and what lies as low as the other, within a body's length or four of its end. Worked out here, copied from no rule.
const POOL_END = -63, BLOCK_END = [-5.3, 97.5, -3.5];
const past = ([x, y, z]: number[]): boolean => z < POOL_END || (y > BLOCK_END[1] - 3 && y < BLOCK_END[1] - 1 && z < BLOCK_END[2] && Math.hypot(x - BLOCK_END[0], z - BLOCK_END[2]) < 7);
const SPIDERS = ["35fb354fac262d36", "6789388e9fb9c92c", "a8d6182a5c956e16"], COFFINS = ["780c6e38464babf1", "5caa4cd37fe34187"];
const standing = new Map<string, any>((raw.world as any[]).filter((f) => f.rel.includes(`/${WELL}/`)).flatMap((f) => f.actors.map((x: any) => [x.h, x])));
assert.deepEqual([...standing.values()].filter((x) => x.g.startsWith("Enemy_Skulltula_Gold")).map((x) => x.h).sort(), [...SPIDERS].sort(), "the Well's Gold Skulltulas");
const HOLES = [...standing.values()].filter((x) => x.t && /^(Obj_Pot_A_\d+$|Obj_TBox_(?!Pedestal)|Enemy_Skulltula_Gold)/.test(x.g) && past(x.t)).map((x) => x.h);
assert.deepEqual(HOLES.map((h) => h.slice(0, 8)).sort(), ["1bd24f73", "294e0b13", "2de78863", "4b5a948b", "5341bac2", "5428ef06", "5abffa2c", "a2a137bb", "e721a50e", "fe0a277a"], "what hunt 29 found behind the holes, by its walk");
assert.ok([...HOLES, ...COFFINS].every((h) => /^Obj_(Pot|TBox)_/.test(standing.get(h)?.g ?? "")), "chests and pots of the Well's map");

type Atom = { w?: string, l?: number, e?: string };
const by = (w: Atom[], g: string) => w.some((x) => x.e?.startsWith("@door:") && x.e.endsWith(":" + g)), holds = (w: Atom[], ...words: string[]) => w.some((x) => words.includes(x.w ?? ""));
const problems = new Set<string>(), seen = { spiders: 0, coffins: 0, child: 0, shut: 0, open: 0, maker: 0 }, text = (w: Atom[]) => w.map((x) => x.e ?? x.w).join(" + ");
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_entrances: 0, rando_open_door: 1 }, { rando_entrances: 3 }, { rando_entrances: 4, rando_open_door: 1, rando_boss_shuffle: 1 }]) for (const seed of [1, 3, 6, 8]) {
  const settings = { ...presetSettings(g, false), rando_adult_doors: 3, rando_pots: 1, ...more } as any, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  const input = (huntOne(seed, settings) as any).seedInput, { places } = judge(raw, input) as any;
  for (const h of SPIDERS) for (const w of (places.get(h)?.ways ?? []) as Atom[][]) {
    if (by(w, "child")) { seen.child++; continue; }
    seen.spiders++; if (holds(w, "Boomerang") || !holds(w, "Progressive Hookshot")) problems.add(`the judge: ${h.slice(0, 8)}, an adult with the Boomerang, or with nothing that reaches: ${text(w)} (${who})`);
  }
  for (const h of COFFINS) for (const w of (places.get(h)?.ways ?? []) as Atom[][]) {
    if (by(w, "child")) { seen.child++; continue; }
    seen.coffins++; if (!holds(w, "Dins Fire", "Fire Arrows")) problems.add(`the judge: ${h.slice(0, 8)}, a coffin opened by an adult without fire: ${text(w)} (${who})`);
  }
  for (const [h] of standing) {
    const ways = (places.get(h)?.ways ?? []) as Atom[][], grown = ways.some((w) => !by(w, "child"));
    if (!ways.length) continue;
    if (HOLES.includes(h)) { seen.shut++; if (grown) problems.add(`the judge: ${h.slice(0, 8)} behind a crawl hole, by an adult (${who})`); } else if (grown) seen.open++;
  }
  // the maker, where the Well is behind its own door: there a child plays the Song of Storms, and a way without it is an adult's
  if (!(input.behind as [string, string][]).every(([x, door]) => x !== WELL || door === WELL)) continue;
  const run = observe69(seed, settings) as any, needs = run.made.needs;
  if (!run.made.progression.has("Item_Melody_StormSong")) continue;
  for (const h of [...SPIDERS, ...COFFINS]) for (const w of (needs.get(h) == null ? [] : waysOf(needs.get(h))) as any[]) {
    seen.maker++;   // (today every way of these five is the child's, by his song: the maker is the stricter)
    if (w.has("Item_Melody_StormSong")) continue;
    if (SPIDERS.includes(h) ? !["Item_Hookshot", "Item_Longshot"].some((i) => w.has(i)) : !["Item_DinFire", "Item_Arrow_Fire"].some((i) => w.has(i))) problems.add(`the maker: ${h.slice(0, 8)}, an adult without what he needs: ${w.a.join(" + ")} (${who})`);
  }
}
assert.deepEqual([...problems].slice(0, 10), [], problems.size + " ways of an adult in the Well that he does not have");
assert.ok(seen.spiders > 40 && seen.coffins > 20 && seen.child > 100 && seen.shut > 200 && seen.open > 500 && seen.maker >= 80, JSON.stringify(seen));
console.log("well_grown: ok", JSON.stringify(seen));
