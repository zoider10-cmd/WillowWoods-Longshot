// @way2-check suite=rules needs=data seconds=30 why="bug 966: an adult comes to the fishing pond's island over the low lake on the bean's leaf, or with the Water Temple done, and not on foot"
// The adult's lake stands at 112.5 until the Water Temple is done, 130.8 after. On foot he has a rock and a climb left that is too high: in the
// game feet at 128.9 from every spot, the edge at 131.0, and the Hover Boots do not help (YD103, 2026-12-25). The rule asked no more than being
// an adult. A child has a full lake. That the leaf sets him down there is read in the map, not seen. The Hookshots reach the
// scarecrow on the island (seen), who stands there only with Free Scarecrow's Song on or his song played there: not counted.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { giftHash } from "../src/needs.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, MIXES, raw, seedFor } from "../../tools/second_solver_hunt.mjs";

const POND = giftHash("fishing_adult"), YOUNG = giftHash("fishing_child"), SEAT = [-97.6, 134.1, 489.7], IRON = "Item_HeavyBoot";
const BEAN = ["Item_BombBag_Small", "Item_Scale_Silver", "Item_Scale_Gold"];   // (what brings a child to the bean seller: bean_rides.ts)
const problems: string[] = [], seen = { ways: 0, sage: 0, kept: 0, lines: 0, young: 0, judged: 0 };
// nothing else that is a check stands on the island, in the adult's map or the child's
for (const f of raw.world as any[]) if (/^HyruleField_(Adult|Child)/.test(f.rel.split("/").pop()!)) for (const x of f.actors)
  if (x.h && x.t && !/Anchor|Area/.test(x.g) && Math.hypot(x.t[0] - SEAT[0], x.t[2] - SEAT[2]) < 30 && x.t[1] > 125) problems.push(`${f.rel.split("/").pop()}: ${x.g} ${x.h} stands on the island too`);

const CASES: [string, any][] = [["doors-mixed-bosses", MIXES["doors-mixed-bosses"]()], ["songs-off", MIXES["songs-off"]()], ["start-items-quests-off", MIXES["start-items-quests-off"]()]];
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_quests: 0 }, { rando_open_forest: 0, rando_open_deku: 0, rando_open_door: 0 }, { rando_progressive: 0, rando_dungeon_rewards: 1, rando_boss_shuffle: 0, rando_entrances: 0 }, { rando_entrances: 4 }])
  CASES.push([`preset ${g} ${JSON.stringify(more)}`, { ...presetSettings(g, false), ...more }]);
for (const [who, settings] of CASES) {
  const run = observe69(1, settings) as any, prog = run.made.progression, start = String(settings.rando_start_items ?? "");
  if (start.includes("BB")) continue;   // (who starts with bombs has the way to the seller)
  const morpha = run.made.needs.get(giftHash("reward_water"));   // (the temple's end, where that is a check: the same ways, asked beside it)
  // (else by what the temple's end takes in any case: the Iron Boots, or with the bosses moved the sword every temple's boss asks)
  const look = (n: any, what: string) => {
    for (const w of waysOf(n) as any[]) {
      seen.ways++;
      if (BEAN.some((i) => w.has(i))) continue;
      seen.sage++;
      const done = morpha != null ? (waysOf(morpha) as any[]).some((m) => m.a.every((i: string) => w.has(i)))  : settings.rando_boss_shuffle ? w.has("Weapon_Sword_Master") : w.has(IRON) || !prog.has(IRON);
      if (!done) problems.push(`${who}: ${what}: an adult on the island by ${w.a.join(" + ") || "nothing"}`);
    }
  };
  const n = run.made.needs.get(POND), line = (Object.values(run.tr.rows).flat() as any[]).find(([h]) => h === POND);
  if (n != null) look(n, "the pond");
  else for (const [r, item] of run.made.fixedQuests) if (item === "Item_Scale_Gold" && r != null) { seen.kept++; look(r, "the pond's own prize"); }
  if (line?.[1] != null) { seen.lines++; look(line[1], "the pond's Tracker line"); }
  const young = run.made.needs.get(YOUNG);
  if (young != null) { seen.young++; assert.ok((waysOf(young) as any[]).some((w) => !BEAN.some((i) => w.has(i)) && !w.has(IRON)), who + ": the child's pond asks what the lake's level is to an adult"); }
}
assert.deepEqual([...new Set(problems)].slice(0, 12), [], problems.length + " problems");
assert.ok(seen.ways > 30 && seen.kept >= 4 && seen.lines > 10 && seen.young > 10, JSON.stringify(seen));

// the second judge, with every other place open: neither bombs nor Scale nor the Iron Boots, shut; either road, open
const TAKEN: Record<string, RegExp> = { bean: /^Item_(BombBag_|Scale_)/, sage: /^Item_HeavyBoot$/ };
for (const g of [1, 2, 3]) {
  const made = huntOne(1, presetSettings(g, false)).seedInput, clean = judge(raw, made);
  const opens = (...gone: RegExp[]) => {
    const seed = JSON.parse(JSON.stringify(made));
    for (const list of [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops]) for (const row of list ?? []) if (gone.some((r) => r.test(row[1]))) row[1] = "TBox_Rupee_Blue";
    const free = [...clean.places.values()].filter((p: any) => p.id !== POND && !gone.some((r) => r.test(p.item))).map((p: any) => p.id);
    seen.judged++;
    return !judge(raw, seed, { free }).neverOpen.some((p: any) => p.id === POND);
  };
  assert.ok(opens(), `preset ${g}: with everything he comes to the pond`);
  assert.ok(opens(TAKEN.sage), `preset ${g}: on the leaf alone`);
  assert.ok((clean.places.get(POND) as any).ways.some((w: any[]) => w.some((x) => x.e === "@boss:WaterTemple")), `preset ${g}: or over the full lake`);
  // (whose temple wants bombs in this seed whoever ends it: without them both roads are shut)
  assert.ok(!opens(TAKEN.bean), `preset ${g}: the second judge has an adult climb the island from the low lake`);
}
console.log("pond_low_water: ok", JSON.stringify(seen));
