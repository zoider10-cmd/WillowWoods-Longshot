// A bomb bundle touched with no Bomb Bag is taken (src/holders.ts bombsTakenBagless, bug 244; the owner 2026-12-08,
// picture: a Gold Skulltula's bombs stayed on the screen once touched). A bundle is put down 2 m before Link with no
// Bomb Bag held, Link put on it, and it is gone, with no bombs given.
// expect-log: holders: Item_BombBundle_Small taken, nothing given \(no Bomb Bag\)
// within: 90
import { list, spawn } from "longshot/actors";
import { state } from "longshot/game";
import { held, remove } from "longshot/items";
import player from "longshot/player";
import { age, note, put, shot, until, wait, type Step } from "./scn_lib.ts";

const BAGS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
let at: [number, number, number] | null = null, err: string | null = null, spawned = false;
const bundle = () => (at ? list({ near: { position: { x: at[0], y: at[1], z: at[2] }, within: 4 }, limit: 64 }).find((a) => a.file === "Item_BombBundle_Small") : undefined);

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  { say: "no Bomb Bag held", done: () => {
    for (const b of BAGS) { const n = held(b) ?? 0; if (n > 0) remove(b, { count: n }); }
    return BAGS.every((b) => (held(b) ?? 0) === 0);
  }, within: 5 },
  wait(1),
  { say: "a bomb bundle put down 2 m before Link", start: () => {
    const p = player.state()?.position, y = player.state()?.rotation?.yaw ?? 0;
    if (!p) { err = "no Link"; return; }
    const r = (y * Math.PI) / 180;
    at = [p.x + Math.sin(r) * 2, p.y + 0.3, p.z + Math.cos(r) * 2];
    spawn({ type: "Item_BombBundle_Small", position: { x: at[0], y: at[1], z: at[2] } })
      .then(() => { spawned = true; }, (e: unknown) => { err = `refused: ${e}`; });
  }, done: () => (err ? err : spawned && !!bundle()), within: 10 },
  wait(2),
  note("bombs held before", () => held("Item_Bomb")),
  put(() => { const b = bundle(); const p = b?.position; return p ? [p.x, p.y + 0.2, p.z] : null; }, "Link put on the bundle"),
  until("the bundle is gone", () => !bundle(), 5),
  shot("after"),
  note("bombs held after (none given)", () => held("Item_Bomb")),
];
export default steps;
