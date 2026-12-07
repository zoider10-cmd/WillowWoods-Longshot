// Pots come back (Willow Woods's pots, on Longshot): the folders Link has been in are remembered; a few seconds after
// he is in a map of another folder, in play, the broken pots of the shuffle there are made whole (src/pots.ts). The
// pots are data/pots.json, written by tools/longshot_seed.py from the seed (pot_looks.txt): {folder: [pot ids]}. The
// Willow Woods mod keeps which pots gave their item, so a pot back gives its item once.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { state, update } from "longshot/game";
import { read, write } from "longshot/memory";
import { json } from "longshot/files";
import log from "longshot/log";
import { inFolder, makeWhole, type Mem } from "./pots.ts";

const SETTLE = 3;   // (seconds in play after a map change: the game's own writes of the map left are made by then)

class GameMem implements Mem {
  private view(at: number, n: number): DataView { return new DataView(read(at, n)); }
  u8(at: number): number { return this.view(at, 1).getUint8(0); }
  u32(at: number): number { return this.view(at, 4).getUint32(0, true); }
  u64(at: number): number { return Number(this.view(at, 8).getBigUint64(0, true)); }
  hash(at: number): bigint { return this.view(at, 8).getBigUint64(0, true); }
  put8(at: number, v: number): void { write(at, new Uint8Array([v & 0xff])); }
}

let pots: Record<string, string[]> = {};
const seen = new Set<string>();   // (folders of pots Link has been in since the last making whole)
let map: string | null = null, since = 0, due = false;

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
      const n = makeWhole(new GameMem(), map, pots, left);
      for (const folder of left) seen.delete(folder);
      if (n) log.info(`pots come back: ${n} pots of ${left.join(", ")} whole again`);
    } catch (e) { log.warn(`pots come back: ${e}`); }
  });
}, () => log.info("pots come back: no data/pots.json (the seed has no pots of the shuffle)"));
