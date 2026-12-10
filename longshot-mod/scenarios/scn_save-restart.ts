// Save, then the game started again (2026-12-10, the owner: "Start the save and restart test"; the review of what
// still needs the owner: "does it survive a restart" was always theirs). Records made in play: a pot's item taken
// (pots.ts "pots"), the pedestal's first trip ("pedestal"). Saved by the pause menu as a player does (System, Save,
// Save over the preselected Cancel), as scn_save-reload. (A first try let a map change autosave: Go there's teleport is
// the Debug tab's, and the game saved nothing, so the restart loaded the old slot.) Then Longshot's relaunch: a new
// process, the test profile's skip-title loading the newest save, and the records, the Boomerang and the pot's check
// judged in the new process (`after`). Bug 282: Longshot hears no menu save; the mod keeps its records through one.
// pins: Market: Pot #1 = Item_Boomerang
// needs: rando_pots=1 rando_master_sword=1
// within: 900
import { state } from "longshot/game";
import { held } from "longshot/items";
import { global, save } from "longshot/storage";
import player from "longshot/player";
import { checkDone } from "./src/checklist.tsx";
import { PULL_SPOT, atSword } from "./src/swordpull.ts";
import { age, control, flag, quiet, go, judge, note, press, pressUntil, relaunch, shot, turn, until, wait, type Step } from "./scn_lib.ts";
import { pot, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const P = ALL.find((c) => c.folder === "Market" && c.name === "Pot #1")!;
const PED = {{check:The Master Sword's pedestal: the first trip through time}} as { folder: string; face: [number, number, number] };
const records = () => { const pots = save.get("pots"); return [save.slot(), Array.isArray(pots) ? pots.length : pots, Array.isArray(pots) && pots.includes(P.id), save.get("pedestal")]; };
const menuTo = (label: string, downs: number): Step[] => [
  press("Plus"), wait(2), press("R"), wait(1.2), press("R"), wait(1.2), shot(`${label}-system`),
  ...Array.from({ length: downs }, () => [press("Down"), wait(0.6)]).flat(),
  press("A"), wait(2), shot(`${label}-asked`),
];
const CAP = ["CaptionData.SerialNumber", "CaptionData.Date.Hour", "CaptionData.Date.Minute", "CaptionData.Date.Second", "CaptionData.IsAutoSave", "CaptionData.SelectedSavePathIndex"];
const caption = () => [save.slot(), ...CAP.map((n) => flag(n))];
const kept = () => { try { return global.keys().filter((k) => k.startsWith("menuSave:")).map((k) => [k, (global.get(k) as { caption?: string } | null)?.caption]); } catch (e) { return String(e); } };
const inPlay = (words: string, s = 60): Step => until(words, () => state().mode === "play" && !state().loading, s, true);

const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  inPlay("in play", 30),
  note("records at the start", records),
  ...pot(ALL, "Market", "Pot #1", "Item_Boomerang"),
  wait(2),
  go("the Master Sword's pedestal", PED.folder, [PULL_SPOT.x, PULL_SPOT.y, PULL_SPOT.z], "C"), turn(PED.face), wait(2),
  until("Link at the sword", () => { const p = player.state()?.position; return !!p && atSword(state().map, p.x, p.z); }, 5),
  press("A"),
  until("an adult (the trip)", () => state().age === "adult", 60, true),
  inPlay("back in play"),
  wait(4),
  note("records made", records),
  judge("the records are made", () => { const r = records(); return r[2] === true && r[3] === true ? true : JSON.stringify(r); }),
  // (saved by the menu: System, Save, then Up to Save over the preselected Cancel; then time for the disk)
  note("caption before the save", caption),
  ...menuTo("save", 0),
  press("Up"), wait(0.8), shot("save-confirm"),
  press("A"), wait(4), shot("save-done"),
  pressUntil("back in play after the save", ["B"], () => state().mode === "play", 2, 20),
  note("caption right after the save", caption),
  wait(6), shot("before-restart"),
  note("caption before the restart", caption),
  note("menu-save copies kept", kept),
  note("records before the restart", records),
  relaunch(),
];

/** in the new process, once the newest save is loaded */
export const after: Step[] = [
  inPlay("in play after the restart", 120),
  wait(5), shot("after-restart"),
  note("where, after the restart", () => [state().map, state().age, save.slot()]),
  note("records after the restart", records),
  note("caption after the restart", caption),
  note("menu-save copies kept", kept),
  note("the Boomerang, the pot's check", () => [held("Item_Boomerang"), checkDone(P.id)]),
  judge("an adult, as saved", () => (state().age === "adult" ? true : `the age is ${state().age}`)),
  judge("the Boomerang is still held", () => ((held("Item_Boomerang") ?? 0) > 0 ? true : "not held")),
  judge("the pot's record survives the restart", () => (records()[2] === true ? true : JSON.stringify(records()))),
  judge("the pedestal's record survives the restart", () => (records()[3] === true ? true : JSON.stringify(records()))),
  judge("the pot's check is still ticked", () => (checkDone(P.id) === true ? true : `the Checks page says ${checkDone(P.id)}`)),
];
export default steps;
