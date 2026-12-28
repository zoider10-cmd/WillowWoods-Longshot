// A save's records of "done in this seed" name the seed they were made in (its number and its settings' stamp), and a
// record of another seed is not this seed's. Simulated events in the fake game: no dialogue or scene file is run.
import type { FakeGame, Tests } from "longshot/testing";
import { measure } from "longshot/ui";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { NEW_PLACEMENT, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { rowsOpen } from "./main.test.ts";
import { GIFTS_OUT, encodeOptions, fnv1a, nextSeedDefaults } from "../src/fixed.ts";
/** What the seed identity's hash is made of, as it stands (the test at the end says what a change here means). */
const PINNED = "p88 keys c5229049 of 65 gifts-out 9c335bc3 of 5", PINNED_DEFAULT_SEED_PART = "p88-77579561";
import { namedItem } from "../src/keys.ts";
import { MENU_MS, PlayHold } from "../src/playhold.ts";
import { HELD_BY, SETTLE_MS } from "./seedinforce.ts";
const MENU_FRAMES = Math.ceil(MENU_MS / 16);   // (the let-go, in the 16 ms frames of the test below)
import { SAVE_SEED_LEAVE, SAVE_SEED_WORDS, HOLD_OTHER_SEED, NOTICE_MOST, SAY_EVERY, SaveGuard, saveSeedWords } from "../src/saveguard.ts";
import { SAVE_SEED_KEY, STAMPED_KEYS, adoption, sameIdentity, seedPart, type Mark, isStamped, numberOf, ownerOf, readStamped, recordOf, seedIdentity, setSeedInForce, stamped } from "../src/saveseed.ts";

const child = "00000000000000a1", adult = "00000000000000a2";
const item = "Item_Bottle";
const seed = 771, st = settingsStamp(cutSettings(NEW_PLACEMENT, true));
/** The identity the records carry: the seed's number, and its stamp without the mod's build version. */
const ID = seedIdentity(seed, st);
const prize = namedItem("Item_Dungeon_SmallKey", "ForestTemple");
/** The seed's starting item: given to a save of this seed that lacks it (main.ts giveStart), by this key. */
const START = "Item_Hookshot", START_KEY = `start:${seed}:${START}`;
const startGiven = (game: FakeGame) => game.grants.filter(x => String(x.key).startsWith(START_KEY)).length;

/** Seed 771 in force, Link in the meadow as a child; `before` runs before the game starts (a slot's data put there). */
async function start(game: FakeGame, before?: () => void, planSt = st) {
  const b = new PlanBuilder(seed, planSt, "save seed stamp");
  b.nl = true;
  b.fp = FP;
  b.pl = NEW_PLACEMENT;
  b.pd = prize;
  b.si = [[START, null, 0]];
  b.lessonMarks = { ids: [["song_saria", child], ["song_minuet", adult]], routes: [] };
  game.setSetting("seed", seed);
  game.setSetting("noLogic", true);
  game.setSetting("trust", true); // fake games do not apply asset patches
  toParts(b.build()).forEach((part, index) => game.setSetting("plan" + index, part));
  const files = { "checks.txt": [
    `Meadow|Saria lesson|SacredForestMeadow|C|0 0 0|-|${child}|${item}`,
    `Meadow|Minuet lesson|SacredForestMeadow|A|1 0 0|-|${adult}|${item}`,
    "",
  ].join("\n") };
  game.seedStorage("profile", { [PAGE_KEY]: { seed, st: planSt, fp: FP, files } });
  for (const flag of [":Lessonsaria", ":Lessonminuet"]) game.setFlag(flag, 0, { kind: "bool" });
  before?.();
  await game.start();
  game.setFlag("DungeonInfo.ForestTemple.SmallKeyNum", 0, { kind: "int" });
  for (const f of ["IsGetBossKey", "IsGetMap", "IsGetCompass"])
    game.setFlag("DungeonInfo.ForestTemple." + f, 0, { kind: "bool" });
  game.enterMap("SacredForestMeadow_Child", { age: "child" });
  game.loadSlot(0);
  await game.waitFor(() => game.logs.some(l => l.text.startsWith("pedestal: the first trip through time gives")), 600);
  await game.frames(3);
}
const notices = (game: FakeGame): string => game.ui.tree().filter((t) => t.modId === "engine:notices").map((t) => game.ui.text(t.node)).join(" ");
/** What the mod told the player about the save's seed (the log's copy of each notice). */
/** The line for a save of another seed (wording approved by the owner 2026-12-23 21:58), as it is logged. */
const OTHER = "This save is from another seed. Start a New Game or load another save.", TOLD = "told the player: " + OTHER;
const told = (game: FakeGame): string[] => game.logs.map(l => l.text).filter(t => t.startsWith("told the player: This save"));
const markers = (game: FakeGame) => [game.flag(":Lessonsaria"), game.flag(":Lessonminuet")];
const trip = async (game: FakeGame) => {
  game.enterMap("Market_Child_Field", { age: "child" });
  await game.frames(5);
  game.enterMap("Market_Adult_Field", { age: "adult" });
  await game.frames(200);
};
const pedestalGrants = (game: FakeGame) => game.grants.filter(x => x.key === "pedestal:" + seed).map(x => x.item);
const lesson = async (game: FakeGame) => {
  game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
  game.takeItem(item, 1, "event");
  await game.frames(3);
};

export default {
  "save seed: the gifts' and the pedestal's records name the seed's number and settings": {
    fake: true, run: async (game, assert) => {
      await start(game);
      await lesson(game);
      assert.deepEqual(markers(game), [1, 0]);
      await trip(game);
      assert.deepEqual(pedestalGrants(game), [prize]);
      game.saveGame(0);
      const kept = game.storedData("save", 0)!;
      assert.deepEqual(kept.gifts, { seed: ID, v: [child] }, "the gifts done");
      assert.deepEqual(kept.pedestal, { seed: ID, v: true }, "the pedestal given");
      game.reload();
      await game.frames(3);
      assert.deepEqual(markers(game), [1, 0], "the seed's own record still counts after a load");
      await trip(game);
      assert.deepEqual(pedestalGrants(game), [prize], "and its pedestal gives once");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a save of the same number with other settings has no lesson done and its pedestal still gives": {
    fake: true, run: async (game, assert) => {
      const other = `${seed}|not-these-settings`;
      await start(game, () => game.seedStorage("save", { gifts: { seed: other, v: [child, adult] }, pedestal: { seed: other, v: true } }, { slot: 0 }));
      assert.deepEqual(markers(game), [0, 0], "another seed's lessons are not done here");
      await trip(game);
      assert.deepEqual(pedestalGrants(game), [prize], "another seed's pedestal record does not stop this seed's");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a save marked as another seed's, with records that name no seed, has no lesson done and is given nothing of this seed": {
    fake: true, run: async (game, assert) => {
      // (what a save of another seed looked like before records named their seed: a plain list, a plain true)
      await start(game, () => game.seedStorage("save", { seedOf: { seed: "770|" + st }, gifts: [child, adult], pedestal: true }, { slot: 0 }));
      assert.deepEqual(markers(game), [0, 0], "another seed's lessons are not done here");
      // (since such a save is held, saveguard.ts, no trip can be made in it: the records are asked as the mod asks them.
      //  That another seed's pedestal record does not stop this seed's pedestal is the test before this one's)
      setSeedInForce(ID);   // (the test's own copy of saveseed.ts, on the game's save: named as main.ts names it)
      try {
        assert.equal(recordOf("pedestal"), undefined, "another seed's pedestal record is not this seed's");
        assert.equal(recordOf("gifts"), undefined);
      } finally { setSeedInForce(null); }
      await trip(game);
      assert.deepEqual(game.grants, [], "and nothing of this seed is given into that save");
      assert.equal(game.storedData("save")?.pedestal, true, "whose own record is left as it was");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: an identity is the number and the settings' stamp, and a record is read only for its own": (_game, assert) => {
    const a = seedIdentity(5, "aaaa"), b = seedIdentity(5, "bbbb"), c = seedIdentity(6, "aaaa");
    assert.equal(new Set([a, b, c]).size, 3, "one number with other settings is another seed");
    assert.equal(numberOf(a), "5");
    assert.deepEqual(readStamped(stamped(a, ["x"]), a), ["x"]);
    assert.equal(readStamped(stamped(a, ["x"]), b), undefined, "the same number, other settings");
    assert.equal(readStamped(stamped(a, ["x"]), c), undefined, "another number");
    assert.equal(readStamped(null, a), undefined);
    assert.equal(readStamped(undefined, a), undefined);
    assert.equal(readStamped(stamped(a, 0), a), 0, "a record of 0 is a record");
    // (a record that names no seed is no seed's until its save is taken: adoption)
    for (const plain of [["x"], true, 2, 0]) assert.equal(readStamped(plain, a), undefined, JSON.stringify(plain));
    assert.equal(ownerOf({ seed: a }, a), "ours");
    assert.equal(ownerOf({ seed: b }, a), "other");
    // (a mark that is not there, or cannot be read, is in doubt: never another seed's, so never held)
    for (const none of [null, undefined, true, 5, "5|aaaa", [], {}, { seed: 5 }, { seed: "" }, { seed: "aaaa" }, { seed: "5" }, { seed: "5|" }, { seed: "x|aaaa" }])
      assert.equal(ownerOf(none, a), "none", JSON.stringify(none));
    // (what makes a seed another seed: its number, its seed settings (the stamp's hash), the placement version. Not the
    //  mod's build: a newer build that makes the same seed again is the same seed. No Longshot version is in it at all)
    const made = seedIdentity(5, "0.1.0-p81-16d5a590");
    assert.equal(made, "5|p81-16d5a590");
    assert.equal(seedIdentity(5, "0.2.0-p81-16d5a590"), made, "a mod update");
    assert.equal(seedIdentity(5, "1.0.0-beta-3-p81-16d5a590"), made, "a build version with dashes in it");
    assert.notEqual(seedIdentity(5, "0.1.0-p82-16d5a590"), made, "another placement version");
    assert.notEqual(seedIdentity(5, "0.1.0-p81-16d5a591"), made, "other seed settings");
    assert.notEqual(seedIdentity(6, "0.1.0-p81-16d5a590"), made, "another number");
    assert.equal(seedPart("no-such-shape"), "no-such-shape", "a stamp of another shape is taken whole");
    assert.equal(seedIdentity(seed, st), `${seed}|${seedPart(st)}`);
    assert.notEqual(seedPart(st), st, "the real stamp has a build version, left out");
    assert.equal(seedPart(settingsStamp(cutSettings(NEW_PLACEMENT, true))), seedPart(st), "made again with the same settings: the same seed");
    // (a mark or a record written with the build still in it reads as the same seed)
    assert.equal(sameIdentity("5|0.1.0-p81-16d5a590", made), true);
    assert.equal(ownerOf({ seed: "5|0.0.9-p81-16d5a590" }, made), "ours");
    assert.deepEqual(readStamped({ seed: "5|0.0.9-p81-16d5a590", v: ["x"] }, made), ["x"]);
    assert.equal(ownerOf({ seed: "5|0.0.9-p80-16d5a590" }, made), "other");
    // (with the plan's hash: that and the number alone; against one from before it was kept, as before)
    const whole = seedIdentity(5, "0.1.0-p81-16d5a590", "0a1b2c3d");
    assert.equal(whole, made + "+0a1b2c3d");
    assert.equal(sameIdentity(whole, seedIdentity(5, "0.2.0-p81-ffffffff", "0a1b2c3d")), true, "a setting added by an update");
    assert.equal(sameIdentity(whole, seedIdentity(5, "0.2.0-p82-16d5a590", "0a1b2c3d")), true, "a placement that makes it the same");
    assert.equal(sameIdentity(whole, seedIdentity(5, "0.1.0-p81-16d5a590", "0a1b2c3e")), false, "something lies elsewhere");
    assert.equal(sameIdentity(whole, seedIdentity(6, "0.1.0-p81-16d5a590", "0a1b2c3d")), false, "another number");
    for (const old of [made, "5|0.0.9-p81-16d5a590"]) assert.deepEqual([sameIdentity(whole, old), sameIdentity(old, whole)], [true, true], old);
    assert.equal(ownerOf({ seed: "5|p81-ffffffff" }, whole), "other");
    assert.equal(isStamped({ seed: a, v: null }), true);
    for (const plain of [null, true, 3, "x", ["x"], { seed: a }, { v: 1 }, { seed: 5, v: 1 }]) assert.equal(isStamped(plain), false, JSON.stringify(plain));
  },
  "save seed: a save from before records named a seed is taken as this seed's once, and re-written naming it": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { gifts: [child], pedestal: true }, { slot: 0 }));
      const taken = () => game.logs.filter(l => l.text.startsWith("save seed: a save that names no seed")).length;
      assert.deepEqual(markers(game), [1, 0], "yesterday's lesson is still done");
      await trip(game);
      assert.deepEqual(pedestalGrants(game), [], "and yesterday's pedestal is not given again");
      game.saveGame(0);
      const kept = game.storedData("save", 0)!;
      assert.equal((kept.seedOf as unknown as Mark).seed, ID, "the save names its seed from now on");
      assert.match((kept.seedOf as unknown as Mark).id!, /^WW\d+-771-/, "and the Seed ID a player can paste");
      assert.deepEqual(kept.gifts, { seed: ID, v: [child], old: true }, "its records re-written naming the seed, though no gift was given since (old: they named none before)");
      assert.deepEqual(kept.pedestal, { seed: ID, v: true, old: true });
      assert.equal((kept.seedOf as unknown as Mark).adopted, true, "and the mark says the save was taken, not made, under this seed");
      assert.equal(taken(), 1, "the log says the save was taken as this seed's");
      game.reload();
      await game.frames(3);
      assert.deepEqual(markers(game), [1, 0]);
      assert.equal(taken(), 1, "once: read again, the save is this seed's by its mark");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a new game is this seed's from its first save, and the title's data is not written": {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.toTitle();
      await game.frames(30);
      assert.equal(game.saveSlot, null);
      assert.deepEqual(game.storedData("save") ?? {}, {}, "nothing kept on the title");
      game.enterMap("SacredForestMeadow_Child", { age: "child" });   // (in play with no slot: a new game)
      await game.frames(3);
      assert.equal(game.saveSlot, null);
      game.saveGame(3);
      assert.equal((game.storedData("save", 3)?.seedOf as unknown as Mark | undefined)?.seed, ID, "named before anything was done in it");
      assert.equal((game.storedData("save", 3)?.seedOf as unknown as Mark).adopted, undefined, "a new game is made under the seed, not taken");
      assert.equal(game.logs.filter(l => l.text.startsWith("save seed: a save that names no seed")).length, 1, "the one of the start's slot 0: none for a new game");
      await lesson(game);
      game.saveGame(3);
      assert.deepEqual(game.storedData("save", 3)?.gifts, { seed: ID, v: [child] });
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a save with no mark is taken whole: each record naming no seed named, the mark last": (_game, assert) => {
    const a = seedIdentity(5, "aaaa"), b = seedIdentity(5, "bbbb");
    const data: Record<string, unknown> = { gifts: ["x"], pedestal: true, adultStart: 2, heartDebt: 0, heard: stamped(b, ["s"]), keyChests: { seed: "5", ids: [] } };
    assert.deepEqual(adoption((k) => data[k], a),
      [["gifts", stamped(a, ["x"], true)], ["pedestal", stamped(a, true, true)], ["adultStart", stamped(a, 2, true)], ["heartDebt", stamped(a, 0, true)], [SAVE_SEED_KEY, { seed: a }]],
      "a record that names a seed, and the records of another shape, are left as they are");
    // (taken again under another seed: what was taken before comes along, what was made under a seed does not)
    const c = seedIdentity(6, "cccc");
    assert.deepEqual(adoption((k) => ({ gifts: stamped(a, ["x"], true), pedestal: stamped(a, true), heard: stamped(c, ["s"], true), adultStart: 1 } as Record<string, unknown>)[k], c, "ID", true),
      [["gifts", stamped(c, ["x"], true)], ["adultStart", stamped(c, 1, true)], [SAVE_SEED_KEY, { seed: c, id: "ID", adopted: true }]]);
    assert.equal(ownerOf({ seed: a, adopted: true }, a), "ours");
    assert.equal(ownerOf({ seed: a, adopted: true }, c), "doubt", "a save only taken under a seed is never another seed's for sure");
    assert.equal(ownerOf({ seed: a }, c), "other", "one made under it is");
    assert.deepEqual(adoption(() => undefined, a), [[SAVE_SEED_KEY, { seed: a }]], "an empty save: its mark alone");
    assert.deepEqual(adoption(() => null, a), [[SAVE_SEED_KEY, { seed: a }]]);
    assert.deepEqual([...STAMPED_KEYS].sort(), ["adultStart", "gifts", "heard", "heartContainers", "heartDebt", "pedestal", "rauruTrip", "triforceTarget", "triforceWon", "wornGear"]);
  },
  "save seed: a save of another seed is said and play is held; this seed's save, a new game and the title are not": {
    fake: true, run: async (game, assert) => {
      const theirs = { seedOf: { seed: "770|" + st }, gifts: { seed: "770|" + st, v: [child] }, adultStart: { seed: "770|" + st, v: 2 } };
      await start(game, () => {
        game.seedStorage("save", theirs, { slot: 0 });
        game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 1 });
      });
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "play is held on a save of seed 770");
      const said = told(game);
      assert.equal(said.length, 1, said.join(" | "));
      assert.equal(said[0], TOLD);
      assert.ok(game.logs.some((l) => l.text.includes("play held: the save is seed 770")), "the log names the save's seed");
      assert.deepEqual(markers(game), [0, 0]);
      assert.deepEqual(game.grants, [], "nothing is given into a save of another seed");
      assert.deepEqual(game.storedData("save"), theirs, "and nothing of it is written over");
      game.loadSlot(1);   // (this seed's own save)
      await game.frames(30);
      assert.equal(game.paused, false, "this seed's save is played");
      assert.equal(startGiven(game), 1, "and given the seed's starting item, which the other seed's save was not");
      game.loadSlot(0);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "held again on the other seed's");
      game.toTitle();
      await game.frames(30);
      assert.equal(game.paused, false, "the title is not held");
      game.enterMap("SacredForestMeadow_Child", { age: "child" });   // (in play with no slot: a new game)
      await game.frames(30);
      assert.equal(game.paused, false, "a new game is not held");
      assert.equal(told(game).length, 2, "said once a load of that save, and not for the others");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: the same number with other settings is another seed's save too": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: `${seed}|other-settings` } }, { slot: 0 }));
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      assert.equal(told(game).length, 1);
      assert.equal(told(game)[0], TOLD);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a save that names no seed is said once and played": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { gifts: [child] }, { slot: 0 }));
      await game.frames(30);
      assert.equal(game.paused, false, "whose it is cannot be told: not held");
      assert.equal(told(game).length, 1, told(game).join(" | "));
      assert.match(told(game)[0]!, /771/);
      assert.deepEqual(markers(game), [1, 0], "and it is played as this seed's");
      game.saveGame(0);
      game.reload();
      await game.frames(30);
      assert.equal(told(game).length, 1, "once: it names its seed now");
      assert.deepEqual(game.faults, []);
    },
  },
  // (Dampe's race: main.ts raceMirror keeps the mod's RaceWon equal to the prize's IsGet flag each frame in play. In a
  //  save of another seed that is a write of this seed's into it: saveguard.ts promises there is none.)
  "save seed: RaceWon is not written into a save of another seed; in this seed's own it follows the prize's flag": {
    fake: true, run: async (game, assert) => {
      const flagsSet = () => { game.setFlag("IsGet.Item_Hookshot", 1, { kind: "bool" }); game.setFlag(":RaceWon", 0, { kind: "bool" }); };
      await start(game, () => {
        flagsSet();
        game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 });
        game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 1 });
      });
      await game.frames(HELD_BY);
      assert.equal(game.flag("IsGet.Item_Hookshot"), 1);
      assert.equal(game.paused, true, "a save of seed 770: held");
      assert.equal(game.flag(":RaceWon"), 0, "nothing of this seed is written into it");
      // (while it is held the game's pause keeps the write away; the hold let go for the game's menu, or a pause the
      //  game refuses, does not)
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(3);
      game.input.setPad({ buttons: { plus: false } });
      assert.equal(game.paused, false, "let go for the game's menu");
      assert.equal(game.flag(":RaceWon"), 0, "nor while the hold is let go");
      assert.deepEqual(game.logs.filter(l => l.text.startsWith("Dampe's race: RaceWon set")).map(l => l.text), []);
      game.loadSlot(1);   // (this seed's own save: as before)
      await game.frames(30);
      assert.equal(game.paused, false);
      assert.equal(game.flag(":RaceWon"), 1, "this seed's save: RaceWon follows the prize's flag");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: this seed's own save says nothing": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: ID }, gifts: { seed: ID, v: [child] } }, { slot: 0 }));
      await game.frames(30);
      assert.equal(game.paused, false);
      assert.deepEqual(told(game), []);
      assert.deepEqual(markers(game), [1, 0]);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: the lines said are the owner's (approved 2026-12-23), and each fits a notice": (_game, assert) => {
    const now = seedIdentity(771, "1.0-p1-aaaa");
    // (a save of another seed, copied into this one's folder: its Seed ID would open that seed's own folder, where the
    //  copy is not, so the line no longer says to paste it. The same line for this number with other settings)
    assert.deepEqual(Object.keys(SAVE_SEED_WORDS), ["other", "unknown"]);
    for (const mark of [{ seed: seedIdentity(770, "1.0-p1-aaaa"), id: "WW1-770-0AB" }, { seed: seedIdentity(770, "x") }, { seed: seedIdentity(771, "1.0-p1-bbbb"), id: "WW1-771-0CD" }])
      assert.equal(saveSeedWords(mark, now), OTHER);
    assert.equal(saveSeedWords(null, now), "This save does not say which seed it was made with. The game is on seed 771: if the save is from another seed, start a New Game.");
    assert.equal(HOLD_OTHER_SEED, true);
    // (each fits a notice whole, with the longest numbers and however long the save's Seed ID is: no line names it now)
    const most = seedIdentity(4294967295, "s"), long = { seed: seedIdentity(4294967294, "s"), id: "W".repeat(300) };
    for (const line of [saveSeedWords(long, most), saveSeedWords({ ...long, seed: seedIdentity(4294967295, "t") }, most), saveSeedWords(null, most)])
      assert.ok(line.length <= NOTICE_MOST, `${line.length}: ${line}`);
  },
  "save seed: a save of another placement is not told to paste its Seed ID, which this version refuses (bug 695)": {
    fake: true, run: async (game, assert) => {
      const P = NEW_PLACEMENT, now = seedIdentity(771, `0.1.0-p${P}-aaaa`), old = (n: number): Mark => ({ seed: seedIdentity(n, `0.1.0-p${P - 1}-aaaa`), id: `WW${P - 1}-${n}-0AB` });
      // (since the save folders no line names a Seed ID at all, the owner's of 2026-12-23 21:58: of whatever placement)
      assert.equal(saveSeedWords(old(770), now), OTHER);
      // (the same number: the settings may be the very same, only the version differs, so they are not blamed)
      assert.equal(saveSeedWords(old(771), now), OTHER);
      assert.ok(!/paste|settings/i.test(OTHER), OTHER);
      assert.match(saveSeedWords({ seed: seedIdentity(771, `0.1.0-p${P}-bbbb`), id: "X" }, now), new RegExp(`^${OTHER}$`), "of this placement too");
      assert.equal(saveSeedWords({ seed: seedIdentity(770, `0.1.0-p${P}-aaaa`), id: `WW${P}-770-0AB` }, now),
        OTHER, "another number of this placement: its Seed ID would open its own folder, not this copy");
      assert.match(saveSeedWords({ seed: "770|no-placement-named", id: "X" }, now), new RegExp(`^${OTHER}$`), "a mark that names no placement");
      await start(game, () => game.seedStorage("save", { seedOf: old(770) as never }, { slot: 0 }));
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "held as before");
      assert.match(game.ui.text(), /Start a New Game or load another save\.\s*Press Start twice to open the pause menu and leave this save\./);
      assert.ok(!/paste/.test(game.ui.text()), game.ui.text());
      assert.equal(told(game).length, 1);
      assert.ok(!/paste/.test(told(game)[0]!), told(game)[0]);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: the guard holds, says again every 15 s, asks a refused pause again, and lets go for the game's menu at Start": (_game, assert) => {
    const now = seedIdentity(771, "s"), theirs: Mark = { seed: seedIdentity(770, "s") };
    const g = { st: { mode: "play", loading: false }, other: theirs as Mark | null, unknown: false, canPause: true, t: 0, start: false,
      pauses: 0, releases: 0, said: [] as boolean[], card: null as string | null, gameMenu: false };
    // (the game's pause is the mod's one hold's, src/playhold.ts, as in the game: the guard wants it, and the let-go at
    //  Start is that hold's. Until 2026-12-23 the guard held a pause of its own and let it go itself, for 2.5 s and at
    //  Select too; the steps below are the same, asked of the pause the game sees)
    const hold = new PlayHold({ pause: () => { if (!g.canPause) throw new Error("ContextError: a map is loading"); g.pauses++; return { release: () => { g.releases++; } }; },
      state: () => g.st, menuButton: () => g.start, gameMenu: () => g.gameMenu, now: () => g.t, log: () => {} });
    const guard = new SaveGuard({
      state: () => g.st, identity: () => now, other: () => g.other, unknown: () => { const u = g.unknown; g.unknown = false; return u; },
      pause: () => hold.hold("save"),
      gameMenu: () => g.gameMenu, say: (_w, first) => { g.said.push(first); }, card: (w) => { g.card = w ? w.join(" / ") : null; }, now: () => g.t, log: () => {},
    });
    const CARD = `${saveSeedWords(theirs, now)} / Press Start twice to open the pause menu and leave this save.`;
    assert.equal(SAVE_SEED_LEAVE, "Press Start twice to open the pause menu and leave this save.");
    const run = (frames: number, ms = 16) => { for (let k = 0; k < frames; k++) { g.t += ms; hold.step(); guard.step(); } };
    const PLAY = { mode: "play", loading: false }, MENU = { mode: "paused", loading: false };
    // (the pause refused: play is not held, the line is said all the same; asked again each frame)
    g.canPause = false;
    run(10);
    assert.equal(guard.holding, false);
    assert.deepEqual(g.said, [true]);
    assert.equal(g.card, CARD, "the whole line on the card, then how to leave");
    g.canPause = true;
    run(1);
    assert.equal(guard.holding, true, "held as soon as the pause is taken: one refusal does not end the hold");
    assert.equal(g.pauses, 1);
    // (held: the game reads "paused", later "title"; the hold stays and the line is said again every 15 s)
    g.st = MENU;
    run(Math.ceil(SAY_EVERY / 16) - 12);
    assert.deepEqual(g.said, [true], "not before 15 s");
    run(20);
    assert.deepEqual(g.said, [true, false], "again after 15 s");
    g.st = { mode: "title", loading: false };
    run(Math.ceil(SAY_EVERY / 16) + 5);
    assert.equal(guard.holding, true, "a reading of title is no load");
    assert.deepEqual(g.said, [true, false, false]);
    assert.equal(g.pauses, 1, "held once");
    // (Start: the hold let go so that the game's own menu can open; none opens: held again after MENU_FRAMES. The
    //  guard goes on wanting the hold all the while)
    g.start = true;
    run(1);
    assert.equal(hold.holding, false, "let go at the press");
    assert.equal(guard.holding, true, "the guard still wants it");
    assert.equal(g.releases, 1);
    g.st = PLAY;
    run(3);
    assert.equal(hold.holding, false, "and not taken again while the button is down");
    g.start = false;
    run(MENU_FRAMES - 10);
    assert.equal(hold.holding, false);
    run(12);
    assert.equal(hold.holding, true, "no menu opened in time: held again");
    assert.equal(g.pauses, 2);
    // (Start again, at once: a let-go that opened no menu shuts no other out, bug 985. For some frames after the
    //  release the game still reads "paused" (Link not updated yet): that is not the game's menu. Then the menu opens
    //  (the paused event's `game`): nothing is held while it is up, however long; closed, held at once)
    g.st = MENU; run(2);
    g.start = true; run(1); g.start = false;
    assert.equal(hold.holding, false);
    run(5);
    assert.equal(hold.holding, false, "a reading of paused just after the release is not the game's menu");
    g.gameMenu = true; g.st = MENU; run(MENU_FRAMES * 3);
    assert.equal(hold.holding, false, "the game's menu is up: the player picks a save or the title there");
    assert.equal(g.card, CARD, "the card stays while that save is the one loaded");
    assert.equal(g.pauses, 2);
    g.st = PLAY; run(3);
    assert.equal(hold.holding, false, "not while the game still says its own pause is up");
    g.gameMenu = false; run(Math.ceil(SETTLE_MS / 16) - 10);
    assert.equal(hold.holding, false, "the game's pause over: not before play has gone on (bug 995)");
    run(15);
    assert.equal(hold.holding, true, "in play on the same save: held");
    assert.equal(g.pauses, 3);
    // (the game's menu opened under the hold itself, no Start needed: the hold just stays)
    g.gameMenu = true; g.st = MENU; run(20);
    assert.equal(hold.holding, true);
    g.gameMenu = false;
    // (another load of that save: over, then held again; what was of the load before is forgotten)
    guard.loaded();
    assert.equal(guard.holding, false);
    g.st = { mode: "loading", loading: true };
    run(5);
    assert.equal(guard.holding, false, "not while the map loads");
    const saidBefore = g.said.length;
    g.st = PLAY;
    run(2);
    assert.equal(guard.holding, true);
    assert.deepEqual(g.said.slice(saidBefore), [true], "said as the first of this load");
    // (a load of this seed's save: let go, nothing said)
    guard.loaded();
    assert.equal(g.card, null, "the card goes with the load");
    g.other = null;
    run(Math.ceil(SAY_EVERY / 16) + 5);
    assert.equal(guard.holding, false);
    assert.equal(g.card, null);
    assert.equal(g.said.length, saidBefore + 1);
    // (a save that names no seed: said once, in play, never held)
    g.unknown = true;
    g.st = { mode: "loading", loading: true };
    run(3);
    assert.equal(g.said.length, saidBefore + 1, "not while loading");
    g.st = PLAY;
    run(50);
    assert.deepEqual(g.said.slice(saidBefore + 1), [true]);
    assert.equal(guard.holding, false);
    // (HOLD_OTHER_SEED off: the line, no pause)
    let soft = 0;
    const off = new SaveGuard({ state: () => PLAY, identity: () => now, other: () => theirs, unknown: () => false,
      pause: () => { throw new Error("not asked"); }, gameMenu: () => false, say: () => { soft++; }, card: () => {}, now: () => 0, log: () => {} }, false);
    off.step(); off.step();
    assert.equal(off.holding, false);
    assert.equal(soft, 1);
  },
  "save seed: a seed that starts Link an adult does not take another seed's save for a new game": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      // (rauru.test.ts begin, with a slot of another seed there from the start: no adultStart record in it, which read
      //  as a new game before, so Link was turned an adult and moved in a save that was never this seed's)
      const MAP = "TestMapA_Child", FILE = `Banc/TestMapA/${MAP}_Dynamic.bcett.byml.zs`;
      game.contentData({
        placements: { [MAP]: [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, layer: "dynamic" }] },
        maps: { [MAP]: "TestMapA" },
      });
      const values: Record<string, number | string> = { ...nextSeedDefaults(), rando_open_door: 2, rando_open_forest: 1,
        rando_songs: 1, rando_ocarinas: 1, rando_master_sword: 0, rando_starting_age: 1 };
      const pb = new PlanBuilder(6, settingsStamp(values), "test");
      pb.pl = NEW_PLACEMENT;
      pb.options = encodeOptions(values);
      pb.chest(FILE, "00000000000000a1", "Item_TestOne", "Item_TestOne");
      pb.fp = FP;
      const parts = toParts(pb.build());
      game.setSetting("seed", 6);
      game.setSetting("trust", true);
      await game.start();
      game.fresh();
      game.seedStorage("save", { seedOf: { seed: "5|" + settingsStamp(values) } }, { slot: 4 });
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      game.loadSlot(4);
      game.enterMap("KokiriForest_Child", { age: "child" });
      await game.waitFor(() => game.logs.some((l) => l.text.startsWith("adult start: a new game starts Link an adult")), 600);
      await game.frames(300);
      const turned = () => game.logs.filter((l) => l.text.startsWith("adult start: a new game: Link turned")).length;
      assert.equal(turned(), 0, "Link is not turned an adult in a save of seed 5");
      assert.equal(game.paused, true, "that save is held");
      assert.deepEqual(game.grants, [], "and given nothing");
      game.toTitle();
      await game.frames(10);
      game.enterMap("KokiriForest_Child", { age: "child" });   // (a new game)
      await game.waitFor(() => turned() > 0, 600);
      assert.equal(turned(), 1, "a new game of this seed starts him an adult as before");
      assert.deepEqual(game.faults, []);
    },
  },
  // (bug 1134: what was asked was kept for the session, so the second game's Link had none of them)
  "start items: each New Game of a session is given them; a save loaded in it is not given one again that was used up (bug 1134)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game);
      await game.frames(60);
      assert.equal(startGiven(game), 1, "the first save");
      const noneHeld = (): void => { game.setHeld(START, 0).setHeld("Weapon_Range_Hookshot", 0); };
      const newGame = async (): Promise<void> => {
        game.toTitle(); await game.frames(30);
        noneHeld();   // (a new game's bag)
        game.enterMap("SacredForestMeadow_Child", { age: "child" });
        await game.frames(200);
      };
      await newGame();
      assert.equal(startGiven(game), 2, "a new game");
      // (saved, as the game does by itself early on: a grant of a game never saved is still Longshot's "known" in the next)
      game.saveGame(3); await game.frames(5);
      await newGame();
      assert.equal(startGiven(game), 3, "and the next");
      game.saveGame(2); await game.frames(5);
      for (const [slot, title] of [[0, false], [2, true], [0, true]] as const) {
        if (title) { game.toTitle(); await game.frames(30); }
        noneHeld();
        game.loadSlot(slot); game.enterMap("SacredForestMeadow_Child", { age: "child" });
        await game.frames(200);
        assert.equal(startGiven(game), 3, `slot ${slot} loaded, by the title: ${title}: once a session, as before`);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a new game begun while another seed is wanted is not marked with the seed still applied": {
    fake: true, run: async (game, assert) => {
      rowsOpen(game);   // (the row changed in the game, as on a Longshot that locks none)
      await start(game, () => game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 0 }));
      game.setSetting("seed", 772);   // (a new seed wanted: made, then a restart; seed 771 is still the one applied)
      await game.frames(5);
      game.toTitle();
      await game.frames(5);
      game.enterMap("SacredForestMeadow_Child", { age: "child" });   // (a new game)
      await game.frames(10);
      game.saveGame(3);
      assert.equal(game.storedData("save", 3)?.seedOf, undefined, "no mark of seed 771: after the restart this save would be held as another seed's");
    },
  },
  // (it was copied in: that Seed ID would open its seed's own folder, where this save is not)
  "save seed: a save that names its Seed ID is not told to paste it; the line is on the card while it is held": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: "770|" + st, id: "WW1-770-0AAAA" } }, { slot: 0 }));
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      assert.equal(told(game)[0], TOLD);
      assert.ok(game.ui.text().includes(OTHER) && !/WW1-770|paste/.test(game.ui.text()), game.ui.text());
      assert.deepEqual(game.faults, []);
    },
  },
  // The game's mode still reads "play" for about a quarter of a second after the mod's pause is taken (Longshot's
  // state goes by Link's last update), at every load and re-hold, and for the whole let-go for the game's menu. The
  // fake game's pause is at once, so those frames are played here as a pause the game refuses: play, another seed's
  // save, nothing held. Every writer of the seed asks seedplay.ts mayWrite (tools/test_seed_writers.py walks them).
  "save seed: in frames of play on another seed's save nothing of this seed is written: its lesson flags, RaceWon, its reward rules": {
    fake: true, run: async (game, assert) => {
      await start(game, () => {
        game.allowPause(false);
        game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 });
        game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 1 });
        game.setFlag(":Lessonsaria", 1, { kind: "bool" });   // (as the other seed left them in its save)
        game.setFlag(":Lessonminuet", 1, { kind: "bool" });
        game.setFlag("IsGet.Item_Hookshot", 1, { kind: "bool" });
        game.setFlag(":RaceWon", 0, { kind: "bool" });
      });
      await game.frames(120);
      assert.equal(game.paused, false, "the game refuses the pause: these are frames of play");
      assert.equal(told(game).length, 1, "the save is said to be another seed's");
      assert.deepEqual(markers(game), [1, 1], "its lesson flags are left as they were");
      assert.equal(game.flag(":RaceWon"), 0, "RaceWon is not written");
      assert.deepEqual(game.grants, [], "nothing is given");
      const rules = game.logs.map(l => l.text).filter(t => t.startsWith("seed rules: "));
      assert.ok(rules.length === 1 && / reward rules taken out: the save is another seed's$/.test(rules[0]!), "the seed's reward rules are out of the game: " + rules.join(" | "));
      game.loadSlot(1);   // (this seed's own save: everything as before)
      await game.frames(120);
      assert.equal(game.flag(":RaceWon"), 1, "this seed's save: RaceWon follows the prize's flag");
      assert.equal(startGiven(game), 1, "and its starting item is given");
      assert.ok(game.logs.some(l => / reward rules put back: the save is not another seed's$/.test(l.text)), "the rules are back");
      assert.deepEqual(game.faults, []);
    },
  },
  // (whose save it is does not depend on the seed wanted now: before, another seed wanted read as "this seed's save",
  //  which let the save's hold go and opened every guard)
  "save seed: another seed wanted during the game does not make another seed's save this seed's": {
    fake: true, run: async (game, assert) => {
      const theirs = { seedOf: { seed: "770|" + st }, gifts: { seed: "770|" + st, v: [child] } };
      rowsOpen(game);   // (the row changed in the game, as on a Longshot that locks none)
      await start(game, () => game.seedStorage("save", theirs, { slot: 0 }));
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      game.setSetting("seed", 4242);   // (another seed wanted: the seed in force waits to be replaced)
      await game.frames(240);
      assert.deepEqual(game.logs.map(l => l.text).filter(t => t.startsWith("save seed: the hold is let go (the save is this seed's)")), [], "the save is still another seed's");
      assert.equal(game.paused, true, "and still held");
      assert.deepEqual(game.storedData("save"), theirs, "nothing of it is written over");
      assert.deepEqual(game.grants, []);
    },
  },
  // (the save guard's hold and the mod's own, both in force: one pause, one owner, src/playhold.ts. Before, Start let
  //  the save guard's go and the mod's own stayed, so the game's menu could not open.)
  "save seed: with another hold of the mod's in force too (a Longshot too old), Start still lets go for the game's menu": {
    fake: true, run: async (game, assert) => {
      await start(game, () => { game.setVersion({ longshot: "v4.3.0" }); game.setSetting("saveFolderTest", "none"); game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 }); });
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      assert.ok(game.logs.some(l => l.text.startsWith("told the player: This Longshot")), "the mod's own hold");
      assert.equal(told(game).length, 1, "and the save guard's");
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(3);
      assert.equal(game.paused, false, "let go: the game's own menu can open");
      game.input.setPad({ buttons: { plus: false } });
      assert.deepEqual(game.grants, [], "nothing is given meanwhile");
      await game.waitFor(() => game.paused, 600);
      assert.equal(game.paused, true, "no menu, no load: held again");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: Start lets the hold go for the game's menu, and it is taken again when none opens": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 }));
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(3);
      assert.equal(game.paused, false, "let go: the game's own menu can open");
      game.input.setPad({ buttons: { plus: false } });
      assert.deepEqual(game.grants, [], "nothing is given meanwhile");
      await game.waitFor(() => game.paused, 600);
      assert.equal(game.paused, true, "no menu, no load: held again");
      assert.deepEqual(game.grants, []);
      assert.deepEqual(game.faults, []);
    },
  },
  // (three seconds of play in a save of another seed at each press, as often as the player likes: nothing of this seed in them)
  "save seed: another seed's save is written nothing from its first frame on, and held once its picture is there (bug 987)": {
    fake: true, run: async (game, assert) => {
      const theirs = { seedOf: { seed: "770|" + st }, gifts: { seed: "770|" + st, v: [child] } };
      await start(game, () => {
        game.setFlag("IsGet.Item_Hookshot", 1, { kind: "bool" }); game.setFlag(":RaceWon", 0, { kind: "bool" });
        game.seedStorage("save", theirs, { slot: 0 }); game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 1 });
      });
      game.setFlag(":RaceWon", 0, { kind: "bool" });
      game.setState({ mode: "loading", loading: true });
      await game.frames(30);
      game.loadSlot(0);   // (Longshot tells it in the load, before the map is there)
      game.setState({ mode: "loading", loading: true });
      await game.frames(5);
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      let n = 0;
      for (; n < 600 && !game.paused; n++) {
        if (n % 20 === 0) game.takeItem(item, 1, "event");
        await game.frames(1);
        assert.deepEqual([game.grants, markers(game), game.flag(":RaceWon")], [[], [0, 0], 0], `frame ${n}`);
      }
      assert.deepEqual(game.storedData("save"), theirs, "what the mod keeps with that save is as it was");
      assert.ok(n * 17 >= SETTLE_MS - 50 && n <= HELD_BY, `held after ${n} frames`);
      assert.deepEqual(game.grants, []);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: out of the held save by the game's menu, each way, with no press more than the menu asks (bug 995)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game, () => { game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 }); game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 1 }); });
      for (const way of ["title", "slot", "new game", "death"]) {
        game.loadSlot(0);
        game.enterMap("SacredForestMeadow_Child", { age: "child" });
        await game.waitFor(() => game.paused, 600);
        const free = async (frames: number, where: string): Promise<void> => {
          for (let k = 0; k < frames; k++) { await game.frames(1); assert.equal(game.paused, false, `${way}: ${where}, frame ${k}`); }
        };
        game.input.setPad({ buttons: { plus: true } });
        await game.frames(3);
        game.input.setPad({ buttons: { plus: false } });
        await free(20, "let go");
        game.setGamePaused(true);
        await free(15, "the menu opens");
        game.setState({ mode: "paused" });
        await free(300, "in the menu");
        game.setGamePaused(false);
        await free(120, "chosen: it closes and the picture goes black");
        game.setState({ mode: "loading", loading: true });
        await free(60, "loading");
        if (way === "title") {
          game.setState({ mode: "title", loading: false }); await free(120, "the title");
          game.setState({ mode: "movie" }); await free(300, "its film");
          game.toTitle(); await free(60, "the title, told");
        } else if (way === "slot") {
          game.loadSlot(1); game.enterMap("SacredForestMeadow_Child", { age: "child" }); await free(HELD_BY + 30, "this seed's save");
        } else if (way === "new game") {
          game.toTitle(); await free(5, "between"); game.enterMap("SacredForestMeadow_Child", { age: "child" }); await free(HELD_BY + 30, "a new game");
        } else {
          game.loadSlot(0); game.enterMap("SacredForestMeadow_Child", { age: "child" });
          await game.waitFor(() => game.paused, 600);
          assert.equal(game.paused, true, "Continue leads back into the same save: held");
        }
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a Game Over left for the title, its pause told as up from then on: another seed's save loaded next is held all the same": {
    fake: true, run: async (game, assert) => {
      await start(game, () => { game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 }); game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 1 }); });
      game.loadSlot(1);
      await game.frames(30);
      const said = told(game).length;
      game.setGamePaused(true).setState({ mode: "paused" });
      await game.frames(60);
      game.toTitle();   // (Longshot goes on telling the game's pause here: its state.rs, "its pause stays set")
      await game.frames(60);
      game.loadSlot(0);
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      await game.waitFor(() => game.paused, 600).catch(() => undefined);
      assert.equal(game.paused, true, "held");
      assert.equal(told(game).length, said + 1);
      assert.deepEqual(game.faults, []);
    },
  },
  // (seen in the game, 2026-12-25: the card lay over the names of the menu's pages, it stood over the title's film, and the
  //  same sentence stood beside it as a notice)
  "save seed: the card is gone while the game's menu is open and once the game is on its way out, and back when play is held again": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 }));
      const card = (): boolean => game.ui.text().includes(SAVE_SEED_LEAVE);
      const never = async (frames: number, where: string): Promise<void> => { for (let k = 0; k < frames; k++) { await game.frames(1); assert.equal(card(), false, `${where}, frame ${k}`); } };
      const menu = async (): Promise<void> => {
        game.input.setPad({ buttons: { plus: true } });
        await game.frames(3);
        game.input.setPad({ buttons: { plus: false } });
        assert.ok(card(), "it stays through the let-go: it says to press twice");
        game.setGamePaused(true);
        await game.frames(2);
        await never(10, "the menu opens");
        game.setState({ mode: "paused" });
        await never(200, "in the menu");
        game.setGamePaused(false);
      };
      await game.waitFor(() => game.paused, 600);
      assert.ok(card(), "held: the card");
      await menu();
      game.setState({ mode: "play" });
      await game.waitFor(() => game.paused, 600);
      await game.frames(2);
      assert.ok(card(), "the menu closed and play held again: back");
      await menu();
      await never(60, "'Title Screen' chosen");
      game.setState({ mode: "loading", loading: true }); await never(60, "loading");
      game.setState({ mode: "title", loading: false }); await never(60, "the title, the save not yet told gone");
      game.setState({ mode: "movie" }); await never(60, "its film");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: the line stands once, on the card or, where the card cannot be shown, in the notice every 15 s": (_game, assert) => {
    for (const shown of [true, false, "throws"] as const) {
      const g = { t: 0, said: [] as [boolean, boolean][] };
      const guard = new SaveGuard({
        state: () => ({ mode: "play", loading: false }), identity: () => ID, other: () => ({ seed: "770|" + st }), unknown: () => false,
        pause: () => ({ release: () => {} }), gameMenu: () => false, say: (_w: string, first: boolean, carded: boolean) => { g.said.push([first, carded]); },
        card: () => { if (shown === "throws") throw new Error("no HUD now"); return shown; }, now: () => g.t, log: () => {},
      });
      for (let k = 0; k < 40; k++) { g.t += 1000; guard.step(); }
      assert.deepEqual(g.said, shown === true ? [[true, true]] : [[true, false], [false, false], [false, false]], `the card ${shown}`);
    }
  },
  "save seed: in the game the notice is not beside the card": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 }));
      await game.waitFor(() => game.paused, 600);
      await game.frames(5);
      const times = game.ui.text().split(SAVE_SEED_WORDS.other).length - 1;
      assert.equal(times, 1, "the line on screen, once");
      assert.ok(!notices(game).includes(SAVE_SEED_WORDS.other), "not as a notice: " + notices(game));
      assert.equal(told(game).length, 1, "the log has it as told");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: in all of the let-go for the menu nothing is given to another seed's save, marked in it or kept with it (bug 985)": {
    fake: true, run: async (game, assert) => {
      const theirs = { seedOf: { seed: "770|" + st }, gifts: { seed: "770|" + st, v: [child] }, adultStart: { seed: "770|" + st, v: 2 } };
      await start(game, () => {
        game.setFlag("IsGet.Item_Hookshot", 1, { kind: "bool" }); game.setFlag(":RaceWon", 0, { kind: "bool" });
        game.seedStorage("save", theirs, { slot: 0 });
      });
      await game.waitFor(() => game.paused, 600);
      for (let k = 0; k < 4; k++) {
        const rules = Object.keys(game.rewards).length;
        game.input.setPad({ buttons: { plus: true } });
        await game.frames(3);
        game.input.setPad({ buttons: { plus: false } });
        assert.equal(game.paused, false, "let go");
        game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
        game.takeItem(item, 1, "event");
        if (k === 1) game.enterMap("Market_Child_Field", { age: "child" });
        if (k === 2) game.enterMap("Market_Adult_Field", { age: "adult" });
        for (let n = 0; n < 170; n++) {
          await game.frames(1);
          assert.deepEqual([game.grants, markers(game), game.flag(":RaceWon"), Object.keys(game.rewards).length], [[], [0, 0], 0, rules], `press ${k}, frame ${n}`);
        }
        await game.waitFor(() => game.paused, 600);
        assert.equal(game.paused, true, "held again");
      }
      assert.deepEqual(game.storedData("save"), theirs, "what the mod keeps with that save is as it was");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: each line of the card stands whole on one line of it, on any screen": (_game, assert) => {
    // (Longshot draws the interface on 1920 x 1080 and makes the whole of it smaller, by the width on a narrower picture:
    //  what fits here fits on every screen. titlepanel.tsx Card: 852 wide inside, the first line at 27, the next at 22)
    for (const [text, fontSize] of [[SAVE_SEED_WORDS.other, 27], [SAVE_SEED_LEAVE, 22]] as const)
      assert.ok(measure(text, { fontSize }).width <= 852, `${text}: ${measure(text, { fontSize }).width}`);
  },
  "save seed: this seed's save made by an older build of the mod (another build version in its mark and records) is played, nothing said": {
    fake: true, run: async (game, assert) => {
      const older = `${seed}|0.0.1-${seedPart(st)}`;
      assert.notEqual(older, `${seed}|${st}`, "another stamp");
      await start(game, () => game.seedStorage("save", { seedOf: { seed: older }, gifts: { seed: older, v: [child] }, pedestal: { seed: older, v: true } }, { slot: 0 }));
      await game.frames(30);
      assert.equal(game.paused, false, "a mod update does not make it another seed");
      assert.deepEqual(told(game), []);
      assert.deepEqual(markers(game), [1, 0], "its lesson is done");
      await trip(game);
      assert.deepEqual(pedestalGrants(game), [], "and its pedestal is not given again");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: the seed made again by another build of the mod, the same number and settings: its saves are played": {
    fake: true, run: async (game, assert) => {
      // (the plan in force carries another build's stamp; the save was marked under this build's)
      await start(game, () => game.seedStorage("save", { seedOf: { seed: ID }, gifts: { seed: ID, v: [child] } }, { slot: 0 }), `9.9.9-${seedPart(st)}`);
      await game.frames(30);
      assert.equal(game.paused, false);
      assert.deepEqual(told(game), []);
      assert.deepEqual(markers(game), [1, 0]);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: another Longshot does not make this seed's save another seed's": {
    fake: true, run: async (game, assert) => {
      game.setVersion({ longshot: "nightly-1999-0123abcd" });
      game.setSetting("saveFolderTest", "none");
      await start(game, () => game.seedStorage("save", { seedOf: { seed: ID }, gifts: { seed: ID, v: [child] } }, { slot: 0 }));
      await game.frames(30);
      assert.equal(game.paused, false);
      assert.deepEqual(told(game), []);
      assert.deepEqual(markers(game), [1, 0]);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a copy of a slot, and the slot the game moves a save to, keep their seed: this seed's played, another's held": {
    fake: true, run: async (game, assert) => {
      await start(game, () => {
        game.seedStorage("save", { seedOf: { seed: ID }, gifts: { seed: ID, v: [child] } }, { slot: 0 });
        game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 1 });
      });
      game.copySlot(0, 4);
      game.copySlot(1, 5);
      game.loadSlot(4);
      await game.frames(30);
      assert.equal(game.paused, false, "a copy of this seed's save");
      assert.deepEqual(markers(game), [1, 0]);
      game.saveGame(7);   // (the game saves this playthrough into another slot: an autosave's own slot)
      await game.frames(5);
      game.loadSlot(7);
      await game.frames(30);
      assert.equal(game.paused, false, "the slot the game saved it into");
      assert.deepEqual(markers(game), [1, 0]);
      assert.deepEqual(told(game), [], "nothing said for any of them");
      game.loadSlot(5);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "a copy of another seed's save is that seed's");
      game.loadSlot(0);
      await game.frames(30);
      assert.equal(game.paused, false);
      assert.deepEqual(game.faults, []);
    },
  },
  "save notes: a save whose notes Longshot refuses is held and said, as another seed's save is (bug 693)": {
    fake: true, run: async (game, assert) => {
      // (its notes are of a newer version of the mod: every call for them throws NewerDataError until another save is loaded)
      const theirs = { seedOf: { seed: ID }, gifts: { seed: ID, v: [child] } };
      await start(game, () => {
        game.seedStorage("save", theirs, { slot: 0, modVersion: "9.0.0" });
        game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 1 });
      });
      assert.ok(game.logs.some(l => /^seed rules: .*taken out/.test(l.text)), "the seed's reward rules are out from the load on, before the hold: they give by themselves");
      await game.frames(HELD_BY + 60);
      assert.equal(game.paused, true, "play on it would be recorded nowhere: held");
      const said = () => game.logs.map(l => l.text).filter(t => t.startsWith("told the player:") && /notes/.test(t));
      assert.equal(said().length, 1, said().join(" | "));
      assert.match(game.ui.text(), /Press Start twice to open the pause menu and leave this save\./, "the card, with the way out");
      assert.deepEqual(game.grants, [], "nothing is given into it");
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(3);
      assert.equal(game.paused, false, "Start lets the hold go for the game's menu");
      game.input.setPad({ buttons: { plus: false } });
      await game.frames(220);
      assert.equal(game.paused, true, "and it is taken again");
      game.loadSlot(1);
      await game.frames(150);
      assert.equal(game.paused, false, "the seed's own save is played");
      assert.ok(!/open the pause menu/.test(game.ui.text()), "and the card is gone");
      assert.equal(startGiven(game), 1);
      assert.equal(said().length, 1);
      assert.deepEqual(game.storedData("save", 0), theirs, "the refused notes are as they were");
      // (every listener of save.loaded reads the save's records: one that lets the refusal through is a fault here, and
      //  three in a minute stop the mod. So saveseed.ts, should it come to read them at a load, must catch it)
      for (const slot of [0, 1, 0]) { game.loadSlot(slot); await game.frames(5); }
      assert.deepEqual(game.faults, [], "no part of the mod faults on refused notes, at a load or after");
    },
  },
  "save notes: only a refusal that lasts holds: no failed frame, no other failure, and no longer than it lasts (bug 693)": (_game, assert) => {
    // (an own property: the prototype's `name` is frozen here, and an assignment to it throws)
    const named = (name: string) => () => Object.defineProperty(new Error("a test's"), "name", { value: name });
    const refusal = named("NewerDataError");
    assert.equal(refusal().name, "NewerDataError");
    const g = { st: { mode: "play", loading: false }, fails: null as (() => Error) | null, t: 0, held: 0, said: [] as string[], card: null as readonly string[] | null };
    const guard = new SaveGuard({
      state: () => g.st, identity: () => ID, other: () => { if (g.fails) throw g.fails(); return null; }, unknown: () => false,
      pause: () => { g.held++; return { release: () => { g.held--; } }; }, gameMenu: () => false,
      say: (w) => { g.said.push(w); }, card: (lines) => { g.card = lines; }, now: () => g.t, log: () => {},
    });
    const run = (frames: number, ms = 16) => { for (let k = 0; k < frames; k++) { g.t += ms; guard.step(); } };
    const quiet = (why: string) => { assert.equal(g.held, 0, why); assert.deepEqual(g.said, [], why); assert.equal(g.card, null, why); };
    run(5);
    g.fails = refusal; run(1); g.fails = null; run(200);
    quiet("one failed frame");
    for (let k = 0; k < 20; k++) { g.fails = refusal; run(20); g.fails = null; run(1); }
    quiet("failures with a good frame between: counted afresh each time");
    g.fails = refusal; run(3, 2000);
    quiet("three frames, however slow");
    g.fails = null; run(1);
    g.fails = named("NotAvailableError"); run(500);
    quiet("another failure is no refusal");
    g.fails = refusal; g.st = { mode: "loading", loading: true }; run(200);
    quiet("not while a map loads");
    g.st = { mode: "play", loading: false }; run(1);
    assert.equal(g.held, 1, "a refusal that lasts: held in play");
    assert.equal(g.said.length, 1);
    assert.deepEqual(g.card, [g.said[0]!, SAVE_SEED_LEAVE]);
    g.fails = () => new Error("something else"); run(5);
    assert.equal(g.held, 1, "one other failure does not let it go");
    g.fails = refusal; run(Math.ceil(SAY_EVERY / 16) + 5);
    assert.equal(g.said.length, 2, "said again, as the other held saves are");
    guard.loaded();
    assert.equal(g.held, 0, "another load: over");
    assert.equal(g.card, null);
    run(5);
    assert.equal(g.held, 0, "and judged afresh");
    g.fails = null; run(200);
    assert.equal(g.held, 0);
    assert.equal(g.said.length, 2);
    // (the notes readable again without a load told, as on the title: let go)
    g.fails = refusal; run(200);
    assert.equal(g.held, 1);
    g.fails = null; run(1);
    assert.equal(g.held, 0);
    assert.equal(g.card, null);
  },
  "save seed: a mark that cannot be read is in doubt: said once, played, named again": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: 770 }, gifts: [child] }, { slot: 0 }));
      await game.frames(30);
      assert.equal(game.paused, false);
      assert.equal(told(game).length, 1);
      assert.match(told(game)[0]!, /does not say which seed/);
      assert.equal((game.storedData("save")!.seedOf as unknown as Mark).seed, ID);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a save taken with no mark under another seed is in doubt under this one: said once, not held, its taken records back": {
    fake: true, run: async (game, assert) => {
      // (seed 771's save from before saves named a seed, continued under seed 770 and saved there: taken as 770's, the
      //  mark and the records saying they were taken, not made, under it. Back on 771 it must not be blocked for good)
      const other = "770|" + st;
      await start(game, () => game.seedStorage("save", { seedOf: { seed: other, id: "WW1-770-0AAAA", adopted: true }, gifts: { seed: other, v: [child], old: true } }, { slot: 0 }));
      await game.frames(30);
      assert.equal(game.paused, false, "not held: whose it was is not known");
      assert.equal(told(game).length, 1, told(game).join(" | "));
      assert.match(told(game)[0]!, /does not say which seed/);
      assert.deepEqual(markers(game), [1, 0], "the records that named no seed when they were taken come along");
      const mark = game.storedData("save")!.seedOf as unknown as Mark & { adopted?: boolean };
      assert.equal(mark.seed, ID);
      assert.equal(mark.adopted, true, "still a taken save: in doubt under any other seed too");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: a save taken with no mark under a seed of another placement is that seed's: held, its records left (bug 694)": {
    fake: true, run: async (game, assert) => {
      // (saves name their seed since placement 81: one only taken under a seed of 81 can be no seed's of a later placement)
      const now = seedIdentity(5, `0.1.0-p${NEW_PLACEMENT}-16d5a590`), old = seedIdentity(5, `0.1.0-p${NEW_PLACEMENT - 1}-16d5a590`);
      assert.equal(ownerOf({ seed: old, adopted: true }, now), "other", "taken under another placement: that seed's");
      assert.equal(ownerOf({ seed: "5|0.0.9-p81-16d5a590", adopted: true }, "5|p82-16d5a590"), "other", "the build's version in the mark is no matter");
      assert.equal(ownerOf({ seed: seedIdentity(6, `0.1.0-p${NEW_PLACEMENT}-16d5a590`), adopted: true }, now), "doubt", "of this placement: whose it was is not known, as before");
      assert.equal(ownerOf({ seed: "6|no-placement-named", adopted: true }, now), "doubt", "a mark that names no placement: as before");
      assert.equal(ownerOf(null, now), "none", "a save with no mark: as before");
      const theirs = { seedOf: { seed: `770|p${NEW_PLACEMENT - 1}-16d5a590`, id: "WW1-770-0AAAA", adopted: true }, gifts: { seed: `770|p${NEW_PLACEMENT - 1}-16d5a590`, v: [child], old: true },
        triforceWon: { seed: `770|p${NEW_PLACEMENT - 1}-16d5a590`, v: true, old: true } };
      await start(game, () => {
        game.seedStorage("save", theirs, { slot: 0 });
        game.seedStorage("save", { gifts: [child] }, { slot: 1 });   // (no mark: a test's saves, saves from before the marks)
      });
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "held like another seed's save");
      assert.equal(told(game).length, 1, told(game).join(" | "));
      assert.equal(told(game)[0], TOLD);
      assert.deepEqual(markers(game), [0, 0], "its old gifts are not this seed's");
      assert.deepEqual(game.storedData("save"), theirs, "and nothing of it is written over");
      game.loadSlot(1);
      await game.frames(30);
      assert.equal(game.paused, false, "a save with no mark still loads");
      assert.deepEqual(markers(game), [1, 0]);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: another seed's save, saved into a slot a new game of this seed was given, is still another seed's": {
    fake: true, run: async (game, assert) => {
      const theirs = { seedOf: { seed: "770|" + st, id: "WW1-770-0AAAA" }, gifts: { seed: "770|" + st, v: [child, adult] } };
      await start(game, () => {
        game.seedStorage("save", { seedOf: { seed: ID } }, { slot: 0 });
        game.seedStorage("save", theirs, { slot: 5 });
      });
      game.toTitle();
      await game.frames(5);
      game.enterMap("SacredForestMeadow_Child", { age: "child" });   // (a new game of this seed)
      await game.frames(10);
      game.saveGame(2);   // (given slot 2)
      await game.frames(5);
      game.loadSlot(5);   // (seed 770's save: held)
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      game.input.setPad({ buttons: { plus: true } });   // (Start: let go for the game's menu, from which the game saves)
      await game.frames(3);
      game.input.setPad({ buttons: { plus: false } });
      game.saveGame(2);   // (seed 770's save written into slot 2)
      await game.frames(240);
      assert.equal(game.paused, true, "held again: saving it into that slot does not make it this seed's");
      game.loadSlot(2);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "slot 2 holds seed 770's save now: held, whatever was noted of that slot");
      assert.deepEqual(markers(game), [0, 0]);
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: the card says how to leave the save; Start lets the hold go for the game's menu, Select does not": {
    fake: true, run: async (game, assert) => {
      await start(game, () => game.seedStorage("save", { seedOf: { seed: "770|" + st, id: "WW1-770-0AAAA" } }, { slot: 0 }));
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      assert.match(game.ui.text(), /load another save\.\s*Press Start twice to open the pause menu and leave this save\./, "the owner's line of 2026-12-25 07:51, after the approved one");
      // (Select as Start. Their keys, Tab for Plus by default, reach pad.state() in the game ("keyboard and mouse
      //  included, as the game sees them"); the fake game gives keys to the mod's own actions only, so a key press is
      //  for the run in the game)
      // (Select let the hold go too until 2026-12-23: the let-go is the one way play runs under a hold, so it is Start
      //  alone, the button the pause menu opens with)
      game.input.setPad({ buttons: { minus: true } });
      await game.frames(3);
      game.input.setPad({ buttons: { minus: false } });
      assert.equal(game.paused, true, "Select lets nothing go");
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(3);
      assert.equal(game.paused, false, "the hold is let go for the game's menu");
      assert.deepEqual(game.faults, []);
    },
  },
  "save seed: what the identity's hash is made of is pinned beside the placement version": (_game, assert) => {
    // The identity that blocks a save is the number, the placement version and a hash of every seed setting's key and
    // value and of the "gifts out" list (fixed.ts settingsStamp). A mod update that adds, drops or renames a setting
    // key, changes a default the menu does not show, or changes that list gives every seed another identity: every
    // save of an older build is then blocked, with no way round. If this fails, that is what the change does: bump
    // NEW_PLACEMENT with it knowingly (old seeds are made again and their saves end), or undo it. Then pin the new value.
    const made = cutSettings(NEW_PLACEMENT, false);
    const pin = `p${NEW_PLACEMENT} keys ${fnv1a(Object.keys(made).sort().join(","))} of ${Object.keys(made).length} gifts-out ${fnv1a(Object.keys(GIFTS_OUT).sort().join(","))} of ${Object.keys(GIFTS_OUT).length}`;
    assert.equal(pin, PINNED, pin);
    assert.equal(seedPart(settingsStamp(made)), PINNED_DEFAULT_SEED_PART, seedPart(settingsStamp(made)));
  },
} satisfies Tests;
