// @way2-check suite=rules needs=data seconds=40 why="bug 879: adult Link does not crawl (the owner): what lies behind the crawl holes of the Well and the Deku Tree asks a child, and the rest of the Well stays open to an adult"
// The owner, from play, 2026-12-24: "adult link cant crawl through the holes, theres a handful of places in bottom of the well adult
// cant reach, alot of it can be reached by adult though". By the maps (FldObj_AirWall_CrawlHole, CrawlAnchor):
//   - the Well has two: at (0, 98.8, -59 to -63), the way to Dead Hand, behind which lie rooms 2, 8, 11 and 12, all of the map past
//     z -63; and at (-5.3, 97.5, -2 to -3.5), before one chest under the middle room;
//   - the Deku Tree has two: at (-53 to -58, 120.3, 0) on the third floor, behind it one chest, and at (-37 to -43, 80.7, 5 to 8) in the
//     basement, behind it the back room's Gold Skulltula;
//   - the Spirit Temple has three, all in the child's part, whose rows let no adult in.
// Walked over the maps' own floors as an adult, with Hover Boots and Longshot too, the holes shut and then open to him: just
// these are gained. The holes outside the dungeons stand in a child's map alone, or are Lake Hylia's (bug 728, child_alone.ts).
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const WELL = "BottomOfTheWell", TREE = "InsideTheDekuTree", SPIRIT = "SpiritTemple", ON = 3;   // (ADULT_DOORS_ON)
type Atom = { w?: string, l?: number, e?: string };
const behind = new Map<string, string>(), open = new Set<string>(), spirit = new Set<string>();
for (const f of raw.world as any[]) for (const d of [WELL, TREE, SPIRIT]) if (f.rel.includes(`/${d}/`)) for (const x of f.actors) {
  if (!/^(Obj_Pot_|Obj_TBox_[A-Z]|Enemy_Skulltula_Gold|Obj_Heart_)/.test(x.g) || !x.t) continue;
  const room = (x.d ?? []).find(([p]: any[]) => p === "DefaultDungeonRoomIndex")?.[2], [X, Y, Z] = x.t;
  if (d === SPIRIT) { if ([2, 3, 4].includes(room)) spirit.add(x.h); continue; }
  const past = d === WELL ? Z < -63 || (Y < 97 && Math.hypot(X, Z + 5) < 3) : (room === 3 && X < -58) || room === 11;
  if (past) behind.set(x.h, d); else if (d === WELL) open.add(x.h);
}
assert.deepEqual([...behind.keys()].map((h) => h.slice(0, 8)).sort(), ["1bd24f73", "294e0b13", "2de78863", "4b5a948b", "5341bac2", "5428ef06", "5abffa2c", "9dc359c4", "a2a137bb", "e721a50e", "f2e27d6a", "fe0a277a"]);
assert.equal(open.size, 49, "the Well's other checks and pots");
assert.equal(spirit.size, 7, "the Spirit Temple's, past its first hole");
// (eight pots before the holes borrow the rows of two chests behind them: a cure made on the shared rows would shut an adult out)
const BORROWERS = ["bb8d9fa5", "725f321f", "7e46187d", "de99fdd5", "2b9893d4", "f78df744", "614fc1bf", "9e83a0ee"].map((s) => [...open].find((h) => h.startsWith(s))!);
assert.ok(BORROWERS.every(Boolean), "the eight pots before the holes stand in the Well's map");

const problems: string[] = [], seen = { ways: 0, lines: 0, judged: 0, adults: 0, dry: 0, spirit: 0, borrowers: 0 };
const doors = new Map<string, number>(), GROWN = ["Weapon_Sword_Master", "Item_Range_Bow", "Item_Hookshot", "Item_Longshot", "Item_Hammer", "Item_HoverBoot", "Item_HeavyBoot"];
const child = (w: Atom[]) => w.some((x) => /^@door:.*:child$/.test(x.e ?? "")), grown = (w: Atom[]) => w.some((x) => /^@door:.*:adult$/.test(x.e ?? ""));
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_entrances: 0, rando_open_door: 1 }, { rando_entrances: 0, rando_open_door: 1, rando_open_deku: 0 }, { rando_entrances: 3 }, { rando_entrances: 4, rando_open_door: 1, rando_boss_shuffle: 1 },
  { rando_entrances: 4, rando_adult_doors: 0 }, { rando_entrances: 4, rando_open_door: 1, rando_open_deku: 0 }]) for (const seed of [1, 3, 6, 8]) {   // (doors shuffled: in seed 3 the Deku Tree is behind its own door, in seed 6 the Well; in seed 1 the
  //  Well is behind the Deku Tree's, in seed 8 the Deku Tree behind the Well's: doors that both ages walk through)
  const settings = { ...presetSettings(g, false), rando_adult_doors: ON, rando_pots: 1, ...more } as any, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  const run = observe69(seed, settings) as any, needs = run.made.needs, prog = run.made.progression, lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]);
  const input = (huntOne(seed, settings) as any).seedInput, home = (d: string) => (input.behind as [string, string][]).every(([x, door]) => x !== d || door === d);
  // the maker, where the dungeon is behind its own door: a child comes to the Well by the Song of Storms, and to the closed Deku Tree with the
  // sword and the shield; an adult walks into both. So a way with no Song of Storms, or no sword, is an adult's
  for (const [rules, what] of [[needs, "its rule"], [lines, "its Tracker line"]] as const) {
    for (const [h, d] of behind) {
      const rule = rules.get(h), mark = d === WELL ? "Item_Melody_StormSong" : settings.rando_open_deku ? null : "Item_Sword_Kokiri";
      if (rule == null || !home(d)) continue;
      seen.ways++; if (what !== "its rule") seen.lines++;
      const his = (waysOf(rule) as any[]).find((w) => (mark !== null && prog.has(mark) && !w.has(mark)) || (d === TREE && !w.has("Item_Range_SlingShot") && !w.has("Item_Boomerang")));
      if (his) problems.push(`${who}: ${h.slice(0, 8)}, ${what} lets an adult through a crawl hole: ${his.a.join(" + ") || "nothing"}`);
    }
    // the maker behind another door. No child's way needs what is an adult's, so of the ways that no shorter one covers none names it;
    // and by the Well's door he needs the Song of Storms, by the closed Deku Tree's the sword
    if (settings.rando_entrances) for (const [h, d] of behind) {
      const rule = rules.get(h), door = (input.behind as [string, string][]).find(([, x]) => x === d)?.[0];   // ([the door, what lies behind it])
      if (rule == null || door === undefined || door === d) continue;
      const all = waysOf(rule) as any[], least = all.filter((w) => !all.some((v) => v !== w && v.a.length < w.a.length && v.a.every((i: string) => w.has(i))));
      const mark = door === WELL ? "Item_Melody_StormSong" : door === TREE && !settings.rando_open_deku ? "Item_Sword_Kokiri" : null;
      doors.set(`${d} by ${door}`, (doors.get(`${d} by ${door}`) ?? 0) + 1);
      const his = least.find((w) => GROWN.some((i) => w.has(i)) || (mark !== null && prog.has(mark) && !w.has(mark)));
      if (his) problems.push(`${who}: ${h.slice(0, 8)}, ${what} lets an adult through a crawl hole behind ${door}'s door: ${his.a.join(" + ") || "nothing"}`);
    }
    // (an adult comes to the Well behind its own door, with its doors in the shuffle: his way names the Master Sword or the Song of Time)
    if (home(WELL) && settings.rando_entrances === 4 && settings.rando_adult_doors === ON && (prog.has("Weapon_Sword_Master") || prog.has("Item_Melody_TimeSong"))) for (const h of BORROWERS) {
      seen.borrowers++;
      if (!(waysOf(rules.get(h)) as any[]).some((w) => w.has("Weapon_Sword_Master") || w.has("Item_Melody_TimeSong"))) problems.push(`${who}: ${h.slice(0, 8)}, a pot before the holes, ${what} lets no adult in`);
    }
    if (home(WELL)) for (const h of open) if (rules.get(h) != null && (waysOf(rules.get(h)) as any[]).some((w) => !w.has("Item_Melody_StormSong"))) seen.dry++;
  }
  // the judge, whatever door they lie behind: a way through a hole comes in by a child's door
  const { places } = judge(raw, input) as any;
  for (const h of behind.keys()) for (const w of (places.get(h)?.ways ?? []) as Atom[][]) {
    seen.judged++;
    if (!child(w)) problems.push(`${who}: ${h.slice(0, 8)} (${places.get(h).name}), the judge lets an adult through a crawl hole: ${w.map((x) => x.e ?? x.w).join(" + ")}`);
  }
  for (const h of spirit) for (const w of (places.get(h)?.ways ?? []) as Atom[][]) { seen.spirit++; if (!child(w)) problems.push(`${who}: ${h.slice(0, 8)} (${places.get(h).name}), an adult in the child's part of the Spirit Temple`); }
  if ((input.behind as [string, string][]).some(([x, door]) => x === WELL && door === WELL)) for (const h of BORROWERS) if (!((places.get(h)?.ways ?? []) as Atom[][]).some((w) => grown(w) && !child(w)))
    problems.push(`${who}: ${h.slice(0, 8)}, a pot before the holes, the judge lets no adult in`);
  for (const h of open) if (((places.get(h)?.ways ?? []) as Atom[][]).some((w) => grown(w) && !child(w))) seen.adults++;
}
assert.deepEqual([...new Set(problems)].slice(0, 12), [], problems.length + " problems behind the crawl holes");
// (and the rest of the Well is an adult's as before: some 40 of its checks in every seed that lets him in)
for (const pair of [`${WELL} by ${TREE}`, `${TREE} by ${WELL}`]) assert.ok((doors.get(pair) ?? 0) >= 20, "the maker, " + pair + "'s door: " + JSON.stringify([...doors]));
assert.ok(seen.ways > 150 && seen.lines > 60 && seen.judged > 500 && seen.spirit > 100 && seen.dry > 600 && seen.adults > 1000 && seen.borrowers >= 48, JSON.stringify(seen));
console.log("crawl_holes: ok", JSON.stringify(seen), JSON.stringify(Object.fromEntries(doors)));
