// Save, back to the title screen, load (2026-12-09, the owner's bug hunt, test 2): the mod's own records, kept with the
// save slot (storage.save, committed when the game writes its save), are there again after a reload. Records made:
// a pot's item taken (pots.ts "pots"), the pedestal's first trip ("pedestal"). Saved by the pause menu as a player
// does (System, Save, then Save over the preselected Cancel), then System, Load, and the top (newest) save loaded; each menu step pictured. Then the records, the pot's check ticked, and the slot read again.
// pins: Market: Pot #1 = Item_Boomerang
// needs: rando_pots=1 rando_master_sword=1
// within: 500
import { state } from "longshot/game";
import { held } from "longshot/items";
import { save } from "longshot/storage";
import player from "longshot/player";
import { checkDone } from "./src/checklist.tsx";
import { PULL_SPOT, atSword } from "./src/swordpull.ts";
import { age, control, quiet, go, judge, note, press, pressUntil, shot, soft, turn, until, wait, type Step } from "./scn_lib.ts";
import { pot, type Check } from "./dungeon_items_lib.ts";

const ALL = {{checks}} as Check[];
const P = ALL.find((c) => c.folder === "Market" && c.name === "Pot #1")!;
const PED = {{check:The Master Sword's pedestal: the first trip through time}} as { folder: string; face: [number, number, number] };
const records = () => { const pots = save.get("pots"); return [save.slot(), Array.isArray(pots) ? pots.length : pots, Array.isArray(pots) && pots.includes(P.id), save.get("pedestal")]; };
const menuTo = (label: string, downs: number): Step[] => [
  press("Plus"), wait(2), press("R"), wait(1.2), press("R"), wait(1.2), shot(`${label}-system`),
  ...Array.from({ length: downs }, () => [press("Down"), wait(0.6)]).flat(),
  shot(`${label}-chosen`),
  press("A"), wait(2), shot(`${label}-asked`),
];

const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("records at the start", records),
  // (the records: a pot's Boomerang taken, the pedestal's first trip)
  ...pot(ALL, "Market", "Pot #1", "Item_Boomerang"),
  wait(2),
  go("the Master Sword's pedestal", PED.folder, [PULL_SPOT.x, PULL_SPOT.y, PULL_SPOT.z], "C"), turn(PED.face), wait(2),
  until("Link at the sword", () => { const p = player.state()?.position; return !!p && atSword(state().map, p.x, p.z); }, 5),
  press("A"),
  until("an adult (the trip)", () => state().age === "adult", 60, true),
  until("back in play", () => state().mode === "play" && !state().loading, 60, true),
  wait(4),
  note("records made, not saved", records),
  judge("the records are made", () => { const r = records(); return r[2] === true && r[3] === true ? true : JSON.stringify(r); }),
  // (saved by the menu: System, Save, then Up to Save over the preselected Cancel)
  ...menuTo("save", 0),
  press("Up"), wait(0.8), shot("save-confirm"),
  press("A"), wait(4), shot("save-done"),
  pressUntil("back in play after the save", ["B"], () => state().mode === "play", 2, 20),
  note("records after the save", records),
  // (loaded by the menu: System, Load (the 2nd entry), the top save (the newest, the owner 2026-12-10: "the top most
  //  save is always the most recent"), and whatever it asks. Through the Title Screen the test profile's skip-title
  //  loaded its own slot (slot 4, an older one; seen 2026-12-10), not the one just saved.)
  note("the slot saved", () => save.slot()),
  ...menuTo("load", 1),
  shot("load-list"),
  // (A on the top save asks again, with No preselected, as the Save does: Up to Yes, then A)
  press("A"), wait(1.5), shot("load-confirm"),
  press("Up"), wait(0.8), shot("load-yes"),
  press("A"), wait(2),
  until("the load begun", () => state().mode !== "paused" || state().loading, 20, true),
  pressUntil("the slot loaded, in play", ["A"], () => state().mode === "play" && !state().loading, 3, 60),
  wait(5), shot("loaded"),
  note("records after the reload", records),
  note("the Boomerang, the pot's check", () => [held("Item_Boomerang"), checkDone(P.id)]),
  judge("the pot's record survives the reload", () => (records()[2] === true ? true : JSON.stringify(records()))),
  judge("the pedestal's record survives the reload", () => (records()[3] === true ? true : JSON.stringify(records()))),
  judge("the pot's check is still ticked", () => (checkDone(P.id) === true ? true : `the Checks page says ${checkDone(P.id)}`)),
];
export default steps;
