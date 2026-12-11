// Free Scarecrow's Song: Willow Woods's setting on Longshot. Every two seconds in play, src/song.ts looks at the game's
// data and, where the save has no song, gives L R L R L with its quest and flags; a save's own song is kept. The seed
// tool (tools/longshot_seed.py) switches this mod on for a seed made with the setting, off without it.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { flags, state, update } from "longshot/game";
import { read, write } from "longshot/memory";
import log from "longshot/log";
import { BOOL_NAMES, boolLayoutOk, giveSong, manager, type Mem } from "./song.ts";

const EVERY = 2;   // (seconds between two looks)

/** The game's memory: reads now; writes kept and made together at the end of the look, adjacent ones as one (Longshot
 * takes at most 64 writes a frame from a mod). */
class GameMem implements Mem {
  private writes = new Map<number, number>();   // (address -> byte)
  private view(at: number, n: number): DataView { return new DataView(read(at, n)); }
  u8(at: number): number { return this.writes.get(at) ?? this.view(at, 1).getUint8(0); }
  u32(at: number): number { return this.view(at, 4).getUint32(0, true); }
  u64(at: number): number { return Number(this.view(at, 8).getBigUint64(0, true)); }
  private bytes(at: number, b: Uint8Array): void { b.forEach((v, i) => this.writes.set(at + i, v)); }
  put8(at: number, v: number): void { this.writes.set(at, v & 0xff); }
  put32(at: number, v: number): void { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); this.bytes(at, b); }
  put64(at: number, v: number): void { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); this.bytes(at, b); }
  /** The writes made, each run of adjacent bytes one write; how many. */
  flush(): number {
    const at = [...this.writes.keys()].sort((x, y) => x - y);
    let n = 0;
    for (let i = 0; i < at.length;) {
      let j = i;
      while (j + 1 < at.length && at[j + 1] === at[j] + 1 && j + 1 - i < 65536) j++;
      write(at[i], Uint8Array.from(at.slice(i, j + 1).map((a) => this.writes.get(a)!)));
      n++;
      i = j + 1;
    }
    this.writes.clear();
    return n;
  }
}

let since = EVERY;
let said = "";
let bools: boolean | null = null;   // (the Bools' byte checked against the game's own values: once)

/** The song given to a save without one from now on: a look every EVERY seconds in play. */
export function startSong(): void {
  log.info("free scarecrow: on (a save without a song of its own is given L R L R L)");
  update.on((f) => {
  since += f.dt;
  if (since < EVERY) return;
  since = 0;
  let mode = "";
  try { mode = state().mode; } catch { return; }
  if (mode !== "play") return;
  const mem = new GameMem();
  try {
    if (!manager(mem)) return;
    if (bools === null) {
      const known = BOOL_NAMES.map((name) => { try { return flags.has(name) ? flags.get(name) : null; } catch { return null; } });
      bools = boolLayoutOk(mem, known);
      log.info(`free scarecrow: the Bools' layout ${bools ? "checked against the game's own values" : "NOT as expected: they are left as they are"}`);
    }
    const r = giveSong(mem, bools);
    const n = r.data ? mem.flush() : 0;
    if (r.why !== said) { said = r.why; log.info(`free scarecrow: ${r.why}${n ? ` (${n} writes)` : ""}`); }
  } catch (e) {
    log.warn(`free scarecrow: ${e}`);
    since = -30;   // (a fault: not again for half a minute)
  }
  });
}
