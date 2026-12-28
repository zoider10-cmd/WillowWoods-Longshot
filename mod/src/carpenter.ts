// The head carpenter at Gerudo Valley. Read in the game's files, not seen in the game.
//
// His scene on the road (bug 682): whoever nears Gerudo's Fortress from his tent, or the tent from the fortress, is
// stopped by him, once a save (CARPENTER_SCENE says it was had; his talk while the Spirit Temple's quest is at Ready
// counts as it). The scene asks for no step of that quest, and there is no way past his Yes, which asks for its Step01.
// In the game's own order that is right. Here Link may be further on when he first rides there: the lesson at the Desert
// Colossus sets Step05 (the Requiem found early), the temple's own scenes more (its door may be anywhere). The quest then
// falls back to Step01, and by its step every Gerudo is a guard again (the gate's, the archery's and the Training
// Ground's too, who then talk to nobody) and the valley's bridge is broken. Freeing the four carpenters mends it; were
// they free already, that scene never comes again. A finished quest the game leaves alone.
// So, while the quest is past Step01 and not finished, what the scene does is done without it: CARPENTER_FLAG is cleared
// (its Yes does that too: while it is set he takes neither Cojiro nor the saw, and Biggoron's trade would end there), and
// only once that reads clear is the scene marked as had. The quest's step is not touched. Every seed, new or running.
import { flags, state } from "longshot/game";
import log from "longshot/log";
import { seedUpdate } from "./seedplay.ts";

export const CARPENTER_FLAG = "GetSwordBigGoron_Oyakata_Adult_UnreactCojiro";
export const CARPENTER_SCENE = "GerudoValley_Npc_Hylia_012_Adult_GarudoIntroduce";
export const SPIRIT_QUEST = "Step_SageOfSpirit";
const EVERY = 15;      // (frames between two looks at the quest)

/** The quest's steps past the one his Yes asks for, but for its end. */
const SPIRIT_PAST = /^Step(?:0[2-9]|10)(?:_|$)/;
/** What to do for his scene now (pure): "answers", clear CARPENTER_FLAG; "had", mark the scene; null, nothing: it was had,
 *  or does no harm, or something is not known. */
export function sceneCure(seen: { had: number | null; cojiro: number | null; spirit: string | null }): "answers" | "had" | null {
  if (seen.had !== 0 || seen.spirit === null || !SPIRIT_PAST.test(seen.spirit)) return null;
  return seen.cojiro === 1 ? "answers" : "had";
}

const quiet = <T>(read: () => T | null): T | null => { try { return read(); } catch { return null; } };
const step = (name: string): string | null => quiet(() => (flags.has(name) ? flags.enumValue(name) : null));
const bool = (name: string): number | null => quiet(() => (flags.has(name) ? (flags.get(name) ? 1 : 0) : null));

const told = new Set<string>();
function put(name: string, to: 0 | 1, what: string): void {
  if (quiet(() => flags.set(name, to))) log.info(`carpenter: ${what}: ${name} ${to ? "set" : "cleared"}`);
  else if (!told.has(name)) { told.add(name); log.warn(`carpenter: ${name} not ${to ? "set" : "cleared"}: asked again at every look, said once`); }
}

let started = false;
/** Starts the look, with a seed in force. Once a session. */
export function startCarpenterScene(): void {
  if (started) return;
  started = true;
  let frame = 0;
  seedUpdate.on(() => {
    if (++frame % EVERY) return;
    const s = quiet(state);
    if (s?.mode !== "play" || s.loading) return;
    const had = bool(CARPENTER_SCENE);
    if (had !== 0) return;
    const spirit = step(SPIRIT_QUEST), cure = sceneCure({ had, cojiro: bool(CARPENTER_FLAG), spirit });
    if (cure === "answers") put(CARPENTER_FLAG, 0, `he takes the saw (the Spirit quest is at ${spirit})`);
    else if (cure === "had") put(CARPENTER_SCENE, 1, `his scene would put the Spirit quest back from ${spirit}`);
  });
}
