// @way2-check suite=rules needs=data seconds=20 why="bug 701: the Training Ground's maze: every way there reaches enough keys to pass however Link spends them, with the keys at home and anywhere, and a key in the heat asks the Goron Tunic"
// "Dungeon keys: Original chests" leaves the Training Ground's nine small keys where they lie: the Stalfos room, the Beamos
// room, the heavy block's, two high up in the maze, and four past the heat (rooms 4, 5 and 9, and the maze's right part,
// which opens to room 6: hot_rooms.ts). A key once spent is gone, and the maze's nine doors are not all on one road: the
// first three chests on its path take two, four and five keys spent with care and four, six and seven in the worst order.
// (Counted twice: over the walkable floor cut at the doors, and by the original game's key counts.)
// So a way to one of the three has to reach that many of the nine, and the tables let it count the hot ones with no word
// for the heat. Here each finished way is counted against the key chests' own rows.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const TUNIC = "Obj_Armor_Goron", WATER = "Obj_Armor_Zora";
const PATH = new Map([["94720782c821ae21", 4], ["719b95b90a9d76fa", 6], ["95180dd9690395e4", 7]]);
const HOT = new Set(["a079b1b091faf40f", "3cadc194d595b9a3", "3397f157a95cb936", "1a22008b43943930"]);
const keys = new Map<string, any[]>();   // the nine key chests, by the map file -> their ways, by the raw table
const row = (h: string) => Object.entries(raw.dungeon.by_actor).find(([d]) => BigInt(d).toString(16).padStart(16, "0") === h)?.[1] as any;
for (const f of raw.world as any[]) if (f.rel.split("/")[1] === "GerudoTrainingGround") for (const x of f.actors)
  if (x.h && (x.d ?? []).some(([, , v]: any[]) => v === "Item_Dungeon_SmallKey")) keys.set(x.h, row(x.h).ways);
assert.equal(keys.size, 9, "the Training Ground's nine small keys");
for (const h of HOT) assert.ok(keys.has(h), h);
const WORDS: Record<string, string[]> = { "Bow": ["Item_Range_Bow"], "Megaton Hammer": ["Item_Hammer"], "Progressive Hookshot": ["Item_Hookshot", "Item_Longshot"],
  "Bomb Bag": ["Item_BombBag_Small"], "Lens of Truth": ["Item_GlassTruth"], "Hover Boots": ["Item_HoverBoot"], "Iron Boots": ["Item_HeavyBoot"], "Song of Time": ["Item_Melody_TimeSong"],
  "Ocarina": [], "Magic Meter": [], "Progressive Strength Upgrade": ["Item_Gauntlet_Goron", "Item_Gauntlet_Silver", "Item_Gauntlet_Gold"] };   // (the ocarina and the meter: other steps' words)
const has = (have: Set<string>, way: any) => Object.entries(way).every(([w, n]) => { assert.ok(WORDS[w], "a word " + w); return WORDS[w].slice(0, n as number).every((i) => have.has(i)); });
const problems: string[] = [];
let looked = 0, away = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4 }, { rando_open_door: 0 }, { rando_master_sword: 0 }]) for (const rando_keys of [0, 2]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more, rando_keys, ...(rando_keys ? {} : { rando_keyrings: 0 }) } as any) as any;
  assert.ok(run.made.progression.has(TUNIC), "the tunic takes part");
  // (a rule has no word for what is not shuffled: the Song of Time, where the songs keep their places)
  const start = Object.values(WORDS).flat().filter((i) => !run.made.progression.has(i));
  for (const [h, need] of PATH) {
    const ways = waysOf(run.made.needs.get(h)) as any[];
    if (rando_keys) { away++; if (!("rando_entrances" in more) && ways.every((w) => w.has(TUNIC))) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h} asks the tunic with the keys anywhere: the rules ask those by themselves`); continue; }
    for (const w of ways) {
      looked++;
      const have = new Set<string>([...w.a, ...start]), got = [...keys].filter(([k, rows]) => (!HOT.has(k) || have.has(TUNIC)) && rows.some((r) => has(have, r) && (!r["Iron Boots"] || have.has(WATER))));
      if (got.length < need) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h} takes up to ${need} keys, and a way reaches ${got.length}: ${w.a.join(", ")}`);
    }
  }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.ok(looked > 150 && away === 60, JSON.stringify({ looked, away }));

// "Dungeon keys: Anywhere" moves the keys of the chests that are places of the shuffle; the others keep theirs (the
// Stalfos' and the Beamos', and two past the heat), and nothing in a rule says so. A rule asks every moved key (a Key Ring
// is all of them), and beside those a way must reach as many of the kept ones as the unlucky road takes: both right-hand
// doors first. Which chests keep their key is read from the made seed: the plain key still there, with no tag of a moved one.
const UNLUCKY = new Map([["3bf55116610cd9f8", 3], ...PATH, ["1af01d8f10ce451a", 9]]);
const MAZE = "GerudoTrainingGround", SMALL = "Item_Dungeon_SmallKey", BEAMOS = "415c4dae2d3990cc", BEAMOS_ASKS = ["Item_BombBag_Small", "Item_Hammer"];
const least = new Map<string, number>(), felt = new Map<string, number>();
let counted = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_keyrings: 0 }, { rando_keyrings: 1 }, { rando_pots: 1 }, { rando_entrances: 1 }, { rando_entrances: 4 }, { rando_open_door: 0 },
  { rando_master_sword: 0 }, { rando_boss_shuffle: 1 }, { rando_songs: 0 }, { rando_magic: 1 }, { rando_ageless_tunics: 1 }, { rando_progressive: 0 }, { rando_ocarinas: 0 }]) {
  const run = observe69(1, { ...presetSettings(g, false), rando_keys: 2, ...more } as any) as any, { spots, smallTags, ringCounts } = run.made.place;
  const tags = [...smallTags.values()].filter((tag: string) => tag.startsWith(`${SMALL}@${MAZE}#`)), each = ringCounts.get(MAZE) ?? 1;
  const kept = [...keys].filter(([k]) => !smallTags.has(k) && spots.get(k)?.[1] === SMALL);
  assert.equal(tags.length * each + kept.length, 9, `preset ${g} ${JSON.stringify(more)}: moved and kept keys make nine`);
  assert.ok(tags.length && kept.some(([k]) => k === BEAMOS), "keys move, and the Beamos room's chest keeps its own");
  const start = Object.values(WORDS).flat().filter((i) => !run.made.progression.has(i));
  const held = (have: Set<string>): number => tags.filter((tag: string) => have.has(tag)).length * each +
    kept.filter(([k, rows]) => (!HOT.has(k) || have.has(TUNIC)) && rows.some((r) => has(have, r) && (!r["Iron Boots"] || have.has(WATER)))).length;
  for (const [h, need] of UNLUCKY) for (const w of waysOf(run.made.needs.get(h)) as any[]) {
    counted++;
    const have = new Set<string>([...w.a, ...start]), n = held(have);
    if (n < need) problems.push(`preset ${g} ${JSON.stringify(more)}, keys anywhere: ${h} takes up to ${need} keys, and a way holds ${n}: ${w.a.join(", ")}`);
    least.set(h, Math.min(least.get(h) ?? 99, n));
    // (and the same way with neither bombs nor the Hammer, which the Beamos ask: does the count feel it?)
    for (const i of BEAMOS_ASKS) have.delete(i);
    if (n >= need && held(have) < need) felt.set(h, (felt.get(h) ?? 0) + 1);
  }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
for (const h of ["95180dd9690395e4", "1af01d8f10ce451a"]) assert.ok(felt.get(h), `a way to ${h} that forgets what the Beamos' chest asks comes out short`);
assert.ok(counted > 800, String(counted));
const counts = JSON.stringify({ ways: counted, least: [...least.values()], feltWithoutTheBeamos: [...felt] });
console.log("maze_keys: ok", JSON.stringify({ looked, away }), "anywhere", counts);
