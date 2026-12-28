// The Tracker's and the Checks page's rule of every check (rando_seed.py at Hookshot ef7532a2, main 16959-16968 and the
// rules check_lines is given, 16975-16992): place()'s rules with a moved Boss Key asked for where the boss's room or
// ending waits for it, a bottle for a Gold Skulltula in bean soil, and fit_rule's cut to what the Tracker reads. The
// letters each rule is written in (rule_text) are exported too, for the mod's reader (logic.ts). Hashes are hex text.

import { cmpList, cmpStr, each, either, Either, FS, PyMap, type Rule } from "../../logic/src/py.ts";
import { tokenCount } from "../../logic/src/rules.ts";
import { castleGift, giftHash, type Made } from "../../logic/src/needs.ts";
import { LATER_MAP } from "../../logic/src/twomaps.ts";
import type { Consts } from "./consts.ts";

/** key_codes(way) (10589) */
export function keyCodes(C: Consts, way: FS): string[] {
  const FOLDERS = C.list<string>("DUNGEON_FOLDERS"), SMALL = C.str("SMALL_KEY"), BOSS = C.str("BOSS_KEY");
  const out = new Set<string>();
  for (const word of way.a) {
    if (!word.includes("@")) continue;
    const item = word.split("@")[0], owner = word.split("@")[1].split("#")[0];
    if (FOLDERS.includes(owner) && (item === SMALL || item === BOSS)) out.add((item === SMALL ? "K" : "B") + FOLDERS.indexOf(owner));
  }
  return [...out].sort(cmpStr);
}

/** rule_text(way) (10602): one way of a rule as the Tracker's file writes it */
export function ruleText(C: Consts, way: FS): string {
  const codes = [...C.map<string>("CHECK_CODES")].filter(([item]) => way.has(item)).map(([, code]) => code);
  // Three final rule words missing from the frozen CHECK_CODES table.
  if (way.has("TBox_Shield_Deku")) codes.push("DS");
  if (way.has("Item_Bottle_Milk")) codes.push("ML");
  if (way.has("Item_Arrow_Light")) codes.push("LA");
  const tokens = way.a.map((w) => tokenCount(w) ?? 0).sort((x, y) => x - y).filter((n) => n).map((n) => "T" + n);
  return [...codes, ...tokens, ...keyCodes(C, way)].join(",") || "-";
}

/** a whole rule as the Tracker's line has it: its ways by "/" */
export function ruleLine(C: Consts, need: Rule): string {
  return (need instanceof Either ? need.ways : [need]).map((w) => ruleText(C, w)).join("/");
}

/** fit_rule(need) (10607): no more ways than the Tracker reads (CHECK_NEED letters), the fewest-item ways first */
export function fitRule<R extends Rule | null>(C: Consts, need: R): Rule | null {
  if (!(need instanceof Either)) return need;
  const kept: FS[] = [];
  let size = -1;
  for (const way of [...need.ways].sort((x, y) => x.size - y.size || cmpList(x.a, y.a))) {
    const text = ruleText(C, way).length + 1;
    if (kept.length && size + text > C.num("CHECK_NEED")) {
      // A longer variant can carry a shortcut group. Keep it unless it
      // crowds out a distinct route, then free only as much space as needed.
      if (kept.some(k => k.lt(way))) continue;
      let available = C.num("CHECK_NEED") - size;
      const remove: number[] = [];
      for (let i = kept.length - 1; i > 0 && available < text; i--) {
        if (!kept.some(k => k.lt(kept[i]))) continue;
        remove.push(i);
        available += ruleText(C, kept[i]).length + 1;
      }
      if (available < text) continue;
      for (const i of remove) kept.splice(i, 1);
      size = C.num("CHECK_NEED") - available;
    }
    kept.push(way);
    size += text;
  }
  return either(kept);
}

export interface TrackerInput {
  freeBridge?: boolean;
  freeCastle?: boolean;
  needs: PyMap<Rule | null>;           // place()'s needs (the joined spots' too)
  gives: PyMap<string>;                // after the after-place step
  owners: PyMap<string>;
  skullDrops: PyMap<string>; potDrops: PyMap<string>;
  fights: PyMap<string>;               // Boss shuffle's {room: boss} (empty without it)
  bosses: PyMap<string>;               // a boss's Heart Container's hash -> its dungeon
  gifts: PyMap<string>;                // a gift's hash -> its key (the shelves too), in main's order
  shelves: string[];
  soil: Set<string>;                   // the Gold Skulltulas in bean soil (about[h]["soil"])
  took: string[];                      // the Gold Skulltulas taking part (able, with Gold Skulltulas on)
  pots: string[];                      // the pots taking part, in main's order
  pieces: string[];                    // every lying piece, container, the sun's and Ruto's place, in main's order
  /** a check that cannot be had in this seed (made.place.noWayHas): it gets no row. Asked after the check's rule. */
  noWay?: (h: string) => boolean;
  skullAsks: Made["skullAsks"];        // makeNeeds' skull_asks and heart_asks: main falls back to them (see README)
  heartAsks: Made["heartAsks"];
}

export type Kind = "chest" | "skull" | "pot" | "piece" | "gift" | "shelf";

export interface TrackerOutput {
  tneeds: PyMap<Rule | null>;
  rows: Record<Kind, Array<[string, Rule | null]>>;   // each kind's checks in the order check_lines is given them
}

const truthy = (r: Rule | null | undefined): r is Rule => r != null && (r instanceof Either || r.size > 0);

export function trackerRules(C: Consts, x: TrackerInput): TrackerOutput {
  const BOSS_KEY = C.str("BOSS_KEY"), BOTTLE = C.str("BOTTLE");
  const bossKeyTag = (d: string): string => `${BOSS_KEY}@${d}`;
  const fit = (r: Rule | null): Rule | null => fitRule(C, r);
  // (16959) the dungeons whose Boss Key moved
  const movedBoss = new Set<string>();
  for (const d of new Set(x.owners.values())) {
    for (const [h, o] of x.owners) {
      if ((x.gives.get(h) || x.skullDrops.get(h) || x.potDrops.get(h)) === BOSS_KEY && o === d) {
        movedBoss.add(d);
        break;
      }
    }
  }
  // (14739-14753) Boss shuffle: the rooms a check's bosses are fought from
  const bossRoom = new Map<string, string>();
  for (const [room, boss] of x.fights) if (room !== boss) bossRoom.set(boss, room);
  const bossWaits = new Map<string, string[]>();   // (story_waits 9683, and the Deku Tree's story)
  const STORY = C.map<string[]>("STORY_GIFTS");
  for (const g of [...C.list<Record<string, unknown>>("SONGS"), ...C.list<Record<string, unknown>>("GIFTS")]) {
    if (STORY.has(g.key as string)) bossWaits.set(giftHash(g.key as string), STORY.get(g.key as string)!);
  }
  for (const h of [...C.list<string>("AFTER_WATER"), C.str("SUN_ARROWS")]) bossWaits.set(h, ["WaterTemple"]);
  for (const [h, temples] of LATER_MAP) bossWaits.set(h, [...temples]);
  if (bossRoom.size) {
    for (const [h, key] of x.gifts) {
      if (x.freeBridge && key === "fairy_ocarina") continue;
      if (x.freeCastle && castleGift(key)) continue;
      if (C.list<string>("DEKU_STORY").includes(key)) bossWaits.set(h, [...(bossWaits.get(h) ?? []), "InsideTheDekuTree"]);
    }
  }
  const HEARTS = C.map<[string, string]>("BOSS_HEARTS");
  const bossGift = new Map<string, string>();
  for (const d of bossRoom.keys()) if (HEARTS.has(d)) bossGift.set(giftHash(HEARTS.get(d)![0]), d);
  const bossRoomsOf = (h: string): Set<string> => {
    const out = new Set<string>();
    if (!bossRoom.size) return out;
    for (const d of [x.bosses.get(h), bossGift.get(h), ...(bossWaits.get(h) ?? [])]) if (d !== undefined && bossRoom.has(d)) out.add(bossRoom.get(d)!);
    return out;
  };
  const trackedOwn = (n: Rule | null, d: string | undefined): Rule | null =>
    fit(d !== undefined && movedBoss.has(d) && n !== null ? each((w) => w.or([bossKeyTag(d)]), n) : n);
  const tracked = (h: string, n: Rule | null, d: string | undefined): Rule | null => {
    // The original boss identifies the reward. The shuffled room owns the key.
    const made = trackedOwn(n, d === undefined ? undefined : bossRoom.get(d) ?? d);
    if (!bossRoom.size) return made;
    const keys = [...bossRoomsOf(h)].filter((r) => movedBoss.has(r)).map(bossKeyTag);
    return made !== null && keys.length ? fit(each((w) => w.or(keys), made)) : made;
  };
  const endingOf = new Map<string, string>();
  for (const [d, [key]] of HEARTS) endingOf.set(giftHash(key), d);
  const trackedSoil = (h: string, n: Rule | null): Rule | null => (n !== null && x.soil.has(h) ? each((w) => w.or([BOTTLE]), n) : n);
  const tneeds = new PyMap<Rule | null>();
  for (const [h, n] of x.needs) tneeds.set(h, tracked(h, trackedSoil(h, n), endingOf.get(h)));

  // (16975-16992) the rule each check's line is written with
  const AGE_NEVER = C.fs("AGE_NEVER");   // (check_listed: placement >= AGE_NEVER_FROM)
  const rows: TrackerOutput["rows"] = { chest: [], skull: [], pot: [], piece: [], gift: [], shelf: [] };
  // (Python's `tneeds[h]`/`needs[h]`: a check with no rule is a KeyError there, and the seed maker stops; so here)
  const at = (m: PyMap<Rule | null>, h: string, what: string): Rule | null => {
    if (!m.has(h)) throw new Error(`the Tracker's rules: ${what} ${h} has no rule (Python: KeyError)`);
    return m.get(h)!;
  };
  // (a check that cannot be had in this seed is left off the Tracker: the owner, 2026-12-23. Its rule is made first,
  //  which is when a piece or pot that is no spot is found out)
  const off = (h: string): boolean => x.noWay !== undefined && x.noWay(h);
  for (const h of x.gives.keys()) if (!x.gifts.has(h) && !AGE_NEVER.has(h) && !off(h)) rows.chest.push([h, at(tneeds, h, "chest")]);
  for (const h of x.took) {
    const t = tneeds.get(h);
    const row: [string, Rule | null] = [h, truthy(t) ? t : fit(trackedSoil(h, x.skullAsks(h)))];
    if (!off(h)) rows.skull.push(row);
  }
  for (const h of x.pots) {
    // (a pot free from the start, an empty rule, is free on the Tracker too, as the logic has it. Python's `tneeds[h] or
    //  heart_asks(h)` gave it its area's ask, a Tracker later than the logic (Kokiri Sword for two Bottom of the Well
    //  pots: seed_options_sweep --random --pots, seed 118); the area's ask only for a pot with no rule. Pot shuffle Off
    //  has no pots, so no seed of the release line changes.)
    const t = tneeds.get(h);
    const row: [string, Rule | null] = [h, t != null ? t : x.heartAsks(h)];
    if (!off(h)) rows.pot.push(row);
  }
  for (const h of x.pieces) {
    const n = x.needs.get(h);
    const row: [string, Rule | null] = [h, tracked(h, truthy(n) ? n : x.heartAsks(h), x.bosses.get(h))];
    if (!off(h)) rows.piece.push(row);
  }
  const PLACES = C.map("GIFT_PLACES");
  for (const [h, key] of x.gifts) if (x.gives.has(h) && PLACES.has(key)) rows.gift.push([h, at(tneeds, h, "gift")]);
  for (const h of x.shelves) if (x.gives.has(h)) rows.shelf.push([h, at(x.needs, h, "shelf")]);
  return { tneeds, rows };
}
