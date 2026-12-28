// @way2-check suite=rules needs=data seconds=10 why="bugs 707, 708, 709 and 729: the checks behind a fight of their own ask something that wins it, at the age that has it"
// Read in the game's logic, 2026-12-24:
//   RoyalFamilyTomb_Common_eea8: the Sun's Song's tomb locks both its shutters until four Keese (1 life) are dead;
//   HidingHole_Level_Hole_21_Prefab_6c91: the chest under the Meadow's Song of Storms comes with two dead Wolfos (9 life,
//     no harm from the Hookshot, the Boomerang or a Deku Nut);
//   HidingHole_Level_Hole_01_Prefab_8f2e: the one in Kokiri Forest comes once the three scrub brothers gave up. What
//     stops them is not seen: the original's list.
// The world tables count sticks, nuts and shields as always held, so "a weapon or a stick" had become nothing at all, and
// the tomb's hand-written sword and Slingshot went with the gear of a closed forest.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { giftId } from "../../tools/second_solver.mjs";

const SWORD = "Item_Sword_Kokiri", SHIELD = "TBox_Shield_Deku", MASTER = "Weapon_Sword_Master", TIME = "Item_Melody_TimeSong", DIN = "Item_DinFire";
const SLING = "Item_Range_SlingShot", BOOM = "Item_Boomerang";
const GROWN_ARMS = [MASTER, "Item_Range_Bow", "Item_Hookshot", "Item_Longshot", "Item_Hammer", "Item_BombBag_Small", DIN];
const FIGHTS: [string, string, string, string[], string[]][] = [
  [giftId("song_sun"), "the royal tomb", SWORD, [SWORD, SLING, BOOM], [MASTER]],
  ["6ef4c6ed9df5f1d9", "the Meadow's hole", SWORD, [SWORD, SLING, "Item_BombBag_Small", DIN], [MASTER, "Item_Range_Bow", "Item_Hammer"]],
  ["cda7447b91ab4dba", "the Forest's hole", SHIELD, [SHIELD, SLING, BOOM], ["Item_Range_Bow"]],
  // (bug 729: an adult's two Skulltulas past a bean's ride, a sword his only where the Master Sword is no item)
  ["3c2b585ac5c0443e", "the Lost Woods' ledge", MASTER, [], GROWN_ARMS], ["9ae3d0ac392e6cda", "the Colossus's rock", MASTER, [], GROWN_ARMS]];
const problems = new Set<string>(), seen = { looked: 0, asked: 0, grown: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_master_sword: 1, rando_open_door: 1 }, { rando_master_sword: 1, rando_open_door: 0 }, { rando_open_door: 0 }, { rando_open_forest: 0, rando_open_deku: 0 },
  { rando_magic: 1 }, { rando_entrances: 4, rando_master_sword: 1 }, { rando_sword_shield: 0 }]) {
  const who = `preset ${g} ${JSON.stringify(more)}`, run = observe69(1, { ...presetSettings(g, false), ...more } as any) as any, prog = run.made.progression;
  const master = prog.has(MASTER), shut = (more as any).rando_open_door === 0 && prog.has(TIME), grown = (w: any) => !shut || w.has(TIME);
  for (const [h, name, own, child, adult] of FIGHTS) {
    const need = run.made.needs.get(h);
    if (need == null) continue;
    seen.looked++;
    if (!prog.has(own)) continue;   // (the sword lies in the Forest, or the shop sells the shield: an arm for the taking)
    for (const w of waysOf(need) as any[]) {
      const byChild = child.some((i) => w.has(i) && (i !== DIN || !prog.has("Item_FairyBless_MPDouble") || w.has("Item_FairyBless_MPDouble")));
      const byAdult = grown(w) && (adult.some((i) => w.has(i)) || (adult.includes(MASTER) && !master));
      if (byChild || byAdult) { seen.asked++; if (!byChild) seen.grown++; } else problems.add(`${who}: ${name}: ${w.a.join(" + ")}`);
    }
  }
}
assert.deepEqual([...problems].slice(0, 12), [], problems.size + " problems");
assert.ok(seen.looked >= 80 && seen.asked >= 200 && seen.grown >= 20, JSON.stringify(seen));
console.log("fight_checks: ok", JSON.stringify(seen));
