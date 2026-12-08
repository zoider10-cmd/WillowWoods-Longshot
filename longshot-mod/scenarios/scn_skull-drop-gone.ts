// A Gold Skulltula's item, once picked up, is gone (bug 260; the owner, 2026-12-08, Zora's River: "bomb from a gold
// skullutula still hangs after collected", the bombs given). A child's Gold Skulltula of the test copy's seed whose drop
// is an item (not a token) is gone to, the Skulltula killed (actors.damage), Link put at what it dropped; once the item is
// in the pouch, nothing of that file should hang there a few seconds later. Pictures before and after.
// within: 200
import { damage, list, alive } from "longshot/actors";
import { state } from "longshot/game";
import { held } from "longshot/items";
import player from "longshot/player";
import { age, go, note, put, shot, until, wait, type Step } from "./scn_lib.ts";

// (the test copy's seed 654209111: Dodongo's Cavern's room 10 Skulltula drops the Deku Nut bundle, scn_skull-nuts)
const C = ({{checks}} as { id: string; name: string; folder: string; at: [number, number, number] }[]).find((c) => c.id === "758ce7b4868447fb")!;
const me = () => list({ type: "Player", limit: 1 })[0];
const skull = () => {
  const p = player.state()?.position;
  return p ? list({ typePrefix: "Enemy_", near: { position: p, within: 12 }, nearest: true, limit: 8 }).find((a) => /Skulltula_Gold/i.test(a.type + (a.file ?? ""))) : undefined;
};
let file: string | null = null, count0 = 0, dropKey: string | null = null;
const drops = () => {
  const p = player.state()?.position;
  return p ? list({ near: { position: p, within: 15 }, limit: 64 }).filter((a) => /^(Item|TBox|Weapon|Armor)_/.test(a.file ?? "") && a.position) : [];
};

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("the Skulltula", () => [C.name, C.folder]),
  go(C.name, C.folder, C.at, "CA"),
  wait(2),
  until("the Skulltula found", () => !!skull(), 10),
  { say: "the Skulltula hit until it dies", done: () => {
    const s = skull(), m = me();
    if (!s) return true;
    if (m) damage(s.actor, 10, m.actor);
    return false;
  }, within: 15 },
  until("its item hanging", () => drops().length > 0, 10),
  { say: "what it dropped", done: () => { const d = drops()[0]; file = d.file; dropKey = d.key; count0 = held(d.file) ?? 0; return true; }, within: 2 },
  wait(2),
  shot("hanging"),
  put(() => { const d = drops().find((a) => a.key === dropKey); return d?.position ? [d.position.x, d.position.y, d.position.z] : null; }, "Link at the item"),
  until("picked up (the game's pick-up done)", () => !list({ key: dropKey! })[0] || (held(file!) ?? 0) > count0, 15),
  wait(5),
  shot("after"),
  note("what is left of it", () => list({ key: dropKey! }).map((a) => [a.file, a.position, alive(a.actor)])),
  { say: "nothing of it hangs there", done: () => !list({ key: dropKey! }).some((a) => alive(a.actor)), within: 3 },
];
export default steps;
