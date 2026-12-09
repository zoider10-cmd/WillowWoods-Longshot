// A lying Piece of Heart holding the Lens of Truth can be taken (bug 265, the item tests 2026-12-08: "The Lens floated at
// young Link's head and no Take showed"; lowered 0.67 m by PIECE_LIFT, fixes 138, still no Take). Hyrule Field's piece by
// Lon Lon Ranch pinned to the Lens; Link put on it, A pressed (Take), the Lens held after? What lies there is noted (its
// file, where, how far from Link) for a look with the game kept (--keep). Fixed 2026-12-09: the piece keeps its own look
// (rando_seed.py PIECE_PLAIN, fixes 139); judged as the item tests judge a piece (the Lens, the mark, no piece left).
// pins: Hyrule Field: Piece of Heart, Lon Lon Ranch = Item_GlassTruth
// within: 180
import { list } from "longshot/actors";
import { state } from "longshot/game";
import { held } from "longshot/items";
import player from "longshot/player";
import { age, control, go, holdings, judges, note, press, put, shot, until, wait, type Holdings, type Step } from "./scn_lib.ts";

const P: [number, number, number] = [-157.2, 150.9, 266.4];
const ID = "88358af5b5300aa9";   // (the check's id: its Checks page mark)
let before: Holdings | null = null;
const lying = () => {
  const p = player.state()?.position;
  return p ? list({ near: { position: p, within: 6 }, limit: 64 }).filter((a) => /Heart_Piece|GlassTruth/.test(a.file ?? ""))
    .map((a) => [a.key, a.file, a.position && [a.position.x, a.position.y, a.position.z].map((v) => +v.toFixed(2)),
      a.position && +Math.hypot(a.position.x - p.x, a.position.y - p.y, a.position.z - p.z).toFixed(2)]) : [];
};

const steps: Step[] = [
  control(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("the Lens held at the start", () => held("Item_GlassTruth")),
  { say: "what Link holds before", done: () => { before = holdings(); return true; } },
  go("Piece of Heart, Lon Lon Ranch", "HyruleField", P, "C"),
  wait(2),
  note("what lies near", lying),
  put(P, "on the piece"),
  wait(1),
  note("what lies near, on it", lying),
  shot("on-the-piece"),
  press("A"), wait(3), shot("after-A"),
  press("A"), wait(2), press("A"), wait(2),
  note("the Lens held after", () => held("Item_GlassTruth")),
  until("the Lens held", () => (held("Item_GlassTruth") ?? 0) > 0, 5),
  wait(2),
  ...judges("the Lens piece", "Item_GlassTruth", ID, () => before, true),
];
export default steps;
