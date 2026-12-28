// Faults that only two fixes together could make, one test for each pair looked at (2026-12-24). A boss's dream (bugs 632 and
// 633, dream.ts: the seed's steps are not called while Link dreams) with what counts the play or looks at a save after its
// load; and a save whose notes Longshot refuses (693, saveguard.ts) with the look back at the gifts (684, checkspage.tsx).
import type { FakeGame, Tests } from "longshot/testing";
import { held } from "longshot/items";
import { inDream } from "../src/dream.ts";
import { OLDER, PLAY_KEY, gameNotesAge } from "../src/notesage.ts";
import { mayWrite, seedLoaded, seedUpdate, setSeedPlay } from "../src/seedplay.ts";
import { WORN_KEY } from "../src/worngear.ts";
import { save } from "longshot/storage";
import player from "longshot/player";
import { putSave, recordOf, seedIdentity, setSeedInForce } from "../src/saveseed.ts";
import { NEW_PLACEMENT, cutSettings, settingsStamp } from "../src/fixed.ts";
import { startStandstill } from "../src/standstill.ts";
import { BOSS_ROOMS, startWarp, type Look } from "../src/warp.ts";
import { ID, start } from "./giftmarks.test.ts";
import { DEBT_KEY, startPieces } from "../src/swaps.ts";
import { shopsInForce, soldHooks, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import type { ShopPlan } from "../src/shops.ts";
import { TRIFORCE_ITEM } from "../src/triforce.ts";
import { startProgressive } from "../src/progressive.ts";

const MUSEUM = "EnemyMuseum", ARENA = "GohmaStage", AWAKE = "SacredForestMeadow_Child";
const KEY = "Item_Dungeon_SmallKey_ForestTemple";
const CHEST = "00000000000000a1", OPEN = `IsTreasureBoxOpen.${BigInt("0x" + CHEST)}`;
const BOX = "00000000000000c1";
const told = (game: FakeGame): number => game.logs.filter((l) => /^standstill: \d+ records of the save put back/.test(l.text)).length;
type Assert = Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1];
/** The watch on the time played as main.ts starts it, through seedplay.ts, on this file's own records: the fake game lists no
 *  slots, so what the loaded slot's file holds is `file`. `before`: what starts before it. */
async function watched(game: FakeGame, assert: Assert, before = () => {}) {
  await start(game, false);
  before();
  // (a seed in force for this file's own modules too, so that their gates ask whose save it is: with none all may write)
  const seed = seedIdentity(684, settingsStamp(cutSettings(NEW_PLACEMENT, false)));
  setSeedInForce(seed);
  setSeedPlay({ played: () => true, held: () => false });
  putSave("seedOf", { seed });
  const w = { file: game.flag("PlayReport_PlaySecond")!, warned: 0, played: () => game.flag("PlayReport_PlaySecond")!, notes: () => (save.get(PLAY_KEY) as unknown as number | null) ?? -1 };
  const me = gameNotesAge(() => [{ slot: save.slot()!, playTime: w.file }]);
  me["io"].warn = () => { w.warned++; };
  seedLoaded.on((e) => me.loaded(e.slot));
  seedUpdate.on(() => me.step());
  await game.frames(2);
  assert.ok(mayWrite(), "this seed's save");
  putSave("seedOf", { seed: seed.replace("684", "685") });
  await game.frames(1);
  assert.equal(mayWrite(), false, "another seed's: the gate asks");
  putSave("seedOf", { seed });
  await game.frames(1);
  return w;
}
/** `seconds` of the game (its count of the time played goes by frames). */
async function run(game: FakeGame, seconds: number, map = AWAKE, mode: "play" | "movie" = "play"): Promise<void> {
  game.enterMap(map, { age: "child" }); game.setState({ mode });
  await game.frames(seconds * 60);
}
/** A seed's play with the records put back after a standstill, as `watched`, and its one chest open. */
async function stands(game: FakeGame, assert: Assert) {
  const said: string[] = [];
  await watched(game, assert, () => { startStandstill([OPEN], () => game.flag("PlayReport_PlaySecond") ?? null, (t) => { said.push(t); }); });
  game.setFlag(OPEN, 1, { kind: "bool" });
  return {
    back: () => said.filter((t) => / records of the save put back/.test(t)).length,
    still: async () => {
      game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 });
      game.enterMap(AWAKE, { age: "child" }); game.setState({ mode: "play" }); await game.frames(10);
    },
  };
}
const SETTLED = 300;   // (frames: past the look back's wait after a load)

export default {
  "Together: a save made in a dream's museum and newer than our notes: its gifts are ticked, and a key asked for, once he wakes (632, 684)": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false);
      const again = () => game.logs.filter((l) => l.text.startsWith("checks: ticked again")).length;
      const keys = () => game.grants.filter((x) => x.item === KEY).length;
      game.enterMap(MUSEUM, { age: "child" });
      game.saveGame(0);   // (the game saves by itself there)
      game.reload();
      g.set("dog", 1); g.set("diving", 1);
      game.enterMap(MUSEUM, { age: "child" });
      await game.frames(SETTLED);
      game.enterMap(ARENA, { age: "child" });
      await game.frames(SETTLED);
      assert.deepEqual([again(), keys()], [0, 0], "asleep: nothing looked back at, no key into the lent bag");
      game.enterMap(AWAKE, { age: "child" });
      await game.frames(SETTLED);
      assert.deepEqual([again(), keys()], [1, 1], "awake: both, once");
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.diving, ID.dog].sort() });
      assert.deepEqual(game.faults, []);
    },
  },
  "Together: a dream begun between a load and the look back does not end the wait early (632, 684)": {
    fake: true, run: async (game, assert) => {
      // (the flags may still be the game before's: the dream's time is no play that was watched, and the way back into the
      //  house is a load screen, which starts the wait again)
      const g = await start(game, false);
      game.saveGame(0);
      game.reload();
      g.set("dog", 1);
      await game.frames(170);
      game.enterMap(ARENA, { age: "child" });
      await game.frames(600);
      game.setState({ mode: "loading", loading: true }).enterMap(AWAKE, { age: "child" });
      game.setState({ mode: "loading", loading: true });
      await game.frames(5);
      game.setState({ mode: "play", loading: false });
      await game.frames(100);
      g.set("dog", 0);
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(0)?.v ?? [], []);
      assert.deepEqual(game.faults, []);
    },
  },
  "Together: a save whose notes are refused has no gift ticked and no key asked for, nor has the save loaded after it (693, 684)": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false);
      const theirs = { ...game.storedData("save", 1)!, gifts: { seed: String((game.storedData("save", 1)!.seedOf as { seed: string }).seed), v: [ID.lab] } };
      game.seedStorage("save", theirs, { slot: 2, modVersion: "9.0.0" });
      game.loadSlot(2);
      g.set("dog", 1); g.set("diving", 1);
      const given = game.grants.length;
      await game.frames(SETTLED);
      assert.equal(game.paused, true, "held");
      assert.equal(game.grants.length, given);
      assert.ok(!game.logs.some((l) => l.text.startsWith("checks: ticked again")));
      assert.deepEqual(game.storedData("save", 2), theirs, "its notes as they were");
      game.loadSlot(1);
      g.set("dog", 0); g.set("diving", 0);
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(1)?.v ?? [], [], "the save before it left nothing");
      assert.equal(game.grants.length, given);
      assert.deepEqual(game.faults, []);
    },
  },
  "Together: a long dream, in which the time played is not kept, makes no save older than its notes, and an older one is told when he wakes (633, 691)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const w = await watched(game, assert), { played } = w;
      await run(game, 10);
      const awake = w.notes();
      assert.ok(played() - awake <= 1, "kept awake");
      await run(game, OLDER + 30, ARENA);
      assert.ok(w.notes() - awake <= 1, "asleep: not kept, the game's own steps held back");
      game.enterMap(MUSEUM); await game.frames(1);
      const save1 = async (file: number) => { game.saveGame(1); w.file = file; await game.frames(2); game.loadSlot(1); game.enterMap(MUSEUM); await game.frames(1); };
      await save1(played());   // (saved in the museum, its notes a minute and a half behind)
      await run(game, 20, ARENA); await run(game, 5);
      assert.equal(w.warned, 0);
      assert.ok(played() - w.notes() <= 1, `kept again from the moment he wakes: ${w.notes()} of ${played()}`);
      putSave(PLAY_KEY, played() + OLDER + 100);   // (the slot's file an older one put back, made in the museum)
      await save1(played());
      await run(game, 20, ARENA);
      assert.equal(w.warned, 0, "asleep: not judged");
      await run(game, 2);
      assert.equal(w.warned, 1, "awake: told");
      await run(game, 40);
      assert.equal(w.warned, 1, "once");
      assert.deepEqual(game.faults, []);
    },
  },
  "Together: a dream's lent gear at the dream's age is neither learned nor changed by the gear's own watch (633, 669)": {
    fake: true, run: async (game, assert) => {
      const own = { weapon: "Weapon_Sword_Kokiri", shield: "Weapon_Shield_Deku" }, lent = { weapon: "Weapon_Sword_Master", shield: "Weapon_Shield_Hylian" };
      const wear = (w: typeof own | null) => { for (const slot of ["weapon", "shield"] as const) game.setEquipment(slot, w?.[slot] ?? null); };
      const worn = () => [game.flag("PlayerStatus.EquipWeapon"), game.flag("PlayerStatus.EquipShield")];
      await start(game, false);
      for (const item of [...Object.values(own), ...Object.values(lent)]) game.setHeld(item, 1);
      wear(own);
      await game.frames(SETTLED);
      const record = () => { game.saveGame(0); return JSON.stringify(game.storedData("save", 0)?.[WORN_KEY]); };
      const before = record();
      assert.match(before, /Weapon_Sword_Kokiri/, "learned awake");
      for (const [map, gear] of [[MUSEUM, own], [ARENA, lent], ["BossRushIntervalRoom", lent], [ARENA, lent]] as const) {
        game.enterMap(map, { age: gear === own ? "child" : "adult" });
        wear(gear);
        await game.frames(200);
        assert.deepEqual(worn(), Object.values(gear), map);
      }
      wear(own);
      game.enterMap(AWAKE, { age: "child" });
      await game.frames(SETTLED);
      assert.deepEqual(worn(), Object.values(own));
      assert.equal(record(), before);
      assert.deepEqual(game.faults, []);
    },
  },
  "Together: gifts taken before a standstill are not taken for new ones in the two seconds after it, no key is given or taken for them, and a new one is ticked once (684, 688)": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false, true, undefined, CHEST, `Meadow|A chest|SacredForestMeadow|C|50 0 0|-|${BOX}|TBox_Rupee_Red`);
      const at = (x: number) => { game.setPlayer({ position: { x, y: 0, z: 0 } }); };
      const take = async (item: string, x = 0) => { at(x); game.takeItem(item, 1, "event"); await game.frames(3); };
      const keys = () => game.grants.filter((e) => e.item === KEY).length;
      const ticks = (name: string) => game.logs.filter((l) => l.text.startsWith(`checks: ${name}: done`)).length;
      game.setFlag(OPEN, 1, { kind: "bool" });   // (a chest of the seed's, to know the save by)
      game.setFlag(`IsTreasureBoxOpen.${BigInt("0x" + BOX)}`, 0, { kind: "bool" });
      game.enterMap("ZoraDomain_Child", { age: "child" });
      await take("Item_Dungeon_SmallKey");
      assert.deepEqual([ticks("The Zoras' diving game"), keys()], [1, 1], "a key's gift, before");
      await game.frames(600);
      game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 });
      game.enterMap("ForestTemple_Child", { age: "child" }); game.setState({ mode: "play" });
      await game.frames(20);
      assert.equal(held(KEY), 1);
      await take("Item_Dungeon_SmallKey");   // (one of the temple's own: the game counts it itself)
      assert.deepEqual([keys(), held(KEY)], [1, 1], "no key given or taken for the diving game again");
      // (a chest's item in those seconds is the chest's, though a gift beside it holds the same: judged where it was got)
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      at(50); game.checkPlace(BOX, { map: "SacredForestMeadow_Child" }).setFlag(`IsTreasureBoxOpen.${BigInt("0x" + BOX)}`, 1, { kind: "bool" });
      await take("TBox_Rupee_Red", 50);
      game.enterMap("Market_Child", { age: "child" });
      await take("Obj_Heart_Piece");   // (no gift's)
      await take("Item_GlassTruth");   // (the lab's, a new one)
      assert.equal(told(game), 0, "all that before the records are back");
      assert.deepEqual([ticks("The Lake Hylia lab's diving game"), keys(), held(KEY)], [0, 1, 1], "nothing decided yet");
      at(500);
      await game.frames(SETTLED + 150);
      assert.equal(told(game), 1, game.logs.map((l) => l.text).filter((t) => t.startsWith("standstill")).join(" | "));
      assert.deepEqual([ticks("The Zoras' diving game"), ticks("The Lake Hylia lab's diving game"), ticks("The dog lady")], [1, 1, 0]);
      assert.deepEqual([keys(), held(KEY)], [1, 1]);
      assert.deepEqual(g.notes(0)?.v, [ID.diving, ID.lab].sort());
      assert.deepEqual(game.faults, []);
    },
  },
  "Together: a gift taken just after a standstill that was a new game's is that game's, and one of a save left for another is nobody's (684, 688)": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false, true, undefined, CHEST);
      const open = (v: 0 | 1) => { game.setFlag(OPEN, v, { kind: "bool" }); };
      const again = async () => {
        game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 });
        game.enterMap(AWAKE, { age: "child" }); game.setState({ mode: "play" }); await game.frames(20);
        game.takeItem("Item_GlassTruth", 1, "event"); await game.frames(3);
      };
      open(1); await game.frames(600);
      game.saveGame(0); await game.frames(5);
      await again();
      game.loadSlot(1); open(1);
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(1)?.v ?? [], [], "slot 1's save has it not");
      game.loadSlot(0); open(1); await game.frames(600);
      await again();
      open(0);
      await game.frames(SETTLED);
      assert.equal(told(game), 0);
      assert.deepEqual(g.notes(3)?.v, [ID.lab]);
      assert.deepEqual(game.faults, []);
    },
  },
  // (the title by the menu within the two seconds, or a second standstill read as one: a gift held until then belongs to the
  //  save left, and there a new game may have begun, whose first grant the key would be)
  ...Object.fromEntries((["the title by the menu, then a new game", "a second title, then a new game",
    "a second standstill, then a game found to be a new one", "a second standstill, then the same game"] as const)
    .map((what) => [`Together: a gift taken just after a standstill, then ${what}: its key is asked for in its own game alone (684, 688)`, {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const g = await start(game, false, true, undefined, CHEST);
      const open = (v: 0 | 1) => { game.setFlag(OPEN, v, { kind: "bool" }); };
      const keys = () => game.grants.filter((e) => e.item === KEY).length;
      const still = async () => { game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 }); };
      const play = async (map: string, frames: number) => { game.enterMap(map, { age: "child" }); game.setState({ mode: "play" }); await game.frames(frames); };
      open(1); await game.frames(600);
      await still();
      await play("ZoraDomain_Child", 20);
      game.takeItem("Item_Dungeon_SmallKey", 1, "event"); await game.frames(3);
      game.enterMap("Market_Child", { age: "child" }); game.takeItem("Item_GlassTruth", 1, "event"); await game.frames(3);   // (the lab's; no flag of the two is set, for bug 684's look back to find)
      assert.equal(keys(), 0, "not decided yet");
      if (what.startsWith("the title")) { game.setState({ mode: "paused" }); await game.frames(300); game.setState({ mode: "title", map: null }); await game.frames(120); }
      else await still();
      const same = what.endsWith("the same game"), found = what.endsWith("a new one");
      if (found) { await play(AWAKE, 20); game.takeItem("Item_GlassTruth", 1, "event"); await game.frames(3); }   // (this one's own)
      if (!same) open(0);
      await play(AWAKE, SETTLED + 150);
      assert.equal(told(game), same ? 1 : 0, game.logs.map((l) => l.text).filter((t) => t.startsWith("standstill")).join(" | "));
      assert.equal(keys(), same ? 1 : 0);
      assert.deepEqual(g.notes(3)?.v ?? [], same ? [ID.diving, ID.lab].sort() : found ? [ID.lab] : []);
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  "Together: a save the game makes in the two seconds after a standstill, loaded again, is this seed's own: its gifts are ticked again (684, 688)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const g = await start(game, false, true, undefined, CHEST);
      game.setFlag(OPEN, 1, { kind: "bool" }); await game.frames(600);
      game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 });
      game.enterMap(AWAKE, { age: "child" }); game.setState({ mode: "play" }); await game.frames(20);
      g.set("dog", 1);
      game.saveGame(0); await game.frames(5);
      assert.equal(game.storedData("save", 0)?.seedOf ?? null, null, "its notes are empty: the records are away");
      await game.frames(SETTLED);
      assert.equal(told(game), 1);
      game.loadSlot(0); g.set("dog", 1); game.setFlag(OPEN, 1, { kind: "bool" });
      await game.frames(SETTLED);
      assert.ok(g.notes(0)?.v.includes(ID.dog), JSON.stringify(game.storedData("save", 0)));
      assert.equal((game.storedData("save", 0)?.seedOf as { adopted?: boolean }).adopted, undefined);
      assert.deepEqual(game.faults, []);
    },
  },
  "Together: the time played goes on being kept after a boss's long scene read as the title, and no notice comes of it (688, 691, 711)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const said: string[] = [], w0 = () => game.flag("PlayReport_PlaySecond") ?? null;
      const w = await watched(game, assert, () => { startStandstill([OPEN], w0, (t) => { said.push(t); }); });
      game.setFlag(OPEN, 1, { kind: "bool" });
      await run(game, 120);
      // (Gohma's warp as w2d14 had it, shorter: a scene, some seconds of the title, the scene again; the records back 2 s into that)
      await run(game, 20, AWAKE, "movie");
      game.setState({ mode: "title", map: null }); await game.frames(300);
      assert.equal(save.get(PLAY_KEY) ?? null, null, "emptied");
      await run(game, 60, AWAKE, "movie"); await run(game, 10);
      assert.ok(said.some((t) => / records of the save put back/.test(t)), said.join(" | "));
      assert.ok(w.played() > 200 && w.played() - w.notes() <= 1, `${w.notes()} of ${w.played()}`);
      assert.equal(w.warned, 0);
      game.saveGame(1); w.file = w.played(); await game.frames(2); game.loadSlot(1); await run(game, 40);
      assert.equal(w.warned, 0);
      assert.ok(w.played() - w.notes() <= 1);
      assert.deepEqual(game.faults, []);
    },
  },
  ...Object.fromEntries((["piece", "container", "piece that makes a heart"] as const).map((what) =>
    [`Together: a swapped heart's place (${what}) taken in the two seconds after a standstill: the game's own is put right (663, 688, 738)`, {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const PLACE = "00000000000000d8", PIECE = "Obj_Heart_Piece", fourth = what.endsWith("a heart");
      const s = await stands(game, assert);
      startPieces("9", [{ id: PLACE, name: "a test's place", swap: { own: what === "container" ? "container" : "piece", gives: "Item_Boomerang" } }]);
      game.setHeld(PIECE, 2).setPlayer({ life: 12, maxLife: 12 });
      await game.frames(600);
      // (won in the last moment before it: what the save has kept is older)
      if (fourth) game.setHeld(PIECE, 3); else if (what === "container") game.setPlayer({ life: 16, maxLife: 16 });
      await game.frames(15);
      await s.still();
      if (what === "container") game.setPlayer({ life: 20, maxLife: 20 });
      else if (fourth) game.setHeld(PIECE, 0).setPlayer({ life: 16, maxLife: 16 });
      else game.setHeld(PIECE, 3);
      game.checkPlace(PLACE, { map: AWAKE });
      await game.frames(SETTLED);
      assert.equal(s.back(), 1);
      assert.equal(game.grants.filter((g) => g.key === `swap:9:${PLACE}`).length, 1, "the seed's item, and not after a minute and a half");
      // (a heart is set back where the runtime can, else owed: maxlife.ts)
      const debt = Number(recordOf(DEBT_KEY) ?? 0), most = player.state()?.maxLife;
      if (what === "piece") assert.deepEqual([held(PIECE), debt], [2, 0]);
      else if (fourth) assert.equal(debt, 1);
      else {   // (the two pieces held pay for it at once)
        const paid = 2 - (held(PIECE) ?? 0);
        assert.ok((most === 16 && !debt && !paid) || (most === 20 && debt + paid === 4), `most life ${most}, ${debt} owed, ${paid} paid`);
      }
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  ...Object.fromEntries(([
    ["a Triforce Piece's shelf bought in the two seconds after a standstill is ticked", TRIFORCE_ITEM, "same"],
    ["a key's shelf bought in the two seconds after a standstill is ticked", "Item_Dungeon_SmallKey", "same"],
    ["a purse that is a shelf's price lower in a new game after the title is no sale", TRIFORCE_ITEM, "new"],
    ["a purse that is a shelf's price lower in another save loaded is no sale", TRIFORCE_ITEM, "load"],
  ] as const).map(([what, item, how]) => [`Together: ${what} (609, 688, 738)`, {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const s = await stands(game, assert);
      const rows = [2, 5].map((i) => ({ id: "adult_potion_" + i, flag: "~Sale" + i, price: 10, item, g: "Goods" }));
      const checks = rows.map((r) => ({ id: r.id, name: r.id, folder: "Town", at: [1, 1, 1],
        shelf: { flag: "HavePlayedGetEvent." + r.flag.slice(1), item, price: 10 } } as unknown as ShelfCheck));
      for (const c of checks) game.setFlag(c.shelf.flag, 1, { kind: "bool" });
      const purse = (rupees: number) => { game.setPlayer({ rupees, position: { x: 1, y: 1, z: 1 } }); };
      const at = () => { game.enterMap("Town_Adult"); game.setState({ mode: "play" }); };
      game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" }); game.setFlag("Shop_SelectItemIndex", 2, { kind: "int" });
      const sold: string[] = [];
      shopsInForce({ S: rows } as unknown as ShopPlan);
      watchShelves(checks);
      soldHooks.push((id) => { sold.push(id); });
      at(); purse(90);
      await game.frames(700);
      if (how === "same") {
        await s.still(); at();
        purse(80); await game.frames(5);
        if (item !== TRIFORCE_ITEM) game.takeItem(item, 1, "bought");
      } else if (how === "new") {
        game.setState({ mode: "title", map: null }); await game.frames(120);
        game.setFlag(OPEN, 0, { kind: "bool" }); at(); purse(80);
      } else { game.saveGame(1); await game.frames(3); game.loadSlot(1); purse(80); at(); }
      await game.frames(70 * 60);
      assert.equal(s.back(), how === "same" ? 1 : 0);
      assert.deepEqual(sold, how === "same" ? ["adult_potion_2"] : []);
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  // (a payment seen only after a standstill, its ware come already: what Link has then is no sign that nothing came)
  ...Object.fromEntries(([
    ["arrows that came are paid for", 1, 10, 20, 80],
    ["arrows that came and filled the quiver are paid for", 1, 20, 30, 80],
    ["arrows with no quiver never came: their rupees are back", 0, 0, 0, 90],
    ["arrows for a full quiver are paid for (the owner's yes was for no quiver)", 1, 30, 30, 80],
  ] as const).map(([what, quiver, had, after, rupees]) => [`Together: bought in the two seconds after a standstill, ${what} (688, 738, 852)`, {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const s = await stands(game, assert), item = "TBox_ArrowBundle_Medium";
      const row = { id: "adult_potion_2", flag: "~Sale2", price: 10, item, g: "Goods" };
      const check = { id: row.id, name: row.id, folder: "Town", at: [1, 1, 1], shelf: { flag: "HavePlayedGetEvent.Sale2", item, price: 10 } } as unknown as ShelfCheck;
      game.setFlag(check.shelf.flag, 1, { kind: "bool" }).setHeld("Item_Quiver_Small", quiver).setHeld("Item_Arrow_Normal", had);
      game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" }); game.setFlag("Shop_SelectItemIndex", 2, { kind: "int" });
      const sold: string[] = [];
      shopsInForce({ S: [row] } as unknown as ShopPlan);
      watchShelves([check]);
      soldHooks.push((id) => { sold.push(id); });
      const at = (purse: number) => { game.enterMap("Town_Adult"); game.setState({ mode: "play" }).setPlayer({ rupees: purse, maxRupees: 99, position: { x: 1, y: 1, z: 1 } }); };
      at(90);
      await game.frames(700);
      await s.still(); at(80);
      game.setHeld("Item_Arrow_Normal", after);
      await game.frames(75 * 60);
      assert.equal(s.back(), 1);
      assert.deepEqual(sold, ["adult_potion_2"]);
      assert.equal((player.state()?.rupees ?? 0) + (held("Obj_Rupee_Green") ?? 0), rupees);
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  // (the payment is seen when its ware is in the bag already: a save made and loaded within the minute gave it once more)
  ...Object.fromEntries(([
    ["a ware that came is not given again by a save made and loaded", "Item_Boomerang", true, false, []],
    ["a ware that had not come by the save is given after its load", "Item_Boomerang", false, false, ["Item_Boomerang"]],
    ["a key that came beside one he had is not given again", "Item_Dungeon_SmallKey", true, false, []],
    ["the Hookshot that came with Progressive items on brings no Longshot", "Item_Hookshot", true, true, []],
  ] as const).map(([what, item, came, progressive, given]) => [`Together: bought in the two seconds after a standstill, ${what} (688, 738, 852)`, {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const s = await stands(game, assert), had = item === "Item_Dungeon_SmallKey" ? 1 : 0;
      const row = { id: "adult_potion_2", flag: "~Sale2", price: 10, item, g: "Goods" };
      const check = { id: row.id, name: row.id, folder: "Town", at: [1, 1, 1], shelf: { flag: "HavePlayedGetEvent.Sale2", item, price: 10 } } as unknown as ShelfCheck;
      game.setFlag(check.shelf.flag, 1, { kind: "bool" }).setHeld(item, had);
      game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" }); game.setFlag("Shop_SelectItemIndex", 2, { kind: "int" });
      startProgressive("5", progressive, []);
      shopsInForce({ S: [row] } as unknown as ShopPlan, "5");
      watchShelves([check]);
      const at = (purse: number) => { game.enterMap("Town_Adult"); game.setState({ mode: "play" }).setPlayer({ rupees: purse, maxRupees: 99, position: { x: 1, y: 1, z: 1 } }); };
      at(90);
      await game.frames(700);
      await s.still(); at(80);
      if (came) game.setHeld(item, had + 1);
      await game.frames(600);
      assert.equal(s.back(), 1);
      game.saveGame(1); await game.frames(3); game.loadSlot(1); at(80);
      await game.frames(75 * 60);
      assert.deepEqual(game.grants.filter((g) => /shelf/.test(String(g.key))).map((g) => g.item), given);
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  "whether Link dreams is asked of the game once a frame, however many ask": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap(ARENA); await game.frames(1);
      assert.equal(inDream(900001), true);
      game.enterMap(AWAKE); await game.frames(1);
      assert.equal(inDream(900001), true, "the same frame: not asked again");
      assert.equal(inDream(900002), false);
      assert.equal(inDream(900002), false);
      game.enterMap(ARENA); await game.frames(1);
      assert.equal(inDream(), true, "with no frame named: asked");
    },
  },
  "Together: a ride of a boss's warp whose scenes read as the title takes Link to his door once, with the save's records put back in the middle (697, 711)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const calls: string[] = [], count = { now: 3600 };
      let l = {} as Look;
      game.setFlag(OPEN, 1, { kind: "bool" });
      await game.start();
      startStandstill([OPEN], () => count.now, () => {});
      startWarp({ dm: [["DodongoCavern", "InsideTheDekuTree"]], bm: [] } as never, {
        look: (now) => ({ ...l, now }), travel: async (map) => { calls.push(map); return { done: true, why: null }; },
        setAge: async () => ({ done: true, why: null }), setPosition: () => { calls.push("put"); return true; },
        dests: () => [{ child: "DeathMountainTrail_Child", adult: "DeathMountainTrail_Adult" }], say: () => {}, tell: () => {},
      });
      const run = async (seconds: number, map: string | null, mode: "play" | "movie" | "loading" | "title", at: Look["at"] = null) => {
        for (let k = 0; k < seconds * 4; k++) {
          game.setState({ mode, map }); l = { now: 0, mode, loading: mode === "loading", map, age: "child", at, alive: true };
          if (k % 4 === 3) count.now++;
          await game.frames(1, { dt: 0.25 });
        }
      };
      const [x, y, z] = BOSS_ROOMS.InsideTheDekuTree!, room = { x, y, z };
      game.saveGame(0); await game.frames(2); game.loadSlot(0); await game.frames(2);
      putSave("gifts", ["a"]);
      await run(5, "InsideTheDekuTree_Boss", "play", room); await run(5, "InsideTheDekuTree_Boss", "movie", room);
      await run(1, "InsideTheDekuTree_Boss", "loading"); await run(120, "KokiriForest_Child", "movie");
      await run(28, null, "title");
      assert.equal(save.get("gifts") ?? null, null, "emptied");
      await run(20, "KokiriForest_Child", "movie");
      assert.deepEqual(save.get("gifts"), ["a"], "back in the scene");
      await run(300, "KokiriForest_Child", "movie");
      assert.deepEqual(calls, []);
      await run(8, "KokiriForest_Child", "play");
      await run(20, "DeathMountainTrail_Child", "play");
      assert.deepEqual(calls, ["DeathMountainTrail_Child", "put"]);
      assert.deepEqual(game.faults, []);
    },
  },
} satisfies Tests;
