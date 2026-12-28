// @way2-check suite=rules needs=data seconds=30 why="bug 780: the second judge keeps every way of a pot that takes two checks' rows, sends a child to a child's pot, and knows that the fortress's guards may let Link pass"
// Three places where the second judge asked more than a player needs, and so called good seeds impossible:
//   1. a pot that takes the rows of two checks has the ways of both together; the list was cut at 400, the rest forgotten;
//   2. with the Door of Time closed, a row that holds the tables' stand-in for the three stones was read as an adult's also
//      for a pot that stands in the child's map alone, by the Crater's upper door, where a child comes in with bombs;
//   3. with "Gerudo guards let Link pass" on, the Bow or the Card was still asked where the tables ask it for the patrols.
//   4. Twinrova's room was reached by the adult's lone road only, which gets its small keys with magic fire: the ways of the table that
//      a child and an adult walk together (the child fetches those keys with a Slingshot or a Boomerang) were dropped (bug 953).
// And three rules of the tables, the maker's and the judge's alike, that let a player go where he does not get back from or
// stays too long in the heat (5., bug 801).
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { observe69 } from "./observe69.ts";
import { presetSettings, readPastedSeedId } from "../../mod/src/fixed.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

type Atom = { w?: string, l?: number, e?: string };
const key = (x: Atom) => x.e ?? `${x.w}:${x.l}`, keys = (w: Atom[]) => new Set(w.map(key));
const made = (seed: number, settings: any) => { const h = huntOne(seed, settings) as any; assert.ok(h.seedInput, `seed ${seed}: ${h.notMade}`); return [h.seedInput, judge(raw, h.seedInput)] as [any, any]; };
const problems = new Set<string>(), seen = { pairs: 0, long: 0, crater: 0, guards: 0, rescue: 0 };

// 1. every way of the one check with every way of the other
for (const id of ["WW88-845470-0ZL100010300121000111110111000011131001111104101010000000011011", "WW88-830000-0ZN10011230120100100001103010110111111110001021201020000101010101"]) {
  const p = readPastedSeedId(id) as any, [input, j] = made(p.seed, p.settings);
  if (!j.possible) problems.add(`${id.slice(0, 11)} cannot be finished, says the judge`);
  for (const [pot, from] of input.potSources) {
    const place = j.places.get(pot), two = from.map((h: string) => j.places.get(h));
    if (from.length !== 2 || !place || !two.every((q: any) => q && q.src !== "none" && !/Heart Container|Boss/.test(q.name)) || two[0].ways.length * two[1].ways.length < 300) continue;
    seen.pairs++; if (two[0].ways.length * two[1].ways.length > 400) seen.long++;
    const mine = place.ways.map(keys);
    for (const a of two[0].ways) for (const b of two[1].ways) { const both = keys([...a, ...b]); if (!mine.some((w: Set<string>) => [...w].every((k) => both.has(k)))) { problems.add(`${id.slice(0, 11)}: pot ${pot} has lost ways of its two checks`); break; } }
  }
}
// 2. the Crater's pots of the child's map: two lie by the upper door, at its height; two by Goron City's door, 100 m away.
//    No child is known to reach those (bug 795, no_way.ts): the judge gives them no way at all
const near = new Map<string, number[]>();
for (const f of raw.world as any[]) if (/DeathMountainCrater_Child/.test(f.rel)) for (const x of f.actors) if (x.t) near.set(x.h, x.t);
const UPPER = "83a53a08707b3860", CITY = "93b9fc10d3f26401", far = (p: string, q: string) => Math.hypot(...near.get(p)!.map((v, i) => v - near.get(q)![i]));
for (const p of ["321318b868504737", "46b493c7983360a6"]) assert.ok(far(p, UPPER) < 35 && far(p, CITY) > 80, p + " lies by the upper door");
for (const p of ["7ad97dd061c6f18c", "13538c830ebce4f8"]) assert.ok(far(p, CITY) < 20 && far(p, UPPER) > 90, p + " lies by Goron City's door");
for (const g of [1, 2, 3, 4]) for (const seed of [1, 2]) {
  const [, j] = made(seed, { ...presetSettings(g, false), rando_pots: 1, rando_open_door: 0 });
  for (const pot of ["321318b868504737", "46b493c7983360a6"]) {
    const place = j.places.get(pot);
    if (!place) continue;
    seen.crater++;
    if (place.ways.every((w: Atom[]) => w.some((x) => x.e === "@adult"))) problems.add(`the Crater's child pot ${pot} asks an adult`);
  }
  // (what an adult alone takes still asks him: the two pots of the adult's map)
  for (const pot of ["a0967deb8c455def", "ebc0c2191c4278b4"]) if (j.places.has(pot) && !j.places.get(pot).ways.every((w: Atom[]) => w.some((x) => x.e === "@adult"))) problems.add(`the Crater's adult pot ${pot} by Goron City's door asks no adult`);
  for (const pot of ["7ad97dd061c6f18c", "13538c830ebce4f8"]) if (j.places.has(pot) && j.places.get(pot).ways.length) problems.add(`the Crater's child pot ${pot} by Goron City's door has a way, and nobody knows one`);
}
// 3. the patrols
const PATROLS = ["Bow", "Gerudo Membership Card"];
for (const pass of [0, 1]) for (const g of [1, 2, 3, 4]) {
  const [, j] = made(3, { ...presetSettings(g, false), rando_pots: 1, rando_gerudo_guards: pass });
  for (const h of ["ff6522e6f9ba764f", "e2924a73fabde79e", "ac1ae5f125ba82b4", "529575c4161ab25f", "1c89dd397ce03086"]) {
    seen.guards++;
    const free = j.places.get(h).ways.some((w: Atom[]) => !w.some((x) => PATROLS.includes(x.w!) || /Hookshot/.test(x.w ?? "")));
    if (free !== (pass === 1)) problems.add(`${h}, the guards ${pass ? "let Link pass: the Bow, the Card or a Hookshot is asked" : "see him: the Hover Boots alone are enough"}`);
  }
  // (the archery's Skulltula is behind the gate, whose guard still wants the Card; the top floor's keeps its own three)
  if (!j.places.get("b4ece769e6f3a206").ways.every((w: Atom[]) => w.some((x) => x.w === "Gerudo Membership Card"))) problems.add("the archery range's Skulltula asks no Card");
  if (j.places.get("81ed4ed76699e3d8").ways.some((w: Atom[]) => !w.some((x) => /^(Bow|Hover Boots|Progressive Hookshot)$/.test(x.w ?? "")))) problems.add("the top floor's Skulltula asks none of its three");
}
// (and the carpenters' rescue, which the Card's own gift is, asks one of the three whatever the guards do, as the maker does)
for (const pass of [0, 1]) for (const g of [1, 2, 3, 4]) for (const sword of [0, 1]) {
  const [, j] = made(3, { ...presetSettings(g, false), rando_gerudo_card: 1, rando_gerudo_guards: pass, rando_master_sword: sword });
  const ways = j.events?.get("@rescue") as Atom[][] | undefined;
  assert.ok(ways?.length, "the judge's rescue");
  seen.rescue++;
  if (ways.some((w) => !w.some((x) => /^(Bow|Hover Boots|Progressive Hookshot)$/.test(x.w ?? "")))) problems.add(`the rescue, the guards ${pass ? "let Link pass" : "see him"}: a way with no Bow, no Hookshot and no Hover Boots`);
}
// 4. with everything but magic in hand, the maker and the judge agree on Twinrova's heart: open by the child's Slingshot or
//    Boomerang, shut without those too. Her room is the same road for whoever is fought there, and for her fought elsewhere
const TWINROVA = "41811f125b1eedd5", SPIRIT = "SpiritTemple", MAGIC = ["Item_FairyBless_MP", "Item_FairyBless_MPDouble"], THROWN = ["Item_Range_SlingShot", "Item_Boomerang"];
const handsOff = (input: any, gone: string[]) => judge(raw, input, { families: false, inTime: true, hold: [...new Set(["gives", "skullDrops", "heartDrops", "potDrops"].flatMap((l) => input[l].map((x: any) => x[1])))]
  .filter((i: any) => !gone.includes(i)).map((i) => [i, 100]).concat([...new Set(input.owners.map((x: any) => x[1]))].flatMap((d) => [[`Item_Dungeon_SmallKey@${d}`, 1], [`Item_Dungeon_BossKey@${d}`, 1]])) as any }) as any;
let rooms = 0;
for (const more of [{}, { rando_progressive: 0 }, { rando_boss_shuffle: 1 }, { rando_boss_shuffle: 1, rando_entrances: 4 }]) for (const seed of [1, 2, 3]) {
  const [input] = made(seed, { ...presetSettings(2, false), rando_open_door: 1, rando_magic: 1, ...more });
  const room = new Map((input.fights as [string, string][]).map(([r, b]) => [b, r])).get(SPIRIT) ?? SPIRIT, there = new Map(input.fights as [string, string][]).get(SPIRIT) ?? SPIRIT;
  const none = handsOff(input, MAGIC), less = handsOff(input, [...MAGIC, ...THROWN]);
  // (her heart, where her room's own road asks no magic; and whoever is fought in hers)
  if (room !== "ShadowTemple") { rooms++; if (!none.opened.has(TWINROVA)) problems.add(`Twinrova in ${room}, no magic: the judge keeps her heart shut (${none.neverOpen.find((x: any) => x.id === TWINROVA).lacks.join(" + ")})`); }
  if (!none.events.has(`@room:${SPIRIT}:adult`) || !none.truth.has(`@room:${SPIRIT}:adult`)) problems.add(`the Spirit Temple's last room, ${there} fought there, no magic: shut`);
  if (less.truth.has(`@room:${SPIRIT}:adult`)) problems.add("the Spirit Temple's last room opens with neither magic nor the child's Slingshot or Boomerang");
}
assert.ok(rooms >= 6, `${rooms} seeds with Twinrova where no magic is asked`);
// 5. bug 801. The windmill's heart, by the race in the Graveyard's tomb: no Song of Time block stands in there (all map files),
//    but the stairs out are broken, with the one Hookshot target over them. A child's Boomerang counted too until bug 824: a Piece
//    of Heart lacks the "can be carried" setting that all the Boomerang is known to bring has. That it fails is not seen. And
//    two of the Crater whose long ways through the heat asked no Goron Tunic; the short ones, by bombs above all, ask none still.
const LOOSE: Array<[string, (w: Set<string>) => boolean, string[], string]> = [
  ["b9d0070b468f26d2", () => false, ["Hookshot"], "the windmill's heart"],
  // (bug 955: on the ledge between Goron City's side and its nets stands a boulder that only a blast or the Hammer breaks, 7875888c. Around it nobody
  //  has been seen to go but, perhaps, in the Hover Boots: that one way is left)
  ["8f5f3d3321aeb7cd", (w) => w.has("Bombs") || w.has("Hammer"), ["Tunic", "Hover Boots"], "the Crater's second heart"],
  ["7eb06d3218678cf3", (w) => w.has("Bombs") || w.has("Bow") || w.has("Bracelet"), ["Tunic"], "the Crater's chest under the Hammer's rock"],
];
const ITEMS: Record<string, string> = { Item_Boomerang: "Boomerang", Item_Hookshot: "Hookshot", Item_Longshot: "Hookshot", Item_BombBag_Small: "Bombs", Item_Hammer: "Hammer", Item_Range_Bow: "Bow", Item_Gauntlet_Goron: "Bracelet", Obj_Armor_Goron: "Tunic", Item_HoverBoot: "Hover Boots",
  "Progressive Hookshot": "Hookshot", "Bomb Bag": "Bombs", "Megaton Hammer": "Hammer", "Progressive Strength Upgrade": "Bracelet", "Goron Tunic": "Tunic" };
const plain = (names: string[]) => new Set(names.map((n) => ITEMS[n] ?? n)), counts = { short: 0, long: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_door: 1 }, { rando_open_door: 0 }, { rando_entrances: 4 }, { rando_songs: 0, rando_open_door: 0 }, { rando_songs: 0, rando_ocarinas: 0, rando_open_door: 0, rando_open_forest: 0 }]) {
  const settings = { ...presetSettings(g, false), ...more }, needs = (observe69(1, settings) as any).made.needs, [, j] = made(1, settings);
  for (const [h, short, asked, name] of LOOSE) if (needs.get(h) != null) for (const [who, ways] of [["maker", waysOf(needs.get(h)).map((w: any) => plain(w.a))], ["judge", j.places.get(h).ways.map((w: Atom[]) => plain(w.map((x) => x.w ?? x.e!)))]] as [string, Set<string>[]][]) {
    assert.ok(ways.length, `${name}, the ${who}`);
    for (const w of ways) { const has = asked.every((x) => w.has(x)); if (short(w)) { counts.short++; if (has) problems.add(`${name}, the ${who}: a short way asks for more: ${[...w].join(" + ")}`); } else { counts.long++; if (!has) problems.add(`${name}, the ${who}: ${[...w].join(" + ")}`); } }
  }
}
assert.ok(counts.short > 80 && counts.long > 60, JSON.stringify(counts));
assert.deepEqual([...problems], []);
assert.ok(seen.long > 2 && seen.crater > 12 && seen.guards === 40 && seen.rescue === 16, JSON.stringify(seen));
console.log("judge_strict: ok", JSON.stringify(seen));
