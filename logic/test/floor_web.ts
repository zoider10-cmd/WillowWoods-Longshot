// @way2-check suite=rules needs=data seconds=60 why="bug 866: what lies below the web in the floor of the Deku Tree's hall asks what kills the spiders on the climb to the third floor, from which alone that web breaks"
// The web in the hall's floor (03de66423437a955, 99.8 high) breaks under a fall of 18.8 m and more (SpiderwebParam:
// FallHeight_Break). The second floor is at 107 to 109, the third at 119 to 122: so the third alone, by the vines on which
// three spiders sit. The owner, from play (2026-12-24): they have to be killed, the topmost cannot be passed alive. A child
// does that with the Slingshot or the Boomerang, an adult with the Bow or a Hookshot. (Fire burns such a web as well, but
// that Din's Fire does was never seen: it is not counted as a way down of its own.)
// What lies below is taken from the map here, by its height, and the maker's list has to be the same.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { giftId, judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const TREE = "InsideTheDekuTree", WEB = 99.8, HEART = "f914fa367471a3e3", EMERALD = giftId("reward_deku");
const CHILD = ["Item_Range_SlingShot", "Item_Boomerang"], ADULT = ["Item_Range_Bow", "Item_Hookshot", "Item_Longshot"], CLIMB = [...CHILD, ...ADULT];
const WORDS: Record<string, string[]> = { child: ["Slingshot", "Boomerang"], adult: ["Bow", "Progressive Hookshot"] };
const HEARTS = new Map(Object.entries(raw.dungeon.by_actor as Record<string, any>).filter(([, e]) => e.kind === "bossheart").map(([h, e]) => [e.folder as string, BigInt(h).toString(16).padStart(16, "0")]));
type Atom = { w?: string, l?: number, e?: string };
const height = new Map<string, number>();
for (const f of raw.world as any[]) if (f.rel.includes("/" + TREE + "/")) for (const x of f.actors) if (x.t) height.set(x.h, x.t[1]);
const problems: string[] = [], seen = { ways: 0, lines: 0, own: 0, above: 0, judged: 0, adult: 0, room: 0, guests: 0, pots: 0, below: new Set<string>() };
const say = (w: any) => w.a.join(" + ") || "nothing";

const MORE: Record<string, number | string>[] = [{ rando_skulltulas: 3 }, { rando_skulltulas: 0, rando_heart_pieces: 0 }, { rando_open_door: 1 }, { rando_open_door: 0, rando_songs: 0 }, { rando_open_forest: 0, rando_open_deku: 0 },
  { rando_entrances: 4, rando_adult_doors: 3, rando_open_door: 1 }, { rando_entrances: 4, rando_adult_doors: 3, rando_boss_shuffle: 1 }, { rando_boss_shuffle: 1, rando_dungeon_rewards: 1 },
  { rando_master_sword: 1, rando_open_door: 1 }, { rando_progressive: 0, rando_open_forest: 1 },
  { rando_pots: 1 }, { rando_pots: 1, rando_open_door: 1, rando_entrances: 4, rando_adult_doors: 3 }];
for (const g of [1, 2, 3, 4]) for (const more of MORE) for (const seed of "rando_boss_shuffle" in more ? [1, 3] : [1, 2]) {   // (in seed 3 Gohma and King Dodongo have changed places)
  const settings = { ...presetSettings(g, false), ...more } as any, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  const run = observe69(seed, settings) as any, needs = run.made.needs, lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]);
  const input = (huntOne(seed, settings) as any).seedInput, { places, events } = judge(raw, input) as any;
  const ids = new Set<string>([...needs.keys(), ...places.keys()]);
  // (Pot shuffle on: no pot of the seed lies in the Deku Tree, and none elsewhere borrows the row of what lies below)
  if (settings.rando_pots) {
    seen.pots += run.w.pots.size;
    for (const [h, [area]] of run.w.pots) {
      if (area === TREE || height.has(h)) problems.push(`${who}: a pot in the Deku Tree, ${h}: does it lie below the web, and ask the climb?`);
      const as = String(run.made.place.ruleAs.get(h) ?? "");
      for (const [x, y] of height) if (y < WEB && as.includes(x)) problems.push(`${who}: the pot ${h} (${area}) has the row of ${x}, below the web`);
    }
  }
  for (const h of ids) {
    if (!height.has(h)) continue;
    const below = height.get(h)! < WEB, name = `${h.slice(0, 8)} (${places.get(h)?.name})`;
    for (const [what, rule] of [["its rule", needs.get(h)], ["its Tracker line", lines.get(h)], ["its own rule", run.w.skulls.has(h) ? run.made.skullAsks(h, TREE) : null]] as [string, any][]) {
      if (rule == null) continue;
      const ways = waysOf(rule) as any[];
      if (!below) { seen.above++; continue; }
      seen.below.add(h); seen.ways += ways.length; if (what === "its Tracker line") seen.lines++; if (what === "its own rule") seen.own++;
      const loose = ways.find((w) => !CLIMB.some((i) => w.has(i)));
      if (loose) problems.push(`${who}: ${name}, ${what} has a way down with nothing for the spiders: ${say(loose)}`);
    }
    // the judge, by its own words: every way in by a door asks what THAT age kills them with
    const at = places.get(h);
    if (!at || !below || h === HEART) continue;
    seen.judged++;
    if (!at.ways.length) problems.push(`${who}: ${name}, the judge knows no way`);
    for (const w of at.ways as Atom[][]) checkWay(w, events, `${who}: ${name}, the judge`);
  }
  // the way on: Gohma's room, for whoever is fought there; the Emerald and her heart are had by her fight there
  for (const age of ["child", "adult"]) for (const w of events.get(`@room:${TREE}:${age}`) as Atom[][]) { seen.room++; checkWay(w, events, `${who}: the road to the boss's room, the judge`); }
  // (and by the maker: whichever boss this seed has in her room, his heart asks the climb)
  const guest = (input.fights as [string, string][]).find(([at]) => at === TREE)?.[1] ?? TREE, heart = needs.get(HEARTS.get(guest));
  if (heart != null) {
    if (guest !== TREE) seen.guests++;
    const loose = (waysOf(heart) as any[]).find((w) => !CLIMB.some((i) => w.has(i)));
    if (loose) problems.push(`${who}: the boss in Gohma's room (${guest}) has a way down with nothing for the spiders: ${say(loose)}`);
  }
  // (with the Emerald shuffled its place asks what her heart asks)
  if (needs.get(EMERALD) != null && places.has(EMERALD)) for (const w of waysOf(needs.get(EMERALD)) as any[]) if (!CLIMB.some((i) => w.has(i))) problems.push(`${who}: the Deku Tree's ending has a way down with nothing for the spiders: ${say(w)}`);
}
/** a way that comes in by a door of its age holds that age's weapon, itself or by a step all of whose ways do */
function checkWay(way: Atom[], events: Map<string, Atom[][]>, who: string): void {
  const asks = (w: Atom[], words: string[], deep = 0): boolean => w.some((x) => words.includes(x.w ?? "") || (deep < 2 && x.e !== undefined && !/^@(door|adult|room)/.test(x.e) && (events.get(x.e)?.length ?? 0) > 0 && events.get(x.e)!.every((v) => asks(v, words, deep + 1))));
  const ages = ["child", "adult"].filter((g) => way.some((x) => x.e?.startsWith("@door:") && x.e.endsWith(":" + g)));
  assert.ok(ages.length, who + ": a way by no door");
  if (ages.includes("adult")) seen.adult++;
  if (!ages.some((g) => asks(way, WORDS[g]))) problems.push(`${who}: a way down with nothing for the spiders: ${way.map((x) => x.e ?? x.w).join(" + ")}`);
}
assert.deepEqual([...new Set(problems)].slice(0, 12), [], problems.length + " problems below the hall's web");
assert.deepEqual((raw.world as any[]).filter((f) => f.rel.includes("/" + TREE + "/")).flatMap((f) => f.actors.filter((x: any) => /Pot/.test(x.g)).map((x: any) => x.h)), [], "the pots in the Deku Tree's maps");
// (all there is below, by the map: a chest, three Gold Skulltulas and Gohma's heart. No pot, no scrub, no gift stands there)
assert.deepEqual([...seen.below].sort(), ["b2df4cb474484f29", "df73f3739cef466b", "f2e27d6a27026acf", HEART, "fad8931a0011e1d4"].sort());
assert.ok(seen.ways > 500 && seen.lines > 100 && seen.own > 50 && seen.above > 100 && seen.judged > 200 && seen.adult > 100 && seen.room > 100 && seen.guests > 3 && seen.pots > 4000, JSON.stringify({ ...seen, below: 0 }));

// What lies above asks no more than it did: the map chest on the second floor is walked to.
for (const g of [1, 2, 3]) {
  const needs = (observe69(1, { ...presetSettings(g, false), rando_open_door: 1, rando_entrances: 0 }) as any).made.needs;
  assert.ok((waysOf(needs.get("771092ae2f3b7100")) as any[]).some((w) => !CLIMB.some((i) => w.has(i))), `preset ${g}: the Map Chest asks for the climb`);
}

// Ten seeds that placement 84 made impossible: the first weapon for the spiders lay below them, or behind what lay there.
const bad: string[] = [];
for (const [g, seeds] of [[1, [238, 279, 335, 362, 480]], [2, [12, 89, 140, 168, 294]]] as [number, number[]][]) for (const s of seeds) {
  const h = huntOne(s, presetSettings(g, false)) as any;
  if (!h.possible || h.looser.some((x: any) => x.area === TREE && x.last)) bad.push(`preset ${g} seed ${s}: ${h.notMade ?? (h.possible ? "the maker opens a place of the Deku Tree that the judge never does" : "cannot be finished")}`);
}
assert.deepEqual(bad, []);
console.log("floor_web: ok", JSON.stringify({ ...seen, below: seen.below.size }));
