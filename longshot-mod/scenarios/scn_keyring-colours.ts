// Each dungeon's key ring in its own colour (tools/rando/rando_seed.py KEYRING_COLOURS; the owner 2026-12-08: "Yes, colour
// them"). Needs a seed with Key rings on. Each dungeon's ring pick-up (Item_Dungeon_SmallKey_<dungeon>, the seed's own) is
// put down in a row 3 m before Link, left to right in RINGS' order, and pictured together, then from closer.
// needs: rando_keyrings=1 placement=63
// within: 90
import { list, spawn } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, judge, look, note, release, shot, until, wait, type Step } from "./scn_lib.ts";

const RINGS = ["ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple", "BottomOfTheWell", "GerudoTrainingGround", "InsideGanonCastle"];
const GAP = 0.7;
let mid: [number, number, number] | null = null;
let side: [number, number] = [1, 0];   // (the row's way across, x and z)
const refused: string[] = [];
let asked = 0;
const near = () => (mid ? list({ near: { position: { x: mid[0], y: mid[1], z: mid[2] }, within: 6 }, limit: 512 }).map((a) => a.file) : []);

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(2),
  { say: "each dungeon's ring put down in a row 3 m before Link", start: () => {
    const p = player.state()?.position, y = player.state()?.rotation?.yaw ?? 0;
    if (!p) return;
    const r = (y * Math.PI) / 180, fx = Math.sin(r), fz = Math.cos(r), sx = Math.cos(r), sz = -Math.sin(r);
    mid = [p.x + fx * 3, p.y + 0.8, p.z + fz * 3];
    side = [sx, sz];
    RINGS.forEach((d, k) => {
      const off = (k - (RINGS.length - 1) / 2) * GAP;
      spawn({ type: `Item_Dungeon_SmallKey_${d}`, position: { x: mid![0] + sx * off, y: mid![1], z: mid![2] + sz * off } })
        .then(() => { asked++; }, (e: unknown) => { asked++; refused.push(`${d}: ${e}`); });
    });
  }, done: () => (mid ? asked === RINGS.length : "no Link"), within: 15 },
  wait(2),
  { say: "a ring the game gave up asked for again (two did once, 2026-12-08: not made, no reason given)", start: () => {
    const there = new Set(near());
    RINGS.forEach((d, k) => {
      if (!mid || there.has(`Item_Dungeon_SmallKey_${d}`)) return;
      const off = (k - (RINGS.length - 1) / 2) * GAP;
      spawn({ type: `Item_Dungeon_SmallKey_${d}`, position: { x: mid[0] + side[0] * off, y: mid[1], z: mid[2] + side[1] * off } }).catch((e: unknown) => refused.push(`${d} again: ${e}`));
    });
  }, done: () => true },
  wait(3),
  note("refused", () => refused.join("; ") || "none"),
  note("rings there", () => near().filter((f) => f.startsWith("Item_Dungeon_SmallKey_")).sort().join(", ")),
  // (bug 275: the Shadow Temple's and the Spirit Temple's were never made, their models' names; "refused: none" passed)
  judge("every dungeon's ring is there", () => { const got = new Set(near().filter((f) => f.startsWith("Item_Dungeon_SmallKey_")));
    const lack = RINGS.filter((d) => !got.has(`Item_Dungeon_SmallKey_${d}`)); return lack.length ? `not made: ${lack.join(", ")}` : true; }),
  look(() => mid, "the row of rings", 4.5, 1.8),   // (from behind Link and over him)
  wait(0.8),
  shot("row"),
  look(() => mid, "the row of rings, closer", 2.0, 0.4),   // (between Link and the row)
  wait(0.8),
  shot("row-close"),
  release(),
];
export default steps;
