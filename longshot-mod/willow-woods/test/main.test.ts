// Willow Woods's tests: `Longshot.exe mod test` runs them over Longshot's fake game (no game run). Map names are made up.
import type { Tests } from "longshot/testing";
import { ammoBack, pickupAmmo, pickupExtra } from "../src/qol.ts";
import { startTier, UNREAD } from "../src/starttiers.ts";
import { AT_ONCE, atBreak, bundleBagless, isOwnPot, NO_POUCH, placesOf, potDone, potOf, takenAtOnce, takenOf } from "../src/pots.ts";
import { LIMIT, skipsFor } from "../src/skips.ts";
import { HINT_ROW, hintRows } from "../src/hints.ts";
import { areaMarks, byArea, chestFlag, pieceWords, piecesHeld, shelfDone, squareDown } from "../src/checklist.tsx";
import { bannerWords, guardLife, readDebt, takenByPouch, toPay, undoOf, type Life, type Swap } from "../src/pieces.ts";
import { counts, played, readStats } from "../src/stats.ts";
import { barHeight, barOf, isFoe } from "../src/health.ts";
import { bossName, heartsOf, shareOf } from "../src/bossbar.tsx";
import { doorOpens } from "../src/timedoor.ts";
import { bottleBySave, bagForLying, bagNeeded, bombsTakenBagless, bombsHeldBack, bottleCount, holderFix, skullAt, SKULL_NEAR, skullDungeonAt, DUNGEON_NEAR, bundleTouched, bundleRefused, FULL_TOUCH, FULL_WAIT_MS } from "../src/holders.ts";
import { dungeonRows } from "../src/dungeonitems.ts";
import { dueAgain, goneHow, WAIT } from "../src/keep.ts";
import { locationOf } from "../src/visited.ts";
import { atOrPast, dueMarks } from "../src/played.ts";
import { strayArrows } from "../src/arrows.ts";
import { isTrip } from "../src/pedestal.ts";
import { afterPress, ageMap, ANSWER, atSword, PULL_SPOT, SWORD } from "../src/swordpull.ts";
import { libOf, pickSource, waitVerdict, WAIT_IN_PLAY, type Reader, type SeedLib } from "../src/seedfiles.ts";
import { gives, saleOf, shopAt, type Have as SaleHave, type ShelfCheck } from "../src/sales.ts";
import { afterWords, inLogic, missingWords, wayHeld, type Have } from "../src/logic.ts";
import { RECORD_KEYS, fromMenuSave, markOf, sameGameHandedOver, toRestore } from "../src/records.ts";
import { strands, inFolder, mapFor, SETTLE_SAME, SETTLE_TRAVEL, yawTo } from "../src/goto.ts";
import { startWin, WON_FLAG } from "../src/win.ts";
import { shown } from "../src/junk.ts";
import { bossesFoundIn, doorLine, doorsFoundIn, inBossRoom, type Door } from "../src/doors.ts";
import { checkOfLabel, mapSpot, fit, mapChecks, markShape, pictureRect, picturesFor, placed, spread, type MapCheck, type Picture } from "../src/areamap.tsx";
import { bossDungeon, look, rodeOut, warpOutDoor, warpOutPlace } from "../src/warp.ts";
import { chestOpened, dropFix, FAMILIES, familyOf, level, netGives, nextOf, ruleGives } from "../src/progressive.ts";
import { mapOfFile, parsePlan, planText, shelfActor } from "../src/shelfplan.ts";
import { planFor, swapsFor } from "../src/shelves.ts";
import { BOSS_GO, bossPlace, roomOf, sentHere } from "../src/bosses.ts";
import { adds, away, dungeonOf, itemOf, keyFlag } from "../src/keys.ts";
import { giftsNow, hasMagic, jarsFor, meterFor } from "../src/magic.ts";
import { atWall, fresh, JABU_DOOR, look as jabuLook, type Jabu } from "../src/jabu.ts";
import { areaHint, hintArea, HEARD_FLAG, nearestStone, type Hint } from "../src/hints.ts";
import { counted, decide, isStale, OWN, seedOfKey, tellWords } from "../src/staleguard.ts";
import { isFall, isSkullDrop, nextYaw, offSoil, SOIL_OFF, standFor, TURN } from "../src/spin.ts";
import { giftFor, NEAR as GIFT_NEAR, sameGive, swapOf, type Gift } from "../src/gifts.ts";

export default {

  "Square marks a check junk once a press (the owner 2026-12-08: as Willow Woods's Tracker)": (game, assert) => {
    assert.ok(squareDown(true, false), "pressed");
    assert.ok(!squareDown(true, true), "held: once");
    assert.ok(!squareDown(false, true) && !squareDown(false, false), "let go");
  },

  "a pot's falling pick-up turns as it lies (bug 211, the owner 2026-12-08: the skull token from a pot doesn't move)": (game, assert) => {
    assert.ok(isFall("Obj_Token_Gold_Fall") && isFall("Item_Bottle_Milk_Fall"));
    assert.ok(!isFall("Obj_Token_Gold") && !isFall("Obj_Rupee_Green") && !isFall("") && !isFall(null), "the game's own");
    // (the game's own arrows, a pot's: the owner 2026-12-08, "the way they are makes them hard to see")
    assert.ok(isFall("Obj_ArrowBundle_Medium") && isFall("Obj_ArrowBundle_Large"), "the game's arrows stood and turned");
    assert.deepEqual(standFor("Item_Boomerang_Fall"), { pitch: 90, roll: 0, lift: 0.2 });
    assert.deepEqual(standFor("Item_Range_SlingShot_Fall"), { pitch: 0, roll: 90, lift: 0.2 });
    assert.deepEqual(standFor("Item_Key_Small_Fall"), { pitch: 0, roll: 0, lift: 0 }, "the rest stand as they are");
    assert.equal(nextYaw(0, 1), TURN);
    assert.equal(nextYaw(350, 20 / TURN), 10, "kept within a turn");
    // (a Gold Skulltula's drop: the owner 2026-12-08, "The stick from a gold skull also doesnt spin")
    const spot = [{ at: { x: 10, y: 5, z: 0 }, ago: 30 }], link = { x: 0, y: 0, z: 0 };
    assert.ok(isSkullDrop("Item_DekuStickBundle_Small", { x: 10, y: 4, z: 0.5 }, link, spot, true), "a new item where it was");
    assert.ok(!isSkullDrop("Item_DekuStickBundle_Small", { x: 10, y: 4, z: 0.5 }, link, spot, false), "one there before");
    assert.ok(!isSkullDrop("Weapon_Sword_Kokiri", { x: 0.3, y: 1, z: 0 }, link, [{ at: { x: 0, y: 1, z: 0 }, ago: 30 }], true), "at Link's hands");
    assert.ok(!isSkullDrop("Item_DekuStickBundle_Small", { x: 20, y: 4, z: 0 }, link, spot, true), "far from it");
    assert.ok(!isSkullDrop("Item_DekuStickBundle_Small", { x: 10, y: 4, z: 0 }, link, [{ at: spot[0].at, ago: 60 * 60 }], true), "long after");
    assert.ok(!isSkullDrop("Obj_Token_Gold", { x: 10, y: 4, z: 0 }, link, spot, true), "the token turns of its own");
  },

  "another seed's grant given again (the owner 2026-12-08, Longshot's shared grant file): taken back, Link's own kept": (game, assert) => {
    assert.equal(seedOfKey("start:588951809:Item_Hookshot"), "588951809");
    assert.equal(seedOfKey("start:588951809:Item_NutBag_Small:ammo:bagged"), "588951809");
    assert.equal(seedOfKey("pedestal:20261208"), "20261208");
    assert.equal(seedOfKey("holder:1344950611:Item_NutBag_Small"), "1344950611");
    assert.equal(seedOfKey(null), null);
    assert.equal(seedOfKey("-"), null);
    assert.ok(isStale({ mod: OWN, key: "start:588951809:Item_Hookshot" }, "1344950611"));
    assert.ok(!isStale({ mod: OWN, key: "start:1344950611:Item_Hookshot" }, "1344950611"), "this seed's");
    assert.ok(!isStale({ mod: "someone/else", key: "start:588951809:Item_Hookshot" }, "1344950611"), "another mod's");
    assert.ok(!isStale({ mod: OWN, key: null }, "1344950611"), "no key: nothing known");
    assert.ok(!isStale({ mod: null, key: null }, "1344950611"), "the game's own");
    assert.ok(counted("Item_DekuNut", 20) && counted("Item_Arrow_Normal", 1) && counted("Item_Bomb", 1));
    assert.ok(!counted("Item_NutBag_Small", 1) && !counted("Item_Hookshot", 1) && !counted("Item_Quiver_Small", 1));
    assert.equal(decide("Item_DekuNut", 20, true, true), "take", "ammo: what was added is taken");
    assert.equal(decide("Item_Hookshot", 1, true, null), "keep", "held as the game last saved");
    assert.equal(decide("Item_Hookshot", 1, null, true), "keep", "held a moment ago");
    assert.equal(decide("Item_Hookshot", 1, false, null), "take");
    assert.equal(decide("Item_Hookshot", 1, null, false), "take");
    assert.equal(decide("Item_Hookshot", 1, null, null), "tell", "nothing known: said, left");
    assert.ok(tellWords("Item_NutBag_Small", "x").includes("NutBag Small"));
  },

  "the pedestal's trip: a child turned adult in the Market's folder": (game, assert) => {
    assert.ok(isTrip("child", "adult", "Market_Adult_Field"));
    assert.ok(!isTrip("adult", "child", "Market_Child_Field"), "back to a child");
    assert.ok(!isTrip(null, "adult", "Market_Adult_Field"), "a save loaded as an adult");
    assert.ok(!isTrip("child", "adult", "HyruleField_Adult"), "elsewhere");
  },

  "sword: a press the game does not answer at the Master Sword switches the age": (game, assert) => {
    assert.ok(atSword("Market_Child", PULL_SPOT.x, PULL_SPOT.z), "the pull's own spot");
    assert.ok(atSword("Market_Adult", SWORD.x, SWORD.z - 1.2), "beside it");
    assert.ok(!atSword("Market_Child", SWORD.x, SWORD.z + 3), "across the room");
    assert.ok(!atSword("HyruleField_Child", SWORD.x, SWORD.z), "another map at the same place");
    assert.ok(!atSword(null, SWORD.x, SWORD.z), "no map");
    assert.equal(afterPress(0.2, "play", true), "wait", "the game given its moment");
    assert.equal(afterPress(ANSWER, "play", true), "switch", "no answer: the age switched");
    assert.equal(afterPress(0.3, "movie", true), "cancel", "its own scene began (the story's drawing at Step06)");
    assert.equal(afterPress(ANSWER, "play", false), "cancel", "Link walked away");
    assert.ok(ageMap("Market_Adult", "adult") && ageMap("Market_Child", "child"));
    assert.ok(!ageMap("Market_Child", "adult"), "the age's flag set, its map not loaded yet: not put back there");
  },

  "holders: a bow or Slingshot gets its holder, bombs wait for the bag, a filled bottle is a bottle": (game, assert) => {
    const have = (h: Record<string, number>) => (n: string) => h[n] ?? 0;
    assert.deepEqual(holderFix(have({ Item_Range_Bow: 1 })).give, ["Item_Quiver_Small"]);
    assert.deepEqual(holderFix(have({ Item_Range_Bow: 1, Item_Quiver_Medium: 1 })).give, [], "a quiver held");
    assert.deepEqual(holderFix(have({ Weapon_Range_SlingShot: 1 })).give, ["Item_BulletBag_Small"]);
    assert.equal(holderFix(have({ Item_Bomb: 10 })).bombs, 10, "no bag");
    assert.equal(holderFix(have({ Item_Bomb: 10, Item_BombBag_Small: 1 })).bombs, 0);
    assert.ok(holderFix(have({ Item_Bottle_Milk: 1 })).bottle);
    assert.ok(!holderFix(have({})).bottle);
    assert.deepEqual(holderFix(() => null), { give: [], bombs: 0, bottle: false }, "not known");
  },

  "bug 134: health bars for enemies alone, not a pot, a rock or a cracked wall": (game, assert) => {
    assert.ok(isFoe("Enemy_Keese") && isFoe("Enemy_DungeonBoss_Gohma") && isFoe("Enemy_MiddleBoss_DarkLink"));
    assert.ok(!isFoe("WallCrack") && !isFoe("Obj_Pot") && !isFoe("Player"));
  },

  "bug 200: an adult on the fountain's mark goes into Jabu-Jabu's belly, and out at its entrance wall": (game, assert) => {
    const F = "ZoraFountain_Adult", B = "InsideJabuJabuBelly";
    const run = (map: string, age: string, at: [number, number, number][], s: Jabu = fresh()) => {
      const sends: (string | undefined)[] = [];
      for (const p of at) { const r = jabuLook(s, map, age, p); s = r.s; sends.push(r.send); }
      return { sends, s };
    };
    const door: [number, number, number] = [JABU_DOOR[0], JABU_DOOR[1], JABU_DOOR[2]];
    assert.deepEqual(run(F, "adult", [door, door]).sends, [undefined, undefined], "arriving on the mark: not armed");
    assert.deepEqual(run(F, "adult", [[20, 103, -24.5], door]).sends, [undefined, "in"], "away, then on it");
    assert.deepEqual(run(F, "adult", [[20, 103, -24.5], door, door]).sends, [undefined, "in", undefined], "once");
    assert.deepEqual(run(F, "adult", [[20, 103, -24.5], [16, 103.25, -24.5]]).sends, [undefined, undefined], "2 m off");
    assert.deepEqual(run("ZoraFountain_Child", "child", [[20, 103, -24.5], door]).sends, [undefined, undefined], "a child");
    assert.deepEqual(run(F, "child", [[20, 103, -24.5], door]).sends, [undefined, undefined], "a child in the adult's map");
    const start: [number, number, number] = [-0.2, 90.1, -1.5], wall: [number, number, number] = [-0.3, 90.2, -7.6];
    assert.ok(atWall(wall) && !atWall(start) && !atWall([10, 90.2, -7.6]));
    assert.deepEqual(run(B, "adult", [wall, wall, wall]).sends, [undefined, undefined, undefined], "the first scene leaves him at the wall: not armed");
    assert.deepEqual(run(B, "adult", [start, start, wall, wall]).sends, [undefined, undefined, undefined, undefined], "two looks in: not armed");
    assert.deepEqual(run(B, "adult", [start, start, start, wall, wall]).sends, [undefined, undefined, undefined, undefined, "out"]);
    assert.deepEqual(run(B, "adult", [start, start, start, wall, start, wall]).sends.includes("out"), false, "two looks in a row at the wall");
    assert.deepEqual(run(B, "child", [start, start, start, wall, wall]).sends.includes("out"), false, "a child: the game's own way");
    const armed = run(F, "adult", [[20, 103, -24.5]]).s;
    assert.equal(jabuLook(armed, B, "adult", door).s.armed, false, "another map: afresh");
  },

  "a health bar sits over the top of its enemy's body, not at a fixed height (the owner, 2026-12-08: a ReDead's)": (game, assert) => {
    assert.ok(Math.abs(barHeight(100, 102.2)! - 2.55) < 1e-9, "a ReDead 2.2 m tall: over its head");
    assert.equal(barHeight(100, 100.1), 0.6, "a low one: not inside the ground");
    assert.equal(barHeight(100, null), null, "its body not hit: the fixed height");
    assert.equal(barHeight(100, 99), null, "a hit under its place");
  },

  "bug 87: a Deku Nut or Stick bundle lying by Link with no bag brings the bag": (game, assert) => {
    const have = (h: Record<string, number>) => (n: string) => h[n] ?? 0;
    assert.equal(bagForLying(["Pot", "TBox_DekuNutBundle_Fall"], have({})), "Item_NutBag_Small");
    assert.equal(bagForLying(["Item_DekuStickBundle_Small"], have({})), "Item_StickBag_Small");
    assert.equal(bagForLying(["TBox_DekuNutBundle"], have({ Item_NutBag_Small: 1 })), null, "a bag held");
    assert.equal(bagForLying(["Obj_DekuNut", "Item_NutBag_Small"], have({})), null, "no bundle");
    // (bug 244: a Gold Skulltula's bombs touched with no Bomb Bag stayed on the screen: taken, nothing given)
    assert.ok(bombsTakenBagless("Item_BombBundle_Small", 0.6, 0.2, have({})), "touched, no bag");
    assert.ok(!bombsTakenBagless("Item_BombBundle_Small", 1.8, 0.2, have({})), "not touched yet");
    assert.ok(bombsTakenBagless("Item_BombBundle_Small", 0.5, 3.0, have({})), "hanging on a tree over Link (a Gold Skulltula's, the owner's picture)");
    assert.ok(!bombsTakenBagless("Item_BombBundle_Small", 0.5, 6.0, have({})), "far over him: another floor");
    assert.ok(!bombsTakenBagless("Item_BombBundle_Small", 0.5, -3.0, have({})), "far under him");
    assert.ok(!bombsTakenBagless("Item_BombBundle_Small", 0.6, 0.2, have({ Item_BombBag_Small: 1 })), "a bag: the game takes it");
    assert.ok(!bombsTakenBagless("Obj_Bomb", 0.3, 0, have({})) && !bombsTakenBagless("Shop_BombBundle_Small", 0.3, 0, have({})), "a live bomb, a shelf");
  },

  "a bean-soil Gold Skulltula's drop is moved off the soil, where only the soil's Check was offered (bug 268)": (game, assert) => {
    const soil = { x: -12.1, y: 103.2, z: -12.5 };
    const on = { x: -11.55, y: 103.49, z: -12.73 };
    const to = offSoil(on, [soil], { x: -12.1, y: 103.3, z: -12.2 });
    assert.ok(to && Math.abs(Math.hypot(to.x - soil.x, to.z - soil.z) - SOIL_OFF) < 1e-9 && to.y === on.y && to.x > soil.x, "Link on the soil: along x");
    const away = offSoil(on, [soil], { x: -12.1, y: 103.3, z: -16.5 })!;
    assert.ok(Math.abs(away.x - soil.x) < 1e-9 && Math.abs(away.z - (soil.z - SOIL_OFF)) < 1e-9, "toward Link standing off it");
    assert.equal(offSoil({ x: -9, y: 103.5, z: -12.5 }, [soil], null), null, "not on the soil: left where it lies");
    assert.equal(offSoil(on, [], null), null);
  },
  "a Gold Skulltula's bombs taken with no bag: its check found by where they hang (bug 267)": (game, assert) => {
    const list = [{ id: "a", folder: "LostWood", at: [14.5, 105.9, -56.4] as const }, { id: "b", folder: "LostWood", at: [17.0, 105.9, -56.4] as const },
      { id: "c", folder: "KokiriForest", at: [14.5, 105.9, -56.4] as const }];
    assert.equal(skullAt(list, "LostWood_Child", { x: 14.8, y: 105.5, z: -56.0 }), "a", "the nearest of the map's");
    assert.equal(skullAt(list, "LostWood_Child", { x: 16.8, y: 105.9, z: -56.4 }), "b");
    assert.equal(skullAt(list, "KokiriForest", { x: 14.5, y: 105.9, z: -56.4 }), "c", "another map's is never it");
    assert.equal(skullAt(list, "LostWood_Child", { x: 14.5, y: 105.9 - SKULL_NEAR - 1, z: -56.4 }), null, "too far: a bundle of something else");
    assert.equal(skullAt(list, null, { x: 14.5, y: 105.9, z: -56.4 }), null);
  },
  "a Gold Skulltula's bundle the game leaves lying with its bag full is taken for its check (Willow Woods's bug 136)": (game, assert) => {
    assert.ok(bundleTouched("Item_BombBundle_Small", 0.3, 0.2) && bundleTouched("TBox_DekuNutBundle", 0.4, -0.5) && bundleTouched("Item_DekuStickBundle_Small", 0, 0));
    assert.ok(!bundleTouched("Item_BombBundle_Small", 0.3, 2.5), "hanging over him, out of reach: not refused, never tried");
    assert.ok(!bundleTouched("Item_BombBundle_Small", FULL_TOUCH + 0.2, 0), "beside him: not stood in");
    assert.ok(!bundleTouched("Item_Bottle", 0, 0) && !bundleTouched("Obj_Bomb", 0, 0), "no bundle");
    assert.ok(!bundleRefused(undefined, 5000) && !bundleRefused(1000, 1000 + FULL_WAIT_MS - 1) && bundleRefused(1000, 1000 + FULL_WAIT_MS),
      "taken by the mod only once the game has had its time");
  },
  "Go there takes no young Link to the Haunted Wasteland: he could not travel out again (bug 279)": (game, assert) => {
    assert.ok(strands("HountedWasteland", "child") && !strands("HountedWasteland", "adult") && !strands("HyruleField", "child"));
  },
  "the records are put back after a pause-menu save, never after a load through the title (bug 282)": (game, assert) => {
    const copies = new Map<string, unknown>([["keysGiven", ["a"]], ["pedestal", true], ["pots", ["p"]]]);
    const now = (k: string): unknown => (k === "pots" ? ["p", "q"] : null);
    assert.deepEqual(toRestore("paused", copies, now), ["keysGiven", "pedestal"], "a menu Save: the ones handed over empty");
    assert.deepEqual(toRestore("title", copies, now), [], "a Load goes through the title: another playthrough's");
    const M = markOf("1305684517", "200.12.0");
    const kept = { mark: M, records: { pots: ["a"], pedestal: true, heartDebt: null, other: 1 } };
    const empty = (): unknown => null;
    assert.deepEqual(fromMenuSave(kept, M, empty), ["pots", "pedestal"], "the same save: its records put back (bug 282 through a restart)");
    assert.deepEqual(fromMenuSave(kept, markOf("1305684517", "210.12.0"), empty), [], "another save in that slot since: nothing put back");
    assert.deepEqual(fromMenuSave(kept, null, empty), [], "the mark unread: nothing put back");
    assert.deepEqual(fromMenuSave(kept, M, (k) => (k === "pots" ? ["b"] : null)), ["pedestal"], "a record the slot has is kept as it is");
    assert.deepEqual(fromMenuSave(kept, M, (k) => (k === "pots" ? [] : null)), ["pots", "pedestal"], "a record started empty at the load is put back");
    // (the review of 6a987f71, F2: another seed's playthrough with the same rupees and hearts is another save)
    assert.deepEqual(fromMenuSave(kept, markOf("42", "200.12.0"), empty), [], "another seed, the same Link: nothing put back");
    assert.equal(markOf(null, "200.12.0"), null, "the seed not read yet: no mark");
    assert.equal(markOf("42", null), null, "Link unread: no mark");
    assert.deepEqual(fromMenuSave({ caption: "200.12.0", records: { pots: ["a"] } }, markOf("42", "200.12.0"), empty), [], "a copy kept before the seed was in the mark: never used");
    // (F3: a save.loaded seen paused puts this session's copies back only into the game they are of)
    assert.ok(sameGameHandedOver("paused", M, M), "a menu Save handing the same game over");
    assert.ok(!sameGameHandedOver("paused", M, markOf("1305684517", "50.12.0")), "a menu Load of an older save seen paused: a load through the title");
    assert.ok(sameGameHandedOver("paused", null, M), "nothing copied yet: the hand-over as before");
    assert.ok(sameGameHandedOver("paused", M, null), "the mark unread at the hand-over: the copies put back as before (the review of 7dbb904d)");
    assert.ok(!sameGameHandedOver("title", M, M), "a load through the title");
    assert.deepEqual(toRestore("play", copies, now), []);
    assert.deepEqual(toRestore(null, copies, now), []);
    assert.ok(RECORD_KEYS.includes("keysGiven") && RECORD_KEYS.includes("pedestal") && RECORD_KEYS.length === 11 && RECORD_KEYS.includes("heartDebt"));
  },
  "a Gold Skulltula's dungeon item: its check found by where Link takes it (the map's was never ticked)": (game, assert) => {
    const MAP = "Item_Dungeon_Map_ForestTemple";
    const list = [{ id: "a", folder: "LostWood", at: [10.9, 99.8, -52.1] as const, dungeon: MAP }, { id: "b", folder: "LostWood", at: [12.0, 99.8, -52.1] as const },
      { id: "c", folder: "KokiriForest", at: [10.9, 99.8, -52.1] as const, dungeon: MAP },
      { id: "d", folder: "LostWood", at: [12.5, 99.8, -52.1] as const, dungeon: "Item_Dungeon_Compass_ShadowTemple" }];
    assert.equal(skullDungeonAt(list, "LostWood_Child", { x: 12.7, y: 99.9, z: -52.1 }, MAP), "a", "1.8 m off its bean soil; not a nearer Skulltula that holds another item");
    assert.equal(skullDungeonAt(list, "KokiriForest", { x: 10.9, y: 99.8, z: -52.1 }, MAP), "c");
    assert.equal(skullDungeonAt(list, "LostWood_Child", { x: 12.5, y: 99.8, z: -52.1 }, "Item_Dungeon_SmallKey_ForestTemple"), null, "a chest's key opened beside a Skulltula holding a compass is not the Skulltula's");
    assert.equal(skullDungeonAt(list, "LostWood_Child", { x: 10.9 + DUNGEON_NEAR + 1, y: 99.8, z: -52.1 }, MAP), null, "too far");
    assert.equal(skullDungeonAt(list, null, { x: 10.9, y: 99.8, z: -52.1 }, MAP), null);
  },

  "the Checks page's dungeon items: keys held and found, the Boss Key, Map and Compass held": (game, assert) => {
    const flags: Record<string, number> = { "DungeonInfo.ForestTemple.SmallKeyNum": 2, "DungeonInfo.ForestTemple.IsGetBossKey": 1,
      "DungeonInfo.ForestTemple.IsGetCompass": 1, "DungeonInfo.InsideTheDekuTree.IsGetMap": 1 };
    const rows = dungeonRows((f) => flags[f] ?? 0, (d) => (d === "ForestTemple" ? { got: 3, all: 5 } : { got: 0, all: 0 }));
    const of = (f: string) => rows.find((r) => r.key === f)!;
    assert.equal(of("ForestTemple").value, "2 keys (3 of 5 found), Boss Key, Compass");
    assert.ok(of("ForestTemple").any);
    assert.equal(of("InsideTheDekuTree").value, "Map", "no keys asked of a dungeon that has none");
    assert.ok(!of("FireTemple").any, "nothing held, nothing found: shown as not yet");
    assert.equal(rows.length, 12);
  },

  "a chest's bombs with no bag give no bombs (the game would add its own Bomb Bag with them); with a bag, bombs": (game, assert) => {
    assert.ok(bombsHeldBack(0), "no bag: the rule on");
    assert.ok(!bombsHeldBack(1), "a bag: bombs as the game gives them");
  },

  "a magic arrow's got flag with none held is put out, unless a shelf uses it (bug 252)": (game, assert) => {
    const ICE = "IsGet.Pouch_Range_BowAndArrow_Ice", FIRE = "IsGet.Pouch_Range_BowAndArrow_Fire";
    const set = (f: string) => f === ICE || f === FIRE;
    assert.deepEqual(strayArrows(set, () => 0, new Set([FIRE])), [ICE], "Ice put out; Fire is a shelf's");
    assert.deepEqual(strayArrows(set, (i) => (i === "Item_Arrow_Ice" ? 1 : 0), new Set([FIRE])), [], "real Ice Arrows held");
    assert.deepEqual(strayArrows(set, () => null, new Set()), [], "the pouch unknown: left");
  },

  "Saria's goodbye, passed over, is marked played once her gift's scene is (bug 253)": (game, assert) => {
    const save = (m: Record<string, boolean>) => (s: string) => (s in m ? m[s] : null);
    assert.deepEqual(dueMarks(save({ Dm_Kokiri_0150: false, Dm_Kokiri_0155: true })), ["Dm_Kokiri_0150"], "the gift played: the goodbye too");
    assert.deepEqual(dueMarks(save({ Dm_Kokiri_0150: false, Dm_Kokiri_0155: false })), [], "not yet at the bridge");
    assert.deepEqual(dueMarks(save({ Dm_Kokiri_0150: true, Dm_Kokiri_0155: true })), [], "already marked");
    assert.deepEqual(dueMarks(save({})), [], "no such flags");
  },

  "other passed-over scenes a map waits on are marked played by the flag or quest step after them": (game, assert) => {
    const none = () => false;
    assert.deepEqual(dueMarks(none, (f) => f === "Dm_Kokiri_0050_After_Near_End"), ["Dm_Kokiri_0050"], "after the Deku Tree");
    assert.deepEqual(dueMarks(none, () => false, (q) => (q === "Get_StoneOfFire" ? "KokiriForestFire" : null)), ["Dm_Goron_0020"], "past Darunia's room");
    assert.deepEqual(dueMarks(none, () => false, (q) => (q === "Get_StoneOfFire" ? "GoronCityDarniaTalk" : null)), [], "not yet");
    assert.deepEqual(dueMarks(none, () => false, (q) => (q === "Goto_HyruleCastle" ? "Complete" : null)), ["Dm_HrlField_0010"], "the quest done");
    assert.equal(atOrPast(null, "Step02", ["Step01", "Step02"]), false);
    assert.equal(atOrPast("Step07_00", "Step07", ["Step06", "Step07", "Step07_00"]), true);
  },

  "the area Link is in is the one marked visited, for its minimap (bug 251)": (game, assert) => {
    assert.equal(locationOf("Graveyard_Child", 0, 0), "Graveyard");
    assert.equal(locationOf("HyruleField_Child", 50, 50), "HyruleField", "the field itself");
    assert.equal(locationOf("HyruleField_Adult", -205, 560), "LakeHylia", "the lake, in the field's map");
    assert.equal(locationOf("HyruleField_Child", -80, 230), "LonLonRanch", "the ranch, inside its walls");
    assert.equal(locationOf("GanonCastle_Adult", 0, 0), "HyruleCastle", "Ganon's Castle's grounds are Hyrule Castle's");
    assert.equal(locationOf("InsideJabuJabuBelly", 0, 0), "InsideJabuJabuBelly", "a dungeon");
    assert.equal(locationOf("ChamberOfSages", 0, 0), null, "no visited flag");
    assert.equal(locationOf(null, 0, 0), null);
  },

  "a pot's item the game takes away from the ground is made again; one Link picked up or caught is not (bug 249)": (game, assert) => {
    const at = { x: 10, y: 0, z: 10 };
    assert.equal(goneHow(at, { x: 12, y: 5, z: 11 }), "taken", "Link at it (a little above): picked up");
    assert.equal(goneHow(at, { x: 30, y: 0, z: 10 }), "vanished", "Link across the room: the game took it");
    const g = [{ file: "Item_BossKey_Fall", at, again: 0, since: 100 }, { file: "Item_Boomerang_Fall", at, again: 0, since: 100 }];
    assert.equal(dueAgain(g, 100 + WAIT - 0.5, () => false).length, 0, "waits for a pouch add first");
    const added = (file: string) => file === "Item_Boomerang_Fall";
    assert.deepEqual(dueAgain(g, 100 + WAIT, added).map((x) => x.file), ["Item_BossKey_Fall"], "the caught Boomerang reached the pouch: only the key is made again");
  },

  "bug 156: a bottle counts for the Tracker by its got flag or any bottle held (Longshot reads Item_Bottle as 0)": (game, assert) => {
    const none = () => 0;
    assert.equal(bottleCount(1, none), 1, "the flag alone");
    assert.equal(bottleCount(0, (n) => (n === "Item_Bottle_Milk" ? 1 : 0)), 1, "a filled bottle");
    assert.equal(bottleCount(0, none), 0);
    assert.equal(bottleCount(null, () => null), 0, "not known");
  },

  "a mod's nuts or sticks with no bag bring the first bag (the ranch piece's nuts were 0/0, 2026-12-07)": (game, assert) => {
    const have = (h: Record<string, number>) => (n: string) => h[n] ?? 0;
    assert.equal(bagNeeded("TBox_DekuNutBundle", have({})), "Item_NutBag_Small");
    assert.equal(bagNeeded("Item_DekuNut", have({})), "Item_NutBag_Small");
    assert.equal(bagNeeded("Item_DekuStickBundle_Small", have({})), "Item_StickBag_Small");
    assert.equal(bagNeeded("TBox_DekuNutBundle", have({ Item_NutBag_Medium: 1 })), null, "a bag held");
    assert.equal(bagNeeded("Item_NutBag_Small", have({})), null, "the bag itself");
    assert.equal(bagNeeded("Item_Bomb", have({})), null, "not nuts or sticks");
  },

  "the Door of Time by the Song of Time: the song and either ocarina": (game, assert) => {
    const have = (h: Record<string, number>) => (n: string) => h[n] ?? 0;
    assert.ok(doorOpens(have({ Item_Melody_TimeSong: 1, Item_Ocarina_Fairy: 1 })));
    assert.ok(doorOpens(have({ Item_Melody_TimeSong: 1, Item_Ocarina_Time: 1 })));
    assert.ok(!doorOpens(have({ Item_Melody_TimeSong: 1 })), "no ocarina");
    assert.ok(!doorOpens(have({ Item_Ocarina_Time: 1 })), "no song");
    assert.ok(!doorOpens(() => null), "not known");
  },


  "bug 229: the banner says the seed's item's own words, its tags out, else its name": (game, assert) => {
    assert.equal(bannerWords("You got a {color:highlight}red rupee{/color}!{page}That's twenty\nrupees!", "Red Rupee", "TBox_Rupee_Red"),
      "You got a red rupee! That's twenty rupees!");
    assert.equal(bannerWords("Braces {{like this}}", null, "X"), "Braces {like this}");
    assert.equal(bannerWords(null, "Deku Nuts", "Item_Nut"), "You got Deku Nuts!", "no words: its name");
    assert.equal(bannerWords("  ", null, "Item_Nut"), "You got Item_Nut!", "nothing known: its game name");
  },
  "a bottle known by the save: Talon's milk, or Ruto's Letter shown to King Zora (bug 261)": (game, assert) => {
    const f = (set: Record<string, number>) => (n: string) => set[n] ?? 0;
    assert.ok(bottleBySave(f({ "IsGet.Item_Bottle_Letter": 1, "HavePlayedEvent.Dm_Zora_0020": 1 })), "the owner's save");
    assert.ok(!bottleBySave(f({ "IsGet.Item_Bottle_Letter": 1 })), "the letter alone (the lake's, maybe taken back): no");
    assert.ok(bottleBySave(f({ "IsGet.Item_Bottle_Milk": 1 })));
    assert.ok(!bottleBySave(f({})));
  },
  "a heard hint is drawn in rows of its own, none longer than HINT_ROW (bug 259: a wrapped line was drawn over)": (game, assert) => {
    const rows = hintRows("They say that a Bomb Bag can be found in Zora's Domain.");
    assert.deepEqual(rows, ["They say that a Bomb Bag can be found in", "Zora's Domain."]);
    assert.ok(rows.every((r) => r.length <= HINT_ROW));
    assert.deepEqual(hintRows("short"), ["short"]);
    assert.deepEqual(hintRows(""), []);
  },
  "Ruto's Letter at the lake's bottom: taken when the letter comes into the pouch there (it has no placement flag, bug 258)": (game, assert) => {
    const letter: Swap = { id: "069478be843d2c62", name: "Ruto's Letter, at the bottom of Lake Hylia", folder: "HyruleField",
      at: [-151.6, 125.0, 461.0], swap: { own: "letter", gives: "Item_ScrubBusinessSeed" } };
    const sun: Swap = { id: "1", name: "Fire Arrows, the sun's shot", folder: "HyruleField", at: [-200, 130, 560], swap: { own: "sun", gives: "Item_Nut" } };
    const was: Life = { pieces: 0, maxLife: 12, fire: 0, letter: 0 };
    const there = { x: -150, y: 124, z: 463 };
    assert.equal(takenByPouch([letter, sun], was, { ...was, letter: 1 }, "HyruleField_Child", there), letter);
    assert.equal(takenByPouch([letter, sun], was, was, "HyruleField_Child", there), null, "nothing came: none");
    assert.equal(takenByPouch([letter], was, { ...was, letter: 1 }, "LostWood_Child", there), null, "another map (the letter's own new place): none");
    assert.equal(takenByPouch([letter], was, { ...was, letter: 1 }, "HyruleField_Child", { x: 0, y: 0, z: 0 }), null, "far from it: none");
    assert.equal(takenByPouch([letter, sun], was, { ...was, fire: 1 }, "HyruleField_Child", { x: -199, y: 130, z: 561 }), sun, "the sun's arrows the same way");
  },
  "a character's gift is ticked when its item comes near it (the windmill man's Farore's Wind, 2026-12-08)": (game, assert) => {
    const windmill: Gift = { id: "0e4a45a510ad614a", name: "The windmill man: the Song of Storms", gift: "Item_FaroreWind", giftOnce: true,
      folder: "KakarikoVillage", face: [1.2, 105.1, 49.5] };
    const scrub: Gift = { id: "08c44828386468bd", name: "A Business Scrub", gift: "TBox_Rupee_Red", folder: "KakarikoVillage", face: [0, 100, 0] };
    const scrub2: Gift = { ...scrub, id: "1111111111111111", face: [30, 100, 0] };
    const at = { x: 2, y: 105, z: 48 }, none = new Set<string>();
    assert.equal(giftFor([windmill, scrub], none, "Item_FaroreWind", "KakarikoVillage_Adult", at, false), windmill);
    assert.equal(giftFor([windmill], new Set([windmill.id]), "Item_FaroreWind", "KakarikoVillage_Adult", at, false), null, "done already: none");
    assert.equal(giftFor([windmill], none, "Item_DinFire", "KakarikoVillage_Adult", at, false), null, "another item: none");
    assert.equal(giftFor([windmill], none, "Item_FaroreWind", "Market_Child", { x: 500, y: 0, z: 0 }, false), windmill,
      "elsewhere, but given by nothing else: the one left");
    assert.equal(giftFor([scrub], none, "TBox_Rupee_Red", "Market_Child", at, false), null, "a rupee elsewhere: not the scrub's");
    assert.equal(giftFor([scrub], none, "TBox_Rupee_Red", "KakarikoVillage_Child", { x: 0, y: 100, z: GIFT_NEAR + 5 }, false), null, "too far: none");
    assert.equal(giftFor([scrub, scrub2], none, "TBox_Rupee_Red", "KakarikoVillage_Child", { x: 28, y: 100, z: 0 }, false), scrub2, "the nearest");
    assert.ok(sameGive("Item_Hookshot", "Item_Longshot", true) && !sameGive("Item_Hookshot", "Item_Longshot", false), "a family's next, with Progressive items");
    assert.equal(swapOf("swap:1305684517:0e4a45a510ad614a"), "0e4a45a510ad614a");
    assert.equal(swapOf("pedestal:1305684517"), null);
  },
  "a lying piece, a boss's heart, the sun's arrows, Ruto's Letter: what the game gave is taken back": (game, assert) => {
    const was: Life = { pieces: 1, maxLife: 12, fire: 0, letter: 0 };
    assert.equal(undoOf("piece", was, was), null, "nothing yet: wait");
    assert.deepEqual(undoOf("piece", was, { ...was, pieces: 2 }), { remove: "Obj_Heart_Piece" });
    assert.deepEqual(undoOf("piece", { ...was, pieces: 3 }, { ...was, pieces: 0, maxLife: 16 }), { owe: 1 }, "the fourth: its heart stands (MaxLife is denied), one piece owed");
    assert.deepEqual(undoOf("container", was, { ...was, maxLife: 16 }), { owe: 4 }, "a boss's heart: four pieces owed");
    assert.deepEqual(undoOf("held", was, was), {}, "an ocarina's held item or the sword's pick-up: nothing to take back, at once");
    assert.equal(undoOf("container", was, { ...was, maxLife: 12 }), null);
    assert.deepEqual(undoOf("sun", was, { ...was, fire: 1 }), { remove: "Item_Arrow_Fire" });
    assert.equal(undoOf("sun", { ...was, fire: 1 }, { ...was, fire: 1 }), null, "had them already: none taken");
    assert.deepEqual(undoOf("letter", was, { ...was, letter: 1 }), { remove: "Item_Bottle_Letter" });
    assert.equal(undoOf("piece", { ...was, pieces: null }, was), null, "not known: nothing taken");

  },

  "a heart given too many is paid with the next pieces held, before they make another": (game, assert) => {
    assert.equal(toPay(1, 0), 0, "none held: wait");
    assert.equal(toPay(1, 1), 1);
    assert.equal(toPay(4, 2), 2, "a boss's heart: the two held now, two more later");
    assert.equal(toPay(0, 3), 0, "nothing owed");
    assert.equal(toPay(2, null), 0, "not known: nothing taken");
    assert.equal(readDebt(3), 3);
    assert.equal(readDebt(undefined), 0);
    assert.equal(readDebt(-1), 0);
    assert.equal(readDebt("2"), 0);
  },

  "the run's stats: time played in the world, said in words; kept stats read safely": (game, assert) => {
    assert.ok(counts("play", false) && counts("movie", false));
    assert.ok(!counts("paused", false) && !counts("title", false) && !counts("play", true), "a pause, the title or a load: not played");
    assert.equal(played(40), "40 s");
    assert.equal(played(750), "12 min 30 s");
    assert.equal(played(3900), "1 h 05 min");
    assert.deepEqual(readStats({ seconds: 5, deaths: 2, finished: 0 }), { seconds: 5, deaths: 2, finished: 0 });
    assert.deepEqual(readStats(null), { seconds: 0, deaths: 0, finished: 0 });
    assert.deepEqual(readStats({ seconds: "x", deaths: -1 }), { seconds: 0, deaths: 0, finished: 0 }, "nonsense: none");
  },

  "a health bar: its marks and colour from the life left": (game, assert) => {
    assert.deepEqual(barOf(20, 20), { text: "||||||||||", color: "#4cd964" });
    assert.deepEqual(barOf(8, 20), { text: "||||......", color: "#ffcc00" });
    assert.deepEqual(barOf(1, 20), { text: "|.........", color: "#ff3b30" }, "a little life left: one mark still");
    assert.equal(barOf(0, 20).text, "..........");
  },

  "a boss room's flag kept set where Link was sent (bug 228)": (game, assert) => {
    const doors = [{ from: "DodongoCavern", to: "InsideTheDekuTree", fromName: "", toName: "" },
                   { from: "InsideTheDekuTree", to: "DodongoCavern", fromName: "", toName: "" },
                   { from: "FireTemple", to: "FireTemple", fromName: "", toName: "" }];
    assert.equal(sentHere("DodongoCavern", "InsideTheDekuTree", 1, doors), "InsideTheDekuTree", "Dodongo's room sent him to Gohma");
    assert.equal(sentHere("DodongoCavern", "InsideTheDekuTree", 0, doors), null, "the flag out: not sent");
    assert.equal(sentHere("KokiriForest_Child", "InsideTheDekuTree", 1, doors), null, "walked in, the flag left set: put out");
    assert.equal(sentHere(null, "InsideTheDekuTree", 1, doors), null, "a save loaded: put out");
    assert.equal(sentHere("FireTemple", "FireTemple", 1, doors), "FireTemple", "a boss behind its own door");
    assert.equal(sentHere("InsideTheDekuTree", "KokiriForest_Child", 1, doors), null, "the room left: put out");
  },

  "a boss's health at the foot of the screen: its name, its bar or its hearts": (game, assert) => {
    assert.equal(bossName("Enemy_DungeonBoss_Gohma"), "Queen Gohma");
    assert.equal(bossName("Enemy_Dekubaba"), null, "no boss: the small bar over it");
    assert.equal(bossName("toString"), null);
    assert.deepEqual(heartsOf(10, 12), [4, 4, 2], "a heart each 4 points, its quarters left");
    assert.deepEqual(heartsOf(0, 8), [0, 0]);
    assert.equal(heartsOf(3, 2).length, 1, "at least one heart");
    assert.equal(shareOf(5, 20), 25);
    assert.equal(shareOf(30, 20), 100);
  },

  "Go there turns Link to face the check": (game, assert) => {
    assert.equal(yawTo([0, 0, 0], [0, 5, 3]), 0, "ahead along +z: yaw 0");
    assert.equal(yawTo([0, 0, 0], [2, 0, 0]), 90);
    assert.equal(Math.round(yawTo([1, 0, 1], [0, 0, 0])!), -135);
    assert.equal(yawTo([1, 2, 3], [1, 9, 3]), null, "right above: no way to face");
  },

  "a lying piece's heal is taken back for a while, a hit meanwhile stands (bug 4)": (game, assert) => {
    assert.deepEqual(guardLife(10, 12), { set: 10, held: 10 }, "healed: put back");
    assert.deepEqual(guardLife(10, 10), { held: 10 });
    assert.deepEqual(guardLife(10, 6), { held: 6 }, "a hit: it stands, and the most is lower from then");
    assert.deepEqual(guardLife(6, 8), { set: 6, held: 6 }, "and a heal after the hit is taken back to it");
    assert.deepEqual(guardLife(10, null), { held: 10 }, "not known: nothing written");
  },

  "a shop's shelf bought: the rupees paid, then the item it gives; two items alike marked only when nothing else can be": (game, assert) => {
    const kokiri: [number, number, number] = [-1.9, 110.7, -22.6];
    const shelf = (n: number, item: string, price = 10, at = kokiri, folder = "KokiriForest"): ShelfCheck =>
      ({ id: `shelf-${n}`, name: `The Kokiri shop: shelf ${n}, ${price} rupees`, folder, at, shelf: { flag: `F${n}`, item, price } });
    const list = [shelf(1, "TBox_Rupee_Red"), shelf(2, "Item_Token_Gold"), shelf(4, "TBox_Rupee_Red"), shelf(8, "Obj_Heart_Container"),
                  shelf(9, "Item_Token_Gold", 10, [20.6, 100.1, 6.0], "Market"), shelf(10, "TBox_Rupee_Blue", 10, [19.5, 100.4, 16.1], "Market")];
    assert.equal(shopAt(list, "KokiriForest_Child", { x: -3.2, y: 110.2, z: -23.7 }).length, 4, "at the counter: the Kokiri shop's four");
    assert.equal(shopAt(list, "KokiriForest_Child", { x: 40, y: 110, z: 0 }).length, 0, "away from it: none");
    assert.equal(shopAt(list, "Market_Child", { x: 20, y: 100, z: 8 })[0].id, "shelf-9", "two shops in a map: the nearer");
    const before: SaleHave = { rupees: 180, maxLife: 12, items: { TBox_Rupee_Red: 0, Item_Token_Gold: 0, Obj_Heart_Container: 0, Obj_Heart_Piece: 0 } };
    const after = (d: Partial<SaleHave>, items: Record<string, number | null> = {}): SaleHave => ({ ...before, ...d, items: { ...before.items, ...items } });
    const shop = list.slice(0, 4);
    assert.ok(gives("TBox_Rupee_Red", before, after({ rupees: 200 }), []), "a red rupee: twenty more");
    assert.ok(!gives("TBox_Rupee_Red", before, after({ rupees: 185 }), []));
    assert.ok(gives("TBox_Rupee_Purple", before, after({ rupees: 200, maxRupees: 200 }), []), "a full wallet: what fit of a purple");
    assert.ok(!gives("TBox_Rupee_Purple", before, after({ rupees: 200, maxRupees: 500 }), []), "not full: twenty is no purple");
    assert.ok(gives("Item_Token_Gold", { ...before, skulltulas: 1 }, after({ skulltulas: 2 }), []), "a token: the count of tokens");
    assert.ok(gives("Obj_Heart_Piece", { ...before, heartPieces: 0 }, after({ heartPieces: 1 }), []), "a piece: the count of pieces");
    assert.ok(gives("Obj_Heart_Container", before, after({ maxLife: 16 }), []), "a container: a heart more");
    assert.ok(gives("Item_Token_Gold", before, after({}, { Item_Token_Gold: 1 }), []), "a token: one more held");
    assert.ok(gives("Item_Wallet_Large", before, after({}), ["Item_Wallet_Medium"]), "Progressive items: any tier of its family granted");
    assert.equal(saleOf(shop, before, after({}), [], false), null, "nothing gained yet: wait");
    assert.equal(saleOf(shop, before, after({ rupees: 200 }), [], false)?.id, "shelf-1", "a red rupee: the first red shelf");
    assert.equal(saleOf(shop, before, after({ maxLife: 16 }), [], false)?.id, "shelf-8");
    assert.equal(saleOf(shop, before, after({}, { Item_Token_Gold: 1 }), [], false)?.id, "shelf-2");
    assert.equal(saleOf(shop, before, after({}), [], true), null, "the wait over, two items: none marked");
    assert.equal(saleOf([shop[0], shop[2]], before, after({}), [], true)?.id, "shelf-1", "the wait over, one item: its first shelf");
    assert.equal(shelfDone({ area: "a", name: "n", id: "x" }, () => 0), null, "not a shelf");
    assert.equal(shelfDone({ area: "a", name: "n", id: "shelf-1", shelf: { flag: "F1", item: "i" } }, () => 1), false, "still for sale");
    assert.equal(shelfDone({ area: "a", name: "n", id: "shelf-1", shelf: { flag: "F1", item: "i" } }, () => 0), true, "bought");
    assert.equal(shelfDone({ area: "a", name: "n", id: "shelf-1", shelf: { flag: "F1", item: "i" } }, () => null), false, "no game data yet");
  },

  "magic: the first gift is the first meter, the second doubles it; jars to fill it": (game, assert) => {
    assert.equal(meterFor(480, 1), 240, "the first gift: the game made it doubled, cut to the first meter");
    assert.equal(meterFor(240, 2), 480, "a second the game did not raise it for");
    assert.equal(meterFor(480, 2), null, "two: doubled, kept");
    // (bug 276: the pouch holds one gift; the second is known by its check done)
    assert.equal(giftsNow(1, 2), 2, "two checks done, the pouch says one: two");
    assert.equal(meterFor(240, giftsNow(1, 2)), 480);
    assert.equal(giftsNow(1, 0), 1, "one held, no check known done (an older save): one");
    assert.equal(giftsNow(1, 1), 1); assert.equal(giftsNow(0, 0), 0); assert.equal(giftsNow(null, 0), null); assert.equal(giftsNow(null, 1), 1);
    assert.equal(meterFor(480, 1), 240, "bug 254: one gift and the meter worked out again to 480 (another item's add, a load): cut back");
    assert.equal(meterFor(240, 1), null);
    assert.equal(meterFor(0, 0), null, "none held: left");
    assert.equal(meterFor(480, null), null, "the pouch unknown: left");
    assert.equal(jarsFor(0, 240), 2); assert.equal(jarsFor(240, 480), 2); assert.equal(jarsFor(240, 240), 0);
    assert.ok(!hasMagic(null)); assert.ok(!hasMagic(0)); assert.ok(hasMagic(240));
  },


  "Go there to a boss: its own room's trigger, or the room that holds it with Boss shuffle": (game, assert) => {
    const volvagia = BOSS_GO.find((b) => b.folder === "FireTemple")!;
    assert.equal(bossPlace(volvagia, []).folder, "FireTemple", "no shuffle: its own room");
    const shuffled = [{ from: "FireTemple", to: "InsideTheDekuTree", fromName: "", toName: "" },
                      { from: "WaterTemple", to: "FireTemple", fromName: "", toName: "" }];
    assert.equal(roomOf("FireTemple", shuffled), "WaterTemple", "Volvagia is fought from the Water Temple's room");
    const p = bossPlace(volvagia, shuffled);
    assert.equal(p.name, "Volvagia");
    assert.equal(p.folder, "WaterTemple");
    assert.deepEqual(p.at, BOSS_GO.find((b) => b.folder === "WaterTemple")!.at, "that room's trigger");
    assert.equal(roomOf("InsideJabuJabuBelly", shuffled), "InsideJabuJabuBelly");
    assert.equal(bossPlace(BOSS_GO.find((b) => b.folder === "DodongoCavern")!, [{ from: "InsideTheDekuTree", to: "DodongoCavern", fromName: "", toName: "" }]).ages, "C",
      "a boss behind the Deku Tree's room: young Link alone");
    assert.equal(p.ages, "CA");
  },

  "a dungeon key outside its dungeon is counted for its own": (game, assert) => {
    assert.equal(keyFlag("InsideGanonCastle", true), "DungeonInfo.InsideGanonCastle.IsGetBossKey");
    assert.equal(keyFlag("WaterTemple", false), "DungeonInfo.WaterTemple.SmallKeyNum");
    const pot = { id: "a", folder: "KakarikoVillage", key: { dungeon: "InsideGanonCastle", boss: true } };
    const own = { id: "b", folder: "WaterTemple", key: { dungeon: "WaterTemple", boss: false } };
    const other = { id: "c", folder: "FireTemple", key: { dungeon: "WaterTemple", boss: false } };
    assert.ok(away(pot) && !away(own) && away(other) && !away({ id: "d", folder: "KakarikoVillage" }));
    assert.equal(dungeonOf(pot), null, "Kakariko has no keys: nothing to take back");
    assert.equal(dungeonOf(other), "FireTemple", "got in the Fire Temple: its count taken back");
    const rings = { WaterTemple: 4 };
    assert.equal(adds(other, rings), 4, "a ring away: all its keys");
    assert.equal(adds(own, rings), 3, "a ring in its own dungeon: the game gave one, the rest");
    assert.equal(adds(own, {}), 0, "no ring, in its own dungeon: the game's own count is right");
    assert.equal(adds(pot, rings), 1, "a Boss Key away: its flag");
    const map = { id: "e", folder: "HyruleField", dungeonItem: { dungeon: "FireTemple", flag: "IsGetMap" } };
    assert.deepEqual(itemOf(map), { dungeon: "FireTemple", flag: "IsGetMap", count: false });
    assert.ok(away(map) && adds(map, rings) === 1, "a map away: its flag");
  },


  "progressive drops: a rule only where the tier is a pick-up, and a drop taken is put right": (game, assert) => {
    const tiers = new Set(["Item_BombBag_Small", "Item_BombBag_Medium", "Item_Gauntlet_Goron"]);
    assert.equal(ruleGives(undefined, "Item_Range_Bow", tiers), "Item_Range_Bow", "a chest gives any tier");
    assert.equal(ruleGives("skull", "Item_BombBag_Medium", tiers), "Item_BombBag_Medium", "a Skulltula drops a tier the seed made a pick-up");
    assert.equal(ruleGives("skull", "Item_Range_Bow", tiers), null, "the Bow is no pick-up: the Skulltula keeps its own item");
    assert.equal(ruleGives("pot", "Item_BombBag_Medium", tiers), null, "a pot keeps its own falling pick-up");
    assert.equal(dropFix("Item_Token_Gold_Fall", 0), null, "no family's item");
    assert.equal(dropFix("Item_BombBag_Small", 0), null, "the family's next already");
    assert.equal(dropFix("Item_Gauntlet_Goron_Fall", 0), null, "a falling pick-up by its item's name");
    const quiver = dropFix("Item_Quiver_Medium", 0)!;
    assert.equal(quiver.take, "Item_Quiver_Medium", "a quiver with no Bow: taken back");
    assert.equal(quiver.give, "Item_Range_Bow", "and the Bow given");
    const again = dropFix("Item_BombBag_Small_Fall", 1)!;
    assert.equal(again.take, null, "a tier he has already: nothing to take back");
    assert.equal(again.give, "Item_BombBag_Medium", "the next given");
    const whole = dropFix("Item_Scale_Silver", 2)!;
    assert.ok(whole.take === null && whole.give === null, "the family whole: nothing more");
    const far = dropFix("Item_Gauntlet_Gold_Fall", 1)!;
    assert.ok(far.take === "Item_Gauntlet_Gold" && far.give === "Item_Gauntlet_Silver", "two tiers ahead: the one between");
  },

  "a starting item of a family is given a tier at a time, up to it": (game, assert) => {
    assert.deepEqual(startTier("Armor_Adult_Gauntlet_Gold", 0), { own: true, give: "Item_Gauntlet_Goron" }, "the bracelet first");
    assert.deepEqual(startTier("Armor_Adult_Gauntlet_Gold", 2), { own: true, give: "Item_Gauntlet_Gold" }, "then the gold, by the name Longshot gives");
    assert.deepEqual(startTier("Armor_Adult_Gauntlet_Gold", 3), { own: true, give: null }, "held: nothing");
    assert.deepEqual(startTier("Item_Wallet_Large", 0), { own: true, give: "Item_Wallet_Medium" });
    assert.deepEqual(startTier("Item_Scale_Gold", 1), { own: true, give: "Item_Scale_Gold" });
    assert.deepEqual(startTier("Weapon_Sword_Master", 0), { own: false, give: null }, "no family: given as it is");
    assert.ok(UNREAD.has("Item_Bottle"), "a bottle is given once a save");
  },

  "a pot of the shuffle: collected at the break or when its item is taken, and where its rule is": (game, assert) => {
    assert.ok(atBreak("TBox_DekuNutBundle") && atBreak("Item_ScrubBusinessSeed"), "a supply: collected when the pot breaks");
    assert.ok(!atBreak("Item_Token_Gold") && !atBreak("Item_Dungeon_BossKey"), "an item: collected when it is taken");
    const open = [{ id: "a", item: "Item_Token_Gold" }, { id: "b", item: "Item_Dungeon_BossKey" }, { id: "c", item: "Item_Token_Gold" }];
    assert.equal(potOf(open, "Item_Token_Gold_Fall"), "c", "the newest broken pot holding it");
    assert.equal(potOf(open, "Item_Dungeon_BossKey_FireTemple_Fall"), "b", "a dungeon's key falls under its dungeon's name");
    assert.equal(potOf(open, "Item_Gauntlet_Goron_Fall"), "c", "another name (a family's tier): the newest broken pot");
    assert.equal(potOf(open, "Obj_Rupee_Green"), null, "a rupee is no pot's item");
    assert.equal(potOf([], "Item_Token_Gold_Fall"), null, "no pot broken: a token from elsewhere");
    assert.deepEqual(placesOf({ id: "c2924ed4052c6496", item: "x", folder: "KakarikoVillage" }),
      ["KakarikoVillage/c2924ed4052c6496", "KakarikoVillage_Child/c2924ed4052c6496", "KakarikoVillage_Adult/c2924ed4052c6496"]);
    assert.equal(potDone("0000000000000000"), null, "a check that is no pot");
    assert.ok(isOwnPot("Obj_PotR383") && !isOwnPot("Obj_Pot_A_08") && !isOwnPot("Obj_PotR383B"), "the shuffle's coloured pot, not the game's");
    assert.ok(NO_POUCH.includes("Item_TriforcePiece"), "a Triforce Piece is said taken by no event: its pick-up is watched");
    assert.deepEqual(takenOf(["a"], 1), [], "still lying there");
    assert.deepEqual(takenOf(["a"], 0), ["a"], "gone from the ground: taken");
    assert.deepEqual(takenOf(["a", "b"], 1), ["b"], "two broken, one taken: the newest");
    assert.deepEqual(takenOf([], 0), [], "none seen lying yet");
    assert.equal(bundleBagless("Item_DekuStickBundle_Small", () => 0), "Item_DekuStickBundle_Small", "a pot's sticks with no stick bag: given by the mod");
    assert.equal(bundleBagless("Item_DekuStickBundle_Small", (n) => (n === "Item_StickBag_Small" ? 1 : 0)), null, "a stick bag held: the game's own drop");
    assert.equal(bundleBagless("Item_BombBundle_Small", () => 0), null, "bombs wait for the Bomb Bag");
    assert.equal(bundleBagless("TBox_DekuNutBundle", (n) => (n === "Item_NutBag_Small" ? 1 : 0)), "TBox_DekuNutBundle", "a pot's nuts with the bag held: still the mod's (the game's pot drops a green rupee, bug 280)");
    assert.equal(bundleBagless("TBox_ArrowBundle_Medium", (n) => (n === "Item_Quiver_Small" ? 1 : 0)), "TBox_ArrowBundle_Medium", "a pot's arrows with a quiver: the mod's (bug 286)");
    assert.equal(bundleBagless("TBox_ArrowBundle_Large", () => 0), null, "no quiver: the game's own drop stands");
    assert.ok(takenAtOnce(false, 0, AT_ONCE), "never seen lying, none there 3 s after the break: taken at once (the Triforce pot)");
    assert.ok(!takenAtOnce(false, 0, 1) && !takenAtOnce(false, 1, 10) && !takenAtOnce(true, 0, 10), "too soon, one lying, or seen (takenOf's)");
  },

  "a pot broken in this visit is left broken with its drop; back in a later visit it is the game's pot, made once": { fake: true, run: async (game, assert) => {
    const id = "12345678abcdef01", at = { x: 4, y: 0, z: 7 };
    game.enterMap("test-pots");   // (the test seed's pot, data/seed.json: Deku Nuts, collected at the break)
    game.setActor("pot", { file: "Obj_PotR001", position: at });
    await game.waitFor(() => game.logs.some((l) => l.text.includes("pots: a save with no record")), 600);   // (its first look done)
    game.checkPlace(id, { map: "test-pots", resets: true });   // (broken: a supply, collected at the break)
    await game.frames(90);
    assert.ok(game.logs.some((l) => l.text.includes(`of pot ${id} collected (broken)`)), game.logs.map((l) => l.text).join(" | "));
    assert.ok(game.actors({ file: "Obj_PotR001" }).length === 1, "the broken pot is not taken away (its drop goes with it)");
    assert.equal(game.spawned.live.length, 0, "no whole pot put in its place at once");
    game.removeActor("pot");
    game.enterMap("test-elsewhere");
    await game.frames(5);
    game.enterMap("test-pots");
    game.setActor("pot2", { file: "Obj_PotR001", position: at });   // (back after a day: the coloured one again)
    await game.frames(90);
    assert.equal(game.actors({ file: "Obj_PotR001" }).length, 0, "the coloured pot taken away");
    assert.equal(game.spawned.live.length, 1, game.spawned.live.map((s) => s.type).join(", "));
    assert.equal(game.spawned.live[0].type, "Obj_Pot_A_01", "the game's pot in its place");
    game.setActor("pot3", { file: "Obj_PotR001", position: at });   // (the game made the coloured one again)
    await game.frames(90);
    assert.equal(game.spawned.live.length, 1, "the game's pot is there still: not made twice");
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "pick-ups and infinite ammo: which pick-up, how many more, what is given back": (game, assert) => {
    assert.equal(pickupAmmo("Obj_DekuNut"), "Item_DekuNut");
    assert.equal(pickupAmmo("Obj_ArrowBundle_10"), "Item_Arrow_Normal", "an arrow bundle by its name's start");
    assert.equal(pickupAmmo("Obj_Bomb"), "Item_Bomb");
    assert.equal(pickupAmmo("Obj_Bombchu"), null, "a Bombchu's pick-up is no bomb's");
    assert.equal(pickupAmmo("Item_DekuNut"), null, "a chest's or a shop's nuts are no pick-up");
    assert.equal(pickupAmmo("Obj_Rupee_Green"), null);
    assert.equal(pickupExtra(1, 1), 4, "5 each: at least 5");
    assert.equal(pickupExtra(1, 10), 0, "a bundle of 10 is left");
    assert.ok(pickupExtra(2, 1) >= 60, "Fill the bag: more than any bag holds");
    assert.equal(pickupExtra(0, 1), 0);
    const none = new Set<string>();
    let r = ammoBack({}, { Item_Bomb: 20, Item_DekuNut: 0, Item_Bombchu: null }, none);
    assert.deepEqual(r.give, {}, "the first look gives nothing");
    assert.deepEqual(r.seen, { Item_Bomb: 20, Item_DekuNut: 0 });
    r = ammoBack(r.seen, { Item_Bomb: 18, Item_DekuNut: 0 }, none);
    assert.deepEqual(r.give, { Item_Bomb: 2 }, "two bombs used: two back");
    assert.equal(r.seen.Item_Bomb, 20, "remembered as it was, so the give is not counted as a find");
    assert.deepEqual(ammoBack(r.seen, { Item_Bomb: 18 }, new Set(["Item_Bomb"])).give, {}, "not twice while the give is on its way");
    assert.equal(ammoBack(r.seen, { Item_Bomb: 30 }, none).seen.Item_Bomb, 30, "a bigger bag's count is the new one");
    assert.deepEqual(ammoBack({ Item_DekuNut: 0 }, { Item_DekuNut: 0 }, none).give, {}, "what Link never had is never given");
  },

  "a shelf shows its family's next: its own actor, or the tier's": (game, assert) => {
    const wallet = FAMILIES[familyOf("Item_Wallet_Large")], gaunt = FAMILIES[familyOf("Item_Gauntlet_Silver")];
    assert.equal(shelfActor("Shop_W", "Item_Wallet_Large", wallet, 0), "Shop_W_0", "no wallet: the medium's");
    assert.equal(shelfActor("Shop_W", "Item_Wallet_Large", wallet, 1), "Shop_W", "the medium: its own, the large");
    assert.equal(shelfActor("Shop_W", "Item_Wallet_Large", wallet, 2), "Shop_W", "all of it: the last, its own");
    assert.equal(shelfActor("Shop_G", "Item_Gauntlet_Silver", gaunt, 0), "Shop_G_0");
    assert.equal(shelfActor("Shop_G", "Item_Gauntlet_Silver", gaunt, 2), "Shop_G_2");
    assert.equal(shelfActor("Shop_G", "Armor_Adult_Gauntlet_Silver", gaunt, 3), "Shop_G_2", "either spelling");
  },

  "the shelves' plan: kept as text, a map file's map, another seed's plan changes nothing": (game, assert) => {
    const rows = [{ file: "Banc/Market/Market_Child_Static.bcett.byml.zs", id: "00000000000000b1", actor: "Shop_W_0" }];
    const text = planText("4247", rows);
    assert.equal(text, "seed 4247;Banc/Market/Market_Child_Static.bcett.byml.zs|00000000000000b1|Shop_W_0");
    assert.deepEqual(parsePlan(text, "4247"), rows);
    assert.deepEqual(parsePlan(text, "4246"), [], "another seed's ids are another seed's maps'");
    assert.deepEqual(parsePlan("", "4247"), []);
    assert.equal(mapOfFile("Banc/Market/Market_Child_Static.bcett.byml.zs"), "Market_Child");
    assert.equal(mapOfFile("Banc/ZoraDomain/ZoraDomain_Adult_Alternative_Static.bcett.byml.zs"), "ZoraDomain_Adult_Alternative");
    const shelves = [{ file: "f", actor: "Shop_W", item: "Item_Wallet_Large" }, { file: "f", actor: "Shop_X", item: "Item_Wallet_Medium" },
                     { file: "f", actor: "Shop_Lost", item: "Item_Wallet_Large" }];
    const ids = (s: { actor: string }) => s.actor === "Shop_Lost" ? null : `id-${s.actor}`;
    const levels = FAMILIES.map(() => 0);
    assert.deepEqual(planFor(shelves, ids, levels), [{ file: "f", id: "id-Shop_W", actor: "Shop_W_0" }],
      "the medium's shelf is its own; a shelf not found is left");
    levels[familyOf("Item_Wallet_Large")] = 1;
    assert.deepEqual(planFor(shelves, ids, levels), [{ file: "f", id: "id-Shop_X", actor: "Shop_X_1" }]);
  },

  "a shelf in the map Link is in shows its tier at once: the actor shown, swapped when it is another": (game, assert) => {
    const zora = { file: "Banc/ZoraDomain/ZoraDomain_Child_Static.bcett.byml.zs", actor: "Shop_Z", item: "Item_Gauntlet_Goron" };
    const elsewhere = { file: "Banc/Market/Market_Child_Static.bcett.byml.zs", actor: "Shop_M", item: "Item_Gauntlet_Goron" };
    const levels = FAMILIES.map(() => 0);
    const shown = (s: { actor: string }) => s.actor;   // (the seed's own actor stands there)
    assert.deepEqual(swapsFor([zora, elsewhere], "ZoraDomain_Child", shown, levels), [], "no bracelet yet: the seed's own is right");
    levels[familyOf("Item_Gauntlet_Goron")] = 1;
    assert.deepEqual(swapsFor([zora, elsewhere], "ZoraDomain_Child", shown, levels), [{ shelf: zora, want: "Shop_Z_1", have: "Shop_Z" }],
      "the bracelet held: the silver gauntlets' tier, in this map alone");
    assert.deepEqual(swapsFor([zora], "ZoraDomain_Child", () => "Shop_Z_1", levels), [], "the tier shown already");
    assert.deepEqual(swapsFor([zora], "ZoraDomain_Child", () => null, levels), [], "not there: nothing");
  },

  "the shelves' plan is kept at once, a save or not": { fake: true, run: async (game, assert) => {
    game.enterMap("TestMarket").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.setting("shelf_plan") === "seed test", 900);
    assert.ok(true);
  } },

  "the next start changes a shelf to the tier the plan names; another seed's plan changes nothing": { fake: true,
    // (Longshot 4.0's fake game runs the content module before it registers the mod (its session never calls
    // set_manifest, which the game's loader does first, loader/stage.rs), so settings.get there is ContextError in a test
    // alone; this is the check for when it does)
    skip: "the fake game's content stage cannot read a setting yet (Longshot 4.0): tried in the game",
    run: async (game, assert) => {
    // (the running mod's half, finding the shelf with read.placements, answered null in the fake game whatever
    // contentData gave it: it is tried in the game; planFor above is its choice)
    const file = "Banc/TestMarket/TestMarket_Static.bcett.byml.zs";
    game.setSetting("shelf_plan", planText("test", [{ file, id: "00000000000000b1", actor: "Shop_Rando_test_1_0" }]));
    game.fresh();
    await game.frames(5);
    assert.equal(game.content?.error ?? null, null, `the content module ran: ${JSON.stringify(game.content)}`);
    assert.ok(game.logs.some((l) => /shelves: 1 shelves changed/.test(l.text)), game.logs.map((l) => l.text).join(" / "));
    assert.ok(JSON.stringify(game.content?.outputs ?? {}).includes("Shop_Rando_test_1_0"), JSON.stringify(game.content));
    game.setSetting("shelf_plan", planText("4246", [{ file, id: "00000000000000b1", actor: "Shop_Rando_test_1_0" }]));
    game.fresh();
    await game.frames(5);
    assert.ok(game.logs.some((l) => /shelves: 0 shelves changed/.test(l.text)), "another seed's plan");
  } },
  // ---- Where the seed is read from (src/seedfiles.ts, 2026-12-10): the player's seed mod first, else this mod's own data/ ----

  "a seed mod of format 2 keeps the shelves' plan and draws the map pictures; one of before, neither (step 2, 2026-12-10)": async (game, assert) => {
    const read: Reader = async () => null;
    const two: SeedLib = { part: async () => ({}), format: async () => 2, setPlan: async () => true, showPictures: async () => true,
      plan: async () => "", pictures: async () => [] };
    assert.equal(await libOf({ from: "seed mod", seed: {}, read, why: "", lib: two }), two);
    assert.equal(await libOf({ from: "seed mod", seed: {}, read, why: "", lib: { ...two, format: async () => 1 } }), null, "format 1");
    assert.equal(await libOf({ from: "seed mod", seed: {}, read, why: "", lib: { part: two.part, format: two.format } }), null, "no setPlan");
    assert.equal(await libOf({ from: "own data", seed: {}, read, why: "", lib: two }), null, "the seed read from this mod's own");
    assert.equal(await libOf({ from: "seed mod", seed: {}, read, why: "", lib: { ...two, format: async () => { throw new Error("x"); } } }), null);
  },

  "a seed mod not running yet is waited for, until it runs or Link has played a while without it": (game, assert) => {
    assert.equal(waitVerdict(true, 0), "running");
    assert.equal(waitVerdict(false, 0), null, "at the title: wait (the player may be allowing it)");
    assert.equal(waitVerdict(false, WAIT_IN_PLAY - 1), null);
    assert.equal(waitVerdict(false, WAIT_IN_PLAY), "gave up");
    assert.equal(waitVerdict(true, WAIT_IN_PLAY + 5), "running");
  },

  "the map pictures' places in the box, as the seed mod's slot draws them": (game, assert) => {
    const p = { folder: "F", ages: "CA", src: "maps/F.png", x: 0, z: 0, size: 100, w: 200, h: 100 };
    assert.deepEqual(placed([p], (x, z) => [x + 50, z + 25]), [{ src: "maps/F.png", x: 0, y: 0, w: 100, h: 50 }]);
  },

  "a stand-in seed mod of format 2: the shelves' plan handed to it, the map pictures read from it": { fake: true, run: async (game, assert) => {
    const plans: string[] = [];
    const files: Record<string, unknown> = {
      seed: { seed: "two", startItems: [], flags: {}, progressive: true, checks: [{ area: "A", name: "Chest one", id: "c0" }],
        shelves: [{ file: "f", actor: "Shop_W", item: "Item_Wallet_Large" }] },
    };
    game.fakeMod("willowwoods/seed", { exports: {
      part: (name: string) => (files[name] ?? null) as never, format: () => 2,
      setPlan: (text: string) => { plans.push(text); return true; }, plan: () => "",
      pictures: () => [{ folder: "F", ages: "CA", src: "maps/F.png", x: 0, z: 0, size: 100, w: 200, h: 100 }] as never,
      showPictures: () => true,
    } });
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text === "shelves: the plan is kept by the seed mod"), 900);
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("maps: ")), 900);
    const said = game.logs.map((l) => l.text);
    assert.ok(said.includes("maps: 1 map pictures (the seed mod's, drawn by it)"), said.join(" | "));
    assert.deepEqual(game.faults, []);
  } },

  "no seed mod (every profile and release before 2026-12-10): the seed is this mod's own data/, as before": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("seed test:")), 600);
    const said = game.logs.map((l) => l.text);
    assert.ok(said.includes("seed files: read from this mod's own data/: no seed mod running"), said.join(" | "));
    assert.deepEqual(game.faults, []);
  } },

  "the seed mod's own script beside it hands its seed over, the checks' parts too": { fake: true, run: async (game, assert) => {
    const lib = game.addMod("../willow-woods-seed-script");   // (its data/ is a made-up seed: seed-mod-test, 2 checks in 1 part)
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("seed seed-mod-test:")), 600);
    const said = game.logs.map((l) => l.text);
    assert.ok(said.includes("seed files: read from the seed mod (willowwoods/seed): the seed mod's script handed it over"), said.join(" | "));
    assert.ok(said.includes("seed seed-mod-test: 1 starting items, 0 flags, 2 checks"), said.join(" | "));
    assert.ok(!said.some((t) => t.startsWith("seed test:")), "this mod's own seed not read");
    await game.waitFor(() => game.grants.length >= 1, 300);
    await game.frames(10);
    const given = game.grants.map((g) => g.item);
    assert.ok(given.includes("Item_Bomb"), `the seed mod's starting item: ${given.join(", ")}`);
    assert.ok(!given.includes("Item_Ocarina_Fairy"), "not this mod's own seed's");
    assert.deepEqual(game.faults, []);
    assert.deepEqual(lib.faults, []);
    // (its data/ has no qol.json: part("qol") answers null, and this mod's own stands in, which has none either)
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("qol: ")), 300);
    assert.ok(game.logs.some((l) => /^qol: the settings off \(NotFoundError.*data\/qol\.json/.test(l.text)), game.logs.map((l) => l.text).join(" | "));
  } },

  "a stand-in seed mod: the parts asked one at a time, in order, then qol": { fake: true, run: async (game, assert) => {
    const files: Record<string, unknown> = {
      seed: { seed: "stand-in", startItems: [], flags: {}, checkParts: 2 },
      "checks-0": [{ area: "A", name: "Chest one", id: "c0" }], "checks-1": [{ area: "A", name: "Chest two", id: "c1" }],
      qol: { ammoPickups: 0 },
    };
    const lib = game.fakeMod("willowwoods/seed", { exports: { part: (name: string) => (files[name] ?? null) as never, format: () => 1 } });
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("seed stand-in:")), 600);
    await game.frames(30);
    assert.ok(game.logs.some((l) => l.text === "seed stand-in: 0 starting items, 0 flags, 2 checks"), game.logs.map((l) => l.text).join(" | "));
    const asked = lib.calls.filter((c) => c.name === "part").map((c) => c.args[0]);
    assert.deepEqual(asked.filter((n) => n !== "qol"), ["seed", "checks-0", "checks-1"]);
    assert.ok(asked.includes("qol"), "the settings from the seed mod too");
    assert.ok(lib.calls.every((c) => c.caller === "willowwoods/willow-woods"));
  } },

  "a seed mod with no script (a seed made before 2026-12-10): this mod's own data/": { fake: true, run: async (game, assert) => {
    game.fakeMod("willowwoods/seed");   // (there, with no exports)
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("seed test:")), 600);
    assert.ok(game.logs.some((l) => l.text.startsWith("seed files: read from this mod's own data/")), game.logs.map((l) => l.text).join(" | "));
    assert.deepEqual(game.faults, []);
  } },

  "a seed mod without the seed, or one whose call fails: this mod's own data/": { fake: true, run: async (game, assert) => {
    game.fakeMod("willowwoods/seed", { exports: { part: () => { throw new Error("broken"); } } });
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("seed test:")), 600);
    assert.ok(game.logs.some((l) => /^seed files: read from this mod's own data\/: the seed mod did not answer/.test(l.text)),
      game.logs.map((l) => l.text).join(" | "));
    assert.deepEqual(game.faults, []);
  } },

  "the seed's source chosen: the seed mod's, own's, and none at all": async (_game, assert) => {
    const own: Reader = async (name) => { if (name === "seed") return { seed: "own" }; if (name === "qol") return { own: true }; throw new Error(`no ${name}`); };
    const none: Reader = async (name) => { throw new Error(`no data/${name}.json`); };
    const lib = (files: Record<string, unknown>): SeedLib => ({ part: async (name) => files[name] ?? null });
    let s = await pickSource(lib({ seed: { seed: "mod" }, "checks-0": [1] }), own);
    assert.equal(s.from, "seed mod");
    assert.deepEqual(s.seed, { seed: "mod" });
    assert.deepEqual(await s.read("checks-0"), [1]);
    assert.deepEqual(await s.read("qol"), { own: true }, "the settings: own's stands in");
    let threw = "";
    await s.read("checks-1").catch((e) => { threw = String(e); });
    assert.ok(/no data\/checks-1.json/.test(threw), "a part of the seed never from own's (another seed's)");
    s = await pickSource(lib({}), own);
    assert.equal(s.from, "own data");
    assert.equal(s.why, "the seed mod has no data/seed.json");
    assert.deepEqual(s.seed, { seed: "own" });
    s = await pickSource(lib({ seed: [1, 2] }), own);
    assert.equal(s.from, "own data", "a seed that is not an object");
    s = await pickSource({}, own);
    assert.equal(s.why, "the seed mod has no part() (a script of another kind)");
    s = await pickSource(null, own);
    assert.equal(s.why, "no seed mod running");
    // (no seed at all: no seed mod, and no data/seed.json of its own: the start says the seed's data could not be read)
    threw = "";
    await pickSource(null, none).catch((e) => { threw = String(e); });
    assert.ok(/no data\/seed.json/.test(threw), threw);
    threw = "";
    await pickSource(lib({}), none).catch((e) => { threw = String(e); });
    assert.ok(/no data\/seed.json/.test(threw), threw);
  },

  "gives the seed's starting items once, and not one Link holds": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    game.setHeld("Item_Shield_Deku", 1);
    await game.waitFor(() => game.grants.length >= 3, 600);   // (the seed's file is read over a few frames)
    await game.frames(10);
    const given = game.grants.map((g) => g.item);
    assert.ok(given.includes("Item_Ocarina_Fairy"), `given: ${given.join(", ")}`);
    assert.ok(given.includes("Item_Bomb"), "the bag's bombs");
    assert.ok(!given.includes("Item_Shield_Deku"), "already held");
    const before = game.grants.length;
    game.enterMap("test-forest");
    await game.frames(30);
    assert.equal(game.grants.filter((g) => g.item === "Item_Ocarina_Fairy").length, 1, "once only");
    assert.ok(game.grants.length >= before);
  } },

  "a bigger bag counts as the small one": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    game.setHeld("Item_BombBag_Medium", 1);
    await game.waitFor(() => game.grants.length >= 1, 600);
    await game.frames(10);
    assert.ok(!game.grants.some((g) => g.item === "Item_BombBag_Small"), "the medium bag is held");
  } },
  "sets a setting's flag in a save made before it": { fake: true, run: async (game, assert) => {
    game.setFlag("Market_Child_TimeTempleDoor_Opened", 0, { kind: "bool" });
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.frames(10);
    assert.equal(game.flag("Market_Child_TimeTempleDoor_Opened"), 1);
  } },

  "a map's skip list is the longest key its name starts with": async (_game, assert) => {
    const t = { Ganon: ["a"], GanonCastle: ["b"], InsideGanonCastle: ["c"] };
    assert.equal(skipsFor("GanonCastle_Adult", t)?.key, "GanonCastle");
    assert.equal(skipsFor("InsideGanonCastle", t)?.key, "InsideGanonCastle");
    assert.equal(skipsFor("HyruleField_Child", t), null);
    assert.equal(skipsFor(null, t), null);
    const many = { M: Array.from({ length: 70 }, (_, i) => `Dm_M_${i}`) };
    assert.equal(skipsFor("M", many)?.events.length, LIMIT, "held to the limit");
  },

  "turns on the skips of the map Link enters, and changes them with the map": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("skips: map test-forest_Child")), 600);
    assert.ok(game.logs.some((l) => l.text.includes("skips: map test-forest_Child: 2 cutscenes (test-forest's list)")),
      game.logs.map((l) => l.text).join(" | "));
    game.enterMap("test-forest-temple");
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("skips: map test-forest-temple:")), 120);
    assert.ok(game.logs.some((l) => l.text.includes("1 cutscenes (test-forest-temple's list)")));
    game.enterMap("test-field");
    await game.frames(5);
    assert.ok(game.logs.some((l) => l.text.includes("skips: no list for map test-field")));
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "checks are grouped by area, in the seed's order": async (_game, assert) => {
    const a = byArea([{ area: "B", name: "1", id: "1" }, { area: "A", name: "2", id: "2" }, { area: "B", name: "3", id: "3" }]);
    assert.deepEqual(a.map((x) => [x.name, x.checks.map((c) => c.name)]), [["B", ["1", "3"]], ["A", ["2"]]]);
  },

  "a chest's done flag is IsTreasureBoxOpen and its hash in decimal; a heart has none": async (_game, assert) => {
    assert.equal(chestFlag({ area: "A", name: "Big chest (Lens of Truth)", id: "e721a50e0511d8be" }), "IsTreasureBoxOpen.16654774376625985726");
    assert.equal(chestFlag({ area: "A", name: "Piece of Heart", id: "00000000000000b1" }), null);
  },

  "an area's marks say done, in logic, after temples or not, and the words of each not done": async (_game, assert) => {
    const [a] = byArea([{ area: "A", name: "1", id: "1" }, { area: "A", name: "2", id: "2" }, { area: "A", name: "3", id: "3" }]);
    const l = { "1": { state: "in", words: "In logic" }, "2": { state: "after", words: "In logic after the Forest Temple" },
      "3": { state: "out", words: "Still asked for: Bomb Bag" } } as const;
    const m = areaMarks(a, (id) => id === "1", (id) => l[id as "1"]);
    assert.equal(m.marks, "1A0");
    assert.equal(m.words, "|In logic after the Forest Temple|Still asked for: Bomb Bag");
    assert.equal(areaMarks(a, () => false, (id) => l[id as "1"]).marks, "LA0");
  },

  "a rule is in logic when one of its ways is held; a bigger bag or the Longshot stand in": async (_game, assert) => {
    const items = new Map<string, number>([["Item_BombBag_Medium", 1], ["Item_Longshot", 1], ["Item_Token_Gold", 12]]);
    const have: Have = { count: (i) => items.get(i) ?? 0, keys: () => ({ got: 1, all: 2 }) };
    const none = new Set<string>();
    assert.equal(inLogic("-", undefined, have, none).state, "in");
    assert.equal(inLogic("BB,HS", undefined, have, none).state, "in", "Big Bomb Bag and Longshot");
    assert.equal(inLogic("?", undefined, have, none).state, "unknown");
    assert.equal(inLogic("LT/BM", undefined, have, none).words, "Still asked for: one of Lens of Truth or Boomerang");
    assert.equal(inLogic("BB,LT,BW/HM,IB", undefined, have, none).words, "Still asked for: Lens of Truth, Fairy Bow; or Megaton Hammer, Iron Boots");
    assert.equal(inLogic("BB", ["ForestTemple", "FireTemple"], have, new Set(["FireTemple"])).words, "In logic after the Forest Temple");
    assert.ok(wayHeld("T10", have).held && !wayHeld("T20", have).held);
    assert.deepEqual(wayHeld("K4", have).missing, ["the Forest Temple's small keys (1 of 2)"]);
    assert.equal(afterWords(["ForestTemple", "FireTemple", "WaterTemple"], new Set()), "the Forest, Fire and Water Temples");
    assert.equal(missingWords(["A", "B", "C", "D", "E", "F", "G", "H"]), "one of A, B, C, D, E, F or 2 others");
  },

  "the Checks page lists the areas and their counts (the fake game has no placement flags to mark one done)": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query("Test Forest") !== null, 600);
    await game.frames(40);
    const text = game.ui.text();
    assert.ok(text.includes("Test Forest") && text.includes("Test Field"), text);
    assert.ok(text.includes("0 of 4") && text.includes("0 / 2") && text.includes("0 / 1"), text);   // (with the pot's area, Test Pots)
    assert.ok(text.includes("In logic now") && text.includes("0 / 2, 1 in logic"), text);   // (a1's rule "-", a2's the Megaton Hammer)
    assert.deepEqual(game.ui.reachable().missed.map((n) => n.props?.focusKey ?? n.kind), [], "every area reached by the pad");
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "Go there picks the folder's map for Link's age": async (_game, assert) => {
    const d = [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: "InsideTheDekuTree", adult: "InsideTheDekuTree" },
      { child: null, adult: "GerudoFortress_Adult" }, { child: "GanonCastle", adult: "GanonCastle" }];
    assert.equal(mapFor("KokiriForest", "adult", d), "KokiriForest_Adult");
    assert.equal(mapFor("InsideTheDekuTree", "child", d), "InsideTheDekuTree");
    assert.equal(mapFor("GerudoFortress", "child", d), null, "no child map");
    assert.equal(mapFor("InsideGanonCastle", "child", d), null, "not GanonCastle's");
    assert.ok(inFolder("HyruleField_Child", "HyruleField") && !inFolder("InsideGanonCastle", "GanonCastle"));
  },

  "Go there in Link's own map asks to put him at the check's place (the fake game moves no Link while a page is open)": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child", { age: "child" }).setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);
    game.ui.activate(game.ui.find({ label: "Test Forest" }));
    await game.frames(40);
    assert.ok(game.ui.query({ focusKey: "check:00000000000000a1" }) !== null, game.ui.text() + " || " + JSON.stringify(game.ui.findAll({ kind: "Link" }).map((n) => n.props)).slice(0, 600));
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a1" }));
    await game.frames(5);
    assert.ok(game.logs.some((l) => l.text.includes("go there: Going to Chest by the tree")), game.logs.map((l) => l.text).join(" | "));
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "Go there waits a second and a half in Link's own map before it puts him (longer after a map change)": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child", { age: "child" }).setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);
    game.ui.activate(game.ui.find({ label: "Test Forest" }));
    await game.frames(40);
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a1" }));
    game.ui.host(null);   // (the page closed: Link may be moved)
    // (the fake game takes no move while a page has been open: the try is what is seen)
    const put = () => game.logs.some((l) => l.text.includes("go there: Chest by the tree: in play 1.5 s, putting Link"));
    await game.frames(60);
    assert.ok(!put(), "not within a second");
    await game.waitFor(put, 120).catch(() => assert.fail(game.logs.map((l) => l.text).join(" | ")));
    assert.ok(SETTLE_TRAVEL > SETTLE_SAME, "a map change waits longer");
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "junk is its own mark, and the Show row's lists leave out what they should": async (_game, assert) => {
    const [a] = byArea([{ area: "A", name: "1", id: "1" }, { area: "A", name: "2", id: "2" }]);
    const l = { state: "in", words: "In logic" } as const;
    assert.equal(areaMarks(a, () => false, () => l, (id) => id === "2").marks, "LJ", "junk over in logic");
    assert.equal(areaMarks(a, () => true, () => l, () => true).marks, "11", "done over junk");
    assert.deepEqual(["1", "L", "A", "J", "0"].map((m) => shown(m, 0)), [true, true, true, true, true]);
    assert.deepEqual(["1", "L", "A", "J", "0"].map((m) => shown(m, 1)), [false, true, true, false, true]);
    assert.deepEqual(["1", "L", "A", "J", "0"].map((m) => shown(m, 2)), [false, true, false, false, false]);
  },

  "Mark junk makes a press mark the check, and In logic only then leaves it out": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child", { age: "child" }).setPlayer({ life: 12, maxLife: 12 });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ focusKey: "junk-mode" }) !== null, 600);
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);   // (the areas drawn a frame later)
    if (game.ui.query({ focusKey: "check:00000000000000a1" }) === null) game.ui.activate(game.ui.find({ label: "Test Forest" }));
    await game.frames(40);
    game.ui.activate(game.ui.find({ focusKey: "junk-mode" }));
    await game.frames(5);
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a1" }));   // (its rule "-": in logic until junk)
    await game.frames(10);
    assert.ok(game.ui.text().includes("Junk"), game.ui.text());
    assert.ok(!game.logs.some((l) => l.text.includes("go there:")), "no Go there while marking");
    assert.ok(game.ui.text().includes("In logic now 0"), game.ui.text());
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a1" }));   // (again: counts again)
    await game.frames(10);
    assert.ok(game.ui.text().includes("In logic now 1"), game.ui.text());
    game.ui.activate(game.ui.find({ focusKey: "junk-mode" }));                 // (off again, for the tests after)
    await game.frames(5);
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "the mouse works the Show buttons, Mark junk and a junk press": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child", { age: "child" }).setPlayer({ life: 12, maxLife: 12 });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ focusKey: "show:0" }) !== null, 600);
    await game.frames(5);
    const last = game.ui.layout(game.ui.find({ focusKey: "show:2" })), row = game.ui.layout(game.ui.find({ focusKey: "junk-mode" }));
    assert.ok(last.x + last.width <= row.x + row.width + 1, `the buttons in the page's room: ${JSON.stringify(last)} ${JSON.stringify(row)}`);
    game.ui.click(game.ui.find({ focusKey: "show:2" }));
    await game.frames(10);
    assert.ok(!game.ui.text().includes("Test Field"), "In logic only: an area with nothing in logic left out: " + JSON.stringify(game.ui.layout(game.ui.find({ focusKey: "show:2" }))) + " " + game.ui.text());
    game.ui.click(game.ui.find({ focusKey: "show:0" }));
    await game.frames(10);
    assert.ok(game.ui.text().includes("Test Field"), "Every check again: " + game.ui.text());
    game.ui.click(game.ui.find({ focusKey: "junk-mode" }));
    await game.frames(10);
    assert.equal(game.ui.find({ focusKey: "junk-mode" }).props?.selected, true, "clicked on");
    game.ui.click(game.ui.find({ focusKey: "junk-mode" }));
    await game.frames(10);
    assert.equal(game.ui.find({ focusKey: "junk-mode" }).props?.selected ?? false, false, "clicked off");
    game.ui.click(game.ui.find({ focusKey: "junk-mode" }));
    await game.frames(5);
    if (game.ui.query({ focusKey: "check:00000000000000a1" }) === null) game.ui.click(game.ui.find({ label: "Test Forest" }));
    await game.frames(40);
    // (the row pressed wherever it is scrolled to: under the area's map now, below the fake screen's bottom, 2026-12-07)
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a1" }));
    await game.frames(10);
    assert.ok(game.ui.text().includes("Junk"), "a row pressed in Mark junk: " + game.ui.text());
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a1" }));
    game.ui.click(game.ui.find({ focusKey: "junk-mode" }));
    await game.frames(10);
    assert.ok(!game.ui.text().includes("Junk"), game.ui.text());
  } },

  "Go there says when Link is the wrong age for a check": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Adult", { age: "adult" }).setPlayer({ life: 12, maxLife: 12 });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);
    await game.frames(5);
    // (a section's open or shut is kept for the session: the test before may have opened it)
    if (game.ui.query({ focusKey: "check:00000000000000a2" }) === null) game.ui.activate(game.ui.find({ label: "Test Forest" }));
    await game.frames(60);
    assert.ok(game.ui.query({ focusKey: "check:00000000000000a2" }) !== null, game.ui.text());
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a2" }));
    await game.frames(5);
    assert.ok(game.logs.some((l) => l.text.includes("not there for adult Link")), game.logs.map((l) => l.text).join(" | "));
  } },

  "Triforce Hunt counts the done checks holding a piece, and says each new one and the win": async (_game, assert) => {
    const checks = [{ area: "A", name: "1", id: "1", piece: true }, { area: "A", name: "2", id: "2" }, { area: "A", name: "3", id: "3", piece: true }];
    assert.equal(piecesHeld(checks, (id) => id !== "3"), 1);
    assert.equal(piecesHeld(checks, () => true), 2);
    const t = { need: 2, total: 3 };
    assert.equal(pieceWords(0, 1, t), "Triforce Piece 1 of 2");
    assert.ok(pieceWords(1, 2, t)!.includes("you found them all"));
    assert.equal(pieceWords(2, 2, t), null, "no news");
    assert.equal(pieceWords(2, 1, t), null, "a load of an older save");
  },
  "the win needs the arrival's flag in the game (the mod's patches/), and goes on with it there": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child", { age: "child" }).setPlayer({ life: 12, maxLife: 12 });
    await game.frames(5);
    // (the test's own calls log apart from the mod's: what it says is not in game.logs)
    assert.equal(startWin(), false, "no flag yet");
    game.setFlag(WON_FLAG, 0, { kind: "bool" });
    assert.equal(startWin(), true, "the flag is there: set, and the travel asked");
    // (the test's own call's write and travel are not the mod's: the fake game shows neither; seen in play instead)
    await game.frames(30);
    assert.deepEqual(game.faults, [], "no fault");
  } },
  "a hint's area: foolish, on the way, or where an item is": async (_game, assert) => {
    assert.deepEqual(hintArea("They say that it is foolish to look in the Haunted Wasteland."), { area: "haunted wasteland", mark: 1 });
    assert.deepEqual(hintArea("They say that Zora's Domain is on the way of the hero."), { area: "zora's domain", mark: 2 });
    assert.deepEqual(hintArea("They say that the Fairy Bow can be found in Hyrule Field."), { area: "hyrule field", mark: 2 });
    assert.equal(hintArea("Something else."), null);
    const lines = ["They say that it is foolish to look in the Lost Woods.", "They say that the Longshot can be found in the Lost Woods."];
    assert.equal(areaHint("Lost Woods", lines), 2, "hinted wins over foolish");
    assert.equal(areaHint("The Lost Woods", lines.slice(0, 1)), 1);
    assert.equal(areaHint("Kokiri Forest", lines), 0);
  },

  "the stone nearest Link in his map, within 8": async (_game, assert) => {
    const s: Hint[] = [
      { name: "A", folder: "Field", at: [0, 0, 0], says: "a" },
      { name: "B", folder: "Field", at: [6, 0, 0], says: "b" },
      { name: "C", folder: "Forest", at: [1, 0, 0], says: "c" }];
    assert.equal(nearestStone(s, "Field_Child", { x: 4, y: 0, z: 0 })?.name, "B");
    assert.equal(nearestStone(s, "Field_Child", { x: 1, y: 0, z: 0 })?.name, "A", "C is in another map");
    assert.equal(nearestStone(s, "Field_Child", { x: 30, y: 0, z: 0 }), null, "none near");
    assert.equal(nearestStone(s, null, { x: 0, y: 0, z: 0 }), null);
  },

  "a stone's talk is heard once, its flag put out, its hint shown once": { fake: true, run: async (game, assert) => {
    // (the test's own import of hints.ts is not the mod's: the mod's log and page say what it heard)
    const heard = () => game.logs.filter((l) => l.text.startsWith("hints: Gossip Stone")).map((l) => l.text);
    game.setFlag(HEARD_FLAG, 0, { kind: "bool" });
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12, position: { x: 1, y: 0, z: 0 } });
    await game.frames(30);
    game.setFlag(HEARD_FLAG, 1, { kind: "bool" });
    await game.frames(5);
    assert.equal(game.flag(HEARD_FLAG), 0, "put out");
    assert.deepEqual(heard(), ["hints: Gossip Stone GOSSIP_TEST_02 heard"]);
    game.setFlag(HEARD_FLAG, 1, { kind: "bool" });
    await game.frames(5);
    assert.equal(heard().length, 1, "a stone heard again is not news");
    game.setPlayer({ position: { x: 49, y: 0, z: 0 } });
    game.setFlag(HEARD_FLAG, 1, { kind: "bool" });
    await game.frames(5);
    assert.equal(heard().length, 2, "the other stone");
    game.setPlayer({ position: { x: 25, y: 0, z: 0 } });
    game.setFlag(HEARD_FLAG, 1, { kind: "bool" });
    await game.frames(5);
    assert.equal(game.flag(HEARD_FLAG), 0, "put out with no stone near too");
    assert.ok(game.logs.some((l) => l.text.includes("none of the seed's is near Link")));
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Gossip Stones" }) !== null, 600);
    assert.ok(game.ui.text().includes("1 of 2 heard"), "two stones, the same words: shown once: " + game.ui.text());
    if (!game.ui.text().includes("Test Field.")) game.ui.activate(game.ui.find({ label: "Gossip Stones" }));
    await game.frames(30);
    assert.ok(game.ui.text().includes("They say that the Fairy Bow can be found in Test Field."), game.ui.text());
  } },
  "a door is found in the dungeon behind it; a boss room in the boss's room, come from the room's dungeon": async (_game, assert) => {
    const doors: Door[] = [
      { from: "FireTemple", to: "WaterTemple", fromName: "Fire Temple", toName: "Water Temple" },
      { from: "ForestTemple", to: "ForestTemple", fromName: "Forest Temple", toName: "Forest Temple" }];
    assert.deepEqual(doorsFoundIn(doors, "WaterTemple").map((d) => d.from), ["FireTemple"]);
    assert.deepEqual(doorsFoundIn(doors, "FireTemple").map((d) => d.from), [], "the Fire Temple's own map says nothing of its door");
    assert.deepEqual(doorsFoundIn(doors, null), []);
    assert.equal(doorLine(doors[0], false, false), null);
    assert.equal(doorLine(doors[0], true, false), "Water Temple");
    assert.equal(doorLine(doors[1], true, false), "itself");
    assert.equal(doorLine(doors[1], true, true), "its own boss");
    const room = { x: -4.5, y: 131.4, z: -70 };   // (by the Water Temple's boss's room's start)
    assert.ok(inBossRoom("WaterTemple", room));
    assert.ok(!inBossRoom("WaterTemple", { x: 200, y: 0, z: 0 }));
    const bosses: Door[] = [
      { from: "FireTemple", to: "WaterTemple", fromName: "Fire Temple", toName: "Water Temple" },
      { from: "WaterTemple", to: "WaterTemple", fromName: "Water Temple", toName: "Water Temple" }];
    assert.deepEqual(bossesFoundIn(bosses, "WaterTemple", room, "FireTemple").map((b) => b.from), ["FireTemple", "WaterTemple"]);
    assert.deepEqual(bossesFoundIn(bosses, "WaterTemple", room, "LakeHylia").map((b) => b.from), ["WaterTemple"],
      "come from elsewhere: only the room that keeps its own boss");
    assert.deepEqual(bossesFoundIn(bosses, "WaterTemple", { x: 200, y: 0, z: 0 }, "FireTemple"), [], "not in the boss's room");
    assert.deepEqual(bossesFoundIn(bosses, "WaterTemple", null, "FireTemple"), []);
  },

  "the Checks page fills in a door once Link has stood behind it": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.frames(30);
    game.enterMap("test-temple").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("doors: test-cave's door")), 300);
    assert.ok(game.logs.some((l) => l.text === "doors: test-cave's door found to lead to test-temple"), game.logs.map((l) => l.text).join(" | "));
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Doors and bosses" }) !== null, 600);
    assert.ok(game.ui.text().includes("1 of 2 doors, 0 of 1 boss rooms found"), game.ui.text());
    if (!game.ui.text().includes("not found yet")) game.ui.activate(game.ui.find({ label: "Doors and bosses" }));
    await game.frames(30);
    const t = game.ui.text();
    assert.ok(t.includes("Test Cave") && t.includes("Test Temple") && t.includes("not found yet"), t);
    assert.ok(t.includes("The boss room of") && t.includes("Fire Temple"), t);
  } },
  "an area's map: a mark's shape, the checks of Link's age in one map, all of them in view": async (_game, assert) => {
    assert.equal(markShape("Gold Skulltula on the wall"), "diamond");
    assert.equal(markShape("Chest (blue rupee), by the exit"), "square");
    assert.equal(markShape("Heart piece"), "circle");
    const c: MapCheck[] = [
      { id: "1", name: "a", folder: "Field", ages: "CA", face: [0, 0, 0] },
      { id: "2", name: "b", folder: "Field", ages: "A", face: [10, 0, 0] },
      { id: "3", name: "c", folder: "Grotto", ages: "CA", face: [0, 0, 0] },
      { id: "4", name: "d", folder: "Field", ages: "C" }];
    const m = mapChecks(c, null, "child");
    assert.equal(m.folder, "Field");
    assert.deepEqual(m.shown.map((x) => x.id), ["1"], "the adult's and the one with no place left out");
    assert.equal(m.elsewhere, 1);
    assert.equal(mapChecks(c, { map: "Grotto_01", x: 0, y: 0, z: 0, age: "adult" }).folder, "Grotto", "the map Link is in");
    const at = fit([[0, 0], [100, 50]], 300, 200);
    for (const [x, z] of [[0, 0], [100, 50]] as const) {
      const [px, py] = at(x, z);
      assert.ok(px >= 0 && px <= 300 && py >= 0 && py <= 200, `${x},${z} -> ${px},${py}`);
    }
    assert.ok(at(100, 0)[0] > at(0, 0)[0] && at(0, 50)[1] > at(0, 0)[1], "east to the right, south down");
    const wide = fit([[0, 0], [300, 216]], 1000 + 36, 720 + 36);
    assert.deepEqual(wide(0, 0).map(Math.round), [18, 18], "a picture fills its box: its corner at the pad");
    assert.deepEqual(wide(300, 216).map(Math.round), [1018, 738], "and its other corner");
    const apart = spread([[50, 50], [51, 50], [50, 52], [200, 50]], 20);
    for (let i = 0; i < apart.length; i++)
      for (let j = 0; j < i; j++)
        assert.ok(Math.hypot(apart[i][0] - apart[j][0], apart[i][1] - apart[j][1]) >= 19.9, `${i} and ${j} apart: ${JSON.stringify(apart)}`);
    assert.deepEqual(apart[0], [50, 50], "the first stays");
    assert.deepEqual(apart[3], [200, 50], "one with room stays");
    const pics: Picture[] = [
      { folder: "HyruleField", ages: "C", src: "maps/LakeHylia_Child_00.png", x: -200, z: 490, size: 422, w: 2000, h: 1440 },
      { folder: "HyruleField", ages: "C", src: "maps/HyruleField_Child_00.png", x: -23, z: 197, size: 736, w: 2000, h: 1440 },
      { folder: "HyruleField", ages: "A", src: "maps/HyruleField_Adult_00.png", x: -23, z: 197, size: 736, w: 2000, h: 1440 },
      { folder: "FireTemple", ages: "CA", dungeon: true, src: "maps/FireTemple_All.png", x: 17, z: -3, size: 220, w: 2000, h: 1440 }];
    assert.deepEqual(picturesFor(pics, "HyruleField", "child").map((p) => p.src), ["maps/LakeHylia_Child_00.png", "maps/HyruleField_Child_00.png"], "the lake under the field");
    assert.deepEqual(picturesFor(pics, "HyruleField", "adult").map((p) => p.src), ["maps/HyruleField_Adult_00.png"]);
    assert.deepEqual(picturesFor(pics, "FireTemple", null).map((p) => p.src), ["maps/FireTemple_All.png"]);
    const r = pictureRect(pics[3]);
    assert.deepEqual([r.x0, r.x1], [17 - 110, 17 + 110], "its width in metres, round its middle");
    assert.ok(Math.abs((r.z1 - r.z0) - 220 * 1440 / 2000) < 1e-9 && Math.abs((r.z0 + r.z1) / 2 + 3) < 1e-9, "its height by its shape");
  },

  "opening an area keeps the focus on its row, and the menu where it was": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest").setPlayer({ life: 12, maxLife: 12, position: { x: 10, y: 0, z: 10 } });
    await game.frames(30);
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);
    for (let i = 0; i < 30 && game.ui.help().label !== "Test Pots"; i++) { game.ui.nav("down"); await game.frames(2); }
    const y0 = game.ui.layout(game.ui.find({ focusKey: "area:Test Pots" })).y;
    const f0 = game.ui.layout(game.ui.find({ focusKey: "show:0" })).y;
    game.ui.nav("confirm");
    await game.frames(30);
    const y1 = game.ui.layout(game.ui.find({ focusKey: "area:Test Pots" })).y;
    const f1 = game.ui.layout(game.ui.find({ focusKey: "show:0" })).y;
    // (a row of its own in a Section in its place moved the focus to the page's first control, and the menu to its top,
    // the owner, 2026-12-07)
    assert.equal(game.ui.help().label, "Test Pots", "the focus stays on the area's row");
    assert.equal(y1, y0, `the row stays where it was (the top button ${f0} -> ${f1})`);
  } },
  "an area opened shows its map, a mark for each check of Link's age, and Link": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest").setPlayer({ life: 12, maxLife: 12, position: { x: 10, y: 0, z: 10 } });
    await game.frames(30);
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);
    if (game.ui.query({ focusKey: "check:00000000000000a1" }) === null) game.ui.activate(game.ui.find({ label: "Test Forest" }));
    await game.frames(60);
    const canvas = game.ui.find({ kind: "Canvas" });
    assert.ok(canvas, game.ui.text());
    const ops = game.ui.canvas(canvas) as { op: string; text?: string }[];
    assert.ok(ops.some((o) => o.op === "rect"), JSON.stringify(ops).slice(0, 400));
    assert.ok(ops.some((o) => o.op === "text" && o.text === "Link"), "Link is in this map: " + JSON.stringify(ops).slice(0, 600));
    assert.ok(game.ui.text().includes("1. Chest by the tree"), game.ui.text());
    // (the row the player is on: its check large with its number; the others dots, no number)
    // (Down to the first row, as the keys and the pad go: the rows are under the map now, below
    // the fake screen's bottom, where the pointer reaches nothing, 2026-12-07)
    for (let i = 0; i < 30 && game.ui.help().label !== "1. Chest by the tree"; i++) { game.ui.nav("down"); await game.frames(2); }
    await game.waitFor(() => (game.ui.canvas(game.ui.find({ kind: "Canvas" })) as { op: string; text?: string }[])
      .some((o) => o.op === "text" && String(o.text) === "1"), 120)
      .catch(() => assert.fail("the chosen row's number: " + JSON.stringify(game.ui.canvas(game.ui.find({ kind: "Canvas" }))).slice(0, 800)));
    const chosen = game.ui.canvas(game.ui.find({ kind: "Canvas" })) as { op: string; text?: string }[];
    assert.ok(!chosen.some((o) => o.op === "text" && String(o.text) === "2"), "another check's number not shown");
  } },
  "a grotto's check is drawn at its hole in the area, any other at itself": async (_game, assert) => {
    assert.deepEqual(mapSpot({ id: "g", name: "Chest", face: [-27, 67.6, 65.2], hole: [-17.4, 125, 52.6] }), [-17.4, 125, 52.6]);
    assert.deepEqual(mapSpot({ id: "c", name: "Chest", face: [1, 2, 3] }), [1, 2, 3]);
  },
  "a row's label names its area's check": async (_game, assert) => {
    const cs = [{ id: "a", name: "Chest", ages: "CA" }, { id: "b", name: "Chest (blue rupee), by the exit", ages: "CA" }] as MapCheck[];
    assert.equal(checkOfLabel(cs, "2. Chest (blue rupee), by the exit"), "b");
    assert.equal(checkOfLabel(cs, "1. Chest"), "a");
    assert.equal(checkOfLabel(cs, "3. Chest"), null, "no third");
    assert.equal(checkOfLabel(cs, "1. Other"), null, "another area's first");
    assert.equal(checkOfLabel(cs, "Show: All"), null);
  },
  "an upgrade gives the next of its family Link has not": async (_game, assert) => {
    const have = (m: Record<string, number>) => (item: string) => m[item] ?? 0;
    const g = familyOf("Item_Gauntlet_Gold");
    assert.equal(g, familyOf("Armor_Adult_Gauntlet_Silver"), "either spelling, one family");
    assert.equal(familyOf("Item_Bomb"), -1);
    assert.equal(nextOf(g, have({})), "Item_Gauntlet_Goron", "none yet: the first");
    assert.equal(nextOf(g, have({ Armor_Child_Gauntlet_Goron: 1 })), "Item_Gauntlet_Silver", "the pouch's spelling counts");
    assert.equal(level(g, have({ Armor_Adult_Gauntlet_Gold: 1 })), 3, "the biggest held: the whole family");
    assert.equal(nextOf(g, have({ Armor_Adult_Gauntlet_Gold: 1 })), "Item_Gauntlet_Gold", "whole: its last, as it was");
    const bow = familyOf("Item_Quiver_Large");
    assert.equal(nextOf(bow, have({ Weapon_Range_Bow: 1 })), "Item_Quiver_Medium");
    assert.equal(nextOf(familyOf("Item_Longshot"), have({ Item_Hookshot: 1 })), "Item_Longshot");
  },

  "with Progressive items the upgrade's chest gives the next one, and changes when Link gets it": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.rewards["00000000000000a2"] !== undefined, 600);
    assert.equal(game.rewards["00000000000000a2"], "Item_Gauntlet_Goron", JSON.stringify(game.rewards));
    game.setHeld("Armor_Child_Gauntlet_Goron", 1);
    await game.frames(30);
    assert.equal(game.rewards["00000000000000a2"], "Item_Gauntlet_Silver", "the next, once the first is held");
    assert.ok(game.logs.some((l) => l.text.startsWith("progressive: on, 1 checks")), game.logs.map((l) => l.text).join(" | "));
  } },

  "the net grants the next of a family when an upgrade's opening brought Link nothing of it": async (_game, assert) => {
    const hook = familyOf("Item_Hookshot");
    assert.equal(netGives(hook, 1, 1), "Item_Longshot", "the Hookshot again: the Longshot");
    assert.equal(netGives(hook, 0, 1), null, "the first: right as it is");
    assert.equal(netGives(hook, 1, 2), null, "the next: right as it is");
    assert.equal(netGives(hook, 2, 2), null, "the family whole: nothing more");
    assert.equal(familyOf("Weapon_Range_Longshot"), hook, "the pouch's spelling");
    const g = familyOf("Item_Gauntlet_Gold");
    assert.equal(netGives(g, 1, 1), "Item_Gauntlet_Silver");
    assert.equal(netGives(g, 0, 0), "Item_Gauntlet_Goron");
    assert.ok(chestOpened(false, true, "movie", "ZoraRiver_Child", "ZoraRiver"), "opened in its map, in its scene");
    assert.ok(!chestOpened(null, true, "play", "ZoraRiver_Child", "ZoraRiver"), "not known before: a load");
    assert.ok(!chestOpened(false, true, "play", "KokiriForest_Child", "ZoraRiver"), "another map: not an opening here");
    assert.ok(!chestOpened(true, true, "play", "ZoraRiver_Child", "ZoraRiver"), "open already");
  },

  "an upgrade's chest opened with nothing new got is followed by the next (the owner's order, 2026-12-06)": { fake: true, timeout: 1200, run: async (game, assert) => {
    game.enterMap("test-forest").setPlayer({ life: 12, maxLife: 12 });
    game.setHeld("Armor_Child_Gauntlet_Goron", 1);
    await game.frames(90);
    game.setFlag(`IsTreasureBoxOpen.${BigInt("0x00000000000000a2")}`, 1);
    await game.frames(420);
    const items = game.grants.map((g) => g.item);
    assert.ok(items.includes("Item_Gauntlet_Silver"), `granted: ${items.join(", ")} | ${game.logs.map((l) => l.text).join(" | ")}`);
  } },

  "an upgrade's chest that brought the next is left as it is": { fake: true, timeout: 1200, run: async (game, assert) => {
    game.enterMap("test-forest").setPlayer({ life: 12, maxLife: 12 });
    await game.frames(90);
    const before = game.grants.length;
    game.setFlag(`IsTreasureBoxOpen.${BigInt("0x00000000000000a2")}`, 1);
    await game.frames(30);
    game.setHeld("Armor_Child_Gauntlet_Goron", 1);
    await game.frames(420);
    assert.equal(game.grants.slice(before).filter((g) => /Gauntlet/.test(g.item)).length, 0, game.grants.map((g) => g.item).join(", "));
  } },

  "a blue warp leads out by the door Link came in by": async (_game, assert) => {
    const doors: Door[] = [{ from: "DodongoCavern", to: "FireTemple", fromName: "Dodongo's Cavern", toName: "Fire Temple" },
                           { from: "FireTemple", to: "DodongoCavern", fromName: "Fire Temple", toName: "Dodongo's Cavern" }];
    const bosses: Door[] = [{ from: "FireTemple", to: "WaterTemple", fromName: "Fire Temple", toName: "Water Temple" }];
    assert.equal(warpOutDoor("WaterTemple", doors, bosses), "DodongoCavern", "Morpha from the Fire Temple's room, the Fire Temple behind Dodongo's door");
    assert.equal(warpOutDoor("DodongoCavern", doors, bosses), "FireTemple", "no boss moved: the dungeon's door");
    assert.equal(warpOutDoor("ForestTemple", doors, bosses), "ForestTemple", "nothing moved: its own");
    assert.equal(warpOutPlace("ForestTemple", false, doors, bosses), null, "its own door, the same age: the game's place");
    assert.equal(warpOutPlace("ForestTemple", true, doors, bosses)?.folder, "SacredForestMeadow", "its own door, aged: still taken");
    const p = warpOutPlace("WaterTemple", false, doors, bosses);
    assert.equal(p?.folder, "DeathMountainTrail");
    assert.deepEqual(p?.at, [-44.3, 109.72, -17.63]);
    assert.equal(bossDungeon("WaterTemple_Adult"), "WaterTemple");
    assert.equal(bossDungeon("KokiriForest_Child"), null);
    const J = "InsideJabuJabuBelly";
    const none = { atBoss: null, sceneAt: null };
    const opening = look(look(none, J, "play", true, true, 0), J, "movie", true, true, 1);
    assert.deepEqual(opening, { atBoss: J, sceneAt: 1 }, "a scene in the room, alive");
    const fought = look(opening, J, "play", true, true, 100);
    assert.equal(rodeOut(fought, 100), false, "the opening scene long before: the fight, no ride");
    const ride = look(fought, J, "movie", true, true, 200);
    const after = look(look(ride, J, "play", true, true, 205), J, "loading", false, true, 206);
    assert.equal(rodeOut(after, 207), true, "the ride's scene, a moment in play in the room, the load (the owner's run)");
    assert.equal(rodeOut(look(after, J, "play", false, true, 210), 210), false, "back out of the room in play: no ride");
    assert.deepEqual(look(none, J, "movie", true, false, 5), none, "a death's scenes: no ride");
  },

  "a ride out of the boss's room is followed out to the door's outside (the test seed: Morpha fought from the Fire Temple's room)": { fake: true, timeout: 1200, run: async (game, assert) => {
    game.enterMap("WaterTemple_Adult", { age: "adult" }).setPlayer({ life: 12, maxLife: 12, position: { x: -4.5, y: 131.4, z: -75.3 } });
    await game.frames(10);
    game.setState({ mode: "movie" });
    await game.frames(30);
    game.setState({ mode: "play" });
    await game.frames(20);
    game.setState({ mode: "loading" }).setPlayer({ position: { x: 0, y: 0, z: 0 } });
    await game.frames(10);
    game.enterMap("LakeHylia_Adult", { age: "adult" });
    game.setState({ mode: "play" });
    await game.frames(300);
    const text = game.logs.map((l) => l.text).join(" | ");
    assert.ok(text.includes("warp: WaterTemple's boss was fought by the door of FireTemple: to outside the Fire Temple"), text);
  } },

  "a death in the boss's room is no warp": { fake: true, timeout: 1200, run: async (game, assert) => {
    game.enterMap("WaterTemple_Adult", { age: "adult" }).setPlayer({ life: 0, maxLife: 12, position: { x: -4.5, y: 131.4, z: -75.3 } });
    await game.frames(10);
    game.setState({ mode: "movie" });
    await game.frames(30);
    game.enterMap("LakeHylia_Adult", { age: "adult" });
    game.setState({ mode: "play" });
    await game.frames(300);
    assert.ok(!game.logs.some((l) => l.text.includes("warp ridden") || l.text.includes("fought by")), game.logs.map((l) => l.text).join(" | "));
  } },
} satisfies Tests;
