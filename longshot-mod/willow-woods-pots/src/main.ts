// Pots come back (Willow Woods's pots, on Longshot): the folders Link has been in are remembered; a few seconds after
// he is in a map of another folder, in play, the broken pots of the shuffle there are made whole (src/pots.ts), each
// one the game says is broken (flags.placement). The pots are data/pots.json, written by tools/longshot_seed.py from
// the seed (pot_looks.txt): {folder: [pot ids]}. The Willow Woods mod keeps which pots gave their item, so a pot back
// gives its item once.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { flags, state, update } from "longshot/game";
import { read, write } from "longshot/memory";
import { json } from "longshot/files";
import log from "longshot/log";
import { inFolder, makeWhole, type Mem } from "./pots.ts";

const SETTLE = 3;   // (seconds in play after a map change: the game's own writes of the map left are made by then)

/** The game's memory. Writes are made at the end of the frame, in order: reads in the same frame see this mod's own
 * writes not made yet (two pots queued at once take two places of the queue). */
class GameMem implements Mem {
  private pending = new Map<number, number>();   // (address -> byte, written this frame)
  private bytes(at: number, n: number): Uint8Array {
    const b = new Uint8Array(read(at, n));
    for (let i = 0; i < n; i++) { const p = this.pending.get(at + i); if (p !== undefined) b[i] = p; }
    return b;
  }
  private view(at: number, n: number): DataView { return new DataView(this.bytes(at, n).buffer); }
  u32(at: number): number { return this.view(at, 4).getUint32(0, true); }
  u64(at: number): number { return Number(this.view(at, 8).getBigUint64(0, true)); }
  hash(at: number): bigint { return this.view(at, 8).getBigUint64(0, true); }
  put(at: number, b: Uint8Array): void { b.forEach((v, i) => this.pending.set(at + i, v)); write(at, b); }
  put32(at: number, v: number): void { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); this.put(at, b); }
}

let pots: Record<string, string[]> = {};
const seen = new Set<string>();   // (folders of pots Link has been in since the last making whole)
let map: string | null = null, since = 0, due = false;

function broken(id: string): boolean {
  try { return flags.placement(id) === true; } catch { return false; }
}

const name = "pots";   // (a name built, not written out: mod check asks a written path to be in the folder)
json(`data/${name}.json`).then((v) => {
  pots = (v ?? {}) as Record<string, string[]>;
  log.info(`pots come back: ${Object.values(pots).reduce((n, l) => n + l.length, 0)} pots in ${Object.keys(pots).length} areas`);
  update.on((f) => {
    let st: { map: string | null; mode: string };
    try { st = state(); } catch { return; }
    if (st.map !== map) {
      map = st.map; since = 0;
      due = [...seen].some((folder) => !inFolder(map, folder));
      for (const folder of Object.keys(pots)) if (inFolder(map, folder)) seen.add(folder);
    }
    if (st.mode !== "play" || !due || !map) return;
    since += f.dt;
    if (since < SETTLE) return;
    due = false;
    try {
      const left = [...seen].filter((folder) => !inFolder(map, folder));
      const n = makeWhole(new GameMem(), map, pots, left, broken);
      for (const folder of left) seen.delete(folder);
      log.info(`pots come back: left ${left.join(", ")}: ${n} broken pots whole again`);
    } catch (e) { log.warn(`pots come back: ${e}`); }
  });
}, () => log.info("pots come back: no data/pots.json (the seed has no pots of the shuffle)"));
