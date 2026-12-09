// A Gold Skulltula's bombs with the Bomb Bag full (Willow Woods's bug 136, hos_oot_pickup_room: a check's bundle "has
// room"; on Longshot the game leaves it lying and the check could not be ticked: 2026-12-09). scn_skull-drop-gone
// without its thrown bomb: the bag is full (20 of 20), Link is slid into the bundle; the mod takes it after 1.5 s
// (holders.ts bundleRefused) and the Skulltula's check is ticked.
// within: 240
// pins: Dodongo's Cavern: Gold Skulltula, room 10 = Item_BombBundle_Small
import { damage, list, alive, setPosition } from "longshot/actors";
import { state } from "longshot/game";
import { held } from "longshot/items";
import player from "longshot/player";
import log from "longshot/log";
import { checkDone } from "./src/checklist.tsx";
import { age, give, go, judge, note, shot, turn, until, wait, type Step } from "./scn_lib.ts";

// (Dodongo's Cavern's room 10 Skulltula (its drop hangs behind a fence: brought to Link; the Market's is in a crate, the Deku Tree's room 3 one leaves Link in the wall), pinned to drop bombs as the owner's Zora's River one did; Link has a Bomb Bag)
const C = ({{checks}} as { id: string; name: string; folder: string; at: [number, number, number] }[]).find((c) => c.id === "758ce7b4868447fb")!;
const me = () => list({ type: "Player", limit: 1 })[0];
const skull = () => {
  const p = player.state()?.position;
  return p ? list({ typePrefix: "Enemy_", near: { position: p, within: 12 }, nearest: true, limit: 8 }).find((a) => /Skulltula_Gold/i.test(a.type + (a.file ?? ""))) : undefined;
};
let file: string | null = null, count0 = 0, dropKey: string | null = null, tick = 0;
let spot: [number, number, number] = [0, 0, 0];
const drops = () => {
  const p = player.state()?.position;
  return p ? list({ near: { position: p, within: 15 }, limit: 64 }).filter((a) => a.file === "Item_BombBundle_Small" && a.position) : [];   // (the pin's item: a looser match took Link's own shield)
};

const steps: Step[] = [
  age("child"),
  give("Item_BombBag_Small"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  // (the bag comes full, 20 of 20, and the game leaves a pick-up there is no room for (the run of 2026-12-09: the
  //  bundle on Link 15 s, not taken): one bomb thrown first. items.remove("Item_Bomb") is refused by Longshot 4.1)
  note("bombs held, the bag full", () => held("Item_Bomb")),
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
  { say: "what it dropped", done: () => { const d = drops()[0]; file = d.file; dropKey = d.key; count0 = held("Item_Bomb") ?? 0; return true; }, within: 2 },
  wait(2),
  shot("hanging"),
  // (a Skulltula's drop hangs where it hung, up a wall: Link put there falls before touching it; the bundle set on
  //  him is not taken either (the game's pick-up wants Link to move into it). So it is set 1.5 m before him, he is
  //  turned to it, and rolls into it)
  { say: "the item set 1.5 m from Link", done: () => {
    const d = list({ key: dropKey! })[0], p = player.state()?.position;
    if (!d || !p) return false;
    spot = [p.x + 1.5, p.y + 0.5, p.z];
    return setPosition(d.actor, { x: spot[0], y: spot[1], z: spot[2] });
  }, within: 5 },
  wait(0.5),
  turn(() => spot, "to the item"),
  { say: "the item picked up (Link slid into it, 5 cm a frame)", done: () => {
    const d = list({ key: dropKey! })[0], p = player.state()?.position;
    if (p && p.x < spot[0]) player.setPosition({ x: p.x + 0.05, y: p.y, z: p.z });
    if (++tick % 60 === 1) log.info(`SKULLDROP t${tick} drop ${d ? JSON.stringify([d.file, d.position, alive(d.actor)]) : "none"} link ${JSON.stringify(player.state()?.position)} bombs ${held("Item_Bomb")}`);
    // (picked up: the game holds it up over Link's head, its text waiting: the run of 2026-12-09, "a handy five-pack")
    return checkDone(C.id) === true || !d || !alive(d.actor);   // (the mod takes it once the game has left it 1.5 s)
  }, within: 15 },
  wait(3),
  judge("the Skulltula's check is ticked", () => { const d = checkDone(C.id); return d === true ? true : `the Checks page says ${d}`; }),
  note("bombs before and after", () => [file, count0, held("Item_Bomb")]),
  wait(5),
  shot("after"),
  note("what is left of it", () => list({ key: dropKey! }).map((a) => [a.file, a.position, alive(a.actor)])),
  // (the game keeps the bundle though asked to delete it, Link standing in it: the mod puts it far under the map)
  { say: "nothing of it is left by Link", done: () => { const p = player.state()?.position; return !list({ key: dropKey! }).some((a) => alive(a.actor) && !!a.position && !!p && a.position.y > p.y - 100); }, within: 3 },
];
export default steps;
