// Go there (goto.ts): the machine driven frame by frame with the game's calls stood in for (the map, the mode, the
// travel and its answer, setPosition refused while a menu is open), each reason it says no, and the tracker's button
// in the fake game.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { goOrder } from "../src/goalldrive.ts";
import { GIVE_UP, GoThere, RETRY, SETTLE_SAME, SETTLE_TRAVEL, busyTravel, inFolder, mapFor, placeOf, strands, yawTo, type GoDeps, type GoEnd, type Place } from "../src/goto.ts";
import type { Check } from "../src/checks.ts";

type St = ReturnType<GoDeps["state"]>;
/** A stand-in game: its state set by the check, travel answered as it says, setPosition taken when `menu` is shut */
function stand(st: St, answer: (map: string) => { done: boolean; why: string | null } = () => ({ done: true, why: null })) {
  const said: string[] = [], travels: string[] = [], puts: number[][] = [], turns: number[] = [];
  const g = { st, menu: false, said, travels, puts, turns };
  const m = new GoThere({
    state: () => g.st,
    destinations: () => [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: null, adult: "HyruleCastle_Adult" },
      { child: "KakarikoVillage_Child", adult: "KakarikoVillage_Adult" }],
    travel: (map) => { travels.push(map); return Promise.resolve(answer(map)); },
    setPosition: (p) => { if (g.menu) return false; puts.push([...p]); return true; },
    turn: (yaw) => { turns.push(yaw); },
    say: (t) => { said.push(t); },
  });
  return { g, m };
}
const kak: Place = { name: "Kakariko's chest", folder: "KakarikoVillage", ages: "CA", at: [1, 2, 3], face: [1, 2, 5] };
const castle: Place = { name: "The castle's tree", folder: "HyruleCastle", ages: "CA", at: [0, 0, 0] };
/** `s` seconds of frames */
const run = async (m: GoThere, s: number): Promise<void> => {
  for (let t = 0; t < s; t += 1 / 30) { m.step(1 / 30); await Promise.resolve(); }
};

export default {
  "pure: Go there's pieces: a check's place, its map for the age, the turn, a stranding map, a busy travel's words": {
    fake: true, run: async (_game, assert) => {
      const c = { name: "A chest", folder: "KokiriForest", ages: "C", at: [1, 2, 3], face: [1, 2, 4] } as unknown as Check;
      assert.deepEqual(placeOf(c), { name: "A chest", folder: "KokiriForest", ages: "C", at: [1, 2, 3], face: [1, 2, 4] });
      assert.equal(placeOf({ ...c, at: [] } as Check), null, "no place kept: none");
      assert.equal(placeOf({ ...c, at: [1, NaN, 3] } as Check), null);
      assert.equal(placeOf({ ...c, face: [] } as Check)!.face, undefined, "no face: not turned");
      const dests = [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: null, adult: "HyruleCastle_Adult" }];
      assert.equal(mapFor("KokiriForest", "adult", dests), "KokiriForest_Adult");
      assert.equal(mapFor("HyruleCastle", "child", dests), null, "no map for the child");
      assert.ok(inFolder("KokiriForest_Child", "KokiriForest") && !inFolder("KokiriForestX_Child", "KokiriForest") && !inFolder(null, "KokiriForest"));
      assert.equal(yawTo([0, 0, 0], [0, 5, 1]), 0, "north (+z) is yaw 0");
      assert.equal(yawTo([0, 0, 0], [1, 0, 0]), 90);
      assert.equal(yawTo([0, 0, 0], [0.01, 3, 0]), null, "the same spot on the ground: not turned");
      assert.ok(strands("HountedWasteland", "child") && !strands("HountedWasteland", "adult"));
      assert.ok(busyTravel("another teleport is still in progress (one every 8 s)") && busyTravel("replaced by a later travel"));
      assert.ok(!busyTravel("an event playing") && !busyTravel(null));
    },
  },

  "pure: Go there says why it can't: no save, no place, the age, no map, a scene, a load, one already on its way": {
    fake: true, run: async (_game, assert) => {
      const { g, m } = stand({ mode: "title", loading: false, map: null, age: null });
      const no = (p: Place | null, words: RegExp, why: string): void => {
        g.said.length = 0;
        g.travels.length = 0;
        assert.equal(m.go(p, p?.name ?? "A check"), false, why);
        assert.match(g.said.join(" | "), words, why);
        assert.equal(g.travels.length, 0, `${why}: no travel asked`);
      };
      no(kak, /Load a save first/, "at the title");
      g.st = { mode: "play", loading: false, map: "KokiriForest_Child", age: "child" };
      no(null, /A check: the seed keeps no place/, "no place");
      no({ ...kak, ages: "A" }, /not there for young Link\. Change age first/, "the adult's only");
      no(castle, /no map to travel to for HyruleCastle/, "no map for his age");
      no({ ...castle, name: "The wasteland's chest", folder: "HountedWasteland" }, /could not travel out of there again/, "a child stranded");
      g.st = { mode: "movie", loading: false, map: "KokiriForest_Child", age: "child" };
      no(kak, /A scene is playing: try again when it ends/, "in an event");
      g.st = { mode: "play", loading: true, map: "KokiriForest_Child", age: "child" };
      no(kak, /loading/, "in a load");
      g.st = { mode: "paused", loading: false, map: "KokiriForest_Child", age: "child" };
      assert.equal(m.go(kak, kak.name), true, "paused (a menu open): on his way");
      no(castle, /Already on the way to Kakariko's chest/, "another Go there on its way");
      log.info(`[measure] said: ${g.said.join(" | ")}`);
    },
  },

  "pure: Go there to another map: travel, the map settled 5 s in play, put each frame until a menu lets it, turned to the check": {
    fake: true, run: async (_game, assert) => {
      const { g, m } = stand({ mode: "paused", loading: false, map: "KokiriForest_Child", age: "child" });
      const ends: GoEnd[] = [];
      m.ended = (e) => ends.push(e);
      assert.ok(m.go(kak, kak.name));
      await run(m, 0.1);
      assert.deepEqual(g.travels, ["KakarikoVillage_Child"], "the child's map of the folder");
      assert.match(g.said[0], /Going to Kakariko's chest: travelling there/);
      // (the load, then a scene on arrival: nothing put meanwhile, the count started again after it)
      g.st = { mode: "loading", loading: true, map: "KakarikoVillage_Child", age: "child" };
      await run(m, 2);
      g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" };
      await run(m, 3);
      g.st = { mode: "movie", loading: false, map: "KakarikoVillage_Child", age: "child" };
      await run(m, 2);
      g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" };
      g.menu = true;
      await run(m, SETTLE_TRAVEL - 0.2);
      assert.equal(g.puts.length, 0, "not before 5 s in play after the scene");
      await run(m, 1);
      assert.equal(g.puts.length, 0, "a menu open: refused, asked again");
      assert.ok(m.going, "still on his way");
      g.menu = false;
      await run(m, 0.1);
      assert.deepEqual(g.puts, [[1, 2, 3]], "put once, when the menu shut");
      assert.equal(ends.length, 1);
      assert.ok(ends[0].ok && ends[0].name === kak.name && ends[0].seconds > SETTLE_TRAVEL, `its end told: ${JSON.stringify(ends[0])}`);
      assert.equal(m.going, null);
      await run(m, 1);
      assert.ok(g.turns.length > 5 && g.turns.every((y) => y === 0), "turned to the check (north of him) for half a second");
      const n = g.turns.length;
      await run(m, 1);
      assert.equal(g.turns.length, n, "then left alone");
    },
  },

  "pure: Go there in his own map waits 1.5 s; a travel refused for another in progress is asked again 9 s on; one refused otherwise said and dropped; a minute gives up": {
    fake: true, run: async (_game, assert) => {
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" });
        assert.ok(m.go(kak, kak.name));
        await run(m, SETTLE_SAME - 0.2);
        assert.equal(g.puts.length, 0);
        await run(m, 0.4);
        assert.equal(g.puts.length, 1, "his own map: no travel, put after 1.5 s");
        assert.equal(g.travels.length, 0);
      }
      {
        let busy = true;
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" },
          () => (busy ? { done: false, why: "another teleport is still in progress (one every 8 s)" } : { done: true, why: null }));
        assert.ok(m.go(kak, kak.name));
        await run(m, 0.2);
        assert.match(g.said.join(" | "), /another travel is still in progress .* trying again in 9 s/);
        assert.ok(m.going, "kept: asked again");
        busy = false;
        await run(m, RETRY - 1);
        assert.equal(g.travels.length, 1, "not before 9 s");
        await run(m, 1.2);
        assert.equal(g.travels.length, 2, "asked again 9 s on");
        g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" };
        await run(m, SETTLE_TRAVEL + 0.2);
        assert.equal(g.puts.length, 1, "then there");
      }
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" }, () => ({ done: false, why: "an event playing" }));
        assert.ok(m.go(kak, kak.name));
        await run(m, 0.2);
        assert.match(g.said.join(" | "), /could not travel: an event playing/);
        assert.equal(m.going, null, "dropped");
      }
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" });
        const ends: GoEnd[] = [];
        m.ended = (e) => ends.push(e);
        assert.ok(m.go(kak, kak.name));
        await run(m, GIVE_UP + 0.5);
        assert.ok(ends.length === 1 && !ends[0].ok && /not there in 60 s \(in KokiriForest_Child, play\)/.test(ends[0].why ?? ""), `its end told: ${JSON.stringify(ends)}`);
        assert.match(g.said.join(" | "), /Link did not get there/);
        assert.equal(m.going, null);
        assert.equal(g.puts.length, 0);
      }
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" });
        assert.ok(m.go(kak, kak.name));
        g.st = { mode: "title", loading: false, map: null, age: null };
        await run(m, 0.1);
        assert.equal(m.going, null, "let go at the title");
      }
    },
  },

  "pure: the game run's Go there drive: an age's checks with a place, map by map, Link's map first": {
    fake: true, run: async (_game, assert) => {
      const c = (name: string, folder: string, ages: string, at: number[] = [0, 0, 0]): Check => ({ name, folder, ages, at, face: [], area: folder, id: name, rule: "" }) as Check;
      const cs = [c("a1", "A", "C"), c("b1", "B", "CA"), c("a2", "A", "A"), c("k1", "K", "C"), c("b2", "B", "C"), c("none", "B", "C", [])];
      assert.deepEqual(goOrder(cs, "child", "K_Child").map((x) => x.name), ["k1", "a1", "b1", "b2"], "Link's map first, then by map; no place left out");
      assert.deepEqual(goOrder(cs, "adult", null).map((x) => x.name), ["a2", "b1"]);
    },
  },
} satisfies Tests;
