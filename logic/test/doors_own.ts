// @way2-check suite=rules needs=data seconds=4 why="what reaching a dungeon's DOOR takes is asked of whatever is behind that door, what its ROOMS take of the dungeon wherever it is; the Spirit Temple's hand chests are the temple's checks"
// A second judge that shares no rule code with the seed maker (tools/second_solver.mjs) found seeds that cannot be
// finished, each for a need asked on the wrong side of a dungeon's door, or not at all. One part a finding:
// 1. The Spirit Temple's two hand chests (the Silver Gauntlets', the Mirror Shield's) lie in the Desert Colossus's
//    map and are reached from inside the temple, past its locked doors: the dungeon's table rules them and marks
//    both as keyed (they are not in the keyless list). They were ruled by the Colossus's old stand-in and asked no
//    Spirit small key: Standard seed 46 had a Spirit small key in the Mirror Shield Chest.
// 2. What reaching a DOOR takes is asked of whatever is behind that door, and of the dungeon's own checks only while
//    it is behind its own door.
//    The Ice Cavern's: by the overworld table an adult stands at Zora's Fountain only with the Bomb Bag or a Scale
//    (every way of "ZF Iceberg Freestanding PoH", the check at the door). The door's old stand-in asked neither:
//    Standard 261 had the Bomb Bag in Zora's Domain's chest and the Silver Scale in the Cavern.
// 3. The Fire Temple's: the door stands across the crater's broken bridge from Goron City's side: the Hookshot (or
//    the Longshot), the Hover Boots, or the Bolero of Fire's warp to its side. NOT from the tables (no check of the
//    overworld table stands at that door) and not seen in this game: the original's layout, strict until seen. It
//    was asked of nothing: the second judge's Everything 169.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { withVariants } from "../../mod/src/rulefiles.ts";
import { waysOf } from "../src/py.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL("../../mod/" + p, import.meta.url), "utf8"));
const rules65 = read("data/rules65.json"), tables = read("data/tables.json");
type Way = Record<string, number>;
type Entry = { names: string[]; folder: string; ways: Way[]; age_ways?: Record<string, Way[] | null> | null };
const hex = (d: string) => BigInt(d).toString(16).padStart(16, "0");
const tableOf = (settings: any): Record<string, Entry> => settings.rando_master_sword && rules65.dungeon.ms_by_actor ? rules65.dungeon.ms_by_actor : rules65.dungeon.by_actor;
const seen = { hands: 0, handKeys: 0, handRings: 0, iceOwn: 0, iceBehind: 0, iceAway: 0, fireOwn: 0, fireBehind: 0, fireAway: 0, iceAwayFree: 0, fireAwayFree: 0, handsMoved: 0 };
const hands: string[] = [], doors: string[] = [];
const overworld = withVariants(65, read("data/rules65.json"), read).overworld.variants;
/** every check of the seed that lies in `area`, with its finished rule (door_hook.ts has the same list) */
function checksIn(run: any, area: string): [string, any[]][] {
  const P = run.made.place, needs = run.made.needs, out: [string, any[]][] = [];
  const add = (h: string, rule: unknown) => { if (rule != null) out.push([h, waysOf(rule as never) as any[]]); };
  for (const [h, s] of P.spots) if (s[0] === area) add(h, needs.get(h));
  for (const [h, s] of run.w.skulls) if (s[0] === area && !P.spots.has(h)) add(h, needs.get(h) ?? run.made.skullAsks(h, s[0]));
  for (const [h, s] of run.w.pieces) if (s[0] === area && !P.spots.has(h)) add(h, needs.get(h) ?? run.made.heartAsks(h));
  return out;
}
/** one door's ask in three runs' worth of places: the dungeon at home, what is behind the door, the dungeon away */
function doorAsk(door: string, what: string, holds: (w: any) => boolean, runs: [string, any, number][], count: { own: number; behind: number; away: number; awayFree?: number },
                 words: string[] = [], carried: ((w: any) => boolean) | null = null) {
  for (const [name, settings, seed] of runs) {
    const run = observe69(seed, settings) as any, P = run.made.place;
    const behind = ([...P.doorOf] as [string, string][]).find(([, at]) => at === door)?.[0] ?? (P.doorOf.has(door) ? null : door);
    if (behind === null) continue;
    const list = checksIn(run, behind);
    if (behind === door) count.own += list.length; else count.behind += list.length;
    for (const [h, ways] of list) {
      const loose = ways.filter(w => !holds(w));
      if (loose.length) doors.push(`${name} ${seed}: ${h} in ${behind}, behind ${door === behind ? "its own door" : door + "'s door"}: ${loose.length} of ${ways.length} ways ask none of ${what}: ${loose[0].a.join(", ")}`);
    }
    if (!P.doorOf.has(door)) continue;
    // The dungeon is elsewhere: it does not carry its old door's ask. Seen at the checks whose own table has a way
    // naming none of the ask's words, behind a door whose own rule has a way without them: such a check keeps a
    // way without them. (The Ice Cavern's half; the Fire Temple's is above.)
    const away = checksIn(run, door);
    count.away += away.length;
    // (the Fire Temple is the other way round, strict until seen: the temple has a Hookshot lift
    //  inside it, tied to no room or check, so its own checks ask the Hookshot wherever the temple stands)
    if (carried !== null) {
      for (const [h, ways] of away) {
        if (run.w.bosses.has(h)) continue;
        count.awayFree = (count.awayFree ?? 0) + 1;
        if (!ways.every(carried)) doors.push(`${name} ${seed}: ${h}, ${door} behind ${P.doorOf.get(door)}'s door: a way asks no Hookshot: strict until the temple's lift is seen`);
      }
      continue;
    }
    const at = P.doorOf.get(door) as string, access = P.doorAccess.get(at);
    if (access == null || !(waysOf(access) as any[]).some(w => !holds(w))) continue;
    const table = new Map<string, Entry>(Object.entries(tableOf(settings)).map(([d, e]) => [hex(d), e]));
    for (const [h, ways] of away) {
      const e = table.get(h);
      if (!e || !e.ways.some(w => !words.some(x => w[x] >= 1))) continue;
      if (run.w.bosses.has(h)) continue;   // (a boss's heart lies in the room the boss is fought in: with bosses shuffled, another dungeon's)
      count.awayFree = (count.awayFree ?? 0) + 1;
      if (ways.every(holds)) doors.push(`${name} ${seed}: ${e.names[0]} (${h}), ${door} behind ${at}'s door: every way asks one of ${what}, its old door's ask, though its table has a way without and so has the door it is behind`);
    }
  }
}

// 1. the Spirit Temple's hand chests
{
  const HANDS = ["Spirit Temple Silver Gauntlets Chest", "Spirit Temple Mirror Shield Chest"];
  const keyless = new Set<string>((tables.rules.keyless.keyless as (string | number)[]).map(String));
  for (const [name, settings, seed] of [["Standard", presetSettings(2, false), 46], ["Standard", presetSettings(2, false), 1],
    ["Beginner", presetSettings(1, false), 1], ["Everything", presetSettings(3, false), 1], ["Everything", presetSettings(3, false), 161],
    ["Default", presetSettings(4, false), 1]] as const) {
    const run = observe69(seed, settings) as any;
    const prog = run.made.progression, BB = run.raw.BB as string, items = new Map<string, string>(run.raw.DUNGEON_AP_ITEMS);
    const keys = (prog.a as string[]).filter(i => i.startsWith("Item_Dungeon_SmallKey@SpiritTemple#"));
    for (const [d, e] of Object.entries(tableOf(settings))) {
      if (!HANDS.includes(e.names[0])) continue;
      assert.equal(e.folder, "DesertColossus", "the table files the hand chests under the Colossus");
      assert.ok(!keyless.has(d), e.names[0] + " is not in the keyless list: behind a locked door");
      const h = hex(d), rule = run.made.needs.get(h);
      assert.ok(rule != null, `${name} ${seed}: ${e.names[0]} is a check with a rule`);
      seen.hands++;
      const ways = waysOf(rule) as any[];
      // (every one of the table's ways, at any age, asks the Bomb Bag: the dungeon's own word, where it is shuffled)
      const all = Object.values(e.age_ways ?? {}).flatMap(ws => ws ?? []);
      assert.ok(all.length && all.every(w => w["Bomb Bag"] >= 1), "the table's ways for the hand chests all name the Bomb Bag");
      if (prog.has(BB) && ways.some(w => !w.has(BB))) hands.push(`${name} ${seed}: ${e.names[0]} (${h}): a finished way asks no Bomb Bag, which every way of the dungeon's table asks`);
      // ... and holds one of them whole, in the items the seed shuffles
      const whole = all.map(w => Object.entries(w).map(([n, l]) => items.get(`${n}|${l}`)).filter((i): i is string => i !== undefined && prog.has(i)));
      const loose = ways.filter(w => !whole.some(t => t.every(i => w.has(i))));
      if (loose.length) hands.push(`${name} ${seed}: ${e.names[0]} (${h}): a finished way holds no way of the dungeon's table whole: ${loose[0].a.join(", ")}`);
      if (!keys.length) continue;   // (small keys in their own dungeon: no item of the seed's rules)
      if (run.out.front.a.keyrings) seen.handRings++; else seen.handKeys++;
      const lacks = ways.filter(w => !keys.every(k => w.has(k)));
      if (lacks.length) hands.push(`${name} ${seed}: ${e.names[0]} (${h}) holds ${run.placed.gives.get(h)}: ${lacks.length} of its ${ways.length} finished ways ask no Spirit Temple small key (${keys.length} ${run.out.front.a.keyrings ? "key ring" : "keys"} in the seed)`);
    }
  }
}

// 2. the Ice Cavern's door
{
  const V = overworld["open,zelda,s"];
  const at = (Object.values(V.by_actor) as { names?: string[]; ways: Way[] }[]).filter(e => e.names?.[0] === "ZF Iceberg Freestanding PoH");
  assert.ok(at.length >= 1 && at.every(e => e.ways.length && e.ways.every(w => w["Bomb Bag"] >= 1 || w["Progressive Scale"] >= 1)),
    "the overworld table: every way to the check at the Ice Cavern's door names the Bomb Bag or a Scale");
  const count = { own: 0, behind: 0, away: 0 };
  doorAsk("IceCavern", "the Bomb Bag, the Silver Scale, the Golden Scale", w => w.has("Item_BombBag_Small") || w.has("Item_Scale_Silver") || w.has("Item_Scale_Gold"),
    [["Standard", presetSettings(2, false), 261], ["Standard", presetSettings(2, false), 1], ["Beginner", presetSettings(1, false), 19],
      ["Default", presetSettings(4, false), 1], ...[1, 2, 3, 4, 5, 6].map(s => ["Everything", presetSettings(3, false), s] as [string, any, number])], count,
    ["Bomb Bag", "Progressive Scale"]);
  seen.iceOwn = count.own; seen.iceBehind = count.behind; seen.iceAway = count.away; seen.iceAwayFree = count.awayFree ?? 0;
}

// 3. the Fire Temple's door
{
  const count = { own: 0, behind: 0, away: 0 };
  doorAsk("FireTemple", "the Hookshot, the Longshot, the Hover Boots, the Bolero of Fire", w => w.has("Item_Hookshot") || w.has("Item_Longshot") || w.has("Item_HoverBoot") || (w.has("Item_Melody_FireBolero") && w.has("Item_Ocarina_Fairy")),
    [["Standard", presetSettings(2, false), 1], ["Beginner", presetSettings(1, false), 1],
      ...[1, 2, 3, 4, 5, 6, 169].map(s => ["Everything", presetSettings(3, false), s] as [string, any, number])], count,
    ["Progressive Hookshot", "Hover Boots", "Bolero of Fire"], w => w.has("Item_Hookshot") || w.has("Item_Longshot"));
  seen.fireOwn = count.own; seen.fireBehind = count.behind; seen.fireAway = count.away; seen.fireAwayFree = count.awayFree ?? 0;
}

// 4. the hand chests with the Spirit Temple behind another door: they are reached through the temple, so they ask
//    what its door and its rooms ask, not the Colossus's own (the Requiem of Spirit, which the song step added by
//    the chests' map). Every word of a hand chest's way is one its own table ways name or one some other check of
//    the temple asks.
{
  const HANDS = ["Spirit Temple Silver Gauntlets Chest", "Spirit Temple Mirror Shield Chest"];
  const eitherAge = { ...nextSeedDefaults(), rando_ageless: 2, rando_ageless_items: 1, rando_entrances: 4, rando_adult_doors: 3 };
  for (const [name, settings, seed] of [["Either age, doors mixed, adult doors", eitherAge, 3], ["Either age, doors mixed, adult doors", eitherAge, 7],
    ["Doors both, adult doors", { ...nextSeedDefaults(), rando_entrances: 3, rando_adult_doors: 3 }, 1]] as const) {
    const run = observe69(seed, settings) as any, P = run.made.place, prog = run.made.progression;
    assert.ok(P.doorOf.has("SpiritTemple"), `${name} ${seed}: the Spirit Temple is behind another door`);
    const items = new Map<string, string>(run.raw.DUNGEON_AP_ITEMS);
    const others = new Set<string>();
    for (const [, ways] of checksIn(run, "SpiritTemple")) for (const w of ways) for (const i of w.a) others.add(i);
    for (const [d, e] of Object.entries(tableOf(settings))) {
      if (!HANDS.includes(e.names[0])) continue;
      const h = hex(d), own = new Set(Object.values(e.age_ways ?? {}).flatMap(ws => ws ?? []).flatMap(w => Object.entries(w).map(([n, l]) => items.get(`${n}|${l}`))));
      seen.handsMoved++;
      const odd = new Set<string>();
      for (const w of waysOf(run.made.needs.get(h)) as any[]) for (const i of w.a as string[]) if (prog.has(i) && !own.has(i) && !others.has(i)) odd.add(i);
      if (odd.size) hands.push(`${name} ${seed}: ${e.names[0]} (${h}), the temple behind ${P.doorOf.get("SpiritTemple")}'s door: asks ${[...odd].join(", ")}, which neither its own table ways name nor any other check of the temple asks`);
    }
  }
}

const head = (xs: string[]) => (xs.length > 5 ? [...xs.slice(0, 5).map(x => x.slice(0, 330)), `... ${xs.length} in all`] : xs.map(x => x.slice(0, 330)));
assert.deepEqual({ hands: head(hands), doors: head(doors) }, { hands: [], doors: [] });
assert.ok(seen.hands === 12 && seen.handKeys >= 4 && seen.handRings >= 2, JSON.stringify(seen));
assert.ok(seen.iceOwn >= 30 && seen.iceBehind >= 60 && seen.iceAway >= 30, JSON.stringify(seen));
assert.ok(seen.fireOwn >= 40 && seen.fireBehind >= 60 && seen.fireAway >= 60, JSON.stringify(seen));
assert.ok(seen.iceAwayFree >= 5 && seen.fireAwayFree >= 5 && seen.handsMoved === 6, JSON.stringify(seen));
console.log("doors_own: ok", JSON.stringify(seen));
