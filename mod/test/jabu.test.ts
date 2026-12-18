// Bug 298 in the real game (setting doorDrive = "jabu", src/jabudrive.ts): a seed with another dungeon behind Jabu-Jabu's
// door, the quest past the belly's first scene; at Zora's Fountain his mouth opens as Link nears and leads where the
// seed says, and his body stops Link from the side. The runner walks Link and takes the pictures (control bridge).

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { noDoorsSeed } from "./doorseed.ts";

// Read the drive's short fields even if the game's log cut off the rest of the JSON.
function reachedMouthDestination(line: string): boolean {
  const want = /"want":"(\w+)"/.exec(line)?.[1];
  return !!want && want !== "undefined" && want !== "ZoraFountain_Child" && /"arrived":"(\w+)"/.exec(line)?.[1] === want;
}

export default {
  "pure: Jabu 298 needs the final map, not a loading frame or a missing destination": {
    fake: true, run: async (_game, assert) => {
      assert.ok(reachedMouthDestination('mouth: {"want":"BottomOfTheWell","arrived":"BottomOfTheWell","maps":['));
      assert.equal(reachedMouthDestination('mouth: {"want":"BottomOfTheWell","arrived":"ZoraFountain_Child","led":true}'), false, "a brief visit is not arrival");
      assert.equal(reachedMouthDestination('mouth: {"led":true}'), false, "no destination");
      assert.equal(reachedMouthDestination('mouth: {"want":"ZoraFountain_Child","arrived":"ZoraFountain_Child"}'), false, "never left");
    },
  },
  "a seed without doors is told apart by the content's line (the game test skips it, not waiting for a drive)": {
    fake: true, run: async (_game, assert) => {
      const plain = "content: seed 31 (makeSeed) declared: 40 chests, 2 item copies, doors and bosses as the game has them, in 12 ms";
      const doors = "content: seed 7 (makeSeed) declared: 40 chests, 12 doors and 3 boss rooms led elsewhere (14 placements, 3 requests, 2 flows), in 12 ms";
      assert.equal(noDoorsSeed(["other", plain]), true);
      assert.equal(noDoorsSeed([doors]), false);
      assert.equal(noDoorsSeed(["no content line yet"]), false);
    },
  },
  "real game: Jabu-Jabu's mouth in a door seed: the fish's flag with the mouth's, solid from the side, open and leading in from the front (bug 298)": {
    game: true, timeout: 60 * 60 * 30, run: async (game, assert) => {
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      if (!game.logs.some((l) => l.text.startsWith("check:"))) game.skip("this start made the seed: the next start plays it");
      if (noDoorsSeed(game.logs.map((l) => l.text))) game.skip("the seed leads no door elsewhere (no door seed)");
      try {
        await game.waitFor(() => game.logs.some((l) => l.text.startsWith("jabu drive: ") || l.text.startsWith("door drive: ")), 3600);
      } catch {
        game.skip("no door drive at this start (the setting doorDrive)");   // (the content's line not seen: a drive's lines are the test)
        return;
      }
      if (!game.logs.some((l) => l.text.startsWith("jabu drive: "))) game.skip("the setting doorDrive is not jabu");
      await game.waitFor(() => game.logs.some((l) => /^jabu drive: (?:.*: )?end$/.test(l.text)), 60 * 60 * 25);
      for (const l of game.logs.filter((x) => x.text.startsWith("jabu drive: "))) log.info(`[jabu] ${l.text}`);
      const line = (p: string): string => game.logs.find((l) => l.text.startsWith(`jabu drive: ${p}`))?.text ?? "";
      assert.ok(line("at the fountain: "), "the drive never reached Zora's Fountain");
      assert.ok(/past Step08: true/.test(line("past Step08: ")) || /Step09|Step1|Complete/.test(line("in the belly: ")), `the quest is not past Step08: ${line("past Step08: ")} ${line("in the belly: ")}`);
      // a control (doorDrive = "jabu-control": the save's own flags, as before the fix) says what it saw and asks nothing more
      if (line("start (").includes("control")) { log.info(`[jabu] control: side ${line("side: ")}; mouth ${line("mouth: ")}`); return; }
      for (const when of ["as loaded: ", "at the fountain: "]) {
        const text = line(when);
        assert.ok(/JabJabOpenedMouth=1\b/.test(text) && /GaveFishToJabJab=1\b/.test(text), `the mouth and fish flags: ${text}`);
      }
      // (read by their words: the game's log cuts a long line, so the JSON may not be whole)
      assert.ok(/"through":false/.test(line("side: ")), `his side let Link through: ${line("side: ")}`);
      const start = Number(/side start: ([\d.]+)/.exec(line("side start: "))?.[1]);
      assert.ok(start > 14 && start < 18, `side start outside the body: ${line("side start: ")}`);
      assert.equal(line("side stop: "), "jabu drive: side stop: true", "steady distance while swimming against the side");
      const nearest = Number(/"nearest":([\d.]+)/.exec(line("side: "))?.[1]);
      // The fin can stop him farther out than the flank. Require movement from the recorded start in either case.
      assert.ok(nearest > 8 && start - nearest >= 1.5, `expected Link to swim to the side and stop: ${line("side: ")}`);
      assert.equal(line("settled: "), "jabu drive: settled: true", "three seconds in play at the destination");
      assert.ok(reachedMouthDestination(line("mouth: ")),
        `his mouth did not lead where the seed says: ${line("mouth: ")}`);
    },
  },
} satisfies Tests;
