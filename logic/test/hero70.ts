// @way2-check suite=rules needs=data seconds=4 why="hero hints and upgrades: nothing moves after the fill"
import assert from "node:assert/strict";
import { observe69, hintFacts } from "./observe69.ts";
import { nextSeedDefaults, cutSettings } from "../../mod/src/fixed.ts";
import { familyOf, giveFor } from "../../mod/src/families.ts";
import { collect } from "../src/sweep.ts";
import { countedAs } from "../src/rules.ts";
import { waysOf } from "../src/py.ts";

const {FS} = await import("../src/py.ts");
const {place,placeBudget,PlaceSlow} = await import("../../place/src/place.ts");
const {giftHash} = await import("../src/needs.ts");
for (const rando_heart_pieces of [0,1]) {
  const cfg = {...nextSeedDefaults(), rando_hints:1, rando_light_arrows:0, rando_heart_pieces};
  const fixed = observe69(2024,cfg);
  const id = giftHash("light_arrows");
  assert.ok(hintFacts().hints.some(h => h.kind === "way"), "no hero hints for fixed Light Arrows");
  assert.ok(fixed.prep.args.required?.size);
  assert.ok(!fixed.made.needs.has(id) && !fixed.made.place.spots.has(id) && !fixed.made.place.gifts.has(id));
  assert.ok(!new Map(fixed.out.decisions.gives).has(id));
  const shuffled = observe69(2024,{...cfg,rando_light_arrows:1});
  const rule = shuffled.made.needs.get(id);
  assert.ok(rule && fixed.made.fixedLight);
  const forms = (r: typeof rule) => waysOf(r!).map(w => [...w.a].sort().join("|")).sort();
  assert.deepEqual(forms(fixed.made.fixedLight),forms(rule));
  // Replay an identical first try with only the goal changed. An impossible
  // fixed gift must force a retry even when hints are not requested.
  const {rng,args,state} = fixed.prep;
  const saved = rng.getstate();
  const control = place(rng,{...args,required:undefined},state);
  assert.ok(control.trace.attempts);
  rng.setstate(saved);
  const deadline = placeBudget.deadline;
  let calls = 0;
  const clock = placeBudget.clock;
  try {
    placeBudget.deadline = control.trace.attempts - 1;
    placeBudget.clock = () => ++calls;
    assert.throws(() => place(rng,{...args,required:undefined,fixedLight:new FS(["unobtainable"])},state),PlaceSlow);
  } finally {
    placeBudget.clock = clock;
    placeBudget.deadline = deadline;
  }
  const off = observe69(2024,{...cfg,rando_hints:0});
  assert.deepEqual(fixed.out.decisions.gives,off.out.decisions.gives);
  const free = observe69(2024,{...cfg,rando_no_logic:1});
  assert.ok(!free.made.fixedLight && !free.sweep);
}

const optional = new Set<string>();
// because: placement 82's rules (2026-12-23) place seed 70 otherwise, and its proof names no check now (required 0, as
// some seeds always had); 71 has a proof. The castle's tower and the hot rooms (2026-12-24) did the same to seed 1: of
// seeds 1 to 80 six name no check now, five did before. 2 has a proof
for (const seed of [2, 14, 71, 2024, 92007, 830055]) {
  const opts = seed === 2 || seed === 14 || seed === 71 ? { ...cutSettings(), rando_hints: 1 } : {
    ...nextSeedDefaults(), rando_hints: 1, rando_open_forest: Number(seed === 92007),
    rando_entrances: seed === 92007 ? 4 : 2, rando_boss_shuffle: 1 };
  const { out, sweep, made, prep } = observe69(seed, opts);
  assert.ok(sweep);
  const {held, empty, hints} = hintFacts();
  const instruments = held.filter(([,item]) => item === "Item_Ocarina_Time");
  assert.ok(instruments.length, "the test needs the second instrument in the pool");
  // Check the candidate pool even when no foolish hint was drawn there.
  for (const [area] of instruments) assert.ok(!empty.includes(area.split("/")[0]), seed + " " + area);
  for (const hint of hints) {
    if (hint.kind === "foolish")
      assert.ok(instruments.every(([area]) => area.split("/")[0] !== hint.area), seed + " " + hint.area);
  }
  const off = observe69(seed, { ...opts, rando_hints: 0 });
  assert.deepEqual(out.decisions.gives, off.out.decisions.gives);
  assert.deepEqual(out.decisions.skullDrops, off.out.decisions.skullDrops);
  const required = prep.args.required;
  assert.ok(required && required.size > 0, "no proof for hero areas");
  const { world, list, ids } = sweep;
  const arrows = [...out.decisions.gives, ...out.decisions.skullDrops, ...out.decisions.heartDrops]
    .filter(([, item]) => item === "Item_Arrow_Light");
  assert.ok(arrows.length);
  // Independent replay. Pull upgrades out of the ordinary sweep and award
  // newly reachable ones using the runtime inventory functions, including
  // non-gating ammunition bags absent from the accepted fill's item list.
  const families = [...out.decisions.gives, ...out.decisions.skullDrops, ...out.decisions.heartDrops]
    .filter(([,item]) => familyOf(item) >= 0 || item === "Item_Ocarina_Time");
  const ordinary = list.filter(p => familyOf(world.vocab.names[p.item]) < 0);
  for (const [i, h] of ids.entries()) {
    if (!h || !made.progression.has(world.vocab.names[list[i].item])) continue;
    const opened = new Set<string>(), inventory = new Set<string>();
    const remaining = ordinary.filter(p => p !== list[i]);
    let seen = new Uint8Array(world.vocab.size);
    const has = (item: string) => !!seen[world.vocab.find(item)];
    for (;;) {
      const got = collect(world, remaining, false);
      countedAs(world, got.have, seen);
      const before = opened.size;
      for (const [at, item] of families) {
        const rule = made.needs.get(at);
        if (!rule || at === h || opened.has(at) || !waysOf(rule).some(w => w.a.every(has))) continue;
        opened.add(at);
        const next = item === "Item_Ocarina_Time" ? "Item_Ocarina_Fairy" : giveFor(item, name => Number(inventory.has(name)));
        inventory.add(next);
        if (made.progression.has(next)) remaining.push({ rule: [new Int32Array(0)], item: world.vocab.find(next) });
      }
      if (before === opened.size) break;
    }
    const possible = has("Item_Range_Bow") && arrows.some(([id]) =>
      waysOf(made.needs.get(id)!).some(w => w.a.every(has)));
    assert.equal(required.has(h), !possible, seed + " " + h);
    if (possible) optional.add(world.vocab.names[list[i].item]);
  }
  assert.ok(out.decisions.hints.some(([, text]) => text.includes("way of the hero")));
  console.log(seed, required.size, "required checks");
}
for (const item of ["Item_Hookshot", "Item_Range_Bow"]) assert.ok(optional.has(item), "missing optional case " + item);
const free = observe69(15, nextSeedDefaults(true));
assert.ok(!free.out.decisions.hints.some(([, text]) => text.includes("way of the hero")));

// The rewards the hero proof read are the seed's own: nothing is traded after the fill, magic on a shelf included
// (placement 81; before it a second meter was moved off a shelf, and the proof had to follow it).
// because: the Spirit Temple's hand chests ask the temple's rule and keys (2026-12-23): seed 61 is placed otherwise
// and its proof names no check now (required 0); seed 62 has a proof and a meter on a shelf, as 61 had.
// because: the rules of 2026-12-24 place seeds 28 and 29 otherwise and their proofs name no check now, as in 5 of seeds
// 1 to 100 (8 of them before those rules); 27 and 30 have one. 62 has no meter on a shelf any more: 75 has two, and the
// check now stops where none is left.
let shelfMagic = 0;
for (const seed of [4, 2, 30, 8, 10, 17, 27, 32, 62, 75]) {
  const {out, sweep, made, prep} = observe69(seed, { ...cutSettings(), rando_hints: 1, rando_magic: 1 });
  assert.ok(sweep);
  const {world, list, ids} = sweep;
  const final = new Map([...out.decisions.gives, ...out.decisions.skullDrops, ...out.decisions.heartDrops, ...out.decisions.potDrops]);
  for (const [i, id] of ids.entries()) {
    const item = world.vocab.names[list[i].item].split("@")[0];
    if (!id || !final.has(id) || item === "Item_Token_Gold") continue;
    assert.equal(final.get(id), item, seed + " " + id + " moved after the fill");
    if (item === "Item_FairyBless_MPDouble" && made.place.shelves.has(id)) shelfMagic++;
  }
  assert.ok(prep.args.required?.size, seed + " missing hero proof");
}
assert.ok(shelfMagic > 0, "no meter on a shelf in these seeds: the case is not looked at");
console.log("PASS nothing moves after the fill;", shelfMagic, "meters on shelves");
