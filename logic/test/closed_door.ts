// @way2-check suite=rules needs=data seconds=25 why="Door of Time Closed: what only an adult reaches asks the three stones, and what waits for the carpenters' rescue asks what gets past the kitchen"
// With the Door of Time closed the first adult comes after the three Spiritual Stones, so what only an adult can reach
// asks what those three bosses ask: the Goron's Bracelet (the bomb flower at the Cavern's door) and the Boomerang (Jabu-
// Jabu's Barinade) among it. With the Deku Tree and the Forest open from the start such a rule lost its Kokiri Sword to
// Deku Sticks first and was then no longer known as an adult's: the Bracelet could lie at a spot that waits for the
// Bracelet (Standard, seeds 7, 27, 38, 156 and 194: impossible).
// What Link starts with is taken out of the rules too: with the Bomb Bag, the Slingshot, the Boomerang or (the Deku Tree
// shut) the Kokiri Sword from the start the rules of hearts, Gold Skulltulas and pots had lost it before that step, and
// the Bracelet, or the Song of Storms with a stone's dungeon behind the Well's door, could lie there (bug 788).
// The carpenters' cells lie past the fortress's kitchen: the Bow, the Hover Boots or a Hookshot.
// Which checks those are says the second judge (tools/second_solver.mjs), from the raw tables and not from the maker.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { judge } from "../../tools/second_solver.mjs";
import { observe69, raw, seedFor } from "../../tools/second_solver_hunt.mjs";

// (a pot in the child's map alone borrows the rules of two neighbours, one of them an adult's: no adult ever sees it)
const files = new Map<string, string[]>();
for (const f of JSON.parse(readFileSync(new URL("../../mod/test/local/world.json", import.meta.url), "utf8")).files) for (const x of f.actors) if (x.h) files.set(x.h, [...files.get(x.h) ?? [], f.rel]);
const childOnly = (h: string) => files.has(h) && files.get(h)!.every((rel) => rel.includes("_Child_"));
const plain = { rando_open_door: 0, rando_entrances: 0, rando_boss_shuffle: 0, rando_adult_doors: 0 };
const BRACELET = "Item_Gauntlet_Goron", BOOMERANG = "Item_Boomerang", KITCHEN = ["Item_Range_Bow", "Item_HoverBoot", "Item_Hookshot", "Item_Longshot"];
const problems: string[] = [], seen = { adult: 0, rescue: 0, seeds: 0, well: 0 };
for (const [name, preset, more, seeds] of [
  ["Beginner", 1, {}, [1]], ["Standard", 2, {}, [7, 27, 38, 156, 194]], ["Everything", 3, {}, [1]], ["Standard, the Forest closed", 2, { rando_open_forest: 0 }, [1]],
  ["Standard, pots on", 2, { rando_pots: 1 }, [1]], ["Standard, Door open", 2, { rando_open_door: 2 }, [1]],
  ["Beginner, the Bomb Bag from the start", 1, { rando_start_items: "BB" }, [1, 2]], ["Beginner, the Slingshot from the start", 1, { rando_start_items: "SL" }, [1]],
  ["Beginner, the Boomerang from the start", 1, { rando_start_items: "BM" }, [1]], ["Beginner, the Kokiri Sword from the start, the Deku Tree shut", 1, { rando_start_items: "KS", rando_open_deku: 0 }, [1]],
  ["Standard, Mixed, the Bomb Bag from the start", 2, { rando_start_items: "BB", rando_entrances: 4 }, [1, 2, 3, 4, 5, 6]],
] as [string, number, any, number[]][]) for (const seed of seeds) {
  const ini = { ...presetSettings(preset, false), ...plain, ...more } as any, run = observe69(seed, ini) as any;
  const r = judge(raw, seedFor(run, ini), { families: false }) as any;
  seen.seeds++;
  const asks = [BRACELET, BOOMERANG].filter((i) => i !== BOOMERANG || ini.rando_start_items !== "BM");
  // (a stone's dungeon behind the Well's door: the Song of Storms opens it)
  if (seedFor(run, ini).behind.some(([door, d]: string[]) => door === "BottomOfTheWell" && ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly"].includes(d))) { asks.push("Item_Melody_StormSong"); seen.well++; }
  if (!r.possible) problems.push(`${name} ${seed}: impossible, says the second judge`);
  for (const [h, p] of r.places) {
    if (!p.plan || p.src === "none" || p.src === "borrowed" || !p.ways?.length || run.made.needs.get(h) == null) continue;
    const ways = waysOf(run.made.needs.get(h)) as any[], every = (e: string) => p.ways.every((w: any[]) => w.some((x) => x.e === e));
    if (ini.rando_open_door === 0 && every("@adult") && !childOnly(h)) {
      seen.adult++;
      for (const w of ways) if (asks.some((i) => !w.has(i))) { problems.push(`${name} ${seed}: ${p.area} ${p.name} ${h}: an adult's way without the three stones' ${asks.filter((i) => !w.has(i)).join(", ")}`); break; }
    }
    // (the Card is no item: it is the tables' word for a camp whose carpenters are free, so it asks the kitchen too)
    const rescue = (w: any[]) => w.some((x) => x.e === "@rescue" || x.w === "Gerudo Membership Card");
    if (p.ways.some(rescue) && p.ways.every((w: any[]) => rescue(w) || w.some((x) => ["Bow", "Hover Boots", "Progressive Hookshot"].includes(x.w)))) {
      seen.rescue++;
      for (const w of ways) if (!KITCHEN.some((i) => w.has(i))) { problems.push(`${name} ${seed}: ${p.area} ${p.name} ${h}: the rescue with nothing that gets past the kitchen`); break; }
    }
  }
}
assert.deepEqual(problems.slice(0, 16), [], problems.length + " problems");
assert.ok(seen.adult > 300 && seen.rescue > 20 && seen.well > 1, JSON.stringify(seen));
console.log("closed_door: ok", JSON.stringify(seen));
