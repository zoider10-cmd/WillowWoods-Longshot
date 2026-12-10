// A Gold Skulltula's Deku Nuts with no nut bag (Willow Woods bug 87, its oot_bundle_holder; src/holders.ts bagForLying):
// Link taken to the Skulltula of Dodongo's Cavern's room 10 (its drop the seed's Deku Nut bundle, seed 654209111), the
// Skulltula killed (actors.damage), Link put by what it dropped: the bag comes. (Its bundle stays up on the climbing net
// where the Skulltula hung, out of reach from the floor (the run of 2026-12-07): the nuts are a note, not a step.)
// pins: Dodongo's Cavern: Gold Skulltula, room 10 = TBox_DekuNutBundle
// within: 160
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, go, has, near, note, put, skipIf, until, wait, type Step } from "./scn_lib.ts";

const C = ({{checks}} as { id: string; folder: string; at: [number, number, number] }[]).find((c) => c.id === "758ce7b4868447fb")!;
const me = () => list({ type: "Player", limit: 1 })[0];
const skull = () => {
  const p = player.state()?.position;
  return p ? list({ typePrefix: "Enemy_", near: { position: p, within: 12 }, nearest: true, limit: 8 }).find((a) => /Skull/i.test(a.type + (a.file ?? ""))) : undefined;
};
const bundle = (): [number, number, number] | null => {
  const p = player.state()?.position;
  if (!p) return null;
  const b = list({ near: { position: p, within: 15 }, nearest: true, limit: 32 }).find((a) => /DekuNut/.test(a.file ?? "") && a.position);
  return b ? [b.position!.x, b.position!.y, b.position!.z] : null;
};

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  skipIf("this save has a nut bag already", () => has("Item_NutBag_Small") + has("Item_NutBag_Medium") + has("Item_NutBag_Large") > 0),
  go("Gold Skulltula, room 10", C.folder, C.at, "CA"),
  wait(2),
  note("what is near", () => near(12)),
  until("the Skulltula found", () => !!skull(), 10),
  { say: "the Skulltula hit until it dies", done: () => {
    const s = skull(), m = me();
    if (!s) return true;
    if (m) damage(s.actor, 10, m.actor);
    return false;
  }, within: 15 },
  wait(3),
  note("what lies near after", () => near(15)),
  until("its nut bundle lying", () => !!bundle(), 10),
  note("the bundle", () => list({ near: { position: player.state()!.position!, within: 15 }, limit: 32 }).filter((a) => /DekuNut/.test(a.file ?? "")).map((a) => a.file)),
  put(bundle, "the nut bundle"),
  until("the nut bag given (holders.ts)", () => has("Item_NutBag_Small") > 0, 10),
  note("nuts and bag", () => [has("Item_DekuNut"), has("Item_NutBag_Small")]),
];
export default steps;
