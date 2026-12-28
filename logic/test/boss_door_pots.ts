// @way2-check suite=rules needs=data seconds=17 why="a pot between a temple's Boss Key door and its boss asks the Boss Key of that temple, wherever the bosses are fought"
// Seven pots stand behind their temple's Boss Key door and before the boss: three in the Shadow Temple (room 23, over the
// drop to Bongo Bongo), four in the Spirit Temple (the hall between Nabooru's room and Twinrova's door). They take their
// boss's rule, which gets its Boss Key later than the pots do, so they asked small keys and never the Boss Key.
// Read from the map files here: the one locked door (Obj_DoorChainLock_A_02) before each room, and the pots past it.
// With the bosses shuffled the pots ask their OWN temple's key: that door stays where it is.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const world = JSON.parse(readFileSync(new URL("../../mod/test/local/world.json", import.meta.url), "utf8"));
const room = (x: any) => (x.d ?? []).find(([p]: [string]) => p === "DefaultDungeonRoomIndex")?.[2];
const pots = new Map<string, string>();   // pot -> its temple
for (const f of world.files) for (const x of f.actors) {
  const temple = f.rel.split("/")[1];
  if (!x.h || !x.g.startsWith("Obj_Pot")) continue;
  // (Shadow: the lock at z 19.1, its room 23 past it. Spirit: the lock at z -76.7, the hall of room 33 past it.)
  if (temple === "ShadowTemple" && room(x) === 23 || temple === "SpiritTemple" && room(x) === 33) pots.set(x.h, temple);
}
assert.deepEqual([...pots.values()].sort(), ["ShadowTemple", "ShadowTemple", "ShadowTemple", "SpiritTemple", "SpiritTemple", "SpiritTemple", "SpiritTemple"]);
const D = () => ({ ...nextSeedDefaults(), rando_pots: 1 });
const CASES: [string, any, boolean][] = [["pots on", D(), true], ["Beginner, pots on", { ...presetSettings(1, false), rando_pots: 1 }, true], ["Everything, pots on", { ...presetSettings(3, false), rando_pots: 1 }, true],
  ["Default, pots on (its hearts are not shuffled)", { ...presetSettings(4, false), rando_pots: 1 }, true],
  ["bosses shuffled, pots on", { ...D(), rando_boss_shuffle: 1 }, true], ["Boss Keys in their chests, pots on", { ...D(), rando_boss_keys: 0 }, false]];
const problems: string[] = [], seen = { asked: 0, home: 0 };
for (const [name, settings, shuffled] of CASES) for (const seed of [1, 2]) {
  const run = observe69(seed, settings) as any;
  for (const [h, temple] of pots) {
    const key = "Item_Dungeon_BossKey@" + temple, ways = waysOf(run.made.needs.get(h)) as any[];
    assert.ok(ways.length && ways[0], `${name}: pot ${h} has a rule`);
    for (const w of ways) {
      // (Default's Shadow Temple waits for the Nocturne, and that for three other temples and their keys: not counted here)
      const keys = w.a.filter((i: string) => /^Item_Dungeon_BossKey@(Shadow|Spirit)Temple$/.test(i));
      if (shuffled) { seen.asked++; if (keys.length !== 1 || keys[0] !== key) problems.push(`${name} ${seed}: ${temple} pot ${h} asks ${keys.join(", ") || "no Boss Key"}`); }
      else { seen.home++; if (keys.length) problems.push(`${name} ${seed}: ${temple} pot ${h} asks a Boss Key that is no item`); }
    }
    const own = run.prep.args.holds?.get(h);
    if (shuffled && (!own || own.has(key))) problems.push(`${name} ${seed}: ${temple} pot ${h} may hold the key of the door before it`);
  }
}
assert.deepEqual([...new Set(problems)].slice(0, 12), [], problems.length + " problems");
assert.ok(seen.asked >= 56 && seen.home >= 14, JSON.stringify(seen));
console.log("boss_door_pots: ok", JSON.stringify(seen));

// Bug 806: two more pots of the Spirit Temple, on the hall's side of that door (z -75; the door is at -76.7), in the tunnel behind
// the great statue's face. The face opens for full light alone, which the Mirror Shield throws from the topmost rooms, and
// the way in is a Hookshot target in the tunnel. They took the row of the chest in the statue's hand below, which asks
// neither. Now: the topmost chest's row with a Hookshot on every way, and no Boss Key, Hammer or Bow beside it.
const FACE = ["0acd757d4a591a9e", "3ba9680240a9fdd8"], TOPMOST = "bfe8a21e1a060a3a", HAND = "1e937e4a772e9fb3", SHIELD = "Item_Shield_Mirror", HOOKS = ["Item_Hookshot", "Item_Longshot"];
for (const f of world.files) for (const x of f.actors) if (FACE.includes(x.h)) assert.ok(room(x) === 7 && x.t[2] > -76.7 && x.t[1] > 130, x.h + " stands in the tunnel, before the Boss Key's door");
const face = new Set<string>(), met = { rules: 0, lines: 0, bare: 0, judged: 0, moved: 0, bosses: 0 };
const lean = (ways: any[]) => ways.filter((w, i) => !ways.some((v, j) => j !== i && w.sup(v) && (!v.sup(w) || j < i))).map((w) => [...w.a].sort().join(" + ")).sort();
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_boss_shuffle: 1 }, { rando_entrances: 4 }, { rando_entrances: 4, rando_boss_shuffle: 1, rando_keys: 2 }, { rando_progressive: 0 }, { rando_keys: 0, rando_boss_keys: 0 }, { rando_start_items: "HS" }]) for (const seed of [2, 3]) {
  // (with room for every way: a rule too long for the Tracker's line loses its longest ways)
  const ini = { ...presetSettings(g, false), rando_pots: 1, ...more } as any, run = observe69(seed, ini, undefined, false, {}, 9000) as any, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  // (the other dungeons move; the Spirit Temple stays behind its own door in every seed with logic)
  assert.ok(!run.made.place.doorOf.has("SpiritTemple"), who + ": the Spirit Temple has moved: look at its two pots there too");
  if (run.made.place.doorOf.size) met.moved++;
  if ([...run.out.decisions.fights].some(([at, boss]: [string, string]) => at === "SpiritTemple" && boss !== at)) met.bosses++;
  const started = (ini.rando_start_items ?? "").includes("HS"), hooks = HOOKS.filter((i) => run.made.progression.has(i));
  const chest = waysOf(run.made.needs.get(TOPMOST)) as any[];
  const want = lean(started ? chest : chest.flatMap((w) => (hooks.some((i) => w.has(i)) ? [w] : hooks.map((i) => w.or([i])))));
  const lines = new Map<string, any>(Object.values(run.tr.rows).flat() as any[]);
  for (const h of FACE) for (const [what, rule] of [["its rule", run.made.needs.get(h)], ["its Tracker line", lines.get(h)]] as [string, any][]) {
    if (rule == null) { face.add(`${who}: ${h}, ${what}: none`); continue; }
    const ways = waysOf(rule) as any[];
    met[what === "its rule" ? "rules" : "lines"]++;
    const loose = ways.find((w) => (run.made.progression.has(SHIELD) && !w.has(SHIELD)) || (!started && !HOOKS.some((i) => w.has(i))));
    if (loose) face.add(`${who}: ${h}, ${what} has a way without the Mirror Shield or a Hookshot: ${loose.a.join(" + ")}`);
    else if (what === "its rule") assert.deepEqual(lean(ways), want, `${who}: ${h}: the topmost chest's ways, a Hookshot on each`);
    if (ways.some((w) => !["Item_Hammer", "Item_Range_Bow"].some((i) => w.has(i)))) met.bare++;
  }
}
// the second judge, by its own words: whatever check the maker names as their source, and with a shield put behind the face
for (const [g, more] of [[3, {}], [2, { rando_entrances: 4, rando_boss_shuffle: 1 }]] as [number, any][]) {
  const made = (huntOne(2, { ...presetSettings(g, false), rando_pots: 1, ...more }) as any).seedInput;
  for (const as of [null, HAND]) {
    const seed = JSON.parse(JSON.stringify(made));
    if (as) seed.potSources = seed.potSources.map(([pot, from]: [string, string[]]) => [pot, FACE.includes(pot) ? [as] : from]);
    const places = judge(raw, seed).places;
    for (const h of FACE) {
      const ways = places.get(h).ways as any[][], names = (w: any[]) => w.map((x) => x.w ?? x.e);
      met.judged++;
      if (!ways.length || !ways.every((w) => ["Mirror Shield", "Progressive Hookshot"].every((x) => names(w).includes(x)))) face.add(`the second judge${as ? ", told of another source," : ""} lets Link to ${h} without the Mirror Shield or a Hookshot`);
      if (ways.some((w) => names(w).includes("@bosskey:SpiritTemple"))) face.add(`the second judge asks the Boss Key of ${h}`);
      if (!ways.some((w) => !names(w).includes("Bow") && !names(w).includes("Megaton Hammer"))) face.add(`the second judge asks the Bow or the Hammer of ${h} on every way`);
    }
  }
  const seed = JSON.parse(JSON.stringify(made)), rows = [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops].flat() as [string, string][];
  const shield = rows.find(([, i]) => i === SHIELD)!, pot = rows.find(([h]) => h === FACE[0])!;
  [shield[1], pot[1]] = [pot[1], shield[1]];
  if (judge(raw, seed).possible) face.add("planted: the Mirror Shield behind the face that only it opens, and the second judge calls the seed possible");
}
assert.deepEqual([...face].slice(0, 8), [], face.size + " problems at the statue's face");
assert.ok(met.rules === 112 && met.lines > 100 && met.bare > 50 && met.judged === 8 && met.moved > 4 && met.bosses > 4, JSON.stringify(met));
console.log("boss_door_pots: the statue's face ok", JSON.stringify(met));
