// Bug 288 (2026-12-10): with Boss shuffle, the boss doors' flag (a borrowed arrow flag) is kept set by bosses.ts while
// Link is in the boss room a door sent him to; arrows.ts put it out each second (no such arrow held), 1,632 times in
// the run 20261210-023645, and for that frame the room's request could send him on (bug 228's kind). Here: the flag put
// out, Link put over a boss room's trigger whose boss is another dungeon's (the seed's {{seed:bosses}}), sent on by it,
// then 30 s in the room he was sent to: the flag stays set, he stays, and the log never says arrows put it out.
// needs: rando_boss_shuffle=1
// refuse-log: arrows: IsGet\.Pouch_Range_BowAndArrow_\w+ put out
// within: 420
import { flags, state, update } from "longshot/game";
import { BOSS_GO } from "./src/bosses.ts";
import { inFolder } from "./src/goto.ts";
import type { Door } from "./src/doors.ts";
import { age, control, go, judge, note, skipIf, until, wait, type Step } from "./scn_lib.ts";

const BOSSES = ({{seed:bosses}} ?? []) as Door[];
const FLAG = {{seed:bossFlag}} as string | null;
// (a room whose trigger is a drop: Link put above it falls through; Gohma's floor, Jabu-Jabu's shutter and the Forest
//  Temple's corridor need walking in)
const DROPS = ["DodongoCavern", "FireTemple", "WaterTemple"];
const door = BOSSES.find((d) => d.from !== d.to && DROPS.includes(d.from)) ?? null;
const room = door ? BOSS_GO.find((b) => b.folder === door.from) ?? null : null;
const get = (): number | null => { try { return FLAG && flags.has(FLAG) ? flags.get(FLAG) : null; } catch { return null; } };
let watching = false, outs = 0, frames = 0, left = 0;
update.on(() => {
  if (!watching) return;
  frames++;
  if (get() === 0) outs++;
  if (door && !inFolder(state().map, door.to)) left++;
});

const steps: Step[] = [
  note("the door tried", () => ({ door, flag: FLAG })),
  skipIf("no boss room in this seed whose trigger is a drop and holds another boss", () => !door || !room || !FLAG),
  control(),
  age(door?.from === "DodongoCavern" ? "child" : "adult"),
  control(),
  { say: "the boss doors' flag put out", done: () => { try { flags.set(FLAG!, 0); } catch { /* (judged below) */ } return true; } },
  go(room?.boss ?? "?", room?.folder ?? "?", room?.at ?? [0, 0, 0]),
  until("sent on to the other dungeon's boss", () => !!door && inFolder(state().map, door.to) && !state().loading, 90, true),
  note("arrived", () => ({ map: state().map, flag: get() })),
  { say: "watch the flag", done: () => { watching = true; return true; }, anyMode: true },
  wait(30),
  { say: "stop watching", done: () => { watching = false; return true; }, anyMode: true },
  note("frames watched", () => frames),
  judge("the flag stayed set in the room he was sent to", () => outs === 0 && get() === 1 ? true : `out in ${outs} of ${frames} frames, now ${get()}`),
  judge("Link stayed in the room he was sent to", () => left === 0 ? true : `elsewhere in ${left} of ${frames} frames, now ${state().map}`),
];
export default steps;
