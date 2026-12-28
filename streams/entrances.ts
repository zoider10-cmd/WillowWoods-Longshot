// Dungeon entrances and Boss shuffle: rando_seed.py entrance_shuffle, entrance_mixed, boss_shuffle and the rules they
// take (entrance_fits, entrance_child_fits, entrance_spirit_fits, adult_pass, entrance_child_pool), plus the part of
// main() that calls them (ef7532a2, lines 14285-14320 and 14731-14737). Each is "by the seed alone": a generator of its
// own seeded by a text with the draw, shuffles a copy of the door list until the change fits. A result is a Map (a
// Python dict: its keys in the doors' order, which the TS must keep).

import { PyRandom } from "../rng/random.ts";
import { pyD } from "./util.ts";

export const ENTRANCE_ADULT = ["ForestTemple", "FireTemple", "IceCavern", "WaterTemple", "ShadowTemple", "GerudoTrainingGround"] as const;
export const ENTRANCE_CHILD = ["InsideTheDekuTree", "DodongoCavern", "BottomOfTheWell"] as const;
export const ENTRANCE_NOCTURNE_WAITS = ["ForestTemple", "FireTemple", "WaterTemple"];
export const ENTRANCE_CHILD_DOORS = ["InsideTheDekuTree", "BottomOfTheWell", "InsideJabuJabuBelly"];
export const ENTRANCE_TUNICS = ["FireTemple", "WaterTemple"];
export const ENTRANCE_NO_CHILD = ["GerudoTrainingGround"];
export const ENTRANCE_ADULT_PASS = ["InsideTheDekuTree", "BottomOfTheWell"];
export const JABU = "InsideJabuJabuBelly";
export const SPIRIT = "SpiritTemple";
export const WELL = "BottomOfTheWell";
/** the dungeons whose bosses give the three stones */
export const STONE_DUNGEONS = ["InsideTheDekuTree", "DodongoCavern", JABU];
export const ADULT_SHUT: Record<string, "deku_shut" | "well_shut"> = { InsideTheDekuTree: "deku_shut", BottomOfTheWell: "well_shut" };


export const BOSS_CHILD = ["InsideTheDekuTree", "DodongoCavern"];
export const BOSS_ADULT = ["ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple"];
export const BOSS_SPIRIT = "SpiritTemple";
export const BOSS_NO_CHILD = ["SpiritTemple"];
export const BOSS_TUNIC = ["FireTemple"];

/** a door's own dungeon -> the dungeon behind it (or a boss's room -> the dungeon whose boss is fought there) */
export type Change = Map<string, string>;
const isIn = (xs: readonly string[], x: string | undefined): boolean => x !== undefined && xs.includes(x);

/** adult_pass(adult_doors): true: both; false/null/[]: none; else those of ENTRANCE_ADULT_PASS */
export function adultPass(adultDoors: boolean | readonly string[] | null | undefined): string[] {
  if (adultDoors === true) return ENTRANCE_ADULT_PASS.slice();
  return (adultDoors || []).filter((d) => ENTRANCE_ADULT_PASS.includes(d));
}

export function entranceSpiritFits(door: string, dungeon: string, adultDoors: boolean | readonly string[] = true): boolean {
  return dungeon !== SPIRIT || door === SPIRIT || door === "DodongoCavern" || adultPass(adultDoors).includes(door);
}

/** entrance_fits: finished null is Python's None */
export function entranceFits(door: string, dungeon: string, agelessTunics = false, adultDoors: boolean | readonly string[] = false,
                             finished: readonly string[] | null = null): boolean {
  if (door === dungeon) return true;
  if (!entranceSpiritFits(door, dungeon, adultDoors)) return false;
  if (ENTRANCE_CHILD_DOORS.includes(dungeon)) return !isIn(ENTRANCE_ADULT, door);
  if (dungeon === "DodongoCavern" && isIn(ENTRANCE_ADULT, door) && finished !== null && !finished.includes(dungeon)) return false;
  if (isIn(ENTRANCE_ADULT, dungeon) && ENTRANCE_CHILD_DOORS.includes(door)) {
    if (adultPass(adultDoors).includes(door)) return true;
    if (finished !== null && !finished.includes(dungeon)) return false;
    return !ENTRANCE_NO_CHILD.includes(dungeon) && (agelessTunics || !ENTRANCE_TUNICS.includes(dungeon));
  }
  return true;
}

export function entranceChildFits(door: string, dungeon: string, adultDoors: boolean | readonly string[] = true): boolean {
  return !(dungeon === "DodongoCavern" && (door === JABU || ENTRANCE_ADULT_PASS.includes(door) && !adultPass(adultDoors).includes(door)));
}

/** entrance_child_pool(door_open, open_forest, ageless_items, jabu, adult_doors, spirit) */
export function entranceChildPool(doorOpen: boolean, openForest: boolean, agelessItems: boolean, jabu = false,
                                  adultDoors: boolean | readonly string[] = false, spirit = false): string[] {
  if (!doorOpen) return [];
  let pool: string[] = ENTRANCE_CHILD.filter((d) => (d !== "InsideTheDekuTree" || openForest) &&
    (d !== "DodongoCavern" || agelessItems || adultPass(adultDoors).length > 0));
  if (jabu) pool.push(JABU);
  if (spirit && pool.length) pool.push(SPIRIT);
  return pool.length >= 2 ? pool : [];
}

function zip(keys: readonly string[], values: readonly string[]): Change {
  const m = new Map<string, string>();
  keys.forEach((k, i) => m.set(k, values[i]));   // (Python's zip stops at the shorter; these are the same length)
  return m;
}

/** entrance_shuffle(seed, pool, nocturne_item, stream, fits): random.Random("entrances<stream>:<seed>"), up to 20000
 *  shuffles of a copy of pool. Throws "no change of the doors fits" as Python's ValueError. */
export function entranceShuffle(seed: number | bigint, pool: readonly string[], nocturneItem = true, stream = "",
                                fits: ((door: string, dungeon: string) => boolean) | null = null): Change {
  const rng = new PyRandom("entrances" + stream + ":" + pyD(seed));
  for (let t = 0; t < 20000; t++) {
    const order = pool.slice();
    rng.shuffle(order);
    const behind = zip(pool, order);
    if ((nocturneItem || !isIn(ENTRANCE_NOCTURNE_WAITS, behind.get("ShadowTemple"))) &&
        (fits === null || [...behind].every(([a, b]) => fits(a, b)))) return behind;
  }
  throw new Error("no change of the doors fits");
}

/** entrance_mixed(seed, doors, ageless_tunics, nocturne_item, free, adult_doors, finished): up to 1,000,000 shuffles */
export function entranceMixed(seed: number | bigint, doors: readonly string[], agelessTunics = false, nocturneItem = true, free = false,
                              adultDoors: boolean | readonly string[] = false, finished: readonly string[] | null = null,
                              also: ((door: string, dungeon: string) => boolean) | null = null): Change {
  const rng = new PyRandom("entrances-mixed:" + pyD(seed));
  for (let t = 0; t < 1000000; t++) {
    const order = doors.slice();
    rng.shuffle(order);
    const behind = zip(doors, order);
    if (free || ([...behind].every(([a, b]) => entranceFits(a, b, agelessTunics, adultDoors, finished) && (also === null || also(a, b))) &&
                 (nocturneItem || !isIn(ENTRANCE_NOCTURNE_WAITS, behind.get("ShadowTemple"))))) return behind;
  }
  throw new Error("no change of the doors fits");
}

/** boss_shuffle(seed, child, nocturne_item, behind, spirit, mixed, tunics, child_rooms) */
export function bossShuffle(seed: number | bigint, child = true, nocturneItem = true, behind: Change | null = null, spirit = false,
                            mixed = false, tunics = false, childRooms: readonly string[] = BOSS_CHILD): Change {
  const rng = new PyRandom("bosses:" + pyD(seed));
  const shadowSide = new Set(["ShadowTemple", (behind ?? new Map()).get("ShadowTemple") ?? "ShadowTemple"]);
  const adult = BOSS_ADULT.concat(spirit ? [BOSS_SPIRIT] : []);
  const groups: string[][] = mixed && child ? [BOSS_CHILD.concat(adult)] : (child ? [BOSS_CHILD] : []).concat([adult]);
  for (let t = 0; t < 20000; t++) {
    const fights: Change = new Map();
    for (const group of groups) {
      const order = group.slice();
      rng.shuffle(order);
      group.forEach((room, i) => fights.set(room, order[i]));
    }
    if (mixed && [...fights].some(([room, boss]) => childRooms.includes(room) && (BOSS_NO_CHILD.includes(boss) || (BOSS_TUNIC.includes(boss) && !tunics)))) continue;
    if (nocturneItem || ![...shadowSide].some((room) => fights.has(room) && ENTRANCE_NOCTURNE_WAITS.includes(fights.get(room)!))) return fights;
  }
  throw new Error("no change of the bosses' rooms fits");
}

// ---- main()'s calls ----

/** What main() decides the doors and the bosses by. The settings are the options file's (a.*); the rest is main's
 *  own, from the logic: doorRules = a.open_door or (a.door_song and the Song of Time in PROGRESSION); nocturneFree =
 *  the Nocturne in PROGRESSION or No logic; finished = child_temples() | adult_finished() (from the dungeon rules'
 *  table, {"DodongoCavern"} for adult_finished before ADULT_DODONGO_FROM; the logic port's). */
export interface DoorSettings {
  keepStonesChild?: boolean;
  /** (bug 295) the Well's door waits for the three stones: the Song of Storms that drains the well is adult Link's
   *  lesson (songs not shuffled) and adult Link waits for the stones (the Door of Time closed). No stone's dungeon is
   *  then drawn behind the Well's door: it would wait for itself. */
  wellAdult?: boolean;
  /** (bug 731) King Zora keeps his Zora Tunic himself (quest rewards not shuffled) and nobody starts with it. An adult
   *  finds him in red ice, which Blue Fire from the Ice Cavern melts, or the end of the Water Temple. Behind the Water
   *  Temple's door the Cavern lies under the water that asks his own tunic, and behind the Shadow Temple's too while the
   *  Nocturne is no item: Sheik teaches it once that temple is done. No item can cure that, so the Cavern is never drawn
   *  there. */
  tunicWaits?: boolean;
  draw: number | bigint;
  placement: number;
  entrances: number;            // 0-3 legacy groups, 4 explicitly mixed
  entranceMix: boolean;         // a.entrance_mix
  ageless: number;              // a.ageless (a sum: 1, 2 the age-only items, 4 the tunics)
  noLogic: boolean;             // a.no_logic
  openForest: boolean;          // a.open_forest
  dekuShut: boolean;            // a.deku_shut
  wellShut: boolean;            // a.well_shut
  bossShuffle: boolean;         // a.boss_shuffle
  doorRules: boolean;
  nocturneFree: boolean;
  childTemples: readonly string[];   // child_temples()
  adultFinished: readonly string[];  // adult_finished()
}

/** main()'s Dungeon entrances: behind ({door: dungeon}, the groups' Maps joined in order), and what else main keeps
 *  of it for the bosses. Throws as main's sys.exit("Dungeon entrances: ...") would. */
export function dungeonEntrances(s: DoorSettings): { behind: Change; mixed: boolean; adultDoors: string[] } {
  const ageless = s.ageless || 0;
  let behind: Change = new Map();
  const mixed = s.entranceMix && ((ageless & 2) !== 0 || s.noLogic);
  const stonesFirst = !s.noLogic && (!s.doorRules || s.keepStonesChild);
  const adultDoors = ENTRANCE_ADULT_PASS.filter((d) => !(d === "InsideTheDekuTree" ? s.dekuShut : s.wellShut));
  // (bug 295) With the Well's door waiting for the three stones, no stone's dungeon behind it.
  const wellFits = s.wellAdult && !s.noLogic ? (door: string, dungeon: string) => !(door === WELL && STONE_DUNGEONS.includes(dungeon)) : null;
  const iceFits = s.tunicWaits
    ? (door: string, dungeon: string) => !(dungeon === "IceCavern" && (door === "WaterTemple" || (door === "ShadowTemple" && !s.nocturneFree))) : null;
  const both = (f: ((door: string, d: string) => boolean) | null) =>
    wellFits === null ? f : f === null ? wellFits : (door: string, d: string) => f(door, d) && wellFits(door, d);
  const childPool = (items: boolean, shut = false): string[] => s.noLogic
    ? (ENTRANCE_CHILD as readonly string[]).concat([JABU, SPIRIT])
    : entranceChildPool(s.doorRules || shut, s.openForest, items, true, adultDoors, !(shut && !s.doorRules));
  if (s.entrances === 4 && !mixed) {
    // No cross-age items. Only the cavern accepts both ages and has a
    // verified adult completion route. Keep the other child doors together.
    const cavern = "DodongoCavern";
    if (stonesFirst) {
      // Without cross-age items the cavern is the only cross-age route.
      // It has to stay child-reachable until the three stones are collected.
      behind = entranceShuffle(s.draw, ENTRANCE_ADULT, s.nocturneFree, "-mixed-adult", iceFits);
      const children = childPool(false, true).filter(d => d !== SPIRIT);
      for (const [door, target] of entranceShuffle(s.draw, children, s.nocturneFree, "-mixed-child",
        both((door, dungeon) => entranceChildFits(door, dungeon, adultDoors)))) behind.set(door, target);
      return { behind, mixed: true, adultDoors };
    }
    if (!s.doorRules || !s.adultFinished.includes(cavern))
      throw new Error("Mixed requires an adult route through Dodongo's Cavern and the Door of Time");
    const adults = [...ENTRANCE_ADULT, cavern];
    behind = entranceShuffle(s.draw, adults, s.nocturneFree, "-mixed-adult", iceFits);
    const children = childPool(false, true).filter(d => d !== cavern && d !== SPIRIT);
    for (const [door, target] of entranceShuffle(s.draw, children, s.nocturneFree, "-mixed-child", both(null)))
      behind.set(door, target);
    return { behind, mixed: true, adultDoors };
  }
  if (mixed) {
    const doors = (ENTRANCE_ADULT as readonly string[]).concat(childPool(true, !!stonesFirst));
    const finished = [...new Set([...s.childTemples, ...s.adultFinished])];
    // Tree and Jabu already reject adult entrances in entranceFits.
    behind = entranceMixed(s.draw, doors, (ageless & 4) !== 0, s.nocturneFree, s.noLogic, adultDoors,
      stonesFirst ? finished!.filter(d => d !== "DodongoCavern") : finished,
      iceFits === null ? wellFits : (door, d) => iceFits(door, d) && (wellFits === null || wellFits(door, d)));
  }
  const pools: Record<number, ("adult" | "child")[]> = { 1: ["adult"], 2: ["child"], 3: ["adult", "child"] };
  for (const which of mixed ? [] : (pools[s.entrances] ?? [])) {
    const group = which === "adult" ? ENTRANCE_ADULT.slice() as string[] : childPool((ageless & 2) !== 0, true);
    if (!group.length) continue;
    let keptFrom: ((door: string, d: string) => boolean) | null =
      which === "adult" ? iceFits : s.noLogic || (ageless & 2) || !adultDoors.length ? null : (door, d) => entranceChildFits(door, d, adultDoors);
    if (group.includes(SPIRIT) && !s.noLogic) {
      const also = keptFrom;
      keptFrom = (door, d) => entranceSpiritFits(door, d, adultDoors) && (also === null || also(door, d));
    }
    if (which === "child") keptFrom = both(keptFrom);
    for (const [k, v] of entranceShuffle(s.draw, group, s.nocturneFree, which === "adult" ? "" : "-child", keptFrom)) behind.set(k, v);
  }
  return { behind, mixed, adultDoors };
}

/** main()'s Boss shuffle ({} when a.boss_shuffle is off), from dungeonEntrances' result */
export function bossFights(s: DoorSettings, behind: Change, adultDoors: readonly string[]): Change {
  if (!s.bossShuffle) return new Map();
  const ageless = s.ageless || 0;
  const doorsExact = !s.noLogic;
  const movedTo = new Map<string, string>();
  if (doorsExact) for (const [door, dungeon] of behind) if (door !== dungeon) movedTo.set(dungeon, door);
  const adultThrough = (door: string) => isIn(ENTRANCE_ADULT, door) || door === "DodongoCavern" || door === SPIRIT || adultDoors.includes(door);
  const whoDoes = (dungeon: string, door: string) => isIn(ENTRANCE_ADULT, dungeon) ? (adultThrough(door) ? "adult" : "child")
    : dungeon === "DodongoCavern" ? (isIn(ENTRANCE_ADULT, door) ? "adult" : adultThrough(door) ? "either" : "child") : "child";
  const bossMix = !s.noLogic;
  const childRooms = BOSS_CHILD.filter((room) => !movedTo.has(room) || whoDoes(room, movedTo.get(room)!) !== "adult");
  return bossShuffle(s.draw, (s.doorRules && s.openForest) || s.noLogic, s.nocturneFree, behind,
                     bossMix, bossMix && (ageless & 2) !== 0, (ageless & 4) !== 0, childRooms);
}
