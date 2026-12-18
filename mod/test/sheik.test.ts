import type { Tests } from "longshot/testing";
import { clearPedestal } from "../src/sheik.ts";

export default {
  "Closed Door: only move the blocking Sheik after the adult meeting": {
    fake: true, run: async (_game, assert) => {
      const st = { mode: "play", map: "Market_Adult", age: "adult", loading: false };
      const here = { x: 136.88, y: 106.12, z: -34 };
      const aside = { x: 136.87, y: 105.58, z: -29 };
      const moves: typeof here[] = [];
      const actor = { setPosition(p: typeof here) { moves.push(p); return true; } };
      const sheik = { file: "Npc_Hylia_Sheik_Adult", position: here, actor };
      const nearby = () => [sheik];
      const done = () => "Complete";
      for (const change of [{loading:true}, {age:"child"}, {map:"Market_Child"}, {mode:"event"}])
        clearPedestal({...st, ...change}, done, nearby);
      clearPedestal(st, () => "Step06", nearby);
      clearPedestal(st, done, () => [{...sheik, file:"other"}, {...sheik, position:aside}]);
      assert.equal(moves.length, 0);
      clearPedestal(st, done, nearby);
      assert.deepEqual(moves, [aside]);
    },
  },
} satisfies Tests;
