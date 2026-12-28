// @way2-check suite=rules needs=data seconds=9 why="bugs 748 and 905: wherever the dungeon keys go, or with them in their own chests, the Spirit Temple's last places ask what its fifth key takes: young Link's early chest and the statue's hand (the worst order of play; that Link reaches the fifth lock is inferred: strict on purpose)"
// The temple has five locks. Two of its keys stay in their chests wherever the others go: one in the statue's hand (Zelda's
// Lullaby), one in young Link's first rooms (bombs, the Boomerang or the Slingshot). Who spends the others first on locks he
// need not open wants all five for the Boss Key's chest, the topmost chest, Twinrova and the Silver Gauntlets.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const EARLY = "4f26a195e1a40726", LAST = ["e1d25a9ccd2acdfe", "bfe8a21e1a060a3a", "41811f125b1eedd5", "228e7b7a60ba339b"], SONG = ["Item_Melody_ZeldaLullaby", "Item_Ocarina_Fairy"];
const heart = (name: string) => BigInt(Object.entries((raw as any).dungeon.by_actor).find(([, e]: any) => e.names?.length === 1 && e.names[0] === name)![0]).toString(16).padStart(16, "0");
const BOSS: Record<string, string> = { ForestTemple: "Forest Temple Phantom Ganon Heart", FireTemple: "Fire Temple Volvagia Heart", WaterTemple: "Water Temple Morpha Heart", ShadowTemple: "Shadow Temple Bongo Bongo Heart" };
// With the keys in their own chests (hunt 25, 1 and 2) an adult alone can open the three locks of the east side first, by the road
// up, and the Silver Gauntlets' chest lies past the west side's: all five keys then, so what each key's chest asks. And one key alone,
// 3b5e6ea6, lies before an adult's first lock: young Link can spend it, and all past that lock then waits for 4f26a195.
const SILVER = "228e7b7a60ba339b", MIRROR = "8af25d13333bf6dc", KEYS: string[] = [], PAST: string[] = [MIRROR];
for (const f of (raw as any).world) if (f.rel.split("/")[1] === "SpiritTemple") for (const x of f.actors) {
  const d = new Map((x.d ?? []).map(([p, , v]: any[]) => [p, v])), room = d.get("DefaultDungeonRoomIndex") as number;
  if (/^Obj_TBox_/.test(x.g) && d.get("Drop__DropActor") === "Item_Dungeon_SmallKey") KEYS.push(x.h);
  // (a box with nothing in it is scenery: 0c289066)
  if ((/^Obj_TBox_/.test(x.g) ? d.get("Drop__DropActor") : x.g === "Enemy_Skulltula_Gold") && room >= 7 && (room < 14 || room > 16)) PAST.push(x.h);
}
assert.ok(KEYS.length === 5 && KEYS.includes(EARLY) && PAST.length >= 13, JSON.stringify([KEYS, PAST]));
const problems: string[] = [], seen = { ways: 0, moved: 0, pots: 0, home: 0, past: 0 };
// (bug 905: with the keys in their own chests the two are where they were, the other three as well, and the locks no fewer)
for (const keys of [2, 0]) for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4 }, { rando_boss_shuffle: 1 }, { rando_songs: 0 }, { rando_open_door: 1 }]) {
  const run = observe69(g, { ...presetSettings(g, false), ...more, rando_keys: keys } as any) as any, need = run.made.needs, prog = run.made.progression, who = `preset ${g} ${JSON.stringify(more)} keys ${keys}`;
  const early = waysOf(need.get(EARLY)) as any[], song = SONG.filter((i) => prog.has(i)), rooms = new Map((run.out.files["boss_doors.txt"] ?? "").split("\n").map((l: string) => l.split("|") as [string, string]));
  const ask = (h: string, name: string, count: "ways" | "moved" | "pots") => {
    if (need.get(h) == null) return;
    for (const w of waysOf(need.get(h)) as any[]) {
      seen[count]++;
      if (!song.every((i) => w.has(i)) || !early.some((e) => w.sup(e))) problems.push(`${who}: ${name}: ${w.a.join(" + ")}`);
    }
  };
  const own = rooms.get("SpiritTemple") ?? "SpiritTemple";
  for (const h of LAST) if (h !== "41811f125b1eedd5" || own === "SpiritTemple") ask(h, h, "ways");
  if (BOSS[own]) ask(heart(BOSS[own]), own + "'s boss in Twinrova's room", "moved");
  if (keys === 0) for (const h of new Set([SILVER, ...PAST])) for (const w of need.get(h) == null ? [] : waysOf(need.get(h)) as any[]) for (const k of h === SILVER ? KEYS : [EARLY]) {
    seen[h === SILVER ? "home" : "past"]++;
    if (!(waysOf(need.get(k)) as any[]).some((x) => w.sup(x))) problems.push(`${who}: ${h} without what the key's chest ${k} asks: ${w.a.join(" + ")}`);
  }
  for (const [pot, src] of run.made.place.ruleAs ?? []) if (LAST.includes(String(src))) ask(pot, "pot " + pot, "pots");
}
assert.deepEqual(problems.slice(0, 8).map((p) => p.slice(0, 400)), [], problems.length + " problems");
assert.ok(seen.home >= 120 && seen.past >= 250 && seen.ways >= 180 && seen.pots >= 40, JSON.stringify(seen));
// What Link starts with is asked nowhere: an ocarina of the start (every seed of these settings failed to be made for it).
for (const start of ["KS,BB,HS,FO", "FO"]) {
  const run = observe69(1, { ...presetSettings(4, false), rando_keys: 2, rando_songs: 3, rando_quests: 0, rando_shops: 0, rando_ocarinas: 1, rando_start_items: start } as any) as any;
  const asked = LAST.filter((h) => run.made.needs.get(h) != null);
  assert.ok(asked.length >= 3, "the temple's last places are checks");
  for (const h of asked) for (const w of waysOf(run.made.needs.get(h)) as any[]) assert.ok(!w.has("Item_Ocarina_Fairy"), `started with ${start}: ${h} still asks the ocarina`);
}
// the second judge: without the two arms of young Link's first rooms, every other place opened by hand, the four stay shut
for (const keys of [2, 0]) {
  const made = huntOne(1, { ...presetSettings(3, false), rando_keys: keys }).seedInput, arms = ["Item_Boomerang", "Item_Range_SlingShot", "Item_BulletBag_Medium", "Item_BulletBag_Large"];
  const shut = (gone: string[], h: string) => {
    const seed = JSON.parse(JSON.stringify(made)), clean = judge(raw, made);
    for (const list of [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops]) for (const row of list ?? []) if (gone.includes(row[1])) row[1] = "TBox_Rupee_Blue";
    return judge(raw, seed, { free: [...clean.places.values()].filter((p: any) => p.id !== h && !gone.includes(p.item)).map((p: any) => p.id) }).neverOpen.some((p: any) => p.id === h);
  };
  for (const h of LAST) {
    assert.ok(shut(arms, h), `the second judge opens it with four of the five keys (keys ${keys}): ` + h);
    assert.ok(!shut(["Item_GlassTruth"], h), "and what it does not ask it is had without: " + h);
  }
  // (the Mirror Shield is what the chest a71e7700 alone asks of the five)
  if (keys === 0) {
    assert.ok(shut(["Item_Shield_Mirror"], SILVER), "the second judge opens the Silver Gauntlets' chest without the east side's last key");
    for (const h of PAST) assert.ok(shut(arms, h), "the second judge opens what lies past an adult's first lock without young Link's key: " + h);
  } else for (const h of PAST.filter((x) => !LAST.includes(x))) assert.ok(!shut(arms, h), "with the keys anywhere it is not asked: " + h);
}
console.log("spirit_fifth_key: ok", JSON.stringify(seen));
