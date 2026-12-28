// @way2-check suite=rules needs=data seconds=12 why="bugs 890 to 893, 904 and 1250: what lies behind an enemy that has to die asks something that harms that enemy, at the age that has it, in the maker's rules and the second judge's"
// The enemies' own damage tables (Life/DamageParameters in each one's pack) and the maps, read 2026-12-25. Nothing here was seen in play.
//   Ice Cavern: the pane c151edf5 before all of it goes when three Freezards are dead (6 life; Hookshot 0). The Iron Boots,
//     the Serenade and two pots wait for the White Wolfos as well (18 life; Hookshot 0, Boomerang 0).
//   Forest Temple: cd11547d with the two pots of its locked room, and 99cc40ac, wait for two Stalfos (18 life; Hookshot 0, Boomerang 0).
//   Jabu-Jabu: 4cb5467d waits for four Stingers (Boomerang 0); what stands over y 99 is past Big Octo's lift (9 life; fire,
//     Slingshot, bombs, Boomerang 0: a blade or a stick).
//   Well: the two chests by Dead Hand's door, which lets Link out once he is dead (18 life; Slingshot, Hookshot, Boomerang 0).
//   Well (bug 889) and Forest Temple: a big Skulltula hangs in the first passage, at (0, 103.6, 19.5) and (0, 108.6, 35.9), no way
//     past it as wide as Link: before every check of the Well, and before all of the temple but its first room.
//   Gerudo Fortress: a big Skulltula fills the neck of the roof's hole (2 life; Hookshot and Boomerang 0), before the chest and
//     the pot 1.8 m from it (bug 1250: with the guards letting Link pass the pot asked nothing, and a seed could not be finished).
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { giftId, judge } from "../../tools/second_solver.mjs";
import { raw, seedFor } from "../../tools/second_solver_hunt.mjs";

const WORD: Record<string, string> = { "Kokiri Sword": "Item_Sword_Kokiri", "Slingshot": "Item_Range_SlingShot", "Boomerang": "Item_Boomerang", "Bomb Bag": "Item_BombBag_Small",
  "Master Sword": "Weapon_Sword_Master", "Progressive Hookshot": "Item_Hookshot", "Bow": "Item_Range_Bow", "Megaton Hammer": "Item_Hammer" };
const LETTER = "Item_ZeldaLetter", MASTER = "Weapon_Sword_Master";
type Foe = { child: string[], adult: string[] };
const GROWN = ["Master Sword", "Bow", "Bomb Bag", "Megaton Hammer"];
const FREEZARD: Foe = { child: ["Kokiri Sword", "Slingshot", "Boomerang", "Bomb Bag"], adult: GROWN }, WOLFOS: Foe = { child: ["Kokiri Sword", "Slingshot", "Bomb Bag"], adult: GROWN };
const STALFOS: Foe = WOLFOS, STINGER: Foe = { child: WOLFOS.child, adult: [...GROWN, "Progressive Hookshot"] }, OCTO: Foe = { child: ["Kokiri Sword"], adult: ["Master Sword"] }, DEAD_HAND: Foe = { child: ["Kokiri Sword", "Bomb Bag"], adult: GROWN };
// (a big Skulltula: 2 life; Hookshot and Boomerang 0. That either stuns it long enough to pass, bug 889, nobody has seen: they count for nothing)
const SKULLTULA: Foe = { child: ["Kokiri Sword", "Slingshot", "Bomb Bag"], adult: GROWN };
const AT: [string, string, Foe][] = [
  ...["5f311732ca6be0f4", giftId("song_serenade"), "30fe710d7f0b60c8", "289d09cecfa0e26d"].map((h) => [h, "IceCavern", WOLFOS] as [string, string, Foe]),
  ...["cd11547d5a93dbf6", "794e2376", "25cae5ae", "99cc40ac3c369908"].map((h) => [h, "ForestTemple", STALFOS] as [string, string, Foe]),
  ["4cb5467d", "InsideJabuJabuBelly", STINGER],
  // (the Skulltula by the way to Barinade, his room's six pots and the four before it, the three where the lift stops)
  ...["ddd260af", "4e3c0928", "3dc66df3", "737bd590", "ec09ab94", "b78d44fb", "646ded44", "1a2d3ad7", "bbab2389", "75214d7e", "320415f6", "60d8edcd", "5e7973e4"].map((h) => [h, "InsideJabuJabuBelly", OCTO] as [string, string, Foe]),
  ...["2c0f7c71", "5982eccc", "85638b6e", "5ffc8295", "a2649fd0", "1d484c78", "5768c89a", "b5c89cec"].map((h) => [h, "ForestTemple", SKULLTULA] as [string, string, Foe]),
  ["5428ef06", "BottomOfTheWell", DEAD_HAND], ["a2a137bb", "BottomOfTheWell", DEAD_HAND], ["e6a41588", "GerudoFortress", SKULLTULA], ["ac1ae5f1", "GerudoFortress", SKULLTULA]];
// (for the taking while the Stalfos live: the room's door is no part of the fight, and whatever killed the Skulltula will do)
const FREE = ["a2649fd0", "1d484c78", "5768c89a", "b5c89cec"];
const ADULT_DOORS = ["ForestTemple", "FireTemple", "IceCavern", "WaterTemple", "ShadowTemple", "GerudoTrainingGround", "DodongoCavern", "SpiritTemple"];
const problems = { maker: new Set<string>(), judge: new Set<string>() }, seen = { maker: 0, judge: 0, child: 0, grown: 0, sworn: 0, free: 0, roof: 0, moved: 0, foes: new Set<string>() };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4, rando_pots: 1 }, { rando_entrances: 4, rando_open_forest: 0, rando_open_deku: 0 }, { rando_entrances: 4, rando_open_door: 1 },
  { rando_open_door: 0 }, { rando_heart_pieces: 0, rando_skulltulas: 0 }, { rando_keys: 0, rando_pots: 1 }, { rando_master_sword: 0, rando_pots: 1 },
  { rando_gerudo_guards: 1, rando_pots: 1 }, { rando_gerudo_guards: 1, rando_pots: 1, rando_open_door: 1 },
  { rando_gerudo_guards: 1, rando_pots: 1, rando_master_sword: 0, rando_open_door: 0 }, { rando_gerudo_guards: 1, rando_pots: 1, rando_master_sword: 0, rando_open_door: 1 },
  { rando_entrances: 4, rando_adult_doors: 3, rando_pots: 1 }, { rando_entrances: 3, rando_adult_doors: 3, rando_open_door: 1, rando_pots: 1 }]) for (const seed of [1, 2]) {
  const ini = { ...presetSettings(g, false), rando_master_sword: 1, ...more } as any, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  const run = observe69(seed, ini) as any, prog = run.made.progression, place = run.made.place, sworn = !prog.has(MASTER), sticks = !!(ini.rando_open_forest && ini.rando_open_deku && !ini.rando_pots);
  const door = (area: string): string => [...place.behind].find(([, x]: any) => x === area)?.[0] ?? area;
  const all = judge(raw, seedFor(run, ini)).places, ids = new Set<string>([...run.made.needs.keys(), ...place.joined.keys()]);
  const list = [...AT.map(([h, area, foe]) => [[...ids].find((x) => x.startsWith(h)), area, foe] as [string | undefined, string, Foe]),
    ...[...ids].filter((h) => all.get(h)?.area === "IceCavern").map((h) => [h, "IceCavern", FREEZARD] as [string, string, Foe]),
    ...[...ids].filter((h) => all.get(h)?.area === "BottomOfTheWell").map((h) => [h, "BottomOfTheWell", SKULLTULA] as [string, string, Foe])];
  for (const [h, area, foe] of list) {
    if (!h) continue;
    // (Jabu-Jabu and the Well are a child's behind any door; where a door lets an adult in as well, either's arms will do)
    const young = area === "InsideJabuJabuBelly" || area === "BottomOfTheWell", child = young || (area !== "GerudoFortress" && !ADULT_DOORS.includes(door(area)));
    const arms = child ? (young && ADULT_DOORS.includes(door(area)) ? [...foe.child, ...foe.adult] : foe.child) : foe.adult;
    if (young && door(area) !== area) seen.moved++;
    if (child && !prog.has(WORD["Kokiri Sword"])) continue;
    const holds = (w: any): boolean => arms.some((a) => w.has(WORD[a])) || (child ? sticks && arms.includes("Kokiri Sword") && (w.has(LETTER) || w.has(WORD["Bomb Bag"])) : sworn);
    const kind = place.joined.get(h), rules: [string, any][] = [["rule", run.made.needs.get(h)], ["Tracker's line", kind === "skulltula" ? run.made.skullAsks(h) : kind !== undefined ? run.made.heartAsks(h) : null]];
    for (const [what, rule] of rules) for (const w of rule == null ? [] : waysOf(rule) as any[]) {
      seen.maker++; seen[child ? "child" : "grown"]++; seen.foes.add(h);
      if (!holds(w)) problems.maker.add(`${who}: ${h.slice(0, 8)} (${area}, ${child ? "a child" : "an adult"}), ${what}: ${w.a.join(" + ")}`);
    }
    const p = all.get(h);
    for (const w of h === giftId("song_serenade") ? [] : p?.ways ?? []) {   // (his lesson is the Iron Boots' chest opened)
      const age = (n: string) => w.some((x: any) => x.e?.startsWith("@door:") && x.e.endsWith(":" + n)), named = (words: string[]) => words.some((a) => w.some((x: any) => x.w === a));
      const ok = (age("child") && (named(foe.child) || (sticks && foe.child.includes("Kokiri Sword") && w.some((x: any) => x.e === "@sticks")))) || ((age("adult") || area === "GerudoFortress") && (sworn || named(foe.adult)));
      seen.judge++;
      if (!ok) problems.judge.add(`${who}: ${p.name}: ${w.map((x: any) => x.w ?? x.e ?? x.i).join(" + ")}`);
    }
  }
  // (no child is ever sent into the temple or the Cavern where grown Link fights: only the either-age items, which no player can turn on, would)
  for (const area of ["IceCavern", "ForestTemple"]) assert.ok(!["InsideTheDekuTree", "BottomOfTheWell", "InsideJabuJabuBelly"].includes(door(area)), who + ": " + area + " behind " + door(area));
  // (nor is a dungeon of the child's ever behind a door that only an adult gets to, where the child's arms its ways name would be an adult's; streams/entrances.ts)
  for (const area of ["InsideTheDekuTree", "BottomOfTheWell", "InsideJabuJabuBelly"]) assert.ok(!["ForestTemple", "FireTemple", "IceCavern", "WaterTemple", "ShadowTemple", "GerudoTrainingGround"].includes(door(area)), who + ": " + area + " behind " + door(area));
  // no more than that: an adult who has the pedestal's sword is asked for nothing, and who only wants a pot beside the Stalfos may bring whichever killed the Skulltula
  if (sworn && !child_at("IceCavern")) for (const h of ids) if (h.startsWith("5f311732")) { seen.sworn++; assert.ok((waysOf(run.made.needs.get(h)) as any[]).some((w) => !GROWN.some((a) => a !== "Bomb Bag" && w.has(WORD[a]))), who + ": the Iron Boots ask an adult with his sword for a weapon"); }
  for (const f of FREE) for (const h of ids) if (h.startsWith(f) && !child_at("ForestTemple") && !sworn && run.made.needs.get(h) != null) {
    seen.free++;
    assert.ok((waysOf(run.made.needs.get(h)) as any[]).some((w) => !w.has(MASTER) && !w.has(WORD["Megaton Hammer"])), who + ": a pot beside the fight asks one certain weapon: " + h);
  }
  // the roof's pot stands beside the chest: with the guards letting Link pass it never asks less, an adult's road and his sword from the pedestal among it
  if (ini.rando_gerudo_guards && ini.rando_pots) {
    const [chest, pot] = ["e6a41588", "ac1ae5f1"].map((x) => [...ids].find((h) => h.startsWith(x))!), least = waysOf(run.made.needs.get(chest)) as any[];
    for (const [what, rule] of [["rule", run.made.needs.get(pot)], ["Tracker's line", run.made.heartAsks(pot)]] as [string, any][]) for (const w of waysOf(rule) as any[]) {
      seen.roof++;
      if (!least.some((v) => w.sup(v))) problems.maker.add(`${who}: ${pot.slice(0, 8)}, ${what}: asks less than the chest beside it: ${w.a.join(" + ")}`);
    }
  }
  function child_at(area: string): boolean { return !ADULT_DOORS.includes(door(area)); }
}
for (const [who, found] of Object.entries(problems)) if (found.size) console.log(`${who}: ${found.size} ways without a weapon that harms what bars them; the first:\n  ` + [...found].slice(0, 10).map((p) => p.slice(0, 330)).join("\n  "));
assert.equal(problems.maker.size + problems.judge.size, 0, `${problems.maker.size} of the maker's ways, ${problems.judge.size} of the judge's`);
assert.ok(seen.maker > 2000 && seen.judge > 2000 && seen.child > 200 && seen.sworn >= 4 && seen.free >= 20 && seen.roof >= 200 && seen.foes.size >= 30, JSON.stringify({ ...seen, foes: seen.foes.size }));
assert.deepEqual(AT.map(([h]) => h).filter((h) => ![...seen.foes].some((x) => x.startsWith(h))), [], "checks no seed above had");
console.log("foes_in_the_way: ok", JSON.stringify({ ...seen, foes: seen.foes.size }));
