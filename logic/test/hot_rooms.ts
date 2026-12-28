// @way2-check suite=rules needs=data seconds=15 why="a check in or past a room the game marks hot asks the Goron Tunic, and one past red ice a bottle, wherever its dungeon's rows leave the word out"
// The tables have no word for heat or red ice. The Fire Temple's and the crater's checks ask the tunic by their area, the
// castle's by all they ask; the Training Ground's did not: its rooms 4 and 6 are marked hot (DungeonParam, ScorchingRoom),
// room 5 lies between them and room 9 behind. In the castle's Water Trial red ice, which only Blue Fire from a bottle
// melts, closes the way to room 6 and, by the switch under it, to room 7: a bottle lying in there was behind itself.
// The maze (room 8) is nine closed parts behind nine locked doors (the walkable floor's file, cut at the doors). Its
// part to the right, x 4 to 28 and z -62 to -42, opens to room 6 without a key and to the rest by a locked door alone:
// a rule that names no key comes through the heat. Its last chest is behind all nine keys, and with the four the
// shuffle leaves where they are, two of them lie in rooms 4 and 9 (at home: four, in 4, 5, 9 and that part).
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { ruleLine } from "../../hints/src/tracker.ts";
import { Consts } from "../../hints/src/consts.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const TUNIC = "Obj_Armor_Goron", BOTTLE = "Item_Bottle";
const MAZE = 8, LAST = "1af01d8f10ce451a";
const ROOMS: Record<string, [number[], string, string]> = { GerudoTrainingGround: [[4, 5, 6, 9], TUNIC, "GT"], InsideGanonCastle: [[6, 7], BOTTLE, "BO"] };
const at = new Map<string, [string, number]>(), right = new Set<string>();
for (const f of raw.world as any[]) for (const x of f.actors) {
  const folder = f.rel.split("/")[1], room = (x.d ?? []).find(([p]: any[]) => p === "DefaultDungeonRoomIndex")?.[2];
  if (x.h && ROOMS[folder] && room !== undefined) at.set(x.h, [folder, room]);
  if (folder === "GerudoTrainingGround" && room === MAZE && x.t[0] > 4 && x.t[2] < -42) right.add(x.h);
}
assert.equal(right.size, 3, "the chests of the maze's right part");
const problems = new Set<string>(), seen: Record<string, number> = {};
for (const g of [1, 2, 3, 4]) for (const pots of [0, 1]) for (const more of [{}, { rando_master_sword: 0, rando_open_door: 0 }, { rando_entrances: 4 }, { rando_entrances: 4, rando_keys: 0 }]) {
  const who = `preset ${g}${pots ? ", pots" : ""}${JSON.stringify(more)}`;
  const run = observe69(1, { ...presetSettings(g, false), ...(pots ? { rando_pots: 1 } : {}), ...more } as any) as any, C = new Consts(run.raw);
  const prog = new Set(run.made.progression.a);
  assert.ok(prog.has(TUNIC) && prog.has(BOTTLE), who + ": the tunic and the bottle take part");
  const rows = new Map(Object.values(run.tr.rows).flat() as any[]);
  // (every check with a rule, also one that keeps its own item, as a small key's chest with the keys at home; the
  //  Tracker has a row for those that take part)
  for (const h of run.made.needs.keys()) {
    const [folder, room] = at.get(h) ?? [];
    if (!folder) continue;
    const [rooms, item, code] = ROOMS[folder], ways = waysOf(run.made.needs.get(h)) as any[], rule = rows.get(h);
    if (!rooms.includes(room!) && !right.has(h) && h !== LAST) continue;
    seen[folder] = (seen[folder] ?? 0) + 1;
    if (!ways.every((w) => w.has(item))) problems.add(`${who}: ${folder}, room ${room}: ${h} does not ask ${item}`);
    if (rule && !ruleLine(C, rule).split("/").every((w) => w.split(",").includes(code))) problems.add(`${who}: the Tracker's line of ${h} does not ask ${item}`);
  }
}
assert.deepEqual([...problems].slice(0, 20), [], problems.size + " problems");
assert.deepEqual(seen, { GerudoTrainingGround: 224, InsideGanonCastle: 48 });
console.log("hot_rooms: ok", JSON.stringify(seen));
