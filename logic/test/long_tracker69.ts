// @way2-check suite=library needs=data why="checkLongRule, called by tracker_parity.ts (seed 96568's long route)"
// In seed 96568 the small key pushes the fifth valid route past 191 characters.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { cutSettings } from "../../mod/src/fixed.ts";
import { Consts } from "../../hints/src/consts.ts";
import { ruleLine } from "../../hints/src/tracker.ts";

export function checkLongRule() {
  const { made, raw, out } = observe69(96568, {
    ...cutSettings(69), rando_ammo_pickups: 2, rando_rupee_fill: 0, rando_infinite_ammo: 1,
    rando_hints: 1, rando_chest_size: 0, rando_keyrings: 1, rando_entrances: 3,
    rando_boss_shuffle: 1, rando_open_forest: 0, rando_scrubs: 1,
  });
  const id = "719b95b90a9d76fa";
  const C = new Consts(raw);
  const expected = ruleLine(C, made.needs.get(id)!);
  assert.ok(expected.length > C.num("CHECK_NEED"), "expected a long Training Ground rule");
  const row = out.files!["checks.txt"]!.split("\n").map(line => line.split("|")).find(fields => fields[6] === id);
  assert.deepEqual(row?.[5].split("/").sort(), expected.split("/").sort(), "tracker lost a Training Ground route");
}
