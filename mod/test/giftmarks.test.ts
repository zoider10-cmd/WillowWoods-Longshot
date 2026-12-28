// Bug 684: a save whose own flags are newer than our notes (storage.save). Longshot takes the mods' data for a save at
// the last moment nothing waits to be written, up to 10 s back: a save in that time has the gift's scene played and no
// tick of ours. In the fake game a load puts the flags back to the slot's save, so a flag set right after one is what the
// save has and our notes lack; or, put out again a moment later, what the game before left standing.
import type { FakeGame, Tests } from "longshot/testing";
import tables from "../data/tables.json" with { type: "json" };
import { givenFlag, isGift, pageFiles, readChecks } from "../src/checks.ts";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { NEW_PLACEMENT, cutSettings, excludedGifts, savedSettings, settingsStamp } from "../src/fixed.ts";
import { startBools } from "../src/flags.ts";
import { FP } from "../src/fp.ts";
import { PlanBuilder, toParts } from "../src/plan.ts";
import { seedIdentity } from "../src/saveseed.ts";
import { optionsText } from "../src/pipe.ts";
import { lessonId } from "../src/songs.ts";
import { makeSeed } from "../src/port/pipeline/src/seed.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { tablesOf } from "./checks.test.ts";
import { readTestVariants } from "./rules.ts";
import { refWorld as world } from "./worldref.ts";

const seed = 684, bottle = "Item_Bottle";
export const ID = { saria: "00000000000000b1", minuet: "00000000000000b2", darunia: "00000000000000b3", dog: "00000000000000b4", fairy: "00000000000000b5",
  diving: "00000000000000b6", lab: "00000000000000b7", rolling: "00000000000000b8",
  storms: "00000000000000b9", sun: "00000000000000ba", prelude: "00000000000000bb", nocturne: "00000000000000bc", serenade: "00000000000000bd" };
const FLAG = {
  saria: "HavePlayedEvent.Dm_MelodyGet_Saria", minuet: "HavePlayedEvent.Dm_MelodyGet_Forest", darunia: "HavePlayedEvent.Dm_Goron_0030",
  dog: "SubEvent_FindRichard_GetHeartPiece", fairy: "HavePlayedEvent.Dm_FairyFountain_Din",
  diving: "MiniGame_Diving_Cleared", lab: "Npc_Hylia_045_HasDived", rolling: "GoronCity_GetBombBag_fromGoron006",
  storms: "HavePlayedEvent.Dm_MelodyGet_Storm", sun: "HavePlayedEvent.Dm_MelodyGet_Sun_03", prelude: "Market_Adult_GetLightPrelude", serenade: "SageOfWater_GetWaterSerenade", nocturne: "HavePlayedEvent.Dm_MelodyGet_Shadow",
};
type Key = keyof typeof ID;
const KEY = "Item_Dungeon_SmallKey_ForestTemple", LESSON_KEY = "Item_Dungeon_SmallKey_FireTemple";
/** The lessons and the fountain with a mark of ours, as every seed with songs (and Magic) shuffled has them. */
const MARKED = [["song_saria", ID.saria], ["song_minuet", ID.minuet], ["song_storms", ID.storms], ["song_sun", ID.sun], ["song_prelude", ID.prelude],
  ["song_nocturne", ID.nocturne], ["song_serenade", ID.serenade], ["fairy_din", ID.fairy]] as [string, string][];
const SETTLED = 300;   // (frames: past the wait after a load)

/** `own`: the slots were begun under this seed, as a new game is (else a save that names no seed is loaded). `marks`: the
 *  lessons have marks of ours (a real plan's have them with the logic too: main.ts, songPlan). */
export async function start(game: FakeGame, noLogic = true, own = true, ring?: readonly [string, number], chest?: string, row = "", marks = noLogic) {
  const st = settingsStamp(cutSettings(NEW_PLACEMENT, noLogic));
  const b = new PlanBuilder(seed, st, "Gift marks");
  b.nl = noLogic;
  b.fp = FP;
  b.pl = NEW_PLACEMENT;
  b.tf = [5, 10];
  b.dk = { n: [...(ring ? [["00000000000000c4", "Item_Dungeon_SmallKey_" + ring[0], "g", ID.dog] as const] : []), ["00000000000000c6", KEY, "g", ID.diving], ["00000000000000c7", LESSON_KEY, "g", ID.serenade]], r: ring ? [ring] : [] };
  if (chest) b.chest("Banc/TestMapA/TestMapA_Child_Dynamic.bcett.byml.zs", chest, "Item_TestOne", "Item_TestOne");
  if (marks) b.lessonMarks = { ids: MARKED, routes: [] };
  game.setSetting("seed", seed);
  if (noLogic) game.setSetting("noLogic", true);
  game.setSetting("trust", true);
  toParts(b.build()).forEach((part, index) => game.setSetting("plan" + index, part));
  const files = { "checks.txt": [
    `Meadow|Saria's lesson: Saria's Song|SacredForestMeadow|C|0 0 0|-|${ID.saria}|${bottle}`,
    `Meadow|Sheik, the meadow: the Minuet of Forest|SacredForestMeadow|A|1 0 0|-|${ID.minuet}|${bottle}`,
    `Goron City|Darunia's gift|GoronCity|C|0 0 0|-|${ID.darunia}|Item_TriforcePiece`,
    `Market|The dog lady|Market|C|0 0 0|-|${ID.dog}|TBox_Rupee_Red`,
    `Zora's Domain|The Zoras' diving game|ZoraDomain|C|0 0 0|-|${ID.diving}|Item_Dungeon_SmallKey`,
    `Lake|The Lake Hylia lab's diving game|HyruleField|C|0 0 0|-|${ID.lab}|Item_GlassTruth`,
    `Goron City|The rolling Goron|GoronCity|C|0 0 0|-|${ID.rolling}|Item_Gauntlet_Silver`,
    `Trail|The Great Fairy of Death Mountain Trail|DeathMountainTrail|CA|0 0 0|-|${ID.fairy}|${bottle}`,
    `Kakariko|The windmill man: the Song of Storms|KakarikoVillage|A|0 0 0|-|${ID.storms}|${bottle}`,
    `Graveyard|The royal tomb: the Sun's Song|Graveyard|C|0 0 0|-|${ID.sun}|${bottle}`,
    `Market|Sheik, the Temple of Time: the Prelude of Light|Market|A|0 0 0|-|${ID.prelude}|Item_TriforcePiece`,
    `Kakariko|Sheik, Kakariko: the Nocturne of Shadow|KakarikoVillage|A|9 0 0|-|${ID.nocturne}|${bottle}`,
    `Ice Cavern|Sheik, the Ice Cavern: the Serenade of Water|IceCavern|A|0 0 0|-|${ID.serenade}|Item_Dungeon_SmallKey`,
    row,
  ].join("\n"), "rando_stamp.txt": "progressive 1\n" };
  game.seedStorage("profile", { [PAGE_KEY]: { seed, st, fp: FP, files } });
  if (own) for (const slot of [0, 1]) game.seedStorage("save", { seedOf: { seed: seedIdentity(seed, st) } }, { slot });
  for (const flag of [...MARKED.map(([key]) => ":" + lessonId(key)), ...Object.values(FLAG)]) game.setFlag(flag, 0, { kind: "bool" });
  await game.start();
  game.setFlag("DungeonInfo.ForestTemple.SmallKeyNum", 0, { kind: "int" });
  game.enterMap("SacredForestMeadow_Child", { age: "child" });
  game.loadSlot(0);
  await game.waitFor(() => game.logs.some(l => l.text.includes("matched stored page")), 600);
  await game.frames(SETTLED);
  return {
    set: (key: Key, on: 0 | 1) => game.setFlag(FLAG[key], on, { kind: "bool" }),
    marks: () => [game.flag(":Lessonsaria"), game.flag(":Lessonminuet")],
    /** The lessons and fountains whose mark is on. */
    marksOn: () => MARKED.filter(([key]) => game.flag(":" + lessonId(key)) === 1).map(([, id]) => id),
    /** The gifts the save's notes have, as a save now would keep them. */
    notes: (slot: number) => {
      game.saveGame(slot);
      const kept = game.storedData("save", slot)?.gifts as { seed: string; v: string[] } | undefined;
      return kept ? { seed: kept.seed === seedIdentity(seed, st), v: [...kept.v].sort() } : null;
    },
    pieces: () => game.logs.filter(l => /^triforce: Triforce Piece \d+ of/.test(l.text)).map(l => l.text.replace(/^triforce: Triforce Piece (\d+) of.*$/, "$1")),
  };
}

export default {
  "Gift marks: a save newer than our notes has its gifts ticked again, the Piece counted once, and nothing given": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false);
      game.saveGame(0);
      game.reload();
      g.set("darunia", 1); g.set("dog", 1);
      const given = game.grants.length;
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.darunia, ID.dog] });
      assert.equal(g.pieces().at(-1), "1", "the Piece counts");
      // the same save again, its notes whole now (notes() saved): nothing more
      for (let i = 0; i < 2; i++) { game.reload(); await game.frames(SETTLED); }
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.darunia, ID.dog] });
      assert.ok(!g.pieces().includes("2"), "the Piece counts once: " + g.pieces().join(","));
      assert.equal(game.grants.length, given, "nothing given");
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: a death in the escape after Ganondorf, which empties the notes, gives no gift's dungeon key again": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false);
      game.saveGame(0);
      game.reload();
      g.set("diving", 1);
      await game.frames(SETTLED);
      const keys = () => game.grants.filter((x) => x.item === KEY).length;
      assert.equal(keys(), 1, "a load whose notes lack the gift: its key, by its own key once");
      game.saveGame(0); await game.frames(10);
      game.reload(); g.set("diving", 1); await game.frames(SETTLED * 2);
      assert.equal(keys(), 1, "saved: the load after it asks for none");
      for (const map of ["CrumblingGanonCastle", "FinalBattleField"]) {
        game.setState({ mode: "loading" }); await game.frames(20);
        game.setState({ mode: "title", map: null }); await game.frames(11);
        g.set("diving", 1);
        game.enterMap(map, { age: "adult" }).setState({ mode: "play" });
        await game.frames(SETTLED * 2);
        assert.equal(keys(), 1, `${map}: none asked for again`);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: a lesson whose own flag is set past its hand-over is ticked again, its Piece counted and its mark on; the others stay as they are (950)": {
    // (the Prelude and the Serenade: their flows set the flag, after the item. Of the others only the played scene's flag
    //  tells, and when the game sets that is not known; the windmill man and the Sun's stones give again besides)
    fake: true, run: async (game, assert) => {
      const g = await start(game, false, true, undefined, undefined, "", true);
      game.saveGame(0);
      game.reload();
      const given = game.grants.length;
      for (const key of ["prelude", "dog", "saria", "minuet", "nocturne", "storms", "sun"] as const) g.set(key, 1);
      await game.frames(SETTLED);
      const ids = [ID.dog, ID.prelude].sort();
      assert.deepEqual(g.notes(0), { seed: true, v: ids });
      assert.deepEqual(g.marksOn(), [ID.prelude]);
      assert.equal(g.pieces().at(-1), "1", "the Prelude's Piece counts");
      assert.equal(game.grants.length, given, "nothing given");
      // the same save again, its notes whole now: nothing more
      game.reload();
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(0), { seed: true, v: ids });
      assert.ok(!g.pieces().includes("2"), "the Piece counts once: " + g.pieces().join(","));
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: in No Logic a lesson whose scene was played stays offered, and any other gift is ticked": {
    // (the game's program sets the scene's flag, and whether before or after the hand-over is not known)
    fake: true, run: async (game, assert) => {
      const g = await start(game);
      game.saveGame(0);
      game.reload();
      g.set("saria", 1); g.set("dog", 1); g.set("darunia", 1);
      await game.frames(SETTLED);
      assert.deepEqual(g.marks(), [0, 0]);
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.darunia, ID.dog] });
      assert.deepEqual(game.faults, []);
    },
  },
  // (told as a scene, with a gap in it; or not told, and the wait goes on through it)
  ...Object.fromEntries([true, false].map((movie) => [`Gift marks: a lesson begun in the seconds after a load is ticked by its item alone, once, whenever its flag is set${movie ? "" : ", its scene not told"} (950)`, {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false, true, undefined, undefined, "", true);
      const keys = () => game.grants.filter((x) => x.item === LESSON_KEY).map((x) => x.key);
      const again = () => game.logs.filter((l) => l.text.startsWith("checks: ticked again")).length;
      const flags = (on: 0 | 1) => { for (const flag of ["HavePlayedEvent.Dm_MelodyGet_Water", FLAG.serenade]) game.setFlag(flag, on, { kind: "bool" }); };   // (whichever of its two the look reads)
      flags(0);
      game.enterMap("IceCavern", { age: "adult" });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.saveGame(0);
      game.reload();
      await game.frames(60);
      if (movie) game.setState({ mode: "movie" });
      flags(1);   // (at the lesson's start, 1 s after the load)
      await game.frames(5);
      if (movie) game.setState({ mode: "play" });
      await game.frames(295);
      assert.deepEqual([again(), g.marksOn(), keys()], [0, [], []], "no tick before the item");
      game.takeItem("Item_Dungeon_SmallKey", 1, "event");   // (6 s)
      await game.frames(SETTLED);
      assert.deepEqual(keys(), [`keys:${seed}:${ID.serenade}`], "one item");
      assert.deepEqual([again(), g.marksOn()], [0, [ID.serenade]], "one tick, the item's");
      assert.deepEqual(game.faults, []);
    },
  }] as const)) as Tests,
  "Gift marks: a lesson whose item the save never got is not ticked, and one whose dungeon key was given gets no second key (950)": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false, true, undefined, undefined, "", true);
      const keys = () => game.grants.filter((x) => x.item === LESSON_KEY).map((x) => x.key);
      const none = { seed: seedIdentity(seed, settingsStamp(cutSettings(NEW_PLACEMENT, false))), v: [] };
      // taken in play: the tick asks for the key
      game.enterMap("IceCavern", { age: "adult" });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.takeItem("Item_Dungeon_SmallKey", 1, "event");
      await game.frames(10);
      assert.deepEqual(g.marksOn(), [ID.serenade]);
      assert.deepEqual(keys(), [`keys:${seed}:${ID.serenade}`]);
      // its tick lost, the key's own note in the save
      game.saveGame(0);
      const lost = async (got: 0 | 1) => {
        game.loadSlot(1);
        game.seedStorage("save", { ...game.storedData("save", 0), gifts: none }, { slot: 0 });
        game.loadSlot(0);
        g.set("serenade", 1);
        game.setFlag("IsGet.Item_Dungeon_SmallKey", got, { kind: "bool" });
        await game.frames(SETTLED);
      };
      await lost(0);
      assert.deepEqual([g.notes(0)?.v, g.marksOn()], [[], []], "never got: no tick");
      await lost(1);
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.serenade] });
      assert.deepEqual(g.marksOn(), [ID.serenade]);
      assert.deepEqual(keys(), [`keys:${seed}:${ID.serenade}`], "no second key");
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: a dungeon's key is asked for again with its own key, and given once": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false);
      const keys = () => game.grants.filter(x => x.key === `keys:${seed}:${ID.diving}`).map(x => x.item);
      game.saveGame(0);
      game.reload();
      g.set("diving", 1);
      await game.frames(SETTLED);
      assert.deepEqual(keys(), [KEY]);
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.diving] });
      // the same save, its notes lost once more and the key in it: known, and not given again
      const none = { seed: seedIdentity(seed, settingsStamp(cutSettings(NEW_PLACEMENT, false))), v: [] };
      game.loadSlot(1);
      game.seedStorage("save", { ...game.storedData("save", 0), gifts: none }, { slot: 0 });
      game.loadSlot(0);
      g.set("diving", 1);
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.diving] });
      assert.deepEqual(keys(), [KEY]);
      assert.equal(game.logs.filter(l => l.text.includes(`keys: ${ID.diving}: ${KEY}`)).length, 2, "asked twice");
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: a key request that throws stops no other gift's": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false, true, ["FireTemple", 1e9]);
      game.saveGame(0);
      game.reload();
      g.set("dog", 1); g.set("diving", 1);   // (the dog lady's comes first)
      await game.frames(SETTLED);
      assert.deepEqual(game.grants.map(x => x.item), [KEY]);
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.diving, ID.dog].sort() });
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: a save that names no seed is left alone": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false, false);
      g.set("dog", 1); g.set("darunia", 1); g.set("diving", 1);
      game.saveGame(0);
      game.reload();
      const given = game.grants.length;
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(0)?.v ?? [], []);
      assert.equal(game.grants.length, given);
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: an older save still offers the gift, whatever the game before it left in the flags": {
    fake: true, run: async (game, assert) => {
      const g = await start(game);
      game.saveGame(1);   // (the older save: nothing taken)
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.takeItem(bottle, 1, "event");
      g.set("saria", 1); g.set("darunia", 1);
      await game.frames(3);
      assert.deepEqual(g.marks(), [1, 0]);
      game.saveGame(0);
      game.loadSlot(1);
      g.set("saria", 1); g.set("darunia", 1); g.set("dog", 1);
      await game.frames(100);   // (the flags of the game before, for a while after a load)
      assert.deepEqual(g.marks(), [0, 0]);
      g.set("saria", 0); g.set("darunia", 0); g.set("dog", 0);
      await game.frames(SETTLED);
      assert.deepEqual(g.marks(), [0, 0]);
      assert.deepEqual(g.notes(1)?.v ?? [], []);
      // and it is ticked at its own take
      game.takeItem(bottle, 1, "event");
      await game.frames(3);
      assert.deepEqual(g.marks(), [1, 0]);
      assert.deepEqual(g.notes(1), { seed: true, v: [ID.saria] });
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: a flag that goes out between the two looks, a load screen or a scene ticks nothing": {
    fake: true, run: async (game, assert) => {
      const g = await start(game);
      const ticked = () => game.logs.some(l => l.text.startsWith("checks: ticked again"));
      game.saveGame(0);
      game.reload();
      g.set("dog", 1);
      await game.frames(200);   // (past the first look)
      g.set("dog", 0);
      await game.frames(SETTLED);
      assert.equal(ticked(), false);
      // a scene and a load screen start the wait again
      game.reload();
      g.set("dog", 1);
      for (const mode of ["movie", "loading"] as const) {
        await game.frames(170);
        game.setState({ mode });
        await game.frames(5);
        game.setState({ mode: "play" });
        await game.frames(5);
      }
      assert.equal(ticked(), false);
      await game.frames(SETTLED);
      assert.equal(ticked(), true);
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: a Great Fairy's visit, or a scene whose item the save lacks by the game's own name, is no proof": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false);
      game.saveGame(0);
      for (const [lens, v] of [[0, [ID.dog]], [1, [ID.dog, ID.lab]]] as const) {
        game.reload();
        g.set("fairy", 1); g.set("dog", 1); g.set("lab", 1); g.set("saria", 1);
        game.setFlag("IsGet." + bottle, 0, { kind: "bool" });
        game.setFlag("IsGet.Armor_GlassTruth", lens, { kind: "bool" });   // (the seed's name: Item_GlassTruth)
        await game.frames(SETTLED);
        assert.deepEqual(g.notes(0), { seed: true, v });
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: an upgrade is no 'never got' by its own flag: with Progressive items a lower one came": {
    fake: true, run: async (game, assert) => {
      const g = await start(game, false);
      game.saveGame(0);
      game.reload();
      g.set("rolling", 1);
      game.setFlag("IsGet.Armor_Adult_Gauntlet_Silver", 0, { kind: "bool" });
      await game.frames(SETTLED);
      assert.deepEqual(g.notes(0), { seed: true, v: [ID.rolling] });
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: another seed's save is left as it is": {
    fake: true, run: async (game, assert) => {
      const others = { seedOf: { seed: "770|another" }, gifts: { seed: "770|another", v: [ID.minuet] } };
      const g = await start(game);
      game.seedStorage("save", others, { slot: 1 });
      game.loadSlot(1);
      for (const key of ["saria", "darunia", "dog"] as const) g.set(key, 1);
      await game.frames(SETTLED);
      game.saveGame(1);
      const now = game.storedData("save", 1);
      assert.deepEqual({ seedOf: now?.seedOf, gifts: now?.gifts }, others);
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift marks: every gift of the seed maker's has the flag of its own scene, but those listed": (_game, assert) => {
    const named = [...tables.consts.GIFTS, ...tables.consts.SONGS].map((x) => ({ folder: x.f.area, name: x.f.name }));
    assert.deepEqual(named.filter((g) => !givenFlag(g)).map((g) => g.name).sort(),
      ["the Great Fairy of Death Mountain Trail", "the Great Fairy of Zora's Fountain", "the Great Fairy of the Desert Colossus",
        "the frogs of Zora's River", "the man on the roof"].sort());
    const flags = named.map(givenFlag).filter((f) => f !== undefined);
    assert.equal(new Set(flags).size, flags.length, "no two gifts share a flag");
    // a new game starts with none of them set, whatever the settings
    for (const on of [0, 1, 2]) {
      const all = Object.fromEntries(Object.keys(cutSettings()).map((k) => [k, on]));
      const started = startBools({ ...cutSettings(), ...all });
      assert.deepEqual(flags.filter((f) => started[f]), []);
    }
  },
  "Gift marks: a real seed's page has no gift by a name without its flag": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC (tools/make_local.ts): no real seed made");
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      const settings = { ...savedSettings(NEW_PLACEMENT, false, "Y20011041112111110010013111110111111111001021501"), rando_magic: 1 };
      const out = makeSeed(optionsText(settings), world as never, tablesOf(NEW_PLACEMENT), { seed: 684, crlf: false, giftsOut: excludedGifts(settings), placement: NEW_PLACEMENT });
      assert.equal(out.outcome, "made");
      const gifts = readChecks(pageFiles(out.files)).filter((c) => isGift(c) && c.gift);
      for (const kind of [/^A Business Scrub/, /^The Business Scrub in the crater/, /^The Business Scrub with a secret/, /Song of Storms$/, /^The rolling Goron/]) assert.ok(gifts.some((c) => kind.test(c.name)), String(kind));
      assert.deepEqual(gifts.filter((c) => !givenFlag(c) && !/^The Great Fairy /.test(c.name) && !c.pedestal).map((c) => c.name).sort(),
        ["The frogs of Zora's River: the Song of Storms", "The man on the roof"]);
      assert.deepEqual(gifts.filter((c) => givenFlag(c) && /^The Great Fairy /.test(c.name)).map((c) => c.name), []);
      const flags = gifts.map(givenFlag).filter((f) => f !== undefined && f !== "HavePlayedEvent.Dm_MelodyGet_Time");   // (the moat gives two)
      assert.equal(new Set(flags).size, flags.length, "no two gifts share a flag");
    },
  },
} satisfies Tests;
