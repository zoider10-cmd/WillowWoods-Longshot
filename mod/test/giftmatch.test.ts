// Which gift a grant ticks when two gifts share one spot (bughunt-which-check.md finding 3, bughunt-item-at-spot.md
// finding 1; the flows read in giftmatch-discriminators.md, the research notes of 2026-12-23). The game's grant names
// no gift: {"item":"Item_Dungeon_SmallKey","count":1,"reason":"event","mod":null,"key":null,"currentSave":true,
// "pendingPlaythroughId":null} is all it says (the shape of every saved log's "kr: grant" line), and the Checks page
// then decides by Link's place. The rows below are a real seed's (their ids, folders, ages and places as checks.txt
// has them, in the page's order); only the items are set, to make two gifts of one spot hold the same one. The tick
// matters beyond the tracker: keyplay.ts grants the named key of the gift that was ticked.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { save } from "longshot/storage";
import { BOSS_KEYS, RINGS, modelGameName, modelSeedItem } from "../src/models.ts";
import { chestFlag, chestGives, giftFor, givesItem, isGift, pageFiles, readChecks, STAGE_TYPE, type Check, type PageFiles } from "../src/checks.ts";
import { excludedGifts, savedSettings } from "../src/fixed.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { optionsText } from "../src/pipe.ts";
import { makeSeed as portMakeSeed } from "../src/port/pipeline/src/seed.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { tablesOf } from "./checks.test.ts";
import { readTestVariants } from "./rules.ts";
import { refWorld as world } from "./worldref.ts";
import { giftTicks, isDone, onGranted, setFiles, tracked } from "../src/checkspage.tsx";

const KEY = "Item_Dungeon_SmallKey";
const row = (area: string, name: string, folder: string, ages: string, at: string, id: string, item = KEY): string =>
  `${area}|${name}|${folder}|${ages}|${at}|-|${id}|${item}`;

const FISH = "-97.6 134.1 489.7", STAGE = "-10.0 83.2 -52.0", BOWL = "-25.1 100.0 9.5", HOUSE = "-26.5 109.9 74.5",
  FROGS = "9.2 101.9 -54.8", ARCH = "69.5 115.0 36.3", COURT = "5.1 126.8 -236.4";
const ID = {
  fishChild: "3d1a64837516e780", fishAdult: "415c4dae2d3990ce", goronChild: "3cadc194d595b9a1", goronAdult: "33437a1475511b01",
  truth: "033f5b9324bf56a8", skull: "0b66198d17d6584c", bowlHeart: "02b982471f5248d1", bowlBag: "10266fe15a73cb2b",
  house10: "30e2387fd5071356", house20: "339bcc54345541e5", house30: "32169a7e099404c3", house40: "3f38f9b9a399e198",
  house50: "4b5a948bcf60849b", frogsSong: "3397f157a95cb934", frogsGame: "2c0f7c71d105e425",
  arch1000: "3b5e6ea69d7d245a", arch1500: "21d0c63ae1970635", impa: "3c5bb811b4cf54df", letter: "3c5bb811b4cf54e0",
};
// (the page's own order: by name inside an area, so the Mask of Truth, the Piece of Heart and Impa come first)
const ROWS = [
  row("Gerudo's Fortress", "Horseback archery: 1000 points", "GerudoFortress", "A", ARCH, ID.arch1000),
  row("Gerudo's Fortress", "Horseback archery: 1500 points", "GerudoFortress", "A", ARCH, ID.arch1500),
  row("Goron City", "The rolling Goron", "GoronCity", "C", "-10.3 109.6 -16.5", ID.goronChild),
  row("Goron City", "The rolling Goron, as an adult", "GoronCity", "A", "5.8 109.9 -12.1", ID.goronAdult),
  row("Hyrule Castle", "Impa's lesson: Zelda's Lullaby", "HyruleCastle", "C", COURT, ID.impa),
  row("Hyrule Castle", "Zelda's letter, in the courtyard", "HyruleCastle", "C", COURT, ID.letter),
  row("Hyrule Field", "The fishing pond, as a child", "HyruleField", "C", FISH, ID.fishChild),
  row("Hyrule Field", "The fishing pond, as an adult", "HyruleField", "A", FISH, ID.fishAdult),
  row("Kakariko Village", "The Skulltula house: 10 tokens", "KakarikoVillage", "CA", HOUSE, ID.house10),
  row("Kakariko Village", "The Skulltula house: 20 tokens", "KakarikoVillage", "CA", HOUSE, ID.house20),
  row("Kakariko Village", "The Skulltula house: 30 tokens", "KakarikoVillage", "CA", HOUSE, ID.house30),
  row("Kakariko Village", "The Skulltula house: 40 tokens", "KakarikoVillage", "CA", HOUSE, ID.house40),
  row("Kakariko Village", "The Skulltula house: 50 tokens", "KakarikoVillage", "CA", HOUSE, ID.house50),
  row("Lost Woods", "The Forest Stage: the Mask of Truth", "LostWood", "C", STAGE, ID.truth),
  row("Lost Woods", "The Forest Stage: the Skull Mask", "LostWood", "C", STAGE, ID.skull),
  row("Market", "Bombchu Bowling: the Piece of Heart", "Market", "C", BOWL, ID.bowlHeart),
  row("Market", "Bombchu Bowling: the bag", "Market", "C", BOWL, ID.bowlBag),
  row("Zora's River", "The frogs of Zora's River: the Song of Storms", "ZoraRiver", "C", FROGS, ID.frogsSong),
  row("Zora's River", "The frogs of Zora's River: their ocarina game", "ZoraRiver", "C", FROGS, ID.frogsGame),
];
// (each of these gifts holds a small key of a dungeon of its own: dungeon_items.txt, what keyplay.ts names the key by)
const FILES = { "checks.txt": ROWS.join("\n") + "\n", "check_after.txt": "", "check_ways.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "",
  "dungeon_items.txt": Object.values(ID).map((id, i) => `${id}|${i % 2 ? "WaterTemple" : "FireTemple"}|${KEY}`).join("\n") + "\n" };

const at = (text: string): { x: number; y: number; z: number } => { const [x, y, z] = text.split(" ").map(Number); return { x, y, z }; };
/** The game's own grant, as items.granted tells it. */
const grant = (item: string): { item: string; count: number; reason: string; mod: string | null; key: string | null; currentSave: boolean;
  pendingPlaythroughId: string | null } => ({ item, count: 1, reason: "event", mod: null, key: null, currentSave: true, pendingPlaythroughId: null });

/** A page of ROWS in a fake game, and what a grant at a place ticks: the id the tick's hooks are told (keyplay.ts's). */
async function page(game: FakeGame): Promise<{ give: (map: string, age: "child" | "adult", place: string, item?: string) => Promise<string | null>; done: (id: string) => boolean }> {
  setFiles(FILES);
  const ticked: string[] = [];
  giftTicks.push((id) => { ticked.push(id); });
  return {
    give: async (map, age, place, item = KEY) => {
      game.enterMap(map, { age });
      game.setPlayer({ position: at(place), rupees: 0, maxRupees: 99 });
      await game.frames(2);
      const before = ticked.length;
      onGranted(grant(item));
      return ticked.length > before ? ticked[ticked.length - 1] : null;
    },
    done: (id) => isDone(tracked.all().find((c) => c.id === id)!),
  };
}

/** giftFor as it was before the same-spot rules (claude/any-spot-1222 b6fc19a, checks.ts 324-361), for "nothing else
 *  changes": the nearest open gift of the item in Link's folder within 60 m, a tie to the list's order; else the only
 *  one left when it is giftOnce. (Its moat part left out: the callers below never ask for it.) */
function giftBefore(list: readonly Check[], done: ReadonlySet<string>, item: string, map: string | null,
                    link: { x: number; y: number; z: number } | null, age?: string | null): Check | null {
  const atAge = age === "child" ? "C" : age === "adult" ? "A" : map?.includes("_Child") ? "C" : map?.includes("_Adult") ? "A" : null;
  const open = list.filter((g) => givesItem(g, item) && !done.has(g.id) &&
    (g.folder !== "SacredForestMeadow" || (g.ages !== "C" && g.ages !== "A") || g.ages === atAge));
  const folder = map ? map.split("_")[0] : null;
  let best: Check | null = null, nearest = Infinity;
  if (folder && link) {
    for (const g of open) {
      if (g.folder !== folder || g.face.length !== 3) continue;
      const spot = map === "KakarikoVillage_Adult_Alternative" && g.name === "Sheik, Kakariko: the Nocturne of Shadow" ? [-51.1, 96.6, 44.29] : g.face;
      const away = Math.hypot(spot[0] - link.x, spot[1] - link.y, spot[2] - link.z);
      if (away <= 60 && away < nearest) { best = g; nearest = away; }
    }
  }
  if (!best && open.length === 1 && open[0].giftOnce) best = open[0];
  return best;
}

// ---- "nothing else changes": the rule as it was at b6fc19a against the rule now, with every reason it may differ ----

/** The gifts as readChecks marked them before each shelf row was counted by itself (b6fc19a, checks.ts 141-144 and
 *  215-222: every row by its id, so all the shelves' items under the one id "-"): a copy of `list` with that giftOnce. */
function onceBefore(files: PageFiles, list: readonly Check[]): Check[] {
  const rows = String(files["checks.txt"] ?? "").split(/\r\n|\r|\n/).map((l) => l.split("|")).filter((p) => p.length > 7 && !p[0].startsWith("#"));
  const items = new Map(rows.map((p) => [p[6], p[7]] as const));
  const counts = new Map<string, number>();
  for (const v of items.values()) counts.set(v, (counts.get(v) ?? 0) + 1);
  const started = new Set(String(files["start_items.txt"] ?? "").split(/\r\n|\r|\n/).map((l) => l.split(/\s+/).filter(Boolean)[0] ?? "#").filter((x) => !x.startsWith("#")));
  const own = new Set(["Obj_Heart_Piece", "Obj_Heart_Container", "Item_Arrow_Fire", "Item_Bottle_Letter"]);
  const upgrade = /^(Item_BombBag_(Small|Medium|Large)|(Item|Weapon)_Range_(Bow|SlingShot)|Item_Quiver_(Medium|Large)|Item_BulletBag_(Medium|Large)|Item_Hookshot|Item_Longshot|Item_Gauntlet_(Goron|Silver|Gold)|Armor_Child_Gauntlet_Goron|Armor_Adult_Gauntlet_(Silver|Gold)|Item_Scale_(Silver|Gold)|Item_Wallet_(Medium|Large)|Item_(Stick|Nut)Bag_(Small|Medium|Large))$/;
  return list.map((c) => {
    const it = items.get(c.id)!;
    const once = counts.get(it) === 1 && !started.has(c.gift!) && !own.has(c.gift!) && !upgrade.test(it);
    const { giftOnce: _now, ...rest } = c;
    return once ? { ...rest, giftOnce: true } : rest;
  });
}

const AGED = /^The (fishing pond|rolling Goron)/;
const ORDERS: readonly (readonly string[])[] = [
  ["bombchu bowling: the bag", "bombchu bowling: the piece of heart"],
  [10, 20, 30, 40, 50].map((n) => `the skulltula house: ${n} tokens`),
  ["the frogs of zora's river: the song of storms", "the frogs of zora's river: their ocarina game"],
  ["horseback archery: 1000 points", "horseback archery: 1500 points"],
  ["zelda's letter, in the courtyard", "impa's lesson: zelda's lullaby"],
];
const STAGE_ROW: Readonly<Record<number, string>> = { 6: "The Forest Stage: the Skull Mask", 7: "The Forest Stage: the Mask of Truth" };
const rankOf = (c: Check): [number, number] | null => {
  for (let g = 0; g < ORDERS.length; g++) { const r = ORDERS[g].indexOf(c.name.toLowerCase()); if (r >= 0) return [g, r]; }
  return null;
};
type Reason = "age" | "order" | "stage" | "the game's own" | "a shelf's copy";

/** Why a grant's answer may differ from the one before: null when for no reason this change has. `was`: the gift
 *  ticked before, as the page before marked it; `onceNow`: whether it is one of a kind as the page marks it now. */
function reason(was: Check | null, now: Check | null, onceNow: boolean, item: string, map: string | null,
                link: { x: number; y: number; z: number } | null, age: string | null, stage: number | null): Reason | null {
  if (!was) return null;   // (nothing ticked before is nothing ticked now: no rule here adds a tick)
  const folder = map ? map.split("_")[0] : null;
  const mapAge = map?.includes("_Child") ? "C" : map?.includes("_Adult") ? "A" : null;
  const atAge = age === "child" ? "C" : age === "adult" ? "A" : mapAge;
  // the pond and the Goron at the other age only: no longer that gift's, near it or from afar
  if (AGED.test(was.name)) { const a = was.folder === "GoronCity" ? mapAge ?? atAge : atAge; if (a && a !== was.ages) return "age"; }
  const a = rankOf(was), b = now ? rankOf(now) : null;
  if (a && b && a[0] === b[0] && b[1] < a[1]) return "order";
  if (now && stage !== null && STAGE_ROW[stage] === now.name && Object.values(STAGE_ROW).includes(was.name)) return "stage";
  const afar = was.folder !== folder || !link || Math.hypot(was.face[0] - link.x, was.face[1] - link.y, was.face[2] - link.z) > 60;
  if (!now && afar && was.giftOnce) {
    if (item === "Item_Bottle_Milk" || (item === "Weapon_Sword_Master" && (folder === null || folder === "SageRoom"))) return "the game's own";
    if (!onceNow) return "a shelf's copy";
  }
  return null;
}

/** Every grant the gifts can be asked about: each gift's item with Link at each gift's place, as a child and an adult
 *  there, with no age told, in another map, in the Sage Room and with no map known; nothing done and each one gift of
 *  a shared spot done; at the Forest Stage with no show registered and with each. The answers that differ, by reason. */
async function compare(game: FakeGame, files: PageFiles): Promise<{ asked: number; by: Record<string, number>; none: string[] }> {
  const now = readChecks(files).filter((c) => isGift(c) && c.gift), before = onceBefore(files, now);
  const onceNow = new Map(now.map((c) => [c.id, c.giftOnce === true]));
  const by: Record<string, number> = {}, none: string[] = [];
  let asked = 0;
  const items = [...new Set(now.map((g) => g.gift!))];
  const dones: ReadonlySet<string>[] = [new Set()];
  for (const g of now) if (rankOf(g) || AGED.test(g.name) || g.name.startsWith("The Forest Stage")) dones.push(new Set([g.id]));
  for (const done of dones) for (const g of now) {
    if (g.face.length !== 3) continue;
    await game.frames(1);   // (the runner's budget: a frame's worth at a time)
    const link = { x: g.face[0], y: g.face[1], z: g.face[2] };
    for (const item of items) for (const [map, age] of [[`${g.folder}_Child`, "child"], [`${g.folder}_Adult`, "adult"], [g.folder, null],
        ["Elsewhere_Child", "child"], ["SageRoom", "adult"], [null, null]] as const) {
      for (const stage of g.folder === "LostWood" ? [null, 6, 7] : [null]) {
        const was = giftBefore(before, done, item, map, map ? link : null, age);
        const got = giftFor(now, done, item, map, map ? link : null, 60, age, false, (flag) => (flag === STAGE_TYPE ? stage : null), () => false);
        asked++;
        if (was?.id === got?.id) continue;
        const why = reason(was, got, !!was && onceNow.get(was.id) === true, item, map, map ? link : null, age, stage);
        if (why) by[why] = (by[why] ?? 0) + 1;
        else none.push(`${item} at ${g.name} (${map}, ${age}, stage ${stage}): ${was?.name ?? "none"} -> ${got?.name ?? "none"}`);
      }
    }
  }
  return { asked, by, none };
}

export default {
  "nothing else changes, made-up pages: every answer that differs from the rule before has one of this change's reasons (age at the pond and the Goron, the game's order, the stage's show, the game's own sword and milk, a shelf's copy), and each reason is seen": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      // every row of a shared spot holding the same item
      const same = await compare(game, FILES);
      log.info(`[measure] the same item everywhere: ${same.asked} asked, ${JSON.stringify(same.by)}, ${same.none.length} for no reason`);
      assert.deepEqual(same.none.slice(0, 5), []);
      assert.deepEqual(Object.keys(same.by).sort(), ["age", "order", "stage"]);
      // each row an item of its own: one of a kind, so ticked from anywhere before and now, but at the other age
      const own = await compare(game, { ...FILES, "checks.txt": ROWS.map((line, i) => line.replace(KEY, `Item_Own_${i}`)).join("\n") });
      log.info(`[measure] each row its own item: ${own.asked} asked, ${JSON.stringify(own.by)}, ${own.none.length} for no reason`);
      assert.deepEqual(own.none.slice(0, 5), []);
      assert.deepEqual(Object.keys(own.by), ["age"]);
      // the seed's only sword and milk at two gifts, and an item two shelves also sell at a third
      const afar = await compare(game, { ...FILES, "dungeon_items.txt": "", "checks.txt": [
        row("Graveyard", "The royal tomb: the Sun's Song", "Graveyard", "CA", "149.5 98.7 2.7", "1014a2481de2b401", "Item_Sword_Master"),
        row("Hyrule Field", "Talon's cucco game", "HyruleField", "C", "-52.4 150.7 199.3", "292e3ed6acacbe46", "Item_Bottle_Milk"),
        row("Market", "Sheik, the Temple of Time: the Prelude of Light", "Market", "A", "134.0 106.4 -34.0", "228e7b7a60ba3399", "Item_Bottle_Fairy"),
        row("Desert Colossus", "The Great Fairy of the Desert Colossus", "DesertColossus", "CA", "-156.0 95.4 10.3", "1a22008b43943932", "Item_HeavyBoot"),
        "Market|The potion shop: shelf 1, 50 rupees|Market|CA|0.0 0.0 0.0|-|-|Item_Bottle_Fairy",
        "Market|The potion shop: shelf 2, 50 rupees|Market|CA|0.0 0.0 0.0|-|-|Item_Bottle_Fairy",
        "Market|The potion shop: shelf 3, 30 rupees|Market|CA|0.0 0.0 0.0|-|-|TBox_Rupee_Red", ""].join("\n"),
        "shelf_flags.txt": [1, 2, 3].map((n) => `The potion shop: shelf ${n}, ${n === 3 ? 30 : 50} rupees|0123abc${n}|Shop_Shelf_${n}_ForSale`).join("\n") + "\n" });
      log.info(`[measure] the sword, milk and a shelf's copy: ${afar.asked} asked, ${JSON.stringify(afar.by)}, ${afar.none.length} for no reason`);
      assert.deepEqual(afar.none.slice(0, 5), []);
      assert.deepEqual(Object.keys(afar.by).sort(), ["a shelf's copy", "the game's own"]);
    },
  },

  "nothing else changes, the real maker's seeds (everything shuffled: scrubs, frogs, fairies, lessons; two of them a Triforce Hunt): every answer that differs has one of this change's reasons, and each gift given at its own place through the page ticks what the rule says": {
    fake: true, timeout: 300000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC (tools/make_local.ts): the real seeds were not compared");
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      const settings = savedSettings(NEW_PLACEMENT, false, "Y20011041112111110010013111110111111111001021501");
      let pieces = 0;
      for (const seed of [7001, 7002, 7003, 7004]) {
        const s = seed % 2 ? { ...settings, rando_triforce_hunt: 5, rando_triforce_need: 9 } : settings;
        const out = portMakeSeed(optionsText(s), world as never, tablesOf(NEW_PLACEMENT), { seed, crlf: false, giftsOut: excludedGifts(s), placement: NEW_PLACEMENT });
        assert.equal(out.outcome, "made");
        const files = pageFiles(out.files);
        const gifts = readChecks(files).filter((c) => isGift(c) && c.gift);
        for (const kind of [/Scrub/, /^The frogs of Zora's River: /, /^The Great Fairy/, /^Sheik, /, /^The Skulltula house: /]) assert.ok(gifts.some((c) => kind.test(c.name)), `seed ${seed}: ${kind}`);
        const r = await compare(game, files);
        log.info(`[measure] seed ${seed}: ${gifts.length} gifts, ${gifts.filter((c) => c.giftOnce).length} one of a kind, ${r.asked} asked, ${JSON.stringify(r.by)}, ${r.none.length} for no reason`);
        assert.deepEqual(r.none.slice(0, 5), []);
        // through the page: each gift's own grant at its own place, in the page's order
        const before = onceBefore(files, gifts);
        const asPieces = (list: readonly Check[]): Check[] => list.map((x) => (x.gift === "Item_TriforcePiece" ? { ...x, gift: "TBox_Rupee_Green", giftOnce: false } : x.giftOnce ? { ...x, giftOnce: false } : x));
        // (a closed chest at a gift's side takes one grant of its item for its own, chestTook: its own tests. Here every
        //  chest within reach of a gift is one opened long ago)
        const all = readChecks(files);
        let beside = 0;
        for (const c of all) {
          const flag = chestFlag(c);
          if (!flag || c.face.length !== 3 || !gifts.some((g) => g.folder === c.folder && g.face.length === 3 && Math.hypot(g.face[0] - c.face[0], g.face[1] - c.face[1], g.face[2] - c.face[2]) <= 8)) continue;
          game.setFlag(flag, 1, { kind: "bool" });
          beside++;
        }
        save.set("gifts", []);   // (the slot's record of the seed before: the gifts' ids are the same in every seed)
        setFiles(files);
        const ticked: string[] = [];
        giftTicks.length = 0;
        giftTicks.push((id) => { ticked.push(id); });
        const done = new Set<string>();
        let through = 0, differ = 0;
        for (const g of gifts) {
          if (g.face.length !== 3) continue;
          const age = g.ages === "A" ? "adult" : "child", map = `${g.folder}_${g.ages === "A" ? "Adult" : "Child"}`;
          const link = { x: g.face[0], y: g.face[1], z: g.face[2] };
          const piece = g.gift === "Item_TriforcePiece" && gifts.some((x) => x.gift === "Item_TriforcePiece" && !done.has(x.id));
          const item = piece ? "TBox_Rupee_Green" : g.gift!;
          const lists = piece ? [asPieces(before), asPieces(gifts)] : [before, gifts];
          const was = giftBefore(lists[0], done, item, map, link, age);
          const want = giftFor(lists[1], done, item, map, link, 60, age, false, () => null, () => false);
          game.enterMap(map, { age });
          game.setPlayer({ position: link, rupees: 0, maxRupees: 99 });
          await game.frames(2);
          const n = ticked.length;
          onGranted(grant(item));
          const got = ticked.length > n ? ticked[ticked.length - 1] : null;
          assert.equal(got, want?.id ?? null, `seed ${seed}: ${g.name} (${item}): ticked ${got}, the rule ${want?.name ?? "none"}, before ${was?.name ?? "none"}`);
          if (was?.id !== want?.id) { differ++; assert.notEqual(reason(was, want, true, item, map, link, age, null), null, `seed ${seed}: ${g.name}: ${was?.name} -> ${want?.name}`); }
          if (got) done.add(got);
          if (piece && got) pieces++;
          through++;
        }
        log.info(`[measure] seed ${seed}: ${through} gifts given through the page, ${done.size} ticked, ${beside} chests beside a gift, ${differ} not the row the rule before would tick`);
        assert.ok(done.size >= through - 6, `${done.size} of ${through} ticked`);
      }
      assert.ok(pieces > 0, "a Triforce Piece's gift was given through the page");
    },
  },

  "same spot, by age: an adult's catch at the fishing pond ticks the adult's row and a child's the child's, whichever is open": {
    fake: true, run: async (game, assert) => {
      const p = await page(game);
      assert.equal(await p.give("HyruleField_Adult", "adult", FISH), ID.fishAdult, "the adult's prize is the adult's row (its key the one granted)");
      assert.equal(p.done(ID.fishChild), false, "the child's row stays open");
      assert.equal(await p.give("HyruleField_Adult", "adult", FISH), null, "an adult is never paid the child's prize");
      assert.equal(await p.give("HyruleField_Child", "child", FISH), ID.fishChild);
    },
  },

  "same spot, by age: the rolling Goron's two gifts, 16.7 m apart, are told by the map's age even with Link nearer the other's place": {
    fake: true, run: async (game, assert) => {
      const p = await page(game);
      // (he rolls: a child stops him beside the adult row's place, 5.8 109.9 -12.1)
      assert.equal(await p.give("GoronCity_Child", "child", "5.8 109.9 -12.1"), ID.goronChild);
      assert.equal(p.done(ID.goronAdult), false);
      assert.equal(await p.give("GoronCity_Adult", "adult", "-10.3 109.6 -16.5"), ID.goronAdult);
    },
  },

  "same spot, by the game's fixed order: Bowling's bag before its heart, the letter before Impa's lesson, the Storms prize before the frogs' game, archery's first prize before its second": {
    fake: true, run: async (game, assert) => {
      const p = await page(game);
      // (the first win is the bag: tools/make_fixes.py bowling_order, every seed; the page lists the heart first)
      assert.equal(await p.give("Market_Child", "child", BOWL), ID.bowlBag);
      assert.equal(await p.give("Market_Child", "child", BOWL), ID.bowlHeart);
      // (Zelda's scene, then a separate talk to Impa: Goto_HyruleCastle Event31, DoorOfTime Event118; logs saria18a
      //  and saria18b show the lesson's row ticked at the letter)
      assert.equal(await p.give("HyruleCastle_Child", "child", COURT), ID.letter);
      assert.equal(await p.give("HyruleCastle_Child", "child", COURT), ID.impa);
      assert.equal(await p.give("ZoraRiver_Child", "child", FROGS), ID.frogsSong);
      assert.equal(await p.give("ZoraRiver_Child", "child", FROGS), ID.frogsGame);
      // (both in one results scene with Archery Wins: log LapE630)
      assert.equal(await p.give("GerudoFortress_Adult", "adult", ARCH), ID.arch1000);
      assert.equal(await p.give("GerudoFortress_Adult", "adult", ARCH), ID.arch1500);
    },
  },

  "same spot, by the game's fixed order: the Skulltula house pays 10 to 50 in turn, whatever order the page lists them in": (_game, assert) => {
    const rows = readChecks(FILES).filter((c) => c.folder === "KakarikoVillage");
    const order = [ID.house10, ID.house20, ID.house30, ID.house40, ID.house50];
    for (const list of [rows, [...rows].reverse()]) {
      const done = new Set<string>();
      for (const want of order) {
        assert.equal(giftFor(list, done, KEY, "KakarikoVillage_Child", at(HOUSE), 60, "child")?.id, want);
        done.add(want);
      }
      assert.equal(giftFor(list, done, KEY, "KakarikoVillage_Child", at(HOUSE), 60, "child"), null);
    }
    // (a later reward that holds another item is no candidate: the earlier one's item still ticks the earlier one)
    const mixed = rows.map((c) => (c.id === ID.house10 ? { ...c, gift: "TBox_Rupee_Red" } : c));
    assert.equal(giftFor(mixed, new Set(), KEY, "KakarikoVillage_Child", at(HOUSE), 60, "child")?.id, ID.house20);
    assert.equal(giftFor(mixed, new Set(), "TBox_Rupee_Red", "KakarikoVillage_Child", at(HOUSE), 60, "child")?.id, ID.house10);
  },

  "same spot, either order: the Forest Stage's two prizes are told by the show the stage registered (6 the Skull Mask's, 7 the Mask of Truth's)": {
    fake: true, run: async (game, assert) => {
      const TYPE = "ScrubForestStageManager_SelectEventTypeRegistration";
      const p = await page(game);
      game.setFlag(TYPE, 6, { kind: "int" });
      assert.equal(await p.give("LostWood_Child", "child", STAGE), ID.skull, "the Skull Mask's show: its row, though the page lists the Mask of Truth first");
      game.setFlag(TYPE, 7, { kind: "int" });
      assert.equal(await p.give("LostWood_Child", "child", STAGE), ID.truth);
      // the other order
      const rows = readChecks(FILES).filter((c) => c.folder === "LostWood");
      const pick = (type: number | null, done: string[] = []) => giftFor(rows, new Set(done), KEY, "LostWood_Child", at(STAGE), 60, "child",
        false, (name) => (name === TYPE ? type : null))?.id;
      assert.equal(pick(7), ID.truth);
      assert.equal(pick(6, [ID.truth]), ID.skull);
      assert.equal(pick(6, [ID.skull]), ID.truth, "one row left: it is the one, whatever the number still says");
    },
  },

  "same spot, not decided (NEEDS AN IN-GAME LOOK): the Forest Stage with no show registered yet keeps the page's order": (_game, assert) => {
    // (whether the number is 6 or 7 already when the elder hands over, and whether flags.get reads it, no log shows:
    //  giftmatch-discriminators.md T1. Until it is seen, a save where it reads -1 or nothing ticks as it always did)
    const rows = readChecks(FILES).filter((c) => c.folder === "LostWood");
    for (const type of [null, -1, 3]) {
      assert.equal(giftFor(rows, new Set(), KEY, "LostWood_Child", at(STAGE), 60, "child", false, () => type)?.id, ID.truth, String(type));
    }
    assert.equal(giftFor(rows, new Set(), KEY, "LostWood_Child", at(STAGE), 60, "child")?.id, ID.truth, "no flags read at all");
  },

  "same spot: two gifts that hold different items are told by the item, as before": (_game, assert) => {
    const rows = readChecks({ ...FILES, "checks.txt": ROWS.map((r) => (r.includes(ID.bowlBag) || r.includes(ID.fishAdult) ? r.replace(KEY, "TBox_Rupee_Red") : r)).join("\n") });
    assert.equal(giftFor(rows, new Set(), KEY, "Market_Child", at(BOWL), 60, "child")?.id, ID.bowlHeart);
    assert.equal(giftFor(rows, new Set(), "TBox_Rupee_Red", "Market_Child", at(BOWL), 60, "child")?.id, ID.bowlBag);
    assert.equal(giftFor(rows, new Set(), "TBox_Rupee_Red", "HyruleField_Adult", at(FISH), 60, "adult")?.id, ID.fishAdult);
    assert.equal(giftFor(rows, new Set(), KEY, "HyruleField_Child", at(FISH), 60, "child")?.id, ID.fishChild);
    // (age not known, as on a build that tells none and a map name without one: the page's order, as before)
    assert.equal(giftFor(readChecks(FILES), new Set(), KEY, "HyruleField", at(FISH))?.id, ID.fishChild);
  },

  // ---- "the only one left anywhere" (giftOnce) and the game's own grants: bughunt-which-check.md findings 1 and 2 ----

  "from anywhere: the story's own Master Sword in the Sage Room is no gift (log Light609-start3 11148: Weapon_Sword_Master, event, mod null); the lesson that holds the shuffled sword still gives and ticks": {
    fake: true, run: async (game, assert) => {
      const minuet = "1af01d8f10ce4518", tomb = "1014a2481de2b401";
      setFiles({ ...FILES, "dungeon_items.txt": "", "checks.txt": [
        row("Sacred Forest Meadow", "Sheik, the meadow: the Minuet of Forest", "SacredForestMeadow", "A", "-7.0 114.4 -84.3", minuet, "Item_Sword_Master"),
        row("Graveyard", "The royal tomb: the Sun's Song", "Graveyard", "CA", "149.5 98.7 2.7", tomb, "Item_HeavyBoot"), ""].join("\n") });
      const done = (id: string): boolean => isDone(tracked.all().find((c) => c.id === id)!);
      assert.equal(tracked.all().find((c) => c.id === minuet)!.giftOnce, true, "the seed's one Master Sword");
      // (the first story visit to the Sage Room: the game adds the sword itself)
      game.enterMap("SageRoom", { age: "adult" });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      assert.equal(onGranted(grant("Weapon_Sword_Master")), null, "no notice for the story's sword");
      assert.equal(done(minuet), false, "the lesson is not ticked from the Sage Room: it has not given its item");
      // (the lesson itself, in the meadow: ticked)
      game.enterMap("SacredForestMeadow_Adult", { age: "adult" });
      game.setPlayer({ position: { x: -6.9, y: 114.4, z: -85.2 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      assert.equal(onGranted(grant("Weapon_Sword_Master")), "Got: Master Sword");
      assert.equal(done(minuet), true);
    },
  },

  "from anywhere: milk from Talon's repeat prize or a cow is no gift (logs FFQtalF-start2: Item_Bottle_Milk, event, mod null); the lesson that holds the seed's milk still gives and ticks": {
    fake: true, run: async (game, assert) => {
      const tomb = "1014a2481de2b401", talon = "292e3ed6acacbe46";
      setFiles({ ...FILES, "dungeon_items.txt": "", "checks.txt": [
        row("Graveyard", "The royal tomb: the Sun's Song", "Graveyard", "CA", "149.5 98.7 2.7", tomb, "Item_Bottle_Milk"),
        row("Hyrule Field", "Talon's cucco game", "HyruleField", "C", "-52.4 150.7 199.3", talon, "TBox_Rupee_Red"), ""].join("\n") });
      const done = (id: string): boolean => isDone(tracked.all().find((c) => c.id === id)!);
      assert.equal(tracked.all().find((c) => c.id === tomb)!.giftOnce, true, "the seed's one Bottle with Milk");
      game.enterMap("HyruleField_Child", { age: "child" });
      game.setPlayer({ position: { x: -52.4, y: 150.7, z: 199.3 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      assert.equal(onGranted(grant("Item_Bottle_Milk")), null);
      assert.equal(done(tomb), false, "the tomb's lesson is not ticked from the ranch: it would never give its bottle");
      game.enterMap("Graveyard_Child", { age: "child" });
      game.setPlayer({ position: { x: 149.5, y: 98.7, z: 2.7 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      assert.equal(onGranted(grant("Item_Bottle_Milk")), "Got: Bottle with Milk");
      assert.equal(done(tomb), true);
    },
  },

  "from anywhere, kept: a one-of-a-kind item still ticks its gift when Link is paid far from its place or in another map (bug 616's kind: Sheik pays 70 m from the Nocturne's marker)": {
    fake: true, run: async (game, assert) => {
      const tomb = "1014a2481de2b401", minuet = "1af01d8f10ce4518";
      setFiles({ ...FILES, "dungeon_items.txt": "", "checks.txt": [
        row("Graveyard", "The royal tomb: the Sun's Song", "Graveyard", "CA", "149.5 98.7 2.7", tomb, "Item_HeavyBoot"),
        row("Sacred Forest Meadow", "Sheik, the meadow: the Minuet of Forest", "SacredForestMeadow", "A", "-7.0 114.4 -84.3", minuet, "Item_Arrow_Ice"), ""].join("\n") });
      const done = (id: string): boolean => isDone(tracked.all().find((c) => c.id === id)!);
      game.enterMap("Graveyard_Child", { age: "child" });
      game.setPlayer({ position: { x: 49.5, y: 98.7, z: 2.7 }, rupees: 0, maxRupees: 99 });   // (100 m from the tomb's place)
      await game.frames(2);
      assert.equal(onGranted(grant("Item_HeavyBoot")), "Got: Iron Boots");
      assert.equal(done(tomb), true);
      game.enterMap("SageRoom", { age: "adult" });   // (a scene's own map: the item is still the seed's only one)
      await game.frames(2);
      assert.equal(onGranted(grant("Item_Arrow_Ice")), "Got: Ice Arrows");
      assert.equal(done(minuet), true);
    },
  },

  "at a load: a gift is not ticked because Link owns an item the game or a shop also gives (milk, the story's Master Sword, a shelf's copy); a one-of-a-kind item still is, and a chest's copy never was": {
    fake: true, run: async (game, assert) => {
      const [tomb, minuet, prelude, bolero, requiem, chest] = ["1014a2481de2b401", "1af01d8f10ce4518", "228e7b7a60ba3399", "2222333344445555", "1a22008b43943932", "00000000000000c1"];
      const files = { ...FILES, "dungeon_items.txt": "", "checks.txt": [
        row("Graveyard", "The royal tomb: the Sun's Song", "Graveyard", "CA", "149.5 98.7 2.7", tomb, "Item_Bottle_Milk"),
        row("Sacred Forest Meadow", "Sheik, the meadow: the Minuet of Forest", "SacredForestMeadow", "A", "-7.0 114.4 -84.3", minuet, "Item_Sword_Master"),
        row("Market", "Sheik, the Temple of Time: the Prelude of Light", "Market", "A", "134.0 106.4 -34.0", prelude, "Item_Bottle_Fairy"),
        row("Death Mountain Crater", "Sheik, the crater: the Bolero of Fire", "DeathMountainCrater", "A", "0.0 0.0 0.0", bolero, "Item_Arrow_Fire"),
        row("Desert Colossus", "Sheik, the Colossus: the Requiem of Spirit", "DesertColossus", "A", "-156.0 95.4 10.3", requiem, "Item_HeavyBoot"),
        row("Desert Colossus", "Chest", "DesertColossus", "A", "0.0 0.0 0.0", chest, "Item_Arrow_Fire"),
        // (two shelves sell the bottled fairy the Prelude holds; the second shelf's line is another item's)
        "Market|The potion shop: shelf 1, 50 rupees|Market|CA|0.0 0.0 0.0|-|-|Item_Bottle_Fairy",
        "Market|The potion shop: shelf 2, 50 rupees|Market|CA|0.0 0.0 0.0|-|-|Item_Bottle_Fairy",
        "Market|The potion shop: shelf 3, 30 rupees|Market|CA|0.0 0.0 0.0|-|-|TBox_Rupee_Red", ""].join("\n"),
        "shelf_flags.txt": [1, 2, 3].map((n) => `The potion shop: shelf ${n}, ${n === 3 ? 30 : 50} rupees|0123abc${n}|Shop_Shelf_${n}_ForSale`).join("\n") + "\n" };
      // (the save: Link has bought milk and a fairy, pulled the story's sword, opened the chest of Fire Arrows, and
      //  holds Iron Boots; no gift of the page was ever taken, and the slot keeps no record of any)
      for (const item of ["Item_Bottle_Milk", "Weapon_Sword_Master", "Item_Bottle_Fairy", "Item_Arrow_Fire", "Item_HeavyBoot"]) game.setFlag(`IsGet.${item}`, 1, { kind: "bool" });
      game.enterMap("Market_Adult", { age: "adult" });
      await game.frames(2);
      setFiles(files);   // (the page's load reads the slot's record, then the items owned)
      const done = (id: string): boolean => isDone(tracked.all().find((c) => c.id === id)!);
      assert.equal(done(tomb), false, "milk owned (bought, a cow's, Talon's) proves no gift");
      assert.equal(done(minuet), false, "the Master Sword owned (the story's) proves no gift");
      assert.equal(done(prelude), false, "an item two shelves also sell is not one of a kind");
      assert.equal(tracked.all().find((c) => c.id === prelude)!.giftOnce, undefined);
      assert.equal(done(bolero), false, "an item a chest also holds was never one of a kind");
      assert.equal(done(requiem), true, "kept: the seed's only Iron Boots, owned: their gift was taken");
    },
  },

  // ---- a chest that gives a model of ours (a Boss Key, a key ring): bughunt-which-check.md finding 4 ----

  "a model chest beside a lesson: the chest's own item (our Boss Key model's name) is the chest's, so Sheik's plain Boss Key 274 frames later ticks the Serenade (log Azure660's order; Link 1.3 m from the Iron Boots chest)": {
    fake: true, run: async (game, assert) => {
      const chest = "5f311732ca6be0f4", serenade = "2b702a67d25f1423", BOSS = "Item_Dungeon_BossKey";
      setFiles({ ...FILES, "checks.txt": [
        `Ice Cavern|Big chest (Iron Boots), room 10|IceCavern|CA|-46.2 109.7 42.5|-|${chest}|${BOSS}|-46.2 109.7 41.2`,
        row("Ice Cavern", "Sheik, the Ice Cavern: the Serenade of Water", "IceCavern", "A", "-45.1 109.7 41.8", serenade, BOSS), ""].join("\n"),
        "dungeon_items.txt": `${chest}|WaterTemple|${BOSS}\n${serenade}|FireTemple|${BOSS}\n` });
      const ticked: string[] = [];
      giftTicks.push((id) => { ticked.push(id); });
      game.enterMap("IceCavern_Adult", { age: "adult" });
      game.setPlayer({ position: { x: -46.2, y: 109.7, z: 42.5 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      // (the chest gives our model's item, models.ts modelGameName; keyplay.ts grants the named key once it is open)
      const model = modelGameName(BOSS_KEYS.WaterTemple);
      assert.match(model, /^Item_M[0-9a-f]{8}_BkWater$/);
      assert.equal(onGranted(grant(model)), null, "the chest's own item is no gift");
      assert.deepEqual(ticked, [], "the lesson stays open at the chest's item");
      await game.frames(274);
      onGranted(grant(BOSS));
      assert.deepEqual(ticked, [serenade], "Sheik's key ticks the lesson: keyplay.ts then grants the Fire Temple's Boss Key");
      assert.equal(isDone(tracked.all().find((c) => c.id === serenade)!), true);
    },
  },

  "a model's item is told by the dungeon item it stands for: every ring and Boss Key, and nothing else": (_game, assert) => {
    for (const [d, m] of Object.entries(RINGS)) assert.equal(modelSeedItem(modelGameName(m)), `Item_Dungeon_SmallKey_${d}`);
    for (const [d, m] of Object.entries(BOSS_KEYS)) assert.equal(modelSeedItem(modelGameName(m)), `Item_Dungeon_BossKey_${d}`);
    for (const other of ["Item_Dungeon_BossKey", "Item_M8065adcf_TriPiece", "Item_M8065adcf_HeldOcarinaTime", "Item_M8065adcf_BkNowhere", "Item_M8065adcf_BkWell", "TBox_Rupee_Red"]) {
      assert.equal(modelSeedItem(other), other, other);
    }
    assert.equal(chestGives("Item_Dungeon_BossKey", modelSeedItem(modelGameName(BOSS_KEYS.WaterTemple)), false), true);
    assert.equal(chestGives("Item_Dungeon_SmallKey", modelSeedItem(modelGameName(RINGS.BottomOfTheWell)), false), true);
    assert.equal(chestGives("Item_Dungeon_SmallKey", modelSeedItem(modelGameName(BOSS_KEYS.WaterTemple)), false), false);
  },

  // ---- the review's points (2026-12-23) ----

  "from anywhere: the story's Master Sword told with no map known (during a load) is no gift either": {
    fake: true, run: async (game, assert) => {
      // (the tomb's lesson, for either age: the meadow's are already left alone when the age is not known)
      const minuet = "1014a2481de2b401";
      const files = { ...FILES, "dungeon_items.txt": "", "checks.txt":
        row("Graveyard", "The royal tomb: the Sun's Song", "Graveyard", "CA", "149.5 98.7 2.7", minuet, "Item_Sword_Master") + "\n" };
      const rows = readChecks(files);
      assert.equal(giftFor(rows, new Set(), "Weapon_Sword_Master", null, null), null, "no map: not from anywhere");
      assert.equal(giftFor(rows, new Set(), "Weapon_Sword_Master", "SageRoom", null), null);
      assert.equal(giftFor(rows, new Set(), "Weapon_Sword_Master", "Market_Adult", null)?.id, minuet, "kept: in a map that is not the Sage Room, the seed's only sword");
      assert.equal(giftFor(rows, new Set(), "Item_Bottle_Milk", null, null), null);
      // (through the page: the game on its way into a save, no map yet)
      setFiles(files);
      game.setState({ mode: "loading", map: null });
      await game.frames(2);
      assert.equal(onGranted(grant("Weapon_Sword_Master")), null);
      assert.equal(isDone(tracked.all().find((c) => c.id === minuet)!), false);
    },
  },

  "same spot, a tick missed: an earlier prize the save says was given long before (its flag seen set at an earlier look) is passed over, so the later prize keeps its own key; a flag that cannot be read, or was not seen set before this grant, keeps the game's order": {
    fake: true, run: async (game, assert) => {
      const rows = readChecks(FILES);
      const pick = (folder: string, place: string, age: string, given: string[] | null) => giftFor(rows, new Set(), KEY, `${folder}_${age === "child" ? "Child" : "Adult"}`,
        at(place), 60, age, false, () => null, given ? (flag: string) => given.includes(flag) : undefined)?.id;
      const R = (n: number): string => `KakarikoVillage_GatheringTokenGold_GetReward${n}`;
      assert.equal(pick("KakarikoVillage", HOUSE, "child", null), ID.house10);
      assert.equal(pick("KakarikoVillage", HOUSE, "child", []), ID.house10);
      assert.equal(pick("KakarikoVillage", HOUSE, "child", [R(10)]), ID.house20, "the 10 reward was given before: this one is the 20's");
      assert.equal(pick("KakarikoVillage", HOUSE, "child", [R(10), R(20), R(30)]), ID.house40);
      assert.equal(pick("KakarikoVillage", HOUSE, "child", [R(20)]), ID.house10, "a later reward's flag alone moves nothing");
      assert.equal(pick("KakarikoVillage", HOUSE, "child", [10, 20, 30, 40, 50].map(R)), ID.house50, "the last reward has none after it to be taken for");
      // (never nothing: the only open prize of its group stays the answer, whatever its flag says)
      const alone = rows.filter((c) => c.id !== ID.bowlHeart && c.id !== ID.arch1500);
      assert.equal(giftFor(alone, new Set(), KEY, "Market_Child", at(BOWL), 60, "child", false, () => null, () => true)?.id, ID.bowlBag);
      assert.equal(giftFor(alone, new Set(), KEY, "GerudoFortress_Adult", at(ARCH), 60, "adult", false, () => null, () => true)?.id, ID.arch1000);
      assert.equal(pick("GerudoFortress", ARCH, "adult", ["MiniGame_HorsebackArchery_GotaHeart"]), ID.arch1500);
      assert.equal(pick("Market", BOWL, "child", ["MiniGame_BombchuBowling_ClearFirstTime"]), ID.bowlHeart);
      // (the frogs' and the castle's flags are not used: StormSong is set before its own hand-over, SongClear only with
      //  all six songs, and Zelda's and Impa's scenes set none: the order alone)
      assert.equal(pick("ZoraRiver", FROGS, "child", ["MiniGame_FrogTenors_StormSong", "MiniGame_FrogTenors_SongClear"]), ID.frogsSong);
      assert.equal(pick("HyruleCastle", COURT, "child", ["HavePlayedEvent.Dm_HrlCastle_0050"]), ID.letter);
      // through the page: the flag set in this very scene (not seen at an earlier look) changes nothing...
      const p = await page(game);
      game.setFlag(R(10), 1, { kind: "bool" });
      assert.equal(await p.give("KakarikoVillage_Child", "child", HOUSE), ID.house10, "set only now: it may be this very hand-over's");
      // ...and one seen set at an earlier grant, its gift still open in the record, is passed over
      game.setFlag("MiniGame_HorsebackArchery_GotaHeart", 1, { kind: "bool" });
      assert.equal(await p.give("LostWood_Child", "child", "0.0 0.0 0.0", "TBox_Rupee_Red"), null, "another grant: a look at the flags");
      assert.equal(await p.give("GerudoFortress_Adult", "adult", ARCH), ID.arch1500, "the heart was given before, its tick missed: this is the quiver's");
      assert.equal(p.done(ID.arch1000), false);
    },
  },
} satisfies Tests;
