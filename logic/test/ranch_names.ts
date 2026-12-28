// @way2-check suite=rules needs=data seconds=5 why="bug 705: what lies inside Lon Lon Ranch is named so, in the list of checks and in the hints, and what lies outside is not"
// The map has a small box by the ranch's tower (its size 9.4 m) that the names' reach made 60 m wide: a hole 70 m south of
// it was the ranch, and a Gold Skulltula inside the walls was not. The ranch is its walls (hints/src/ranch.ts, the
// outline the mod has shown the ranch's own map by since 2026-11-24) and that tower.
import assert from "node:assert/strict";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";

const HOLE = "a6a4e87da18fa678", RANCH = "Lon Lon Ranch";   // (the hole's way in: (-156, 338))
const INSIDE = ["04be4a8ff29f2099", "dc8113831c56b194"], TOWER = ["25e6072d4df023b3", "f21b7ae43e7ff515", "88358af5b5300aa9"];
const problems: string[] = [];
let looked = 0, others = 0;
for (const g of [2, 3, 4]) {
  const run = observe69(1, presetSettings(g, false)) as any;
  for (const f of (run.out.files["checks.txt"] as string).split("\n").map((l) => l.split("|"))) {
    if (f.length < 7 || f[2] !== "HyruleField") continue;
    const says = f[1].includes(RANCH), is = INSIDE.includes(f[6]) || TOWER.includes(f[6]);
    if (is || f[6] === HOLE) looked++; else others++;
    if (says !== is) problems.push(`preset ${g}: ${f[6]} at ${f[4]} is named ${f[1]}`);
  }
}
assert.deepEqual(problems, []);
assert.ok(looked >= 13 && others > 50, JSON.stringify({ looked, others }));
// (Everything, seed 80 as made before the fix: the hole's Skulltula held the Spirit Temple's Boss Key. Whatever it holds
//  now, no hint sends a player to the ranch for it, and what the gifts there hold is still told as the ranch's)
let told = 0;
for (let seed = 1; seed <= 60; seed++) {
  const run = observe69(seed, presetSettings(3, false)) as any, D = run.out.decisions;
  const hints = new Set<string>([...JSON.stringify(D.hints).matchAll(/They say that ([^"\\]*?) can be found in Hyrule Field \(Lon Lon Ranch\)/g)].map((m) => m[1]));
  told += hints.size;
  const held = new Map<string, string>([...D.gives, ...D.skullDrops, ...D.heartDrops]);
  const there = [...INSIDE, ...TOWER, "33437a1475511b01", "22bf8064463f9177"].filter((h) => held.has(h)).length;
  if (hints.size > there) problems.push(`Everything ${seed}: ${[...hints].join("; ")}`);
}
assert.deepEqual(problems, []);
assert.ok(told > 3, "hints to the ranch: " + told);
console.log("ranch_names: ok", JSON.stringify({ looked, others, told }));
