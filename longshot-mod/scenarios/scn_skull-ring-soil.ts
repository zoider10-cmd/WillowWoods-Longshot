// The bean-soil case of scn_skull-ring.ts: a key ring held by a bean-soil Gold Skulltula (bug 275, the dungeon item tests 2026-12-09: the Shadow Temple's ring on two
// bean-soil Skulltulas dropped nothing; the owner's own seed has the Training Ground's ring on the Bottom of the Well's
// room 4 Skulltula). That very Skulltula pinned to that ring: killed, what appears near is noted, and whether the mod
// API can put the ring's actor down there (spawn) is tried, to tell a drop that is never made from one that cannot be.
// needs: rando_keys=2 rando_keyrings=1
// pins: Lost Woods: Gold Skulltula, bean soil #1 = Item_Dungeon_SmallKey@ShadowTemple#1
// within: 240
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { pickUp } from "./dungeon_items_lib.ts";
import { put, age, control, quiet, setFlag, go, holdings, judges, note, shot, soft, until, wait, type Holdings, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number] };
const C = ({{checks}} as Check[]).find((c) => c.folder === "LostWood" && c.name === "Gold Skulltula, bean soil #1")!;
const RING = "Item_Dungeon_SmallKey_ShadowTemple";
const me = () => list({ type: "Player", limit: 1 })[0];
const near = () => { const p = player.state()?.position; return p ? list({ near: { position: p, within: 60 }, nearest: true, limit: 128 }) : []; };
const skull = () => near().find((a) => /^Enemy_/.test(a.type ?? "") && /Skulltula_Gold/i.test(a.type + (a.file ?? "")));
let seen = new Set<string>();
let before: Holdings | null = null;

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  setFlag("IsGet.Item_Bottle", 1),   // (a bean-soil Skulltula comes out once a bottle is got)
  wait(2),
  { say: "what Link holds before", done: () => { before = holdings(); return true; } },
  go(C.name, C.folder, C.at, C.ages),
  soft(control(1, 30)),
  wait(3),
  note("Skulltulas near", () => near().filter((a) => /Skulltula/i.test(a.type + (a.file ?? ""))).map((a) => [a.type, a.file, a.position && [a.position.x, a.position.y, a.position.z].map((v) => +v.toFixed(1))])),
  shot("before"),
  soft(until("the Skulltula there", () => !!skull(), 10)),
  { say: "what is near noted", done: () => { seen = new Set(near().map((a) => a.key)); return true; } },
  soft({ say: "the Skulltula hit until it dies", done: () => {
    const s = skull(), m = me();
    if (!s || list({ file: RING, limit: 1 }).length) return true;   // (its ring lying: dead, its body still fading)
    if (m) damage(s.actor, 10, m.actor);
    return false;
  }, within: 15, anyMode: true }),
  wait(5),
  note("everything new near after it died", () => near().filter((a) => !seen.has(a.key)).map((a) => [a.type, a.file, a.position && [a.position.x, a.position.y, a.position.z].map((v) => +v.toFixed(1))])),
  note("the ring's actor anywhere in the map", () => list({ file: RING, limit: 8 }).map((a) => [a.key, a.position && [a.position.x, a.position.y, a.position.z].map((v) => +v.toFixed(1))])),
  shot("after-kill"),
  // (bug 275 is fixed: the ring drops; the spawn probe that told the two apart is gone (2026-12-10). The ring picked up,
  //  then judged: the probe judged it never picked up, a miss every run)
  // (here the slide ran into the rock beside the soil: Link put on the ring from the open side, then the slide)
  soft(put(() => { const a = list({ file: RING, limit: 1 })[0]; return a?.position ? [a.position.x + 0.4, a.position.y, a.position.z - 0.4] : null; }, "on the ring's open side")),
  wait(1),
  soft(control(1, 30)),   // (taken there at once: its words pressed through)
  ...pickUp("the ring", () => { const a = list({ file: RING, limit: 1 })[0]; return a ? { key: a.key, file: RING, position: a.position } : null; }),
  soft(control(1, 30)),
  wait(2),
  ...judges("the Skulltula's ring", "Item_Dungeon_SmallKey", C.id, () => before),
];
export default steps;
