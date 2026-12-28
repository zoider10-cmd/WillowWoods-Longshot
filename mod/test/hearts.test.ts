import type { Tests } from "longshot/testing";
import { Containers, Hearts, SETTLE } from "../src/hearts.ts";

/** A game where a piece granted by a mod only counts up, as Longshot's does. */
function game(pieces: number, maxLife = 12, ok = { set: true, take: true }) {
  const g = { pieces, maxLife, play: true, made: 0 };
  const h = new Hearts({ inPlay: () => g.play, pieces: () => g.pieces, maxLife: () => g.maxLife,
    setMaxLife: (v) => { if (ok.set) g.maxLife = v; return ok.set; }, take: (n) => { if (ok.take) g.pieces -= n; return ok.take; }, made: () => { g.made++; } });
  const run = (n: number): void => { for (let i = 0; i < n; i++) h.step(); };
  return { g, run };
}

export default {
  "hearts: a fourth piece the mod gave makes a heart, once; three do not": (_game, assert) => {
    const { g, run } = game(3);
    run(SETTLE * 3);
    assert.deepEqual([g.pieces, g.maxLife], [3, 12]);
    g.pieces = 4;
    run(SETTLE - 1);
    assert.equal(g.maxLife, 12, "the game's own scene first");
    run(SETTLE * 4);
    assert.deepEqual([g.pieces, g.maxLife, g.made], [0, 16, 1]);
  },
  "hearts: more than four keep the rest; out of play nothing is done; a heart made by the game first leaves it nothing": (_game, assert) => {
    const a = game(9);
    a.run(SETTLE * 5);
    assert.deepEqual([a.g.pieces, a.g.maxLife], [1, 20]);
    const b = game(4);
    b.g.play = false; b.run(SETTLE * 3);
    assert.deepEqual([b.g.pieces, b.g.maxLife], [4, 12]);
    const c = game(4);
    c.run(SETTLE - 5); c.g.pieces = 0; c.g.maxLife = 16; c.run(SETTLE * 3);
    assert.deepEqual([c.g.pieces, c.g.maxLife, c.g.made], [0, 16, 0]);
  },
  "hearts: refused by the game, nothing is lost or made twice; never past 20": (_game, assert) => {
    const a = game(4, 12, { set: false, take: true }); a.run(SETTLE * 2);
    assert.deepEqual([a.g.pieces, a.g.maxLife], [4, 12]);
    const b = game(4, 12, { set: true, take: false }); b.run(SETTLE * 2);
    assert.deepEqual([b.g.pieces, b.g.maxLife, b.g.made], [4, 12, 0]);
    const c = game(4, 80); c.run(SETTLE * 2);
    assert.deepEqual([c.g.pieces, c.g.maxLife], [4, 80]);
  },

  "hearts: a Heart Container the mod gives raises most life once its check is done, waits for play, and follows the save back": (_game, assert) => {
    let kept: string | undefined, maxLife = 12, play = false, takes = true;
    const done = new Set<string>();
    const c = new Containers(["a", "b"], { inPlay: () => play, maxLife: () => maxLife, setMaxLife: (v) => { if (takes) maxLife = v; return takes; },
      isDone: (id) => done.has(id), load: () => kept, keep: (v) => { kept = v; } });
    const look = (n = 1): void => { for (let i = 0; i < 10 * n; i++) c.step(); };
    play = true; look(3);
    assert.equal(maxLife, 12, "no check done");
    done.add("a"); done.add("other"); play = false; look(3);
    assert.equal(maxLife, 12, "not in play");
    play = true; takes = false; look(3);
    assert.equal(maxLife, 12, "refused: tried again");
    c.load();   // (the save the game made at the take, before the heart: the check done, no note. Still given, once)
    const wait = Math.ceil(SETTLE / 10) + 2;   // (looks until a check done has settled)
    takes = true; look(5);
    // (review finding 2026-12-22: the game writes the save it asked for at the take a little later; a heart raised at
    //  once could be in that save without its note, and be given again after a death. Given only once the check has
    //  read done for SETTLE frames of play: heart and note then go into the same, later save)
    assert.equal(maxLife, 12, "not before the check has settled");
    look(wait);
    assert.equal(maxLife, 16);
    look(wait);
    assert.equal(maxLife, 16, "once");
    const before = kept;
    done.add("b"); look(5);
    assert.equal(maxLife, 16, "the second waits its own time");
    play = false; look(wait); play = true; look(5);
    assert.equal(maxLife, 16, "time out of play does not count");
    look(wait);
    assert.equal(maxLife, 20);
    kept = before; maxLife = 16; done.delete("b"); c.load(); look(wait);   // (an older save: heart, note and check all gone)
    assert.equal(maxLife, 16);
    maxLife = 80; done.add("b"); look(wait);
    assert.equal(maxLife, 80, "never past 20 hearts");
  },
} satisfies Tests;
