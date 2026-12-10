// For bug 282's workaround: what the game's state is when Longshot says a slot's data is current again (save.loaded),
// after a pause-menu Save and after a pause-menu Load; and which saved game flags the first trip through time sets (the
// pedestal's record). Each save.loaded is logged with the mode, loading and the map.
// needs: rando_master_sword=1
// within: 400
import { flags, state } from "longshot/game";
import { save } from "longshot/storage";
import player from "longshot/player";
import log from "longshot/log";
import { PULL_SPOT, atSword } from "./src/swordpull.ts";
import { age, control, quiet, go, note, press, pressUntil, shot, turn, until, wait, type Step } from "./scn_lib.ts";

const PED = {{check:The Master Sword's pedestal: the first trip through time}} as { folder: string; face: [number, number, number] };
const SCENES = ["Dm_TimeTemple_0030", "Dm_TimeTemple_0040", "Dm_TimeTemple_0050", "Dm_TimeTemple_0060", "Dm_TimeTemple_0070", "Dm_TimeTemple_0080", "Dm_TimeTemple_0086", "Dm_TimeTemple_0090", "Dm_TimeTemple_0100"];
const played = () => SCENES.map((s) => { try { return [s, flags.has(`HavePlayedEvent.${s}`) ? flags.get(`HavePlayedEvent.${s}`) : null]; } catch { return [s, "?"]; } });
const seen: unknown[] = [];
let hooked = false;
const hook: Step = { say: "save.loaded watched", done: () => {
  if (!hooked) { hooked = true; save.loaded.on(() => { const st = state(); const e = [st.mode, st.loading, st.map, save.slot()]; seen.push(e); log.info(`SAVEMODE loaded: ${JSON.stringify(e)}`); }); }
  return true; }, anyMode: true };
const menu = (downs: number): Step[] => [press("Plus"), wait(2), press("R"), wait(1.2), press("R"), wait(1.2),
  ...Array.from({ length: downs }, () => [press("Down"), wait(0.6)]).flat(), press("A"), wait(2)];
const steps: Step[] = [
  hook, control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  // (a menu Save)
  ...menu(0), press("Up"), wait(0.8), press("A"), wait(4),
  pressUntil("back in play", ["B"], () => state().mode === "play", 2, 20), wait(2),
  note("save.loaded after the Save", () => seen.slice()),
  // (a menu Load: System, Load, the first slot)
  ...menu(1), wait(1), shot("load-list"), press("A"), wait(2), shot("load-asked"), press("Up"), wait(0.8),
  pressUntil("loaded, in play", ["A"], () => state().mode === "play" && !state().loading, 3, 60), wait(4),
  note("save.loaded after the Load", () => seen.slice()),
];
export default steps;
