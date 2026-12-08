// Shuffle the Master Sword (rando_master_sword, tools/rando/rando_seed.py MASTER_GIFT): the sword is an item of the shuffle
// and the first trip through time a check, the pedestal's. No placement of the game's gives it (a gift of the first trip),
// so on Longshot nothing gave its item and the Checks page never marked it. Willow Woods's game code gave it as the trip
// was asked for (host/hos_main.c oot_pedestal_give). Here, through Longshot's mod API (by the MagicBeanDev team and
// Longshot's contributors): the first time young Link turns adult in the Temple of Time (the Market's folder), once
// that scene is over, the pedestal's item is granted, once (its key), and the save keeps that it was.

import { state, update } from "longshot/game";
import { grant } from "longshot/items";
import { save } from "longshot/storage";
import log from "longshot/log";
import { banner } from "./pieces.ts";

const KEY = "pedestal";      // (the save's record: the pedestal's item given)
const AFTER = 45;            // (frames in play as an adult after the trip before it is given)

/** Whether a change of age is the trip through time at the pedestal: a child, then an adult, in the Market's folder. */
export function isTrip(was: string | null, now: string | null, map: string | null): boolean {
  return was === "child" && now === "adult" && !!map && map.startsWith("Market");
}

let seed = "";
let item = "";
let given = false;
let age: string | null = null;
let trip = false;
let inPlay = 0;

/** Whether the pedestal's item was given in this save. */
export function pedestalDone(): boolean { return given; }

function load(): void {
  try { given = save.get(KEY) === true; } catch { given = false; }
  age = null; trip = false;
}

function step(): void {
  let st;
  try { st = state(); } catch { return; }
  if (st.loading) return;
  if (st.age && st.age !== age) {
    if (!given && isTrip(age, st.age, st.map)) { trip = true; log.info(`pedestal: the first trip through time (${st.map})`); }
    age = st.age;
  }
  inPlay = st.mode === "play" ? inPlay + 1 : 0;
  if (!trip || given || inPlay < AFTER || st.age !== "adult") return;
  trip = false;
  given = true;
  try { save.set(KEY, true); } catch (e) { log.warn(`pedestal: the record not kept: ${e}`); }
  void grant(item, { key: `pedestal:${seed}` })
    .then((r) => { log.info(`pedestal: the Master Sword's pedestal gives ${item}: ${r}`); return banner(item); },   // (bug 186: Willow Woods's oot_pedestal_notice said it)
      (e) => log.warn(`pedestal: ${item} not granted: ${e}`));
}

/** Starts it for a seed whose pedestal is a check (Shuffle the Master Sword); its item. */
export function startPedestal(seedId: string, pedestalItem: string): void {
  seed = seedId;
  item = pedestalItem;
  load();
  save.loaded.on(() => load());
  update.on(step);
  log.info(`pedestal: the first trip through time gives ${item}`);
}
