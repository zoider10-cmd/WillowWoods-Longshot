// @way2-check suite=rules needs=data seconds=12 why="bug 1161: with the dungeon keys in their own chests every way to a check of the Spirit Temple holds what the worst order of its five locks takes: no key spent early shuts it for good"
// The temple has five chain locks and five small keys, and young Link and the adult spend the same keys. The locks, each by
// the map file (its place) and what the rooms' floors and door frames put behind it:
//   LA (-33.6, 106, -55.3)  young Link's rooms -> the climb (room 6), and through its sun door the statue's room
//   LD (33.6, 104.8, -39.5) an adult's first rooms -> the first mirrors (17 to 19) and the statue's room
//   LC (-55.8, 132.1, 8.4)  the west side's end -> the Silver Gauntlets' hand
//   LB (18, 129.2, -39.5)   the statue's room -> the east side (20 to 26) and the Mirror Shield's hand
//   LE (29.3, 130, -17.5)   the Anubis' room -> the last rooms (27 and up), the Boss Key's chest and Twinrova
// Whoever has opened some of them and stands before the next has to find a key more than he spent, in every order. So:
// for every way of every check, with that way's items and no more, and for every set of open locks that leaves the check
// shut, the keys that way reaches there are more than the locks open. (More items only add keys. Which locks he stands
// at is not asked: the worst.) That a child cannot open LB is taken for granted here (bug 1162).
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const LA = 1, LD = 2, LC = 4, LB = 8, LE = 16, NAMES = ["LA", "LD", "LC", "LB", "LE"], SILVER = "Item_Gauntlet_Silver";
const EARLY = "4f26a195e1a40726", RIGHT = "3b5e6ea69d7d2458", HAND = "1e937e4a772e9fb3", SUN = "f19252eeb3665718", ARMOS = "a71e7700463b4bb5";
const KEYS = [EARLY, RIGHT, HAND, SUN, ARMOS], CLIMB = "14d5a5e50bd51ac7", GAUNTLETS = "228e7b7a60ba339b", MIRROR = "8af25d13333bf6dc";
const TWINROVA = "41811f125b1eedd5";
const heart = (name: string) => BigInt(Object.entries((raw as any).dungeon.by_actor).find(([, e]: any) => e.names?.length === 1 && e.names[0] === name)![0]).toString(16).padStart(16, "0");
const BOSS: Record<string, string> = { ForestTemple: "Forest Temple Phantom Ganon Heart", FireTemple: "Fire Temple Volvagia Heart", WaterTemple: "Water Temple Morpha Heart", ShadowTemple: "Shadow Temple Bongo Bongo Heart" };
type Part = "front" | "climb" | "hall" | "west" | "east" | "last";
const PAST: Record<Part, number> = { front: 0, climb: LA, hall: 0, west: LC, east: LB, last: LB | LE };
const part = new Map<string, Part>([[GAUNTLETS, "west"], [MIRROR, "east"]]), found = new Set<string>();   // (the two hands lie outdoors)
for (const f of raw.world as any[]) if (f.rel.split("/")[1] === "SpiritTemple") for (const x of f.actors) {
  const d = new Map((x.d ?? []).map(([p, , v]: any[]) => [p, v])), r = d.get("DefaultDungeonRoomIndex") as number | undefined;
  if (r === undefined) continue;
  part.set(x.h, r === 6 ? "climb" : r < 6 || (r >= 14 && r <= 16) ? "front" : r <= 10 || (r >= 17 && r <= 19) ? "hall" : r <= 13 ? "west" : r <= 26 ? "east" : "last");
  if (/^Obj_TBox_/.test(x.g) && d.get("Drop__DropActor") === "Item_Dungeon_SmallKey") found.add(x.h);
}
assert.deepEqual([...found].sort(), [...KEYS].sort(), "the five chests with a key");
const bits = (m: number) => NAMES.filter((_, i) => m >> i & 1).length, say = (m: number) => NAMES.filter((_, i) => m >> i & 1).join("+") || "none";
// (the sets of open locks that some order leaves: LC from the statue's room, LB from there by an adult, LE behind LB)
const STATES = [...Array(32).keys()].filter((m) => (!(m & LC) || m & (LA | LD)) && (!(m & LB) || m & LD) && (!(m & LE) || m & LB));
// A way with the Silver Gauntlets is an adult's: past the block, and by LD. One without them either of the two walks.
const inside = (p: Part, m: number, w: any, gauntlets: boolean): boolean => (m & PAST[p]) === PAST[p] &&
  (p === "front" || p === "climb" || !!(m & (gauntlets && !w.has(SILVER) ? LA | LD : LD)));
const began = performance.now();
const problems: string[] = [], seen = { ways: 0, looked: 0, pots: 0, moved: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4 }, { rando_boss_shuffle: 1 }, { rando_songs: 0 }, { rando_open_door: 1 }, { rando_magic: 1 },
  { rando_boss_keys: 0 }, { rando_boss_keys: 0, rando_boss_shuffle: 1 }, { rando_starting_age: 1 }, { rando_starting_age: 2 }, { rando_starting_age: 1, rando_open_door: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more, rando_keys: 0, rando_keyrings: 0 } as any) as any, need = run.made.needs, gauntlets = run.made.progression.has(SILVER);
  const rows = KEYS.map((k) => waysOf(need.get(k)) as any[]);
  // (a boss fought in Twinrova's room is had there; Twinrova's Heart is skipped when moved elsewhere)
  const rooms = new Map((run.out.files["boss_doors.txt"] ?? "").split("\n").map((l: string) => l.split("|") as [string, string])), own = rooms.get("SpiritTemple") ?? "SpiritTemple";
  const at = new Map(part);
  if (own !== "SpiritTemple") { at.delete(TWINROVA); at.set(heart(BOSS[own]), "last"); seen.moved++; }
  for (const [h, n] of need) {
    const p = at.get(h);
    if (p === undefined || p === "front" || n == null) continue;
    for (const w of waysOf(n) as any[]) {
      seen.ways++;
      if (run.made.place.ruleAs?.has(h)) seen.pots++;
      for (const m of STATES) {
        if (inside(p, m, w, gauntlets)) continue;
        seen.looked++;
        const keys = KEYS.filter((k, i) => rows[i].some((r) => w.sup(r) && inside(part.get(k)!, m, r, gauntlets)));
        if (keys.length <= bits(m)) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h} (${p}) after ${say(m)}: ${keys.length} keys (${keys.map((k) => k.slice(0, 4))}): ${w.a.join(", ")}`);
      }
    }
  }
}
const kinds = [...new Set(problems.map((x) => /: (\w{16} \(\w+\))/.exec(x)![1]))];
assert.deepEqual(problems.slice(0, 6).map((p) => p.slice(0, 400)), [], `${problems.length} problems at ${kinds.length} checks: ${kinds.join(", ")}`);
assert.ok(seen.ways > 900 && seen.pots > 100 && seen.looked > 8000 && seen.moved > 0, JSON.stringify(seen));
// The second judge: a key's own item taken out of the seed, every other place opened by hand, and what waits for that key
// stays shut. (The Mirror Shield is what the Armos' chest alone asks of the five; flames, the sun block's.)
const made = huntOne(1, { ...presetSettings(3, false), rando_keys: 0, rando_keyrings: 0 } as any).seedInput, clean = judge(raw, made);
const shut = (gone: string[], h: string) => {
  const seed = JSON.parse(JSON.stringify(made));
  for (const list of [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops]) for (const row of list ?? []) if (gone.includes(row[1])) row[1] = "TBox_Rupee_Blue";
  return judge(raw, seed, { free: [...clean.places.values()].filter((p: any) => p.id !== h && !gone.includes(p.item)).map((p: any) => p.id) }).neverOpen.some((p: any) => p.id === h);
};
const EAST = ["c2d8d982a99411ce", "7ee3170a9e18d404", MIRROR, ARMOS], LAST = ["e1d25a9ccd2acdfe", "bfe8a21e1a060a3a", TWINROVA];
for (const h of [CLIMB, GAUNTLETS, ...LAST]) assert.ok(shut(["Item_Shield_Mirror"], h), "the second judge opens it without the last key of the east side: " + h);
for (const h of [CLIMB, GAUNTLETS, ...LAST, ...EAST]) assert.ok(shut(["Item_Melody_ZeldaLullaby"], h), "the second judge opens it without the key in the statue's hand: " + h);
for (const h of EAST.filter((x) => x !== ARMOS)) assert.ok(!shut(["Item_Shield_Mirror"], h), "and that key is not asked before its own room: " + h);
console.log("spirit_door_orders: ok", JSON.stringify(seen), `${((performance.now() - began) / 1000).toFixed(1)} s`);
