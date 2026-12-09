// A Gold Skulltula's bombs taken with no Bomb Bag tick its check (bug 267, the item tests 2026-12-08, the Lost Woods' bean
// soil: the bombs were taken away (holders.ts, bug 244) and the check stayed open for good). The Deku Tree's room 3
// Skulltula pinned to the bombs (Link stands under where it hangs, inside REACH); Link has no bag; it is killed: the
// bombs are taken, nothing given, and the Checks page counts the check done (holders.ts skullBombsDone).
// pins: Inside the Deku Tree: Gold Skulltula, room 3 = Item_BombBundle_Small
// within: 150
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, control, go, has, holdings, judges, note, skipIf, until, wait, type Holdings, type Step } from "./scn_lib.ts";

const C = ({{checks}} as { id: string; name: string; folder: string; at: [number, number, number] }[]).find((c) => c.id === "bce05898ce61f1c0")!;
const me = () => list({ type: "Player", limit: 1 })[0];
const skull = () => {
  const p = player.state()?.position;
  return p ? list({ typePrefix: "Enemy_", near: { position: p, within: 12 }, nearest: true, limit: 8 }).find((a) => /Skulltula_Gold/i.test(a.type + (a.file ?? ""))) : undefined;
};
let before: Holdings | null = null;

const steps: Step[] = [
  control(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  skipIf("this save has a Bomb Bag", () => has("Item_BombBag_Small") + has("Item_BombBag_Medium") + has("Item_BombBag_Large") > 0),
  { say: "what Link holds before", done: () => { before = holdings(); return true; } },
  go(C.name, C.folder, C.at, "CA"),
  wait(2),
  until("the Skulltula found", () => !!skull(), 10),
  { say: "the Skulltula hit until it dies", done: () => {
    const s = skull(), m = me();
    if (!s) return true;
    if (m) damage(s.actor, 10, m.actor);
    return false;
  }, within: 15 },
  wait(5),
  note("bombs lying near", () => list({ near: { position: player.state()!.position!, within: 8 }, limit: 64 }).filter((a) => /BombBundle/.test(a.file ?? "")).map((a) => [a.file, a.position])),
  ...judges("the Skulltula's bombs, no bag", "Item_BombBundle_Small", C.id, () => before),
];
export default steps;
