// A pot's item lying on the ground is put back when the game takes it away (bug 249; the owner, 2026-12-08, the Market's
// pot room, every pot broken and nothing picked up: "Boss keys and other important items despawned"). A pot's falling
// pick-up (tools/rando/rando_seed.py POT_FALL_AS, "<item>_Fall") has the dropped items' death (POT_FALL_DEATH, a green
// rupee's: bug 148), with its Death_Disappear: the game clears dropped items away as it clears its rupees, a check's item
// with them. Here each such pick-up near Link is watched (its key and where it lies); when the game has it no more, it was
// taken if Link was at it or its item reached the pouch soon after (a Boomerang's catch), else it is made again where it
// lay (actors.spawn), at most AGAIN times each. Through Longshot's mod API (by the MagicBeanDev team and Longshot's
// contributors).

import { list, spawn } from "longshot/actors";
import { state, update } from "longshot/game";
import { granted } from "longshot/items";
import player from "longshot/player";
import log from "longshot/log";
import { FALL } from "./spin.ts";

const LOOK = 20;          // (frames between two looks)
const NEAR = 40;          // (metres around Link where new ones are looked for)
export const TAKEN_NEAR = 4;   // (metres across: gone with Link this close, it was picked up)
export const WAIT = 3;    // (seconds in play after it went, for its item to reach the pouch)
const AGAIN = 5;          // (times one item is made again: past that, the game takes it at once)
const MOST = 32;          // (items watched at once)

type V = { x: number; y: number; z: number };
type Lying = { file: string; at: V; again: number };
type Gone = Lying & { since: number };

/** How an item that went was lost: "taken" when Link stood within TAKEN_NEAR of it (across the ground), else
 *  "vanished" (the game cleared it away, or something else caught it: WAIT decides). */
export function goneHow(at: V, link: V | null): "taken" | "vanished" {
  if (!link) return "taken";
  return Math.hypot(at.x - link.x, at.z - link.z) <= TAKEN_NEAR ? "taken" : "vanished";
}

/** The gone items to make again now: those WAIT seconds gone, of a file no pouch add was seen of since. */
export function dueAgain(gone: readonly Gone[], clock: number, addedSince: (file: string, since: number) => boolean): Gone[] {
  return gone.filter((g) => clock - g.since >= WAIT && !addedSince(g.file, g.since));
}

let watched = new Map<string, Lying>();
let gone: Gone[] = [];
let adds: { file: string; at: number }[] = [];
let map: string | null = null;
let frame = 0, clock = 0;
const again = new Map<string, number>();   // (an item made again: how many times, by its new key)

function step(f: { dt: number }): void {
  let st;
  try { st = state(); } catch { return; }
  if (st.loading || st.map !== map) { map = st.map; watched = new Map(); gone = []; adds = []; return; }
  if (st.mode !== "play") return;   // (a get scene: the clock waits)
  clock += f?.dt ?? 1 / 60;
  if (++frame % LOOK) return;
  const link = player.state()?.position ?? null;
  for (const [key, w] of watched) {
    const a = list({ key })[0];
    if (a?.position) { w.at = a.position; continue; }
    watched.delete(key);
    if (!a && goneHow(w.at, link) === "vanished") gone.push({ ...w, since: clock });
  }
  if (link && watched.size < MOST) {
    for (const a of list({ near: { position: link, within: NEAR }, limit: 256 })) {
      if (!FALL.test(a.file ?? "") || !a.position || watched.has(a.key)) continue;
      const back = again.get(a.key);
      watched.set(a.key, { file: a.file, at: a.position, again: back ?? 0 });
      if (watched.size >= MOST) break;
    }
  }
  adds = adds.filter((d) => clock - d.at < 60);
  const due = dueAgain(gone, clock, (file, since) => adds.some((d) => d.file === file && d.at >= since - 1));
  gone = gone.filter((g) => !due.includes(g) && clock - g.since < 60);
  for (const g of due) {
    if (g.again >= AGAIN) { log.warn(`keep: ${g.file} taken away by the game ${AGAIN} times: left`); continue; }
    const at = { x: g.at.x, y: g.at.y + 0.3, z: g.at.z }, n = g.again + 1, where = map;
    spawn({ type: g.file, position: at }).then(
      (key) => {
        if (!key || map !== where) return;
        again.set(key, n);
        log.info(`keep: ${g.file} put back where it lay (the game had taken it away; ${n} of ${AGAIN})`);
      },
      (e) => log.warn(`keep: ${g.file} not made again: ${e}`));
  }
}


/** Starts it. */
export function startKeep(): void {
  update.on(step);
  granted.on((e: { item: string; mod: string | null }) => { if (e.mod === null) adds.push({ file: e.item, at: clock }); });
  log.info("keep: a pot's item lying on the ground is put back if the game takes it away");
}
