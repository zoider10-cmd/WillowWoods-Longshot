// @way2-check suite=rules needs=data seconds=15 why="bug 733: songs not shuffled and the Door Open, a boss fought in a room past the Song of Time's blocks, and the frogs' ocarina game, wait for the three stones"
// The Song of Time is then taught at the moat, after the three stones. The rules asked them of a check whose own table row
// names the song: not of a boss moved into the Forest or the Fire Temple's room, and not of the frogs' game, whose six songs
// are in no row.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { observe69 } from "./observe69.ts";
import { readPastedSeedId, presetSettings } from "../../mod/src/fixed.ts";
import { giftId, judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const HEART: Record<string, string> = { WaterTemple: "Water Temple Morpha Heart", SpiritTemple: "Spirit Temple Twinrova Heart", ShadowTemple: "Shadow Temple Bongo Bongo Heart" };
const idOf = (name: string) => BigInt(Object.entries((raw as any).dungeon.by_actor).find(([, e]: any) => e.names?.length === 1 && e.names[0] === name)![0]).toString(16).padStart(16, "0");
const problems = new Set<string>(); let bosses = 0, frogs = 0;
const base = { rando_songs: 0, rando_open_door: 1, rando_entrances: 2, rando_adult_doors: 3, rando_boss_shuffle: 1, rando_frog_checks: 1 };
for (let s = 1; s <= 24; s++) {
  const run = observe69(s, { ...presetSettings(3, false), ...base } as any) as any, need = run.made.needs;
  const asks = (h: string, what: string) => { for (const w of waysOf(need.get(h)) as any[]) if (!w.has("Item_BombBag_Small") || !w.has("Item_Boomerang")) problems.add(`seed ${s}: ${what}: ${w.a.join(" + ")}`); };
  // (the three stones' own fights: bombs for King Dodongo, the Boomerang for Barinade, wherever their dungeons lie)
  for (const [room, boss] of (run.out.files["boss_doors.txt"] ?? "").split("\n").map((l: string) => l.split("|"))) {
    if (!["ForestTemple", "FireTemple"].includes(room) || !HEART[boss] || need.get(idOf(HEART[boss])) == null) continue;
    bosses++;
    asks(idOf(HEART[boss]), `${boss}'s boss in the ${room}'s room`);
  }
  if (need.get(giftId("frogs_game")) != null) { frogs++; asks(giftId("frogs_game"), "the frogs' ocarina game"); }
}
assert.deepEqual([...problems].slice(0, 8), [], problems.size + " problems");
assert.ok(bosses >= 6 && frogs >= 6, JSON.stringify({ bosses, frogs }));
// (Seed IDs of the hunt for odd settings, which nobody could finish as placement 82 made them. A new placement makes other
//  seeds of them, with the same menus; the arrangements as they were: bad_arrangements.ts)
for (const id of ["WW88-52-0R1001112111111111111111311111111011120010", "WW88-75-0R1001113111111111111111311111111011120010",
  "WW88-115-0Z100111211111111111111131111111101112001000100001", "WW88-720281-0ZN00000120101010011110001111111110110201011520350110010011100001"]) {
  const b = readPastedSeedId(id) as any;
  assert.ok(b.ok, id);
  const { seedInput } = huntOne(b.seed, b.settings);
  assert.ok(seedInput, id + " is made");
  assert.ok(judge(raw, seedInput, { families: false }).possible, id + " can be finished");
}
console.log("time_late_rooms: ok", JSON.stringify({ bosses, frogs }));
