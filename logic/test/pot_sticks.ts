// @way2-check suite=rules needs=data seconds=40 why="bug 924: with Pot shuffle the pot on Goron City's ledge holds an item of the seed, so no Deku Stick is sure there: nothing asks less than a weapon because of it, and what lies past the torches of Dodongo's Cavern asks a child what lights them without one"
// With the Deku Tree and the forest open a child's sticks stand in for the Kokiri Sword once he can get into Goron City (Zelda's Letter
// or bombs): the pot on the ledge, eb4b316000a26034, gives one every time (seen in the game 2026-12-25), and it is the one pot of the
// maps that names a stick. With Pot shuffle it is a check like any other. Some 105 bundles of sticks lie in such a seed, and any of
// them would do; but where they lie is the seed's own matter, and no rule knows it. So the sword's place stays the sword's.
// Shown by taking every weapon out of a made seed: then nobody kills a Skulltula, by the maker's rules or the second judge's.
// The fire half: a child lights the Cavern's torches with a stick, which the borrowed rows took to be always in hand and so do not say
// (hunt30-leaning-rules.md 1). With Pot shuffle he needs Din's Fire, or the Slingshot or the Boomerang, for a withered Deku Baba shot with
// either drops a stick, also for who never had one (seen in the game, YD67). A way with the Bow or the Hover Boots is an adult's, who goes
// round the torches. Past them lie, by their rooms, 10 to 22, and the chest up on the bridge of room 1.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { judge } from "../../tools/second_solver.mjs";
import { observe69, oursOpen, raw, seedFor } from "../../tools/second_solver_hunt.mjs";

const LEDGE = "eb4b316000a26034", TREES = ["04be4a8ff29f2099", "1e38e8d23596eecf"];
const WEAPON = /^(Item_Sword_|Weapon_Sword_|Item_Range_SlingShot|Item_BulletBag|Item_Boomerang|Item_BombBag|Item_Bombchu|Item_DinFire|Item_Range_Bow|Item_Quiver|Item_Hookshot|Item_Longshot|Item_Hammer|Item_Arrow_)/;
const namesStick = (raw.world as any[]).flatMap((f) => f.actors.filter((x: any) => x.g.startsWith("Obj_Pot") && (x.d ?? []).some(([p, , v]: any[]) => p === "Drop__DropActor" && v === "Obj_DekuStick")).map((x: any) => x.h));
assert.deepEqual(namesStick, [LEDGE], "the pots of the maps that name a stick");

const CAVERN = "DodongoCavern", standing = (raw.world as any[]).filter((f) => f.rel.includes(`/${CAVERN}/`)).flatMap((f) => f.actors);
const TORCHES = new Set<string>(standing.filter((x: any) => x.h && x.t && ((x.d ?? []).find(([p]: any[]) => p === "DefaultDungeonRoomIndex")?.[2] >= 10 || x.h.startsWith("686c7d83"))).map((x: any) => x.h));
const FIRE = ["Item_Range_SlingShot", "Item_Boomerang", "Item_DinFire", "Item_Range_Bow", "Item_HoverBoot"], FIRE_WORDS = ["Slingshot", "Boomerang", "Dins Fire", "Bow", "Hover Boots"];
const torch = { maker: 0, judge: 0, chests: new Set<string>(), off: 0 };
const LISTS = ["gives", "skullDrops", "heartDrops", "potDrops"], problems = new Set<string>(), seen = { shuffled: 0, sure: 0, judged: 0, asked: 0, letters: 0 };
const MORE: Record<string, number>[] = [{}, { rando_letter: 0 }, { rando_open_door: 1 }, { rando_open_door: 0 }, { rando_entrances: 4, rando_boss_shuffle: 1 }, { rando_entrances: 0, rando_letter: 0, rando_open_door: 1 }];
for (const g of [1, 2, 3]) for (const more of MORE) for (const pots of [1, 0]) for (const seed of [1, 2]) {
  const ini = { ...presetSettings(g, false), rando_master_sword: 1, ...more, rando_pots: pots } as any, run = observe69(seed, ini) as any, plan = seedFor(run, ini) as any;
  const who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`, inSeed = plan.potDrops.some(([h]: string[]) => h === LEDGE);
  assert.equal(inSeed, pots === 1, who + ": the ledge's pot is a check with Pot shuffle, and only then");
  // (behind its own door the Cavern's rules are the child's; behind an adult's he has the adult's rows, which name his fire)
  const home = [...run.made.place.behind].every(([door, d]: any) => d !== CAVERN || door === d), told = judge(raw, plan).places as Map<string, any>;
  const fountain = !run.made.progression.has("Item_DinFire");   // (his fire stays with its Great Fairy then, and a way by it asks what she does, the Lullaby)
  for (const h of TORCHES) {
    const rule = home ? run.made.needs.get(h) : null, unlit = (rule == null ? [] : waysOf(rule) as any[]).filter((w) => !FIRE.some((i) => w.has(i)) && !(fountain && w.has("Item_Melody_ZeldaLullaby")));
    const dark = ((told.get(h)?.ways ?? []) as any[][]).filter((w) => w.some((x) => x.e === "@door:" + (home ? CAVERN : [...run.made.place.behind].find(([, d]: any) => d === CAVERN)![0]) + ":child") && !w.some((x) => FIRE_WORDS.includes(x.w)));
    if (pots === 0) { torch.off += unlit.length && dark.length ? 1 : 0; continue; }   // (the ledge's own stick lights them: today's rule stays)
    if (rule != null) { torch.maker++; torch.chests.add(h); }
    if (told.has(h)) torch.judge++;
    if (unlit.length) problems.add(`the maker: ${h.slice(0, 8)} past the Cavern's torches with nothing that lights them: ${unlit[0].a.join(" + ")} (${who})`);
    if (dark.length) problems.add(`the second judge: ${h.slice(0, 8)} past the Cavern's torches with nothing that lights them: ${dark[0].map((x) => x.w ?? x.e).join(" + ")} (${who})`);
  }
  // (the weapons go to a place that is nowhere: one that the seed does not know at all would count as standing at its own place)
  const gone = (i: string) => WEAPON.test(i.split("@")[0]), left = Object.fromEntries(LISTS.map((l) => [l, plan[l].map(([h, i]: string[]) => [h, gone(i) ? "TBox_Rupee_Blue" : i])]));
  LISTS.flatMap((l) => plan[l]).filter(([, i]: string[]) => gone(i)).forEach(([, i]: string[], k: number) => left.gives.push(["dead" + String(k).padStart(12, "0"), i]));
  const r = judge(raw, { ...plan, ...left }, { inTime: true, families: false }) as any, never = new Set(r.neverOpen.map((p: any) => p.id)), ours = new Set(oursOpen(run.sweep, new Set(r.rounds.flat()), gone));
  if (pots === 0) {   // (the pot's own stick stands: today's rule, which stays)
    seen.sure += TREES.filter((h) => !never.has(h)).length; if (TREES.some((h) => ours.has(h))) seen.letters++;
    continue;
  }
  seen.shuffled++;
  for (const h of TREES) {
    seen.judged++; seen.asked++;
    if (!never.has(h)) problems.add(`the second judge has ${h.slice(0, 8)} with no weapon in the seed: ${who}`);
    if (ours.has(h)) problems.add(`the maker has ${h.slice(0, 8)} with no weapon in the seed: ${who}`);
  }
  for (const h of ours) if (never.has(h)) problems.add(`the maker opens ${(h as string).slice(0, 8)} with no weapon in the seed, the second judge never: ${who}`);
}
assert.deepEqual([...problems].slice(0, 10), [], problems.size + " places had by a stick nobody is sure of");
assert.ok(seen.shuffled === 36 && seen.judged === 72 && seen.sure > 20 && seen.letters >= 5, JSON.stringify(seen));
assert.ok(torch.maker > 500 && torch.judge > 500 && torch.chests.size >= 30 && torch.off > 50, JSON.stringify({ ...torch, chests: torch.chests.size }));
console.log("pot_sticks: ok", JSON.stringify({ ...seen, ...torch, chests: torch.chests.size }));
