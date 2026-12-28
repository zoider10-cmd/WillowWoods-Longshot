// Bug 298 in the real game (setting doorDrive = "jabu", src/jabudrive.ts): a seed with another dungeon behind Jabu-Jabu's
// door, the quest past the belly's first scene; at Zora's Fountain his mouth opens as Link nears and leads where the
// seed says, and his body stops Link from the side. The runner walks Link and takes the pictures (control bridge).

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { noDoorsSeed } from "./doorseed.ts";
import { keepSeed } from "./seedinforce.ts";

// Read the drive's short fields even if the game's log cut off the rest of the JSON.
function reachedMouthDestination(line: string): boolean {
  const want = /"want":"(\w+)"/.exec(line)?.[1];
  return !!want && want !== "undefined" && want !== "ZoraFountain_Child" && /"arrived":"(\w+)"/.exec(line)?.[1] === want;
}

// Bug 767: the Boomerang chest's room in the belly (room 9) opens by a switch that wants Link and Princess Ruto on it, and
// after Big Octo's lift she is gone for good. src/jabudoor.ts opens it then, by the room's three saved flags.
const BELLY = "InsideJabuJabuBelly", DEFEAT = "Get_StoneOfWater_BigOctoDefeat", LIFT = "HavePlayedEvent.Get_StoneOfWater_RutoGetStone";
/** The way out, the room done, the way in: the way in last, or Link could be shut in with the game's saving off */
const DOOR = ["InsideJabuJabuBelly_Room09Door", "Insidejabujabu_Room9_Cleared", "Insidejabujabu_Room7_Cleared"];
const at = (x: number, y: number, z: number) => ({ x, y, z });
const HALL = at(-10, 92.4, -140), BY_DOOR = at(-16.5, 92.1, -131.7), CHEST_ROOM = at(-30, 92.4, -130);
const LONG = 400;   // (frames: longer than anything the mod waits for here)
/** The belly's door in the fake game; the flags of it that are on, and Link's place there. `seed` null: none. */
async function belly(game: FakeGame, on: readonly string[], where = HALL, o: { seed?: number | null; age?: "child" | "adult"; not?: string } = {}): Promise<void> {
  if (o.seed !== null) keepSeed(game, o.seed ?? 5);
  await game.start();
  for (const f of [...DOOR, DEFEAT, LIFT]) if (f !== o.not) game.setFlag(f, on.includes(f) ? 1 : 0, { kind: "bool" });
  game.setPlayer({ life: 12, maxLife: 12, position: where });
  game.enterMap(BELLY, { age: o.age ?? "child" });
}
const doorOf = (game: FakeGame): number[] => DOOR.map((f) => Number(game.flag(f)));
/** The belly's flags and any chest's the mod asked the game to write so far, in order: the refused ones too (Longshot
 *  refuses every write out of play, so a count of those taken would never tell an asking at the wrong time) */
const written = (game: FakeGame): string[] => game.writes.map((w) => w.flag).filter((n) => /jabu|StoneOfWater|TreasureBox/i.test(n));

export default {
  "Bug 767: with Big Octo beaten the Boomerang chest's room opens: the way out first, the way in last, each once and nothing else": {
    fake: true, run: async (game, assert) => {
      await belly(game, [DEFEAT, LIFT]);
      await game.waitFor(() => game.flag(DOOR[2]) === 1, LONG);
      assert.deepEqual(doorOf(game), [1, 1, 1]);
      await game.frames(LONG);
      assert.deepEqual(written(game), DOOR, "in this order, and no chest marked as opened");
      assert.deepEqual(game.faults, []);
    },
  },
  "Bug 767: an adult in the belly: the same": {
    fake: true, run: async (game, assert) => {
      await belly(game, [DEFEAT, LIFT], BY_DOOR, { age: "adult" });
      await game.waitFor(() => game.flag(DOOR[2]) === 1, LONG);
      assert.deepEqual(written(game), DOOR);
    },
  },
  "Bug 767: not in a scene, a menu or a load, nor with Link in the room; then at once": {
    fake: true, run: async (game, assert) => {
      await belly(game, [LIFT]);
      for (const mode of ["movie", "paused"] as const) {
        game.setState({ mode }); game.setFlag(DEFEAT, 1, { kind: "bool" });
        await game.frames(LONG);
        assert.deepEqual(written(game), [], mode);
      }
      game.setState({ mode: "loading" }); await game.frames(LONG);
      assert.deepEqual(written(game), [], "a load");
      game.setPlayer({ position: CHEST_ROOM });
      game.enterMap(BELLY); await game.frames(LONG);
      assert.deepEqual(written(game), [], "in the room");
      game.setPlayer({ position: HALL });
      await game.waitFor(() => game.flag(DOOR[2]) === 1, LONG);
      assert.deepEqual(written(game), DOOR);
    },
  },
  "Bug 767: a room begun and left (its way in open): the way out and the room are set, and the chest's room no longer shuts": {
    fake: true, run: async (game, assert) => {
      await belly(game, [DEFEAT, LIFT, DOOR[2]]);
      await game.waitFor(() => game.flag(DOOR[1]) === 1, LONG);
      assert.deepEqual(written(game), DOOR.slice(0, 2));
      await game.frames(LONG);
      // (and one only half set, whichever: the rest is set)
      for (const f of [DOOR[0], DOOR[2]]) {
        game.setFlag(f, 0, { kind: "bool" });
        await game.waitFor(() => game.flag(f) === 1, LONG);
      }
    },
  },
  "Bug 767: Ruto's scene on the lift had, Big Octo not yet beaten: at the next load of the belly, never in that visit": {
    fake: true, run: async (game, assert) => {
      await belly(game, []);
      await game.frames(LONG);
      game.setFlag(LIFT, 1, { kind: "bool" });   // (the scene, in this visit)
      await game.frames(LONG);
      assert.deepEqual(written(game), [], "the same visit");
      game.setState({ mode: "loading" }); await game.frames(20);
      game.enterMap(BELLY);
      await game.waitFor(() => game.flag(DOOR[2]) === 1, LONG);
      assert.deepEqual(written(game), DOOR);
    },
  },
  "Bug 767: left alone: Ruto still there, the room done already, another map, a flag the game does not know": {
    fake: true, run: async (game, assert) => {
      await belly(game, []);
      await game.frames(LONG);
      assert.deepEqual(written(game), [], "she is there: the switch is hers and Link's");
      game.enterMap("ZoraFountain_Child"); game.setFlag(DEFEAT, 1, { kind: "bool" }); game.setFlag(LIFT, 1, { kind: "bool" });
      await game.frames(LONG);
      assert.deepEqual(written(game), [], "outside");
      for (const f of DOOR) game.setFlag(f, 1, { kind: "bool" });
      game.enterMap(BELLY); await game.frames(LONG);
      assert.deepEqual(written(game), [], "done");
    },
  },
  "Bug 767: another save without Ruto's scene, its load not seen: the scene is asked again, and nothing is set": {
    fake: true, run: async (game, assert) => {
      await belly(game, [LIFT], CHEST_ROOM);
      await game.frames(LONG);
      game.setFlag(LIFT, 0, { kind: "bool" }); game.setPlayer({ position: HALL });
      await game.frames(LONG);
      assert.deepEqual(written(game), []);
    },
  },
  "Bug 767: a write the game refuses: the way in is never asked for, three tries a visit, said once; tried again at the next": {
    fake: true, run: async (game, assert) => {
      await belly(game, [DEFEAT, LIFT], HALL, { not: DOOR[1] });
      game.setFlag(DOOR[1], 0, { kind: "uint" });   // (a kind the game's flags are never written in)
      await game.frames(LONG);
      // (the way out took at the first try; a refused one is listed as it is asked, a taken one at the frame's end)
      const taken = (): string[] => game.writes.filter((w) => w.result === "ok" && DOOR.includes(w.flag)).map((w) => w.flag);
      const refused = (): string[] => game.writes.filter((w) => w.result !== "ok" && DOOR.includes(w.flag)).map((w) => w.flag);
      const warned = (): number => game.logs.filter((l) => l.text.includes("the Boomerang chest's room could not be opened")).length;
      assert.deepEqual([taken(), refused()], [[DOOR[0]], [DOOR[1], DOOR[1], DOOR[1]]]);
      assert.deepEqual([doorOf(game)[0], doorOf(game)[2], warned()], [1, 0, 1]);
      assert.ok(!game.logs.some((l) => l.text.includes("chest's room opens")), "not told as done");
      game.setState({ mode: "loading" }); await game.frames(20);
      game.setFlag(DOOR[1], 0, { kind: "bool" }); game.enterMap(BELLY);
      await game.waitFor(() => game.flag(DOOR[2]) === 1, LONG);
      assert.deepEqual([taken(), refused().length], [DOOR, 3]);
    },
  },
  "Bug 767: a game without one of the three flags: none is set": {
    fake: true, run: async (game, assert) => {
      await belly(game, [DEFEAT, LIFT], HALL, { not: DOOR[2] });
      await game.frames(LONG);
      assert.deepEqual(written(game), []);
    },
  },
  "Bug 767: with no seed nothing is set": {
    fake: true, run: async (game, assert) => {
      await belly(game, [DEFEAT, LIFT], HALL, { seed: null });
      await game.frames(LONG);
      assert.deepEqual(written(game), []);
    },
  },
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
