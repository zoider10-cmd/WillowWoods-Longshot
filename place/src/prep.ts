// From the rule making to place(): rando_seed.py main() 14852-14936 (frozen at Hookshot ef7532a2, placement 64), the
// steps between the key tags (done in logic/src/needs.ts) and the call: Triforce Hunt's pieces (triforce_take 6726,
// triforce_holds 6738), the test pins (read_pins' lines given: pin_groups 9459, pin_carve, pin_many_holds 9406,
// pin_spot), what the spots may hold with the dungeon items anywhere (the caps, anywhere_holds 569, boss_key_fits 1684),
// anywhere_even, the bound groups, and place()'s generator ("stage2:...", made at 14267).

import { PyRandom } from "../../rng/random.ts";
import { cmpList, cmpStr, Either, FS, NONE_FS, PyMap, type Rec, type Rule, waysOf } from "../../logic/src/py.ts";
import { CELL_POTS, EARLIER_MAP, LATER_MAP } from "../../logic/src/twomaps.ts";
import type { Consts, Made, Spot } from "../../logic/src/needs.ts";
import { type PlaceArgs, type PlaceSpot, type PlaceState } from "./place.ts";

/** a test pin's line: (area, where: a spot's position as the spoiler writes it, or its start; item) */
export type Pin = [string, string, string];

/** Python's repr of a float (positions are round(x, 1) of float32s: no exponents) */
export function pyFloat(x: number): string {
  if (Object.is(x, -0)) return "-0.0";
  if (Number.isInteger(x) && Math.abs(x) < 1e16) return x.toFixed(1);
  return String(x);
}
/** Python's str() of a spot's fifth field: a gift's name, or a position (a tuple of floats) */
export function pyStr(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number") return pyFloat(v);
  if (Array.isArray(v)) return v.length === 1 ? `(${pyStr(v[0])},)` : `(${v.map(pyStr).join(", ")})`;
  if (v === null || v === undefined) return "None";
  throw new Error("pyStr: a value of a kind not known");
}

export class SeedStop extends Error {}   // (Python's sys.exit in main: nothing written)

export interface Prepared {
  args: PlaceArgs;
  state: PlaceState;
  rng: PyRandom;
  /** the stage2 generator's seed text */
  seedText: string;
  /** a spot whose junk a Triforce piece took the place of: the junk */
  triforceWas: PyMap<string>;
  pinned: Array<[FS, FS]>;
}

/** main() from 14852 to place()'s call. made: makeNeeds' result (its spots are changed in place: the pieces). draw:
 *  seed_drawn(seed, try). settings: main's `a`. pins: read_pins()' lines ([] with no pin file). */
export function prepare(C: Consts, made: Made, settings: Rec, which: number, keysMode: number, draw: number | bigint, pins: Pin[]): Prepared {
  const c = <V>(name: string): V => {
    if (!(name in C)) throw new Error("no constant " + name);
    return C[name] as V;
  };
  const a = settings as Record<string, any>;
  const P = made.place, spots = P.spots, PROGRESSION = made.progression, logic = made.logic;
  const TOKEN = c<string>("TOKEN"), TRIFORCE_ITEM = c<string>("TRIFORCE_ITEM");
  const BOSS_HEARTS = c<PyMap<unknown>>("BOSS_HEARTS");
  const MAPS_LOOSE = c<FS>("MAPS_LOOSE");
  // (items_as_placed's `loose`: the maps and compasses Anywhere, the Boss Keys' and the small keys' own names)
  const loose = (a.maps === 1 ? MAPS_LOOSE : NONE_FS).or([...P.bossTags.values()]).or([...P.smallTags.values()]);
  let holds: PyMap<FS> = new PyMap(P.holds);
  const noWay = new Set([...P.noWay, ...CELL_POTS]);   // (these four can be had, and hold as little: needs.ts)

  // ---- Triforce Hunt: its pieces in the places of junk that takes part (triforce_take) ----
  const triforceWas = new PyMap<string>();
  if (a.triforce) {
    const junk = (i: string): boolean => !PROGRESSION.has(i) && i !== TOKEN && (i.startsWith("TBox_Rupee_") || i.includes("Bundle"));   // (junk_holds 6369)
    const rank = (i: string): number => (i.includes("Rupee_Green") ? 0 : i.includes("Rupee_Blue") ? 1 : i.includes("Rupee_Red") ? 2 : i.includes("Rupee") ? 3 : 4);
    const able = [...spots].filter(([, s]) => !s[3] && junk(s[1]) && !(s[2] !== null && ((which === 1 && s[2]) || (which === 2 && !s[2])))).map(([h]) => h);
    if (able.length < a.triforce) {
      throw new SeedStop(`Triforce Hunt: ${a.triforce} pieces, and only ${able.length} rupees and ammo take part for them to take the places of`);
    }
    const take = able.map((h) => ({ h, r: rank(spots.get(h)![1]) })).sort((x, y) => x.r - y.r || cmpStr(x.h, y.h)).slice(0, a.triforce);   // (hex text of one width: the ints' order)
    for (const { h } of take) {
      triforceWas.set(h, spots.get(h)![1]);
      spots.get(h)![1] = TRIFORCE_ITEM;
    }
  }

  // ---- test pins ----
  const MAPS = c<FS>("MAPS_LOOSE");
  const pinItem = (item: string): [string, string | null] => {   // (pin_item 9392)
    const at = item.indexOf("@");
    if (at >= 0 && MAPS.has(item.slice(0, at))) return [item.slice(0, at), item.slice(at + 1)];
    return [item, null];
  };
  const pinMany = (item: string): boolean => !pinItem(item)[1] && [...spots.values()].filter((s) => s[1] === item).length > 1;
  const sortedHashes = [...spots.keys()].sort(cmpStr);
  const pinSpot = (area: string, where: string): string => {   // (pin_spot)
    let found = sortedHashes.filter((h) => spots.get(h)![0] === area && pyStr(spots.get(h)![5]) === where);
    if (!found.length) found = sortedHashes.filter((h) => spots.get(h)![0] === area && pyStr(spots.get(h)![5]).startsWith(where));
    if (found.length !== 1) throw new SeedStop(`test pin ${area} | ${where}: ${found.length} spots match (one is needed)`);
    return found[0];
  };
  const pinned: Array<[FS, FS]> = [];   // (pin_groups)
  for (const [area, where, item] of pins) {
    if (pinItem(item)[1] || pinMany(item)) {
      if (!pinItem(item)[1]) pinSpot(area, where);   // (Python names its spot in what it prints: a missing one stops)
      continue;
    }
    pinned.push([new FS([item]), new FS([pinSpot(area, where)])]);
  }
  const pinnedSpots = new Set(pinned.flatMap(([, w]) => w.a));

  // ---- the dungeon items anywhere: what each spot may hold (caps, anywhere_holds) ----
  if (loose.size) {
    const caps = new Map<string, FS | null>();
    for (const t of new Set(P.bossTags.values())) {
      const d = t.split("@")[1];
      if (BOSS_HEARTS.has(d)) {
        const n = P.bossNeed(d);
        if (n instanceof Either) throw new Error("boss_need gave an Either: frozenset() of it is not ported");
        caps.set(t, n);
      } else caps.set(t, null);
    }
    for (const [t, cap] of [...caps]) {   // (Dungeon entrances: a moved dungeon's boss asks for its door too, its fewest-item way)
      const d = t.split("@")[1].split("#")[0];
      if (cap !== null && P.doorOf.has(d)) {
        const through = P.doorAccess.get(P.doorOf.get(d)!);
        if (through === null || through === undefined) throw new Error("door_access of " + d + " is None");
        const ways = [...waysOf(through)];
        let best = ways[0];
        for (const w of ways.slice(1)) if (w.size < best.size || (w.size === best.size && cmpList(w.a, best.a) < 0)) best = w;
        caps.set(t, cap.or(best));
      }
    }
    // anywhere_holds (569) at placement 64: every kind of spot may hold them (drop_holds; ANYWHERE_ALL_FROM)
    const every = new FS([...spots.values()].map((s) => s[1]));
    const DROP_KINDS = c<string[]>("DROP_KINDS"), JUNK_ONLY = new Set([...c<string[]>("JUNK_ONLY"), ...EARLIER_MAP]), AFTER_WATER = new Set(c<string[]>("AFTER_WATER"));
    const fitsCap = (need: Rule | null | undefined, cap: FS | null): boolean =>   // (boss_key_fits 1684)
      cap === null ? true : need === null || need === undefined ? false : waysOf(need).some((w) => cap.sup(w));
    const out = new PyMap(holds);
    for (const [h, s] of spots) {
      // (a check with no way for whoever is sent there keeps its junk-only list: made.place.noWay)
      if ((DROP_KINDS.includes(s[4]) || s[4] === "piece") && out.has(h) && !JUNK_ONLY.has(h) && !noWay.has(h)) out.set(h, out.get(h)!.or(loose));
      if (caps.size && logic) {
        let unfit = [...caps].filter(([, cap]) => !fitsCap(made.needs.get(h), cap)).map(([t]) => t);
        const after = AFTER_WATER.has(h) ? ["WaterTemple"] : LATER_MAP.get(h) ?? [];   // (the key of a temple it waits for)
        if (after.length) unfit = [...unfit, ...[...caps.keys()].filter((t) => after.includes(t.split("@")[1].split("#")[0]))];
        if (unfit.length) out.set(h, (out.get(h) ?? every).minus(unfit));
      }
    }
    holds = out;
  }
  if (a.triforce) {   // (triforce_holds: a piece only where it can be held yet)
    const every = new FS([...spots.values()].map((s) => s[1]));
    const NOT_YET = c<string[]>("TRIFORCE_NOT_YET"), DROPS = c<string[]>("TRIFORCE_DROPS");
    for (const [h, s] of spots) {
      if (NOT_YET.includes(s[4])) holds.set(h, (holds.get(h) ?? every).minus([TRIFORCE_ITEM]));
      else if (DROPS.includes(s[4]) && holds.has(h) && !noWay.has(h)) holds.set(h, holds.get(h)!.or([TRIFORCE_ITEM]));
    }
  }
  if (holds.size && pinnedSpots.size) for (const h of pinnedSpots) holds.delete(h);
  if (pins.length) {   // (pin_many_holds: a pinned item many spots hold, its spot holds that item alone)
    for (const [area, where, item] of pins) if (!pinItem(item)[1] && pinMany(item)) holds.set(pinSpot(area, where), new FS([item]));
  }

  // ---- place()'s arguments (14921) ----
  const carve = (groups: Array<[FS, FS]>): Array<[FS, FS]> => {   // (pin_carve)
    const items = pinned.flatMap(([i]) => i.a), where = pinned.flatMap(([, w]) => w.a);
    return groups.map(([its, hashes]) => [its.minus(items), hashes.minus(where)]);
  };
  const groups: Array<[FS, FS]> = [];
  if (a.songs === 1) groups.push([new FS(c<string[]>("SONG_ITEMS")), new FS(P.lessons)]);
  if (a.dungeon_rewards) groups.push([new FS(c<string[]>("REWARD_ITEMS")), new FS(P.endings)]);
  const bound = [...carve(groups), ...pinned];
  const placeSpots = new PyMap<PlaceSpot>();
  for (const [h, s] of spots) placeSpots.set(h, [s[0], s[1], s[2], s[3]]);
  const args: PlaceArgs = {
    spots: placeSpots, which, keysMode, needs: logic ? made.needs : null, bound: bound.length ? bound : null,
    only: P.lessonOnly, apart: a.songs === 2 ? new FS(P.lessons) : NONE_FS, holds: holds.size ? holds : null,
    fixedLight: made.fixedLight, counted: made.counted, fixedMore: [...made.keptTokens, ...made.fixedQuests],
    loose, even: loose.minus(PROGRESSION), onlyMisses: true,
  };
  const state: PlaceState = {
    progression: PROGRESSION, masterShuffled: P.masterShuffled, kingZora: made.kingZora, token: TOKEN, triforceItem: TRIFORCE_ITEM,
    dungeonItems: c<string[]>("DUNGEON_ITEMS"), tokenCounts: c<number[]>("TOKEN_COUNTS"), tokenWord: c<string>("TOKEN_WORD"),
    countsAs: c<PyMap<string>>("COUNTS_AS"), ruto: c<string>("RUTO"),
  };
  const seedText = `stage2:${draw}:${which}:${Math.min(keysMode, 1)}${a.event_chests ? ":events" : ""}${logic ? ":logic" : ""}` +
    `${a.songs === 2 ? ":songs2" : a.songs ? ":songs" : ""}`;
  return { args, state, rng: new PyRandom(seedText), seedText, triforceWas, pinned };
}

export type { Spot };
