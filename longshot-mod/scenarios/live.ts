// Live play (tools/live.py): the owner drives the test copy and Claude watches. One "LIVE ..." line in the log for each
// thing that happened worth saying: the map, a scene or the menu, Link's life, a hit on an enemy (and who dealt it), an
// enemy defeated, an item got, a check found, a death, a song. Nothing is done to the game here: Claude asks for a
// teleport, an item or where Link is with `live.py do` (scenarios/live_do.ts), as the owner wants. The owner,
// 2026-12-07: "Alot of tests would of been much quicker if I could drive and you could tell me what to do."
import { damaged, died } from "longshot/actors";
import { mapLoaded, paused, songPlayed, state, update } from "longshot/game";
import { checked, granted } from "longshot/items";
import log from "longshot/log";
import player from "longshot/player";
import { watchSlowest } from "./scn_lib.ts";

const say = (s: string): void => log.info(`LIVE ${s}`);
const here = (): string => {
  const q = player.state()?.position;
  return q ? `${q.x.toFixed(1)} ${q.y.toFixed(1)} ${q.z.toFixed(1)}` : "?";
};
const safe = <T>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };

let mode = "", life: number | null = null, most: number | null = null;

function step(): void {
  const st = state();
  const m = st.loading ? "loading" : st.mode;
  if (m !== mode) {
    if (m === "movie") say(`scene starts in ${st.map} (Link at ${here()})`);
    else if (mode === "movie") say(`scene over (${m})`);
    else if (m === "paused" || mode === "paused") say(m === "paused" ? "menu or pause" : `back in ${m}`);
    mode = m;
  }
  const p = safe(() => player.state(), null);
  if (!p) return;
  if (life !== null && p.life !== life) {
    if (p.life < life) say(`Link hurt: ${life} -> ${p.life} quarters (of ${p.maxLife})${p.life === 0 ? ": DEAD" : ""}`);
    else say(`Link healed: ${life} -> ${p.life} quarters`);
  }
  if (most !== null && p.maxLife !== most) say(`Link's most life: ${most} -> ${p.maxLife} quarters`);
  life = p.life; most = p.maxLife;
}

/** Starts the live lines (once: a second call is ignored). */
export function startLive(): void {
  if ((globalThis as Record<string, unknown>).__live) return;
  (globalThis as Record<string, unknown>).__live = true;
  update.on(step);
  watchSlowest();   // (PERF lines: tools/log_scan.py's slow-PC limit)
  mapLoaded.on((e) => say(`map ${e.map}${e.from ? ` (from ${e.from})` : ""}, ${state().age}, Link at ${here()}`));
  damaged.on((e) => {
    if (/^Player/.test(e.type)) return;   // (his own: "Link hurt")
    say(`hit ${e.type} for ${e.amount}, ${e.life} left${e.sourceKind ? ` (by ${e.sourceKind}${e.sourceType ? ` ${e.sourceType}` : ""})` : ""}`);
  });
  died.on((e) => { if (!/^Player/.test(e.type)) say(`defeated ${e.type}`); });
  granted.on((e) => say(`got ${e.item} x${e.count} (${e.reason})`));
  checked.on((e) => say(`check ${e.location} in ${e.map}`));
  paused.on((e) => { if (e.game && (player.state()?.life ?? 1) === 0) say("game over"); });
  try { songPlayed.on((e) => say(`song ${JSON.stringify(e)}`)); } catch { /* (not in this build) */ }
  say(`watching: ${state().mode} in ${state().map}, ${state().age}, Link at ${here()}`);
}
