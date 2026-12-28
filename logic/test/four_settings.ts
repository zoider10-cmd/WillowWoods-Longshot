// @way2-check suite=rules needs=data seconds=10 why="the rules mended on 2026-12-24 hold with the Forest closed, the Door of Time the other way, songs off and in No Logic's list too: each place stays shut to one who has everything but what it was mended to ask"
// Each mend has a check of its own; most never set these four settings, and so one mend lost the way out of a closed forest
// (bug 728). Here one table runs over all of them, in every preset. A row: with all of the logic's items in hand but these,
// the place stays shut. (An adult start is no setting of the seed maker's: rando_starting_age is the mod's own and leaves
// the seed as it is, mod/src/pipe.ts; tools/start_age_same.mjs holds it to that. What the Door of Time does stands here.)
// No Logic fills without the rules, but the Tracker shows them: the same table, without the judge. An item the seed does
// not shuffle is taken as held, so a row that hangs on one names it in `only`.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { giftId, judge } from "../../tools/second_solver.mjs";
import { raw, seedFor } from "../../tools/second_solver_hunt.mjs";

const BB = "Item_BombBag_Small", SCALES = ["Item_Scale_Silver", "Item_Scale_Gold"], LONG = "Item_Longshot", HOOK = "Item_Hookshot", BOW = "Item_Range_Bow", DIN = "Item_DinFire", HAMMER = "Item_Hammer";
const SWORD = "Item_Sword_Kokiri", SLING = "Item_Range_SlingShot", BOOM = "Item_Boomerang", MASTER = "Weapon_Sword_Master", TIME = "Item_Melody_TimeSong", REQUIEM = "Item_Melody_SpiritRequiem";
const ZORA = "Obj_Armor_Zora", GORON = "Obj_Armor_Goron", BRACELET = "Item_Gauntlet_Goron";
const OUT = ["Item_Melody_ForestMinuet", "Item_Melody_WaterSerenade", "Item_Melody_ShadowNocturne", "Item_Melody_LightPrelude"];
type Row = [bug: string, ids: string[], without: string[], only?: (s: any, has: (i: string) => boolean) => boolean];
const TABLE: Row[] = [
  ["699, 713: a bean at the Colossus and a child's way home", ["92feab9a9810c619"], OUT, (_s, has) => has(REQUIEM)],
  ["699, 713: the Colossus's rock", ["9ae3d0ac392e6cda"], [...OUT, LONG], (_s, has) => has(REQUIEM)],
  ["701: the heat of the Training Ground and its maze", ["a079b1b091faf40f", "3cadc194d595b9a3", "44db1a332e1181a1", "a223e49f14d4546f", "1af01d8f10ce451a"], [GORON]],
  ["702: King Zora's ice", [giftId("zora_tunic")], ["Item_Bottle", "Item_Bottle_Milk", "Item_Bottle_Letter", ZORA]],
  ["707: the royal tomb's bats", [giftId("song_sun")], [SWORD, SLING, BOOM, MASTER], (_s, has) => has(MASTER)],
  ["708: the hole of the scrub brothers", ["cda7447b91ab4dba"], ["TBox_Shield_Deku", SLING, BOOM, BOW], (_s, has) => has("TBox_Shield_Deku")],
  ["709: the hole of the Wolfos", ["6ef4c6ed9df5f1d9"], [SWORD, SLING, BOOM, BB, DIN, BOW, HAMMER, HOOK, LONG, MASTER], (_s, has) => has(MASTER)],
  ["713: the bean seller past the boulders", ["f2948997ede7b25f", "3c2b585ac5c0443e", "baec91d6ed8dd96b", "09ecb6a0150fee97", "0a564328faf93c71", "92feab9a9810c619"], [BB, ...SCALES]],
  ["713: where the Longshot does as well", ["1df0dbf50c1732b7", "9ae3d0ac392e6cda"], [BB, ...SCALES, LONG]],
  ["714: three locks and the keys at home", ["faa0fc3748e1cbfd", "d731ea6a04d0fd01"], [BB, BRACELET], (s) => s.rando_keys === 0],
  ["727, 736: read as an adult first", ["292e3ed6acacbe44", giftId("scrub_heart_secret")], [TIME], (s, has) => has(TIME) && s.rando_open_door !== 1],
  ["728: a child's arms", ["781e0de8eed42373", "22c0f7dff5ebb86d"], [SWORD, SLING, BOOM, BB, "Item_ZeldaLetter"]],
  ["728: and his way out of a closed forest", ["781e0de8eed42373", "22c0f7dff5ebb86d"], [SWORD, BB, ...SCALES, DIN], (s) => s.rando_open_forest === 0],
  ["728: the same, by his second weapon", ["781e0de8eed42373", "22c0f7dff5ebb86d"], [SLING, BOOM, BB, ...SCALES, DIN], (s) => s.rando_open_forest === 0],
  ["731: the Zora Tunic deep under water", ["6f736fc80f7b0aca", "6689bdebc95368eb", "faa0fc3748e1cbfd"], [ZORA]],
  ["736: the secret scrub's cover", [giftId("scrub_heart_secret")], [BB]],
  ["746: the boulders in the Well", ["83602ac1d21befb2"], [BB]],
  ["759: under the Well's water", ["4b5a948bcf608499", "bb00355c0126b582", "7e46187ddcef892d"], ["Item_Melody_ZeldaLullaby"], (_s, has) => has("Item_Melody_ZeldaLullaby")],
  ["762: the statue puzzle's door", ["898c124383c0ad0f"], [GORON]],
  ["765: the Trail's soil under the boulder", ["f1d32c06612da232", "09ecb6a0150fee97"], [BRACELET]],
  ["747: the dragon's chest by the river", ["22bf8064463f9175"], [BRACELET, "Item_Dungeon_SmallKey@WaterTemple#1"], (s, has) => s.rando_keys === 2 && !s.rando_no_logic && has("Item_Dungeon_SmallKey@WaterTemple#1")],
  ["748: the Spirit Temple's fifth key", ["e1d25a9ccd2acdfe", "bfe8a21e1a060a3a", "41811f125b1eedd5", "228e7b7a60ba339b"], [SLING, BOOM], (s, has) => s.rando_keys === 2 && !s.rando_no_logic && has(SLING)],
  ["773, 774: past a block of the Song of Time", ["3b5e6ea69d7d2458", "c2d8d982a99411ce", "7ee3170a9e18d404", "8af25d13333bf6dc", "a71e7700463b4bb5"], ["Item_Melody_TimeSong"], (_s, has) => has("Item_Melody_TimeSong")],
  ["775: over the fallen floor", ["c9b6fa7844300a71"], ["Item_HoverBoot", "Item_Melody_ForestMinuet", "Item_Melody_ShadowNocturne", "Item_Melody_WaterSerenade", "Item_Melody_LightPrelude"], (_s, has) => has("Item_HoverBoot") && has("Item_Melody_ForestMinuet")],
  ["763: high on the Fortress's wall", ["81ed4ed76699e3d8"], [BOW, HOOK, LONG, "Item_HoverBoot"]],
];
const DOOR = [0, 1, 2, 3, 4].map((g) => (g ? (presetSettings(g, false) as any).rando_open_door : null));
const problems: string[] = [], met = new Map<string, number>(TABLE.map(([bug]) => [bug, 0])), seen = { seeds: 0, free: 0 };
for (const g of [1, 2, 3, 4]) for (let mix = 0; mix < 16; mix++) {
  const more = { ...(mix & 1 ? { rando_open_forest: 0 } : {}), ...(mix & 2 ? { rando_songs: 0 } : {}), ...(mix & 4 ? { rando_open_door: DOOR[g] === 1 ? 0 : 1 } : {}), ...(mix & 8 ? { rando_no_logic: 1 } : {}) };
  const settings = { ...presetSettings(g, false), rando_master_sword: 1, rando_gerudo_guards: mix & 2 ? 1 : 0, rando_pots: mix & 1, rando_keys: mix & 1 ? 2 : 0, rando_keyrings: 0, ...more } as any, who = `preset ${g} ${JSON.stringify(more)}`;
  const run = observe69(1, settings) as any;
  if (settings.rando_no_logic) { seen.free++; assert.equal(run.sweep, null, who + ": no logic in the fill"); }
  else {
    seen.seeds++;
    const verdict = judge(raw, seedFor(run, settings), { families: false });
    if (!verdict.possible) problems.push(`${who}: impossible, says the second judge`);
  }
  const prog = run.made.progression;
  for (const [bug, ids, without, only] of TABLE) {
    if (only && !only(settings, (i) => prog.has(i))) continue;
    for (const id of ids) {
      const need = run.made.needs.get(id);
      if (need == null) continue;
      met.set(bug, met.get(bug)! + 1);
      const open = (waysOf(need) as any[]).find((w) => !without.some((i) => w.has(i)));
      if (open) problems.push(`${who}: ${bug}: ${id} opens by ${open.a.join(" + ") || "nothing"}`);
    }
  }
}
assert.deepEqual(problems.slice(0, 10), [], problems.length + " problems");
for (const [bug, n] of met) assert.ok(n > 1, "never looked at: " + bug);
console.log("four_settings: ok", JSON.stringify({ ...seen, looks: [...met.values()].reduce((x, y) => x + y, 0) }));
