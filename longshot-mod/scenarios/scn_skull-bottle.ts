// A Gold Skulltula holding an Empty Bottle drops it (bug 268, the item tests 2026-12-08: the Graveyard's bean-soil one
// dropped nothing, while sticks and Fire Arrows from the same kind came). The Deku Tree's room 3 Skulltula pinned to the
// bottle (it dropped it, hanging: the run of 2026-12-09); here the Graveyard's bean-soil one, out once IsGet.Item_Bottle
// is set (the seed's soil rule, SOIL_BOTTLE); killed; what lies near is noted, and what the mod's log says.
// pins: Graveyard: Gold Skulltula, bean soil, by the Kakariko Village exit = Item_Bottle
// within: 150
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { checkDone } from "./src/checklist.tsx";
import { held } from "longshot/items";
import { age, control, go, holdings, setFlag, judge, note, pressUntil, put, shot, until, wait, type Holdings, type Step } from "./scn_lib.ts";

const C = ({{checks}} as { id: string; name: string; folder: string; at: [number, number, number] }[]).find((c) => c.id === "e91f6be796358ffc")!;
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
  setFlag("IsGet.Item_Bottle", 1),
  { say: "what Link holds before", done: () => { before = holdings(); return true; } },
  go(C.name, C.folder, C.at, "CA"),
  wait(2),
  until("the Skulltula found", () => !!skull(), 10),
  note("the Skulltula: where, Link where", () => [skull()?.file, skull()?.position, player.state()?.position]),
  { say: "the Skulltula hit until it dies", done: () => {
    const s = skull(), m = me();
    if (!s) return true;
    if (m) damage(s.actor, 10, m.actor);
    return false;
  }, within: 15 },
  wait(5),
  note("any Item_Bottle in the map", () => list({ file: "Item_Bottle", limit: 8 }).map((a) => [a.key, a.position])),
  // (spin.ts moves it off the soil, bug 268: Link put by it is then offered its Take, not the soil's Check)
  put(() => { const b = list({ file: "Item_Bottle", limit: 1 })[0]?.position; return b ? [b.x - 0.5, b.y + 0.2, b.z] : null; }, "by the bottle"),
  wait(3),
  // (held("Item_Bottle") reads an empty bottle as 0 on Longshot 4.1 (bug 261): got is the bottle gone, back in play)
  pressUntil("the bottle got and back in play", ["A"], () => !list({ file: "Item_Bottle", limit: 1 }).length && state().mode === "play", 2.5, 20),
  wait(2),
  shot("after"),
  note("items lying near", () => list({ near: { position: player.state()!.position!, within: 10 }, limit: 128 }).filter((a) => /^(Item|TBox|Obj_Bottle|Bottle)/.test(a.file ?? "")).map((a) => [a.file, a.position])),
  judge("the bottle's check ticked on the Checks page", () => { const d = checkDone(C.id); return d === true ? true : `the Checks page says ${d}`; }),
];
export default steps;
