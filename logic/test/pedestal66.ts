// Placement 66 (bug 305): the Master Sword's pedestal with the Door of Time opened by the Song of Time asks for the song
// (a child reaches the pedestal only through that door). `node logic/test/pedestal66.ts`. Made-up words, no game data.

import { strict as assert } from "node:assert";
import { masterNeed } from "../src/needs.ts";
import { FS } from "../src/py.ts";

const CHILD = new FS(["Child"]);
const words = (r: FS): string[] => [...r.a].sort();
// the door by the Song of Time, from 66: the song is asked for
assert.deepEqual(words(masterNeed(CHILD, { door_song: true, open_door: false }, "SongOfTime")), ["Child", "SongOfTime"]);
// Open Door of Time: nothing more
assert.deepEqual(words(masterNeed(CHILD, { door_song: false, open_door: true }, "SongOfTime")), ["Child"]);
console.log("pedestal66: ok");
