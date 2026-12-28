// @way2-check suite=rules needs=data seconds=9 why="adult Link's routes in the accepted fill, before the Tracker's rows"
// Check the actual accepted fill, before tracker serialization.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { NEW_PLACEMENT, settingsStamp, cutSettings, nextSeedDefaults, savedSettings } from "../../mod/src/fixed.ts";
import { collect } from "../src/sweep.ts";
import { waysOf } from "../src/py.ts";

const time = "Item_Melody_TimeSong", instrument = "Item_Ocarina_Fairy", master = "Weapon_Sword_Master";
const exits = [["Item_BombBag_Small"], ["Item_Scale_Silver"],
  ["Item_Sword_Kokiri", "Item_Range_SlingShot"], ["Item_Sword_Kokiri", "Item_Boomerang"]];
const failures: string[] = [];
// This roll sends adult Link through Shadow Temple into Dodongo's Cavern.
// Getting inside with bombs does not let him light torches with child-only sticks.
const mixed = { ...nextSeedDefaults(), rando_entrances: 4, rando_entrances_mix: 0,
  rando_open_door: 1, rando_open_forest: 1 };
const cavern = observe69(76002, mixed);
assert.equal(cavern.made.place.behind.get("ShadowTemple"), "DodongoCavern");
for (const id of ["a0bdd6b7a2265cb1", "aa0e8f651deeafa5", "f34e286424822e73"]) {
  const routes = waysOf(cavern.made.needs.get(id)!);
  assert.ok(routes.length && routes.every(w => w.has("Item_Range_Bow") ||
    (w.has("Item_Melody_ZeldaLullaby") && w.has("Item_Ocarina_Fairy") && w.has("Item_BombBag_Small"))),
    id + ": adult route assumes Deku Sticks");
  assert.ok(routes.some(w => !w.has("Item_Range_Bow")), "lost fixed Din's Fire route");
}
// Independent dungeon_logic.adult_world output, ADULT_BORROWS empty,
// _ageless_item false. All twenty adult entries agree for both sword modes.
const expected = JSON.parse(readFileSync(new URL("./cavern77.json", import.meta.url), "utf8"));
assert.equal(Object.keys(expected).length, 20);
assert.deepEqual(cavern.adultRoutes, expected);
assert.deepEqual(observe69(76002, { ...mixed, rando_master_sword: 0 }).adultRoutes, expected);
const borrowed = observe69(76002, { ...mixed, rando_ageless_items: 1 });
assert.ok(borrowed.adultRoutes["a0bdd6b7a2265cb1"].some(w =>
  w["Bomb Bag"] && !w.Bow && !w["Dins Fire"]), "ignore age only when items work for either age");
// because: the door-Hookshot fix (2026-12-23): seed 76005 has the Cavern behind the Forest Temple's door, which asks for
// the Hookshot or the Longshot now; that doubles the ways and the rule's length limit (fit_rule) drops this longer
// one there. Seed 76008 has the Cavern behind the Ice Cavern's door and shows the same route (before the fix too).
const hammer = observe69(76008, mixed);
assert.equal(hammer.made.place.behind.get("IceCavern"), "DodongoCavern");
assert.ok(waysOf(hammer.made.needs.get("686c7d83d07add16")!).some(w =>
  w.has("Item_Hammer") && w.has("Item_Melody_ZeldaLullaby") && w.has(instrument) &&
  !w.has("Item_Range_Bow") && !w.has("Item_BombBag_Small")), "missing Hammer route to fixed fire");
function checkFixedFire(seed: ReturnType<typeof observe69>) {
  for (const rules of [seed.made.needs, seed.tr.tneeds, seed.stoneRoutes]) {
    for (const [id, rule] of rules) if (rule) {
      assert.ok(!waysOf(rule).some(w => w.has("Item_DinFire")), id + ": unresolved fixed fire");
    }
  }
}
checkFixedFire(cavern);
checkFixedFire(hammer);
const unrestricted = observe69(76003, { ...mixed, rando_no_logic: 1 });
assert.equal(unrestricted.made.place.behind.get("ShadowTemple"), "DodongoCavern");
const shown = waysOf(unrestricted.tr.tneeds.get("a0bdd6b7a2265cb1")!);
assert.ok(shown.length && shown.every(w => w.has("Item_Range_Bow") ||
  (w.has("Item_Melody_ZeldaLullaby") && w.has(instrument) && w.has("Item_BombBag_Small"))),
  "No Logic tracker assumes adult sticks");
checkFixedFire(unrestricted);
// because: the push blocks of the Forest, Shadow and Water Temples ask an adult no Bracelet (bug 1213's other half, 2026-12-26): placement 88, for items lie elsewhere than in a seed of placement 87 with the same Seed ID
assert.equal(NEW_PLACEMENT, 88);
assert.match(settingsStamp(nextSeedDefaults()), new RegExp(`-p${NEW_PLACEMENT}-`));
const green = "7f1dd488b05f0bf6";
for (const seed of [800516, 830055, 15]) {
  const free = seed === 15;
  const opts = { ...cutSettings(), rando_no_logic: Number(free), rando_open_door: free ? 2 : 0,
    rando_songs: 2, rando_entrances: 2, rando_keys: 1, rando_boss_shuffle: 0, rando_heart_pieces: 0, rando_open_forest: 0 };
  const now = observe69(seed, opts);
  if (free) {
    assert.equal(now.sweep, null);
  } else {
    assert.ok(!now.out.decisions.gives.some(([h, item]) => h === green && item === time));
  }
  for (const rule of [now.made.needs.get(green), now.tr.tneeds.get(green)]) {
    assert.ok(rule);
    assert.ok(waysOf(rule).every(w => w.has(time) && w.has(instrument)), String(seed));
  }
}
const dc = observe69(400108, savedSettings(NEW_PLACEMENT, false, "62000003002"));
const skull = "0d53e429a1ef383d";
for (const rule of [dc.made.needs.get(skull), dc.made.skullAsks(skull, "DodongoCavern")]) {
  assert.ok(rule && waysOf(rule).every(w => w.has(time) && w.has(instrument)));
}

// A tool can impose an age requirement even when the check's map is shared
// or the collection itself is child-only. Check the accepted rules and fill.
for (const [seed, code] of [[400165, "50000000000"], [400443, "50000000001"]] as const) {
  const opts = savedSettings(NEW_PLACEMENT, false, code);
  const { made, sweep, placed } = observe69(seed, opts);
  assert.ok(sweep);
  assert.deepEqual(collect(sweep.world, sweep.list).spheres, placed.spheres);
  for (const id of ["7f1dd488b05f0bf6", "97e2ec1944316626"]) {
    const rule = made.needs.get(id);
    assert.ok(rule);
    for (const way of waysOf(rule)) {
      if (!way.has("Item_Hookshot") || !way.has(time) || !way.has(instrument) ||
          way.has(master)) {
        failures.push(seed + " Goron City " + id + " bypasses pedestal");
        break;
      }
    }
  }
}
for (const seed of [800151, 800494, 110070]) {
  const { made, sweep, placed, raw } = observe69(seed, { ...cutSettings(), rando_no_logic: 0,
    rando_open_door: seed === 800151 ? 2 : 0, rando_songs: 0, rando_entrances: 0,
    rando_boss_shuffle: 0, rando_keys: 0, rando_heart_pieces: 0, rando_open_forest: 0 });
  assert.ok(sweep);
  assert.deepEqual(collect(sweep.world, sweep.list).spheres, placed.spheres);
  for (const [id, area] of [["58c75badf059ca54", "DeathMountainCrater"], ["0341f2c03598c861", "DesertColossus"],
    ["7f1dd488b05f0bf6", "GoronCity"]]) {
    const rule = made.needs.get(id);
    assert.ok(rule, id);
    const rules = area === "GoronCity" ? [rule] : [rule, made.skullAsks(id, area)];
    for (const n of rules) {
      assert.ok(n);
      if (waysOf(n).some(w => !w.has(raw.BR as string))) failures.push(seed + " " + area + " bypasses Dodongo's Bracelet");
      if (waysOf(n).every(w => w.has(master))) failures.push(seed + " " + area + " requires a sword for travel");
    }
  }
}
for (const seed of [85034, 85047]) {
  for (const doors of [3, 0, 1, 2]) for (const open of [0, 1]) for (const door of [2, 1]) for (const shuffle of [1, 0]) {
    const { made, sweep } = observe69(seed, { ...nextSeedDefaults(), rando_entrances: doors,
      rando_open_forest: open, rando_open_door: door, rando_master_sword: shuffle });
    assert.ok(sweep);
    const tag = `${seed} entrances=${doors} forest=${open} door=${door} shuffle=${shuffle}`;
    for (const id of ["d8f55e36a867fa76", "3b5e6ea69d7d2458"]) {
      const ways = waysOf(made.needs.get(id)!);
      for (const w of ways) {
        if ((!open && !exits.some(path => path.every(i => w.has(i)))) ||
            (door === 2 && !(w.has(time) && w.has(instrument))) || (shuffle && !w.has(master))) {
          failures.push(tag + " " + id + " adult route bypasses pedestal: " + w.a.join(","));
          break;
        }
      }
      // because: the chest 3b5e6ea6 asks the song for itself, whatever the door (bug 773: a silver rupee inside a block of
      // the Song of Time); that no way asks it for the travel alone is held by the other place.
      assert.ok(ways.some(w => w.has("Item_Melody_SpiritRequiem") && (door === 2 || id === "3b5e6ea69d7d2458" || !w.has(time)) &&
        (shuffle || !w.has(master)) && (!open || !exits.some(path => path.every(i => w.has(i))))), tag + " lost warp");
    }
    if (shuffle) {
      const entry = [...made.place.gifts].find(([, g]) => g.key === "master_sword");
      assert.ok(entry, tag + " missing pedestal");
      const pedestal = waysOf(made.needs.get(entry[0])!);
      const can = (items: string[]) => pedestal.some(w => w.a.every(i => items.includes(i)));
      for (const route of open ? [[]] : exits) {
        const required = door === 2 ? [...route, time, instrument] : route;
        assert.ok(can(required), tag + " pedestal needs more than " + required);
        for (const item of required) {
          assert.ok(!can(required.filter(i => i !== item)), tag + " pedestal bypasses " + item);
        }
      }
    }
    const child = waysOf(made.needs.get("49adff86edcadf65")!);
    assert.ok(child.some(w => w.has("Item_Melody_SpiritRequiem") && !w.has(time) && !w.has(master)), tag + " lost child");
    console.log(tag, "checked");
  }
  const free = observe69(seed, nextSeedDefaults(true));
  assert.equal(free.sweep, null);
}
for (const message of failures) console.error(message);
assert.equal(failures.length, 0, "adult routes bypass pedestal");
