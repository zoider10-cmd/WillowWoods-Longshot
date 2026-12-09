// The Gossip Stones' hints (Willow Woods's Tracker tab, its Gossip Stones row: gpu/vk/vk_menu.cpp tracker_stones_load,
// host/hos_main.c oot_stone_heard). The seed gives each stone's place and what it says (rando_hints.txt, copied into
// data/seed.json by tools/seed_to_mod.py), and its GossipStone flow sets the game's flag GossipStone_NaviTalk_Temporary
// just before a stone speaks (tools/rando/rando_seed.py stone_heard_flow; the seed mod's own file). Seen set here, it is
// put out and the stone nearest Link in his map (within NEAR) is heard. Willow Woods kept the stones heard in a file of
// the seed's; here they are kept with the save slot (storage.save), as the junk marks are.

import { flags, state, update } from "longshot/game";
import player from "longshot/player";
import { save } from "longshot/storage";
import log from "longshot/log";
import { inFolder } from "./goto.ts";

export interface Hint { name: string; folder: string; at: [number, number, number]; says: string }

export const HEARD_FLAG = "GossipStone_NaviTalk_Temporary";
const NEAR = 8;          // (host/hos_main.c OOT_STONE_NEAR)
const KEY = "hints";

let stones: readonly Hint[] = [];
const heard: string[] = [];   // (the stones' names, in the order first heard)
let changed = 0;
let pending = false;          // (a stone heard, its flag not put out yet: the write is refused outside play)

export function hintsVersion(): number { return changed; }
export function hintTotal(): number { return new Set(stones.map((s) => s.says)).size; }

/** What the stones heard say, each once, in the order first heard. */
export function heardLines(): string[] {
  const out: string[] = [];
  for (const name of heard) {
    const s = stones.find((h) => h.name === name);
    if (s && !out.includes(s.says)) out.push(s.says);
  }
  return out;
}

/** The stone of `list` nearest a place in a map, within NEAR; null none. */
export function nearestStone(list: readonly Hint[], map: string | null, at: { x: number; y: number; z: number }): Hint | null {
  let best: Hint | null = null, bestD = NEAR * NEAR;
  for (const s of list) {
    if (!inFolder(map, s.folder)) continue;
    const d = (s.at[0] - at.x) ** 2 + (s.at[1] - at.y) ** 2 + (s.at[2] - at.z) ** 2;
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

/** The area a hint names, as the area rows are named, lower case without "the ": 1 foolish to look in, 2 hinted (on
 *  the way of the hero, or an item found there); null for other words (rando_seed.py choose_hints' three kinds). */
export function hintArea(says: string): { area: string; mark: 1 | 2 } | null {
  let area: string | null = null, mark: 1 | 2 = 2;
  const fool = "They say that it is foolish to look in ", way = " is on the way of the hero.", found = " can be found in ";
  const lead = "They say that ";
  if (says.startsWith(fool)) { area = says.slice(fool.length); mark = 1; }
  else if (says.includes(way) && says.startsWith(lead)) area = says.slice(lead.length, says.indexOf(way));
  else if (says.includes(found)) area = says.slice(says.indexOf(found) + found.length);
  if (!area) return null;
  return { area: areaKey(area.replace(/\.$/, "")), mark };
}

export function areaKey(name: string): string {
  const k = name.toLowerCase();
  return k.startsWith("the ") ? k.slice(4) : k;
}

/** An area's mark from the hints heard: 0 none, 1 foolish, 2 hinted (hinted wins). */
export function areaHint(name: string, lines: readonly string[] = heardLines()): number {
  const key = areaKey(name);
  let mark = 0;
  for (const l of lines) { const h = hintArea(l); if (h && h.area === key) mark = Math.max(mark, h.mark); }
  return mark;
}

function load(): void {
  heard.length = 0;
  try {
    const v = save.get(KEY);
    if (Array.isArray(v)) for (const n of v) if (typeof n === "string" && !heard.includes(n)) heard.push(n);
  } catch (e) { log.warn(`hints: the slot's stones could not be read: ${e}`); }
  changed++;
}

function step(): void {
  if (stones.length === 0) return;
  let set = false;
  try { set = flags.has(HEARD_FLAG) && flags.get(HEARD_FLAG) === 1; } catch { return; }
  if (!set) { pending = false; return; }
  if (!pending) {
    pending = true;
    const p = player.state()?.position;
    const s = p ? nearestStone(stones, state().map, p) : null;
    if (!s) log.info("hints: a Gossip Stone talked to, but none of the seed's is near Link");
    else if (!heard.includes(s.name)) {
      heard.push(s.name);
      changed++;
      try { save.set(KEY, [...heard]); } catch (e) { log.warn(`hints: not kept: ${e}`); }
      log.info(`hints: Gossip Stone ${s.name} heard`);
    }
  }
  // (bug 270: Longshot refuses a flag write outside play, and a write each frame through a talk filled the log: only in play)
  try { const st = state(); if (st.mode === "play" && !st.loading) flags.set(HEARD_FLAG, 0); } catch { /* (asked again next frame) */ }
}

export function startHints(list: readonly Hint[]): void {
  stones = list;
  load();
  save.loaded.on(() => load());
  update.on(step);
}

/** The most characters of a heard line on one row of the Tracker's Gossip Stones list: each row is drawn whole, as
 *  Longshot's own wrapping counted "They say that a Bomb Bag can be found in Zora's Domain." one row high while it took
 *  two, and the next line was drawn over its second (the owner's picture, 2026-12-08, bug 259). The panel holds about 56. */
export const HINT_ROW = 46;

/** The words broken into rows of at most `width` characters (a longer word stays whole, on its own row). */
export function hintRows(words: string, width = HINT_ROW): string[] {
  const rows: string[] = [];
  for (const w of words.split(/\s+/).filter(Boolean)) {
    const last = rows.length - 1;
    if (last >= 0 && rows[last].length + 1 + w.length <= width) rows[last] += " " + w;
    else rows.push(w);
  }
  return rows;
}
