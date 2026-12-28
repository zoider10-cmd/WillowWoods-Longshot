// @way2-check suite=rules needs=data seconds=4 why="no stone is needed before the route that leads to it, with Mixed doors too"
import { strict as assert } from "node:assert";
import { observe69 } from "./observe69.ts";
import { cutSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { ENTRANCE_ADULT } from "../../streams/entrances.ts";
import { collect } from "../src/sweep.ts";

const errors: string[] = [];

const badDraw = { ...cutSettings(), rando_no_logic: 0, rando_open_door: 1,
  rando_songs: 0, rando_entrances: 4, rando_entrances_mix: 1, rando_boss_shuffle: 1,
  rando_open_forest: 1, rando_keys: 0, rando_heart_pieces: 1 };
const mixed = { ...badDraw, rando_entrances_mix: 0, rando_ageless_items: 1, rando_keys: 2,
  rando_heart_pieces: cutSettings().rando_heart_pieces };
for (const seed of [5700015, 5700080]) {
  try {
    const result = observe69(seed, mixed);
    assert.ok(result.sweep);
    assert.deepEqual(collect(result.sweep.world, result.sweep.list).spheres, result.placed.spheres);
    assert.deepEqual(observe69(seed, mixed).out.decisions, result.out.decisions);
  } catch (err) { errors.push(String(err)); }
}
assert.deepEqual(errors, [], "Mixed retries");
const hidden = { ...badDraw, rando_open_door: 0, rando_songs: 3, rando_keyrings: 0, rando_boss_keys: 1,
  rando_heart_pieces: 0, rando_scrubs: 1, rando_hints: 1, rando_ammo_pickups: 0 };
const vanilla = { ...hidden, rando_open_forest: 0, rando_entrances_mix: 0, rando_boss_shuffle: 0,
  rando_boss_keys: 0, rando_open_door: 1, rando_songs: 0, rando_hints: 0 };
const crossing = observe69(15, vanilla);
assert.ok([...crossing.made.place.behind].some(([door, target]) =>
  ENTRANCE_ADULT.some(x => x === door) && target === "DodongoCavern"),
  "Open Door and vanilla songs should allow Mixed age crossings");
assert.ok(crossing.sweep);
assert.deepEqual(collect(crossing.sweep.world, crossing.sweep.list).spheres, crossing.placed.spheres);
for (const [seed, opts] of [[80012, hidden], [400263, badDraw], [200045, vanilla],
  [400263, { ...badDraw, rando_open_door: 0, rando_ageless_items: 1 }]] as const) {
  const result = observe69(seed, opts);
  assert.ok(result.sweep);
  assert.deepEqual(collect(result.sweep.world, result.sweep.list).spheres, result.placed.spheres);
  for (const [door, dungeon] of result.made.place.behind) {
    if (["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly"].includes(dungeon))
      assert.ok(!ENTRANCE_ADULT.some(x => x === door), seed + " " + door + " leads to " + dungeon);
  }
  assert.equal(result.out.retries.length, opts.rando_open_door === 1 ? 4 : 0, String(seed));
  for (const retry of result.out.retries) assert.match(retry, /requires its own stone/);
}
for (const [door, songs] of [[0,0], [0,3], [2,0]]) {
  const kept = observe69(15, {...vanilla, rando_open_door:door, rando_songs:songs});
  for (const [from,to] of kept.made.place.behind) {
    if (["InsideTheDekuTree","DodongoCavern","InsideJabuJabuBelly"].includes(to))
      assert.ok(!ENTRANCE_ADULT.some(d => d === from), "stone needed before adulthood");
  }
}
const freeMix = { ...badDraw, rando_no_logic: 1, rando_open_door: 0, rando_ageless_items: 1 };
const freeDoors = observe69(400263, freeMix).made.place.behind;
assert.equal(freeDoors.get("FireTemple"), "DodongoCavern");
// A Mixed draw can put a stone fight behind a route that needs the vanilla
// Song of Time. The stone from that fight is needed to learn that song.
for (const [seed, forest, bosses, keys, hearts, scrubs, ammo] of [
  [81463, 0, 1, 1, 1, 2, 1], [81524, 1, 0, 0, 0, 2, 0],
]) {
  const opts = { ...cutSettings(), rando_no_logic: 0, rando_open_forest: forest, rando_entrances: 4,
    rando_entrances_mix: 0, rando_boss_shuffle: bosses, rando_keyrings: 0, rando_keys: keys, rando_boss_keys: 0,
    rando_open_door: 1, rando_songs: 0, rando_heart_pieces: hearts, rando_scrubs: scrubs, rando_hints: 1,
    rando_ammo_pickups: ammo };
  const { out, made, placed, sweep } = observe69(seed, opts);
  assert.equal(out.retries.length, 1, String(seed));
  assert.match(out.retries[0], /requires its own stone/);
  assert.ok(sweep && out.decisions.behind.length);
  assert.deepEqual(collect(sweep.world, sweep.list).spheres, placed.spheres);
  for (const n of made.needs.values()) if (n) assert.ok(waysOf(n).every(w => !w.has("@three-stones")));
  assert.deepEqual(observe69(seed, opts).out.decisions, out.decisions);
}
const tree = observe69(100562, { ...cutSettings(), rando_no_logic: 0, rando_open_forest: 1, rando_entrances: 4,
  rando_entrances_mix: 1, rando_boss_shuffle: 1, rando_keyrings: 1, rando_keys: 2, rando_boss_keys: 1,
  rando_open_door: 1, rando_songs: 0, rando_heart_pieces: 1, rando_scrubs: 0, rando_hints: 1, rando_ammo_pickups: 1 });
assert.equal(tree.out.retries.length, 1);
assert.match(tree.out.retries[0], /requires its own stone/);
assert.ok(tree.sweep);
assert.deepEqual(collect(tree.sweep.world, tree.sweep.list).spheres, tree.placed.spheres);
const late = observe69(15, { ...cutSettings(), rando_open_door: 1, rando_songs: 0,
  rando_entrances: 0, rando_boss_shuffle: 0 });
const shadow = "d23a7a2c9eced9ce";
for (const rule of [late.made.needs.get(shadow), late.made.skullAsks(shadow, "ShadowTemple")]) {
  if (!rule || !waysOf(rule).every(w => w.has(late.raw.BR as string))) errors.push("Shadow late tracker route");
}
const moved = observe69(60150, { ...cutSettings(), rando_open_forest: 1, rando_open_door: 0,
  rando_entrances: 2, rando_entrances_mix: 0, rando_keyrings: 0, rando_keys: 2, rando_boss_keys: 1,
  rando_songs: 0, rando_heart_pieces: 1, rando_scrubs: 0, rando_hints: 1, rando_ammo_pickups: 1, rando_boss_shuffle: 0 });
// (bug 295: this seed had the Deku Tree behind the Well's door, which nobody could reach: with songs not shuffled and the
//  Door of Time Closed the Well waits for the three stones, the Deku Tree's among them)
for (const stone of ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly"])
  assert.notEqual(moved.made.place.doorOf.get(stone), "BottomOfTheWell", stone);
const deku = [...moved.w.bosses].find(([, d]) => d === "InsideTheDekuTree")![0];
if (waysOf(moved.made.needs.get(deku)!).every(w => w.has(moved.raw.BR as string))) errors.push("60150 Deku Tree asks for the Bracelet");

for (const [door, songs, shuffled] of [[0, 3, 0], [0, 0, 0], [2, 0, 0], [0, 3, 1], [0, 0, 1], [2, 0, 1]]) {
  const opts = { ...cutSettings(), rando_open_forest: 0, rando_open_door: door, rando_songs: songs, rando_ocarinas: Number(!!songs),
    rando_entrances: shuffled * 3, rando_boss_shuffle: shuffled };
  const on = observe69(15, opts);
  const off = observe69(15, { ...opts, rando_heart_pieces: 0 });
  for (const [i, { made, sweep, placed, raw, prep }] of [on, off].entries()) {
    const label = [door, songs, shuffled, i].join("/");
    const br = raw.BR as string;
    if (!shuffled && waysOf(made.needs.get("4cb5467d30e9d84a")!).every(w => w.has(br))) errors.push(label + " Jabu");
    if (!shuffled && !waysOf(made.place.bossNeed("ShadowTemple")).every(w => w.has(br))) errors.push(label + " Shadow cap");
    if (door === 2 && !shuffled) {
      assert.ok(prep.args.holds.get("1041dd4d83575dda")?.has("Item_Dungeon_BossKey@ShadowTemple"),
        label + " Shadow key fits the Forest Temple spot after the required stones");
    }
    for (const n of made.needs.values()) if (n) assert.ok(waysOf(n).every(w => !w.has("@three-stones")));
    assert.ok(sweep, label);
    assert.deepEqual(collect(sweep.world, sweep.list).spheres, placed.spheres, label);
  }
  for (const id of on.w.bosses.keys()) assert.ok(!off.made.needs.has(id) && !off.made.place.spots.has(id));
}
assert.deepEqual(errors, []);
