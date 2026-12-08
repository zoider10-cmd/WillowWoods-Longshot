// Where the game shows a small key's icon (UI/Tex/Icon/<item>.bntx: the owner 2026-12-08 asked about an icon of the key
// ring's own). In the Forest Temple, the temple's ring (Item_Dungeon_SmallKey_ForestTemple, Key rings on) is put on Link
// and taken; then the pause menu is opened and each of its pages pictured (R to the next).
// within: 150
import { list, spawn } from "longshot/actors";
import { state } from "longshot/game";
import { held } from "longshot/items";
import player from "longshot/player";
import { age, go, note, press, pressUntil, setFlag, shot, until, wait, type Step } from "./scn_lib.ts";

const RING = "Item_Dungeon_SmallKey_ForestTemple";
let err: string | null = null, asked = false;
const ring = () => { const p = player.state()?.position; return p ? list({ near: { position: p, within: 4 }, limit: 512 }).find((a) => a.file === RING) : undefined; };

const steps: Step[] = [
  age("adult"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  go("the Forest Temple, by the map chest (dry ground)", "ForestTemple", [38.8, 101.9, -34.0], "A"),
  wait(1),
  pressUntil("in play", ["A"], () => state().mode === "play" && !state().loading, 1.5, 40),
  wait(2),
  note("small keys held before", () => held("Item_Dungeon_SmallKey")),
  { say: "the Forest Temple's ring put on Link", start: () => {
    const p = player.state()?.position;
    if (!p) { err = "no Link"; return; }
    spawn({ type: RING, position: { x: p.x, y: p.y + 0.5, z: p.z } }).then(() => { asked = true; }, (e: unknown) => { err = `refused: ${e}`; });
  }, done: () => (err ? err : asked), within: 10 },
  wait(3),
  shot("get-scene"),   // (the ring held up, its words)
  pressUntil("the get scene over, in play", ["A"], () => state().mode === "play" && !state().loading, 1.5, 40),
  wait(2),
  shot("after-get"),
  note("small keys held after", () => held("Item_Dungeon_SmallKey")),
  note("the ring held as itself", () => held(RING)),
  press("Plus"), wait(2), shot("pause-items"),   // (the menu opens on Items; R stops at System, so L for the rest)
  press("L"), wait(1.5), shot("pause-equipment"),
  press("L"), wait(1.5), shot("pause-collection"),
  press("B"), wait(1.5), press("B"), wait(1.5),
  pressUntil("the menu shut, in play", ["B"], () => state().mode === "play", 1.5, 15),
  setFlag("DungeonInfo.ForestTemple.IsGetMap", 1), setFlag("DungeonInfo.ForestTemple.IsGetCompass", 1), wait(1),   // (the map page shows the dungeon only with its map)
  press("Minus"), wait(2.5), shot("map"),   // (the dungeon's map: its small keys' count, if anywhere)
  press("R"), wait(1.5), shot("map-r"),
  press("B"), wait(1.5),
];
export default steps;
