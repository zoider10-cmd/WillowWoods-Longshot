// @way2-check suite=rules needs=data seconds=2 why="Magic: defaults, codes, six fountains, two upgrades and the Lens rules"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { chosenSettings, cutSettings, presetSettings, savedSettings, encodeOptions, validOptions, NEW_PLACEMENT, numericOption } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { giftsFor, giftHash } from "../../mod/src/gifts.ts";

// P and Q predate the Gerudo switch. Use the original guard choices to
// keep testing those formats, and verify the new R suffix separately.
const read = (k: string) => k === "gerudoGuards" || k === "castleGuards" || k === "shuffleMagic" || k === "shuffleQuests" || k === "shuffleSongs" || k === "shuffleOcarinas" || k === "shuffleLightArrows" ? true : numericOption(k) ? 0 : false;
const base = chosenSettings(k => k === "shuffleMagic" ? undefined : read(k), false);
const on = chosenSettings(read, false);
assert.equal(on.rando_magic, 1, "Magic must be selectable with Quest Rewards");
assert.equal(base.rando_magic, 0);
assert.equal(cutSettings().rando_magic, 0);
assert.equal(chosenSettings(k => k === "shuffleQuests" ? false : read(k), false).rando_magic, 0);
const code = encodeOptions(on);
assert.equal(code[0], "P");
const guarded = chosenSettings(k => k === "gerudoGuards" ? false : read(k), false);
assert.equal(encodeOptions(guarded)[0], "R");
assert.deepEqual(savedSettings(NEW_PLACEMENT, false, encodeOptions(guarded)), guarded);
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
  // (the whole rule: with a way out of the desert beside the Requiem this check's ways with the Lens are among those a
  //  rule of the Tracker's length has no room for; what is left of them is asked the same below)
  const whole = observe69(7400916, settings, undefined, undefined, undefined, 4000).made;
  const spirit = whole.needs.get("9222e742b73d3d2c");
  assert.ok(spirit && waysOf(spirit).some(w => w.has("Item_GlassTruth")));
  for (const needs of [made.needs, whole.needs]) for (const [id, rule] of needs) if (rule) for (const w of waysOf(rule)) {
    if (w.has("Item_GlassTruth")) assert.ok(w.has(meter), id + " Lens without Magic");
  }
  // (placement 81: a fountain may give anything, so none has a list of its own)
  assert.equal(made.place.lessonOnly.size, 0, "a fountain or lesson keeps a list with songs " + songs);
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
  const events = songPlan(new Map(result.gives), songs ? result.lessonSafe : null, true, false, result.lessonSafe);
  const patches = songPatches(events).filter(p => p.target.includes("Dm_FairyFountain_"));
  assert.equal(patches.length, 6, "missing direct fountain handovers");
  assert.equal(!!events.song_zelda, !!songs);
  for (const [key, prize] of fountains) {
    assert.equal(events[key], prize);
    assert.match(lessonId(key), /^Fairy[A-Za-z]+$/);
    assert.equal(events["mark_" + key]?.endsWith("." + lessonId(key)), true, key + " has no completion flag");
  }
  for (const patch of patches) {
    assert.ok("flow" in patch);
    assert.equal(patch.flow.length, 2);
    const check = patch.flow.find(o => o.set.GameDataName);
    assert.ok(check && !String(check.set.GameDataName).startsWith("IsGet."), "a fountain asks about its item");
    assert.ok(patch.flow.some(o => o.set.ActorName));
  }
  {
    const only = songPlan(new Map(result.gives), null, true, false, []);
    const marks = await lessonRoutes(only, result.giftIds ?? [], async () => { throw Error("unexpected reroute"); });
    assert.equal(marks.ids.length, 6);
    assert.equal(marks.routes.length, 0);
  }
}
console.log("PASS mod plans include all six fountains for both logic and song choices");

// Nothing moves after the fill (no meter is traded off a shelf, placement 81), so the hero proof reads the final spots.
for (const seed of [7400900, 7400904]) {
  const settings = presetSettings(3, false);
  const {prep, out, sweep} = observe69(seed, { ...settings, rando_magic: 1 });
  assert.ok(sweep && prep.args.required);
  const d = out.decisions!, meter = "Item_FairyBless_MPDouble";
  const final = [...d.gives, ...d.skullDrops, ...d.heartDrops, ...d.potDrops].filter(([,item]) => item === meter).map(([id]) => id);
  assert.equal(final.length, 2);
  const read = sweep.ids.filter((_id, i) => sweep.world.vocab.names[sweep.list[i].item] === meter);
  assert.deepEqual([...read].sort(), [...final].sort());
}
console.log("PASS hero hints use the final meter locations");
