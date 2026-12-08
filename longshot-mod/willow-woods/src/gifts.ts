// A character's gift (a lesson, a game's prize, a Business Scrub's sale) ticked on the Checks page. A gift is no actor of a
// map, so the game keeps no flag for it: Willow Woods's game code set one of its own when the gift's item came
// (host/hos_main.c oot_tracker_item: the item, near the check's place), which nothing does in Longshot, and no gift was
// ever ticked (the owner, 2026-12-08, seed 1305684517: "i dont think the adult windmill guy check is working"; their save
// had the windmill's Farore's Wind and its scene played). Here, as Willow Woods did: an item the game gives (not a
// pick-up or a sale) that a gift of the seed gives, with Link in the gift's map within NEAR metres of it, ticks that gift;
// the one gift left that gives it, anywhere, when it is given by no other check (giftOnce). The record is the mod's,
// kept with the save slot (storage.save). A save from before it: a giftOnce gift whose item the save has (IsGet.<item>)
// is taken as done when the save loads. Through Longshot's mod API (by the MagicBeanDev team and Longshot's
// contributors).

import { flags, state } from "longshot/game";
import { granted } from "longshot/items";
import { save } from "longshot/storage";
import player from "longshot/player";
import log from "longshot/log";
import { familyOf } from "./progressive.ts";

export interface Gift { id: string; name: string; gift: string; giftOnce?: boolean; folder?: string; face?: [number, number, number] }

export const NEAR = 60;   // (metres: Willow Woods's OOT_CHECK_NEAR)
const KEY = "gifts";
// (how the game gives a gift's item: anything but a pick-up, a sale or an item's own use)
const NOT_GIFT = new Set(["pickedUp", "bought", "sold", "used", "putBack", "borrowed", "broke"]);

/** Whether an item given is what a gift gives: the same, or with Progressive items one of its family. */
export function sameGive(gives: string, item: string, progressive: boolean): boolean {
  if (gives === item) return true;
  if (!progressive) return false;
  const f = familyOf(gives);
  return f >= 0 && f === familyOf(item);
}

/** The gift an item given ticks: of the gifts not done that give it, the nearest in Link's map (its folder) within
 *  NEAR; else the only one left anywhere when it is giftOnce. Null: none. */
export function giftFor(list: readonly Gift[], done: ReadonlySet<string>, item: string, map: string | null,
  link: { x: number; y: number; z: number } | null, progressive: boolean): Gift | null {
  const open = list.filter((g) => !done.has(g.id) && sameGive(g.gift, item, progressive));
  const folder = map ? map.split("_")[0] : null;
  let best: Gift | null = null, nearest = Infinity;
  if (folder && link) {
    for (const g of open) {
      if (g.folder !== folder || !g.face) continue;
      const away = Math.hypot(g.face[0] - link.x, g.face[1] - link.y, g.face[2] - link.z);
      if (away <= NEAR && away < nearest) { best = g; nearest = away; }
    }
  }
  if (!best && open.length === 1 && open[0].giftOnce) best = open[0];
  return best;
}

/** The check a grant of this mod's pieces.ts gave the seed's item for (its key "swap:<seed>:<id>": an ocarina a gift
 *  holds, which the game gives under a name Longshot has no room for); null: another grant. */
export function swapOf(key: string): string | null {
  const m = /^swap:[^:]*:([0-9a-f]{16})$/.exec(key);
  return m ? m[1] : null;
}

let gifts: Gift[] = [];
let ids = new Set<string>();
const done = new Set<string>();
let changed = 0;
let progressive = false;

/** Whether a gift is done; null: not a gift. */
export function giftDone(id: string): boolean | null { return ids.has(id) ? done.has(id) : null; }
export function giftsVersion(): number { return changed; }

function keep(): void {
  try { save.set(KEY, [...done]); } catch (e) { log.warn(`gifts: the record not kept: ${e}`); }
}

function load(): void {
  done.clear();
  let mended = 0;
  try {
    const v = save.get(KEY);
    if (Array.isArray(v)) for (const id of v) if (typeof id === "string" && ids.has(id)) done.add(id);
  } catch (e) { log.warn(`gifts: the slot's record could not be read: ${e}`); }
  for (const g of gifts) {   // (a save that got a giftOnce gift's item before the record, or before this mod)
    if (!g.giftOnce || done.has(g.id)) continue;
    try { if (flags.has(`IsGet.${g.gift}`) && flags.get(`IsGet.${g.gift}`) === 1) { done.add(g.id); mended++; } } catch { /* (no game data yet) */ }
  }
  if (mended) { keep(); log.info(`gifts: ${mended} gifts the save already has the item of taken as done`); }
  changed++;
}

/** Starts it for the seed's gifts (none: nothing to do). */
export function startGifts(list: readonly Gift[], isProgressive: boolean): void {
  if (!list.length) return;
  gifts = [...list];
  ids = new Set(list.map((g) => g.id));
  progressive = isProgressive;
  load();
  save.loaded.on(() => load());
  granted.on((e: { item: string; mod: string | null; key: string | null; reason: string }) => {
    let g: Gift | null = null;
    const swapped = e.mod !== null && e.key ? swapOf(e.key) : null;
    if (swapped) g = gifts.find((x) => x.id === swapped && !done.has(x.id)) ?? null;
    else if (e.mod === null && !NOT_GIFT.has(e.reason)) {
      let map: string | null = null;
      try { map = state().map; } catch { map = null; }
      g = giftFor(gifts, done, e.item, map, player.state()?.position ?? null, progressive);
    }
    if (!g) return;
    done.add(g.id);
    changed++;
    keep();
    log.info(`gifts: ${g.name}: done (${e.item} given, ${e.reason})`);
  });
  log.info(`gifts: ${list.length} gifts ticked on the Checks page when their item comes`);
}
