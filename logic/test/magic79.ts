import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { chosenSettings, cutSettings, savedSettings, encodeOptions, validOptions, NEW_PLACEMENT, numericOption } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { giftsFor, giftHash } from "../../mod/src/gifts.ts";

const read = (k: string) => k === "shuffleMagic" || k === "shuffleQuests" || k === "shuffleSongs" || k === "shuffleOcarinas" || k === "shuffleLightArrows" ? true : numericOption(k) ? 0 : false;
const base = chosenSettings(k => k === "shuffleMagic" ? undefined : read(k), false);
const on = chosenSettings(read, false);
assert.equal(on.rando_magic, 1, "Magic must be selectable with Quest Rewards");
assert.equal(base.rando_magic, 0);
assert.equal(cutSettings().rando_magic, 0);
assert.equal(chosenSettings(k => k === "shuffleQuests" ? false : read(k), false).rando_magic, 0);
const code = encodeOptions(on);
assert.equal(code[0], "P");
const mixed = chosenSettings(k => k === "shuffleOcarinas" ? false : read(k), false);
assert.equal(encodeOptions(mixed)[0], "Q");
assert.deepEqual(savedSettings(NEW_PLACEMENT, false, encodeOptions(mixed)), mixed);
assert.equal(validOptions(code.slice(0,33) + "0" + code.slice(34)), false);
assert.equal(validOptions(code.slice(0,-1) + "0"), false);
assert.deepEqual(savedSettings(NEW_PLACEMENT, false, code), on);
assert.equal(savedSettings(NEW_PLACEMENT, false, encodeOptions(base)).rando_magic, 0);
assert.equal(giftsFor(base).filter(g => g.key.startsWith("fairy_")).length, 0);
assert.equal(giftsFor(on).filter(g => g.key.startsWith("fairy_")).length, 6);
console.log("PASS Magic defaults, codes and fountain list");

for (const songs of [3, 0]) {
  const settings = { ...cutSettings(), rando_magic: 1, rando_songs: songs, rando_ocarinas: Number(!!songs) };
  const {made, out} = observe69(7400916, settings);
  const fountains = giftsFor(settings).filter(g => g.key.startsWith("fairy_"));
  for (const g of fountains) assert.ok(made.place.gifts.has(giftHash(g.key)), g.key);
  const meter = "Item_FairyBless_MPDouble";
  const {gives, skullDrops, heartDrops, potDrops} = out.decisions!;
  assert.equal([...gives, ...skullDrops, ...heartDrops, ...potDrops].filter(([,i]) => i === meter).length, 2);
  const spirit = made.needs.get("9222e742b73d3d2c");
  assert.ok(spirit && waysOf(spirit).some(w => w.has("Item_GlassTruth")));
  for (const [id, rule] of made.needs) if (rule) for (const w of waysOf(rule)) {
    if (w.has("Item_GlassTruth")) assert.ok(w.has(meter), id + " Lens without Magic");
  }
  assert.ok(out.lessonSafe?.length, "missing safe items with songs " + songs);
  for (const g of giftsFor(settings).filter(g => g.key.startsWith("fairy_"))) {
    assert.equal(made.place.lessonOnly.get(giftHash(g.key))?.[1].size, 0, g.key + " can teach a song");
  }
}
console.log("PASS six fountains, two upgrades and Lens rules with both song modes");

const { songPlan, songPatches, lessonRoutes, lessonId } = await import("../../mod/src/songs.ts");
const { pipelineSeed } = await import("../../mod/src/pipe.ts");
const { withVariants, readVariantText } = await import("../../mod/src/rulefiles.ts");
const file = (path: string) => readFileSync(new URL("../../mod/" + path, import.meta.url), "utf8");
const data = {
  world: JSON.parse(file("test/local/world.json")), tables: JSON.parse(file("data/tables.json")),
  rules: withVariants(65, JSON.parse(file("data/rules65.json")), path => JSON.parse(readVariantText(file, path))),
  placement: 65,
};
for (const free of [false, true]) for (const songs of [3, 0]) {
  const settings = { ...cutSettings(NEW_PLACEMENT, free), rando_magic: 1, rando_songs: songs, rando_ocarinas: Number(!!songs) };
  const result = pipelineSeed({seed: 7400916, settings, placement: NEW_PLACEMENT}, data);
  assert.ok(!("slow" in result));
  const fountains = result.gifts.filter(([key]) => key.startsWith("fairy_"));
  assert.equal(fountains.length, 6);
  assert.ok(result.lessonSafe);
  const events = songPlan(new Map(result.gives), songs ? result.lessonSafe : null, free, false, result.lessonSafe);
  const patches = songPatches(events).filter(p => p.target.includes("Dm_FairyFountain_"));
  assert.equal(patches.length, 6, "missing direct fountain handovers");
  assert.equal(!!events.song_zelda, !!songs);
  for (const [key, prize] of fountains) {
    assert.equal(events[key], prize);
    assert.match(lessonId(key), /^Fairy[A-Za-z]+$/);
    assert.equal(!!events["mark_" + key], free);
  }
  for (const patch of patches) {
    assert.ok("flow" in patch);
    assert.equal(patch.flow.length, 2);
    const check = patch.flow.find(o => o.set.GameDataName);
    assert.ok(check && String(check.set.GameDataName).startsWith("IsGet.") === !free);
    assert.ok(patch.flow.some(o => o.set.ActorName));
  }
  if (free) {
    const only = songPlan(new Map(result.gives), null, true, false, []);
    const marks = await lessonRoutes(only, result.giftIds ?? [], async () => { throw Error("unexpected reroute"); });
    assert.equal(marks.ids.length, 6);
    assert.equal(marks.routes.length, 0);
  }
  if (!free) for (const [,item] of fountains) assert.ok(result.lessonSafe.includes(item), item);
}
console.log("PASS mod plans include all six fountains for both logic and song choices");

// The fill snapshot precedes the shop swap. The hero proof must use the
// final check, where one meter is available without any inventory.
for (const seed of [7400916, 7401866]) {
  const settings = chosenSettings(k => k === "preset" ? 3 : undefined, false);
  const {made, prep, out, sweep} = observe69(seed, { ...settings, rando_magic: 1 });
  assert.ok(sweep && prep.args.required);
  const d = out.decisions!;
  const final = [...d.gives, ...d.skullDrops, ...d.heartDrops, ...d.potDrops]
    .filter(([,item]) => item === "Item_FairyBless_MPDouble").map(([id]) => id);
  const shelf = sweep.ids.find((id, i) => made.place.shelves.has(id) &&
    sweep.world.vocab.names[sweep.list[i].item] === "Item_FairyBless_MPDouble");
  assert.ok(shelf && !final.includes(shelf) && !prep.args.required.has(shelf));
  assert.equal(final.length, 2);
  const free = final.find(id => waysOf(made.needs.get(id)!).some(w => !w.size));
  assert.ok(free);
  for (const id of final) if (id !== free) assert.ok(!prep.args.required.has(id));
}
console.log("PASS hero hints use the final meter locations");
