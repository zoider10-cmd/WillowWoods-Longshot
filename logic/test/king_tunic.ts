// @way2-check suite=rules needs=data seconds=20 why="bug 731: with quest rewards not shuffled and dungeon doors moved a seed is made at once, never by failing 400 tries because King Zora's own tunic asks itself"
// King Zora keeps his gift there, behind red ice (bug 702): Blue Fire from the Ice Cavern, or the Water Temple done. With both
// behind a door that asks his tunic, no arrangement of items can do, and the doors must be drawn again at once.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { NEW_PLACEMENT, presetSettings } from "../../mod/src/fixed.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";
import { dungeonEntrances, type DoorSettings } from "../../streams/entrances.ts";

const MENUS: [string, number, object][] = [["Default, Adult only", 4, { rando_entrances: 1 }], ["Default, Both", 4, { rando_entrances: 3, rando_entrances_mix: 0 }],
  ["Default, Mixed", 4, { rando_entrances: 4 }], ["Everything, Adult only", 3, { rando_entrances: 1, rando_quests: 0 }], ["Everything, Mixed", 3, { rando_quests: 0 }]];
const problems: string[] = [], looked: Record<string, number> = {};
for (const [name, preset, more] of MENUS) for (let s = 1; s <= 12; s++) {
  const settings = { ...presetSettings(preset, false), ...more } as any;
  assert.equal(settings.rando_quests, 0, name);
  let out: any;
  try { out = (observe69(s, settings) as any).out; } catch (e) { problems.push(`${name}, seed ${s}: ${(e as Error).message.slice(0, 120)}`); continue; }
  looked[name] = (looked[name] ?? 0) + 1;
  // (a draw given up for its items filled all its tries first; one stopped by the rules cost nothing)
  const filled = (out.retries ?? []).filter((r: string) => /Obj_Armor_Zora|Zora Tunic|tries|arrangement/i.test(r) && !/required to reach its own gift/.test(r));
  if (filled.length) problems.push(`${name}, seed ${s}: ${filled.length} arrangement(s) given up after every try: ${filled[0].slice(0, 90)}`);
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
// The doors themselves: with his tunic waiting, the Ice Cavern is never behind the Water Temple's door, nor behind the
// Shadow Temple's while the Nocturne is no item. Every other draw stays the draw it was.
const seen = { draws: 0, moved: 0 };
const base: DoorSettings = { draw: 0, placement: NEW_PLACEMENT, entrances: 1, entranceMix: false, ageless: 0, noLogic: false, openForest: true, dekuShut: false, wellShut: false,
  bossShuffle: false, doorRules: true, nocturneFree: true, childTemples: [], adultFinished: ["DodongoCavern", "ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple"] };
for (const more of [{ entrances: 1 }, { entrances: 3 }, { entrances: 4 }, { entrances: 4, keepStonesChild: true }, { entrances: 4, entranceMix: true, ageless: 2 }]) for (const nocturneFree of [true, false]) {
  const loops = (m: Map<string, string>) => m.get("WaterTemple") === "IceCavern" || (!nocturneFree && m.get("ShadowTemple") === "IceCavern");
  let looped = 0;
  for (let draw = 1; draw <= 300; draw++) {
    const s = { ...base, ...more, nocturneFree, draw }, was = dungeonEntrances(s).behind, now = dungeonEntrances({ ...s, tunicWaits: true } as DoorSettings).behind;
    seen.draws++;
    assert.ok(!loops(now), `${JSON.stringify(more)}, draw ${draw}: the Ice Cavern behind ${[...now].find(([, x]) => x === "IceCavern")![0]}`);
    if (loops(was)) { looped++; seen.moved++; } else assert.deepEqual([...now], [...was], "a draw without the loop stays");
  }
  assert.ok(looped > 10, JSON.stringify(more) + ": the pair is drawn at all");
}
// The second judge: the Water Temple's end asks the tunic of an adult, for whatever waits for it (the filled lake's Fire
// Arrows). Every other place is opened by hand, so that the one stays shut for the tunic and for nothing it hides.
{
  const made = huntOne(1, { ...presetSettings(3, false), rando_boss_shuffle: 0 }).seedInput, seed = JSON.parse(JSON.stringify(made)), clean = judge(raw, seed), spot = "3fd1b7093f47892e";
  assert.ok(clean.places.has(spot) && !clean.neverOpen.some((p: any) => p.id === spot));
  for (const list of [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops]) for (const row of list ?? []) if (row[1] === "Obj_Armor_Zora") row[1] = "TBox_Rupee_Blue";
  const free = [...clean.places.values()].filter((p: any) => p.id !== spot && p.item !== "Obj_Armor_Zora").map((p: any) => p.id);
  assert.ok(judge(raw, seed, { free }).neverOpen.some((p: any) => p.id === spot), "the second judge fills the lake without the Zora Tunic");
  assert.ok(!judge(raw, made, { free }).neverOpen.some((p: any) => p.id === spot), "and with it, all else alike, he does");
}
console.log("king_tunic: ok", JSON.stringify({ ...looked, ...seen }));
