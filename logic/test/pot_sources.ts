// @way2-check suite=rules needs=data seconds=4 why="a dungeon pot with no rule of its own takes its rule from the checks of its room whichever map file they are in, and never gets looser on distance alone"
// A pot with no rule of its own takes a ruled check's rule (rule_sources). It looked only in the pot's OWN map file,
// and a dungeon has two (Static and Dynamic), so a room's chest in the other file was not seen: the Forest Temple's
// pots past the falling ceiling took the Map Chest's rule (an early room) and the Bow or the Bracelet that room needs
// could be placed on them; pots beside the First Stalfos Chest took the Falling Ceiling Room Chest's, 71 m away.
// Now, for a dungeon pot, over every file of its dungeon ("old" is the source it had: its own file's nearest):
//  1. the nearest check in its own room. If the old source is in that room too and is another check, the pot asks
//     BOTH; the old source is replaced only when it was in another room;
//  2. with no check in its room (or no room number), distance alone may make it stricter, never looser: it asks
//     BOTH the old source and the dungeon's nearest. Where the two cannot be joined it keeps the old source;
//  3. a check the table only guessed ("unmatched") is not taken while a matched one is to be had;
//  4. a room's nearest check may be far away while a check of the next room is much nearer: when the own room's is
//     more than one and a half times as far as the nearest check of another room, the pot asks that one too (two
//     pots of the Bottom of the Well: their room's nearest chest 37 m away, the Invisible Chest next door 20 m);
//  5. the same inside its room: when the matched check it takes is more than one and a half times as far as a
//     guessed check of that room, it asks the guessed one too (the Ice Cavern's pot 1.9 m from "Spinning Scythe Pot
//     2" and 40 m from the Map Chest). Only ever stricter.
// Here every dungeon pot's sources are recomputed from the map data and the table alone and must be the ones the rules
// use; and every pot that asks two checks is held to both: each of its finished ways holds a way of each.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { HALL_POTS } from "../src/twomaps.ts";

const hex = (d: string) => BigInt(d).toString(16).padStart(16, "0");
const rules65 = JSON.parse(readFileSync(new URL("../../mod/data/rules65.json", import.meta.url), "utf8"));
type Named = { names: string[]; kind: string; conf: string };
const table = new Map<string, Named>(Object.entries(rules65.dungeon.ms_by_actor ?? rules65.dungeon.by_actor).map(([d, v]) => [hex(d), v as Named]));
const name = (h: string) => `${table.get(h)?.names[0] ?? "?"} (${h})`;
type Row = [string, number[], unknown];
type Key = [number, number, string, string];   // [other room, distance squared, check, file]
// The pots that go on without a check that could not be joined in (place.ruleKept): none. A new one must be written here.
const KEPT: string[] = [];
// The pots that are LOOSER than the check they took their rule from on stable, each with why: that old source stands
// in another room (it was only the nearest in the pot's own map file) and the pot now takes a check of its own room.
const LOOSER_THAN_OLD = new Map<string, string>([
  ["1d0b6d6e5baa5bb9", "BottomOfTheWell room 1: was Bottom of the Well GS Like Like Cage (35fb354fac262d36) of room 7; now Bottom of the Well Center Skulltula Chest (08c44828386468bf); a way without: Boomerang"],
  ["bb8d9fa5a4368a95", "BottomOfTheWell room 1: was Bottom of the Well GS Like Like Cage (35fb354fac262d36) of room 7; now Bottom of the Well Front Center Bombable Chest (4b5a948bcf608499); a way without: Boomerang, Lens of Truth, Magic Meter"],
  ["725f321fa54486dd", "BottomOfTheWell room 1: was Bottom of the Well GS Like Like Cage (35fb354fac262d36) of room 7; now Bottom of the Well Front Center Bombable Chest (4b5a948bcf608499); a way without: Boomerang, Lens of Truth, Magic Meter"],
  ["9e83a0ee6f0ea619", "BottomOfTheWell room 1: was Bottom of the Well GS West Inner Room (6789388e9fb9c92c) of room 5; now Bottom of the Well Back Left Bombable Chest (9758695f1fdc4a3c) + Bottom of the Well Invisible Chest (a2a137bb90f701fa); a way without: Boomerang"],
  ["614fc1bfc8f33d1c", "BottomOfTheWell room 1: was Bottom of the Well GS West Inner Room (a8d6182a5c956e16) of room 4; now Bottom of the Well Back Left Bombable Chest (9758695f1fdc4a3c) + Bottom of the Well Invisible Chest (a2a137bb90f701fa); a way without: Boomerang"],
  ["21e935b210809fef", "BottomOfTheWell room 1: was Bottom of the Well GS West Inner Room (a8d6182a5c956e16) of room 4; now Bottom of the Well Center Skulltula Chest (08c44828386468bf); a way without: Boomerang"],
  ["7e46187ddcef892d", "BottomOfTheWell room 1: was Bottom of the Well GS West Inner Room (a8d6182a5c956e16) of room 4; now Bottom of the Well Front Center Bombable Chest (4b5a948bcf608499); a way without: Boomerang, Lens of Truth, Magic Meter"],
  ["de99fdd53142d1e0", "BottomOfTheWell room 1: was Bottom of the Well GS West Inner Room (a8d6182a5c956e16) of room 4; now Bottom of the Well Front Center Bombable Chest (4b5a948bcf608499); a way without: Boomerang, Lens of Truth, Magic Meter"],
  ["2b9893d43a08c2cd", "BottomOfTheWell room 1: was Bottom of the Well GS West Inner Room (a8d6182a5c956e16) of room 4; now Bottom of the Well Front Center Bombable Chest (4b5a948bcf608499); a way without: Boomerang, Lens of Truth, Magic Meter"],
  ["f78df7441c185bf1", "BottomOfTheWell room 1: was Bottom of the Well GS West Inner Room (a8d6182a5c956e16) of room 4; now Bottom of the Well Front Center Bombable Chest (4b5a948bcf608499); a way without: Boomerang, Lens of Truth, Magic Meter"],
  ["85638b6ecba9a8f5", "ForestTemple room 15: was Forest Temple Falling Ceiling Room Chest (d1caf4a18c8695b7) of room 24; now Forest Temple Well Chest (5982ecccbb376369); a way without: Bow, Progressive Strength Upgrade"],
  ["a2649fd0cd742ed6", "ForestTemple room 17: was Forest Temple Falling Ceiling Room Chest (d1caf4a18c8695b7) of room 24; now Forest Temple Bow Chest (99cc40ac3c369908); a way without: Bow"],
  ["1d484c78a7aee8d4", "ForestTemple room 17: was Forest Temple Falling Ceiling Room Chest (d1caf4a18c8695b7) of room 24; now Forest Temple Bow Chest (99cc40ac3c369908); a way without: Bow"],
  ["5768c89adb39d4b0", "ForestTemple room 17: was Forest Temple Falling Ceiling Room Chest (d1caf4a18c8695b7) of room 24; now Forest Temple Bow Chest (99cc40ac3c369908); a way without: Bow"],
  ["794e23769d1533ee", "ForestTemple room 4: was Forest Temple Falling Ceiling Room Chest (d1caf4a18c8695b7) of room 24; now Forest Temple First Stalfos Chest (cd11547d5a93dbf6); a way without: Bow, Ocarina, Progressive Hookshot, Progressive Strength Upgrade, Song of Time"],
  ["25cae5aec72588ef", "ForestTemple room 4: was Forest Temple Falling Ceiling Room Chest (d1caf4a18c8695b7) of room 24; now Forest Temple First Stalfos Chest (cd11547d5a93dbf6); a way without: Bow, Ocarina, Progressive Hookshot, Progressive Strength Upgrade, Song of Time"],
  ["69b9301f74e4126e", "IceCavern room 5: was Ice Cavern Push Block Room Chest (3949ee033ed95498) of room 8; now Ice Cavern Map Chest (9f93f42b07b595af); a way without: Ocarina, Song of Time"],
  ["ddfad28fd1af3ab7", "IceCavern room 5: was Ice Cavern Push Block Room Chest (3949ee033ed95498) of room 8; now Ice Cavern Map Chest (9f93f42b07b595af); a way without: Ocarina, Song of Time"],
  ["85d52c7ad444b259", "IceCavern room 5: was Ice Cavern Push Block Room Chest (3949ee033ed95498) of room 8; now Ice Cavern Map Chest (9f93f42b07b595af); a way without: Ocarina, Song of Time"],
  ["019d20363ddf9a75", "WaterTemple room 2: was Water Temple Near Boss Pot 1 (ea545536477c2c59) of room 21; now Water Temple Central Pillar Chest (a22243c7d156dcce); a way without: Bomb Bag, Progressive Strength Upgrade"],
  ["25e3de421c0e906e", "WaterTemple room 2: was Water Temple Near Boss Pot 1 (ea545536477c2c59) of room 21; now Water Temple Central Pillar Chest (a22243c7d156dcce); a way without: Bomb Bag, Progressive Strength Upgrade"],
  ["4dc63da54b099b07", "WaterTemple room 2: was Water Temple Near Boss Pot 1 (ea545536477c2c59) of room 21; now Water Temple Central Pillar Chest (a22243c7d156dcce); a way without: Bomb Bag, Progressive Strength Upgrade"],
  ["e2fe6d7ecbc6a20c", "WaterTemple room 2: was Water Temple Near Boss Pot 1 (ea545536477c2c59) of room 21; now Water Temple Central Pillar Chest (a22243c7d156dcce); a way without: Bomb Bag, Progressive Strength Upgrade"],
  ["31d69b6fb00135d8", "WaterTemple room 25: was Water Temple Near Boss Pot 1 (ea545536477c2c59) of room 21; now Water Temple GS Behind Gate (3d0de5adaeb73cc9); a way without: Progressive Strength Upgrade"],
  ["adf4b72765416603", "WaterTemple room 25: was Water Temple Near Boss Pot 1 (ea545536477c2c59) of room 21; now Water Temple GS Behind Gate (3d0de5adaeb73cc9); a way without: Progressive Strength Upgrade"],
]);
const FAR = 1.5;   // (4.)
const WELL_POTS = ["614fc1bfc8f33d1c", "9e83a0ee6f0ea619"], INVISIBLE = "a2a137bb90f701fa";
assert.equal(table.get(INVISIBLE)?.names[0], "Bottom of the Well Invisible Chest");

const problems: string[] = [];
// Three pots of the Ice Cavern that no ice closes (room 2 by the way in; room 5, opened by the hall's silver rupees) and
// that borrow from a chest frozen or behind the ice: its bottle melts the chest's ice and is not asked of them (red_ice.ts;
// seen here since bug 782, before which a way that names Ruto's Letter passed for one with a bottle).
const BEFORE_ICE = new Set(["69b9301f74e4126e", "13e21c0dcb2d4005", "10f815b32eb0a3c8"]);
const FACE_POTS = ["0acd757d4a591a9e", "3ba9680240a9fdd8"];
let wellPots = 0, icePot = 0, hallPots = 0, facePots = 0;
// (the Spirit Temple's fence: its Skulltula hangs out of the hand's reach and asks the Boomerang, by a row for itself (bug 823).
//  The pots on the floor borrow the table's row, and are held to that one, finished as for a pot that takes it alone)
const FENCE = "9222e742b73d3d2c", BY_FENCE = "6e584d7f5a1ee3e2";
let fencePots = 0;
const looser = new Set<string>(), found = new Map<string, string>();
const seen = { looked: 0, otherFile: 0, one: 0, both: 0, bothInRoom: 0, kept: 0, named: 0, held: 0, three: 0, noRule: 0, againstOld: 0, guessed: 0 };
for (const seed of [3, 5]) {
  // (with room for every way: a rule too long for the Tracker's line loses its longest ways, and a pot's shorter one
  //  could keep a way its source had to drop. What holds of the whole rules holds of the cut ones: cutting only drops)
  const fenceRow = (observe69(seed, { ...presetSettings(3, false), rando_pots: 1 }, undefined, false, {}, 4000,
    (consts) => ({ RULE_FIXED: { m: [...consts.RULE_FIXED.m, [{ h: BY_FENCE }, { h: FENCE }]] } })) as any).made.needs.get(BY_FENCE);
  assert.ok((waysOf(fenceRow as never) as any[]).some(w => !w.has("Item_Boomerang")), "the fence's row as the table has it");
  const run = observe69(seed, { ...presetSettings(3, false), rando_pots: 1 }, undefined, false, {}, 4000) as any;
  const P = run.made.place, pots = run.w.pots as Map<string, [string, number[], string]>, placed = run.w.placed as Map<string, Row[]>;
  const dungeons = new Set<string>(run.raw.DUNGEON_FOLDERS), fixed = run.raw.RULE_FIXED as Map<string, string>;
  const ruleOf = (h: string): unknown => run.made.needs.get(h) ?? (run.w.skulls.has(h) ? run.made.skullAsks(h, run.w.skulls.get(h)[0])
    : pots.has(h) || run.w.pieces.has(h) || run.w.bosses.has(h) ? run.made.heartAsks(h) : null);
  for (const [h, [area, at, rel]] of pots) {
    const src = P.ruleAs.get(h) as string | undefined;
    if (!dungeons.has(area) || src === undefined || fixed.has(h) || table.has(h)) continue;
    const top = rel.slice(0, rel.lastIndexOf("/") + 1);
    const rows = [...placed].filter(([other]) => other.startsWith(top)).flatMap(([other, list]) => list.map((r) => [other, ...r] as [string, ...Row]));
    // (eight pots inside the Spirit Temple's door take no check's rule but a row of their own: hall_pots.ts holds them to it)
    if (HALL_POTS.includes(h)) {
      hallPots++;
      if (!/^hall\|(child|adult)$/.test(src)) problems.push(`${area} pot ${h} (seed ${seed}): takes the rule of ${name(src)}, not the hall's own row`);
      continue;
    }
    // (two behind the face of the Spirit Temple's statue: their room's nearest check lies below it, and asks neither light nor
    //  Hookshot; they take the topmost chest's: boss_door_pots.ts, bug 806)
    if (FACE_POTS.includes(h)) {
      facePots++;
      if (src !== "bfe8a21e1a060a3a" || P.ruleBoth.get(h)) problems.push(`${area} pot ${h} (seed ${seed}): takes the rule of ${name(src)}, not of the topmost chest`);
      continue;
    }
    const room = rows.find(([, k]) => k === h)?.[3] ?? null;
    const roomOf = (k: string) => rows.find(([, x]) => x === k)?.[3] ?? null;
    const ruled = (k: string) => k !== h && table.has(k);   // (the ruled checks: by the dungeon's table alone)
    const matched = (k: string) => ruled(k) && table.get(k)!.conf !== "unmatched";
    const nearest = (from: typeof rows, pick: (k: string) => boolean, noRoom: boolean): Key | null => {
      let best: Key | null = null;
      for (const [file, k, pos, r] of from) {
        if (!pick(k)) continue;
        let d = 0;
        for (let i = 0; i < Math.min(pos.length, at.length); i++) d += (pos[i] - at[i]) * (pos[i] - at[i]);
        const key: Key = [(room === null ? noRoom : r !== room) ? 1 : 0, d, k, file];
        if (best === null || key[0] < best[0] || (key[0] === best[0] && key[1] < best[1])) best = key;
      }
      return best;
    };
    const ownRows = rows.filter(([file]) => file === rel);
    // (the source it had: its own file's nearest, any check with no room number counting as its room, as it was)
    const old = nearest(ownRows.some(([, k]) => ruled(k)) ? ownRows : rows, ruled, false);
    const all = nearest(rows, matched, true) ?? nearest(rows, ruled, true);
    if (old === null || all === null) continue;
    seen.looked++;
    if (all[3] !== rel) seen.otherFile++;
    const tie = (a: Key, b: Key) => a[0] === b[0] && Math.abs(a[1] - b[1]) < 1e-6;   // (the same distance to the last digit)
    const oldInRoom = room !== null && roomOf(old[2]) === room;
    let want: string[];   // one source, or the two it must ask both of
    if (all[0] === 0) want = old[2] === all[2] || tie(old, all) || !oldInRoom ? [all[2]] : [old[2], all[2]];
    else want = old[2] === all[2] || tie(old, all) ? [old[2]] : [old[2], all[2]];
    if (all[0] === 0) {   // 4. a much nearer check of another room
      const next = nearest(rows.filter(([, , , r]) => r !== room), matched, true);
      if (next !== null && all[1] > FAR * FAR * next[1] && !want.includes(next[2])) {
        want = [want.length === 1 ? want[0] : `both|${want[0]}|${want[1]}`, next[2]];
        seen.named++;
        if (WELL_POTS.includes(h) && next[2] === INVISIBLE) wellPots++;
      }
      // 5. a guessed check of its own room much nearer than the matched one it takes: that one too
      const guess = nearest(rows.filter(([, , , r]) => r === room), (k) => ruled(k) && !matched(k), true);
      const flat = want.flatMap(k => k.startsWith("both|") ? k.slice(5).split("|") : [k]);
      if (guess !== null && all[1] > FAR * FAR * guess[1] && !flat.includes(guess[2])) {
        want = [want.length === 1 ? want[0] : `both|${want[0]}|${want[1]}`, guess[2]];
        seen.guessed++;
        if (h === "69b9301f74e4126e" && guess[2] === "2b18e360e66bd5f1") icePot++;
      }
    }
    const both = P.ruleBoth.get(h) as [string, string] | undefined, kept = (P.ruleKept as string[]).includes(h);
    const where = `${area} pot ${h} (room ${room}, seed ${seed})`;
    if (want.length === 1) {
      seen.one++;
      if (both || kept) problems.push(`${where}: asks two (${both?.map(name).join(" and ")}) where ${name(want[0])} alone is its source`);
      else if (src !== want[0] && !(tie(old, all) && src === old[2])) problems.push(`${where}: takes the rule of ${name(src)}, not of ${name(want[0])}, ${Math.sqrt(all[1]).toFixed(1)} m away ${all[0] ? "in its dungeon" : "in its own room"}`);
    } else if (kept) {
      seen.kept++;
      if (src !== want[0]) problems.push(`${where}: its two sources cannot be joined and it takes ${name(src)}, not the one it had, ${name(want[0])}`);
    } else {
      seen.both++;
      if (all[0] === 0) seen.bothInRoom++;
      if (!both || both[0] !== want[0] || both[1] !== want[1]) problems.push(`${where}: must ask both ${name(want[0])} and ${name(want[1])}; it asks ${both ? both.map(name).join(" and ") : name(src) + " alone"}`);
    }
    // A pot that asks more than one check is held to every one of them (a `both|a|b` source split to its checks):
    // each of its finished ways holds a finished way of each.
    const mine = ruleOf(h);
    const ways = mine == null ? [] : waysOf(mine as never) as any[];
    const leaves = (k: string): string[] => {
      if (!k.startsWith("both|")) return [k];
      const rest = k.slice(5), cut = rest.lastIndexOf("|");
      return [...leaves(rest.slice(0, cut)), rest.slice(cut + 1)];
    };
    const sources = leaves(src);
    if (sources.length > 2) seen.three++;
    if (sources.length > 1) for (const s of sources) {
      const theirs = s === FENCE ? (fencePots++, fenceRow) : ruleOf(s);
      if (theirs == null) { seen.noRule++; continue; }   // (that source is no check of this seed: no finished rule)
      seen.held++;
      const sw = (waysOf(theirs as never) as any[]).map(v => BEFORE_ICE.has(h) ? v.minus(["Item_Bottle"]) : v);
      const loose = ways.filter(w => !sw.some(v => w.sup(v)));
      if (loose.length) problems.push(`${where}: asks ${sources.map(name).join(" and ")}, and its way ${loose[0].a.join(", ") || "(nothing)"} holds no way of ${name(s)}`);
    }
    // Not by the code's own recipe, and by the table alone (so it does not hang on what is a check in this seed): no
    // pot is looser than the check it took its rule from before (`old`, by the map data), that is, whichever way is
    // taken of each check it asks now, together they hold a way of the old check's. But for the written list: pots
    // whose old source stands in ANOTHER room and who now take a check of their own room.
    {
      seen.againstOld++;
      type TW = Record<string, number>;
      const holds = (w: TW, v: TW) => Object.entries(v).every(([k, l]) => w[k] >= l);
      const oldWays = (table.get(old[2]) as unknown as { ways: TW[] }).ways;
      let joined: TW[] = [{}];
      for (const k of sources) {
        const next: TW[] = [];
        for (const a of joined) for (const b of (table.get(k) as unknown as { ways: TW[] }).ways) {
          const w: TW = { ...a };
          for (const [n, l] of Object.entries(b)) w[n] = Math.max(w[n] ?? 0, l);
          next.push(w);
        }
        joined = next;
      }
      const loose = joined.filter(w => !oldWays.some(v => holds(w, v)));
      if (loose.length) {
        looser.add(h);
        const lost = new Set<string>();
        for (const v of oldWays) for (const n of Object.keys(v)) if (!(n in loose[0])) lost.add(n);
        found.set(h, `${area} room ${room}: was ${name(old[2])} of room ${roomOf(old[2])}; now ${sources.map(name).join(" + ")}; a way without: ${[...lost].join(", ")}`);
        if (!LOOSER_THAN_OLD.has(h)) problems.push(`${where}: looser than the check it took its rule from, ${name(old[2])} (room ${roomOf(old[2])}), and not on the list; now ${sources.map(name).join(" and ")}; a way without ${[...lost].join(", ")}`);
        else if (oldInRoom) problems.push(`${where}: on the list of pots looser than their old source, but that source, ${name(old[2])}, is in its own room`);
      }
    }
  }
  assert.deepEqual([...P.ruleKept].sort(), KEPT, `seed ${seed}: the pots that go on without a check that could not be joined in`);
  // The Forest Temple's two pots past the falling ceiling: the Bow or Din's Fire on every way, as the Falling Ceiling
  // Room Chest asks (its Bracelet is not looked for by name: a later step of the rules may stand bombs in for it, as it
  // does for the Eye Switch Chest; the pot is held to that chest's finished rule above wherever the chest is a check).
  const BOW = run.raw.BOW as string, DIN = run.raw.DIN as string;
  for (const h of ["02d4dfe76cea55c2", "e2646116d7118459"]) {
    const rule = ruleOf(h);
    assert.ok(rule != null, h);
    const loose = (waysOf(rule as never) as any[]).filter(w => !(w.has(BOW) || w.has(DIN)));
    if (loose.length) problems.push(`Forest Temple pot ${h} past the falling ceiling (seed ${seed}) has a way without the Bow and without Din's Fire: ${loose[0].a.join(", ")}`);
  }
  // Dodongo's Cavern, room 13: the pot beside the Bomb Flower Platform Chest keeps that chest's rule (not a guessed pot's)
  const cavern = (P.ruleBoth.get("36b4352efb79e968") as string[] | undefined) ?? [P.ruleAs.get("36b4352efb79e968") as string];
  if (!cavern.includes("a0bdd6b7a2265cb1") || cavern.some(k => table.get(k)?.conf === "unmatched"))
    problems.push(`Dodongo's Cavern pot 36b4352efb79e968 (seed ${seed}) takes ${cavern.map(name).join(" and ")}: it must keep the Bomb Flower Platform Chest of its room and take no guessed pot`);
}
if (process.argv.includes("--list")) { for (const [h, why] of [...found].sort((a, b) => a[1].localeCompare(b[1]))) console.log(`  ["${h}", "${why}"],`); process.exit(0); }
assert.deepEqual(problems, []);
assert.equal(fencePots, 4, "the two pots by the fence, in both seeds");
assert.deepEqual([...LOOSER_THAN_OLD.keys()].filter(h => !looser.has(h)), [], "on the list and not looser than its old source in either seed: take it off");
assert.ok(seen.three > 0 && seen.againstOld > 400 && seen.guessed > 0 && icePot === 2, JSON.stringify(seen) + " the Ice Cavern's pot " + icePot);
assert.ok(seen.looked > 500 && seen.otherFile > 0 && seen.one > 200 && seen.both > 40 && seen.named > 30 && wellPots === 4 && hallPots === 16 && facePots === 4 && seen.held > 80, JSON.stringify(seen) + " Well pots " + wellPots + " hall pots " + hallPots);
console.log("pot_sources: ok", JSON.stringify(seen));
