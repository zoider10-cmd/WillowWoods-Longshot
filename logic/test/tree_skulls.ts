// @way2-check suite=rules needs=data seconds=45 why="bug 874: a Gold Skulltula outdoors that stands in both ages' maps asks what kills it on every way: a child's arm or his sticks, or an adult's; the Song of Storms is none"
// Two Gold Skulltulas fall out of trees in Hyrule Field, the ranch's 04be4a8f and the lone pine's 1e38e8d2, in both ages' maps.
// Their row let a child have them with the Song of Storms and an ocarina, with a Scale, or once an adult with the Bracelet
// had opened a way: in the original each of these brings him Deku Sticks. Here no stick lies in any hole the song opens (the
// maps, read 2026-12-24), Zora's Domain has one in a pot, which with the pots shuffled is a check, and whether what an adult
// opened stands open for the child is not seen. Sticks are sure in Goron City, by Zelda's Letter, with the Deku Tree and the
// forest open (bug 595): so it is asked of every young Link's Skulltula, and of these two alike.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const TREES = ["04be4a8ff29f2099", "1e38e8d23596eecf"], SWORD = "Item_Sword_Kokiri", MASTER = "Weapon_Sword_Master", LETTER = "Item_ZeldaLetter", TIME = "Item_Melody_TimeSong", LEDGE = "eb4b316000a26034";
const CHILD = [SWORD, "Item_Range_SlingShot", "Item_Boomerang", "Item_BombBag_Small", "Item_DinFire"], ADULT = [MASTER, "Item_Range_Bow", "Item_Hookshot", "Item_Longshot", "Item_Hammer"];
const WORDS = ["Kokiri Sword", "Slingshot", "Boomerang", "Bomb Bag", "Dins Fire", "Bow", "Progressive Hookshot", "Megaton Hammer", "Master Sword"];
type Atom = { w?: string, l?: number, e?: string };
// (by the map: every Gold Skulltula outside the dungeons with an actor in a child's map and in an adult's)
const DUNGEONS = new Set(["BottomOfTheWell", "GerudoTrainingGround", "IceCavern", "InsideGanonCastle", ...Object.values(raw.dungeon.by_actor as Record<string, any>).map((e) => e.folder as string)]);
const maps = new Map<string, string[]>();
for (const f of raw.world as any[]) if (!DUNGEONS.has(f.rel.split("/")[1])) for (const x of f.actors) if (x.g.startsWith("Enemy_Skulltula_Gold")) maps.set(x.h, [...(maps.get(x.h) ?? []), f.rel]);
const both = [...maps].filter(([, rels]) => rels.some((r) => /_Child_/.test(r)) && rels.some((r) => /_Adult_/.test(r))).map(([h]) => h);
assert.ok(both.length >= 5 && TREES.every((h) => both.includes(h)), "the Skulltulas of both maps: " + both.join(" "));

const problems: string[] = [], seen = { ways: 0, lines: 0, own: 0, judged: 0, sticks: 0, sworn: 0, storms: 0, potted: 0 };
const MORE: Record<string, number>[] = [{}, { rando_open_door: 0 }, { rando_open_door: 1 }, { rando_open_door: 1, rando_master_sword: 0 }, { rando_master_sword: 0 }, { rando_open_forest: 0 }, { rando_open_forest: 0, rando_open_door: 1 },
  { rando_open_deku: 0 }, { rando_open_deku: 0, rando_open_door: 1 }, { rando_letter: 0 }, { rando_skulltulas: 0 }, { rando_entrances: 0, rando_magic: 1 }, { rando_open_forest: 0, rando_songs: 0, rando_open_door: 0 },
  { rando_pots: 1 }, { rando_pots: 1, rando_letter: 0 }, { rando_pots: 1, rando_open_door: 1 }];
for (const g of [1, 2, 3, 4]) for (const more of MORE) for (const seed of [1, 2]) {
  const settings = { ...presetSettings(g, false), ...more } as any, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  const run = observe69(seed, settings) as any, needs = run.made.needs, prog = run.made.progression, lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]);
  if (!prog.has(SWORD)) continue;
  const goronSticks = settings.rando_open_deku && settings.rando_open_forest && !run.w.pots.has(LEDGE);   // (bug 924: with Pot shuffle that pot is a check)
  if (settings.rando_open_deku && settings.rando_open_forest && !goronSticks) seen.potted++;
  const armed = (w: any): boolean => {
    if ([...CHILD, ...ADULT].some((i) => w.has(i))) return true;
    if (goronSticks && (w.has(LETTER) || !prog.has(LETTER))) { seen.sticks++; return true; }
    // (an adult has the Master Sword from the pedestal, unless it is shuffled)
    if (!prog.has(MASTER) && (settings.rando_open_door === 1 || w.has(TIME))) { seen.sworn++; return true; }
    return false;
  };
  const { places } = judge(raw, (huntOne(seed, settings) as any).seedInput) as any;
  // (its own rule, what the Tracker falls back to where a check has no line, for the two alone: the Lost Woods' ledge and the
  //  Colossus's rock ask their weapon a step later, FIGHT_ASKS, and always have a rule or a line)
  for (const h of both) {
    for (const [what, rule] of [["its rule", needs.get(h)], ["its Tracker line", lines.get(h)], ["its own rule", run.w.skulls.has(h) && TREES.includes(h) ? run.made.skullAsks(h) : null]] as [string, any][]) {
      if (rule == null) continue;
      const ways = waysOf(rule) as any[], bare = ways.find((w) => !armed(w));
      seen.ways += ways.length; if (what === "its Tracker line") seen.lines++; if (what === "its own rule") seen.own++;
      if (TREES.includes(h) && ways.some((w) => w.has("Item_Melody_StormSong"))) seen.storms++;
      if (bare) problems.push(`${who}: ${h.slice(0, 8)}, ${what} has a way with nothing to kill it: ${bare.a.join(" + ") || "nothing"}`);
      if (TREES.includes(h) && !ways.length) problems.push(`${who}: ${h.slice(0, 8)}, ${what} has no way`);
    }
    const at = places.get(h);
    if (!at) continue;
    seen.judged++;
    for (const w of at.ways as Atom[][]) if (!w.some((x) => WORDS.includes(x.w ?? "") || x.e === "@item:" + MASTER || (x.e === "@adult" && !settings.rando_master_sword)))
      problems.push(`${who}: ${h.slice(0, 8)} (${at.name}), the judge has a way with nothing to kill it: ${w.map((x) => x.e ?? x.w).join(" + ") || "nothing"}`);
  }
}
assert.deepEqual([...new Set(problems)].slice(0, 12), [], problems.length + " problems with the Skulltulas of both maps");
assert.ok(seen.ways > 1000 && seen.lines > 100 && seen.own > 100 && seen.judged > 200 && seen.sticks > 20 && seen.sworn > 5 && seen.potted >= 18, JSON.stringify(seen));

// Two seeds that placement 84 made impossible: the child held the song and an ocarina, and no weapon.
const bad = ([[1, 149], [3, 25]] as const).filter(([g, s]) => !(huntOne(s, presetSettings(g, false)) as any).possible);
assert.deepEqual(bad, []);
console.log("tree_skulls: ok", JSON.stringify({ both: both.length, ...seen }));
