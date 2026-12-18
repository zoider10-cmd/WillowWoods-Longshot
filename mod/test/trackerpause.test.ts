import type { Tests } from "longshot/testing";
import { viewDuringPause } from "../src/trackerpause.ts";

export default {
  "Bug 337: a long tracker pause keeps the map and age only for the held game": (_game, assert) => {
    const playing: { mode: string; map: string | null; age: string | null; loading: boolean } = { mode: "play", map: "KokiriForest_Child", age: "child", loading: false };
    const title: typeof playing = { mode: "title", map: null, age: null, loading: false };
    const showing = viewDuringPause(title, playing);
    assert.equal(showing.mode, "paused", "90 seconds without a player update hid the tracker");
    assert.equal(showing.map, playing.map);
    assert.equal(showing.age, "child");
    assert.equal(viewDuringPause(title, null, playing).mode, "paused", "Bug 340: Warp here closes before the player updates");
    assert.equal(viewDuringPause(title, null).mode, "title");
    assert.equal(viewDuringPause({ ...title, loading: true }, playing).map, null);
    assert.equal(viewDuringPause(playing, null).mode, "play");
  },
} satisfies Tests;
