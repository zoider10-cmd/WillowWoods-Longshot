// The Gossip Stones heard: a hint shows in the tracker (the Hints tab, an area's "hint / hero / foolish" word, a check's
// "Hint:") only once a stone that says it was heard, as Willow Woods' Tracker did (host/hos_main.c oot_stone_heard; the
// willow-woods mod's src/hints.ts). The stones' flow is patched (declare_texts.ts) so a stone
// talked to sets the game's flag GossipStone_NaviTalk_Temporary just before it says its line; seen set here, it is put
// out and the stone of the seed nearest Link in his map (within NEAR metres) is heard. The stones heard are kept with
// the save slot (storage.save "heard"), so they go back with the game when an older save is loaded; never in the plan or
// a restart setting.

import { flags, state, update } from "longshot/game";
import player from "longshot/player";
import { keepRecord, recordOf, saveLoaded } from "./saveseed.ts";
import log from "longshot/log";

import { HEARD_FLAG } from "./texts.ts";
import { seedUpdate } from "./seedplay.ts";
export { HEARD_FLAG };
/** How near Link a stone must be to be the one heard, metres (host/hos_main.c OOT_STONE_NEAR). */
export const NEAR = 8;
const KEY = "heard";

/** A stone of the seed: its name, its map folder, its place and its words (rando_hints.txt's line). */
export interface Stone { name: string; folder: string; at: [number, number, number]; words: string }

/** The stones of rando_hints.txt (`<name>|<folder>|<x y z>|<words>`), each line one stone. */
export function readStones(text: string | null | undefined): Stone[] {
  const out: Stone[] = [];
  for (const line of (text ?? "").split(/\r\n|\r|\n/)) {
    if (!line.trim() || line.startsWith("#")) continue;
    const parts = line.split("|");
    if (parts.length < 4) continue;
    const at = parts[2].trim().split(/\s+/).map(Number);
    if (at.length !== 3 || !at.every(Number.isFinite)) continue;
    out.push({ name: parts[0], folder: parts[1], at: [at[0], at[1], at[2]], words: parts.slice(3).join("|").trim() });
  }
  return out;
}

/** The stone of `list` nearest a place in a map (the map's folder: its name to the first "_"), within NEAR; else null. */
export function nearestStone(list: readonly Stone[], map: string | null, at: { x: number; y: number; z: number }): Stone | null {
  const folder = map ? map.split("_")[0] : "";
  let best: Stone | null = null, away = NEAR * NEAR;
  for (const s of list) {
    if (s.folder !== folder) continue;
    const d = (s.at[0] - at.x) ** 2 + (s.at[1] - at.y) ** 2 + (s.at[2] - at.z) ** 2;
    if (d <= away) { away = d; best = s; }
  }
  return best;
}

/** The hints a stone heard says (by their words: a hint said by two stones is heard from either). */
export function heardOf<H extends { words: string }>(hints: readonly H[], stones: readonly Stone[], heard: ReadonlySet<string>): H[] {
  const said = new Set(stones.filter((s) => heard.has(s.name)).map((s) => s.words));
  return hints.filter((h) => said.has(h.words));
}

/** heardOf, each hint with the stone Link heard it from in place of the first that says it (bug 1222): of two heard, the
 *  one heard first (`heard` is in the order they were heard, the save's record too). */
export function heardFrom<H extends { words: string; stone: string; folder: string }>(hints: readonly H[], stones: readonly Stone[], heard: ReadonlySet<string>): H[] {
  const from = new Map<string, Stone>();
  for (const name of heard) for (const s of stones) if (s.name === name && !from.has(s.words)) from.set(s.words, s);
  return heardOf(hints, stones, heard).map((h) => { const s = from.get(h.words); return s ? { ...h, stone: s.name, folder: s.folder } : h; });
}

let stones: readonly Stone[] = [];
const heard = new Set<string>();
let version = 0;
let pending = false;
let started = false;
let onChange: () => void = () => {};

export const heardStones = (): ReadonlySet<string> => heard;
export const heardVersion = (): number => version;

function load(): void {
  heard.clear();
  try {
    const v = recordOf(KEY);
    if (Array.isArray(v)) for (const n of v) if (typeof n === "string") heard.add(n);
  } catch (e) { log.warn(`hints: the slot's stones heard not read: ${e instanceof Error ? e.message : String(e)}`); }
  version++;
  log.info(`hints: ${heard.size} Gossip Stones heard in this slot`);
  onChange();
}

function step(): void {
  if (!stones.length) return;
  let set = false;
  try { set = flags.get(HEARD_FLAG) === 1; } catch { return; }
  if (!set) { pending = false; return; }
  if (!pending) {
    pending = true;
    let s: Stone | null = null;
    try {
      const p = player.state()?.position;
      s = p ? nearestStone(stones, state().map ?? null, p) : null;
    } catch { s = null; }
    if (!s) log.info("hints: a Gossip Stone talked to, but none of the seed's is near Link");
    else if (!heard.has(s.name)) {
      heard.add(s.name);
      version++;
      try { keepRecord(KEY, [...heard]); } catch (e) { log.warn(`hints: the stones heard not kept: ${e instanceof Error ? e.message : String(e)}`); }
      log.info(`hints: Gossip Stone ${s.name} heard`);
      onChange();
    }
  }
  // (Longshot refuses a flag write outside play: put out only in play, asked again next frame)
  try { const st = state(); if (st.mode === "play" && !st.loading) flags.set(HEARD_FLAG, 0); } catch { /* (next frame) */ }
}

/** The seed's stones (rando_hints.txt) to listen for; the first call starts the listening. `changed` is told whenever
 *  the stones heard change (one heard, a save loaded). */
export function startHeard(text: string | null | undefined, changed: () => void): void {
  stones = readStones(text);
  onChange = changed;
  if (!started) {
    started = true;
    try {
      saveLoaded.on(load);
      seedUpdate.on(step);
    } catch (e) {
      // (a test's own copy of the page, with no storage: no stone is heard there)
      log.warn(`hints: the stones heard not followed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  load();
}

/** Of the seed's hints, those a stone heard says (this seed's stones, this slot's heard), each with that stone. */
export function heardNow<H extends { words: string; stone: string; folder: string }>(hints: readonly H[]): H[] {
  return heardFrom(hints, stones, heard);
}
