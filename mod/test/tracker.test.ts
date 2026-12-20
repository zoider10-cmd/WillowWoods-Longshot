// The tracker window (tracker.tsx, trackview.ts): its rules alone on made-up checks (the areas' counts, an area's
// checks kind by kind in logic / not yet / done, "Still needs: ..." words, the hints matched to areas, what a check holds
// kept apart), the real maker's hints matched to its areas, and the window in the fake game: opened by its key and by
// the controller's chord, the checks of the area Link is in, Show, "Holds: ?" until the player asks (a button, or A on
// the row), every control reached by the pad, closed by its key.

import type { FakeGame, Tests, UiTreeNode } from "longshot/testing";
import log from "longshot/log";
import { areaKey, byArea, chestFlag, isGift, hintShort, hintsFor, holdsOf, itemWords, readChecks, readHints, type Check } from "../src/checks.ts";
import { PAGE_KEY, setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import { profile } from "longshot/storage";
import { HEARD_FLAG, heardOf, nearestStone, readStones, type Stone } from "../src/heard.ts";
import { BOTTLES, DRAWN, bottleOf, hintLine, pictureOf } from "../src/trackview.ts";
import { bntx, bymlLE, voidBlock } from "./mapfiles.ts";
import { NEIGHBOURS, backgroundOrder, joinSums, blockSums, bntxTexture, decodeRows, fieldMaps, fitted, fromBase64, levelBytes, mapPicture, onPicture, paletteOf, readByml, runsOf, smoothed, toBase64, type BlockSums } from "../src/mappic.ts";
import { CAPTURE_FILE, MENU_FILE, SLICE_MS, fieldFile, keepForTest, nativePicture, readForTest, type AreaPicture } from "../src/mapload.ts";
import { pictureBox } from "../src/trackview.ts";
import { IN_LOGIC, LINK, MAP_FLOOR, PIN_R, RING, SEAM, areaMap, cellsToBox, rectsInBox, dotAt, faintOf, markOf, markPaint, mapPlace, scaleBar, zoomView } from "../src/trackview.ts";
import { ITEM_ROWS, areaCounts, hintGroups, stoneArea, areaHere, areaOrder, cellOf, groupsOf, keyRows, kindOf, levelOf, needsText, rowsOf, shownBy, totals, trackState, type TrackState } from "../src/trackview.ts";
import { LOGIC_ITEMS } from "../src/rules.ts";
import { INSET_BOX, OFF_ALPHA, OUTLINE, TRACKER_TITLE, TAB_TITLES, ZOOM, drawItem, holdsWords, mapOf, rowMark, reveal, zoomOf } from "../src/tracker.tsx";
import { madeSeed, tablesOf } from "./checks.test.ts";
import { readTestVariants } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import type { Draw } from "longshot/ui";
import { cutSettings, GIFTS_OUT } from "../src/fixed.ts";
import { optionsText } from "../src/pipe.ts";
import { makeSeed as portMakeSeed } from "../src/port/pipeline/src/seed.ts";
import { refWorld as world } from "./worldref.ts";

const H = (n: number): string => n.toString(16).padStart(16, "0");

// a made-up seed's files, in makeSeed's shapes: two areas, the first with checks in logic, locked and done
const FILES = {
  "checks.txt": [
    "# The checks of this seed, one by one",
    `Test Forest|Chest (blue rupee), left|TestForest|C|1.0 0.0 1.0|KS|${H(0xa1)}|Item_Hookshot`,
    `Test Forest|Chest (red rupee), right|TestForest|C|2.0 0.0 2.0|-|${H(0xa2)}|TBox_Rupee_Red`,
    `Test Forest|Big chest (Fairy Bow)|TestForest|CA|3.0 0.0 3.0|-|${H(0xa3)}|Item_Bottle`,
    `Test Forest|The cucco lady|TestForest|C|4.0 0.0 4.0|-|${H(0xa4)}|Item_Scale_Silver`,
    `Test Forest|Piece of Heart, on a ledge|TestForest|A|5.0 0.0 5.0|HS|${H(0xa5)}|Obj_Heart_Piece`,
    `Inside the Test Tree|Chest (Deku Nuts), room 1|TestTree|C|6.0 0.0 6.0|HS/SL,BB|${H(0xb1)}|Item_Boomerang`,
    "",
  ].join("\n"),
  "check_after.txt": "", "check_ways.txt": `${H(0xa1)}|From the shop, left.\n`, "dungeon_items.txt": "", "dungeon_shelves.txt": null,
  "shelf_flags.txt": "", "pot_looks.txt": "", "start_items.txt": "", "rando_stamp.txt": "seed 7\n", "spoiler.txt": "seed 7\n",
  "rando_hints.txt": [
    "# <the stone's name>|<its map folder>|<x y z>|<what it says>",
    "STONE_1|TestForest|0.0 0.0 0.0|They say that the Kokiri Sword can be found in Test Forest.",
    "STONE_2|TestForest|1.0 0.0 0.0|They say that the Kokiri Sword can be found in Test Forest.",
    "STONE_3|TestTree|0.0 0.0 0.0|They say that the Test Tree is on the way of the hero.",
    "STONE_4|TestTree|0.0 0.0 0.0|They say that it is foolish to look in Hyrule Field (Lake Hylia).",
    "STONE_5|TestTree|0.0 0.0 0.0|They say that the Boomerang can be found in Hyrule Field (Lake Hylia).",
    "",
  ].join("\n"),
};

// a made-up seed for the Map tab: a field whose checks lie round its middle (a Gold Skulltula there), a grotto's chest
// (its place the grotto's, its hole in the field), two checks on one spot, one with no place; and a dungeon of three
// floors' heights
const MAP_FILES = {
  ...FILES,
  "checks.txt": [
    "# The checks of this seed, one by one",
    `Test Field|Chest (blue rupee), west|TestField|CA|-20.0 0.0 0.0|-|${H(0xc1)}|Item_Hookshot`,
    `Test Field|Chest (red rupee), east|TestField|CA|20.0 0.0 0.0|-|${H(0xc2)}|TBox_Rupee_Red`,
    `Test Field|Gold Skulltula on the tree|TestField|C|0.0 0.0 0.0|-|${H(0xc3)}|Item_Bottle`,
    `Test Field|Chest (green rupee), in the grotto|TestField|CA|500.0 -40.0 500.0|-|${H(0xc4)}|Item_Boomerang|500.0 -40.0 501.0|0.0 0.0 20.0`,
    `Test Field|The fishing pond, as a child|TestField|C|0.0 0.0 -20.0|-|${H(0xc5)}|Item_Scale_Silver`,
    `Test Field|The fishing pond, as an adult|TestField|A|0.0 0.0 -20.0|-|${H(0xc6)}|Item_Scale_Gold`,
    `Test Field|The man with no place||CA||-|${H(0xc7)}|Item_Bombchu`,
    `Inside the Deku Tree|Chest (Deku Nuts), the ground floor|InsideTheDekuTree|CA|0.0 100.0 0.0|-|${H(0xd1)}|Item_Bombchu`,
    `Inside the Deku Tree|Chest (Deku Sticks), the ground floor|InsideTheDekuTree|CA|5.0 102.0 5.0|-|${H(0xd2)}|Item_Bombchu`,
    `Inside the Deku Tree|Chest (blue rupee), the top floor|InsideTheDekuTree|CA|-5.0 112.0 -5.0|-|${H(0xd3)}|Item_Bombchu`,
    "",
  ].join("\n"),
  "check_ways.txt": "",
};

/** Frames until the window is drawn and the page's reads went round (a few checks a frame). */
async function settle(game: FakeGame, n = 40): Promise<void> {
  await game.frames(n);
}


/** The window's Canvases but the rows' own pointer catchers (a Canvas in a List's row) */
function drawnCanvases(game: FakeGame): UiTreeNode[] {
  const nodes = game.ui.nodes();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return game.ui.findAll({ kind: "Canvas" }).filter((c) => {
    for (let p = byId.get(c.id)?.parent; p; p = byId.get(p)?.parent) if (byId.get(p)?.kind === "List") return false;
    return true;
  });
}

const KIND_COUNT = 8;   // (a group heading a kind, at most)

export default {
  "Native map combines lake below field only when both frames match": async (_game, assert) => {
    const lake = { texture: "LakeHylia_Child_00", place: { x: -20, z: 60, size: 40 } };
    const field = { texture: "HyruleField_Child_00", place: { x: 0, z: 0, size: 100 } };
    const pair = [lake, field], texture = pair.map(m => m.texture).join(" + ");
    const frames = [
      { picture: lake.texture, left: -60, right: 20, top: 40, bottom: 80 },
      { picture: field.texture, left: -60, right: 60, top: -50, bottom: 50 },
    ];
    const frame = async (map: string) => frames.find(f => f.picture === map + "_00") ?? null;
    const layers = await nativePicture("HyruleField", texture, frame, pair);
    assert.ok(layers, "both matching child pictures should render together");
    assert.deepEqual(layers!.map(l => l.texture), [lake.texture, field.texture]);
    assert.equal(layers![0].w / layers![0].h, 2);
    assert.equal(layers![1].w / layers![1].h, 1.2);
    assert.deepEqual(layers![0].place, lake.place);
    const checks = pair.map(({ place }, i) => ({ id: "marker-" + i, name: "Chest", folder: "HyruleField",
      at: [place.x, 0, place.z] } as Check));
    const union = { x: 0, z: 15, size: 100 };
    const overview = pictureBox(100, 110, 600, 420, union).view;
    for (const [i, layer] of layers!.entries()) {
      const { x, z } = layer.place;
      for (const view of [overview, zoomView(100, 110, 600, 420, union, ZOOM, [x, z])]) {
        const box = cellsToBox(layer.w, layer.h, 600, 420, layer.place, view);
        const dots = areaMap(checks, 600, 420, 0, view).dots;
        const px = box.ax + layer.w * box.k / 2, py = box.ay + layer.h * box.k / 2;
        assert.ok(Math.abs(px - dots[i].x) < 0.001 && Math.abs(py - dots[i].y) < 0.001);
        assert.equal(dotAt(dots, px, py), i);
      }
    }
    assert.ok(!await nativePicture("HyruleField", texture, async name => {
      if (name === "HyruleField_Child") throw new Error("second layer unavailable");
      return frame(name);
    }, pair));
    assert.ok(!await nativePicture("HyruleField", texture, frame, [field, lake]));
    assert.ok(!await nativePicture("HyruleField", texture, frame, [field]));
    for (const bad of [0, 1]) {
      const good = frames[bad];
      for (const replacement of [null, { ...good, picture: "other" }, { ...good, left: NaN },
        { ...good, right: good.left }, { ...good, bottom: good.bottom + 1 }]) {
        assert.ok(!await nativePicture("HyruleField", texture, async map =>
          map + "_00" === good.picture ? replacement : frame(map), pair));
      }
    }
  },
  "Native map only uses verified single pictures matching this runtime": async (_game, assert) => {
    const bounds = { left: -10, right: 10, top: -5, bottom: 5 };
    const frame = async (map: string) => ({ ...bounds, picture: map + "_00" });
    for (const folder of ["KokiriForest", "KakarikoVillage", "LostWood"]) {
      const texture = folder + "_Child_00";
      const sources = [{ texture, place: { x: 0, z: 0, size: 10 } }];
      assert.ok(await nativePicture(folder, texture, frame, sources));
      assert.ok(!await nativePicture(folder, texture, async () => null, sources));
      assert.ok(!await nativePicture(folder, texture, async () => ({ ...bounds, picture: "other" }), sources));
      assert.ok(!await nativePicture(folder, texture, async () => { throw new Error("unavailable"); }, sources));
      assert.ok(!await nativePicture(folder, "other + " + texture, frame, sources));
      assert.ok(!await nativePicture(folder, folder + "_Adult_00", frame, sources));
      assert.ok(!await nativePicture(folder, texture, async () => ({ ...bounds, picture: texture,
        drawn: { left: 0, right: 1, top: 0, bottom: 1 } }), sources));
    }
    assert.ok(!await nativePicture("HyruleField", "HyruleField_Child_00", frame, []));
    assert.ok(!await nativePicture("DodongoCavern", "DodongoCavern_Child_00", frame, []));
  },
  "Native map keeps the tracker projection without painting the ground twice": (_game, assert) => {
    const rects = [new Float32Array([1, 2, 3, 4])], colors = ["#ffeeaa"];
    const layer = { w: 200, h: 144, colors, rects, count: 1 };
    const pic = { ...layer, place: { x: -5, z: -12, size: 300 }, texture: "KokiriForest_Child_00",
      inset: layer, detail: { ...layer, n: 1, tiles: [{ ...layer, x: 0, y: 0 }] } };
    const check = { id: "native-check", name: "Chest", at: [-80, 0, 34], folder: "KokiriForest" } as Check;
    const area = { name: "Native fixture", checks: [check] };
    const native = { ...pic, native: [pic] };
    const before = mapOf(area, pic), after = mapOf(area, native);
    assert.equal(before.ground!.rects.length, 1);
    assert.equal(after.ground!.rects.length, 0, "native overview still draws the rectangle layer");
    assert.deepEqual(after.dots, before.dots);
    const close = zoomOf(area, native, check)!;
    assert.equal(close.ground.rects.length, 0);
    assert.equal(close.inset!.rects.length, 1);
    assert.deepEqual(close.dots, zoomOf(area, pic, check)!.dots);
  },
  "Bug 365 Lake Hylia hints still appear under Hyrule Field": (_game, assert) => {
    const hints = readHints("STONE_A|Forest|0 0 0|They say that Zelda's Letter can be found in Lake Hylia.");
    assert.equal(hints[0].area, "Lake Hylia");
    assert.deepEqual(hintsFor(hints, "Hyrule Field").map(hintShort), ["Has: Zelda's Letter (Lake Hylia)"]);
  },
  "pure: the areas' counts, an area's checks in logic / not yet / done kind by kind, the Needs words, Show": {
    fake: true, run: async (_game, assert) => {
      const cs = readChecks(FILES);
      const areas = byArea(cs);
      const states: Record<string, TrackState> = { [H(0xa1)]: "locked", [H(0xa2)]: "done", [H(0xa3)]: "in", [H(0xa4)]: "in",
        [H(0xa5)]: "locked", [H(0xb1)]: "in" };
      const stateOf = (c: Check): TrackState => states[c.id];
      // the counts: done / in logic (not done) / all, by area and for the whole game
      const counts = areaCounts(areas, stateOf);
      assert.deepEqual(counts, [{ name: "Test Forest", done: 1, inLogic: 2, total: 5 }, { name: "Inside the Test Tree", done: 0, inLogic: 1, total: 1 }]);
      assert.deepEqual(totals(counts), { done: 1, inLogic: 3, total: 6 });
      // Link's area first, else the seed's order
      assert.equal(areaHere(areas, "TestTree_Child"), "Inside the Test Tree");
      assert.equal(areaHere(areas, "Elsewhere_Adult"), null);
      assert.deepEqual(areaOrder(counts, "Inside the Test Tree").map((a) => a.name), ["Inside the Test Tree", "Test Forest"]);
      assert.deepEqual(areaOrder(counts, null).map((a) => a.name), ["Test Forest", "Inside the Test Tree"]);
      // the kinds
      assert.deepEqual(cs.map(kindOf), ["chest", "chest", "chest", "gift", "heart", "chest"]);
      // all: chests first (in logic, then not yet, then done), then hearts, then gifts
      const names = (show: "in" | "left" | "all"): string[][] => groupsOf(areas[0], show, stateOf).map((g) => g.checks.map((c) => c.name));
      assert.deepEqual(names("all"), [["Big chest (Fairy Bow)", "Chest (blue rupee), left", "Chest (red rupee), right"],
        ["Piece of Heart, on a ledge"], ["The cucco lady"]]);
      assert.deepEqual(names("left"), [["Big chest (Fairy Bow)", "Chest (blue rupee), left"], ["Piece of Heart, on a ledge"], ["The cucco lady"]]);
      assert.deepEqual(names("in"), [["Big chest (Fairy Bow)"], ["The cucco lady"]]);
      // a kind's heading counts its done and all whatever is shown
      assert.deepEqual(groupsOf(areas[0], "in", stateOf).map((g) => [g.kind, g.done, g.total]), [["chest", 1, 3], ["gift", 0, 1]]);
      const rows = rowsOf(groupsOf(areas[0], "all", stateOf));
      assert.deepEqual(rows.map((r) => ("check" in r ? `${r.check.id}${r.alt ? "*" : ""}` : r.kind)),
        ["chest", H(0xa3), `${H(0xa1)}*`, H(0xa2), "heart", `${H(0xa5)}*`, "gift", H(0xa4)]);
      assert.deepEqual([shownBy("in", "in"), shownBy("in", "locked"), shownBy("left", "done"), shownBy("all", "done")], [true, false, false, true]);
      // the state and the Needs words from the logic
      assert.equal(trackState(true, { state: "in", words: "In logic" }), "done");
      assert.equal(trackState(false, { state: "after", words: "In logic after the Water Temple" }), "locked");
      assert.equal(trackState(false, undefined), "locked");
      assert.equal(needsText({ state: "out", words: "Still asked for: Hookshot, the Deku Tree's small keys (0 of 1)" }),
        "Still needs: Hookshot, the Deku Tree's small keys (0 of 1)");
      assert.equal(needsText({ state: "out", words: "Still asked for: one of Hookshot or Fairy Slingshot" }), "Still needs: one of Hookshot or Fairy Slingshot");
      assert.equal(needsText({ state: "after", words: "In logic after the Forest and Fire Temples" }), "After the Forest and Fire Temples");
      assert.equal(needsText({ state: "unknown", words: "" }), "Not known");
      assert.equal(needsText({ state: "in", words: "In logic" }), "In logic");
    },
  },

  "pure: what a check holds kept apart from the list, the hints read and matched to their areas": {
    fake: true, run: async (_game, assert) => {
      const holds = holdsOf(FILES);
      assert.equal(holds.get(H(0xa1)), "Item_Hookshot");
      assert.equal(holds.size, 6);
      // the Check objects never carry it
      assert.ok(readChecks(FILES).every((c) => !JSON.stringify(c).includes("Item_Hookshot") || c.upgrade === "Item_Hookshot"));
      const hints = readHints(FILES["rando_hints.txt"]);
      assert.equal(hints.length, 4, "a hint said by two stones is one");
      assert.deepEqual(hints.map((h) => [h.kind, h.area, h.item]), [["item", "Test Forest", "the Kokiri Sword"],
        ["way", "the Test Tree", ""], ["barren", "Hyrule Field (Lake Hylia)", ""], ["item", "Hyrule Field (Lake Hylia)", "the Boomerang"]]);
      assert.deepEqual(hintsFor(hints, "Test Forest").map(hintShort), ["Has: the Kokiri Sword"]);
      assert.deepEqual(hintsFor(hints, "Inside the Test Tree").map(hintShort), ["On the way of the hero"]);
      assert.deepEqual(hintsFor(hints, "Hyrule Field").map(hintShort), ["Foolish to look here", "Has: the Boomerang (Lake Hylia)"]);
      assert.equal(areaKey("Hyrule Field (including Lake Hylia and Lon Lon Ranch)"), areaKey("Hyrule Field"));
      assert.equal(areaKey("the Market (including the Temple of Time)"), areaKey("Market"));
      assert.deepEqual([areaKey("Inside the Deku Tree"), areaKey("the Deku Tree"), areaKey("Ganon's Castle (inside)"), areaKey("Inside Ganon's Castle")],
        ["deku tree", "deku tree", "ganon's castle", "ganon's castle"]);
      assert.deepEqual(readHints(null), []);
    },
  },

  "the real maker's hints: each one naming an area of a check names one on the list": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      // (tablesOf's rules65 is test/rules.ts's: the overworld variant the cut's seeds read, read first by a seed job,
      //  whatever test ran before this one)
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      await readTestVariants();
      for (const seed of [11, 31]) {
        const out = portMakeSeed(optionsText(cutSettings()), world as never, tablesOf(NEW_PLACEMENT), { seed, crlf: false, giftsOut: Object.keys(GIFTS_OUT) });
        const cs = readChecks(out.files ?? {});
        const areas = new Set(byArea(cs).map((a) => areaKey(a.name)));
        const hints = readHints(out.files?.["rando_hints.txt"]);
        const unknown = hints.filter((h) => h.kind === null);
        const placed = hints.filter((h) => h.kind && areas.has(areaKey(h.area)));
        const elsewhere = hints.filter((h) => h.kind && !areas.has(areaKey(h.area))).map((h) => h.area);
        log.info(`[measure] seed ${seed}: ${hints.length} hints, ${placed.length} on an area of the list; not on it: ${[...new Set(elsewhere)].join(", ") || "none"}`);
        assert.deepEqual(unknown.map((h) => h.words), [], "every hint's words read");
        assert.ok(hints.length >= 10);
        // (a barren area may have no check at all: a "foolish" hint of an area the list lacks is right; an item's is not)
        assert.deepEqual(hints.filter((h) => h.kind === "item" && !areas.has(areaKey(h.area))).map((h) => h.words), []);
        // every check's item kept for "Holds"
        const holds = holdsOf(out.files ?? {});
        assert.deepEqual(cs.filter((c) => !holds.has(c.id)).map((c) => c.name), []);
      }
    },
  },

  "the window in the game: opened by its key (not by L+R: the ocarina's), closed by its key and by B; a seed's checks, Show, Holds hidden until asked, every control reached by the pad": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const open = (): boolean => game.ui.windows().some((x) => x.title === TRACKER_TITLE && x.open);
      // (the window's text alone: the Mods tab's page is mounted too)
      const winText = (): string => { const w = game.ui.window(TRACKER_TITLE); const t = w && w.open ? game.ui.tree().find((x) => x.root === w.root) : undefined; return t ? game.ui.text(t.node) : ""; };
      // start 1: the real maker's seed 11 made and its page kept; no seed in force yet
      const kept = await madeSeed(game, 11);
      assert.ok("rando_hints.txt" in kept.files, "the hints kept with the page");
      await settle(game, 10);
      assert.equal(open(), false);
      // the key opens it and closes it
      game.input.tapKey("F6");
      await settle(game, 10);
      assert.ok(open(), "F6 opened it");
      assert.ok(game.ui.window(TRACKER_TITLE)?.focused, "with the input");
      assert.match(winText(), /No seed is in force yet/);
      game.input.tapKey("F6");
      await settle(game, 10);
      assert.equal(open(), false, "F6 closed it");
      // a controller's L+R does not open it (the ocarina's notes; the owner's try-out, 2026-12-12); B closes it
      game.input.setPad({ buttons: { l: true, r: true } });
      await settle(game, 5);
      game.input.setPad({ buttons: { l: false, r: false } });
      await settle(game, 10);
      assert.equal(open(), false, "L+R left it shut");
      game.input.tapKey("F6");
      await settle(game, 10);
      assert.ok(open());
      game.ui.nav("back");
      await settle(game, 10);
      assert.equal(open(), false, "B closed it");

      // start 2: the seed in force, its page read; a Kokiri Forest chest done by its flag
      game.fresh();
      game.enterMap("KokiriForest_Child");
      await game.waitFor(() => game.logs.some((l) => /^checks: \d+ checks in /.test(l.text)), 600);
      const cs = readChecks(kept.files), holds = holdsOf(kept.files);
      const forest = cs.filter((c) => c.area === "Kokiri Forest");
      const chest = forest.find((c) => chestFlag(c))!;
      game.setFlag(chestFlag(chest)!, 1);
      await settle(game, cs.length / 8 + 40);
      game.input.tapKey("F6");
      await settle(game);
      assert.ok(open(), "F6 opened it with the seed");
      assert.ok(game.paused, "Bug 333: hold Link still while using the tracker");
      log.info(`[measure] window ${JSON.stringify(game.ui.window(TRACKER_TITLE))}`);
      // Link's area chosen, with its counts; the whole game's
      game.ui.activate(game.ui.find({ focusKey: "show:all" }));
      await settle(game, 5);
      const text = winText();
      log.info(`[measure] the window: ${text.replace(/\n/g, " / ").slice(0, 4000)}`);
      assert.match(text, new RegExp(`1 done\\s*·\\s*\\d+ in logic\\s*·\\s*${cs.length} checks`));
      // a check by its placement (items.checked, Longshot #3612): ticked in the frame it is seen, not at the sweep's turn
      const byPlaces = cs.filter((c) => chestFlag(c) === null && !c.shelf && !isGift(c));
      const byPlace = byPlaces[0];
      if (byPlace) {
        game.checkPlace(byPlace.id, { map: "KokiriForest" });
        await settle(game, 2);
        log.info(`[measure] told by its placement: ${byPlace.name} (${byPlace.area})`);
        assert.match(winText(), new RegExp(`2 done\\s*·`), "the placement's check ticked within two frames");
        game.checkPlace(byPlace.id, { map: "KokiriForest", resets: true });   // (a pot's: no lasting check)
        // (a place that resets, as a pot's, told for another check: never a lasting check, so nothing more ticks)
        const other = byPlaces[1];
        if (other) {
          game.checkPlace(other.id, { map: "KokiriForest", resets: true });
          await settle(game, 2);
          assert.match(winText(), new RegExp(`2 done\\s*·`), "a place that resets ticks nothing");
        } else log.info("[measure] no second check told by its placement: the reset place not tried");
      } else log.info("[measure] no check told by its placement alone in this seed");
      assert.match(text, /Kokiri Forest/);
      log.info(`[measure] the list ${JSON.stringify(game.ui.layout(game.ui.find({ focusKey: "checks" })))}, the areas ${JSON.stringify(game.ui.layout(game.ui.find({ focusKey: "areas" })))}`);
      const right = text.slice(text.indexOf("CHESTS"));
      for (let k = 0; k < right.length; k += 300) log.info(`[measure] right ${k}: ${right.slice(k, k + 300)}`);
      // (every check of the area, the list scrolled through: its rows are drawn only near the view)
      let seen = text;
      for (let i = 0; i < forest.length + KIND_COUNT; i++) {
        try { game.ui.change(game.ui.find({ focusKey: "checks" }), i); } catch { break; }
        await settle(game, 8);   // (its scroll eased in)
        seen += winText();
      }
      for (const c of forest) assert.ok(seen.includes(c.name), `${c.name} listed`);
      game.ui.change(game.ui.find({ focusKey: "checks" }), 0);
      for (let k = 0; k < 10 && !/Warp here \(cheat\) moves/.test(winText()); k++) await settle(game, 3);
      await settle(game, 10);
      // the chips of each kind in order: in logic, then not yet, then done
      const chips = forest.map((c) => [text.indexOf(c.name), c] as const).sort((a, b) => a[0] - b[0]);
      log.info(`[measure] Kokiri Forest as listed: ${chips.map(([, c]) => c.name).join("; ")}`);
      assert.ok(text.indexOf(chest.name) > text.indexOf("CHESTS"));
      // the detail: no Holds line until revealed (asked first), then the item of that check alone
      assert.doesNotMatch(text, /Holds: /);
      const words = new Set(forest.map((c) => itemWords(holds.get(c.id)!)));
      game.ui.activate(game.ui.find({ focusKey: "reveal" }));
      await settle(game, 6);
      game.ui.activate(game.ui.find({ focusKey: "reveal:yes" }));
      for (let k = 0; k < 10 && !/Holds: /.test(winText()); k++) await settle(game, 2);
      const shown = /Holds: ([^\n]+)/.exec(winText())?.[1] ?? "";
      log.info(`[measure] Holds: ${shown}; after the press: ${winText().slice(-700)}`);
      assert.ok(!shown.startsWith("?") && [...words].some((w) => shown.startsWith(`${w} `) || shown === w), `shown "${shown}" of ${[...words].join(", ")}`);
      // the pad reaches every control of the window
      const r = game.ui.reachable({ surface: "window" });
      const key = (n: { kind: string; props?: Record<string, unknown> }): string => `${n.kind}:${String(n.props?.focusKey ?? n.props?.label ?? "")}`;
      log.info(`[measure] reached ${r.reached.map(key).join(", ")}; missed ${r.missed.map(key).join(", ")}`);
      assert.deepEqual(r.missed.map(key), []);
      // the pad, as a player: from the area list Right into the checks (at once: the owner's try of 2b75e4a felt a delay),
      // Down a row; Right reaches "What it holds?" beside the details, and A on it fills "Holds:"; Left goes back to the
      // row; A on a row is Go there (the owner's try of 039edc1: A only showed what it holds, and the button was out of
      // the pad's reach). The pad's Y (Square) and the keyboard's Y never reach a focused mod Window in the game
      // (host/nn_hid.c, Longshot's ui.md), so What it holds is a button the pad reaches.
      const focusName = (): string => { const f = game.ui.focused().control; const n = f === null ? null : game.ui.nodes().find((x) => x.id === f); return n ? `${n.kind}:${String((n.props as Record<string, unknown> | undefined)?.focusKey ?? "")}` : "none"; };
      const steps: string[] = [focusName()];
      const nav = async (d: "up" | "down" | "left" | "right" | "confirm"): Promise<number> => {
        // (the frames from the press to the focus moved: 0 when the press itself moved it)
        const was = focusName();
        game.ui.nav(d);
        let k = 0;
        for (; k < 6 && focusName() === was; k++) await settle(game, 1);
        await settle(game, 2);
        steps.push(`${d}:${focusName()}${k ? ` (${k} frames)` : ""}`);
        return k;
      };
      for (let k = 0; k < 6 && focusName() !== "List:areas"; k++) await nav(k < 3 ? "down" : "left");
      // (the focus marks: the list the focus is in rings its chosen row, the other only fills it; the fake game shows no
      //  styles, so the lit list as logged, and rowMark's pure test)
      const litList = (): string | null => /^tracker: the focus in the (\w+) list$/.exec(game.logs.filter((l) => l.text.startsWith("tracker: the focus in the ")).at(-1)?.text ?? "")?.[1] ?? null;
      await settle(game, 2);
      log.info(`[measure] lit: ${String(litList())} at ${focusName()}`);
      assert.equal(litList(), "areas", "the area list lit while it has the focus");
      const toChecks = await nav("right");
      assert.equal(focusName(), "List:checks");
      log.info(`[measure] Right from the areas into the checks: ${toChecks} frames after the press`);
      assert.equal(toChecks, 0, "Right into the checks moves at once, on the press");
      await settle(game, 1);
      assert.equal(litList(), "checks", "the check list lit, the area list's row only filled");
      assert.deepEqual([rowMark(true, true), rowMark(true, false), rowMark(false, true)], ["ring", "fill", null]);
      await nav("down");
      await nav("down");   // (off the group's heading, "CHESTS", onto its first check, past one)
      assert.equal(focusName(), "List:checks", "on a check's row");
      const warps = (): string[] => game.logs.filter((l) => /^(tracker: Warp here: |go there: )/.test(l.text)).map((l) => l.text);
      await nav("right");
      assert.equal(focusName(), "Pressable:reveal", `Right from a check: Reveal item (spoiler) (${steps.join(" > ")})`);
      await nav("right");
      assert.equal(focusName(), "Pressable:warp", "Right from Reveal: Warp here (cheat)");
      log.info(`[measure] the pad's way: ${steps.join(" > ")}`);
      for (let k = 0; k < 3 && focusName() !== "List:checks"; k++) await nav("up");
      // back to the row, and A: nothing (no warp from a row: the owner, 2026-12-12)
      assert.equal(focusName(), "List:checks", "Up from the buttons: back on the check's row");
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });   // (Link there to be put)
      await nav("confirm");
      await settle(game, 3);
      assert.equal(warps().length, 0, "A on a row: no warp");
      // Warp here (cheat), a moment after the focus came onto it: Link on his way
      await nav("right");
      await nav("right");
      assert.equal(focusName(), "Pressable:warp");
      await settle(game, 30);
      await nav("confirm");
      await settle(game, 3);
      const went = warps();
      log.info(`[measure] Warp here: ${went.join(" | ")}`);
      assert.ok(went.some((t) => /^tracker: Warp here: .* \(its button\)$/.test(t)) && went.some((t) => t.startsWith("go there: ")), "Warp here: Link sent, and it said what it does");
      const going = went.some((t) => /^go there: Going to /.test(t));
      assert.equal(open(), !going, going ? "on his way: the tracker closed" : "not on his way: the tracker stays, the reason said");
      if (going) {
        // (his own map here: after 1.5 s in play the place asked of setPosition each frame; the fake game refuses this
        //  test's setPosition, so its taking is goto.test.ts's, with the game stood in for, and the game's own run's)
        const putting = (): boolean => game.logs.some((l) => /^go there: .*: in play [\d.]+ s, putting Link$/.test(l.text));
        for (let k = 0; k < 30 && !putting(); k++) await settle(game, 10);
        assert.ok(putting(), "Link's place asked once in play there");
      }
      if (open()) { game.input.tapKey("F6"); await settle(game, 10); }
      assert.equal(open(), false, "closed");
      assert.equal(game.paused, false, "Bug 333: closing releases the tracker pause");
      // the words alone (this module's own tracker)
      setFiles(FILES);
      reveal(H(0xb1), false);
      assert.equal(holdsWords(H(0xb1)), "?");
      reveal(H(0xb1));
      assert.equal(holdsWords(H(0xb1)), "Boomerang");
    },
  },

  "pure: the Map tab's marks: each check where it lies (north up, one scale both ways, a grotto's at its hole), one spot's marks spread, a click's mark, faint on another floor, the paint by state, the scale bar": {
    fake: true, run: async (_game, assert) => {
      const areas = byArea(readChecks(MAP_FILES));
      const field = areas.find((a) => a.name === "Test Field")!;
      const m = areaMap(field.checks, 600, 420, 26);
      // the extent 40 m both ways, fitted to the box's height (368 px of 420 less the edges): 9.2 px a metre
      assert.equal(m.scale, 9.2);
      const at = (id: number): number[] => { const d = m.dots.find((x) => x.check.id === H(id))!; return [Math.round(d.x * 10) / 10, Math.round(d.y * 10) / 10]; };
      assert.deepEqual(at(0xc3), [300, 210], "the middle check in the box's middle");
      assert.deepEqual(at(0xc1), [116, 210], "west is left");
      assert.deepEqual(at(0xc2), [484, 210], "east is right");
      assert.deepEqual(at(0xc4), [300, 394], "the grotto's chest at its hole, south of the middle: down");
      assert.deepEqual([at(0xc5), at(0xc6)], [[300, 17], [300, 35]], "the pond's two checks spread round their spot");
      assert.deepEqual(m.unplaced.map((c) => c.id), [H(0xc7)], "no place: on the list only");
      assert.deepEqual(m.dots.map((d) => d.mark), ["chest", "chest", "skulltula", "chest", "other", "other"]);
      assert.equal(markOf(field.checks[2]), "skulltula");
      // a click: the nearest mark within 16 px, else none
      const i = dotAt(m.dots, 306, 214);
      assert.equal(m.dots[i].check.id, H(0xc3));
      assert.equal(dotAt(m.dots, 200, 100), -1);
      // a dungeon: a check more than MAP_FLOOR m above or below the one chosen drawn faint; outdoors never
      const tree = areaMap(areas.find((a) => a.name === "Inside the Deku Tree")!.checks, 600, 420, 26);
      const [g1, g2, top] = tree.dots;
      assert.deepEqual([faintOf(g2, g1, true), faintOf(top, g1, true), faintOf(g1, g1, true), faintOf(top, g1, false), faintOf(top, null, true)],
        [false, true, false, false, false]);
      assert.ok(Math.abs(top.height - g1.height) > MAP_FLOOR);
      // the paint: in logic filled in the in-logic colour, not yet an outline, done a small dot, faint the border's outline
      assert.deepEqual(markPaint("chest", "in", false), { r: 6, fill: IN_LOGIC, stroke: "#000000c0" });
      assert.deepEqual(markPaint("skulltula", "locked", false), { r: 8, fill: "#00000080", stroke: "$ink" });
      assert.deepEqual(markPaint("pot", "done", false), { r: 3.5, fill: "$muted", stroke: null });
      assert.deepEqual(markPaint("other", "locked", true), { r: 6.5, fill: null, stroke: "$border" });
      // the scale bar: a round number of metres near a fifth of the box
      assert.deepEqual(scaleBar(9.2, 600), { metres: 10, px: 92 });
      assert.equal(scaleBar(0.5, 600).metres, 250);
      // one check alone: not blown up past MAP_MIN_SPAN, in the middle
      const one = areaMap([field.checks[2]], 600, 420, 26);
      assert.deepEqual([one.dots[0].x, one.dots[0].y, one.scale], [300, 210, 368 / 24]);
    },
  },

  "pure: the game's map picture: a BNTX's texture, its ASTC blocks decoded a cell a block, made small, in few colours, as runs; the map list's places; the box it is drawn in; base64": {
    fake: true, run: async (_game, assert) => {
      // a 40 x 30 texture of 5 x 5 blocks (8 x 6): the left half red, the right green, the top-left block see-through
      const RED = [200, 40, 40], GREEN = [40, 160, 60];
      const b = bntx(40, 30, (x, y) => (x === 0 && y === 0 ? voidBlock(0, 0, 0, 0) : x < 4 ? voidBlock(RED[0], RED[1], RED[2], 255) : voidBlock(GREEN[0], GREEN[1], GREEN[2], 255)));
      const t = bntxTexture(b)!;
      assert.deepEqual([t.format, t.width, t.height, t.gobs], [0x2f06, 40, 30, 1]);
      assert.equal(levelBytes(t), 1024);
      const p = mapPicture(b, t, 8)!;
      assert.deepEqual([p.w, p.h], [8, 6]);
      const px = (x: number, y: number): number[] => [...p.rgba.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)];
      assert.deepEqual(px(0, 0), [0, 0, 0, 0], "see-through");
      assert.deepEqual(px(1, 0), [...RED, 255]);
      assert.deepEqual(px(7, 5), [...GREEN, 255]);
      const pal = paletteOf(p, 24);
      assert.equal(pal.colors.length, 2);
      const runs = runsOf(pal);
      assert.equal(runs.count, 3, "red's top row from x 1, red below it grown down, green whole");
      const red = pal.colors.indexOf("#c82828");
      assert.ok(red >= 0, pal.colors.join(","));
      assert.deepEqual(runs.rects[red], [1, 0, 3, 1, 0, 1, 4, 5]);
      // the fitting: the finest within the cap
      const acc = blockSums(t)!;
      assert.ok(decodeRows(b.subarray(t.data), t, acc, 0, 3) && decodeRows(b.subarray(t.data), t, acc, 3, 6), "a strip at a time");
      const f = fitted(acc, [8, 4], 24, 3);
      assert.deepEqual([f.w, f.h, f.count], [8, 6, 3]);
      const g = fitted(acc, [8, 4], 24, 2);
      assert.equal(g.w, 4, "too many: the next width");
      // the colours drawn most-cells first, and with cover a colour's run passes over the later colours' cells (drawn
      // over it): a field under a road is one rectangle, not two
      const road = { w: 6, h: 4, colors: ["#00aa00", "#888888"], index: Int16Array.from([0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, -1, 0, 1, 0, 0, 0]) };
      assert.equal(runsOf(road).count, 2 + 1 + 1, "without cover: the field each side of the road, its last row cut by the see-through cell");
      const covered = runsOf(road, true);
      assert.deepEqual(covered.rects[0], [0, 0, 6, 3, 1, 3, 5, 1], "the field over the road, the see-through cell left out");
      assert.deepEqual(covered.rects[1], [2, 0, 1, 4], "the road over it");
      // specks smoothed: a lone cell takes its neighbours' colour; a line two cells wide stays
      const speck = { w: 5, h: 5, colors: ["#00aa00", "#888888"], index: Int16Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) };
      assert.ok([...smoothed(speck, 1).index].every((v) => v === 0), "the speck gone");
      const wide = { w: 6, h: 5, colors: ["#00aa00", "#888888"], index: Int16Array.from({ length: 30 }, (_x, i) => (i % 6 === 2 || i % 6 === 3 ? 1 : 0)) };
      assert.deepEqual([...smoothed(wide, 2).index], [...wide.index], "a road two cells wide kept");
      // the map list: the n-th map's capture; Lake Hylia's picture drawn for Hyrule Field's checks when it has none
      const menu = readByml(bymlLE({ MapMenuParamArray: [
        { BancName: ["KokiriForest_Child", "KokiriForest_Adult"], TextureName: ["KokiriForest_Child_00", "KokiriForest_Adult_00"] },
        { BancName: ["LakeHylia_Child", "LakeHylia_Adult"], TextureName: ["LakeHylia_Child_00", "LakeHylia_Adult_00"] },
        { BancName: ["ForestTemple", ""], TextureName: ["ForestTemple", ""] }] }));
      const caps = readByml(bymlLE({ MapCaptureParamArray: [{ CameraPos: { X: -5, Y: 0, Z: -12 }, Height: 300 }, { CameraPos: { X: 10, Y: 0, Z: 400 }, Height: 500 },
        { CameraPos: { X: 0, Y: 0, Z: 0 }, Height: 100 }] }));
      const maps = fieldMaps(menu, caps);
      assert.deepEqual(maps.get("KokiriForest|C"), { texture: "KokiriForest_Child_00", place: { x: -5, z: -12, size: 300 } });
      assert.equal(maps.get("HyruleField|A")?.texture, "LakeHylia_Adult_00");
      assert.equal(maps.has("ForestTemple|C"), false, "a dungeon's is not an outdoor picture");
      // the box: the picture whole and centred, a metre width / Height px
      const box = pictureBox(8, 6, 600, 420, { x: -5, z: -12, size: 300 });
      assert.deepEqual([box.x, box.y, box.cell], [20, 0, 70]);
      assert.deepEqual(box.view, { x: -5, z: -12, scale: 560 / 300 });
      assert.deepEqual(onPicture({ x: -5, z: -12, size: 300 }, 560, 420, 145, -12), [560, 210], "150 m east of the middle: the right edge");
      const one = { ...readChecks(MAP_FILES).find((c) => !c.hole)!, at: [145, 0, -12] as [number, number, number] };
      const m = areaMap([one], 600, 420, 26, box.view);
      assert.deepEqual([m.dots[0].x, m.dots[0].y], [580, 210], "a check's mark where the picture has it");
      // base64 both ways
      const bytes = new Uint8Array(1000).map((_, i) => (i * 37) & 255);
      const back = new Uint8Array(1000);
      assert.equal(fromBase64(toBase64(bytes), back, 0), 1000);
      assert.deepEqual([...back], [...bytes]);
      assert.equal(toBase64(new Uint8Array([1, 2])), "AQI=");
    },
  },

  "pure: the close-up's view (centred on the check, past the picture's edge too) and its rectangles cut to the box and its room": {
    fake: true, run: async (_game, assert) => {
      const place = { x: 0, z: 0, size: 300 };   // (20 x 14 cells: 300 x 210 m, 2 px a metre in 600 x 420)
      assert.deepEqual(zoomView(20, 14, 600, 420, place, 2.5, [10, 20]), { x: 10, z: 20, scale: 5 }, "on the check");
      // near or past the edge: still centred on the check (the box's dark ground past the picture)
      assert.deepEqual(zoomView(20, 14, 600, 420, place, 2.5, [-140, 100]), { x: -140, z: 100, scale: 5 });
      // a picture smaller than the box: its middle
      assert.deepEqual(zoomView(20, 14, 600, 420, place, 0.5, [100, 100]), { x: 0, z: 0, scale: 1 });
      const t = cellsToBox(20, 14, 600, 420, place, { x: 0, z: 0, scale: 5 });
      assert.deepEqual(t, { ax: 300 - 150 * 5, ay: 210 - 105 * 5, k: 75 });
      const out: number[] = [];
      // (cell 10 shows at 300 px; cell 0 at -450: off the box)
      assert.equal(rectsInBox([10, 7, 1, 1, 0, 0, 1, 1, 9, 6, 2, 1], t, 600, 420, out, 5), true);
      // (each grown SEAM px on every side: neighbours overlap, no seam of the ground between them)
      const g = SEAM;
      assert.deepEqual(out, [300 - g, 210 - g, 75 + 2 * g, 75 + 2 * g, 225 - g, 135 - g, 150 + 2 * g, 75 + 2 * g]);
      const few: number[] = [];
      assert.equal(rectsInBox([10, 7, 1, 1, 9, 6, 2, 1], t, 600, 420, few, 1), false, "past its room");
      assert.equal(few.length, 4);
    },
  },

  "pure: Lake Hylia's picture under Hyrule Field's: the map list gives it as the field's under, and the two sums made one, each where its place puts it": {
    fake: true, run: async (_game, assert) => {
      const menu = { MapMenuParamArray: [
        { BancName: ["HyruleField_Child", "HyruleField_Adult"], TextureName: ["HyruleField_Child_00", "HyruleField_Adult_00"] },
        { BancName: ["LakeHylia_Child", "LakeHylia_Adult"], TextureName: ["LakeHylia_Child_00", "LakeHylia_Adult_00"] }] };
      const caps = { MapCaptureParamArray: [{ CameraPos: { X: 0, Z: 0 }, Height: 100 }, { CameraPos: { X: 50, Z: 80 }, Height: 50 }] };
      const fm = fieldMaps(menu, caps);
      assert.deepEqual(fm.get("HyruleField|C"), { texture: "HyruleField_Child_00", place: { x: 0, z: 0, size: 100 },
        under: [{ texture: "LakeHylia_Child_00", place: { x: 50, z: 80, size: 50 } }] });
      assert.equal(fm.has("LakeHylia|C"), false, "the lake's checks are the field's");
      // alone (no field picture), the lake's is the field's
      const alone = fieldMaps({ MapMenuParamArray: [menu.MapMenuParamArray[1]] }, { MapCaptureParamArray: [caps.MapCaptureParamArray[1]] });
      assert.deepEqual(alone.get("HyruleField|A"), { texture: "LakeHylia_Adult_00", place: { x: 50, z: 80, size: 50 } });
      // the field 10 x 10 blocks of 10 m, all red; the lake 5 x 5 blocks of 10 m, all blue, its middle 50, 80: the whole
      // from x -50 to 75, z -50 to 105 (13 x 16 blocks of 10 m, rounded), the lake over nothing, the field over nothing
      const sums = (bw: number, bh: number, rgb: number[]): BlockSums => {
        const acc = { bw, bh, sum: new Float64Array(bw * bh * 4), cnt: new Uint32Array(bw * bh) };
        for (let c = 0; c < bw * bh; c++) { for (let k = 0; k < 3; k++) acc.sum[c * 4 + k] = rgb[k] * 255; acc.sum[c * 4 + 3] = 255; acc.cnt[c] = 1; }
        return acc;
      };
      const j = joinSums([{ acc: sums(5, 5, [0, 0, 255]), place: { x: 50, z: 80, size: 50 } }, { acc: sums(10, 10, [255, 0, 0]), place: { x: 0, z: 0, size: 100 } }]);
      assert.deepEqual([j.acc.bw, j.acc.bh], [13, 16]);
      assert.deepEqual(j.place, { x: 12.5, z: 27.5, size: 125 });
      const at = (x: number, z: number): number[] => {   // (the cell's colour where world x, z is)
        const c = Math.floor((z + 50) / 10) * j.acc.bw + Math.floor((x + 50) / 10);
        return j.acc.cnt[c] ? [0, 1, 2].map((k) => Math.round(j.acc.sum[c * 4 + k] / j.acc.sum[c * 4 + 3])) : [];
      };
      assert.deepEqual(at(0, 0), [255, 0, 0], "the field");
      assert.deepEqual(at(50, 90), [0, 0, 255], "the lake, south-east of it");
      assert.deepEqual(at(-40, 90), [], "nothing where neither is");
      // over each other: the later one (the field) wins where both are
      const o = joinSums([{ acc: sums(10, 10, [0, 0, 255]), place: { x: 20, z: 0, size: 100 } }, { acc: sums(10, 10, [255, 0, 0]), place: { x: 0, z: 0, size: 100 } }]);
      const c = 5 * o.acc.bw + 5;
      assert.equal(o.acc.sum[c * 4], 255 * 255, "the field over the lake where both are");
    },
  },

  "pure: the background's order (Link's area, then the ones beside it, those with a picture) and base64 against known text": {
    fake: true, run: async (_game, assert) => {
      const all = (): boolean => true;
      assert.deepEqual(backgroundOrder("KakarikoVillage", all), ["KakarikoVillage", "Graveyard", "DeathMountainTrail", "HyruleField"]);
      assert.deepEqual(backgroundOrder("KakarikoVillage", (f) => f !== "Graveyard"), ["KakarikoVillage", "DeathMountainTrail", "HyruleField"]);
      // (a dungeon has no picture of its own: the place its door is in)
      assert.deepEqual(backgroundOrder("ShadowTemple", (f) => f !== "ShadowTemple"), ["Graveyard"]);
      assert.deepEqual(backgroundOrder("Nowhere", all), ["Nowhere"]);
      assert.deepEqual(backgroundOrder("Nowhere", () => false), []);
      // every place named beside another is one of the table's own (a name mistyped would never be decoded)
      for (const [k, v] of Object.entries(NEIGHBOURS)) for (const f of v) assert.ok(f in NEIGHBOURS, `${k}: ${f} is a place of the table`);
      const enc = (t: string): string => toBase64(Uint8Array.from(t, (c) => c.charCodeAt(0)));
      assert.deepEqual(["", "M", "Ma", "Man", "Many hands"].map(enc), ["", "TQ==", "TWE=", "TWFu", "TWFueSBoYW5kcw=="]);
      const big = Uint8Array.from({ length: 20001 }, (_x, i) => (i * 7919) & 255), back = new Uint8Array(big.length);
      assert.equal(fromBase64(toBase64(big), back, 0), big.length);
      assert.deepEqual([...back], [...big], "20,001 bytes there and back (past a call's 8,192 characters)");
    },
  },

  "the Map tab's pictures made in the background (made-up map files): Link's area, then the one beside it, then every other, a little a frame, before the window is opened; the Map tab then shows it at once, draws nothing while idle": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      await madeSeed(game, 31);
      game.fresh();
      // Kakariko (Link's) and the graveyard beside it, and Kokiri Forest (not beside it: not made until asked)
      game.romfs.add(MENU_FILE, bymlLE({ MapMenuParamArray: ["KakarikoVillage", "Graveyard", "KokiriForest"].map((a) => ({ BancName: [`${a}_Child`, `${a}_Adult`], TextureName: [`${a}_Child_00`, `${a}_Adult_00`] })) }));
      game.romfs.add(CAPTURE_FILE, bymlLE({ MapCaptureParamArray: [0, 1, 2].map(() => ({ CameraPos: { X: 0, Y: 0, Z: 0 }, Height: 200 })) }));
      // (big enough to take many slices: 1000 x 700 texels, 200 x 140 blocks, 448,000 bytes: two messages)
      for (const a of ["KakarikoVillage", "Graveyard", "KokiriForest"])
        game.romfs.add(fieldFile(`${a}_Child_00`), bntx(1000, 700, (x, y) => ((x + y) % 7 === 0 ? voidBlock(150, 110, 60, 255) : voidBlock(60, 140, 70, 255))));
      const from = game.scriptTime.frames.length;
      game.enterMap("KakarikoVillage_Child");
      const made = (a: string): string | undefined => game.logs.find((l) => l.text.startsWith(`map pictures: ${a}: `))?.text;
      await game.waitFor(() => !!made("Graveyard"), 6000);
      const kak = made("KakarikoVillage")!, grave = made("Graveyard")!;
      log.info(`[measure] ${kak}`);
      log.info(`[measure] ${grave}`);
      const order = (a: string): number => game.logs.findIndex((l) => l.text.startsWith(`map pictures: ${a}: `));
      assert.ok(order("KakarikoVillage") < order("Graveyard"), "Link's area first, then the one beside it");
      assert.match(kak, /decoded, .* in the background, middle 0, 0, 200 m across; the entry's busiest slice [\d.]+ ms of \d+/);
      assert.match(grave, / in the background, /);
      // (a place not beside Link's: made after the ones beside him, in the background too)
      await game.waitFor(() => !!made("KokiriForest"), 6000);
      assert.ok(order("Graveyard") < order("KokiriForest"), "the others after the ones beside Link");
      assert.match(made("KokiriForest")!, / in the background, /);
      await game.waitFor(() => game.logs.some((l) => l.text.startsWith("map pictures: KokiriForest: kept on this PC")), 600);
      // the tested mod's script time in those frames (as Longshot counts it: its callbacks, the answers heard, the
      // collector) well under Longshot's warning (5 ms a frame), on a quiet PC; the slices as the mod's own clock saw them
      const busiest = Math.max(...[kak, grave].map((t) => Number(/busiest slice ([\d.]+) ms/.exec(t)![1])));
      const frames = game.scriptTime.frames.slice(from), most = Math.max(...frames);
      log.info(`[measure] frames over 2 ms: ${frames.map((v, i) => [i, v] as const).filter(([, v]) => v > 2).map(([i, v]) => `${i}:${v.toFixed(1)}`).join(" ")}`);
      log.info(`[measure] busiest slice ${busiest.toFixed(2)} ms; the mod's script time over ${frames.length} frames: most ${most.toFixed(2)} ms, cpuScale ${game.cpuScale.toFixed(2)}, optimized ${game.optimized}`);
      assert.ok(busiest < SLICE_MS.background + 2, `a background slice ${busiest.toFixed(2)} ms (a clock of whole ms)`);
      if (game.optimized) assert.ok(most < 4 * game.cpuScale, `the mod's busiest frame while the pictures were made: ${most.toFixed(2)} ms`);
      // opened now: Kakariko's picture is there at once, not made again
      const shown = game.scriptTime.frames.length;
      game.input.tapKey("F6");
      await settle(game, 10);
      const w = game.ui.window(TRACKER_TITLE)!;
      game.ui.nav("tabNext");
      await settle(game, 4);
      const winText = (): string => game.ui.text(game.ui.tree().find((x) => x.root === w.root)!.node);
      assert.match(winText(), /Kakariko Village/);
      // (the window's text a few frames behind on a busy PC: never "Reading the game's map", made already)
      for (let k = 0; k < 20 && (!/The game's map of the area/.test(winText()) || drawnCanvases(game).length < 2); k++) {
        assert.doesNotMatch(winText(), /Map picture being made/, "not made again");
        await settle(game, 1);
      }
      log.info(`[measure] the Map tab: ${winText().slice(0, 300)}`);
      { const f = game.scriptTime.frames.slice(shown); log.info(`[measure] script time as the tracker and its Map tab first showed: most ${Math.max(...f).toFixed(2)} ms a frame, frames over 2 ms: ${f.map((v, i) => [i, v] as const).filter(([, v]) => v > 2).map(([i, v]) => `${i}:${v.toFixed(1)}`).join(" ") || "none"}; ${game.ui.lastBatch ? JSON.stringify(game.ui.lastBatch).length : 0} chars in the last batch`); }
      assert.match(winText(), /The game's map of the area, read from your game; north up/, "shown at once");
      assert.equal(drawnCanvases(game).length, 2, "both the legend and map are mounted");
      // (the checks whose places are off the picture: not drawn, counted on the map's backing; the made-up picture is
      //  200 m round 0, 0, Kakariko's checks spread wider)
      const offLine = game.logs.find((l) => /^map pictures: Kakariko Village: \d+ of \d+ marks off the picture/.test(l.text))?.text;
      if (offLine) {
        const n = /: (\d+) of/.exec(offLine)![1];
        const words = (game.ui.canvas(drawnCanvases(game)[1]) as { op: string; text?: unknown }[]).filter((c) => c.op === "text").map((c) => String(c.text));
        assert.ok(words.some((t) => t.startsWith(`${n} off this picture`)), `counted on the map: ${words.join(" | ")}`);
      }
      assert.equal(game.logs.filter((l) => l.text.startsWith("map pictures: KakarikoVillage: KakarikoVillage_Child_00 decoded")).length, 1, "made once");
      // idle: nothing sent while nothing changes (the map's canvas of typed rectangles is sent whole each time it is
      // drawn, and the game's UI draws the window again for it)
      await settle(game, 5);
      const sent = game.ui.commits;
      await settle(game, 30);
      log.info(`[measure] batches sent in 30 idle frames with the Map tab open: ${game.ui.commits - sent}${game.ui.commits > sent ? `, the last: ${JSON.stringify(game.ui.lastBatch).slice(0, 200)}` : ""}`);
      assert.equal(game.ui.commits - sent, 0, "an idle Map tab sends nothing");
      game.input.tapKey("F6");
      await settle(game, 10);
    },
  },

  "pure: our own item pictures (songs, stones, medallions) faint when not held, as the game's icons are": {
    fake: true, run: async (_game, assert) => {
      const fills = (off: boolean): string[] => {
        const out: string[] = [];
        const rec = (o: { fill?: unknown; stroke?: unknown }): void => { for (const c of [o.fill, o.stroke]) if (typeof c === "string") out.push(c); };
        const d = { circle: rec, rect: rec, path: rec } as unknown as Draw;
        for (const x of Object.values(DRAWN)) drawItem(d, x, off);
        return out;
      };
      assert.ok(fills(false).some((c) => /^#[0-9a-f]{6}$/i.test(c)), "held: full colour");
      for (const c of fills(true)) assert.ok(/^#[0-9a-f]{8}$/i.test(c) && parseInt(c.slice(7), 16) <= parseInt(OFF_ALPHA, 16), `not held: faint (${c})`);
    },
  },

  "the Map tab's first show of a Kakariko-sized picture (2,092 + 4,000 + 183 rectangles, as the game's): the script's share in one frame": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 31);
      const kak = byArea(readChecks(kept.files)).find((a) => a.name === "Kakariko Village")!;
      const many = (n: number, span: number): Float32Array => Float32Array.from({ length: n * 4 }, (_x, i) => (i % 4 < 2 ? (i * 37) % span : 1 + (i % 3)));
      const colors = Array.from({ length: 12 }, (_x, i) => `#80${(i * 16).toString(16).padStart(2, "0")}40`);
      const pic: AreaPicture = {
        w: 200, h: 144, colors, count: 2092, rects: colors.map(() => many(174, 140)), place: { x: -50, z: 42, size: 246 }, texture: "made-up",
        inset: { w: 48, h: 35, colors: colors.slice(0, 10), count: 183, rects: colors.slice(0, 10).map(() => many(18, 30)) },
        detail: { w: 280, h: 202, n: 8, count: 4000, tiles: Array.from({ length: 64 }, (_x, k) => ({ x: (k % 8) * 35, y: Math.floor(k / 8) * 26, w: 35, h: 26, count: 60,
          rects: colors.map(() => Float32Array.from({ length: 20 }, (_y, i) => (i % 4 === 0 ? (k % 8) * 35 + (i % 30) : i % 4 === 1 ? Math.floor(k / 8) * 26 + (i % 20) : 2))) })) },
      };
      const c = kak.checks.find((x) => mapPlace(x))!;
      const t0 = Date.now();
      mapOf(kak, pic);
      const t1 = Date.now();
      zoomOf(kak, pic, c);
      const t2 = Date.now();
      log.info(`[measure] first show, Kakariko-sized: the overview ${t1 - t0} ms, the close-up ${t2 - t1} ms of script (cpuScale ${game.cpuScale.toFixed(2)})`);
      assert.ok(t2 - t0 < 8 * game.cpuScale + 2, `the map's own work in one frame: ${t2 - t0} ms`);
    },
  },

  "a picture kept on this PC and read back as the next start reads it: the same numbers, colours and place; kept from other files or another format: not read (made again)": {
    fake: true, run: async (game, assert) => {
      // (the keep's reads and writes go a slice a frame: the frames stepped while they run)
      const drive = async <T,>(p: Promise<T>): Promise<T> => {
        let done = false, out: T | undefined;
        void p.then((v) => { done = true; out = v; }, () => { done = true; });
        for (let k = 0; k < 600 && !done; k++) await game.frames(1);
        return out as T;
      };
      game.fresh();
      await game.frames(2);
      const f = (a: number[]): Float32Array => Float32Array.from(a);
      const pic: AreaPicture = {
        w: 200, h: 140, colors: ["#3c8c46", "#966e3c"], count: 3, rects: [f([0, 0, 200, 140]), f([90, 0, 20, 70, 0, 70, 5, 1])],
        place: { x: -5, z: -12.5, size: 300 }, texture: "KokiriForest_Child_00",
        inset: { w: 32, h: 22, colors: ["#3c8c46"], count: 1, rects: [f([0, 0, 32, 22])] },
        detail: { w: 280, h: 196, n: 2, count: 3, tiles: [
          { x: 0, y: 0, w: 140, h: 98, count: 2, rects: [f([0, 0, 140, 98]), f([139, 3, 1, 1])] },
          { x: 140, y: 0, w: 140, h: 98, count: 1, rects: [f([140, 0, 140, 98]), f([])] }] },
      };
      await drive(keepForTest("KokiriForest", "id-1", pic));
      const back = await drive(readForTest("KokiriForest", "id-1"));
      assert.ok(back, "read back");
      const plain = (p: AreaPicture): unknown => JSON.parse(JSON.stringify(p, (_k, v: unknown) => (v instanceof Float32Array ? [...v] : v)));
      assert.deepEqual(plain(back!), plain(pic));
      assert.equal(await drive(readForTest("KokiriForest", "id-2")), null, "another game file or format: made again");
      assert.equal(await drive(readForTest("Graveyard", "id-1")), null, "none kept");
      // the size of Lost Woods' (the biggest of the game's 39: 1,932 + 211 + 6,386 rectangles, about 91 KB): its read's
      // script time, all of it (the game slices it 1.5 ms a frame)
      const many = (n: number): Float32Array => Float32Array.from({ length: n * 4 }, (_x, i) => (i * 37) % 280);
      const big: AreaPicture = { ...pic, colors: Array.from({ length: 12 }, (_x, i) => `#0000${(i * 16).toString(16).padStart(2, "0")}`), count: 1932, rects: Array.from({ length: 12 }, (_x, i) => many(i < 11 ? 161 : 161)),
        inset: { ...pic.inset, colors: Array.from({ length: 10 }, () => "#000000"), count: 210, rects: Array.from({ length: 10 }, () => many(21)) },
        detail: { w: 280, h: 196, n: 8, count: 64 * 12 * 8, tiles: Array.from({ length: 64 }, (_x, k) => ({ x: (k % 8) * 35, y: Math.floor(k / 8) * 25, w: 35, h: 25, count: 96, rects: Array.from({ length: 12 }, () => many(8)) })) } };
      await drive(keepForTest("LostWood", "id-big", big));
      const t0 = Date.now();
      const bigBack = await drive(readForTest("LostWood", "id-big"));
      const ms = Date.now() - t0;
      log.info(`[measure] a kept picture of ${big.count + big.inset.count + big.detail.count} rectangles read back in ${ms} ms of script (sliced over frames in the game)`);
      assert.ok(bigBack && bigBack.detail.tiles.length === 64);
    },
  },

  "Hyrule Field's picture with Lake Hylia's under it (made-up map files): both read and decoded in one worker, made one picture spanning both places": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      await madeSeed(game, 31);
      game.fresh();
      game.romfs.add(MENU_FILE, bymlLE({ MapMenuParamArray: ["HyruleField", "LakeHylia"].map((a) => ({ BancName: [`${a}_Child`, `${a}_Adult`], TextureName: [`${a}_Child_00`, `${a}_Adult_00`] })) }));
      // (the field 100 x 70 texels across 200 m round 0, 0; the lake 50 x 35 across 100 m round 100, 150)
      game.romfs.add(CAPTURE_FILE, bymlLE({ MapCaptureParamArray: [{ CameraPos: { X: 0, Y: 0, Z: 0 }, Height: 200 }, { CameraPos: { X: 100, Y: 0, Z: 150 }, Height: 100 }] }));
      game.romfs.add(fieldFile("HyruleField_Child_00"), bntx(100, 70, () => voidBlock(60, 140, 70, 255)));
      game.romfs.add(fieldFile("LakeHylia_Child_00"), bntx(50, 35, () => voidBlock(40, 90, 200, 255)));
      game.enterMap("HyruleField_Child");
      await game.waitFor(() => game.logs.some((l) => l.text.startsWith("map pictures: HyruleField: ")), 3000);
      const made = game.logs.find((l) => l.text.startsWith("map pictures: HyruleField: "))!.text;
      log.info(`[measure] ${made}`);
      // (the field x -100 to 100, z -70 to 70; the lake x 50 to 150, z 115 to 185: 250 m across, its middle 25, 57.5)
      assert.match(made, /: LakeHylia_Child_00 \+ HyruleField_Child_00 decoded, \d+ x \d+ cells, 2 colours, .* middle 25, 58, 250 m across;/);
    },
  },

  "the Map tab over the game's own picture (made-up map files in the fake game's RomFS): read and decoded once in a worker, drawn under the marks, each mark where the picture has its place": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 31);
      game.fresh();
      // the map list (Kokiri Forest's: its middle at -5, -12, 300 m across) and its picture: 100 x 70 texels, a
      // see-through edge round a green ground with a brown path down its middle
      game.romfs.add(MENU_FILE, bymlLE({ MapMenuParamArray: [{ BancName: ["KokiriForest_Child", "KokiriForest_Adult"], TextureName: ["KokiriForest_Child_00", "KokiriForest_Adult_00"] }] }));
      game.romfs.add(CAPTURE_FILE, bymlLE({ MapCaptureParamArray: [{ CameraPos: { X: -5, Y: 0, Z: -12 }, Height: 300 }] }));
      game.romfs.add(fieldFile("KokiriForest_Child_00"), bntx(100, 70, (x, y) => (x === 0 || y === 0 || x === 19 || y === 13 ? voidBlock(0, 0, 0, 0)
        : x === 9 || x === 10 ? voidBlock(150, 110, 60, 255) : voidBlock(60, 140, 70, 255))));
      game.enterMap("KokiriForest_Child");
      await game.waitFor(() => game.logs.some((l) => /^checks: \d+ checks in /.test(l.text)), 600);
      game.input.tapKey("F6");
      await settle(game, 10);
      const w = game.ui.window(TRACKER_TITLE)!;
      game.ui.nav("tabNext");
      await settle(game, 10);
      await game.waitFor(() => game.logs.some((l) => /^map pictures: KokiriForest: KokiriForest_Child_00 decoded/.test(l.text)), 3000);
      const made = game.logs.find((l) => /^map pictures: KokiriForest: /.test(l.text))!.text;
      log.info(`[measure] ${made}`);
      assert.match(made, /20 x 14 cells, 2 colours, \d+ rectangles/);
      await settle(game, 5);
      const winText = (): string => game.ui.text(game.ui.tree().find((x) => x.root === w.root)!.node);
      assert.match(winText(), /The game's map of the area, read from your game; north up/);
      type Cmd = { op: string; [k: string]: unknown };
      // (the legend line over the map: the map is the second canvas)
      const canvas = drawnCanvases(game)[1];
      const draw = game.ui.canvas(canvas) as Cmd[];
      const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
      const near = (a: unknown, b: number): boolean => Math.abs(Number(a) - b) < 0.01;
      // the close-up: what the box shows between its clip and unclip; the inset after
      const c0 = draw.findIndex((c) => c.op === "clip"), c1 = draw.findIndex((c) => c.op === "unclip");
      const inBox = draw.slice(c0 + 1, c1), after = draw.slice(c1 + 1);
      const isGround = (c: Cmd): boolean => c.op === "rect" && (same(c.fill, game.ui.color("#3c8c46")) || same(c.fill, game.ui.color("#966e3c")));
      const greenish = inBox.filter((c) => c.op === "rect" && same(c.fill, game.ui.color("#3c8c46")));
      const path = inBox.filter((c) => c.op === "rect" && same(c.fill, game.ui.color("#966e3c")));
      log.info(`[measure] the close-up's ground: ${greenish.length} green, ${path.length} path rectangles, ${draw.length} commands`);
      assert.ok(greenish.length > 0, "the picture's colours drawn");
      // the ring: on the check chosen (the list's first); the close-up centred on it, ZOOM times the whole's scale
      const forest = byArea(readChecks(kept.files)).find((a) => a.name === "Kokiri Forest")!;
      const rings = inBox.filter((c) => c.op === "circle" && c.r === 13);
      const dark = (c: Cmd): boolean => same(c.stroke, game.ui.color(OUTLINE));
      assert.deepEqual(rings.map((c) => dark(c)), [true, false], "the ring: dark under, gold over");
      assert.ok(same(rings[1].stroke, game.ui.color("$focus")));
      const place = { x: -5, z: -12, size: 300 };
      const chosen = forest.checks.find((c) => {
        const p = mapPlace(c);
        if (!p) return false;
        const v = zoomView(20, 14, 600, 420, place, ZOOM, [p[0], p[2]]);
        const d = areaMap(forest.checks, 600, 420, 26, v).dots.find((x) => x.check.id === c.id)!;
        return near(rings[1].x, d.x) && near(rings[1].y, d.y);
      })!;
      assert.ok(chosen, "the ring where a check is under the close-up's view");
      const p = mapPlace(chosen)!, view = zoomView(20, 14, 600, 420, place, ZOOM, [p[0], p[2]]);
      log.info(`[measure] the close-up on ${chosen.name}: middle ${view.x.toFixed(1)}, ${view.z.toFixed(1)}, ${view.scale.toFixed(2)} px a metre`);
      assert.ok(near(view.scale, 2.5 * 2), "2.5 times the whole's 2 px a metre (300 m in 600 px)");
      // the path's cells (9 and 10 of 20 across) where the close-up's view puts them, at 75 px a cell
      const t = cellsToBox(20, 14, 600, 420, place, view);
      assert.ok(near(t.k, 75));
      assert.ok(path.every((c) => near(c.x, t.ax + 9 * t.k - SEAM) && near(c.w, 2 * t.k + 2 * SEAM)), "the path two cells wide where its cells are (grown SEAM px each side)");
      // the marks over the ground, each where the close-up has it, a dark edge under each
      const m = areaMap(forest.checks, 600, 420, 26, view);
      const lastGround = inBox.reduce((k, c, i) => (isGround(c) ? i : k), -1);
      const shapes = inBox.filter((c, k) => k > lastGround && c.r !== 13 && !(Math.abs(Number(c.r) - PIN_R) < 0.01) && !same(c.fill, game.ui.color(LINK)) && (c.op === "rect" || c.op === "circle" || (c.op === "path" && c.closed)));
      const marks = shapes.filter((c) => !dark(c));
      assert.equal(marks.length, m.dots.length, "a mark a placed check, over the ground");
      assert.equal(shapes.filter(dark).length, m.dots.length, "a dark edge a mark");
      const centre = (c: Cmd): [number, number] => (c.op === "rect" ? [Number(c.x) + Number(c.w) / 2, Number(c.y) + Number(c.h) / 2]
        : c.op === "circle" ? [Number(c.x), Number(c.y)] : (() => { const q = c.points as number[][]; return [(q[1][0] + q[3][0]) / 2, (q[0][1] + q[2][1]) / 2]; })());
      const at = marks.map(centre).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).sort();
      assert.deepEqual(at, m.dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).sort(), "the marks at the close-up's places");
      // the inset in the top-right corner: the whole small, the close-up's part outlined in cyan
      const win = after.find((c) => c.op === "rect" && same(c.stroke, game.ui.color(RING)));
      assert.ok(win && after.some(isGround), "the inset's picture and its window");
      const ib = pictureBox(20, 14, INSET_BOX.w, INSET_BOX.h, place);
      assert.ok(Number(win!.x) >= 600 - INSET_BOX.w - INSET_BOX.pad - 0.01 && near(win!.w, 600 / view.scale * ib.view.scale), "the window as wide as the close-up shows");
      // Link's point: a green triangle where he is (he is in the area's map), in the close-up and in the inset, moved live
      const tri = (): Cmd[] => (game.ui.canvas(canvas) as Cmd[]).filter((c) => c.op === "path" && same(c.fill, game.ui.color(LINK)));
      const tip = (c: Cmd): [number, number] => { const q = c.points as number[][]; return [q[0][0], q[0][1] + 9]; };
      const want = (x: number, z: number): [number, number] => [300 + (x - view.x) * view.scale, 210 + (z - view.z) * view.scale];
      game.setPlayer({ position: { x: p[0], y: p[1], z: p[2] } });
      // (his point read a frame, then the map drawn: a few frames with a seed of every kind of check)
      let lagged = 0;
      for (; lagged < 20 && !(tri().length && near(tip(tri()[0])[0], want(Math.round(p[0] * 2) / 2, 0)[0])); lagged++) await settle(game, 1);
      log.info(`[measure] Link's point drawn ${lagged} frames after he moved`);
      assert.equal(tri().length, 2, "Link in the close-up and in the inset");
      assert.ok(near(tip(tri()[0])[0], want(Math.round(p[0] * 2) / 2, 0)[0]) && near(tip(tri()[0])[1], want(0, Math.round(p[2] * 2) / 2)[1]), "at his place");
      game.setPlayer({ position: { x: p[0] + 10, y: p[1], z: p[2] } });
      for (let k = 0; k < 20 && !near(tip(tri()[0])[0], want(Math.round((p[0] + 10) * 2) / 2, 0)[0]); k++) await settle(game, 1);
      assert.ok(near(tip(tri()[0])[0], want(Math.round((p[0] + 10) * 2) / 2, 0)[0]), "moved with him");
      game.setPlayer(null);
      for (let k = 0; k < 20 && tri().length; k++) await settle(game, 1);
      assert.equal(tri().length, 0, "none when he is not there");
      game.setPlayer({ position: { x: p[0], y: p[1], z: p[2] } });
      await settle(game, 3);
      // decoded once: another tab and back draws it from memory
      game.ui.nav("tabNext"); await settle(game, 5);
      game.ui.nav("tabPrev"); await settle(game, 10);
      assert.equal(game.logs.filter((l) => /^map pictures: KokiriForest: KokiriForest_Child_00 decoded/.test(l.text)).length, 1, "decoded once");
      game.input.tapKey("F6");
      await settle(game, 10);
    },
  },

  "Manual dungeon floors filter the list and marks together and preserve the all-floors view": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data"); return; }
      const saved = await madeSeed(game, 31);
      const tree = byArea(readChecks(saved.files)).find(a => a.name === "Inside the Deku Tree")!;
      const boss = tree.checks.find(c => c.name.startsWith("Heart Container, "))!;
      const ids = tree.checks.filter(c => c !== boss).map(c => c.id);
      game.fresh();
      game.contentData({ mapParams: { InsideTheDekuTree: {
        BossRoomId: 0, Room: [{ Floor: [0] }], MinFloor: 0, Floor: [{ name: "B2" }, { name: "1F" }, { name: "2F" }],
      } }, mapFrames: { InsideTheDekuTree: {
        location: "Tree", picture: "TreeMap", left: -500, right: 500, top: -500, bottom: 500,
        floors: [{ name: "2F", main: "Upper", back: null, places: ids.slice(0, 1) },
          { name: "1F", main: null, back: null, places: ids.slice(1) },
          { name: "B2", main: "Lower", back: null, places: [] }],
      } } });
      game.enterMap("InsideTheDekuTree");
      await game.waitFor(() => game.logs.some(l => /^checks: [0-9]+ checks in /.test(l.text)), 600);
      game.input.tapKey("F6");
      await settle(game, 10);
      game.ui.nav("tabNext");
      await settle(game, 30);
      const view = () => game.ui.tree().map(w => game.ui.text(w.node)).join(" ");
      const floor = async (name: string) => {
        game.ui.activate(game.ui.find({ focusKey: "floor:" + name }));
        await settle(game, 8);
      };
      assert.ok(view().includes("All floors"), "missing manual dungeon floor selector");
      await floor("2F");
      assert.ok(view().includes("2F · 1 check") && view().includes(tree.checks[0].name));
      const images = () => game.ui.findAll({ kind: "Image" }).length;
      assert.equal(images(), 2, "native base and upper floor overlay");
      await floor("1F");
      assert.ok(view().includes("1F · " + (ids.length - 1) + " checks"));
      assert.equal(images(), 0, "previous floor left on screen");
      await floor("B2");
      assert.ok(view().includes(boss.name), "boss still selectable on its floor");
      assert.ok(game.ui.canvas(drawnCanvases(game)[1]).some(c => c.op === "text" && typeof c.text === "string" && c.text.includes("on the list only")),
        "a separate boss room has no proven point on the native picture");
      await floor("all");
      assert.ok(view().includes("All floors"));
      assert.deepEqual(game.ui.reachable({ surface: "window" }).missed.map(n => n.props?.focusKey ?? n.kind), []);
    },
  },

  "the Map tab in the game: a mark a check drawn by state, a mark clicked shown in full with Holds hidden until asked, the list beside it for the pad, faint marks on a dungeon's other floors": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 31);
      game.fresh();
      game.enterMap("KokiriForest_Child");
      await game.waitFor(() => game.logs.some((l) => /^checks: \d+ checks in /.test(l.text)), 600);
      const cs = readChecks(kept.files), areas = byArea(cs);
      const forest = areas.find((a) => a.name === "Kokiri Forest")!;
      const chest = forest.checks.find((c) => chestFlag(c))!;
      game.setFlag(chestFlag(chest)!, 1);
      await settle(game, cs.length / 8 + 40);
      game.input.tapKey("F6");
      await settle(game, 10);
      const w = game.ui.window(TRACKER_TITLE)!;
      assert.ok(w?.open);
      assert.equal(TAB_TITLES[1], "Map");
      game.ui.nav("tabNext");
      await settle(game, 10);
      const winText = (): string => game.ui.text(game.ui.tree().find((x) => x.root === w.root)!.node);
      const text = winText();
      log.info(`[measure] the Map tab: ${text.slice(0, 600)}`);
      // (no map files in this fake game: the marks alone, fitted to the checks)
      for (let k = 0; k < 20 && !/the game has no map picture of this place/.test(winText()); k++) await settle(game, 5);
      assert.match(winText(), /Where the checks are, north up \(the game has no map picture of this place\)/);
      assert.match(text, /Kokiri Forest/, "Link's area first");
      type Cmd = { op: string; [k: string]: unknown };
      const canvases = (): UiTreeNode[] => drawnCanvases(game);
      assert.equal(canvases().length, 2, "the map and its legend line over it");
      const draw = (): Cmd[] => game.ui.canvas(canvases()[1]) as Cmd[];
      log.info(`[measure] map draw list: ${draw().map((c) => c.op).join(",")}`);
      // the marks (after the ground's rect and the north arrow's path; the ring r 13 apart)
      // (after the ground's rect and the clip; the ring r 13 and an "other" mark's pin dot apart)
      // (Link's triangle apart: he is in the forest)
      const isLink = (c: Cmd): boolean => JSON.stringify(c.fill) === JSON.stringify(game.ui.color(LINK));
      // (and the dark backings under the scale and the no-place note, round-cornered 5 px, apart)
      const marks = (): Cmd[] => draw().filter((c, k) => k > 1 && c.r !== 13 && !(Math.abs(Number(c.r) - PIN_R) < 0.01) && !isLink(c) && !(c.op === "rect" && c.radius === 5) && (c.op === "rect" || c.op === "circle" || (c.op === "path" && c.closed)));
      const m = areaMap(forest.checks, 600, 420, 26);
      assert.equal(marks().length, m.dots.length, "a mark a placed check");
      // the scale's words on a dark backing drawn before them (the owner: hard to read over the picture)
      const ops = draw(), words = ops.findIndex((c) => c.op === "text" && / m$/.test(String(c.text))), back = ops.findIndex((c) => c.op === "rect" && c.radius === 5);
      assert.ok(words > 0 && back >= 0 && back < words, `the scale's backing under its words (${back}, ${words})`);
      const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
      // (Willow Woods' map's colours: green in logic, an outline not yet, a small grey dot done; the ring gold for now)
      const muted = game.ui.color("$muted"), ink = game.ui.color("$ink"), green = game.ui.color(IN_LOGIC), gold = game.ui.color("$focus");
      const small = marks().filter((c) => c.op === "circle" && c.r === 3.5);
      assert.equal(small.length, 1, "the done chest a small dot");
      assert.ok(same(small[0].fill, muted));
      const others = marks().filter((c) => c.r !== 3.5);
      log.info(`[measure] ${others.filter((c) => same(c.fill, green)).length} in logic, ${others.filter((c) => same(c.stroke, ink)).length} not yet`);
      assert.ok(others.every((c) => same(c.stroke, ink) || same(c.fill, green)), "the others not yet (an outline) or in logic (green)");
      const pins = draw().filter((c) => c.op === "circle" && Math.abs(Number(c.r) - PIN_R) < 0.01).length;
      assert.equal(pins, marks().filter((c) => c.op === "circle" && c.r === 6.5).length, "an \"other\" mark a pin's dot");
      const ring = (): Cmd | undefined => draw().find((c) => c.op === "circle" && c.r === 13);
      assert.ok(same(ring()?.stroke, gold), "the check chosen ringed (gold, until the owner chooses)");
      // a click in the map's middle: the mark there (if any within 16 px) chosen and shown in full, Holds hidden
      const before = ring();
      game.ui.click(canvases()[1]);
      await settle(game, 5);
      const i = dotAt(m.dots, 300, 210);
      if (i >= 0) {
        assert.deepEqual([ring()?.x, ring()?.y], [m.dots[i].x, m.dots[i].y], "the ring on the mark clicked");
        assert.match(winText(), new RegExp(`${m.dots[i].check.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*Warp here \\(cheat\\) moves`));
        log.info(`[measure] clicked: ${m.dots[i].check.name}`);
      } else {
        assert.deepEqual([ring()?.x, ring()?.y], [before?.x, before?.y], "no mark there: the choice stays");
        log.info("[measure] no mark in the map's middle");
      }
      // Reveal shows that check's item alone, none before
      assert.doesNotMatch(winText(), /Holds: /);
      game.ui.activate(game.ui.find({ focusKey: "reveal" }));
      await settle(game, 6);
      game.ui.activate(game.ui.find({ focusKey: "reveal:yes" }));
      for (let k = 0; k < 10 && !/Holds: /.test(winText()); k++) await settle(game, 2);
      assert.match(winText(), /Holds: /);
      // the pad: every control reached; the list beside the map, another row moves the ring
      const r = game.ui.reachable({ surface: "window" });
      const key = (n: { kind: string; props?: Record<string, unknown> }): string => `${n.kind}:${String(n.props?.focusKey ?? n.props?.label ?? "")}`;
      log.info(`[measure] Map tab reached ${r.reached.map(key).join(", ")}; missed ${r.missed.map(key).join(", ")}`);
      assert.deepEqual(r.missed.map(key), []);
      assert.ok(r.reached.some((n) => key(n) === "List:map:checks") && r.reached.some((n) => key(n) === "List:map:areas"));
      const list = game.ui.find({ focusKey: "map:checks" });
      game.ui.change(list, 0);
      await settle(game, 8);
      const r2 = ring();
      // (the next row at another place: a shop's shelves share their counter)
      let r3 = r2;
      for (let i = 1; i < 12 && r2 && r3 && r2.x === r3.x && r2.y === r3.y; i++) {
        game.ui.change(list, i);
        for (let k = 0; k < 10; k++) { await settle(game, 1); r3 = ring(); if (r3 && (r3.x !== r2.x || r3.y !== r2.y)) break; }
      }
      assert.ok(r2 && r3 && (r2.x !== r3.x || r2.y !== r3.y), "another row: the ring moves");
      // the legend: shapes and states; "another floor" only in a dungeon
      const legend = (): string[] => (game.ui.canvas(canvases()[0]) as Cmd[]).filter((c) => c.op === "text").map((c) => String(c.text));
      assert.deepEqual(legend(), ["Map: north is up", "chest", "Skulltula", "other", "in logic", "not yet", "done"]);
      const order = areaOrder(areas, "Kokiri Forest").map((a) => a.name);
      const tree = areas.find((a) => a.name === "Inside the Deku Tree")!;
      game.ui.change(game.ui.find({ focusKey: "map:areas" }), order.indexOf(tree.name));
      await settle(game, 5);
      assert.match(winText(), /Inside the Deku Tree/);
      assert.ok(legend().includes("another floor"));
      const tm = areaMap(tree.checks, 600, 420, 26);
      const rt = ring()!;
      const chosen = tm.dots.find((d) => Math.abs(d.x - Number(rt.x)) < 0.01 && Math.abs(d.y - Number(rt.y)) < 0.01)!;
      const faintWant = tm.dots.filter((d) => faintOf(d, chosen, true)).length;
      const border = game.ui.color("$border");
      const faintGot = marks().filter((c) => same(c.stroke, border) || (c.r === 3.5 && same(c.fill, border))).length;
      log.info(`[measure] the Deku Tree: ${tm.dots.length} marks, ${faintGot} faint (other floors than ${chosen.check.name})`);
      assert.equal(faintGot, faintWant);
      // kept per area: the same map while its checks are the same
      assert.equal(mapOf(forest), mapOf(forest));
      // A on a row of the list beside the map: nothing (no warp from a row: the owner, 2026-12-12; sweep.test.ts has the
      // mouse and Warp here)
      const fk = (): string => String(game.ui.nodes().find((x) => x.id === game.ui.focused().control)?.props?.focusKey ?? "");
      for (let k = 0; k < 6 && fk() !== "map:areas"; k++) { game.ui.nav(k < 3 ? "down" : "left"); await settle(game, 2); }
      game.ui.nav("right");
      await settle(game, 2);
      assert.equal(fk(), "map:checks", "Right from the areas: the checks");
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.ui.nav("confirm");
      await settle(game, 3);
      assert.equal(game.logs.filter((l) => /^(tracker: (Go there|Warp here): |go there: )/.test(l.text)).length, 0, "A on a row: no warp");
      if (game.ui.windows().some((x) => x.title === TRACKER_TITLE && x.open)) { game.input.tapKey("F6"); await settle(game, 10); }
    },
  },

  "a page kept before the tracker (no hints file) whose remake fails: the kept page shown, without hints, not an error": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await game.start();
      const before = profile.get(PAGE_KEY);
      const files: Record<string, string | null> = { ...FILES };
      delete files["rando_hints.txt"];
      const seed = 987654321;
      profile.set(PAGE_KEY, { seed, st: "st-old", fp: "fp-old", files });
      try {
        setFiles({});   // (no page shown before: another test may have left this module's)
        // (placement 63: not made by this mod, so the remake is refused, as a failing worker would)
        startChecks(seed, "st-old", "fp-old", null, { seed, settings: {}, gifts: [], placement: 63 });
        // (this module's own page: its log lines are the test's, not the game's, so it is waited for by its state)
        assert.match(tracked.why(), /Making this seed's check list/);
        await game.waitFor(() => tracked.all().length > 0 || /could not be made/.test(tracked.why()), 300);
        await game.frames(5);
        assert.equal(tracked.all().length, readChecks(files).length, "the kept page's checks");
        assert.equal(tracked.hints().length, 0, "no hints");
        assert.doesNotMatch(tracked.why(), /could not be made/);
      } finally {
        profile.set(PAGE_KEY, before as never);
      }
    },
  },

  "pure: the Items tab's cells: progressive levels in place, counts, every logic item on the grid, keys found by dungeon": {
    fake: true, run: async (_game, assert) => {
      const fam = ITEM_ROWS.flat();
      const bombs = fam.find((f) => f.name === "Bombs")!, hook = fam.find((f) => f.name === "Hookshot")!;
      const tokens = fam.find((f) => f.count)!;
      const had = (set: string[]) => (i: string): boolean => set.includes(i);
      assert.equal(levelOf(bombs, had([])), -1);
      assert.equal(levelOf(bombs, had(["Item_BombBag_Small", "Item_BombBag_Medium"])), 1);
      assert.equal(levelOf(bombs, had(["Item_BombBag_Large"])), 2, "a bigger bag given first counts");
      assert.deepEqual(cellOf(hook, had([]), () => 0), { item: "Item_Hookshot", name: "Hookshot", on: false, level: "0/2" });
      assert.deepEqual(cellOf(hook, had(["Item_Hookshot", "Item_Longshot"]), () => 0), { item: "Item_Longshot", name: "Longshot", on: true, level: "2/2" });
      assert.deepEqual(cellOf(fam[0], had(["Weapon_Sword_Kokiri"]), () => 0), { item: "Weapon_Sword_Kokiri", name: "Kokiri Sword", on: true, level: "" });
      assert.deepEqual(cellOf(tokens, had([]), (i) => (i === "Item_Token_Gold" ? 17 : 0)), { item: "Item_Token_Gold", name: "Gold Skulltula tokens", on: true, level: "17" });
      // Milk pickup history shares the bottle cell. The shield gate is
      // only active with Open Deku off, outside the fixed player settings.
      const onGrid = new Set(fam.flatMap((f) => f.levels.map((l) => l.item)));
      assert.deepEqual(LOGIC_ITEMS.filter((i) => !onGrid.has(i)).sort(), ["Item_Bottle_Milk", "Weapon_Shield_Deku"]);
      assert.ok(fam.length <= 60, `${fam.length} cells: under the 64 images a mod may show`);
      // keys: done of all by dungeon, from the checks that give them
      const cs = readChecks({ ...FILES, "dungeon_items.txt": `${H(0xa1)}|ForestTemple|Item_Dungeon_SmallKey\n${H(0xa2)}|ForestTemple|Item_Dungeon_SmallKey\n${H(0xb1)}|ForestTemple|Item_Dungeon_BossKey\n` });
      assert.deepEqual(keyRows(cs, (id) => id === H(0xa2)), [{ dungeon: "ForestTemple", small: [1, 2], boss: [0, 1] }]);
    },
  },

  "pure: every Items cell has a picture (the game's icon by its file's name, or our drawing), all of them within a mod's 16 MiB of images; the bottle's contents; a hint line's capital": {
    fake: true, run: async (_game, assert) => {
      // (the names of UI/Tex/Icon/*.bntx.zs in this PC's game, 2026-12-12, for the items the grid shows; the three of
      //  683 x 683 pixels, the rest 341 x 341; the Hammer's 1440 x 1440 is drawn by us instead)
      const ICONS = new Set(["Weapon_Sword_Kokiri", "Weapon_Sword_Master", "Weapon_Range_SlingShot", "Item_BulletBag_Medium", "Item_BulletBag_Large",
        "Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large", "Item_Bombchu", "Item_Boomerang", "Weapon_Range_Bow", "Item_Quiver_Medium",
        "Item_Quiver_Large", "Item_Arrow_Fire", "Item_DinFire", "Item_Hookshot", "Item_Longshot", "Armor_GlassTruth", "Item_Ocarina_Fairy",
        "Item_Ocarina_Time", "Item_Bottle", "Item_ZeldaLetter", "Item_Bottle_Letter", "Item_FairyBless_MPDouble", "Item_Token_Gold",
        "Armor_Child_Gauntlet_Goron", "Armor_Adult_Gauntlet_Silver", "Armor_Adult_Gauntlet_Gold", "Item_Scale_Silver", "Item_Scale_Gold",
        "Item_Wallet_Medium", "Item_Wallet_Large", "Armor_Adult_HeavyBoot", "Armor_Adult_HoverBoot", "Armor_Adult_Goron", "Armor_Adult_Zora",
        "Weapon_Shield_Mirror", ...BOTTLES.map(([b]) => b)]);
      const BIG = new Set(["Weapon_Sword_Kokiri", "Weapon_Sword_Master", "Weapon_Range_Bow"]);
      const bytes = (icon: string): number => (BIG.has(icon) ? 683 * 683 : 341 * 341) * 4;
      let most = 0;
      for (const f of ITEM_ROWS.flat()) {
        let cell = 0;
        for (const l of f.levels) {
          const p = pictureOf(l.item);
          if ("icon" in p) { assert.ok(ICONS.has(p.icon), `${l.name}: the game has an icon ${p.icon}`); cell = Math.max(cell, bytes(p.icon)); }
          else assert.ok(p.drawn.shape && /^#[0-9a-f]{6}$/.test(p.drawn.color), `${l.name}: drawn`);
        }
        most += cell;
      }
      log.info(`[measure] the grid's icons at most ${(most / 2 ** 20).toFixed(1)} MiB of a mod's 16`);
      assert.ok(most <= 15.5 * 2 ** 20, "within a mod's images, with room");
      assert.ok("drawn" in pictureOf("Item_Hammer"), "the Hammer's 7.9 MiB icon not used");
      assert.equal(Object.keys(DRAWN).filter((k) => k.startsWith("Item_Melody_")).length, 12);
      // the bottle: the first one's contents and how many
      const pouch = (m: Record<string, number>) => (i: string): number => m[i] ?? 0;
      assert.deepEqual(bottleOf(pouch({})), { item: "Item_Bottle", contents: "Empty", n: 0 });
      assert.deepEqual(bottleOf(pouch({ Item_Bottle_Fish: 1 })), { item: "Item_Bottle_Fish", contents: "Fish", n: 1 });
      assert.deepEqual(bottleOf(pouch({ Item_Bottle: 2, Item_Bottle_Fairy: 1 })), { item: "Item_Bottle_Fairy", contents: "Fairy", n: 3 });
      // a hint line: its first letter a capital
      assert.equal(hintLine("They say that the Lost Woods is on the way of the hero."), "The Lost Woods is on the way of the hero.");
      assert.equal(hintLine("They say that it is foolish to look in Hyrule Field."), "It is foolish to look in Hyrule Field.");
    },
  },

  "Bottle contents from the wheel when the pouch reads zero": (_game, assert) => {
    const wheel = (...names: string[]) => (item: string) => names.includes(item);
    const milk = "Item_Bottle_Milk", empty = "Item_Bottle", letter = "Item_Bottle_Letter";
    assert.deepEqual(bottleOf(() => 0, wheel(letter, milk)), { item: milk, contents: "Lon Lon Milk", n: 1 });
    assert.deepEqual(bottleOf(() => 0, wheel(empty, milk)), { item: milk, contents: "Lon Lon Milk", n: 2 });
    assert.equal(bottleOf(() => 0, wheel(letter)).n, 0);
    assert.equal(bottleOf(i => i === empty ? 2 : 0, wheel(empty, milk)).n, 3);
    assert.equal(bottleOf(() => 0, () => null).n, 0);
  },

  "the Items tab in the game (the pop-out box on): the shoulders switch to it, the game's own icons, dim until had, a family's level, the tokens' count": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      game.setSetting("trackerPopOut", true);   // (the pop-out box on: the window opens as ever)
      await game.start();
      game.enterMap("KokiriForest_Child");   // (in play: at the title the tracker shows only "Load a save")
      game.setHeld("Item_Quiver_Medium", 1);
      game.setHeld("Item_Melody_WaterSerenade", 1);
      game.setHeld("Item_Token_Gold", 7);
      game.setHeld("Item_Bottle_Fish", 1);
      game.setHeld("Item_Bottle", 1);
      game.input.tapKey("F6");
      await settle(game, 10);
      const w = game.ui.window(TRACKER_TITLE);
      assert.ok(w?.open);
      const hiddenItems = () => game.ui.text(game.ui.tree().find((x) => x.root === w!.root)!.node).includes("Serenade of Water");
      assert.ok(!hiddenItems(), "Items mounted behind Checks");
      game.ui.nav("tabNext");   // (the Map tab)
      await settle(game, 5);
      assert.ok(!hiddenItems(), "Items mounted behind Map");
      game.ui.nav("tabNext");
      await settle(game, 70);
      const node = game.ui.tree().find((x) => x.root === w!.root)!.node;
      const text = game.ui.text(node);
      log.info(`[measure] the Items tab: ${text.slice(0, 900)}`);
      assert.match(text, /Big Quiver\s*2\/3/, "the Bow's level: a bigger quiver counts");
      assert.match(text, /Serenade of Water/);
      assert.match(text, /Gold Skulltula tokens\s*7/);
      assert.match(text, /Hookshot\s*0\/2/);
      const all = (n: { kind: string; props?: Record<string, unknown>; children?: readonly unknown[] }): { kind: string; props?: Record<string, unknown> }[] =>
        [n, ...((n.children ?? []) as never[]).flatMap(all)];
      // (the tree keeps no Icon's props: with no seed, the Checks tab has no icon, so every Icon is a cell's)
      const icons = all(node as never).filter((n) => n.kind === "Icon");
      log.info(`[measure] ${icons.length} item icons`);
      // (every cell a picture: the game's icon, or our drawing on a Canvas where it has none a mod can show)
      const drawnCells = ITEM_ROWS.flat().filter((f) => "drawn" in pictureOf(f.levels[0].item)).length;
      const canvases = all(node as never).filter((n) => n.kind === "Canvas");
      assert.equal(icons.length + canvases.length, ITEM_ROWS.flat().length, "a picture a cell");
      assert.equal(canvases.length, drawnCells);
      assert.match(text, /Bottle: Fish\s*x2/, "the bottle's contents and count");
      // the tabs reached by the pad: back to Checks
      game.ui.nav("tabPrev");
      await settle(game, 5);
      game.ui.nav("tabPrev");
      await settle(game, 5);
      assert.match(game.ui.text(game.ui.tree().find((x) => x.root === w!.root)!.node), /No seed/);
      game.input.tapKey("F6");
      await settle(game, 10);
    },
  },

  "pure: the Hints tab's groups (the way of the hero, items, foolish) and the stones' areas": {
    fake: true, run: async (_game, assert) => {
      const hints = readHints(FILES["rando_hints.txt"]);
      assert.deepEqual(hintGroups(hints).map((g) => [g.title, g.hints.map((h) => h.area)]), [["On the way of the hero", ["the Test Tree"]],
        ["Where items are", ["Hyrule Field (Lake Hylia)", "Test Forest"]], ["Foolish to look in", ["Hyrule Field (Lake Hylia)"]]]);
      const areas = byArea(readChecks(FILES));
      assert.equal(stoneArea(areas, "TestTree"), "Inside the Test Tree");
      assert.equal(stoneArea(areas, "DeathMountainCrater"), "Death Mountain Crater");
    },
  },

  "pure: the stones heard: rando_hints.txt's stones, the one nearest Link in his map, a hint heard from any stone that says it": {
    fake: true, run: async (_game, assert) => {
      const stones = readStones(FILES["rando_hints.txt"]);
      assert.deepEqual(stones.map((x) => [x.name, x.folder, x.at]), [["STONE_1", "TestForest", [0, 0, 0]], ["STONE_2", "TestForest", [1, 0, 0]],
        ["STONE_3", "TestTree", [0, 0, 0]], ["STONE_4", "TestTree", [0, 0, 0]], ["STONE_5", "TestTree", [0, 0, 0]]]);
      assert.equal(nearestStone(stones, "TestForest_Child", { x: 1.5, y: 0, z: 0 })?.name, "STONE_2");
      assert.equal(nearestStone(stones, "TestForest_Adult", { x: -2, y: 0, z: 0 })?.name, "STONE_1");
      assert.equal(nearestStone(stones, "TestForest_Child", { x: 20, y: 0, z: 0 }), null, "none within NEAR");
      assert.equal(nearestStone(stones, "Elsewhere_Child", { x: 0, y: 0, z: 0 }), null, "another map");
      const hints = readHints(FILES["rando_hints.txt"]);
      assert.deepEqual(heardOf(hints, stones, new Set()), []);
      // STONE_2 says what STONE_1 says: either one heard, that hint shows
      assert.deepEqual(heardOf(hints, stones, new Set(["STONE_2"])).map((h) => h.stone), ["STONE_1"]);
      assert.deepEqual(heardOf(hints, stones, new Set(["STONE_1", "STONE_5"])).map((h) => h.stone), ["STONE_1", "STONE_5"]);
      assert.deepEqual(readStones(null), []);
    },
  },

  "the hints in the game: none shown at the start (the Hints tab, the areas' words, a check's \"Hint:\"), a hint once its stone is heard, gone again when an older save is loaded; all heard: by what they say, reached by the pad": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      game.setSetting("seedHints", true);
      const kept = await madeSeed(game, 31);
      game.fresh();
      game.enterMap("KokiriForest_Child");
      await game.waitFor(() => game.logs.some((l) => /^checks: \d+ checks in /.test(l.text)), 600);
      const hints = readHints(kept.files["rando_hints.txt"]), stones = readStones(kept.files["rando_hints.txt"]);
      const winText = (): string => {
        const w = game.ui.windows().find((x) => x.title === TRACKER_TITLE && x.open);
        const t = w ? game.ui.tree().find((x) => x.root === w.root) : undefined;
        return t ? game.ui.text(t.node) : "";
      };
      const ZONE_WORD = /(hint|hero|foolish)\s+\d+\s*\/\s*\d+\s*\/\s*\d+/;
      const isOpen = (): boolean => game.ui.windows().some((x) => x.title === TRACKER_TITLE && x.open);
      // (F6 tapped until the window is open, or shut: a tap now and then comes to nothing in the fake game after a map change)
      const toggle = async (open: boolean): Promise<void> => {
        for (let k = 0; k < 3 && isOpen() !== open; k++) { game.input.tapKey("F6"); await settle(game, 10); }
        assert.equal(isOpen(), open, open ? "the window opened" : "the window shut");
      };
      // (the Hints tab's words: the window opens on the tab last shown, so stepped round to it)
      const look = async (): Promise<string> => {
        await toggle(true);
        let t = winText();
        for (let k = 0; k < 4 && !/No hint heard yet|hints heard: what/.test(t); k++) { game.ui.nav("tabNext"); await settle(game, 10); t = winText(); }
        await toggle(false);
        return t;
      };
      // (a stone whose hint names an area of checks: that area's check's detail, "Hint:", is looked at in its map)
      const areas = byArea(readChecks(kept.files));
      let pick: { x: Stone; folder: string; area: string; short: string } | null = null;
      for (const x of stones) {
        const said = heardOf(hints, stones, new Set([x.name]));
        for (const ar of areas) {
          const h = hintsFor(said, ar.name)[0], c = ar.checks.find((k) => k.folder);
          if (h && c && areaHere(areas, `${c.folder}_Child`) === ar.name) { pick = { x, folder: c.folder, area: ar.name, short: hintShort(h) }; break; }
        }
        if (pick) break;
      }
      assert.ok(pick, "a stone whose hint names an area of checks");
      const { x: named, folder: there, area: thereArea, short } = pick!;
      log.info(`[measure] the detail looked at in ${thereArea}: ${named.name} says "${short}"`);
      // the "Hint:" line of the detail of the first check of the area Link is in (the Checks tab)
      const detailHint = async (): Promise<string> => {
        game.enterMap(`${there}_Child`);
        await settle(game, 5);
        await toggle(true);
        let w = winText();
        for (let k = 0; k < 4 && !(w.includes(thereArea) && /Warp here \(cheat\) moves/.test(w) && /\d+ done\s*·/.test(w)); k++) { game.ui.nav("tabNext"); await settle(game, 10); w = winText(); }
        await toggle(false);
        return !/Warp here \(cheat\) moves/.test(w) ? "(no detail)" : /Hint: (.*?)\s*(?:Holds:|Warp here \(cheat\) moves)/.exec(w)?.[1] ?? "none";
      };
      const hear = async (x: Stone): Promise<void> => {
        game.enterMap(`${x.folder}_Child`).setPlayer({ position: { x: x.at[0] + 1, y: x.at[1], z: x.at[2] } });
        await settle(game, 3);
        game.setFlag(HEARD_FLAG, 1);
        await settle(game, 4);
      };
      // the start: the Checks tab's areas carry no hint's word, the Hints tab shows none
      await toggle(true);
      const checks = winText();
      assert.doesNotMatch(checks, ZONE_WORD, "no area's hint word before a stone is heard");
      // (Checks, Map, Items, Hints: the Hints tab reached by the shoulder, a press more while the first draw settles)
      for (let k = 0; k < 6 && !/No hint heard yet|HINTS/i.test(winText().slice(0, 40)) && !/No hint heard yet/.test(winText()); k++) {
        game.ui.nav("tabNext");
        await settle(game, 10);
      }
      assert.match(winText(), new RegExp(`No hint heard yet: ${hints.length} hints`));
      await toggle(false);
      assert.equal(await detailHint(), "none", "a check's Hint: none before its stone is heard");
      // a save, then a stone heard: its hint shows (the window opens on the Hints tab again)
      game.saveGame(1);
      await settle(game, 3);
      const first = named;
      await hear(first);
      assert.ok(game.logs.some((l) => l.text === `hints: Gossip Stone ${first.name} heard`));
      const one = await look();
      log.info(`[measure] one stone heard: ${one.slice(0, 300)}`);
      assert.match(one, new RegExp(`1 of ${hints.length} hints heard`));
      assert.ok(one.includes(hintLine(first.words)), "its words");
      const heardDetail = await detailHint();
      log.info(`[measure] the detail once heard: Hint: ${heardDetail}`);
      assert.ok(heardDetail.includes(short), "the check's Hint: once heard");
      // the older save loaded: heard after it, so gone again
      game.loadSlot(1);
      await settle(game, 10);
      game.setState({ mode: "play" }).enterMap("KokiriForest_Child");   // (back in play after the load)
      await settle(game, 10);
      const back = await look();
      log.info(`[measure] after the older save: ${back.slice(0, 300)}`);
      assert.match(back, new RegExp(`No hint heard yet: ${hints.length} hints`));
      assert.equal(await detailHint(), "none", "the check's Hint: gone again with the older save");
      // every stone heard: every hint, by what it says, the areas' words back, the list reached by the pad
      for (const x of stones) await hear(x);
      game.enterMap("KokiriForest_Child");
      await settle(game, 5);
      await toggle(true);
      let text = winText();
      for (let k = 0; k < 4 && !/hints heard: what/.test(text); k++) { game.ui.nav("tabNext"); await settle(game, 10); text = winText(); }
      log.info(`[measure] the Hints tab: ${text.slice(0, 300)}`);
      assert.match(text, new RegExp(`${hints.length} of ${hints.length} hints heard`));
      assert.match(text, /ON THE WAY OF THE HERO/);
      assert.match(text, /FOOLISH TO LOOK IN/);
      assert.match(text, /Stone: /);
      const r = game.ui.reachable({ surface: "window" });
      assert.ok(r.reached.some((n) => (n.props as Record<string, unknown> | undefined)?.focusKey === "hints"), "the list reached by the pad");
      game.ui.nav("tabNext");
      await settle(game, 10);
      assert.equal(TAB_TITLES[4], "Seed");
      game.ui.nav("tabNext");   // (round to the Checks tab)
      await settle(game, 10);
      assert.match(winText(), ZONE_WORD, "the areas' hint words back");
      await toggle(false);
    },
  },

  "real game: the tracker opened for the run's pictures (the setting trackerShots), held open a minute": {
    game: true, timeout: 4800000, run: async (game, assert) => {
      // (with "background", up to 3 minutes while the Map pictures are made first)
      await game.waitFor(() => game.logs.some((l) => /^(tracker: shots ready|no seed:|new seed:)/.test(l.text)), 10800);
      const ready = game.logs.find((l) => l.text.startsWith("tracker: shots ready"));
      if (!ready) game.skip("no tracker pictures asked for, or this start made the seed");
      log.info(`[game] ${ready!.text}`);
      if (/[(,]perf[,;]/.test(ready!.text)) {
        // ("perf": its steps, 10 s each after the picture is there, then done)
        await game.waitFor(() => game.logs.some((l) => l.text === "tracker: perf: done"), 18000);
        for (const l of game.logs) if (/^(tracker: perf|map pictures)/.test(l.text)) log.info(`[game] ${l.text}`);
        assert.ok(game.logs.some((l) => l.text === "tracker: perf: done"), "the perf steps done");
        return;
      }
      if (/[(,]goall[,;]/.test(ready!.text)) {
        // ("goall": Go there to every check with a place, young then adult; about 40 minutes (W2_TIMEOUT 4800))
        await game.waitFor(() => game.logs.some((l) => l.text.startsWith("goall: done")), 60 * 60 * 78);
        for (const l of game.logs) if (/^(goall|go there): /.test(l.text) && /FAIL|done|switching|age:|no place|checks with a place|did not|could not/.test(l.text)) log.info(`[game] ${l.text}`);
        assert.ok(game.logs.some((l) => l.text.startsWith("goall: done")), "every check tried");
        return;
      }
      assert.ok(game.logs.some((l) => l.text === "tracker: opened"), "the window opened");
      // (the run's driver takes its pictures over the control bridge meanwhile)
      await game.frames(3600);
      for (const l of game.logs) if (/^tracker: /.test(l.text)) log.info(`[game] ${l.text}`);
    },
  },
} satisfies Tests;
