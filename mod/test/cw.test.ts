// Bugs 57 and 58 in play (real game only; the setting cwDrive, src/cwdrive.ts, on a NEW GAME of the seed: the runner's
// W2_NEWGAME). The drive gives young Link one item then a second and asks for the buttons it needs ("cw: ask <button>
// <frames>"; "cw: ask age adult|child": the age switched); this test presses them and the messages on the way, then
// reads the drive's lines. The runner takes the pictures at each "w2d: SHOT" line.

import type { FakeGame, Tests } from "longshot/testing";
import type { PadButton } from "longshot";
import log from "longshot/log";

const lines = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);
const has = (game: FakeGame, re: RegExp): boolean => game.logs.some((l) => re.test(l.text));
const SEC = 60;

export default {
  "real game: the clock and wheel drive: one usable item on the button without the pause menu, the wheel with two; the clock past 15:00": {
    game: true, timeout: 60 * 60 * 40, run: async (game, assert) => {
      await game.waitFor(() => has(game, /^(new seed:|check:|no seed:)/), 1800);
      if (!has(game, /^check:/)) return;   // (start 1: the seed made)
      try {
        await game.waitFor(() => has(game, /^cw: in play/), 600 * SEC);
      } catch {
        game.skip("no clock and wheel drive at this start (the setting cwDrive)");
        return;
      }
      let done = 0;
      for (let k = 0; k < 20000 && !has(game, /^cw: end/); k++) {
        const asks = lines(game, "cw: ask ");
        if (asks.length > done) {
          const a = asks[done++];
          log.info(`[game] ${a}`);
          const age = /^cw: ask age (adult|child)/.exec(a);
          const press = /^cw: ask (\w+) (\d+)/.exec(a);
          if (age) await game.switchAge(age[1] as "adult" | "child").catch((e) => log.warn(`switch age: ${e}`));
          else if (press) game.hold(press[1] as PadButton, Number(press[2]));
          await game.frames(0.5 * SEC);
          continue;
        }
        const st = game.state();
        // (a get scene or a message on the way: pressed through, as a player does; not while the drive's ask is held)
        if (st.mode !== "play" && !st.loading) await game.press("a");
        await game.frames(1 * SEC);
      }
      for (const l of game.logs) if (/^(cw|wheel|w2d):/.test(l.text)) log.info(`[game] ${l.text}`);
      assert.ok(has(game, /^cw: end/), "the drive ended");
      assert.ok(has(game, /^cw: flags: HavePlayedEvent\.Dm_HrlField_0020 1/), "the send-off marked played in a new game");
      const one = lines(game, "cw: wheel with Item_Boomerang:")[0] ?? "";
      assert.match(one, /usable \[Item_Boomerang\]; assigned \[Item_Boomerang\]/, "the one usable item on the button");
      const two = lines(game, "cw: wheel with Item_Bottle:")[0] ?? "";
      assert.match(two, /assigned \[Item_Boomerang\]/, "the choice kept with a second item");
      assert.ok(has(game, /^cw: clock PAST 15:00/), lines(game, "cw: clock ").slice(-3).join(" | "));
    },
  },
} satisfies Tests;
