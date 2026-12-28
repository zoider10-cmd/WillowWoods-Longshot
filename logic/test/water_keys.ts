// @way2-check suite=rules needs=data seconds=6 why="bug 714: with the dungeon keys at home every way past the Water Temple's three locks in a line reaches three of its four small keys"
// The Water Temple has four chain locks (the map file): the middle pillar's at (-9.6, 100.8), where the water is raised to
// the middle; the second floor's west door (-20.8, 111.4), to where it is raised to the top; the third floor's
// (-20.8, 119.3), to the room of falling platforms, Dark Link and the river; and the north door of the ground floor, which
// a new game with this setting finds unlocked (bug 698). Its first key can only be had with the water low, so who wants
// the third floor afterwards has opened all three, and needs three keys. The tables count the original's six chests, the
// pillar's and two more among them, where this game has rupees; here only the four that hold a key are counted.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const BOW = "Item_Range_Bow", DIN = "Item_DinFire", BB = "Item_BombBag_Small", LONG = "Item_Longshot", HOOK = "Item_Hookshot";
const DARK_LINK = "faa0fc3748e1cbfd", DRAGON = "22bf8064463f9175", RIVER = "d731ea6a04d0fd01";
// (the pots of the falling platforms' room, 6, and of the river's, 21, with the river's Skulltula: past the same locks)
const PAST = new Set<string>([RIVER]);
for (const f of raw.world as any[]) if (f.rel.split("/")[1] === "WaterTemple") for (const x of f.actors)
  if (x.h && String(x.g).startsWith("Obj_Pot") && (x.d ?? []).some(([k, , v]: any[]) => k === "DefaultDungeonRoomIndex" && (v === 6 || v === 21))) PAST.add(x.h);
assert.equal(PAST.size, 9, "the river's Skulltula and eight pots");
const held = new Set<string>();
for (const f of raw.world as any[]) if (f.rel.split("/")[1] === "WaterTemple") for (const x of f.actors) if (x.h && (x.d ?? []).some(([, , v]: any[]) => v === "Item_Dungeon_SmallKey")) held.add(x.h);
assert.deepEqual([...held].sort(), [DRAGON, "33437a1475511b03", "e4d909e591e99f8d", "fb2ca21db0a9d839"], "the temple's four small keys");
// (what each key takes beside the Iron Boots, the Lullaby and the tunic, which every way there has: the torches a flame;
//  the dragon a Hookshot, past a block that asks an adult nothing (free_blocks.ts: until 2026-12-26 the Bracelet, as the tables
//  still say and a child is still asked); the cracked wall bombs; the bow's target the Longshot. By the tables' rows, without
//  the dragon's way through the river, which lies past the three locks. No child is sent there in these seeds)
const keysOf = (w: any) => [w.has(BOW) || w.has(DIN), w.has(HOOK) || w.has(LONG), w.has(BB), w.has(LONG)].filter(Boolean).length;
const problems: string[] = [];
let looked = 0, away = 0, few = 0, river = 0, straight = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4 }, { rando_open_door: 0 }, { rando_magic: 1 }]) for (const rando_keys of [0, 2]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more, rando_keys, ...(rando_keys ? {} : { rando_keyrings: 0 }) } as any) as any;
  if (!rando_keys) for (const h of PAST) {
    const need = run.made.needs.get(h);
    if (need != null) for (const w of waysOf(need) as any[]) { river++; if (keysOf(w) < 3) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h === RIVER ? "the river's Skulltula" : "pot " + h}: ${keysOf(w)} keys: ${w.a.join(", ")}`); }
  }
  for (const h of [DARK_LINK, DRAGON]) for (const w of waysOf(run.made.needs.get(h)) as any[]) {
    if (h === DRAGON && w.has(HOOK)) { straight++; continue; }   // (straight to it, by the block)
    if (rando_keys) { away++; if (keysOf(w) < 3) few++; continue; }
    looked++;
    if (keysOf(w) < 3) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h === DRAGON ? "the dragon's chest" : "Dark Link's chest"}: ${keysOf(w)} keys: ${w.a.join(", ")}`);
  }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.ok(looked >= 40 && away >= 25 && few >= 15 && river >= 40 && straight >= 40, JSON.stringify({ looked, away, few, river, straight }));   // (few: with the keys anywhere nothing changes)
// the second judge's own ways, by its own words
let judged = 0;
for (const rando_pots of [0, 1]) {
  const places = judge(raw, huntOne(1, { ...presetSettings(3, false), rando_pots, rando_keys: 0, rando_keyrings: 0 }).seedInput).places, bad: string[] = [];
  for (const h of [...PAST, DARK_LINK, DRAGON]) for (const w of places.get(h)?.ways ?? []) {
    const has = (word: string, k = 1) => w.some((x: any) => x.w === word && (x.l ?? 1) >= k);
    const block = has("Progressive Hookshot") && (has("Progressive Strength Upgrade") || !w.some((x: any) => /^@door:.*:child$/.test(x.e ?? "")));   // (the strength: a child's alone)
    if (h === DRAGON && block) continue;
    judged++;
    const keys = [has("Bow") || has("Dins Fire"), block, has("Bomb Bag"), has("Progressive Hookshot", 2)].filter(Boolean).length;
    if (keys < 3) bad.push(`${h}: ${keys} keys: ${w.map((x: any) => x.w ?? x.e).join(", ")}`);
  }
  assert.deepEqual(bad.slice(0, 6), [], `the second judge: ${bad.length} ways with fewer than three keys (pots ${rando_pots})`);
}
assert.ok(judged > 100, "judged " + judged);
console.log("water_keys: ok", JSON.stringify({ looked, away, few, river }));
