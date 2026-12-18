// Stage D in play (real game only; the setting buyDrive and the test pins' Kokiri shelves, src/buydrive.ts): the entry
// puts Link at the Kokiri shop's counter, this test talks and buys. A shelf of another item: it reaches the pouch and the
// rupees go down by its price. Two Heart Containers, one with hearts missing and one at full hearts: Link's most life
// and life before and after, right after, a second later and after a map change, with pictures of the HUD taken by the
// runner over the control bridge at each "buy: SHOT" line (bug 207:
// an empty heart drawn between full ones after a container bought from a shelf; Longshot #3656).

import type { FakeGame, Tests } from "longshot/testing";
import type { PadButton } from "longshot";
import log from "longshot/log";

const lines = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);
const has = (game: FakeGame, re: RegExp): boolean => game.logs.some((l) => re.test(l.text));
const SEC = 60;
const PAD: Readonly<Record<string, PadButton>> = { LEFT: "dpadLeft", RIGHT: "dpadRight", UP: "dpadUp", DOWN: "dpadDown" };

/** One try as the entry asks: the talk (A), then A through the keeper's lines and "I'd like to browse" until the entry
 *  says the shelves are up ("buy: try N browsing", its flag; the short-stock keeper of a new game has a greeting of 2
 *  pages, the stocked one other lines; past 8 presses an UP first, should the choices' cursor rest on "Let's chat"),
 *  the cursor's moves, the shelf (A: its price and choices), "I'll buy!" (A), then B until back in play (the "You got"
 *  pages, the "Thank you" and the browse closed, however many they are). */
async function buyOnce(game: FakeGame, n: number, moves: string[]): Promise<void> {
  await game.press("a"); await game.frames(3 * SEC);
  const up = (): boolean => has(game, new RegExp(`^buy: try ${n}(?: browsing|: the shelves never came up)`));
  for (let k = 0; k < 24 && !up(); k++) {
    if (k === 8 || k === 16) { await game.press("dpadUp"); await game.frames(0.6 * SEC); }
    await game.press("a"); await game.frames(1.5 * SEC);
  }
  if (!lines(game, `buy: try ${n} browsing`).length) {
    for (let k = 0; k < 24; k++) {
      const st = game.state();
      if (st.mode === "play" && !st.loading) return;
      await game.press("b"); await game.frames(2.5 * SEC);
    }
    return;
  }
  // (w2shops12: with 1 s and 0.6 s, the shelf screen took the moves late or not at all, the cursor stopped on a Heart
  //  Container and a later press put the price's choice on "Never mind": 3 s for the screen, 1 s a move; then UP on the
  //  price's choice, which starts on "I'll buy!" but may have been moved, then A)
  await game.frames(3 * SEC);
  for (const m of moves) { await game.press(PAD[m]); await game.frames(1 * SEC); }
  await game.press("a"); await game.frames(2 * SEC);
  await game.press("dpadUp"); await game.frames(0.6 * SEC);
  await game.press("a"); await game.frames(2.5 * SEC);
  for (let k = 0; k < 24; k++) {
    const st = game.state();
    if (st.mode === "play" && !st.loading) return;
    await game.press("b"); await game.frames(2.5 * SEC);
  }
}

export default {
  "real game: the buy drive: another item bought reaches the pouch, the rupees paid; two Heart Containers (hurt, full) give their heart (bug 207's pictures)": {
    game: true, timeout: 60 * 60 * 25, run: async (game, assert) => {
      await game.waitFor(() => has(game, /^(new seed:|check:|no seed:)/), 1800);
      if (!has(game, /^check:/)) return;   // (start 1: the seed made)
      // (a new game: its first messages pressed through, as a player does, until the drive has Link at the counter)
      for (let k = 0; k < 240 && !has(game, /^buy: (Link at|end|never in play)/); k++) {
        const st = game.state();
        if (st.mode !== "play" && !st.loading) await game.press("a");
        await game.frames(1.5 * SEC);
      }
      try {
        await game.waitFor(() => has(game, /^buy: (goals|end)/), 120 * SEC);
      } catch {
        game.skip("no buy drive at this start (the setting buyDrive)");
        return;
      }
      for (const l of lines(game, "buy: goals")) log.info(`[game] ${l}`);
      for (let n = 1; n < 40; n++) {
        // (between tries: a scene or message on the way, a map's first visit, pressed through as a player does)
        for (let k = 0; k < 1200 && !has(game, new RegExp(`^buy: (try ${n} at the counter:|end)`)); k++) {
          const st = game.state();
          if (st.mode !== "play" && !st.loading) await game.press("a");
          await game.frames(1.5 * SEC);
        }
        await game.waitFor(() => has(game, new RegExp(`^buy: (try ${n} at the counter:|end)`)), 60 * SEC);
        if (has(game, /^buy: end/) && !lines(game, `buy: try ${n} at the counter:`).length) break;
        const ask = lines(game, `buy: try ${n} at the counter:`)[0];
        log.info(`[game] ${ask}`);
        const m = /moves ([A-Z,]*) pages (\d)/.exec(ask);
        assert.ok(m, ask);
        await buyOnce(game, n, m![1] ? m![1].split(",") : []);
        await game.waitFor(() => lines(game, `buy: try ${n} done:`).length > 0 || has(game, /^buy: end/), 300 * SEC);
        for (const l of lines(game, `buy: try ${n} done:`)) log.info(`[game] ${l}`);
      }
      await game.waitFor(() => has(game, /^buy: end/), 10 * 60 * SEC);
      for (const l of game.logs) if (/^buy: (item|hc\d|SHOT)/.test(l.text)) log.info(`[game] ${l.text}`);
      // bug 207: the shops' flow read back at this start (src/gauge.ts): it tells the heart gauge after a purchase
      const gauge = lines(game, "check gauge: ");
      for (const l of gauge) log.info(`[game] ${l}`);
      assert.ok(gauge.some((l) => / tells the heart gauge after a purchase, as made$/.test(l)), `the shops' flow as made: ${gauge.join("; ")}`);
      // another item: bought once, its count in the pouch up, the rupees down by its price
      const item = lines(game, "buy: try ").find((l) => / done: item: .*the goal's shelf/.test(l));
      assert.ok(item, "the shelf of another item bought");
      const im = /paid (\d+) \((\d+) -> (\d+)\), \S+ held (\S+) -> (\S+);/.exec(item!);
      assert.ok(im && Number(im[2]) - Number(im[3]) === Number(im[1]) && Number(im[5]) > Number(im[4] === "null" ? 0 : im[4]), `the pouch and rupees: ${item}`);
      // the Heart Containers: each gives Link a heart container (4 quarters more), hurt and at full hearts
      for (const tag of ["hc1", "hc2"]) {
        const done = lines(game, "buy: try ").find((l) => new RegExp(` done: ${tag}: .*the goal's shelf`).test(l));
        assert.ok(done, `${tag} bought`);
        const hm = /before (\d+)\/(\d+), now most life (\d+), life (\d+)/.exec(done!);
        assert.ok(hm, done);
        log.info(`[game] ${tag}: most life ${hm![1]} -> ${hm![3]}, life ${hm![2]} -> ${hm![4]}`);
        assert.equal(Number(hm![3]), Number(hm![1]) + 4, `${tag}: a heart container more: ${done}`);
        // (the pictures are the runner's, over the control bridge: asked here, each with Link's life then)
        // bug 207: the hearts' row right after, a second on and after a map change (the runner's three pictures), the
        // container's heart kept in each (the row itself is looked at in the pictures)
        for (const when of ["now", "1s", "map"]) assert.equal(lines(game, `buy: SHOT buy-${tag}-${when} `).length, 1, `${tag}'s picture ${when} asked`);
        for (const after of ["a second on", "after a map change"]) {
          const l = lines(game, `buy: ${tag} ${after}`)[0];
          assert.ok(l, `${tag} ${after} told`);
          assert.equal(Number(/most life (\d+)/.exec(l)![1]), Number(hm![3]), `${tag} ${after}: ${l}`);
        }
      }
    },
  },
} satisfies Tests;
