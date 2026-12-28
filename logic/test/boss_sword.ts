// @way2-check suite=rules needs=data seconds=14 why="bug 894: with the Master Sword shuffled every temple boss and what waits for him asks for it, also with the Door of Time Closed or Hearts Off, in the maker's rules and the second judge's"
// Whether a temple's boss can be killed without it nobody has seen: the strict side, which every preset is on already.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { giftId, judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const MASTER = "Weapon_Sword_Master", PEDESTAL = giftId("master_sword");
const heart = (name: string) => BigInt(Object.entries((raw as any).dungeon.by_actor).find(([, e]: any) => e.names?.length === 1 && e.names[0] === name)![0]).toString(16).padStart(16, "0");
const HEARTS = ["Forest Temple Phantom Ganon Heart", "Fire Temple Volvagia Heart", "Water Temple Morpha Heart", "Shadow Temple Bongo Bongo Heart", "Spirit Temple Twinrova Heart"].map(heart);
const AFTER = [...["song_prelude", "song_nocturne", "light_arrows"].map(giftId), "ec3f782c547551a1", "b588e3f93990af69"];   // (after Phantom Ganon, three temples, two temples, Morpha; Kakariko's)
const ENDINGS = ["reward_forest", "reward_fire", "reward_water", "reward_shadow", "reward_spirit"].map(giftId);
const make = (g: number, seed: number, more: object) => observe69(seed, { ...presetSettings(g, false), rando_master_sword: 1, rando_entrances: 0, rando_boss_shuffle: 0, ...more } as any) as any;
const rule = (run: any, h: string) => { const n = run.made.needs.get(h); if (n != null) return n; const k = run.made.place.joined.get(h); return k === "skulltula" ? run.made.skullAsks(h) : k !== undefined ? run.made.heartAsks(h) : null; };
const asks = (r: any): boolean => (waysOf(r) as any[]).every((w) => w.has(MASTER));
const problems: string[] = [], seen = { bosses: 0, hearts: 0, unsworn: 0, judge: 0, fights: 0 };
for (const g of [1, 2, 3, 4]) {
  for (const more of [{}, { rando_open_door: 0 }, { rando_open_door: 1 }, { rando_heart_pieces: 0 }, { rando_open_door: 0, rando_heart_pieces: 0 }, { rando_open_door: 0, rando_boss_shuffle: 1 }, { rando_heart_pieces: 0, rando_boss_shuffle: 1 },
    { rando_open_door: 0, rando_dungeon_rewards: 1 }, { rando_heart_pieces: 0, rando_dungeon_rewards: 1 }, { rando_open_door: 0, rando_open_forest: 0, rando_open_deku: 0 }, { rando_open_door: 0, rando_keys: 0 }]) {
    const run = make(g, g, more), who = `preset ${g} ${JSON.stringify(more)}`;
    for (const h of [...HEARTS, ...AFTER, ...ENDINGS]) { const r = rule(run, h); if (r == null) continue; seen.bosses++; if (!asks(r)) problems.push(`${who}: ${h} asks no Master Sword`); }
  }
  // What asks it in every way with Hearts On asks it with Hearts Off. (With the Door Closed the checks that ask it by being an adult's alone
  // drop it, and rightly: the three stones bring the Bomb Bag, one by one.)
  {
    const from = { rando_heart_pieces: 1 }, to = { rando_heart_pieces: 0 }, a = make(g, 5, from), b = make(g, 5, to);
    for (const h of new Set<string>([...a.made.needs.keys(), ...a.made.place.joined.keys()])) {
      const x = rule(a, h), y = rule(b, h);
      if (x == null || y == null || h === PEDESTAL || !asks(x)) continue;
      seen.hearts++;
      if (!asks(y)) problems.push(`preset ${g}: ${h} (${(b.made.place.spots.get(h) ?? [])[0]}) asks the Master Sword with ${JSON.stringify(from)}, not with ${JSON.stringify(to)}`);
    }
  }
  const plain = make(g, 5, { rando_open_door: 0, rando_master_sword: 0 });   // (at its pedestal it is no item)
  for (const [h, n] of plain.made.needs) if (n != null) { seen.unsworn++; assert.ok(!(waysOf(n) as any[]).some((w) => w.has(MASTER)), h + " asks a sword that is no item"); }
}
// the second judge's five fights ask it whoever comes to them. (No seed a player can make sends a child to one: his room holds no temple's
// boss, and no temple but the Spirit Temple lies behind his door. Yet a child who came was asked for no sword at all.)
for (const [seed, more] of [[1, {}], [2, { rando_boss_shuffle: 1 }], [3, { rando_entrances: 4, rando_adult_doors: 3, rando_boss_shuffle: 1 }]] as [number, object][]) {
  const events = judge(raw, huntOne(seed, { ...presetSettings(3, false), rando_master_sword: 1, ...more } as any).seedInput).events as Map<string, any[][]>;
  for (const t of ["Forest", "Fire", "Water", "Shadow", "Spirit"]) for (const w of events.get(`@boss:${t}Temple`)!) {
    seen.fights++;
    if (!w.some((x) => x.w === "Master Sword")) problems.push(`the second judge, ${JSON.stringify(more)}: the boss of the ${t} Temple without it: ${w.map((x) => x.w ?? x.e).join(" + ")}`);
  }
}
// the second judge: no Master Sword in the seed, every other place opened by hand
for (const [g, more] of [[1, {}], [2, { rando_open_door: 0 }], [2, { rando_boss_shuffle: 1 }], [2, { rando_heart_pieces: 0 }], [3, { rando_open_door: 0, rando_heart_pieces: 0 }]] as [number, object][]) {
  const made = huntOne(3, { ...presetSettings(g, false), rando_master_sword: 1, rando_entrances: 0, rando_boss_shuffle: 0, ...more } as any).seedInput, clean = judge(raw, made).places;
  const shut = (gone: string[], h: string): boolean => {
    const bare = JSON.parse(JSON.stringify(made));
    for (const list of [bare.gives, bare.skullDrops, bare.heartDrops, bare.potDrops]) for (const row of list ?? []) if (gone.includes(row[1])) row[1] = "TBox_Rupee_Blue";
    return judge(raw, bare, { free: [...clean.values()].filter((p: any) => p.id !== h && !gone.includes(p.item)).map((p: any) => p.id) }).neverOpen.some((p: any) => p.id === h);
  };
  // (the lake's chest after Morpha is not asked of it: it does not know that the chest waits for him)
  for (const h of [...HEARTS, ...AFTER.filter((x) => x !== "ec3f782c547551a1")]) if (clean.has(h) && (clean.get(h) as any).plan !== false) {
    seen.judge++;
    if (!shut([MASTER], h)) problems.push(`the second judge, preset ${g} ${JSON.stringify(more)}: ${(clean.get(h) as any).name} without the Master Sword`);
    if (shut(["Item_Sword_Kokiri"], h) && !shut([MASTER], h)) problems.push("the second judge asks the wrong sword at " + h);
  }
}
if (problems.length) console.log(problems.length + " problems, the first:\n  " + problems.slice(0, 14).join("\n  "));
assert.equal(problems.length, 0, problems.length + " problems");
assert.ok(seen.bosses > 250 && seen.hearts > 100 && seen.unsworn > 1000 && seen.judge >= 20 && seen.fights >= 30, JSON.stringify(seen));
console.log("boss_sword: ok", JSON.stringify(seen));
