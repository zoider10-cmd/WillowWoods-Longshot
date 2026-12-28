// @way2-check suite=rules needs=data seconds=5 why="separate ocarinas: codes, stamps, rewards and Tracker rules"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { waysOf } from "../src/py.ts";
import { observe69 } from "./observe69.ts";
import { cutSettings, validOptions, savedSettings, encodeOptions, NEW_PLACEMENT } from "../../mod/src/fixed.ts";
import { giftHash } from "../../mod/src/gifts.ts";
const { songPlan } = await import("../../mod/src/songs.ts");
const { parityCounts, replay } = await import("./tracker_parity.ts");
for (const open of [0, 1]) for (const door of [0, 1, 2]) {
  const stamps = new Set<string>();
  for (const songs of [0, 3]) for (const instruments of [1, 0]) {
    if (!songs && door === 2) continue;
    const settings = {...cutSettings(), rando_open_door:door, rando_open_forest:open,
      rando_songs:songs, rando_ocarinas:instruments};
    const code = encodeOptions(settings);
    if (code.startsWith("Q")) for (const digit of ["0", "2"])
      assert.equal(validOptions(code.slice(0,-1) + digit), false, "Q must flip the instrument setting");
    const restored = savedSettings(NEW_PLACEMENT, false, code);
    assert.equal(restored.rando_songs, songs, "songs stayed independent");
    assert.equal(restored.rando_ocarinas, instruments, "instruments stayed independent");
    assert.equal(encodeOptions(restored),code);
    assert.equal(code.startsWith("Q"), !!songs !== !!instruments);
    const run = observe69(790041, settings);
    assert.ok(run.out.decisions);
    const route = (key: string) => waysOf(run.made.needs.get(giftHash(key))!);
    if (instruments) {
      if (open) assert.ok(route("fairy_ocarina").some(w => !w.size));
      assert.ok(route("darunia").every(w => w.has("Item_Ocarina_Fairy")), "playing Saria's song needs an instrument");
      if (!door) assert.ok(route("master_sword").every(w => w.has("Item_Ocarina_Fairy")), "closed pedestal needs an instrument with the fixed song");
    }
    // The Skull Kids' memory game is played on an ocarina and asks for no song: the shuffled one, or the one Saria gives
    // on the bridge (after the Deku Tree while the forest is closed).
    assert.ok(route("skull_kid_game").every(w => instruments ? w.has("Item_Ocarina_Fairy") : open || w.has("Item_Sword_Kokiri") && w.has("Item_Range_SlingShot")),
      `memory game ${open}/${door}/${songs}/${instruments}`);
    const gives = new Map(run.out.decisions.gives);
    for (const key of ["fairy_ocarina", "ocarina_time", "song_zelda", "song_time"]) {
      assert.equal(gives.has(giftHash(key)),key.startsWith("song_") ? !!songs : !!instruments, key+" "+code);
    }
    const events = songPlan(gives, songs ? [] : null, true, false, null, !!instruments);
    assert.equal(!!events.fairy_ocarina, !!instruments, "bridge event");
    assert.equal(!!events.ocarina_time, !!instruments, "moat instrument");
    assert.equal(!!events.song_time, !!songs, "moat lesson");
    assert.ok(!stamps.has(run.out.decisions.stamp));
    stamps.add(run.out.decisions.stamp);
    replay(790041,settings,NEW_PLACEMENT,run);
  }
}
const {unknown, errors, early, late} = parityCounts();
assert.equal(unknown.size + errors.size + early + late,0);
console.log("PASS separate ocarinas, codes, stamps, rewards and tracker");

// Compare independent settings against an explicit-song reference. The
// tracker and filler share rules, so parity alone cannot catch a missing gate.
const missing: string[] = [];
for (const open of [0,1]) for (const door of [0,1,2]) {
  const run = (songs: number, instruments: number) => observe69(791001, {
    ...cutSettings(), rando_open_forest: open, rando_open_door: door, rando_entrances: 0,
    rando_boss_shuffle: 0, rando_songs: songs, rando_ocarinas: instruments,
  }).made.needs;
  const ref = run(3,1), fixedInstrument = run(3,0);
  const bridge = waysOf(ref.get(giftHash("fairy_ocarina"))!);
  const melody = (w: {a: readonly string[]}) => w.a.some(i => i.startsWith("Item_Melody_"));
  for (const [id, rule] of fixedInstrument) if (rule && waysOf(rule).some(w =>
      melody(w) && !bridge.some(g => g.a.every(i => w.has(i)))))
    missing.push("bridge " + open + "/" + door + " " + id);
  if (door === 2) continue;
  const fixedSong = run(0,1);
  for (const [id, rule] of ref) {
    if (!rule || !waysOf(rule).every(melody) || !fixedSong.has(id)) continue;
    const r = fixedSong.get(id);
    if (!r || !waysOf(r).every(w => w.has("Item_Ocarina_Fairy"))) missing.push("instrument " + open + "/" + door + " " + id);
  }
}
// Saria's ocarina waits for the Deku Tree, whose way in asks for the Deku Shield too when it is shuffled and Mido stands there.
{
  const run = (instruments: number) => observe69(791001, { ...cutSettings(), rando_open_forest: 0, rando_open_door: 2, rando_entrances: 0,
    rando_boss_shuffle: 0, rando_songs: 3, rando_ocarinas: instruments, rando_open_deku: 0, rando_sword_shield: 1 }).made.needs;
  const bridge = waysOf(run(1).get(giftHash("fairy_ocarina"))!);
  assert.ok(bridge.every(w => w.has("TBox_Shield_Deku")), "the shield is asked for");
  const game = giftHash("skull_kid_game");
  for (const [id, rule] of run(0)) if (rule && waysOf(rule).some(w => (id === game || w.a.some(i => i.startsWith("Item_Melody_"))) &&
      !bridge.some(g => g.a.every(i => w.has(i))))) missing.push("shield " + id);
}
if (missing.length) console.error(missing.slice(0,5), missing.slice(-5));
assert.equal(missing.length, 0, "melody routes missing the instrument or bridge access");

// An instrument without shuffled lessons still uses the event handover.
// Sending a regular gift rule too could pay the player twice.
const { pipelineSeed } = await import("../../mod/src/pipe.ts");
const { withVariants, readVariantText } = await import("../../mod/src/rulefiles.ts");
const read = (name: string) => readFileSync(new URL("../../mod/" + name, import.meta.url), "utf8");
const result = pipelineSeed({ seed: 791001, settings: { ...cutSettings(), rando_songs: 0, rando_ocarinas: 1 },
  placement: NEW_PLACEMENT, chests: [], gifts: [] }, {
  world: JSON.parse(read("test/local/world.json")), tables: JSON.parse(read("data/tables.json")),
  rules: withVariants(65, JSON.parse(read("data/rules65.json")), p => JSON.parse(readVariantText(read, p))), placement: 65,
});
assert.ok(!("slow" in result));
assert.ok(!result.notes?.some(n => n.includes("no place for")));
for (const key of ["fairy_ocarina","ocarina_time"]) {
  assert.ok(result.gives?.some(([h]) => h === giftHash(key)));
  assert.ok(!result.gifts?.some(([k]) => k === key), "duplicate gift rule for " + key);
}
