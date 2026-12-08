// Maps and compasses From the start (rando_maps 2: tools/rando/rando_seed.py MAPS_START, the flags' defaults): every
// dungeon's map and compass flags read set. Only a game begun with the seed has them (the defaults of a new game).
// within: 60
import { state } from "longshot/game";
import { flag, note, until, type Step } from "./scn_lib.ts";

const D = ["InsideTheDekuTree", "DodongoCavern", "ForestTemple", "WaterTemple", "InsideGanonCastle"];
const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("maps", () => D.map((d) => flag(`DungeonInfo.${d}.IsGetMap`))),
  note("compasses", () => D.map((d) => flag(`DungeonInfo.${d}.IsGetCompass`))),
];
export default steps;
