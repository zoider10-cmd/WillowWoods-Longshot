// @way2-check suite=rules needs=data seconds=6 why="bug 706: a dungeon's chest is named after the map, the compass or the small key the game has in it, not after the rupee put there first"
// With the maps and compasses given at the start, and with Key Rings, the seed maker puts a rupee where they were before
// it shuffles; the names took that rupee for what the game has there. The words are the ones other settings show. And
// three Gold Skulltulas at the two castles stand in maps whose names tell no age: two for a child, one for an adult.
import assert from "node:assert/strict";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const WORDS: Record<string, string> = { Item_Dungeon_Map: "map", Item_Dungeon_Compass: "compass", Item_Dungeon_SmallKey: "small key" };
const AGES: Record<string, string> = { "22c0f7dff5ebb86d": "C", "7f28485fa5d3688f": "C", "4e13cc311cd04df4": "A" };
const inGame = new Map<string, string>();
for (const f of raw.world as any[]) for (const x of f.actors) if (x.h && x.g.startsWith("Obj_TBox")) for (const [k, , v] of x.d ?? []) if (k === "Drop__DropActor" && v in WORDS) inGame.set(x.h, WORDS[v]);
const problems: string[] = [], seen: Record<string, number> = { map: 0, compass: 0, "small key": 0, ages: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_keyrings: 1 }, { rando_triforce_hunt: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more } as any) as any;
  for (const f of (run.out.files["checks.txt"] as string).split("\n").map((l) => l.split("|"))) {
    if (f.length < 7) continue;
    const word = inGame.get(f[6]);
    if (word) { seen[word]++; if (!f[1].includes(`(${word})`) && f[6] !== run.made.place.magicChest) problems.push(`preset ${g} ${JSON.stringify(more)}: ${f[2]} ${f[6]}: "${f[1]}", the game has a ${word}`); }
    if (AGES[f[6]]) { seen.ages++; if (f[3] !== AGES[f[6]]) problems.push(`preset ${g}: ${f[1]} ${f[6]} is listed for ${f[3]}`); }
  }
}
assert.deepEqual(problems.slice(0, 6), [], problems.length + " problems");
assert.ok(seen.map >= 80 && seen.compass >= 80 && seen["small key"] >= 100 && seen.ages >= 24, JSON.stringify(seen));
console.log("chest_names: ok", JSON.stringify(seen));
