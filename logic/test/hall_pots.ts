// @way2-check suite=rules needs=data seconds=9 why="bug 774, the eight pots of the Spirit Temple's hall, #10 to #13 and #21 to #24: they stand inside its door and ask the way there at their own age, and nothing of the temple"
// No table rules these eight pots (12.9 m to the right and to the left of the way in, on the floor of room 0). Those on the
// right took the row of a chest three floors up (7ee3170a, 53.7 m to the right and 32 m higher): a small key, the Lens, the
// Silver Gauntlets, bombs, the Lullaby and, since bug 774, the Song of Time. Those on the left took the row of a chest past a
// locked door (14d5a5e5): bombs and a key. That only made them later than need be; the second judge has the door alone.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const POTS = new Map([["e16f97400d0f12cb", "C"], ["2a0d46c0b1fe60a7", "C"], ["517c02cff9713e1a", "A"], ["88caacf8d9243705", "A"],
  ["016feedd855d101c", "C"], ["cb29d5bddbd5cdca", "C"], ["edd309ce44d3be93", "A"], ["360432dc2094d127", "A"]]), CHEST = "7ee3170a9e18d404";
const at = new Map<string, any>();
for (const f of raw.world as any[]) if (/SpiritTemple/.test(f.rel)) for (const x of f.actors) if (POTS.has(x.h) || x.h === CHEST) at.set(x.h, [(x.d ?? []).find(([p]: any[]) => p === "DefaultDungeonRoomIndex")?.[2], x.t[1], x.t[0]]);
for (const h of POTS.keys()) assert.ok(at.get(h)[0] === 0 && at.get(h)[1] < at.get(CHEST)[1] - 30, h + " stands in the hall, far below the chest whose row it took");
assert.equal(new Set([...POTS.keys()].map((h) => `${Math.abs(at.get(h)[2]).toFixed(0)} ${at.get(h)[1].toFixed(1)}`)).size, 1, "all eight at one height and as far from the middle");

const REQUIEM = "Item_Melody_SpiritRequiem", OCARINA = "Item_Ocarina_Fairy", HOME = "Item_Melody_ForestMinuet";
const problems = new Set<string>(), seen = { pots: 0, home: 0, moved: 0, lines: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_entrances: 4, rando_entrances_mix: 1 }, { rando_keys: 2, rando_master_sword: 1 }, { rando_open_door: 0 }, { rando_songs: 0 }, { rando_no_logic: 1 }]) for (const seed of [1, 2]) {
  const settings = { ...presetSettings(g, false), rando_pots: 1, ...more } as any, run = observe69(seed, settings) as any, prog = run.made.progression;
  const away = run.made.place.doorOf.has("SpiritTemple"), rows = new Map(Object.values(run.tr.rows).flat() as any[]);
  for (const [h, age] of POTS) for (const [what, rule] of [["its rule", run.made.needs.get(h)], ["its Tracker line", rows.get(h)]] as [string, any][]) {
    if (rule == null) { if (what === "its rule") problems.add(`preset ${g} ${JSON.stringify(more)}: ${h} has no rule`); continue; }
    const ways = waysOf(rule) as any[], say = (t: string) => problems.add(`preset ${g} ${JSON.stringify(more)}: ${age === "C" ? "a child's" : "an adult's"} pot ${h}, ${what} ${t}`);
    if (what === "its rule") { seen.pots++; seen[away ? "moved" : "home"]++; } else seen.lines++;
    if (ways.some((w) => w.a.some((i: string) => /SmallKey.*SpiritTemple/.test(i)) || (!away && w.has("Item_GlassTruth") && w.has("Item_Gauntlet_Silver")))) say("asks what lies past the hall");
    if (away || settings.rando_open_door === 0 || !prog.has(REQUIEM)) continue;   // (Songs Off: the lessons ask their own)
    // (the Requiem, a song that carries home, and for an adult what makes him one)
    const have = new Set([REQUIEM, OCARINA, HOME, ...(age === "A" ? ["Item_Melody_TimeSong", "Weapon_Sword_Master"] : [])]);
    if (!ways.some((w) => w.a.every((i: string) => have.has(i) || !prog.has(i)))) say("does not open by the Requiem");
    if (age === "C" && prog.has(REQUIEM) && !ways.every((w) => w.has(REQUIEM))) say("lets a child come by land");
    if (age === "A" && prog.has("Item_Melody_TimeSong") && settings.rando_open_door !== 1 && !ways.every((w) => w.has("Item_Melody_TimeSong"))) say("asks nothing that makes Link an adult");
  }
}
assert.deepEqual([...problems].slice(0, 10), [], problems.size + " problems");
assert.ok(seen.home > 120 && seen.moved > 10 && seen.lines > 120, JSON.stringify(seen));
console.log("hall_pots: ok", JSON.stringify(seen));
