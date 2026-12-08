// A small key in a chest away from its dungeon counts for that dungeon (30bd5b0b, src/keys.ts): the chest gives the
// dungeon's own key pick-up, and DungeonInfo.<dungeon>.SmallKeyNum goes up by one. (The window's words, "a small key
// for the Fire Temple", are for the owner to read: a script cannot.)
import { state } from "longshot/game";
import { flag, done, go, note, press, skipIf, turn, until, wait, age, type Step } from "./scn_lib.ts";
import { away, keyFlag } from "./src/keys.ts";

type Check = { id: string; name: string; area: string; folder: string; ages: string; at: [number, number, number]; face: [number, number, number]; key?: { dungeon: string; boss: boolean } };
const ALL = {{checks}} as Check[];
const C = ALL.find((c) => c.key && !c.key.boss && /chest/i.test(c.name) && away(c as never) && !/Temple|Cavern|Tree|Belly|Well|Castle|Ground|Ice/.test(c.folder) && !c.name.startsWith("Big chest"));
const RINGS = ({{seed:keyrings}} ?? {}) as Record<string, number>;   // (Key rings: a small key away is all its dungeon's keys)
let before: number | null = null;

const steps: Step[] = C ? [
  note("the chest", () => `${C.area}: ${C.name} holds ${C.key!.dungeon}'s small key`),
  skipIf("this save opened it already", () => done(C.id) === true || flag(`IsTreasureBoxOpen.${BigInt("0x" + C.id).toString()}`) === 1),
  age(C.ages.includes("C") ? "child" : "adult"),
  { say: "keys counted", done: () => { before = flag(keyFlag(C.key!.dungeon, false)) ?? 0; return true; } },
  go(C.name, C.folder, C.at, C.ages), turn(C.face),
  wait(1), press("A"),
  wait(4), press("A"),
  until("back in play", () => state().mode === "play", 30, true),
  wait(3),
  note("keys before and after", () => [before, flag(keyFlag(C.key!.dungeon, false))]),
  until(`the dungeon's small keys ${RINGS[C.key!.dungeon] ?? 1} more (its key ring, or one)`, () => (flag(keyFlag(C.key!.dungeon, false)) ?? 0) === (before ?? 0) + (RINGS[C.key!.dungeon] ?? 1), 10),
] : [skipIf("no chest away from its dungeon holds a small key in this seed", () => true)];
export default steps;
