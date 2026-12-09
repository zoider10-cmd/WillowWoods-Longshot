// Rechecks a report for Longshot's makers on 4.1 (share/longshot-bug-report-2026-12-08.md part 4): on 4.0,
// player.state().heartPieces read null. Reads it, grants a Piece of Heart, reads it again, beside items.held's count.
// within: 90
import { state } from "longshot/game";
import { grant, held } from "longshot/items";
import player from "longshot/player";
import { note, until, wait, type Step } from "./scn_lib.ts";

const PIECE = "Obj_Heart_Piece";
const read = () => { let s: unknown; try { s = (player.state() as { heartPieces?: unknown }).heartPieces; } catch (e) { s = `threw ${e}`; }
  return { heartPieces: s === undefined ? "undefined" : s, held: held(PIECE) }; };

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(1),
  note("before", read),
  { say: "a Piece of Heart granted", start: () => { grant(PIECE, { count: 1 }).catch(() => {}); }, done: () => true, within: 2 },
  wait(6),
  note("after", read),
];
export default steps;
