// The Triforce Hunt's ending over saves and loads (triforcewin.ts): a hunt won in a save whose ending never started plays
// it after the load; one whose ending started does not play it again (bug 586), in an older save of the same game too;
// a win left over from another save is not this one's (bug 675).
import type { FakeGame, Tests } from "longshot/testing";
import { MOD_ID } from "../src/fixed.ts";
import { modWord } from "../src/race.ts";
import { TRIFORCE_ITEM, WON, ARRIVE_FLOW, ARRIVE_LAST, PIECE_FROM, PIECE_ID, winOps } from "../src/triforce.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";
import { withSteps } from "./servedgame.ts";
import { additions, baseStamp, verifyCopies } from "../src/pouchcopies.ts";
import { verifyFixAsset } from "../src/fixassets.ts";

const SEED = 77, MAP = "InsideTheDekuTree_Boss", CHEST = "00000000000000a1";
const FLAG = `${modWord(MOD_ID)}.${WON}`, OPEN = `IsTreasureBoxOpen.${BigInt("0x" + CHEST)}`;
const asked = (game: FakeGame): number => game.logs.filter((l) => /^triforce: 1 pieces found: the ending/.test(l.text)).length;
const said = (game: FakeGame): string => game.logs.map((l) => l.text).filter((t) => t.startsWith("triforce")).slice(2).join(" / ");
const won = (game: FakeGame): number => Number(game.flag(FLAG));
const chest = (game: FakeGame, n: number): void => { game.setFlag(OPEN, n, { kind: "bool" }); };
const ending = (game: FakeGame, n: number): void => { game.setFlag(FLAG, n, { kind: "bool" }); };

async function arrive(game: FakeGame, frames = 400): Promise<void> {
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  game.enterMap(MAP).setState({ mode: "play" });
  await game.frames(frames);
}
/** Try Again in the finale as seen in a game (12-25): a load, eleven frames that read as the title, no slot, the notes gone;
 *  the chests as they were. */
async function tryAgain(game: FakeGame, map: string, open = 1, frames = 600): Promise<void> {
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setState({ mode: "title", map: null }); await game.frames(11);
  chest(game, open);
  game.enterMap(map).setState({ mode: "play" }); await game.frames(frames);
}
/** A hunt of one piece begun in slot 0 (`save`: its data), the piece not found. */
async function begin(game: FakeGame, save: Record<string, unknown> = {}, open = 0, known = true): Promise<void> {
  const page = (data: unknown): never => JSON.parse(JSON.stringify(data).replace("|A gift|", "|Chest 1|").replace("Item_Bottle", TRIFORCE_ITEM)) as never;
  keepSeed({ setSetting: (id: string, v: never) => game.setSetting(id, v),
    seedStorage: (scope: "profile", data: unknown) => game.seedStorage(scope, page(data)) } as unknown as FakeGame, SEED, (b) => { b.tf = [1, 1]; });
  game.seedStorage("save", { seedOf: { seed: identityOf(SEED) }, ...save } as never, { slot: 0 });
  await game.start(); await game.frames(SAID);
  chest(game, open); if (known) ending(game, 0);
  game.loadSlot(0);
  await arrive(game);
}
const again = async (game: FakeGame, slot = 0, open = 1): Promise<void> => { game.loadSlot(slot); chest(game, open); await arrive(game); };

export default {
  "hunt's ending: the last piece saved and the game left before the win: it plays after the load": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      await begin(game);
      assert.equal(asked(game), 0, said(game));
      chest(game, 1); await game.frames(5);
      game.saveGame(0); await game.frames(10);
      await again(game);
      assert.equal(asked(game), 1, said(game));
      assert.equal(won(game), 1);
    },
  },
  "hunt's ending: once it started it is not played again, in the save of the last piece either (bug 586)": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      await begin(game);
      chest(game, 1); await game.frames(5);
      game.saveGame(0); await game.frames(300);
      assert.equal(asked(game), 1, said(game));
      await game.frames(200);
      assert.equal(asked(game), 1, "asked once while the arrival is waited for");
      ending(game, 0); game.setState({ mode: "movie" });   // (the arrival put the flag out and plays the ending)
      await game.frames(60);
      await again(game);
      await again(game);
      assert.equal(asked(game), 1, said(game));
      assert.equal(won(game), 0);
    },
  },
  "hunt's ending: asked for, saved, and the game left before the arrival: asked for again": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      await begin(game);
      chest(game, 1); await game.frames(300);
      assert.equal(asked(game), 1, said(game));
      game.saveGame(0); await game.frames(3);
      ending(game, 0);
      await again(game);
      assert.equal(asked(game), 2, said(game));
    },
  },
  "hunt's ending: the flag gone while the game goes to the title is no start of it: asked for again after the load": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await begin(game);
      chest(game, 1); await game.frames(300);
      assert.equal(asked(game), 1, said(game));
      game.saveGame(0); await game.frames(3);
      for (const quit of ["loading", "play"] as const) {
        const was = asked(game);
        game.setState({ mode: quit }); ending(game, 0); await game.frames(60);
        assert.equal(asked(game), was, said(game));
        game.toTitle(); await game.frames(60);
        game.setState({ mode: "movie" }); await game.frames(30);   // (what the title shows)
        await again(game);
        assert.equal(asked(game), was + 1, `${quit}: ${said(game)}`);
      }
      // (and one that starts, its flag put out under the load screen before it)
      game.setState({ mode: "loading" }); ending(game, 0); await game.frames(60);
      game.setState({ mode: "movie" }); await game.frames(60);
      await again(game);
      assert.equal(asked(game), 3, said(game));
    },
  },
  "hunt's ending: a death in the escape or at Ganon, which empties the notes, does not ask for a won hunt's ending again": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await begin(game);
      chest(game, 1); await game.frames(5);
      game.saveGame(0); await game.frames(300);
      assert.equal(asked(game), 1, said(game));
      ending(game, 0); game.setState({ mode: "movie" }); await game.frames(60);   // (the ending plays)
      await again(game);
      assert.equal(asked(game), 1, `the won save loaded: ${said(game)}`);
      for (const map of ["CrumblingGanonCastle", "FinalBattleField"]) {
        await tryAgain(game, map);
        assert.equal(asked(game), 1, `${map}: ${said(game)}`);
        assert.equal(won(game), 0);
      }
    },
  },
  "hunt's ending: a save from before the ending's record, won, played on to the finale and a death there: not asked for": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await begin(game, { triforceTarget: { seed: identityOf(SEED), v: 1 } }, 1);
      for (const map of ["CrumblingGanonCastle", "FinalBattleField"]) { await tryAgain(game, map); assert.equal(asked(game), 0, `${map}: ${said(game)}`); }
    },
  },
  "hunt's ending: a first win in the castle or the finale still comes, there too after a death, and in a new game after it": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      await begin(game);
      // (in Ganondorf's hall, the finale's first map entered before the second of play the win waits for)
      game.enterMap("InsideGanonCastle").setState({ mode: "play" }); await game.frames(120);
      chest(game, 1); await game.frames(20);
      assert.equal(asked(game), 0, "not yet: " + said(game));
      game.setState({ mode: "loading" }); await game.frames(20);
      game.enterMap("CrumblingGanonCastle").setState({ mode: "play" }); await game.frames(20);
      assert.equal(asked(game), 0, "not yet: " + said(game));
      await tryAgain(game, "CrumblingGanonCastle");
      assert.equal(asked(game), 1, "after a death: " + said(game));
      assert.equal(won(game), 1);
      ending(game, 0); game.setState({ mode: "movie" }); await game.frames(60);   // (the ending plays)
      await tryAgain(game, "FinalBattleField");
      assert.equal(asked(game), 1, "once: " + said(game));
      // the title and a new game, its piece found in the castle, then one more with its piece found in the finale itself
      // (that last one only writes down today's way: no check can pay in the finale)
      let n = 1;
      for (const map of ["InsideGanonCastle", "FinalBattleField"]) {
        game.toTitle(); chest(game, 0); ending(game, 0); await game.frames(60);
        await arrive(game);
        assert.equal(asked(game), n, `a new game has not won: ${said(game)}`);
        game.enterMap(map).setState({ mode: "play" }); await game.frames(120);
        chest(game, 1); await game.frames(300);
        assert.equal(asked(game), ++n, `${map}: ${said(game)}`);
        ending(game, 0); game.setState({ mode: "movie" }); await game.frames(60);
      }
    },
  },
  "hunt's ending: a win asked for in one save does not play in another that has not won (bug 675)": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      await begin(game);
      game.saveGame(1); await game.frames(3);
      chest(game, 1); await game.frames(300);
      assert.equal(won(game), 1, said(game));
      game.loadSlot(1); chest(game, 0); ending(game, 1); await arrive(game);
      assert.equal(won(game), 0, said(game));
      assert.equal(asked(game), 1);
    },
  },
  "hunt's ending: a win's flag the game refuses is asked for less and less often, with one line in the log, and taken once it can be": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await begin(game, {}, 0, false);
      // (the start's one line on the ending's rows is no asking: a fake game has none of their tables, and it says so by name)
      const no = (): number => game.logs.filter((l) => /was not set|: Unknown|UnknownName/.test(l.text) && l.text.startsWith("triforce") && !l.text.startsWith("triforce: the ending's rows: ")).length;
      chest(game, 1); await game.frames(3000);
      assert.equal(no(), 1, said(game));
      // (tried at about 1 s, 11 s and then only at 71: one that tries every second takes it at once here)
      ending(game, 0); await game.frames(900);
      assert.equal(asked(game), 0, said(game));
      // (as it is played: never ten seconds without a pause, a talk or a door)
      for (let i = 0; i < 16 && !asked(game); i++) {
        await game.frames(200);
        game.setState({ mode: (["paused", "movie", "loading"] as const)[i % 3] }); await game.frames(50);
        game.setState({ mode: "play" });
      }
      assert.equal(asked(game), 1, said(game));
    },
  },
  "hunt's ending: a win refused in a save with no record of its ending is still asked for later, and after a load": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await begin(game, {}, 1, false);
      assert.ok(said(game).includes("was not set"), said(game));
      game.saveGame(0); await game.frames(2);
      ending(game, 0); await game.frames(900);
      assert.equal(asked(game), 1, said(game));
      // (that save again, the flag there from the start)
      game.loadSlot(0); chest(game, 1); ending(game, 0); await arrive(game);
      assert.equal(asked(game), 2, "its ending never started: " + said(game));
    },
  },
  "hunt's ending: a save from before this with the hunt complete loads as before: the win kept, nothing played": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      await begin(game, { triforceTarget: { seed: identityOf(SEED), v: 1 } }, 1);
      assert.equal(asked(game), 0, said(game));
      assert.ok(said(game).includes("loaded a completed hunt"), said(game));
    },
  },

  "Hunt readback: the piece has only the declared token change": {
    fake: true, run: async (_game, assert) => {
      const row = (key: string, deal: string, price = 3) => ({ key, value: () =>
        JSON.stringify([["BuyingPrice", [209, price]], ["PouchSpecialDeal", [160, deal]]]) });
      const original = row(PIECE_FROM, "Token");
      const key = "Item_" + modWord(MOD_ID) + "_" + PIECE_ID;
      const plan = { F: [], I: [], cp: [], tf: [5, 10] } as never;
      const extra = additions(plan, true);
      const stamp = await baseStamp([original]);
      const check = (copy: typeof original) => verifyCopies([original, copy], [], 1, stamp, extra);
      assert.equal(await check(row(key, "None")), "1 verified item copies");
      assert.equal(await check(row(key, "Token")), null);
      assert.equal(await check(row(key, "None", 4)), null);
      assert.equal(await check(row(key + "X", "None")), null);
    },
  },
  "Hunt readback: require a connected arrival branch, clear and transition": {
    fake: true, run: async (_game, assert) => {
      const prefix = MOD_ID + ".", won = modWord(MOD_ID) + "." + WON;
      const graph = new Map<string, any>();
      for (const op of winOps(won) as any[]) if (op.op === "action") graph.set(prefix + op.id,
        { kind: 0, actor: op.actor, does: op.action, params: op.params, next: op.next ? prefix + op.next : null, cases: new Map() });
      const branch = prefix + "TriforceIfWon";
      graph.set(branch, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool",
        params: { GameDataName: won, Index: -1 }, cases: new Map([[0, prefix + "TriforceFade"], [1, ARRIVE_LAST]]) });
      graph.set("Start", { next: branch, cases: new Map() });
      graph.set(ARRIVE_LAST, { cases: new Map() });
      // (the prepared file's two questions before the Shadow quest's steps stay)
      for (const e of withSteps(ARRIVE_FLOW, [])) graph.set(e.name, { ...e, cases: new Map(e.cases ?? []) });
      const check = (enabled = true) => verifyFixAsset(ARRIVE_FLOW, [10, 2], [42, 3], new Set(), [], [],
        async () => graph, undefined, false, enabled);
      assert.equal(await check(), "hunt arrival verified");
      assert.equal(await check(false), null);
      graph.get("Start").next = ARRIVE_LAST;
      assert.equal(await check(), null);
      graph.get("Start").next = branch;
      graph.get(prefix + "TriforceWonClear").params.Value = true;
      assert.equal(await check(), null);
      graph.get(prefix + "TriforceWonClear").params.Value = false;
      graph.get(branch).cases.set(1, prefix + "TriforceFade");
      assert.equal(await check(), null);
    },
  },
} satisfies Tests;
