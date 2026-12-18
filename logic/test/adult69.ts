// Check the actual accepted fill, before tracker serialization.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { NEW_PLACEMENT, settingsStamp, cutSettings, nextSeedDefaults, savedSettings } from "../../mod/src/fixed.ts";
import { collect } from "../src/sweep.ts";
import { waysOf } from "../src/py.ts";

const time = "Item_Melody_TimeSong", instrument = "Item_Ocarina_Fairy", master = "Weapon_Sword_Master";
const exits = [["Item_BombBag_Small"], ["Item_Scale_Silver"],
  ["Item_Sword_Kokiri", "Item_Range_SlingShot"], ["Item_Sword_Kokiri", "Item_Boomerang"]];
const failures: string[] = [];
assert.equal(NEW_PLACEMENT, 75);
assert.match(settingsStamp(nextSeedDefaults()), /-p75-/);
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
const dc = observe69(400108, savedSettings(75, false, "62000003002"));
const skull = "0d53e429a1ef383d";
for (const rule of [dc.made.needs.get(skull), dc.made.skullAsks(skull, "DodongoCavern")]) {
  assert.ok(rule && waysOf(rule).every(w => w.has(time) && w.has(instrument)));
}

// A tool can impose an age requirement even when the check's map is shared
// or the collection itself is child-only. Check the accepted rules and fill.
for (const [seed, code] of [[400165, "50000000000"], [400443, "50000000001"]] as const) {
  const opts = savedSettings(75, false, code);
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
      assert.ok(ways.some(w => w.has("Item_Melody_SpiritRequiem") && (door === 2 || !w.has(time)) &&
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
