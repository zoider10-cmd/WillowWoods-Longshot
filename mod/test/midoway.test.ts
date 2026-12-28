// Bug 627 (seen in play): Mido leaves his post once Link has met Zelda, and the unseen wall before the Deku Tree stays
// for good, since only Mido's talk at the post clears its flag. src/midoway.ts clears it then, once child Link wears
// what Mido asks. Fake tests: no game data.

import type { FakeGame, Tests } from "longshot/testing";
import { cutSettings } from "../src/fixed.ts";
import { startBools } from "../src/flags.ts";
import { flags } from "longshot/game";
import { setFiles } from "../src/checkspage.tsx";
import { MAP_A, setUp } from "./main.test.ts";
import * as M from "../src/midoway.ts";
import { CASTLE_DONE, CASTLE_QUEST, MIDO_WALL, MidoWay, WORN_SHIELD, WORN_SWORD, midoWanted, type MidoIo } from "../src/midoway.ts";

/** One look, with the Deku Tree's quest and Mido's last talk (review of 2026-12-23: his schedule's other entries). */
type MidoSeen = M.MidoSeen & { readonly stone: string | null; readonly done: number | null;
  /** a Deku Shield once had, and no shield held now (bug 703) */ readonly lost?: boolean };
const midoOpens = (seen: MidoSeen): boolean => M.midoOpens(seen);
const STONE_QUEST = "Step_Get_StoneOfForest", MIDO_DONE = "Get_StoneOfForest_Complete_Mido_TalkEnd";
const STONE_STEPS = ["NotReady", "Ready", "GoInside", "MeetBoss", "GoToBossRoom", "DefeatBoss", "GoToWarpPoint", "Complete"];

/** The save of the report: Zelda met, Mido gone, the wall still there, child Link with the Kokiri Sword and a Deku Shield. */
const STUCK: MidoSeen = { age: "child", wall: 1, castle: CASTLE_DONE, stone: "NotReady", done: 0, sword: "Weapon_Sword_Kokiri", shield: "Weapon_Shield_Deku" };
/** Mido at his post: the castle not done, the Deku Tree's boss not beaten. */
const POSTED: MidoSeen = { ...STUCK, castle: "Step04" };
const CASTLE_STEPS = ["NotReady", "Ready", "Step01", "Step02", "Step02_01", "Step03", "Step03_01", "Step03_02", "Step04"];

/** `rate`: the frames a second. */
function game(seen: MidoSeen, st = { mode: "play", loading: false }, rate = 30) {
  let t = 0;
  const g = { seen: { ...seen }, st: { ...st }, opened: 0, said: [] as string[], warned: [] as string[], takes: true, throws: false, looks: 0 };
  const io = {
    state: () => g.st,
    seen: () => { g.looks++; return g.seen; },
    open: () => { if (g.throws) throw new Error("no such flag"); if (!g.takes) return false; g.opened++; g.seen = { ...g.seen, wall: 0 }; return true; },
    say: (text: string) => { g.said.push(text); },
    warn: (text: string) => { g.warned.push(text); },
    now: () => t,
  };
  const way = new MidoWay(io as MidoIo);
  const frames = (n: number): void => { for (let i = 0; i < n; i++) { t += 1000 / rate; way.step(); } };
  return { g, frames, wait: (seconds: number): void => { t += seconds * 1000; } };
}

export default {
  "Bug 627: Mido away, a sword and a shield worn: the way to the Deku Tree opens": (_game, assert) => {
    assert.equal(midoOpens(STUCK), true, "the report's save");
    assert.equal(midoOpens({ ...STUCK, shield: "Weapon_Shield_Hylian" }), true, "Mido asks a shield, not which");
  },
  "Bug 627: not before Mido would: no sword, no shield, or an adult": (_game, assert) => {
    assert.equal(midoOpens({ ...STUCK, shield: "" }), false, "no shield worn (the report before the shop)");
    assert.equal(midoOpens({ ...STUCK, sword: "" }), false, "no sword worn");
    assert.equal(midoOpens({ ...STUCK, sword: "", shield: "" }), false);
    assert.equal(midoOpens({ ...STUCK, age: "adult" }), false, "the adult's sword and shield are not what Mido asks");
    for (const k of ["age", "wall", "sword", "shield"] as const)
      assert.equal(midoOpens({ ...STUCK, [k]: null }), false, `${k} not known: nothing is done`);
    assert.equal(midoOpens({ ...STUCK, castle: null, stone: null, done: null }), false, "nothing known of where Mido is: nothing is done");
  },
  "Bug 627: Mido at his post does it himself: nothing is done before the castle's quest is over": (_game, assert) => {
    for (const castle of CASTLE_STEPS) assert.equal(midoOpens({ ...STUCK, castle }), false, castle);
    for (const stone of STONE_STEPS.slice(0, 5)) assert.equal(midoOpens({ ...POSTED, stone }), false, `the Deku Tree's quest at ${stone}`);
    assert.equal(midoOpens({ ...STUCK, wall: 0 }), false, "the way already open: nothing to do");
  },
  "Bug 627: Open Deku Tree is as it was, and never watched": (_game, assert) => {
    const S = cutSettings();
    assert.equal(midoWanted({ ...S, rando_open_deku: 1 }), false);
    assert.equal(midoWanted({ ...S, rando_open_deku: 0 }), true);
    assert.equal(midoWanted({}), true, "a seed with no word of it keeps the game's Mido");
    assert.equal(startBools({ ...S, rando_open_deku: 1 })[MIDO_WALL], false, "a new game without the wall");
    assert.ok(!(MIDO_WALL in startBools({ ...S, rando_open_deku: 0 })), "a new game with the game's own wall");
    assert.equal(MIDO_WALL, "KokiriForest_Npc_Kokiri_Mido_Child_Blocker");
    assert.deepEqual([CASTLE_QUEST, WORN_SWORD, WORN_SHIELD], ["Step_Goto_HyruleCastle", "PlayerStatus.EquipWeapon", "PlayerStatus.EquipShield"]);
    const more = M as unknown as { STONE_QUEST?: string; MIDO_DONE?: string };
    assert.deepEqual([more.STONE_QUEST, more.MIDO_DONE], [STONE_QUEST, MIDO_DONE], "the game's names of his schedule's other entries");
  },
  "Bug 627: a save loaded in that state is opened within a second of play, once": (_game, assert) => {
    const { g, frames } = game(STUCK);
    frames(29);
    assert.equal(g.opened, 0, "not every frame");
    frames(1);
    assert.equal(g.opened, 1, "the first look opens it");
    assert.equal(g.said.length, 1);
    assert.ok(g.said[0].includes(MIDO_WALL) && g.said[0].includes("Weapon_Shield_Deku"), g.said[0]);
    frames(300);
    assert.equal(g.opened, 1, "once: the flag reads cleared after");
  },
  "Bug 627: the shield bought later opens it then; a write the game refuses is asked again": (_game, assert) => {
    const { g, frames } = game({ ...STUCK, shield: "" });
    frames(90);
    assert.equal(g.opened, 0);
    g.seen = { ...g.seen, shield: "Weapon_Shield_Deku" };
    g.takes = false;
    frames(30);
    assert.equal(g.opened, 0);
    assert.equal(g.said.length, 0, "nothing said of a write that was not taken");
    g.takes = true;
    frames(30);
    assert.equal(g.opened, 1);
  },
  "Bug 627: nothing is read or written out of play or while a map loads": (_game, assert) => {
    for (const st of [{ mode: "title", loading: false }, { mode: "play", loading: true }, { mode: "paused", loading: false }]) {
      const { g, frames } = game(STUCK, st);
      frames(120);
      assert.equal(g.opened, 0, JSON.stringify(st));
      assert.equal(g.looks, 0, JSON.stringify(st));
    }
    const { g, frames } = game(POSTED);
    frames(120);
    assert.equal(g.opened, 0, "Mido at his post");
    assert.equal(g.said.length, 0);
    assert.equal(g.warned.length, 0, "all known, nothing to do: nothing warned");
  },
  "Bug 627: Mido away by any entry of his schedule: after the Deku Tree's boss too, Zelda not met": (_game, assert) => {
    // (the dungeons' doors or bosses shuffled: the boss falls behind another door before Mido is passed)
    for (const stone of ["DefeatBoss", "GoToWarpPoint", "Complete"])
      assert.equal(midoOpens({ ...POSTED, stone }), true, `the Deku Tree's quest at ${stone}`);
    assert.equal(midoOpens({ ...POSTED, done: 1 }), true, "after his own last talk");
    assert.equal(midoOpens({ ...POSTED, stone: "DefeatBoss", shield: "" }), false, "the same two things asked");
    assert.equal(midoOpens({ ...POSTED, stone: "DefeatBoss", sword: "" }), false);
    assert.equal(midoOpens({ ...POSTED, stone: "DefeatBoss", age: "adult" }), false);
    assert.equal(midoOpens({ ...POSTED, stone: "Complete", castle: null, done: null }), true, "one entry known is enough");
    const { g, frames } = game({ ...POSTED, stone: "DefeatBoss" });
    frames(30);
    assert.equal(g.opened, 1);
  },
  "Bug 627: a name the game does not know is warned of once in the log, and opens nothing": (_game, assert) => {
    for (const k of ["wall", "castle", "stone", "done", "sword", "shield"] as const) {
      const { g, frames } = game({ ...POSTED, [k]: null });
      frames(300);
      assert.equal(g.warned.length, 1, `${k}: once in ten looks`);
      assert.ok(g.warned[0].startsWith("mido way: "), g.warned[0]);
      assert.equal(g.opened, 0);
      assert.equal(g.said.length, 0);
    }
    const names = game({ ...STUCK, wall: null, sword: null });
    names.frames(60);
    assert.ok(names.g.warned[0]?.includes(MIDO_WALL) && names.g.warned[0]?.includes(WORN_SWORD), String(names.g.warned[0]));
    assert.equal(names.g.opened, 0, "the wall's flag not known: nothing written");
  },
  "Bug 627: a refused write is warned of once in the log and asked again": (_game, assert) => {
    const { g, frames } = game(STUCK);
    g.takes = false;
    frames(300);
    assert.equal(g.opened, 0);
    assert.equal(g.warned.length, 1, "once in ten looks");
    assert.ok(g.warned[0].includes(MIDO_WALL), g.warned[0]);
    g.takes = true;
    frames(30);
    assert.equal(g.opened, 1, "asked again");
    const thrown = game(STUCK);
    thrown.g.throws = true;
    thrown.frames(300);
    assert.equal(thrown.g.warned.length, 1, "a write that throws: once");
    assert.ok(thrown.g.warned[0].includes("no such flag"), thrown.g.warned[0]);
    assert.equal(thrown.g.said.length, 0);
  },
  "Bug 627: the real reads and the write, in the fake game: the flags by their kinds": {
    fake: true, run: async (game: FakeGame, assert) => {
      const gameIo = (M as unknown as { gameIo?: () => MidoIo }).gameIo;
      assert.ok(gameIo, "the watch's reads and write are the game's own (gameIo)");
      const set = (castle: string, stone: string): void => {
        game.setGameDataList({ enums: { [CASTLE_QUEST]: [...CASTLE_STEPS, CASTLE_DONE], [STONE_QUEST]: STONE_STEPS } });
        game.setFlag(CASTLE_QUEST, castle as unknown as number, { kind: "enum" });
        game.setFlag(STONE_QUEST, stone as unknown as number, { kind: "enum" });
      };
      game.enterMap("KokiriForest_Child", { age: "child" });
      game.setFlag(MIDO_WALL, 1, { kind: "bool" });
      game.setFlag(MIDO_DONE, 0, { kind: "bool" });
      set(CASTLE_DONE, "NotReady");
      game.setEquipment("weapon", "Weapon_Sword_Kokiri");
      game.setEquipment("shield", null);
      await game.frames(2);
      const io = gameIo!();
      const seen = io.seen() as MidoSeen;
      assert.deepEqual({ ...seen }, { age: "child", wall: 1, castle: CASTLE_DONE, stone: "NotReady", done: 0, sword: "Weapon_Sword_Kokiri", shield: "" });
      assert.equal(midoOpens(seen), false, "no shield worn");
      game.setEquipment("shield", "Weapon_Shield_Deku");
      await game.frames(2);
      assert.equal(midoOpens(io.seen() as MidoSeen), true, "the report's save, read from the game");
      // (The entry holds the fake game's play while no seed is in force, and out of play the game takes no write and
      //  checks none: so here the write is only asked, by the name the reads above prove a switch (flags.get reads
      //  switches and counters only; enumValue an Enum; text a text flag: a wrong kind fails those). That the game takes
      //  it in play is the game's to show.)
      if (io.state().mode === "play") {
        assert.equal(io.open(), true, "in play: taken");
        await game.frames(1);
        assert.equal(game.flag(MIDO_WALL), 0);
      } else {
        assert.equal(io.open(), false, "out of play: not taken, asked again at the next look");
        assert.equal(game.flag(MIDO_WALL), 1);
      }
      assert.equal(flags.get(MIDO_WALL), game.flag(MIDO_WALL), "the wall's flag reads as a switch");
      const wrong = (read: () => unknown): boolean => { try { return read() === null; } catch { return true; } };
      assert.ok(wrong(() => flags.enumValue(MIDO_WALL)), "and not as a quest: a wrong kind is caught by these reads");
      assert.ok(wrong(() => flags.text(CASTLE_QUEST)), "a quest is not a text");
      game.setFlag(MIDO_WALL, 0, { kind: "bool" });
      await game.frames(1);
      assert.equal((io.seen() as MidoSeen).wall, 0);
      // (after the boss, Zelda not met)
      game.setFlag(MIDO_WALL, 1, { kind: "bool" });
      set("Step02", "DefeatBoss");
      await game.frames(2);
      const after = io.seen() as MidoSeen;
      assert.deepEqual([after.castle, after.stone], ["Step02", "DefeatBoss"]);
      assert.equal(midoOpens(after), true);
      // (Mido at his post: read as such)
      set("Step02", "GoInside");
      await game.frames(2);
      assert.equal(midoOpens(io.seen() as MidoSeen), false);
    },
  },
  "Bug 703: the only Deku Shield burnt before Mido saw it: a sword worn opens the way, wherever Mido stands": (_game, assert) => {
    const burnt: MidoSeen = { ...POSTED, shield: "", lost: true };
    assert.equal(midoOpens(burnt), true, "Mido at his post");
    assert.equal(midoOpens({ ...STUCK, shield: "", lost: true }), true, "Mido away");
    assert.equal(midoOpens({ ...burnt, castle: null, stone: null, done: null }), true, "where he stands is not asked");
    const { g, frames } = game(burnt);
    frames(900);
    assert.equal(g.opened, 1, "once");
    assert.ok(g.said.length === 1 && g.said[0].includes(MIDO_WALL) && g.said[0].includes("Weapon_Sword_Kokiri"), g.said.join());
  },
  "Bug 703: never for a player who had no shield, still holds one, wears no sword, or is an adult": (_game, assert) => {
    const burnt: MidoSeen = { ...POSTED, shield: "", lost: true };
    for (const seen of [{ ...burnt, lost: false }, { ...STUCK, shield: "", lost: false }, { ...POSTED, shield: "" }, { ...burnt, sword: "" },
      { ...burnt, sword: null }, { ...burnt, shield: null }, { ...burnt, age: "adult" }, { ...burnt, age: null }, { ...burnt, wall: 0 }, { ...burnt, wall: null }])
      assert.equal(midoOpens(seen), false, JSON.stringify(seen));
  },
  "Bug 703: the first shield on its way out of its chest is not a lost one: only one gone for longer than a gift can wait opens the way": (_game, assert) => {
    // (the chest reads opened while the shield is still held up, not yet in Items)
    const { g, frames } = game({ ...POSTED, shield: "" });
    frames(30);
    g.seen = { ...g.seen, lost: true };
    frames(270);
    g.seen = { ...g.seen, lost: false };
    frames(30);
    g.seen = { ...g.seen, lost: true };
    frames(270);
    assert.equal(g.opened, 0, "nine looks, twice: not in a row");
    frames(9 * 30);
    assert.equal(g.opened, 0, "18 s: a gift asked may come some 12 s later (seedplay.ts)");
    frames(5 * 30);
    assert.equal(g.opened, 1, "23 s");
    // (counted in seconds of play: not in frames, of which a fast PC has more, nor over a pause or a loading)
    const fast = game({ ...POSTED, shield: "", lost: true }, undefined, 240);
    fast.frames(18 * 240);
    assert.equal(fast.g.opened, 0, "18 s at 240 frames a second");
    fast.frames(5 * 240);
    assert.equal(fast.g.opened, 1);
    const paused = game({ ...POSTED, shield: "", lost: true });
    paused.frames(5 * 30); paused.wait(600); paused.frames(12 * 30);
    assert.equal(paused.g.opened, 0, "17 s of play with ten minutes of a menu between");
  },
  "Bug 703: a shield had is told by the save's flag or by the check done that held it; one only taken off is still held": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      const DEKU = "Weapon_Shield_Deku", HAD = "IsGet.Weapon_Shield_Deku", CHEST = "00000000000000a1";
      const BOX = `IsTreasureBoxOpen.${BigInt("0x" + CHEST)}`;
      // (in play with a seed in force, as lookframes.test.ts: out of play the pouch is not told)
      setUp(game, 5);
      game.setSetting("openDeku", true);   // (the seed's own start runs no watch here)
      await game.start();
      game.enterMap(MAP_A, { age: "child" });
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap("KokiriForest_Child", { age: "child" });
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      setFiles({ "checks.txt": `Lost Woods|Chest (Deku Shield)|LostWood|C|50.0 0.0 50.0|-|${CHEST}|TBox_Shield_Deku\n` });
      game.setGameDataList({ enums: { [CASTLE_QUEST]: [...CASTLE_STEPS, CASTLE_DONE], [STONE_QUEST]: STONE_STEPS } });
      game.setFlag(CASTLE_QUEST, "Step02" as unknown as number, { kind: "enum" });
      game.setFlag(STONE_QUEST, "NotReady" as unknown as number, { kind: "enum" });
      game.setFlag(MIDO_WALL, 1, { kind: "bool" });
      game.setFlag(MIDO_DONE, 0, { kind: "bool" });
      game.setFlag(HAD, 0, { kind: "bool" });
      game.setFlag(BOX, 0, { kind: "bool" });
      game.setEquipment("weapon", "Weapon_Sword_Kokiri");
      game.setEquipment("shield", null);
      const io = M.gameIo();
      await game.frames(5);
      assert.equal(io.state().mode, "play", "in play");
      const opens = async (deku: number, hylian: number, had: number, box: number): Promise<boolean> => {
        game.setHeld(DEKU, deku);
        game.setHeld("Weapon_Shield_Hylian", hylian);
        game.setFlag(HAD, had, { kind: "bool" });
        game.setFlag(BOX, box, { kind: "bool" });
        await game.frames(2);
        return midoOpens(io.seen() as MidoSeen);
      };
      assert.equal(await opens(0, 0, 0, 0), false, "no shield ever had");
      assert.equal(await opens(1, 0, 1, 1), false, "taken off: still in Items");
      assert.equal(await opens(0, 0, 1, 0), true, "burnt, by the save's own flag");
      assert.equal(await opens(0, 0, 0, 1), true, "burnt, by the chest that held it");
      assert.equal(await opens(0, 1, 1, 1), false, "a Hylian Shield held can be worn");
      assert.equal(await opens(0, 0, 0, 0), false, "an older save loaded, from before the shield");
    },
  },
} satisfies Tests;
