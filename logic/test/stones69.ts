// @way2-check suite=rules needs=data seconds=11 why="all three stone bosses, with their door and room rules, come before either moat prize"
// node --experimental-transform-types logic/test/stones69.ts [first seed] [count]
// Local world required. Replay the actual accepted fill, requiring all three
// boss checks (including their door and room rules) before either moat prize.
import { strict as assert } from "node:assert";
import { observe69 } from "./observe69.ts";
import { cutSettings } from "../../mod/src/fixed.ts";
import { giftHash } from "../src/needs.ts";
import { andRules, waysOf, type Rule } from "../src/py.ts";
import { collect } from "../src/sweep.ts";

import { guardSettings } from "./guard_settings.ts";
import "./stone_routes69.ts";

function check(seed: number, settings: ReturnType<typeof cutSettings>) {
  const shuffled = settings.rando_open_forest === 1 && settings.rando_entrances === 3 && settings.rando_boss_shuffle === 1;
  const { made, w, raw, placed, sweep } = observe69(seed, settings);
  assert.ok(sweep);
  const { world, list, ids } = sweep;
  assert.equal(ids.length, list.length);
  assert.deepEqual(collect(world, list).spheres, placed.spheres);
  const hearts = new Map([...w.bosses].map(([id, boss]) => [boss, id]));
  const need = (id: string): Rule => {
    const rule = made.needs.get(id);
    assert.ok(rule, "missing rule for " + id);
    return rule;
  };
  const stones = (raw.STONE_DUNGEONS as string[]).map(boss => {
    const room = [...made.place.fights].find(([, b]) => b === boss)?.[0] ?? boss;
    const door = made.place.doorOf.get(room) ?? room;
    return { boss, room, door, rule: need(hearts.get(boss)!) };
  });
  assert.equal(stones.length, 3);
  const errors: string[] = [];
  const replay = [...list];
  // Isolate the door requirement from any other (possibly conservative)
  // boss conditions. These two owner-settings seeds each lost progression
  // with just one additional requirement in the original accepted fill.
  const gate = shuffled && seed === 196 ? raw.BR as string :
    shuffled && seed === 421 ? "Item_Melody_StormSong" : null;
  if (gate) {
    const door = seed === 196 ? "DodongoCavern" : "BottomOfTheWell";
    assert.ok(stones.some(s => s.door === door && waysOf(s.rule).every(w => w.has(gate))));
    const atMoat = new Set(["song_time", "ocarina_time"].map(giftHash));
    const isolated = list.map((p, i) => !atMoat.has(ids[i]) ? p : {
      item: p.item, rule: p.rule.map(w => Int32Array.from([...w, world.vocab.find(gate)])),
    });
    const held = new Set(collect(world, isolated).spheres.flat());
    const lost = placed.spheres!.flat().filter(word => !held.has(word));
    console.log({ seed, gate, lost: lost.length });
    if (lost.length) errors.push("adding only " + gate + " loses progression");
  }
  for (const key of ["song_time", "ocarina_time"]) {
    const id = giftHash(key), rule = need(id);
    for (const { boss, room, door, rule: heart } of stones) {
      if (waysOf(rule).some(w => !waysOf(heart).some(h => w.sup(h)))) {
        errors.push(key + " before " + door + " -> " + room + " -> " + boss);
      }
    }
    const index = ids.indexOf(id);
    if (index < 0) continue; // filler rewards are absent from the acceptance sweep
    const real = andRules(rule, ...stones.map(s => s.rule));
    replay[index] = { item: list[index].item, rule: waysOf(real).map(w =>
      Int32Array.from(w.a, word => world.vocab.find(word))) };
  }
  const got = new Set(collect(world, replay).spheres.flat());
  const missing = placed.spheres!.flat().filter(item => !got.has(item));
  if (missing.length) console.log("LOOP", seed, { shuffled, missing,
    moat: ["song_time", "ocarina_time"].map(k => placed.gives.get(giftHash(k))) });
  if (errors.length) console.log(seed, { shuffled, errors });
  return { early: Number(errors.length > 0), loop: Number(missing.length > 0) };
}

// Boss completion must not depend on whether its reward is a check.
for (const bosses of [0, 1]) {
  const settings = { ...cutSettings(), rando_boss_shuffle: bosses };
  const on = observe69(15, settings);
  const off = observe69(15, { ...settings, rando_heart_pieces: 0 });
  for (const id of on.w.bosses.keys()) {
    assert.ok(!off.made.place.spots.has(id) && !off.made.needs.has(id), "phantom heart " + id);
  }
  for (const key of ["song_time", "ocarina_time"]) {
    const id = giftHash(key);
    const expected = on.made.needs.get(id);
    assert.ok(expected);
    assert.deepEqual(off.made.needs.get(id), expected, key + " must keep its boss rules without hearts");
  }
}

const bypasses: string[] = [];
for (const [door, songs, check] of [[0, 3, "1014a2481de2b403"], [1, 0, "1a22008b43943930"]] as const) {
  const options = { ...cutSettings(), rando_open_forest: 0, rando_open_door: door, rando_songs: songs,
    rando_boss_shuffle: 0, rando_entrances: 0 };
  const { made, raw, w } = observe69(15, options);
  const rule = made.needs.get(check);
  assert.ok(rule);
  for (const [id, dungeon] of w.bosses) {
    if (!(raw.STONE_DUNGEONS as string[]).includes(dungeon)) continue;
    const boss = made.needs.get(id);
    assert.ok(boss);
    if (!waysOf(rule).every(way => waysOf(boss).some(b => way.sup(b)))) bypasses.push(check + " bypasses " + dungeon);
  }
  assert.ok(waysOf(rule).every(w => w.has(raw.BR as string)));
  for (const r of made.needs.values()) if (r) assert.ok(waysOf(r).every(w => !w.has("@three-stones")));
}
assert.deepEqual(bypasses, []);


const first = Number(process.argv[2]), count = Number(process.argv[3] ?? 1);
assert.ok(Number.isInteger(count) && count > 0);
const seeds = process.argv[2] ? Array.from({ length: count }, (_, i) => first + i) : [15, 43, 196, 421];
let failures = 0;
for (const settings of guardSettings()) {
  const { rando_open_forest: forest, rando_entrances: doors, rando_boss_shuffle: bosses } = settings;
  let early = 0, loops = 0;
  for (const i of seeds) {
    const result = check(i, settings);
    early += result.early;
    loops += result.loop;
  }
  console.log({ first: seeds[0], count: seeds.length, forest, doors, bosses, early, loops });
  failures += early + loops;
}
assert.equal(failures, 0, "moat rules allow early rewards or lose progression in the real stones sweep");
