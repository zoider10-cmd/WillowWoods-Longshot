// @way2-check suite=rules needs=data seconds=10 why="bug 713: what an adult reaches on a bean's leaf asks a child's way to the bean seller, past the boulders of Zora's River"
// The world logic the tables come from holds Magic Beans as given. Here they are bought, from a seller who sits past the
// boulders: bombs, or a Scale to dive there. Eight checks hang on a planted bean ("here(can_plant_bean)" in that logic's
// own rules); at two of them the Longshot does as well. A ninth, the stump in Kokiri Forest, is scenery and no ride (bug 829: no_way.ts). The seller's own neighbour, the bean soil's Skulltula, has the
// ways this test holds them to.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, MIXES, raw } from "../../tools/second_solver_hunt.mjs";

const BOMBS = "Item_BombBag_Small", SCALES = ["Item_Scale_Silver", "Item_Scale_Gold"], LONG = "Item_Longshot";
const RIDES = new Map([["f2948997ede7b25f", "the stump in the Lost Woods"], ["3c2b585ac5c0443e", "the ledge by the Forest Stage"],
  ["baec91d6ed8dd96b", "the lake's heart"], ["09ecb6a0150fee97", "the trail's heart"], ["0a564328faf93c71", "the crater's heart"], ["92feab9a9810c619", "the Colossus's heart"],
  ["1df0dbf50c1732b7", "the Graveyard's heart"], ["9ae3d0ac392e6cda", "the Colossus's rock"]]);
const OR_LONGSHOT = new Set(["1df0dbf50c1732b7", "9ae3d0ac392e6cda"]), SOIL = "abad0e9f0d471156";   // (the soil in front of the seller)
// (the two at the Desert Colossus: the child who plants comes by the Requiem alone, and must be able to leave again)
const DESERT = new Set(["92feab9a9810c619", "9ae3d0ac392e6cda"]), REQUIEM = "Item_Melody_SpiritRequiem", OUT = ["Item_Melody_ForestMinuet", "Item_Melody_ShadowNocturne"];
const problems = new Set<string>(), seen = { looked: 0, long: 0, soil: 0, desert: 0 };
const CASES: [string, any][] = [["doors-mixed-bosses", MIXES["doors-mixed-bosses"]()], ["songs-off", MIXES["songs-off"]()]];
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_forest: 0, rando_open_deku: 0, rando_open_door: 0 }, { rando_progressive: 0 }]) CASES.push([`preset ${g} ${JSON.stringify(more)}`, { ...presetSettings(g, false), ...more }]);
for (const [who, settings] of CASES) {
  const run = observe69(1, settings) as any, river = (w: any) => w.has(BOMBS) || SCALES.some((i) => w.has(i));
  const soil = run.made.needs.get(SOIL);
  if (soil != null) { seen.soil++; assert.ok((waysOf(soil) as any[]).every(river), who + ": the soil in front of the seller asks bombs or a Scale"); }
  for (const [h, name] of RIDES) {
    const need = run.made.needs.get(h);
    if (need == null) continue;
    for (const w of waysOf(need) as any[]) {
      seen.looked++;
      if (DESERT.has(h) && run.made.progression.has(REQUIEM) && !(OR_LONGSHOT.has(h) && w.has(LONG))) {
        seen.desert++;
        if (!w.has(REQUIEM) || !OUT.some((i) => w.has(i))) problems.add(`${who}: ${name}: the child who plants is not had there and back: ${w.a.join(" + ")}`);
      }
      if (river(w)) continue;
      if (OR_LONGSHOT.has(h) && w.has(LONG)) seen.long++;
      else problems.add(`${who}: ${name}: ${w.a.join(" + ") || "nothing at all"}`);
    }
  }
}
assert.deepEqual([...problems].slice(0, 12), [], problems.size + " problems");
assert.ok(seen.looked > 200 && seen.long > 10 && seen.soil > 8 && seen.desert > 20, JSON.stringify(seen));
// the second judge: the heart stays shut for one who cannot send a child home
{
  const seed = JSON.parse(JSON.stringify(huntOne(7, presetSettings(3, false)).seedInput)), clean = judge(raw, seed), id = "92feab9a9810c619";
  const gone = /^Item_Melody_(ForestMinuet|ShadowNocturne|WaterSerenade|LightPrelude)$/;
  seed.settings.start = [];
  for (const list of [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops]) for (const row of list ?? []) if (gone.test(row[1])) row[1] = "TBox_Rupee_Blue";
  assert.ok(judge(raw, seed, { free: [...clean.places.values()].filter((p: any) => p.id !== id && !gone.test(p.item)).map((p: any) => p.id) }).neverOpen.some((p: any) => p.id === id),
    "the second judge: the Colossus's heart opens though the child who plants its bean cannot leave");
}
console.log("bean_rides: ok", JSON.stringify(seen));
