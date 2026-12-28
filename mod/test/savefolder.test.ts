// Every seed plays in a save folder of its own, apart from the player's normal saves (owner 2026-12-23; bug 643: an
// ordinary save was taken as the seed's, marked, given its items and played on). The fake game keeps no saves folder:
// the tests-only row saveFolderTest says which one a start plays in, and the profile's "saveFolderNext" which one the next will.

import { HELD_BY } from "./seedinforce.ts";
import type { Assert, FakeGame, Tests } from "longshot/testing";
import { MAP_A, plan, rowsOpen, setUp, texts } from "./main.test.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { NEW_PLACEMENT, cutSettings, settingsStamp, startsAdult } from "../src/fixed.ts";
import { startBools, startInts } from "../src/flags.ts";
import { FP } from "../src/fp.ts";
import { giftHash } from "../src/gifts.ts";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { beginsWith, chooseFolder, folderNow, ownSaves, planHash, seedFolder, setSaveFolders } from "../src/savefolder.ts";
import { seedIdentity } from "../src/saveseed.ts";

const READY = "A new seed is ready. Close the game and start it again to play it.";
// (the wording the owner approved on 2026-12-23 at 21:58, exactly)
const FROM_BEFORE = "Every seed now has its own saves. Close the game and start it again. Your saves from before are with your normal saves: turn the mod off to see them.";
const OTHER_SAVES = "This seed has its own saves. Close the game and start it again to open them.";
const REFUSED = "This seed's save folder could not be set up. Close the game and start it again.";
const OF_ANOTHER = "This save is from another seed. Start a New Game or load another save.";
const SEED = 771, ST = settingsStamp(cutSettings(NEW_PLACEMENT, true)), ID = seedIdentity(SEED, ST);
/** the folder of seed 771 as it is stored below: the parts of its identity, "|" as "-" */
const MINE = "seed-" + ID.replace("|", "-");
const START = "Item_Hookshot";
const tail = (game: FakeGame) => game.logs.map((l) => l.text.slice(0, 170)).filter((t) => !t.startsWith("map pictures:")).slice(-25).join("\n");
const card = (game: FakeGame): string => game.ui.tree().filter((t) => t.surface === "hud" && !t.closed && t.modId !== "engine:notices").map((t) => game.ui.text(t.node)).join(" ");
const notices = (game: FakeGame): string => game.ui.tree().filter((t) => t.modId === "engine:notices").map((t) => game.ui.text(t.node)).join(" ");
/** the folder the next start plays in, as the tests' row keeps it (undefined: none was ever chosen) */
const next = (game: FakeGame): string | undefined => game.storedData("profile")?.saveFolderNext as string | undefined;
const made = (game: FakeGame) => texts(game, "new seed:").length;
const given = (game: FakeGame) => game.grants.filter((g) => String(g.key).startsWith("start:")).length;

/** The game's own parts, and seed 771 stored with a starting item (`fp`: made from which game files; `ph`: the hash of
 *  its items and doors, none in a seed from before the plan kept one; `st`: its settings' stamp). */
function storeSeed(game: FakeGame, fp = FP, ph?: string, st = ST): void {
  const b = new PlanBuilder(SEED, st, "save folder");
  b.nl = true; b.fp = fp; b.pl = NEW_PLACEMENT; b.si = [[START, null, 0]];
  if (ph) b.ph = ph;
  const parts = toParts(b.build());
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
}
/** A start in the folder `playsIn`, seed 771 stored and wanted; then slot 0 loaded, holding `slot0`. */
async function begin(game: FakeGame, playsIn: string, slot0: Record<string, unknown> | null = {}, fp = FP, ph?: string, st = ST): Promise<void> {
  game.setSetting("seed", SEED);
  game.setSetting("noLogic", true);
  game.setSetting("trust", true);   // (a fake game applies no asset patches)
  game.setSetting("saveFolderTest", playsIn);
  storeSeed(game, fp, ph, st);
  if (slot0) game.seedStorage("save", slot0 as never, { slot: 0 });
  await game.start();
  await game.frames(3);
}
async function load(game: FakeGame): Promise<void> {
  game.enterMap("SacredForestMeadow_Child", { age: "child" });
  game.loadSlot(0);
  await game.frames(HELD_BY);
}
/** A slot loaded from the pause menu or by Try Again: `before` frames of play still in the old map, the load's screen
 *  (`screen` false: none seen), then play in `map`, and `late`, the save's flags written half a second into it. */
async function loadAgain(game: FakeGame, map: string, o: { screen: boolean; before?: number; slot?: number; late?: () => void }): Promise<void> {
  game.loadSlot(o.slot ?? 0);
  await game.frames(o.before ?? 5);
  if (o.screen) { game.setState({ mode: "loading" }); await game.frames(20); }
  game.enterMap(map, { age: "child" });
  await game.frames(30);
  o.late?.();
  await game.frames(1);
}
/** Quit and Play, in the folder chosen for the next start; `launcher`: the rows changed with the game closed. */
async function again(game: FakeGame, launcher: Record<string, boolean | number | string> = {}, open = false): Promise<void> {
  const seed = Number(game.setting("seed")), sizes = game.setting("chestSizes");
  const folder = next(game) ?? String(game.setting("saveFolderTest"));
  game.fresh();
  if (open) rowsOpen(game);   // (a Longshot that locks no row: the seed's rows can be changed in the game)
  setUp(game, seed);
  game.setSetting("chestSizes", sizes as never);
  game.setSetting("saveFolderTest", folder);
  for (const [id, v] of Object.entries(launcher)) game.setSetting(id, v);
  await game.frames(1);
  game.enterMap(MAP_A);
  await game.frames(40);
}
/** the first start of a player: no seed yet, the mod's base folder; the seed made (stand-in maker) */
async function first(game: FakeGame, seed: number, playsIn = "base"): Promise<void> {
  setUp(game, seed);
  game.setSetting("saveFolderTest", playsIn);
  await game.start();
  game.enterMap(MAP_A);
  await until(game, () => made(game) > 0 || texts(game, "no seed:").length > 0);
}
/** Whether play goes on, once the start's check of the stored seed (startcheck.ts) lets go of it. */
const playing = async (game: FakeGame): Promise<boolean> => { await until(game, () => !game.paused); return !game.paused; };
const until = (game: FakeGame, done: () => boolean): Promise<unknown> => game.waitFor(done, 3000).catch(() => undefined);
/** the folder of the seed stored now: its number and the hash of its items and doors */
const folderOfStored = (game: FakeGame): string => { const p = plan(game)!; return `seed-${p.seed}-${p.ph}`; };
/** Two hashes of items and doors, and the folder of seed 771 with each. */
const PH = "0a1b2c3d", PH2 = "4e5f6071", WITH = `seed-771-${PH}`;
/** Seed 771's Checks page kept: one gift, a bottle in the meadow. */
const GIFT = "00000000000000a1";
const page = (game: FakeGame): void => { game.seedStorage("profile", { [PAGE_KEY]: { seed: SEED, st: ST, fp: FP,
  files: { "checks.txt": `Meadow|Saria lesson|SacredForestMeadow|C|0 0 0|-|${GIFT}|Item_Bottle\n` } } } as never); };
const VISITED = "IsVisitLocation.SacredForestMeadow";
/** What a player does in a held game that opens the pause menu: Start pressed, some seconds of play each time while the
 *  mod's pause is let go, an item of the game's own taken in one of them. */
async function letGo(game: FakeGame): Promise<void> {
  for (let k = 0; k < 4; k++) {
    game.input.setPad({ buttons: { plus: true } });
    await game.frames(3);
    game.input.setPad({ buttons: { plus: false } });
    game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
    if (k === 1) game.takeItem("Item_Bottle", 1, "event");
    await game.frames(120);
  }
}

// Longshot keeps the items a mod gave in a game not saved for the next game played, in one list for each save folder (its
// docs/modding/items.md, "a queue of its own"). The fake game has one list and no folders: a folder that is left takes its
// list along here by a save in a slot nobody loads, and only when the mod chose another folder.
const LEFT = 5, PRIZE = "Item_Boomerang", PRIZE2 = "Item_Hammer";
interface Stored { seed: number; ph: string; prize: string }
const aside = (game: FakeGame): void => { game.saveGame(LEFT); };
/** What the pedestal gave in the games played since, as [the seed's number in its key, the item]. */
const prizes = (game: FakeGame): [number, string][] => game.grants.filter((g) => g.slot !== LEFT && String(g.key).startsWith("pedestal:"))
  .map((g) => [Number(String(g.key).split(":")[1]), g.item]);
async function startWith(game: FakeGame, playsIn: string, { seed, ph, prize }: Stored, slot0: Record<string, unknown> | null = null): Promise<void> {
  const b = new PlanBuilder(seed, ST, "save folder");
  b.nl = true; b.fp = FP; b.pl = NEW_PLACEMENT; b.pd = prize; b.ph = ph;
  const parts = toParts(b.build());
  for (const [id, v] of Object.entries({ seed, noLogic: true, trust: true, saveFolderTest: playsIn })) game.setSetting(id, v);
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
  if (slot0) game.seedStorage("save", slot0 as never, { slot: 0 });
  await game.start();
  await game.frames(150);
}
/** Link's first trip through time, which gives the pedestal's item. */
async function trip(game: FakeGame): Promise<void> {
  game.enterMap("Market_Child_Field", { age: "child" }); await game.frames(100);
  game.enterMap("Market_Adult_Field", { age: "adult" }); await game.frames(200);
}
/** Seed 771 in its folder, a New Game: the pedestal's item given, and nothing saved. The folder. */
async function unsaved(game: FakeGame, assert: Assert): Promise<string> {
  await startWith(game, WITH, { seed: SEED, ph: PH, prize: PRIZE });
  await trip(game);
  assert.deepEqual(prizes(game), [[SEED, PRIZE]], tail(game));
  assert.equal(game.grants[0]!.slot, null, "of no save");
  return next(game)!;
}
/** Another seed stored: a start in the folder left, where nothing is played, then one in the folder chosen for it. */
async function other(game: FakeGame, assert: Assert, old: string, stored: Stored, slot0: Record<string, unknown> | null = null): Promise<string> {
  game.fresh();
  await startWith(game, old, stored);
  const now = next(game)!, was = game.grants.length;
  if (now !== old) {
    await trip(game);
    assert.equal(game.paused, true, "not played in the folder left\n" + tail(game));
    assert.equal(game.grants.length, was, "and nothing of the new seed is asked for there");
    aside(game);
  }
  game.fresh();
  await startWith(game, now, stored, slot0);
  return now;
}

export default {
  "save folder: mod.toml keeps the mod's saves apart from the player's own": (game, assert) => {
    assert.equal((game as unknown as FakeGame).manifest.saves, "separate");
  },

  "save folder: the name is the seed's identity, one Longshot takes, and no two seeds share one": (_game, assert) => {
    assert.equal(seedFolder("771|p81-f683a192"), "seed-771-p81-f683a192");
    assert.equal(seedFolder(ID), MINE);
    // (the same after a mod update, which leaves the identity as it is; another for another number, settings, placement)
    assert.equal(seedFolder(seedIdentity(5, "0.1.0-p81-16d5a590")), seedFolder(seedIdentity(5, "0.2.0-beta-3-p81-16d5a590")));
    assert.equal(seedFolder(seedIdentity(5, "0.1.0-p81-16d5a590", PH)), `seed-5-${PH}`);
    const all = [`5|p81-16d5a590+${PH}`, `5|p81-16d5a590+${PH2}`, `6|p81-16d5a590+${PH}`, "5|p81-16d5a590", "6|p81-16d5a590", "5|p81-16d5a591", "5|p82-16d5a590", "2147483647|p81-ffffffff",
      // (shapes no seed has today: never the same folder, on a disk that takes capitals for small letters either)
      "5|p81-ABCD", "5|p81-abcd", "5|no such stamp", "5|no-such-stamp", "5|", "5", "", "../up|..", "5|" + "x".repeat(200), "5|" + "x".repeat(201)];
    const names = all.map(seedFolder);
    assert.equal(new Set(names.map((n) => n.toLowerCase())).size, all.length, names.join(" "));
    for (const n of names) assert.match(n, /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}[A-Za-z0-9]$/, n);
  },

  // (pinned: another hash of the same seed would lose every player their folder when the seed is made again)
  "save folder: the hash is of the items and doors alone, in whatever order the maker lists them": (_game, assert) => {
    const gives: [string, string][] = [["01", "Item_Bow"], ["02", "Item_Rupee_Red"]];
    const k = {} as never;
    const made = { gifts: [["saria", "Item_Bottle"]] as [string, string][], start: [["Item_Ocarina", null, 0]] as [string, null, number][],
      pedestal: "Item_Hookshot", pots: { pots: [["0a", "Item_Rupee_Blue", "native", null]] as never, kinds: [] },
      drops: { skulls: [["A", "0b", "Item_Bow", 0], ["B", "0b", "Item_Bow", 1]] as never, looks: [["A", "0d", "Item_HeartPiece", "Item_Bottle"]] as never, swaps: [["0c", 0, "Item_Bombchu", "x", [0, 0, 0]]] as never, kinds: [], notes: [] },
      keys: { n: [["02", "Item_Dungeon_SmallKey_FireTemple", "chest"]] as never, r: [] },
      doors: { behind: [["A", "B"], ["B", "A"], ["C", "C"]] as [string, string][], fights: [["A", "A"]] as [string, string][], flag: null, k } };
    const one = planHash(made, gives, [20, 30]);
    assert.equal(one, "5b16777f");
    assert.equal(planHash({ ...made, doors: { ...made.doors, behind: [["B", "A"], ["A", "B"]], fights: [], flag: "x" },
      drops: { ...made.drops, skulls: [["C", "0b", "Item_Bow", 2]] as never, notes: ["said"] } }, [...gives].reverse(), [20, 30]), one);
    const open = { rando_open_forest: 1, rando_open_door: 2, rando_letter: 1, rando_ganon_bridge: 2 };
    assert.deepEqual(beginsWith(5, { rando_letter: 1, rando_ganon_bridge: 2, rando_start_rupees: 1, rando_later_row: 1 }), []);
    assert.deepEqual(beginsWith(5, { ...open, rando_starting_age: 1 }), ["adult", "door 2", "forest"]);
    assert.deepEqual(beginsWith(5, { ...open, rando_open_deku: 1, rando_letter: 2, rando_ganon_bridge: 1 }), ["door 2", "deku", "forest", "gate", "bridge"]);
    assert.equal(planHash(made, gives, [20, 30], []), one);
    const others = [planHash(made, gives, [20, 30], ["adult"]), planHash(made, gives), planHash(made, [gives[0]!, ["02", "Item_Bow"]], [20, 30]), planHash({ ...made, gifts: [] }, gives, [20, 30]),
      planHash({ ...made, start: [] }, gives, [20, 30]), planHash({ ...made, pedestal: "Item_Bow" }, gives, [20, 30]), planHash({ ...made, pots: undefined }, gives, [20, 30]),
      planHash({ ...made, drops: { ...made.drops, skulls: [] } }, gives, [20, 30]), planHash({ ...made, drops: { ...made.drops, swaps: [] } }, gives, [20, 30]), planHash({ ...made, drops: { ...made.drops, looks: [] } }, gives, [20, 30]),
      planHash({ ...made, keys: { n: [["02", "Item_Dungeon_SmallKey_WaterTemple", "chest"]] as never, r: [] } }, gives, [20, 30]),
      planHash({ ...made, doors: { ...made.doors, behind: [] } }, gives, [20, 30]), planHash({ ...made, doors: { ...made.doors, fights: [["A", "B"]] } }, gives, [20, 30])];
    assert.equal(new Set([one, ...others]).size, others.length + 1);
  },

  // (beginsWith is kept by hand beside what it stands for: a setting a new game's start reads must be named in it, or
  //  excused here with the reason its saves fit the seed all the same)
  "save folder: every setting a new game's start depends on is named by beginsWith, or excused here": (_game, assert) => {
    const EXCUSED: Record<string, string> = {
      rando_start_rupees: "rupees only: a save without them fits",
      rando_skip_intro: "the opening skipped: over once the save has left Link's house",
      rando_skip_cutscenes: "scenes counted as played: one played instead changes nothing",
      rando_start_items: "in the hash by itself: the starting items are rows of the plan",
      rando_maps: "maps and compasses held from the start: they show, and open nothing",
      rando_free_scarecrow: "Pierre at his spots: asks less than the logic does",
      rando_keys: "with the dungeon keys in their own chests two doors start unlocked (bug 698): asks less than the logic does; shuffled, the keys are rows of the hash",
    };
    const read = new Set<string>();
    // (every key the starting flags, the starting numbers and Link's age ask for, whatever the others are)
    const starts = (s: Record<string, number | string>): string => {
      const seen = new Proxy(s, { get: (o, k) => { if (typeof k === "string" && k.startsWith("rando_")) read.add(k); return o[k as string]; } });
      return [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => JSON.stringify([startBools(seen), startInts(seen), startsAdult(seed, seen)])).join();
    };
    const begins = (s: Record<string, number | string>): string => [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => beginsWith(seed, s).join("+")).join();
    const all = cutSettings(NEW_PLACEMENT, true);
    const bases = [all, { ...all, rando_starting_age: 1, rando_open_door: 1, rando_open_forest: 1, rando_songs: 1, rando_ocarinas: 1 },
      { ...all, rando_starting_age: 2, rando_open_door: 2, rando_open_forest: 1, rando_open_deku: 1, rando_skip_cutscenes: 1 },
      Object.fromEntries(Object.keys(all).map((k) => [k, 0]))] as Record<string, number | string>[];
    for (const b of bases) starts(b);
    const moved = new Set<string>(), unnamed: string[] = [];
    // (a key read only after another was flipped is found in the next round)
    for (let round = 0, keys = [...read]; keys.length && round < 5; round++) {
      const before = new Set(read);
      for (const key of keys) for (const b of bases) for (const v of key === "rando_start_items" ? ["", "DK,DN"] : [0, 1, 2, 3]) {
        const f = { ...b, [key]: v };
        try { if (starts(f) === starts(b)) continue; } catch { continue; }   // (a value the setting does not take)
        moved.add(key);
        if (begins(f) === begins(b) && !EXCUSED[key]) unnamed.push(`${key}: ${b[key]} to ${v}`);
      }
      keys = [...read].filter((k) => !before.has(k));
    }
    assert.deepEqual(unnamed, [], "a start setting beginsWith does not name");
    assert.deepEqual(Object.keys(EXCUSED).filter((k) => !moved.has(k)), [], "excused, and moves nothing now");
    for (const k of ["rando_starting_age", "rando_open_door", "rando_open_deku", "rando_open_forest", "rando_letter", "rando_ganon_bridge"]) assert.ok(moved.has(k), `${k} was tried: ${[...moved].join(" ")}`);
  },

  "save folder: what Longshot answers: here, from the next start, its benchmark, a refusal": (_game, assert) => {
    let id = "wollie~willow-woods@seed-1", name: string | null = "seed-1", error: Error | null = null;
    const asked: string[] = [];
    setSaveFolders({ current: () => ({ id, name, separate: id !== "default" }), profile: (n) => { asked.push(n); if (error) throw error; return n === (name ?? ""); } });
    assert.equal(chooseFolder("seed-1"), true);
    assert.equal(chooseFolder("seed-2"), false);
    assert.equal(folderNow(), "seed-1");
    [id, name] = ["default", null];
    assert.equal(chooseFolder("seed-1"), false, "the player's own saves are no seed's");
    assert.equal(folderNow(), "");
    assert.equal(ownSaves(), true);
    // (Longshot's benchmark run has a folder of its own, emptied before it, whatever a mod chose: not held there)
    id = "system~benchmark";
    assert.equal(chooseFolder("seed-1"), true);
    id = "default";
    // (Longshot gives every refusal the same words, so none is taken for a harmless one, in whichever saves)
    error = new Error("longshot/storage saves.profile() cannot be called from here");
    for (const at of ["default", "wollie~willow-woods", "system~benchmark"]) {
      id = at;
      let why = "";
      try { chooseFolder("seed-1"); } catch (e) { why = (e as Error).message; }
      assert.equal(why, "longshot/storage saves.profile() cannot be called from here", at);
    }
    assert.deepEqual(asked.slice(0, 4), ["seed-1", "seed-2", "seed-1", "seed-1"]);
  },

  // (turned on in the Mods tab while another mod with saves of its own runs: Longshot says "separate", of a folder not ours)
  "save folder: another mod's own saves are no more this mod's than the player's": (_game, assert) => {
    const at = (id: string, name: string | null = null, separate = id !== "default"): boolean => {
      setSaveFolders({ current: () => ({ id, name, separate }), profile: () => { throw new Error("asking changes nothing"); } });
      return ownSaves();
    };
    for (const id of ["default", "someone~other-mod", "someone~other-mod@run-2", "a~b+someone~other-mod", "wollie~willow-woods-two", "not-wollie~willow-woods@x",
      // (too long a name is hashed, and tells nothing: not taken for ours)
      "p-0123456789abcdef"]) assert.equal(at(id), true, id);
    for (const id of ["wollie~willow-woods", "a~b+wollie~willow-woods", "a~b@run-2+wollie~willow-woods+z~z", "system~benchmark"]) assert.equal(at(id), false, id);
    // (a name of ours: Longshot gives it only for a folder this mod is part of, whatever its id)
    for (const id of ["wollie~willow-woods@seed-1", "a~b+wollie~willow-woods@seed-1", "p-0123456789abcdef"]) assert.equal(at(id, "seed-1"), false, id);
  },

  // (owner 2026-12-24: a change of only settings that move no item keeps the seed and its saves)
  "save folder: a picked seed made again with another chest size and hints is played in the same folder, with its save": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await first(game, 0);
      const mine = folderOfStored(game), n = plan(game)!.seed;
      assert.equal(next(game), mine, tail(game));
      await again(game);
      assert.equal(await playing(game), true, tail(game));
      game.saveGame(0);
      await game.frames(5);
      const mark = JSON.stringify(game.storedData("save", 0)?.seedOf), st = plan(game)!.st;
      assert.ok(mark.includes(`${n}|`), mark);
      await again(game, { chestSizes: !game.setting("chestSizes"), houseHints: false });
      await until(game, () => plan(game)!.st !== st);
      assert.notEqual(plan(game)!.st, st, tail(game));
      assert.equal(folderOfStored(game), mine);
      assert.equal(next(game), mine);
      await again(game, { houseHints: false });
      assert.equal(next(game), mine);
      game.loadSlot(0);
      await game.frames(60);
      assert.equal(await playing(game), true, "its save is played on\n" + tail(game));
      assert.equal(texts(game, "told the player: " + OF_ANOTHER).length, 0, tail(game));
    },
  },

  // (bug 880: the number taken back is the number of those saves, and so is the folder: never another seed's)
  "save folder: the settings put back to the last seed played: its own folder again, with its save, and the seed between keeps its own": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await first(game, 0);
      const mine = next(game)!, n = plan(game)!.seed;
      await again(game);
      assert.equal(await playing(game), true, tail(game));
      game.saveGame(0);
      await game.frames(5);
      const doors = game.setting("adultDoors") as boolean;
      await again(game, { adultDoors: !doors });
      await until(game, () => plan(game)!.seed !== n);
      const b = plan(game)!.seed, other = next(game)!;
      assert.ok(other.startsWith(`seed-${b}-`) && other !== mine, other);
      await again(game, { adultDoors: !doors });   // (the second started, not saved in)
      assert.equal(next(game), other);
      await again(game, { adultDoors: doors });
      await until(game, () => plan(game)!.seed !== b);
      assert.equal(plan(game)!.seed, n, tail(game));
      assert.equal(next(game), mine);
      assert.equal(folderOfStored(game), mine);
      await again(game, { adultDoors: doors });
      assert.equal(next(game), mine);
      game.loadSlot(0);
      await game.frames(60);
      assert.equal(await playing(game), true, "its save is played on\n" + tail(game));
      assert.equal(texts(game, "told the player: " + OF_ANOTHER).length, 0, tail(game));
    },
  },

  "save folder: a seed already in its own folder is played even when no folder can be chosen": {
    fake: true, run: async (game, assert) => {
      await begin(game, MINE + "!");
      await load(game);
      await until(game, () => given(game) > 0);
      assert.equal(given(game), 1, tail(game));
      assert.equal(await playing(game), true);
    },
  },

  "save folder: a seed in its own folder is played, and that folder is the one kept": {
    fake: true, run: async (game, assert) => {
      await begin(game, MINE);
      assert.equal(next(game), MINE);
      await load(game);
      await until(game, () => given(game) > 0);   // (given once every file is read back)
      assert.equal(await playing(game), true, "play not held\n" + tail(game));
      assert.equal(given(game), 1, "the starting item given\n" + tail(game));
      assert.equal((game.storedData("save")?.seedOf as { seed?: string } | undefined)?.seed, ID, "the save marked");
      assert.deepEqual(game.faults, []);
    },
  },

  // (the bug: a save made without the mod, or with it off, was marked as the seed's, given its items and played on)
  "save folder: in the player's own saves nothing is marked or given, play is held, and a restart lands in the seed's folder": {
    fake: true, run: async (game, assert) => {
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      await begin(game, "own", {});
      const title = card(game);
      await load(game);
      await letGo(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0) ?? {}, {}, "nothing of the mod's in the player's own save");
      assert.equal(game.flag(VISITED), 0, "nor in its flags: the area is not marked visited");
      assert.ok(title.includes(OTHER_SAVES) && !title.includes(READY), "the title said to start again: " + title);
      assert.equal(given(game), 0, "no item given into it");
      assert.equal(game.paused, true, "play held\n" + tail(game));
      assert.equal(texts(game, "check:").length, 0, "the seed is not started here");
      assert.equal(next(game), MINE, "the seed's folder is chosen for the next start");
      assert.deepEqual(game.faults, []);
    },
  },

  // (as a player's first use of the mod can be: turned on in the Mods tab, an ordinary save loaded)
  "save folder: in the player's own saves with no seed stored yet nothing of the mod's is written either": {
    fake: true, run: async (game, assert) => {
      setUp(game, 777);
      game.setSetting("saveFolderTest", "own");
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      game.seedStorage("save", {} as never, { slot: 0 });
      await game.start();
      await load(game);
      await letGo(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0) ?? {}, {});
      assert.equal(game.flag(VISITED), 0);
      assert.equal(game.grants.length, 0);
    },
  },

  // (the area is marked visited for a seed's sake: its first-visit scene is skipped. With no seed there is none to mark it for)
  ...Object.fromEntries((["other", "base"] as const).map((at) => [`save folder: no seed stored, in ${at === "other" ? "another mod's own saves" : "the mod's base folder"}: no area is marked visited`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      setUp(game, 777);
      game.setSetting("saveFolderTest", at);
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      game.seedStorage("save", {} as never, { slot: 0 });
      await game.start();
      await load(game);
      await letGo(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0) ?? {}, {});
      assert.equal(game.flag(VISITED), 0);
      assert.equal(game.grants.length, 0);
    },
  }])),

  "save folder: a stored seed in another mod's own saves is held there, and nothing is written": {
    fake: true, run: async (game, assert) => {
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      await begin(game, "other", {});
      await load(game);
      await letGo(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0) ?? {}, {});
      assert.deepEqual([game.flag(VISITED), given(game), next(game)], [0, 0, MINE]);
      assert.equal(game.paused, true, tail(game));
    },
  },

  "save folder: the same start in the mod's own folder marks the area and keeps the gift": {
    fake: true, run: async (game, assert) => {
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      await begin(game, MINE);
      await load(game);
      await letGo(game);
      game.saveGame(0);
      assert.equal(game.flag(VISITED), 1, tail(game));
      assert.deepEqual((game.storedData("save", 0)?.gifts as { v?: unknown } | undefined)?.v, [GIFT], tail(game));
    },
  },

  // ---- bug 816: the area's mark (its minimap) after a load, visited.ts ----

  "save folder: a save from before the area's mark, loaded in the same map (Try Again): the area is marked again": {
    fake: true, run: async (game, assert) => {
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      await begin(game, MINE);
      await load(game);
      await until(game, () => game.flag(VISITED) === 1);
      assert.equal(game.flag(VISITED), 1, "marked on arrival\n" + tail(game));
      // (through its load screen, and with none seen; the save's flags are written in play, a while after the load)
      for (const screen of [true, false]) {
        await loadAgain(game, "SacredForestMeadow_Child", { screen, late: () => game.setFlag(VISITED, 0, { kind: "bool" }) });
        assert.equal(game.flag(VISITED), 0, "the save's own: from before the mark");
        await game.frames(400);
        assert.equal(game.flag(VISITED), 1, `marked again, load screen ${screen}\n` + tail(game));
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "save folder: a save of another place loaded: nothing is marked in it for the place Link was in before the load": {
    fake: true, run: async (game, assert) => {
      const FOREST = "IsVisitLocation.KokiriForest";
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      game.setFlag(FOREST, 0, { kind: "bool" });
      await begin(game, MINE);
      await load(game);
      await until(game, () => game.flag(VISITED) === 1);
      for (const before of [5, 70, 130]) {
        // (some frames of play in the old map, the save's flags there already)
        game.setFlag(VISITED, 0, { kind: "bool" });
        game.setFlag(FOREST, 0, { kind: "bool" });
        await loadAgain(game, "KokiriForest_Child", { screen: true, before });
        assert.equal(game.flag(VISITED), 0, `not where he is no more (${before} frames)`);
        await game.frames(400);
        assert.deepEqual([game.flag(VISITED), game.flag(FOREST)], [0, 1], `where he is (${before} frames)\n` + tail(game));
        game.enterMap("SacredForestMeadow_Child", { age: "child" });
        await game.frames(130);
        assert.equal(game.flag(VISITED), 1, "a door: marked within a second or two, as always");
      }
    },
  },

  "save folder: in a save of another seed no area is marked, whether it is loaded first or after the seed's own": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const other = seedIdentity(SEED + 1, ST);
      page(game);
      game.setFlag(VISITED, 0, { kind: "bool" });
      game.seedStorage("save", { seedOf: { seed: other } } as never, { slot: 1 });
      await begin(game, MINE);
      const marks = (): number => texts(game, "visited: SacredForestMeadow marked").length;
      const theirs = async (why: string): Promise<void> => {
        const was = marks();
        await loadAgain(game, "SacredForestMeadow_Child", { screen: true, slot: 1, late: () => game.setFlag(VISITED, 0, { kind: "bool" }) });
        await letGo(game);
        await game.frames(300);
        assert.deepEqual([game.flag(VISITED), marks() - was], [0, 0], why + "\n" + tail(game));
      };
      await theirs("loaded first");
      await loadAgain(game, "SacredForestMeadow_Child", { screen: true });
      await until(game, () => game.flag(VISITED) === 1);
      assert.equal(game.flag(VISITED), 1, "the seed's own save: marked\n" + tail(game));
      await theirs("loaded after the seed's own");
    },
  },

  // (an unmodified fake game says "fake"; any other name is a Longshot whose saves folder is there)
  "save folder: a folder refused is taken for a game without saves in the fake game alone": {
    fake: true, run: async (game, assert) => {
      game.setVersion({ longshot: "nightly-1992-d7684033" });
      await begin(game, "", {});
      await load(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0) ?? {}, {}, tail(game));
      assert.equal(given(game), 0);
      assert.equal(game.paused, true);
    },
  },

  // ---- which seed a folder and a save belong to: the number, the items and the doors ----

  "save folder: a seed's folder is its number and the hash of its items and doors, whatever its settings' stamp": {
    fake: true, run: async (game, assert) => {
      // (a later mod adds a setting at its default: the stamp of every seed changes, the seeds do not. The save was
      //  marked under the stamp from before)
      const older = `${SEED}|p81-aaaaaaaa+${PH}`;
      await begin(game, WITH, { seedOf: { seed: older }, gifts: { seed: older, v: [GIFT] } }, FP, PH);
      assert.equal(next(game), WITH);
      await load(game);
      await until(game, () => given(game) > 0);
      assert.equal(await playing(game), true, "its save is played\n" + tail(game));
      assert.equal(texts(game, "told the player: This save").length, 0);
    },
  },

  "save folder: the same number and settings with other items or doors is another folder, and a save of it copied in is held": {
    fake: true, run: async (game, assert) => {
      const other = `${ID}+${PH2}`, theirs = { seedOf: { seed: other }, gifts: { seed: other, v: [GIFT] } };
      await begin(game, WITH, theirs, FP, PH);
      await load(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0), theirs, "left as it was");
      assert.equal(game.paused, true, tail(game));
      assert.equal(texts(game, `told the player: ${OF_ANOTHER}`).length, 1, tail(game));
      assert.equal(given(game), 0);
    },
  },

  "save folder: a save marked before the hash was kept is this seed's by its settings": {
    fake: true, run: async (game, assert) => {
      await begin(game, WITH, { seedOf: { seed: ID } }, FP, PH);
      await load(game);
      await until(game, () => given(game) > 0);
      assert.equal(await playing(game), true, tail(game));
    },
  },
  "save folder: a save marked before the hash was kept, under other settings, is held": {
    fake: true, run: async (game, assert) => {
      await begin(game, WITH, { seedOf: { seed: `${SEED}|p81-aaaaaaaa` } }, FP, PH);
      await load(game);
      assert.equal(game.paused, true, tail(game));
    },
  },

  // ---- the words (each said in its own case, and in no other) ----

  "save folder: the first start after the update, a seed from before: its words, as long as the title is up": {
    fake: true, run: async (game, assert) => {
      await begin(game, "base", {});
      assert.equal(card(game), FROM_BEFORE);
      assert.equal(next(game), MINE);
      await game.frames(200);
      assert.equal(card(game), FROM_BEFORE);
      await load(game);   // (a save loaded all the same: held, and the notice says it)
      assert.ok(notices(game).includes(FROM_BEFORE) && !notices(game).includes(READY), notices(game));
      assert.equal(game.paused, true);
      // (after the restart: played, and nothing of it said)
      game.fresh();
      await begin(game, MINE, {});
      assert.ok(!card(game).includes(FROM_BEFORE) && !card(game).includes(READY), card(game));
      await load(game);
      assert.equal(await playing(game), true, tail(game));
    },
  },

  ...Object.fromEntries(([["own", undefined, "a seed from before, the mod turned on in a running game"], ["base", PH, "a seed of this version in the mod's base folder"],
    ["seed-770-" + PH2, PH, "another seed's folder"], ["seed-770-" + PH2, undefined, "another seed's folder, a seed from before"], ["other", PH, "another mod's saves"]] as const).map(([at, ph, what]) => [
    `save folder: the words for a start in other saves: ${what}`, {
      fake: true, run: async (game: FakeGame, assert: Assert) => {
        await begin(game, at, {}, FP, ph);
        assert.equal(card(game), OTHER_SAVES);
        await load(game);
        assert.ok(notices(game).includes(OTHER_SAVES) && !notices(game).includes(READY) && !notices(game).includes(FROM_BEFORE), notices(game));
      },
    }])),

  "save folder: held in other saves, a new seed made has its own words, and the old one wanted again gets its back": {
    fake: true, run: async (game, assert) => {
      rowsOpen(game);
      setUp(game, SEED);   // (the stand-in maker's)
      await begin(game, "base", {}, FP, PH);
      assert.equal(card(game), OTHER_SAVES, tail(game));
      game.setSetting("seed", 778);
      game.enterMap(MAP_A);
      await until(game, () => made(game) > 0);
      game.toTitle();
      await game.frames(5);
      assert.ok(card(game).includes(READY) && !card(game).includes(OTHER_SAVES), card(game));
      game.setSetting("seed", SEED);
      await game.frames(5);
      assert.equal(card(game), OTHER_SAVES);
      assert.equal(next(game), WITH);
    },
  },

  "save folder: a stored seed found in another seed's folder (a crash between the two) is held there, once": {
    fake: true, run: async (game, assert) => {
      const theirs = { seedOf: { seed: "770|" + ID.split("|")[1] }, gifts: { seed: "770|" + ID.split("|")[1], v: ["00000000000000a1"] } };
      await begin(game, "seed-770-" + ID.split("|")[1], theirs);
      await load(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0), theirs, "the other seed's save as it was");
      assert.equal(given(game), 0);
      assert.equal(game.paused, true);
      assert.ok(texts(game, "play stopped: restart needed").length === 1, tail(game));
      assert.equal(next(game), MINE);
      // (the restart cures it: the same stored seed, in its folder, with no save there yet)
      game.fresh();
      await begin(game, MINE, null);
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      await game.frames(60);
      assert.equal(await playing(game), true, tail(game));
      assert.equal(texts(game, "check:").length, 1, "played");
    },
  },

  "save folder: the mod's base folder is no seed's: a stored seed is not played in it": {
    fake: true, run: async (game, assert) => {
      await begin(game, "base");
      await load(game);
      assert.equal(game.paused, true);
      assert.deepEqual([given(game), next(game)], [0, MINE]);
    },
  },

  "save folder: a seed held for changed game files keeps its folder and its own reason, and marks no save elsewhere": {
    fake: true, run: async (game, assert) => {
      await begin(game, "own", {}, "0badc0de");
      assert.equal(next(game), MINE);
      await load(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0) ?? {}, {}, "nothing marked");
      assert.equal(texts(game, "told the player: The game's files changed since this seed was made").length, 1);
      assert.equal(texts(game, "play stopped: restart needed").length, 0, "a restart alone does not cure it, so it is not asked for");
      assert.equal(game.paused, true);
    },
  },

  "save folder: no folder can be chosen at the start: held, the reason and what to do said, nothing given": {
    fake: true, run: async (game, assert) => {
      await begin(game, "own!", {});
      await load(game);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0) ?? {}, {});
      assert.equal(given(game), 0);
      assert.equal(game.paused, true);
      // (the player's words; Longshot's own, which say nothing to a player, are in the log)
      assert.deepEqual(texts(game, "told the player: "), [`told the player: ${REFUSED}`], tail(game));
      assert.equal(game.logs.filter((l) => l.text.includes("saves.profile() cannot be called from here")).length, 1);
      assert.equal(texts(game, "play stopped: restart needed").length, 0, "the reason says what to do");
    },
  },

  "save folder: a seed made chooses its folder, and the restart asked for anyway plays it there": {
    fake: true, run: async (game, assert) => {
      await first(game, 777);
      assert.equal(made(game), 1, tail(game));
      assert.equal(next(game), folderOfStored(game));
      await again(game);
      assert.equal(texts(game, "check:").length, 1, "in force after one restart\n" + tail(game));
      assert.equal(await playing(game), true);
    },
  },

  "save folder: a seed whose folder cannot be chosen is not made: nothing stored, the reason said": {
    fake: true, run: async (game, assert) => {
      await first(game, 777, "base!");
      assert.equal(made(game), 0, tail(game));
      assert.equal(plan(game), null, "nothing stored");
      assert.deepEqual(texts(game, "told the player: "), ["told the player: Making your seed. This can take a little while. Please wait before you choose New Game.",
        `told the player: No seed was made: ${REFUSED}`], tail(game));
      assert.equal(game.logs.filter((l) => l.text.includes("saves.profile() cannot be called from here")).length, 1, tail(game));
      assert.equal(game.paused, true);
    },
  },

  // (the stand-in maker looks at the number alone: a changed setting gives the same items)
  "save folder: a seed made again with the same items keeps its folder and its saves, also under another setting": {
    fake: true, run: async (game, assert) => {
      await first(game, 777);
      const one = next(game)!;
      assert.match(one, /^seed-777-[0-9a-f]{8}$/);
      await again(game);
      const st = plan(game)!.st;
      await again(game, { chestSizes: !game.setting("chestSizes") });
      await until(game, () => made(game) > 0);
      assert.notEqual(plan(game)!.st, st, "made again, of other settings");
      assert.equal(next(game), one, "its saves are still its own");
      await again(game);
      assert.equal(texts(game, "check:").length, 1, tail(game));
      assert.equal(await playing(game), true);
    },
  },

  // (its items are a child start's: the settings' hash alone told the two apart. A child's save of it would be turned
  //  adult in the middle of its game, adultstart.ts finding no record of the switch in it)
  "save folder: the same number and items, but a new game that begins otherwise, is another folder": {
    fake: true, run: async (game, assert) => {
      await first(game, 777);
      const child = next(game)!;
      await again(game);
      await again(game, { openForest: true, doorOfTime: 1 });
      await until(game, () => made(game) > 0);
      const open = next(game)!;
      await again(game);
      await again(game, { openForest: true, doorOfTime: 1, startingAge: 1 });
      await until(game, () => made(game) > 0);
      const adult = next(game)!;
      assert.equal(new Set([child, open, adult]).size, 3, [child, open, adult].join(" "));
      assert.equal(adult, folderOfStored(game));
    },
  },

  "save folder: the same number with one item elsewhere is another folder, and put back it finds the first one again": {
    fake: true, run: async (game, assert) => {
      await first(game, 777);
      const one = next(game)!, p = plan(game)!;
      const gift = p.g.find(([, item]) => p.I[item] !== "Item_Rupee_Red")!;
      await again(game);
      // (a test pin puts another item in one gift; the changed setting has the seed made again)
      const flipped = !game.setting("chestSizes");
      await again(game, { chestSizes: flipped, pins: `${giftHash(gift[0])}=Item_Rupee_Red` });
      await until(game, () => made(game) > 0);
      const two = next(game)!;
      assert.equal(two, folderOfStored(game));
      assert.notEqual(two, one);
      await again(game);
      assert.equal(await playing(game), true, tail(game));
      await again(game, { chestSizes: !flipped, pins: "" });
      await until(game, () => made(game) > 0);
      assert.equal(next(game), one, "the first seed's folder, with its saves, again");
      await again(game);
      assert.equal(texts(game, "check:").length, 1);
      assert.equal(await playing(game), true);
    },
  },

  // ---- another mod with saves of its own turned on or off: Longshot plays in a folder of all such mods (its storage.md) ----

  "save folder: another mod with saves of its own turned on or off: the log says which folders the seed was in, the player nothing yet": {
    fake: true, run: async (game, assert) => {
      const ours = `wollie~willow-woods@${WITH}`, moved = () => texts(game, "save folder: seed 771 was in other saves");
      const start = async (at: string): Promise<void> => { await begin(game, at, {}, FP, PH); await load(game); };
      await start(WITH);
      assert.deepEqual(moved(), [], "the first start: nothing to say");
      game.fresh(); await start(WITH);
      assert.deepEqual(moved(), [], "the same mods: nothing to say");
      await playing(game);
      const before = texts(game, "told the player: ");
      game.fresh(); await start("a~b+" + WITH);
      assert.equal(await playing(game), true, "it is this seed's folder by its name, and played\n" + tail(game));
      assert.equal(moved().length, 1, tail(game));
      for (const part of ["another mod with its own saves", "turned on or off", "not listed", "listed again"]) assert.ok(moved()[0]!.includes(part), `${part}: ${moved()[0]}`);
      assert.ok(moved()[0]!.length + "2147483647".length - "771".length < 239, "a line is cut at 239 characters: " + moved()[0]!.length);
      assert.deepEqual([texts(game, "save folder: this start is in "), texts(game, "save folder: an earlier start was in ")],
        [[`save folder: this start is in "a~b+${ours}"`], [`save folder: an earlier start was in "${ours}"`]]);
      assert.deepEqual(texts(game, "told the player: "), before, "told as at a start with the same mods: no words of this are approved");
      assert.ok(!/another mod/i.test(card(game) + notices(game)), card(game) + notices(game));
      // (as long as there is another folder a log of any start names it; a new seed has none)
      game.fresh(); await start("a~b+" + WITH);
      assert.equal(moved().length, 1, tail(game));
      game.fresh();
      await startWith(game, `a~b+seed-772-${PH2}`, { seed: 772, ph: PH2, prize: PRIZE });
      assert.deepEqual(texts(game, "save folder: seed 772 was in other saves"), []);
      assert.deepEqual(game.faults, []);
    },
  },

  // ---- items given in a game never saved (bugs 749 and 766): Longshot keeps them for the folder's next game ----

  // (the bug: an item's once-only key names the seed's number alone, so what waited of the old game was all the new seed
  //  ever gave at that spot. The seed made again plays elsewhere, and has its own)
  "save folder: the same number made with other items, the old game never saved: its items stay behind and the new seed's all come (bug 766)": {
    fake: true, run: async (game, assert) => {
      const old = await unsaved(game, assert);
      const now = await other(game, assert, old, { seed: SEED, ph: PH2, prize: PRIZE2 });
      await trip(game);
      assert.deepEqual(prizes(game), [[SEED, PRIZE2]], "the new seed's own at the same spot, and nothing of the old\n" + tail(game));
      assert.notEqual(now, old);
      assert.deepEqual(game.faults, []);
    },
  },

  "save folder: a New Game of another seed gets nothing of one never saved (bug 749)": {
    fake: true, run: async (game, assert) => {
      const old = await unsaved(game, assert);
      await other(game, assert, old, { seed: 772, ph: PH2, prize: PRIZE2 });
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      await game.frames(200);
      assert.equal(await playing(game), true, tail(game));
      assert.deepEqual(prizes(game), []);
      await trip(game);
      assert.deepEqual(prizes(game), [[772, PRIZE2]], "its own come");
    },
  },

  "save folder: a save of another seed gets nothing of a game never saved, now or later (bug 749)": {
    fake: true, run: async (game, assert) => {
      const old = await unsaved(game, assert), id = `772|${ST.slice(ST.indexOf("-p") + 1)}+${PH2}`;
      // (loaded in the old seed's folder it would be held and own them for good: it is not there, but in its own)
      await other(game, assert, old, { seed: 772, ph: PH2, prize: PRIZE2 }, { seedOf: { seed: id }, pedestal: { seed: id, v: true } });
      await load(game);
      await game.frames(200);
      assert.equal(await playing(game), true, "played\n" + tail(game));
      assert.deepEqual(prizes(game), []);
      game.saveGame(0);
      assert.deepEqual(prizes(game), []);
    },
  },

  "save folder: an ordinary save gets nothing of a game never saved, and is not taken for the seed's (bugs 749, 643)": {
    fake: true, run: async (game, assert) => {
      await unsaved(game, assert);
      aside(game);   // (the mod off: the player's own saves, with a queue of their own; then on again in the running game)
      game.fresh();
      await begin(game, "own", {}, FP, PH);
      await load(game);
      await letGo(game);
      await trip(game);
      game.saveGame(0);
      assert.deepEqual(prizes(game), [], tail(game));
      assert.deepEqual(game.storedData("save", 0) ?? {}, {}, "nor marked");
      assert.equal(given(game), 0);
    },
  },

  "save folder: a seed made and then not wanted gives the folder back to the seed in force": {
    fake: true, run: async (game, assert) => {
      await first(game, 777);
      const one = next(game)!;
      await again(game, {}, true);
      game.setSetting("seed", 778);
      await until(game, () => made(game) > 0);
      const two = next(game)!;
      assert.match(two, /^seed-778-[0-9a-f]{8}$/);
      game.setSetting("seed", 777);
      await game.frames(5);
      assert.equal(plan(game)!.seed, 777);
      assert.equal(next(game), one, "put away: the seed in force's folder");
      game.setSetting("seed", 778);
      await game.frames(5);
      assert.equal(plan(game)!.seed, 778);
      assert.equal(next(game), two, "wanted again: its own");
      assert.deepEqual(game.faults, []);
    },
  },
} satisfies Tests;
