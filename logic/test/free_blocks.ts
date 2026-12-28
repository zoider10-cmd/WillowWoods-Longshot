// @way2-check suite=rules needs=data seconds=20 why="bug 1213's other half: the big push blocks of the Forest, Shadow and Water Temples ask no strength item of an adult; a child, and every other dungeon, ask what they asked"
// The dungeons' tables are the original game's, and ask the Goron's Bracelet ("Progressive Strength Upgrade" 1) of whoever
// passes these push blocks, all of one kind, Obj_MovableBox_A_05:
//   Forest Temple, rooms 7 and 8: 6472a353 and 52d23b35, on the way to 13 checks.
//   Shadow Temple, room 11 (the falling spikes): f6250e77, to chest 503da070 (Falling Spikes Switch Chest), where the original
//     has one of the temple's small keys: so every check past the next lock asked it too: 19 with it.
//   Water Temple, room 8: 6bfad1b8, to the dragon's chest 22bf8064 with a small key, so a way past the first locks could ask the
//     Bracelet for that key; room 14: ce77a8f0, to the Boss Key's chest 90090169, and so to Morpha and what stands before him.
// The rules those tables are made from (ootrr's World files) name the strength in these three temples nowhere else but in "Bombs or
// strength" at the Shadow Temple's skull statues, and every way past those asks the Bomb Bag by name.
// In the REMAKE such a block asks no strength: Link's own push check asks it of the heavy A_04 kind alone (read), and an adult
// with none moved all five in the game: both Forest blocks (2026-12-23), f6250e77, 6bfad1b8 and ce77a8f0 (2026-12-26; 6bfad1b8 only
// after Zelda's Lullaby at its tablet, which every way to 22bf8064 asks where songs are shuffled; else Impa's lesson gives it for nothing); and the Water Temple's e899f265, with Faster block
// pushing on and off (2026-12-26).
//
// (that the five are of that kind, and that no heavy one stands in the three temples: mod/tools/check_push_blocks.py,
//  from the game's own maps; taken for granted here)
//
// Asked here, over the presets, pots, keys at home and anywhere, tiers in any order, and the Door of Time Closed:
// 1. An adult's finished rule, the seed's and the Tracker's, for each check of the three temples, the pots that take their rule and
//    the endings: no strength item (Closed: none but what the way to the first room asks, for the stones), and a table way whole
//    but for that word: the bombs, the Hookshot, the songs and the rest stay.
// 2. A CHILD sent there (Mixed entrances with Ageless items) is asked what he was: nobody saw a child push one.
// 3. The heavy blocks' temple, and every other dungeon's rows, still ask their strength.
// 4. The second judge says the same of 1 and 2.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { judge } from "../../tools/second_solver.mjs";
import { raw as judged, seedFor } from "../../tools/second_solver_hunt.mjs";

const STRENGTH = "Progressive Strength Upgrade", ITEMS = ["Item_Gauntlet_Goron", "Item_Gauntlet_Silver", "Item_Gauntlet_Gold"];
/** each temple's check that lies before every block, which the table asks no strength for */
const FIRST: Record<string, string> = { ForestTemple: "Forest Temple First Room Chest", ShadowTemple: "Shadow Temple Map Chest", WaterTemple: "Water Temple Torches Chest" };
/** how many rows of the table ask the strength on every way, and how many on some */
const ROWS: Record<string, [number, number]> = { ForestTemple: [13, 0], ShadowTemple: [19, 0], WaterTemple: [3, 10] };
type Way = Record<string, number>;
type Entry = { names: string[]; folder: string; kind: string; ways: Way[]; child_ways?: Way[] | null };
const rules65 = JSON.parse(readFileSync(new URL("../../mod/data/rules65.json", import.meta.url), "utf8"));
const tableOf = (s: any): [string, Entry][] => Object.entries(s.rando_master_sword && rules65.dungeon.ms_by_actor ? rules65.dungeon.ms_by_actor : rules65.dungeon.by_actor)
  .map(([d, e]) => [BigInt(d).toString(16).padStart(16, "0"), e as Entry]);
const some = (ws: Way[] | null | undefined) => !!ws?.some((w) => w[STRENGTH] >= 1), every = (ws: Way[] | null | undefined) => !!ws?.length && ws.every((w) => w[STRENGTH] >= 1);
for (const by of [rules65.dungeon.by_actor, rules65.dungeon.ms_by_actor].filter(Boolean)) for (const [D, [all, few]] of Object.entries(ROWS)) {
  const rows = (Object.values(by) as Entry[]).filter((e) => e.folder === D);
  assert.deepEqual([rows.filter((e) => every(e.ways)).length, rows.filter((e) => some(e.ways) && !every(e.ways)).length], [all, few], D + ": the table's rows");
  assert.ok(rows.every((e) => e.ways.every((w) => (w[STRENGTH] ?? 1) === 1)), D + ": no gauntlet");
  if (D === "ShadowTemple") assert.ok(rows.every((e) => e.ways.every((w) => !w[STRENGTH] || w["Bomb Bag"])), "the skull statues' bombs are asked by name");
}

const problems = { adult: [] as string[], child: [] as string[], others: [] as string[], judge: [] as string[] };
const seen = { adult: 0, pots: 0, endings: 0, closed: 0, child: 0, others: 0, judge: 0, judgeChild: 0 };
const STANDARD = presetSettings(2, false), FULL = { ...STANDARD, rando_dungeon_rewards: 1, rando_pots: 1 }, AGELESS = { ...presetSettings(3, false), rando_ageless_items: 1 };
const RUNS: [string, any, number][] = [["Beginner", presetSettings(1, false), 1], ["Standard", STANDARD, 1], ["Everything", presetSettings(3, false), 1], ["Default", nextSeedDefaults(), 1],
  ["rewards and pots", FULL, 1], ["rewards and pots", FULL, 2], ["pots, keys anywhere", { ...FULL, rando_keys: 2 }, 1], ["pots, keys at home", { ...FULL, rando_keys: 0, rando_keyrings: 0 }, 1],
  ["tiers in any order", { ...FULL, rando_progressive: 0, rando_keys: 0, rando_keyrings: 0 }, 1], ["the Master Sword too", { ...FULL, rando_master_sword: 1 }, 1],
  ["Door of Time Closed", { ...FULL, rando_open_door: 0 }, 1], ...Array.from({ length: 12 }, (_, k) => ["Ageless items", AGELESS, k + 1] as [string, any, number])];
for (const [name, settings, seed] of RUNS) {
  const run = observe69(seed, settings) as any, where = `${name} ${seed}`, prog = run.made.progression, P = run.made.place, raw = run.raw;
  assert.ok(prog.has(raw.BR), where + ": the Bracelet is still a gating item");
  const items = new Map<string, string>(raw.DUNGEON_AP_ITEMS);
  const words = (w: Way): string[] => Object.entries(w).map(([n, l]) => items.get(`${n}|${l}`)).filter((i): i is string => i !== undefined && prog.has(i) && !ITEMS.includes(i));
  const front = run.out.front.a, adultDoors = (raw.ENTRANCE_ADULT_PASS as string[]).filter((d) => !front[raw.ADULT_SHUT.get(d)]);
  const table = tableOf(settings), rowOf = new Map(table), places = judge(judged, seedFor(run, settings)).places as Map<string, any>;
  const rulesOf = (h: string): [string, any][] => [["", run.made.needs.get(h)], [", its Tracker rule", run.tr.tneeds.get(h)]].filter(([, r]) => r != null) as [string, any][];
  for (const D of Object.keys(ROWS)) {
    const door = P.doorOf.get(D) ?? D;
    const child = door !== D && !(raw.ENTRANCE_ADULT.includes(door) || door === "DodongoCavern" || door === raw.SPIRIT || adultDoors.includes(door));
    const rows = table.filter(([, e]) => e.folder === D);
    if (child) {   // 2.
      for (const [h, e] of rows) if (every(e.child_ways)) for (const [what, r] of rulesOf(h)) {
        seen.child++;
        if (!(waysOf(r) as any[]).every((w) => w.has(raw.BR))) problems.child.push(`${where}: ${e.names[0]} (${h})${what}: a child is let past without the Bracelet`);
      }
      for (const [h, e] of rows) if (every(e.child_ways) && e.kind !== "bossheart" && places.get(h)) {   // 4.
        seen.judgeChild++;
        if (!places.get(h).ways.filter((w: any[]) => w.some((x) => x.e?.startsWith("@door:") && x.e.endsWith(":child"))).every((w: any[]) => w.some((x) => x.w === STRENGTH))) problems.judge.push(`${where}: ${h}: a child's way without the strength`);
      }
      continue;
    }
    if (door !== D) continue;   // (behind another adult door: that door's own asks are no room's)
    // (what the way INTO the temple asks with the Door of Time Closed)
    const first = rows.filter(([h, e]) => e.names[0] === FIRST[D] && run.made.needs.get(h) != null).map(([h]) => h);
    const closed = settings.rando_open_door === 0, spared = closed ? ITEMS.filter((i) => first.length && (waysOf(run.made.needs.get(first[0])) as any[]).every((w) => w.has(i))) : [];
    if (closed) { assert.deepEqual(spared, [raw.BR], `${where}: ${D}: the stones ask the Bracelet and no gauntlet`); seen.closed++; }
    const look = (h: string, e: Entry, what: string): void => {
      for (const [whose, r] of rulesOf(h)) for (const w of waysOf(r) as any[]) {
        if (ITEMS.some((i) => w.has(i) && !spared.includes(i))) { problems.adult.push(`${where}: ${what} (${h})${whose} asks a strength item: ${w.a.join(", ")}`); break; }
        if (!e.ways.some((t) => words(t).every((i) => w.has(i)))) { problems.adult.push(`${where}: ${what} (${h})${whose} lost more than the strength item: ${w.a.join(", ")}`); break; }
      }
    };
    for (const [h, e] of rows) if (run.made.needs.get(h) != null) { seen.adult++; look(h, e, e.names[0]); }
    for (const [pot, source] of P.ruleAs as Iterable<[string, string]>) {
      const e = rowOf.get(source);
      if (e?.folder !== D || rowOf.get(pot)?.folder === D || run.made.needs.get(pot) == null) continue;
      seen.pots++;
      look(pot, e, "a pot by " + e.names[0]);
    }
    if (settings.rando_dungeon_rewards) {
      const key = raw.BOSS_HEARTS.get(D)[0], ending = [...P.gifts].find(([, g]: any) => g.key === key)![0], heart = rows.find(([, e]) => e.kind === "bossheart")!;
      seen.endings++;
      look(ending, heart[1], "the ending");
    }
    for (const [h, e] of rows) for (const w of places.get(h)?.ways ?? []) {   // 4.
      if (w.some((x: any) => /^@(door|room):.*:child$/.test(x.e ?? ""))) continue;   // (a door no child comes to)
      seen.judge++;
      if (w.some((x: any) => x.w === STRENGTH)) { problems.judge.push(`${where}: ${e.names[0]} (${h}): the second judge asks the strength of an adult`); break; }
    }
  }
  for (const [h, e] of table) if (!ROWS[e.folder] && every(e.ways) && !P.doorOf.has(e.folder) && !e.child_ways?.length) for (const [what, r] of rulesOf(h)) {   // 3.
    seen.others++;
    if (!(waysOf(r) as any[]).every((w) => ITEMS.some((i) => w.has(i)))) problems.others.push(`${where}: ${e.names[0]} (${h})${what}: its strength is gone`);
  }
}
const head = (xs: string[]) => (xs.length > 4 ? [...xs.slice(0, 4).map((x) => x.slice(0, 260)), `... ${xs.length} in all`] : xs);
assert.deepEqual(Object.fromEntries(Object.entries(problems).map(([k, v]) => [k, head(v)])), { adult: [], child: [], others: [], judge: [] }, JSON.stringify(seen));
assert.ok(seen.adult >= 300 && seen.pots >= 100 && seen.endings >= 15 && seen.closed === 3 && seen.child >= 20 && seen.others >= 100 && seen.judge >= 500 && seen.judgeChild >= 10, JSON.stringify(seen));
console.log("free_blocks: ok", JSON.stringify(seen));
