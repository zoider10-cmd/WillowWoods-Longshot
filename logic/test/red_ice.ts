// @way2-check suite=rules needs=data seconds=15 why="red ice: King Zora's gift asks a bottle and the way to the Ice Cavern's Blue Fire, or the Water Temple done; the Cavern's own ice a bottle; the Zora shop asks a child's ways alone"
// The grown-up's Zora's Domain stands in red ice until the Water Temple is done, by the game's own files (2026-12-24):
//   - Obj_RedIce_A_02 on King Zora, (65, 118, 13), in both adult maps; ZoraDomain_Adult_Common_1b33 ends it when Blue Fire
//     hits it (isHitBlueFire) and nothing else does; it is not made once SageOfWater_IsCompleted_Exp holds;
//   - Obj_RedIce_A_03 in the shop's doorway, (-23, 105, 15): a bare wall, not even Blue Fire is said to melt it; and the
//     clerk behind it (Npc_Zora_011_Shop_Adult, ZoraDomain_Adult_Common_1185) is made only once the temple is done.
// Blue Fire is had first in the Ice Cavern's room 5 (the potion shops say "sold out" until Link has had it: DisplayShop,
// IsGet.Item_Bottle_BlueFire) and carried off in a bottle. The rules asked neither a bottle nor the Cavern, and let an
// adult into the shop with the Hammer or the Iron Boots: about 1 preset seed in 200 could not be finished (Beginner
// 20331, Standard 20242, Everything 20102 among them; tools/second_solver_check.mjs plays them).
// In the Cavern itself red ice (Obj_RedIce_A_04) closes both ways on from the hall, room 3: rooms 4 and 6, and 7 to 11.
// Room 5, with the fire, opens by the hall's five silver rupees; the Map Chest and a pot in it are frozen themselves
// (the map's FrozenInIce links), as are three pots by the way in. Behind its own door Ruto's Letter is asked, an empty
// bottle once shown; behind another door nothing was.
// Sheik's Serenade is had at the Iron Boots' chest, 5f311732 in room 10, past the same ice: the map gives that chest the
// song's own scene (GetEventName SageOfWater_MelodyGet_Water). The chest asked the bottle, the song only
// Ruto's Letter, or nothing (bug 873).
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { waysOf } from "../src/py.ts";
import { presetSettings, nextSeedDefaults } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const gift = (key: string) => "f1f70000" + (crc32(key) >>> 0).toString(16).padStart(8, "0");
const BOTTLE = "Item_Bottle", RUTO = "Item_Bottle_Letter", MILK = "Item_Bottle_Milk", BOOTS = "Item_HeavyBoot";
const FROZEN = ["9f93f42b07b595af", "2b18e360e66bd5f1", "bbfa6d537e9da9b0", "57da356be8ff3384", "da0f9aca7108cd91"];
const PAST = [4, 6, 7, 8, 9, 10, 11], iced = new Set(FROZEN), clear = new Set<string>();
for (const f of raw.world as any[]) if (f.rel.split("/")[1] === "IceCavern") for (const x of f.actors) {
  if (!x.h || !/^(Obj_Pot|Obj_TBox_|Enemy_Skulltula_Gold)/.test(x.g)) continue;
  const room = (x.d ?? []).find(([p]: any[]) => p === "DefaultDungeonRoomIndex")?.[2];
  if (PAST.includes(room)) iced.add(x.h); else if (!iced.has(x.h)) clear.add(x.h);
}
assert.deepEqual([iced.size, clear.size], [16, 6], "the Cavern's checks behind or in the ice, and those before it");
const SERENADE = gift("song_serenade"), LESSON = "5f311732ca6be0f4";
assert.ok(iced.has(LESSON), "the Serenade's chest is past the ice");
const shelves = [...Array(8).keys()].map((i) => gift("shop_zora_" + i)), KING = gift("zora_tunic");

const problems = new Set<string>(), seen = { iced: 0, clear: 0, king: 0, shelf: 0, rows: 0, open: 0, song: 0, judged: 0 };
const CASES: [string, any][] = [];
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4, rando_pots: 1 }, { rando_entrances: 3, rando_open_door: 0 }, { rando_songs: 0 }, { rando_keys: 0, rando_shops: 2 }])
  CASES.push([`preset ${g} ${JSON.stringify(more)}`, { ...presetSettings(g, false), ...more }]);
CASES.push(["the defaults", nextSeedDefaults()], ["No Logic (the Tracker)", { ...presetSettings(2, true), rando_pots: 1 }]);
for (const [who, settings] of CASES) for (const seed of [1, 2]) {
  const run = observe69(seed, settings) as any, needs = run.made.needs, prog = run.made.progression;
  if (!prog.has(BOTTLE)) continue;
  const rows = new Map(Object.values(run.tr.rows).flat() as any[]);
  const all = prog.a.filter((i: string) => i !== MILK), without = (...out: string[]) => new Set(all.filter((i: string) => !out.includes(i)));
  const opens = (rule: any, have: Set<string>) => (waysOf(rule) as any[]).some((w) => w.a.every((i: string) => have.has(i) || !prog.has(i) || i.startsWith("Tokens:")));
  const each = (h: string, f: (rule: any, what: string) => void) => {
    if (needs.get(h) != null) f(needs.get(h), "the rule");
    if (rows.get(h) != null) { seen.rows++; f(rows.get(h), "the Tracker's line"); }
  };
  for (const h of iced) each(h, (rule, what) => {
    seen.iced++;
    if (opens(rule, without(BOTTLE, RUTO))) problems.add(`${who}: ${what} of ${h}, behind the Cavern's red ice, opens with no bottle`);
  });
  each(LESSON, (rule, what) => { if ((waysOf(rule) as any[]).some((w) => !w.has(BOTTLE))) problems.add(`${who}: ${what} of the Serenade's chest names no bottle`); });
  each(SERENADE, (rule, what) => {
    seen.song++;
    if (opens(rule, without(BOTTLE, RUTO))) problems.add(`${who}: ${what} of the Serenade, whose chest is behind the Cavern's red ice, opens with no bottle`);
    // (nor is the Letter alone enough, unless the way says that King Zora has read it: the chest asks the bottle itself, bug 782)
    const bare = (waysOf(rule) as any[]).find((w) => !w.has(BOTTLE));
    if (bare) problems.add(`${who}: ${what} of the Serenade names no bottle, as its chest does: ${bare.a.join(" + ")}`);
    if (!opens(rule, without())) problems.add(`${who}: ${what} of the Serenade does not open with everything`);
  });
  if (seed === 1 && !settings.rando_no_logic && needs.get(SERENADE) != null) {   // (the second judge, on its own: the song waits for the chest, and the chest's every way for the bottle)
    const { places } = judge(raw, (huntOne(seed, settings) as any).seedInput) as any, song = places.get(SERENADE), chest = places.get(LESSON);
    seen.judged++;
    if (!song?.ways.length || !song.ways.every((w: any[]) => w.some((x) => x.e?.startsWith("@open:") && [LESSON, chest?.name].includes(x.e.slice(6))))) problems.add(`${who}: the judge: the Serenade does not wait for its chest`);
    if (!chest?.ways.length || !chest.ways.every((w: any[]) => w.some((x) => x.e === "@bottle"))) problems.add(`${who}: the judge: the Serenade's chest opens with no bottle`);
  }
  for (const h of clear) each(h, (rule) => { seen.clear++; if (opens(rule, without(BOTTLE, RUTO))) seen.open++; });
  each(KING, (rule, what) => {
    seen.king++;
    if (opens(rule, without(BOTTLE, RUTO, BOOTS))) problems.add(`${who}: ${what} of King Zora's gift opens with no bottle, the Water Temple shut`);
    if (!opens(rule, without())) problems.add(`${who}: ${what} of King Zora's gift does not open with everything`);
    // (whoever can beat the Water Temple finds him thawed: seen where nothing else asks the bottle, both dungeons at home)
    if (!settings.rando_entrances || settings.rando_entrances < 2) if (!opens(rule, without(BOTTLE))) problems.add(`${who}: ${what} of King Zora's gift, everything but a bottle: the Letter is one`);
  });
  for (const h of shelves) each(h, (rule, what) => {
    seen.shelf++;
    // (a child: the river's Silver Scale from the lake, or bombs and the Lullaby; the Hammer and the Boots are an adult's)
    if (opens(rule, without("Item_Scale_Silver", "Item_Scale_Gold", "Item_BombBag_Small"))) problems.add(`${who}: ${what} of the Zora shop's ${h} opens by an adult's way`);
  });
}
const said = [...problems];
assert.deepEqual(said.slice(0, 10), [], said.length + " problems");
assert.ok(seen.iced > 300 && seen.king > 50 && seen.shelf > 100 && seen.open > 5 && seen.song > 40 && seen.judged > 15, JSON.stringify(seen));
console.log("red_ice: ok", JSON.stringify(seen));
