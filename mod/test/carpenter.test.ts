// The head carpenter's scene on the road to Gerudo's Fortress (src/carpenter.ts, bug 682): his Yes puts the Spirit Temple's
// quest to its first step whatever its step was, so a quest further on never meets it, and what else the scene does is
// done for it. And Malon's lesson at Lon Lon Ranch (src/malon.ts, bugs 886 and 908), shut for good once the Epona quest
// leaves the lesson's step without it, on or back. Fake game: no scene is run.

import type { FakeGame, Tests } from "longshot/testing";
import { CARPENTER_FLAG, CARPENTER_SCENE, SPIRIT_QUEST, sceneCure } from "../src/carpenter.ts";
import { EPONA_QUEST, MALON_DEAF, MALON_LINE, MALON_TAUGHT, malonShut } from "../src/malon.ts";
import { FP } from "../src/fp.ts";
import { NEW_PLACEMENT, cutSettings, encodeOptions, presetSettings, settingsStamp } from "../src/fixed.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";

/** The quest's steps in the game's order: up to the one his Yes asks for, those it would put back, its end. */
const BEFORE = ["NotReady", "Ready", "Step01"];
const PAST = ["Step02", "Step03", "Step04", "Step05", "Step05_01", "Step05_02", "Step05_03", "Step06", "Step07", "Step07_pre00", "Step07_00",
  "Step08", "Step08_01", "Step09", "Step09_01", "Step10"];
const STEPS = [...BEFORE, ...PAST, "Complete"];

/** Seed 6 of these settings in force in the fake game, or a game with no seed. */
async function seeded(game: FakeGame, settings: ReturnType<typeof cutSettings> | null): Promise<void> {
  const MAP = "TestMapA_Child", file = `Banc/TestMapA/${MAP}_Dynamic.bcett.byml.zs`;
  game.contentData({
    placements: { [MAP]: [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, layer: "dynamic" }] },
    maps: { [MAP]: "TestMapA" },
  });
  if (settings) {
    const pb = new PlanBuilder(6, settingsStamp(settings), "test");
    pb.pl = NEW_PLACEMENT;
    pb.options = encodeOptions(settings);
    pb.chest(file, "00000000000000a1", "Item_TestOne", "Item_TestOne");
    pb.fp = FP;
    const parts = toParts(pb.build());
    game.setSetting("seed", 6);
    game.setSetting("trust", true);
    for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  }
  await game.start();
  await game.frames(1);
}
/** The same, adult Link in the valley. */
async function valley(game: FakeGame, settings: ReturnType<typeof cutSettings> | null, had = 0): Promise<void> {
  await seeded(game, settings);
  game.setGameDataList({ enums: { [SPIRIT_QUEST]: STEPS } });
  spirit(game, "NotReady");
  game.setFlag(CARPENTER_FLAG, 1, { kind: "bool" });   // (as a new game starts)
  game.setFlag(CARPENTER_SCENE, had, { kind: "bool" });
  game.enterMap("GerudoValley_Adult", { age: "adult" });
  await game.frames(200);
}
const spirit = (game: FakeGame, step: string) => game.setFlag(SPIRIT_QUEST, step as never, { kind: "enum" });
/** [the scene had, he does not answer to Cojiro and the saw] */
const flags = (game: FakeGame) => [Number(game.flag(CARPENTER_SCENE)), Number(game.flag(CARPENTER_FLAG))];

/** The Epona quest's steps in the game's order: those before the one her own area at the ranch works at (her grown self's
 *  hint, and her talks at the castle and the Market, ask for the last two whatever the step was), that one, the lesson's
 *  own, those after it (Ingo's ride and races; our own event for Epona's Song ends the quest). */
const EPONA_EARLY = ["NotReady", "Ready", "GuideToLonLonRanch", "GuideToLonLonRanchAdult"];
const EPONA_HERS = "ReadyForGetEponaSong";
const EPONA_TAUGHT = "AfterGetEponaSong";
const EPONA_PAST = ["ReadyForGambleRace", "AfterTalkMalon", "GambleRacePlaying", "AfterWonGambleRace", "Complete"];
const epona = (game: FakeGame, step: string) => game.setFlag(EPONA_QUEST, step as never, { kind: "enum" });
/** Bug 886's save (908's, at a step before hers), young Link in Hyrule Field: her line said, no lesson had, the quest at `step`, and she is deaf. */
function ranch(game: FakeGame, step: string, o: { line?: number; taught?: number; age?: "child" | "adult" } = {}): void {
  const age = o.age ?? "child";
  game.setGameDataList({ enums: { [EPONA_QUEST]: [...EPONA_EARLY, EPONA_HERS, EPONA_TAUGHT, ...EPONA_PAST] } });
  epona(game, step);
  game.setFlag(MALON_DEAF, 1, { kind: "bool" });
  game.setFlag(MALON_LINE, o.line ?? 1, { kind: "bool" });
  game.setFlag(MALON_TAUGHT, o.taught ?? 0, { kind: "bool" });
  game.enterMap(age === "child" ? "HyruleField_Child" : "HyruleField_Adult", { age });
}
const deaf = (game: FakeGame) => Number(game.flag(MALON_DEAF));
const malonSaid = (game: FakeGame) => game.logs.filter((l) => l.text.startsWith("malon's lesson:")).length;
const LONG = 600;   // (frames: far past the look that would write)

export default {
  "the carpenter's scene: past the Spirit quest's first step it is taken as had, once he answers to the saw": (_game, assert) => {
    for (const step of PAST) {
      assert.equal(sceneCure({ had: 0, cojiro: 1, spirit: step }), "answers", `${step}: what the scene does besides comes first`);
      assert.equal(sceneCure({ had: 0, cojiro: 0, spirit: step }), "had", step);
      assert.equal(sceneCure({ had: 0, cojiro: null, spirit: step }), "had", `${step}: a game without that flag`);
      for (const cojiro of [0, 1, null]) assert.equal(sceneCure({ had: 1, cojiro, spirit: step }), null, `${step}: had already`);
    }
  },
  "the carpenter's scene: in the game's own order, with the quest finished or anything not known, it is left alone": (_game, assert) => {
    for (const step of [...BEFORE, "Complete", "Step11", "Step020", "", null]) {
      for (const had of [0, 1, null]) for (const cojiro of [0, 1, null]) assert.equal(sceneCure({ had, cojiro, spirit: step }), null, `${step} ${had} ${cojiro}`);
    }
    for (const step of PAST) for (const cojiro of [0, 1, null]) assert.equal(sceneCure({ had: null, cojiro, spirit: step }), null, `${step}: a scene not known`);
  },
  "the carpenter's scene: with a seed in force a quest that is further on never meets it (bug 682)": {
    fake: true, run: async (game, assert) => {
      await valley(game, presetSettings(1, false));
      for (const step of BEFORE) { spirit(game, step); await game.frames(60); assert.deepEqual(flags(game), [0, 1], step); }
      spirit(game, "Step05");   // (the Requiem's lesson at the Colossus, had before the valley)
      const quest = game.flag(SPIRIT_QUEST);
      await game.waitFor(() => flags(game)[0] === 1, 200);
      assert.deepEqual(flags(game), [1, 0]);
      const said = game.logs.filter((l) => l.text.startsWith("carpenter:")).length;
      await game.frames(400);
      assert.equal(game.logs.filter((l) => l.text.startsWith("carpenter:")).length, said, "done once");
      assert.equal(game.flag(SPIRIT_QUEST), quest, "the quest itself is not touched");
    },
  },
  "the carpenter's scene: a save that is further on already is mended at its load, in the preset with all shuffled too": {
    fake: true, run: async (game, assert) => {
      await valley(game, presetSettings(3, false));
      spirit(game, "Step08_01");
      game.setFlag(CARPENTER_FLAG, 1, { kind: "bool" });
      game.setFlag(CARPENTER_SCENE, 0, { kind: "bool" });
      game.saveGame(0);
      game.reload();
      await game.waitFor(() => flags(game)[0] === 1, 200);
      assert.deepEqual(flags(game), [1, 0]);
    },
  },
  "the carpenter's scene: finished or had already, nothing is written": {
    fake: true, run: async (game, assert) => {
      await valley(game, presetSettings(4, false));
      spirit(game, "Complete");
      await game.frames(200);
      assert.deepEqual(flags(game), [0, 1], "finished: his Yes leaves a finished quest alone");
      game.setFlag(CARPENTER_SCENE, 1, { kind: "bool" });
      spirit(game, "Step05");
      await game.frames(200);
      assert.deepEqual(flags(game), [1, 1], "had already");
    },
  },
  "the carpenter's scene: in a game with no seed nothing is written": {
    fake: true, run: async (game, assert) => {
      await valley(game, null);
      spirit(game, "Step05");
      await game.frames(300);
      assert.deepEqual(flags(game), [0, 1], "no seed");
    },
  },
  "Malon's lesson: her line said, no lesson had, and the quest moved on by the adult: she hears the ocarina again (bug 886)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(1, false));
      ranch(game, "ReadyForGetEponaSong");
      await game.frames(LONG);
      assert.equal(deaf(game), 1, "at the step of her own area the game decides, and nothing is written");
      ranch(game, "ReadyForGambleRace", { age: "adult" });   // (the adult said yes to Ingo's ride)
      await game.frames(LONG);
      assert.equal(deaf(game), 1, "not while Link is an adult");
      ranch(game, "ReadyForGambleRace");
      await game.waitFor(() => deaf(game) === 0, LONG);
      assert.equal(deaf(game), 0, "she hears it");
      assert.deepEqual([game.flag(MALON_LINE), game.flag(MALON_TAUGHT)].map(Number), [1, 0], "nothing else of hers is touched");
      assert.equal(malonSaid(game), 1);
      await game.frames(LONG);
      assert.equal(malonSaid(game), 1, "done once");
    },
  },
  "Malon's lesson: a save that is stuck already is mended at its load, in the preset with all shuffled too (bug 886)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(3, false));
      ranch(game, "Complete", { age: "adult" });
      game.enterMap("HyruleField_Child", { age: "child" });
      game.saveGame(0);
      game.reload();
      await game.waitFor(() => deaf(game) === 0, LONG);
      assert.equal(deaf(game), 0);
    },
  },
  "Malon's lesson: had already, or her line still to come, nothing is written (bug 886)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(4, false));
      for (const step of [EPONA_TAUGHT, ...EPONA_PAST]) {
        ranch(game, step, { taught: 1 });
        await game.frames(200);
        assert.equal(deaf(game), 1, `${step}: the lesson had: its scene shut it, and it must not come twice`);
        ranch(game, step, { line: 0 });
        await game.frames(200);
        assert.equal(deaf(game), 1, `${step}: her own talk opens it`);
      }
      assert.equal(malonSaid(game), 0);
      ranch(game, "Complete");   // (and the look does run here: the same save with neither is mended)
      await game.waitFor(() => deaf(game) === 0, LONG);
      assert.equal(malonSaid(game), 1);
    },
  },
  "Malon's lesson: her line said, no lesson had, and the quest put back by the adult's talk with her: she hears the ocarina again (bug 908)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(1, false));
      ranch(game, EPONA_HERS);   // (the child heard her line and left without the lesson)
      await game.frames(LONG);
      assert.equal(deaf(game), 1, "at the step of her own area the game decides");
      ranch(game, "GuideToLonLonRanchAdult", { age: "adult" });   // (a race against Ingo lost on another horse, then her hint)
      await game.frames(LONG);
      assert.equal(deaf(game), 1, "not while Link is an adult");
      const quest = game.flag(EPONA_QUEST);
      game.enterMap("HyruleField_Child", { age: "child" });
      await game.waitFor(() => deaf(game) === 0, LONG);
      assert.equal(deaf(game), 0, "she hears it");
      assert.equal(game.flag(EPONA_QUEST), quest, "the quest is not moved");
      assert.deepEqual([game.flag(MALON_LINE), game.flag(MALON_TAUGHT)].map(Number), [1, 0], "nothing else of hers is touched");
      await game.frames(LONG);
      assert.equal(malonSaid(game), 1, "done once");
    },
  },
  "Malon's lesson: a save hurt already by a step before hers is mended at its load, in the preset with all shuffled too (bug 908)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(3, false));
      for (const step of ["GuideToLonLonRanch", "GuideToLonLonRanchAdult"]) {
        ranch(game, step);
        game.saveGame(0);
        game.reload();
        await game.waitFor(() => deaf(game) === 0, LONG);
        assert.equal(deaf(game), 0, step);
      }
    },
  },
  "Malon's lesson: at her step and before it too nothing is written with the lesson had, or her line still to come as in every new game (bug 908)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(4, false));
      for (const step of [...EPONA_EARLY, EPONA_HERS]) {
        ranch(game, step, { taught: 1 });
        await game.frames(260);
        assert.equal(deaf(game), 1, `${step}: the lesson had`);
        ranch(game, step, { line: 0 });
        await game.frames(260);
        assert.equal(deaf(game), 1, `${step}: her own talk opens it, not before`);
      }
      assert.equal(malonSaid(game), 0);
    },
  },
  "Malon's lesson: shut only for a child with her line said, no lesson had and the quest at neither step where the game decides; not known is no (bugs 886, 908)": (_game, assert) => {
    const stuck = { age: "child", deaf: 1, line: 1, taught: 0 };
    for (const quest of [...EPONA_EARLY, ...EPONA_PAST]) {
      assert.equal(malonShut({ ...stuck, quest }), true, quest);
      for (const other of [{ age: "adult" }, { age: null }, { deaf: 0 }, { deaf: null }, { line: 0 }, { line: null }, { taught: 1 }, { taught: null }])
        assert.equal(malonShut({ ...stuck, quest, ...other }), false, `${quest} ${JSON.stringify(other)}`);
    }
    for (const quest of [EPONA_HERS, EPONA_TAUGHT, "", null]) assert.equal(malonShut({ ...stuck, quest }), false, `${quest}`);
  },
  "Malon's lesson: not at once after the scene, whose own flag may come a moment later; not in a dream (bug 886)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(1, false));
      ranch(game, "Complete");
      await game.frames(100);
      assert.equal(deaf(game), 1, "one look, or two, is not enough");
      game.setFlag(MALON_TAUGHT, 1, { kind: "bool" });
      await game.frames(LONG);
      assert.equal(deaf(game), 1, "the scene's flag came: she stays shut");
      ranch(game, "Complete");
      game.enterMap("EnemyMuseum", { age: "child" });
      await game.frames(LONG);
      assert.equal(deaf(game), 1, "asleep nothing is written");
      game.enterMap("HyruleField_Child", { age: "child" });
      await game.waitFor(() => deaf(game) === 0, LONG);
      assert.equal(deaf(game), 0, "awake it is");
    },
  },
  "Malon's lesson: once a load: a mark set again after it is the lesson's own, and stays; said once (bug 886)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, presetSettings(1, false));
      ranch(game, "Complete");
      await game.waitFor(() => deaf(game) === 0, LONG);
      game.setFlag(MALON_DEAF, 1, { kind: "bool" });   // (the scene's last step; its own flag never came)
      await game.frames(LONG);
      assert.equal(deaf(game), 1, "not opened a second time");
      assert.equal(malonSaid(game), 1, "said once");
      game.saveGame(0);
      game.reload();
      await game.waitFor(() => deaf(game) === 0, LONG);
      assert.equal(malonSaid(game), 2, "another load looks anew");
    },
  },
  "Malon's lesson: in a game with no seed nothing is written (bug 886)": {
    fake: true, run: async (game, assert) => {
      await seeded(game, null);
      for (const step of ["ReadyForGambleRace", "GuideToLonLonRanchAdult"]) {
        ranch(game, step);
        await game.frames(LONG);
        assert.equal(deaf(game), 1, step);
      }
    },
  },
} satisfies Tests;
