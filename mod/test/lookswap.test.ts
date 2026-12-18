// Stage B's looks taken once per save (src/lookswap.ts): pure, with the game's side made up here.

import type { Tests } from "longshot/testing";
import { LOOK_REACH, LookTakes, PAY_AFTER, lookKey, lookPlaceOf, lookPlaces, readDone, type LookPlace } from "../src/lookswap.ts";

const PLACES: LookPlace[] = [
  { id: "88358af5b5300aa9", look: 4, folder: "HyruleField", at: [-157.2, 150.9, 266.4] },
  { id: "1111111111111111", look: 4, folder: "HyruleField", at: [100, 150, 100] },
  { id: "2222222222222222", look: 4, folder: "ZoraRiver", at: [-157.2, 150.9, 266.4] },
  { id: "f914fa367471a3e3", look: 1, folder: "InsideTheDekuTree", at: [17.3, 47, 67.6] },
];
const ITEMS = ["Item_A", "Item_Hookshot", "Item_C", "Item_D", "Item_Longshot"];
const near = (p: LookPlace, dx = 0.8): { x: number; y: number; z: number } => ({ x: p.at[0] + dx, y: p.at[1], z: p.at[2] });

/** The frames a take waits in play before it is paid (PAY_AFTER: the pouch's count shows a frame late, Longshot #3644). */
const settle = (t: LookTakes): void => { for (let k = 0; k < PAY_AFTER; k++) t.step(); };

function made(record: unknown = null) {
  const said: string[] = [], grants: [string, string][] = [], kept: string[][] = [], heals: string[] = [], removed: string[] = [];
  let store: unknown = record, despawnOk = false, held: number | null = null;
  const out: unknown[] = [];
  const takes = new LookTakes({
    seed: "6161", places: PLACES, items: ITEMS,
    load: () => store, keep: (v) => { kept.push(v); store = v; },
    grant: (item, key) => grants.push([item, key]),
    held: () => held, remove: (n) => { removed.push(n); return true; },
    despawn: (a) => { out.push(a); return despawnOk; },
    healGuard: (n) => heals.push(n), log: (x) => said.push(x),
  });
  return { takes, said, grants, kept, heals, removed, out, setDespawn: (v: boolean) => { despawnOk = v; }, setHeld: (v: number | null) => { held = v; },
    setStore: (v: unknown) => { store = v; } };
}

export default {
  "Lake 315: wait for the grant and ignore a receipt from a previous save": (_game, assert) => {
    const place = { ...PLACES[0], id: "069478be843d2c62" };
    let confirm: (() => void) | undefined;
    let marks = 0;
    const takes = new LookTakes({
      seed: "10", places: [place], items: ITEMS, load: () => null, keep: () => { marks++; },
      grant: (_item, _key, done) => { confirm = done; },
      held: () => 0, remove: () => false, despawn: () => false, healGuard: () => {}, log: () => {},
    });
    const take = () => {
      takes.taken("pickup", 4, "HyruleField_Child", near(place));
      settle(takes);
      takes.pay();
      assert.equal(marks, 0, "still waiting or rejected");
      assert.ok(confirm);
      return confirm!;
    };
    const first = take();
    takes.reload();
    first();
    assert.equal(takes.pay(), false);
    assert.equal(marks, 0, "old receipt");
    take()();
    assert.equal(marks, 0, "no writes outside play");
    assert.equal(takes.pay(), place);
    assert.equal(marks, 1);
  },
  "pure: a look's place is the plan's nearest to Link in his map's folder, within reach": {
    fake: true, run: async (_game, assert) => {
      const p = PLACES[0];
      assert.equal(lookPlaceOf(4, PLACES, "HyruleField_Child", near(p))?.id, p.id);
      assert.equal(lookPlaceOf(4, PLACES, "ZoraRiver_Child", near(p))?.id, "2222222222222222");
      assert.equal(lookPlaceOf(4, PLACES, "HyruleField_Child", near(p, LOOK_REACH + 1)), null);
      assert.equal(lookPlaceOf(3, PLACES, "HyruleField_Child", near(p)), null);
      assert.equal(lookPlaceOf(4, PLACES, null, near(p)), null);
      assert.deepEqual(lookPlaces([{ id: "a", look: 2 }, { id: "b", look: 0 }], [{ id: "a", folder: "F", at: [1, 2, 3] }]),
        [{ id: "a", look: 2, folder: "F", at: [1, 2, 3] }]);
      assert.deepEqual([...readDone(["6161/a", 5, null, "6161/b"])], ["6161/a", "6161/b"]);
      assert.equal(readDone({ x: 1 }).size, 0);
    },
  },

  // w2b10: the look taken with A was said still there after, and its name could not be removed: a take of a place done
  // in this save gives nothing, the grant has the place's key, and the look is taken out of the map, now and when made again.
  "a look taken twice at one place gives its item once; the heal guarded on the first; the look taken out of the map": {
    fake: true, run: async (_game, assert) => {
      const m = made();
      const p = PLACES[0];
      assert.equal(m.takes.taken("Obj_M6c0221f4_Look4", 4, "HyruleField_Child", near(p)), "owed");
      assert.deepEqual(m.heals, ["look Obj_M6c0221f4_Look4"]);
      // (not paid in the take's frames: the pouch's count shows a frame late)
      assert.equal(m.takes.pay(), false);
      settle(m.takes);
      // (held: null, as w2b10's "no pouch content of that name": nothing removed, nothing thrown)
      assert.equal(m.takes.pay(), p);
      assert.deepEqual(m.removed, []);
      assert.deepEqual(m.grants, [["Item_Longshot", lookKey("6161", p.id)]]);
      assert.deepEqual(m.kept, [["6161/88358af5b5300aa9"]]);
      // the look still standing, or made again on a reload: taken out, asked again until the game takes it
      assert.equal(m.takes.spawned("actor1", 4, "HyruleField_Child", near(p, 0)), true);
      m.takes.step();
      assert.deepEqual(m.out, ["actor1"]);
      m.setDespawn(true);
      m.takes.step();
      m.takes.step();
      assert.deepEqual(m.out, ["actor1", "actor1"]);
      // another place of the same look: not done
      assert.equal(m.takes.spawned("actor2", 4, "HyruleField_Child", near(PLACES[1], 0)), false);
      // taken again there: nothing given, no heal guard, and a look held is taken back
      m.setHeld(1);
      assert.equal(m.takes.taken("Obj_M6c0221f4_Look4", 4, "HyruleField_Child", near(p)), "again");
      settle(m.takes);
      assert.equal(m.takes.pay(), p);
      assert.deepEqual(m.removed, ["Obj_M6c0221f4_Look4"]);
      assert.equal(m.grants.length, 1);
      assert.equal(m.heals.length, 1);
      assert.equal(m.takes.pay(), false);
    },
  },

  "the done places are the save's: another save loaded has its own; a look with no place near is keyed by the look": {
    fake: true, run: async (_game, assert) => {
      const m = made(["6161/88358af5b5300aa9"]);
      const p = PLACES[0];
      assert.equal(m.takes.taken("Obj_M6c0221f4_Look4", 4, "HyruleField_Child", near(p)), "again");
      m.setStore([]);
      m.takes.reload();
      assert.equal(m.takes.taken("Obj_M6c0221f4_Look4", 4, "HyruleField_Child", near(p)), "owed");
      // (the reload dropped what was owed before it; the new take is paid)
      settle(m.takes);
      assert.equal(m.takes.pay(), p);
      assert.equal(m.grants.length, 1);
      // no place of the plan near Link: the item still given, keyed by the look, nothing kept done
      const n = made();
      assert.equal(n.takes.taken("Obj_M6c0221f4_Look1", 1, "HyruleField_Child", near(p)), "owed");
      settle(n.takes);
      assert.equal(n.takes.pay(), null);
      assert.deepEqual(n.grants, [["Item_Hookshot", "6161/look1"]]);
      assert.deepEqual(n.kept, []);
      // a look number the plan has no item for: nothing owed
      assert.equal(n.takes.taken("Obj_M6c0221f4_Look9", 9, "HyruleField_Child", near(p)), "unknown");
    },
  },
} satisfies Tests;
