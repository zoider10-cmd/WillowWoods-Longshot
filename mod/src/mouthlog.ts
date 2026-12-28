// Bug 291, for whoever reads a run's log: Jabu-Jabu's two flags around an arrival at Zora's Fountain. They decide which
// actor starts the arrival scene (waysout.ts): the game's own door, or ours. A line as Link arrives, with the flags as he left
// the map before, and one for each change in the first WATCHED seconds. A save loaded at the fountain is an arrival too: what
// he "left" is then the game before the load. Reads alone, says it in the log alone: so it listens to update itself, not to
// seedplay.ts's seedUpdate, which is silent under a hold and in a boss dream and would miss a load's first frames there.
import { flags, state, update } from "longshot/game";
import log from "longshot/log";

const FLAGS = ["JabJabOpenedMouth", "GaveFishToJabJab"];
const WATCHED = 30;

function seen(): string {
  return FLAGS.map((name) => {
    try { return `${name}=${flags.has(name) ? Number(flags.get(name)) : "?"}`; } catch { return `${name}=?`; }
  }).join(" ");
}

let started = false;
/** Starts it, with a seed in force. Once a session. */
export function startMouthLog(): void {
  if (started) return;
  started = true;
  let from = "", left = "", now = "", loading = false, since = -1;   // (since: seconds since the arrival; -1: not watched)
  update.on(({ dt }) => {
    const s = state();
    if (s.loading || s.mode === "loading") {
      if (!loading) { loading = true; since = -1; left = seen(); }   // (the load's first frame: the flags as he left)
      return;
    }
    const map = s.map ?? "", fountain = map.startsWith("ZoraFountain");
    if (fountain && (loading || map !== from)) {
      since = 0; now = seen();
      log.info(`fountain: ${from ? `left ${from} with ${left || "?"}; ` : ""}arrived in ${map} (${s.age}) with ${now}, ${s.mode}`);
    } else if (!fountain) since = -1;
    if (loading) left = "";
    loading = false; from = map;
    if (since < 0) return;
    since += dt;
    if (since > WATCHED) { since = -1; return; }
    const at = seen();
    if (at !== now) { now = at; log.info(`fountain: ${since.toFixed(1)} s after the arrival, now ${now}, ${s.mode}`); }
  });
}
