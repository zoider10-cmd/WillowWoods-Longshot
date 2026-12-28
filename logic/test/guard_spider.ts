// @way2-check suite=rules needs=data seconds=30 why="bug 878: the Market guard house's Gold Skulltula is a child's with bare hands (a thrown pot kills it), every other child's Skulltula outdoors asks a weapon as before"
// Seen in the game on 2026-12-24: a child with no sword, Slingshot, Boomerang, bombs, Bombchus or sticks rolled into the crate, the
// Skulltula fell to the floor, and a pot thrown from 4.5 m killed it. Some forty pots stand in that room of the child's Market.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const GUARD = "7c1a05315f83c34d", rels = new Map<string, Set<string>>(), at = new Map<string, any>();
for (const f of raw.world as any[]) for (const x of f.actors) { if (!rels.has(x.h)) rels.set(x.h, new Set()); rels.get(x.h)!.add(f.rel); at.set(x.h, x); }
assert.deepEqual([...rels.get(GUARD)!].map((r) => /Market_Child/.test(r)), [true], "it stands in the child's Market alone");
const near = (h: string) => Math.hypot(...[0, 1, 2].map((k) => at.get(h).t[k] - at.get(GUARD).t[k]));
const pots = [...rels].filter(([h, r]) => /^Obj_Pot_/.test(at.get(h).g) && at.get(h).t && [...r].every((x) => /Market_Child/.test(x)) && near(h) < 6).map(([h]) => h);
assert.ok(pots.length > 5, "the pots about it");
const others = [...rels].filter(([h, r]) => h !== GUARD && at.get(h).g.startsWith("Enemy_Skulltula_Gold") && [...r].every((x) => /_Child_/.test(x))).map(([h]) => h);
assert.equal(others.length, 24, "the other Gold Skulltulas of a child's maps alone");
const WEAPONS = ["Weapon_Sword_Kokiri", "Item_Sword_Kokiri", "Item_ZeldaLetter", "Item_Range_SlingShot", "Item_Boomerang", "Item_BombBag_Small"];
const JUDGED = ["Kokiri Sword", "Slingshot", "Boomerang", "Bomb Bag"];

const problems: string[] = [], seen = { rules: 0, lines: 0, judged: 0, bare: 0, others: 0, othersJudged: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_forest: 0, rando_open_deku: 0 }, { rando_open_door: 1 }, { rando_entrances: 0 }]) {
  const settings = { ...presetSettings(g, false), rando_pots: 1, ...more } as any, who = `preset ${g} ${JSON.stringify(more)}`;
  const run = observe69(3, settings) as any, lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]);
  const asks = (rule: any): string[] => (waysOf(rule) as any[]).map((w) => [...w.a].sort().join(" + ") || "nothing");
  const enough = (rule: any, than: any) => (waysOf(than) as any[]).every((v) => (waysOf(rule) as any[]).some((w) => w.a.every((i: string) => v.has(i))));
  for (const [rules, what] of [[run.made.needs, "its rule"], [lines, "its Tracker line"]] as const) {
    const mine = rules.get(GUARD), theirs = pots.map((h) => rules.get(h)).filter((r) => r != null);
    if (mine == null || !theirs.length) continue;
    seen.rules++; if (what !== "its rule") seen.lines++;
    // (what the pots beside it ask is the way to the room; the Skulltula asks no more)
    if (!theirs.some((r) => enough(mine, r))) problems.push(`${who}: ${what} asks ${asks(mine).join(" | ")}, the pots beside it ${asks(theirs[0]).join(" | ")}`);
    if (asks(mine).includes("nothing")) seen.bare++;
    for (const h of others) if (rules.get(h) != null) for (const w of waysOf(rules.get(h)) as any[]) { seen.others++; if (!WEAPONS.some((i) => w.has(i))) problems.push(`${who}: ${h.slice(0, 8)}, ${what} asks no weapon: ${w.a.join(" + ") || "nothing"}`); }
  }
  const { places } = judge(raw, (huntOne(3, settings) as any).seedInput) as any;
  const ways = (h: string) => (places.get(h)?.ways ?? []) as { w?: string, l?: number, e?: string }[][], say = (w: any[]) => w.map((x) => x.e ?? x.w).join(" + ") || "nothing";
  if (ways(GUARD).length) {
    seen.judged++;
    const pot = pots.find((h) => ways(h).length)!;
    if (!ways(pot).every((v) => ways(GUARD).some((w) => w.every((x) => v.some((y) => (y.e ?? y.w) === (x.e ?? x.w) && (y.l ?? 1) >= (x.l ?? 1)))))) problems.push(`${who}: the judge asks ${ways(GUARD).slice(0, 4).map(say).join(" | ")}, of the pot beside it ${ways(pot).slice(0, 4).map(say).join(" | ")}`);
  }
  for (const h of others) for (const w of ways(h)) { seen.othersJudged++; if (!JUDGED.some((i) => w.some((x) => x.w === i))) problems.push(`${who}: ${h.slice(0, 8)}, the judge asks no weapon: ${say(w)}`); }
}
assert.deepEqual([...new Set(problems)].slice(0, 12), [], problems.length + " problems with a child's Skulltulas");
assert.ok(seen.rules >= 24 && seen.lines >= 12 && seen.judged > 12 && seen.bare > 12 && seen.others > 500 && seen.othersJudged > 500, JSON.stringify(seen));
console.log("guard_spider: ok", JSON.stringify(seen));
