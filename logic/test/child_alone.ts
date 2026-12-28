// @way2-check suite=rules needs=data seconds=6 why="bug 728: two Gold Skulltulas an adult never reaches ask a child's arm, and no adult's way opens them"
// The cave on Lake Hylia's west shore has one way in, a crawl hole (its adult map runs Field_TunnelTooSmall there); the
// tree in the castle's hedge garden stands in HyruleCastle, a map no exit gives an adult. Both had the shared rule of seven
// Skulltulas of one name: the Song of Time alone, for the adult who comes with a sword.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const ALONE = new Map([["781e0de8eed42373", "the lake's crawl hole"], ["22c0f7dff5ebb86d", "the castle's hedge garden"]]);
const SWORD = "Item_Sword_Kokiri", DIN = "Item_DinFire", METER = "Item_FairyBless_MPDouble", LETTER = "Item_ZeldaLetter";
const ARMS = [SWORD, "Item_Range_SlingShot", "Item_Boomerang", "Item_BombBag_Small"];
const problems = new Set<string>(); let looked = 0, sticks = 0, shut = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_door: 0 }, { rando_open_door: 1 }, { rando_open_deku: 0 }, { rando_magic: 1 }, { rando_master_sword: 0 },
  { rando_open_forest: 0 }, { rando_open_forest: 0, rando_open_deku: 0 }, { rando_open_forest: 0, rando_open_door: 1 }, { rando_open_forest: 0, rando_songs: 0 }]) {
  const settings = { ...presetSettings(g, false), ...more } as any, run = observe69(1, settings) as any, prog = run.made.progression;
  const lines = new Map((run.out.files["checks.txt"] as string).split("\n").map((l) => l.split("|")).filter((f) => f.length > 6).map((f) => [f[6], f]));
  for (const [h, name] of ALONE) {
    const line = lines.get(h);
    if (line && line[3] !== "C") problems.add(`${name}: listed for ${line[3]}`);
    const need = run.made.needs.get(h);
    if (need == null || !prog.has(SWORD)) continue;
    for (const w of waysOf(need) as any[]) {
      looked++;
      const stick = settings.rando_open_deku && settings.rando_open_forest && w.has(LETTER);   // (Goron City's Deku Sticks, by her Letter)
      if (stick) sticks++;
      if (!ARMS.some((i) => w.has(i)) && !(w.has(DIN) && (!prog.has(METER) || w.has(METER))) && !stick) problems.add(`preset ${g} ${JSON.stringify(more)}: ${name}: ${w.a.join(" + ") || "nothing"}`);
      // (the forest closed: out by the Deku Tree, with its sword and the Slingshot or the Boomerang, or past the woods)
      if (settings.rando_open_forest !== 0) continue;
      shut++;
      if (!(w.has(SWORD) && (w.has("Item_Range_SlingShot") || w.has("Item_Boomerang"))) && !["Item_BombBag_Small", "Item_Scale_Silver", DIN].some((i) => w.has(i)))
        problems.add(`preset ${g} ${JSON.stringify(more)}: ${name}: no way out of the forest: ${w.a.join(" + ")}`);
    }
  }
}
assert.deepEqual([...problems].slice(0, 10), [], problems.size + " problems");
assert.ok(looked > 100 && sticks > 5 && shut > 40, JSON.stringify({ looked, sticks, shut }));
// the second judge, the forest closed and only the Slingshot had: the sword he goes out with is not to lie past the woods
for (const h of ALONE.keys()) {
  const seed = JSON.parse(JSON.stringify(huntOne(7, { ...presetSettings(2, false), rando_open_forest: 0 } as any).seedInput)), clean = judge(raw, seed);
  seed.settings.start = [];
  const gone = /^Item_(Sword_Kokiri|BombBag_|Scale_|DinFire|Boomerang)/;
  for (const list of [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops]) for (const row of list ?? []) if (gone.test(row[1])) row[1] = "TBox_Rupee_Blue";
  const result = judge(raw, seed, { free: [...clean.places.values()].filter((p: any) => p.id !== h && !gone.test(p.item)).map((p: any) => p.id) });
  assert.ok(result.neverOpen.some((p: any) => p.id === h), `the second judge: ${ALONE.get(h)} opens to a Slingshot shut in the forest`);
}
console.log("child_alone: ok", JSON.stringify({ looked, sticks, shut }));
