// The tracker's logic pass in the running page (checkspage.tsx logicStep): what the rules read moves in the MIDDLE of
// a pass (an item gained, an item lost, a small key's check done and undone, a temple done, another save loaded, another
// page), and when the page has come to rest every check's answer (tracked.logicOf) is what inLogic says of what is
// held then. A pass that kept an answer worked out before the move would show it here: nothing may carry over a move.
//
// `mod test`'s time.now() is not a clock (3 µs a call): the pass's budget never ends a slice, so a pass is 16 checks a
// frame, 8 of them answered afresh at most, and the items are read 8 a frame, round and round. A move is made so many frames after another that it is
// seen while the pass the first one started still runs.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { madeSeed } from "./checks.test.ts";
import { refWorld as world } from "./worldref.ts";
import { chestFlag, isGift, readChecks, type Check } from "../src/checks.ts";
import { inLogic, LOGIC_ITEMS, STORY_TEMPLES, TEMPLE_SCENES, TOKEN_ITEM, type Have } from "../src/rules.ts";
import { logicPart, setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import { SHOW_LETTER } from "../src/bottles.ts";
import { held as heldNow } from "longshot/items";

const LOGIC_PER_FRAME = 16, ITEMS_PER_FRAME = 8;   // (checkspage.tsx LOGIC_PER_FRAME, PER_FRAME)
const NOCTURNE = "HavePlayedEvent.Dm_MelodyGet_Shadow";
// (read by the page through a bottle's state or the magic meter, not the pouch's count, and the tokens counted by the
//  rules' thresholds: left as they are)
const NOT_SET = ["Item_ZeldaLetter", "Item_Bottle", "Item_Bottle_Milk", "Item_MagicMeter", "Item_FairyBless_MPDouble", TOKEN_ITEM];

/** What the page holds now, as a Have of the test's own: the items by the page's counts (checked against what the
 *  test set, below), the keys by the page's checks done, the temples and the Nocturne's scene by the game's flags. */
const pageHave = (): Have => ({
  count: (i) => tracked.count(i),
  keys: (dungeon, boss) => {
    let got = 0, all = 0;
    for (const c of tracked.all()) if (c.key && c.key.dungeon === dungeon && c.key.boss === boss) { all++; if (tracked.isDone(c.id)) got++; }
    return { got, all };
  },
});
const templesOf = (game: FakeGame): Set<string> => new Set(STORY_TEMPLES.filter((_, i) => game.flag(TEMPLE_SCENES[i]) === 1));
function nocturneOf(game: FakeGame): boolean | null {
  const temple = game.flag(TEMPLE_SCENES[STORY_TEMPLES.indexOf("ShadowTemple")]), scene = game.flag(NOCTURNE);
  return temple === undefined || scene === undefined ? null : scene === 1;
}

/** The checks whose shown answer is not inLogic's of what is held now. */
function stale(game: FakeGame): string[] {
  const have = pageHave(), done = templesOf(game), nocturne = nocturneOf(game), out: string[] = [];
  // (Ruto's Letter held, not shown, and the way to King Zora open, by the diving game's rule: a missing bottle's words, bug 902)
  const diving = tracked.all().find((c) => c.name === "The Zoras' diving game");
  have.letterBottle = have.count("Item_Bottle_Letter") > 0 && !have.count("Item_Bottle") && game.flag(SHOW_LETTER) !== 1 && !!diving &&
    inLogic(diving.rule, diving.after, have, done, diving.folder, diving.id, nocturne).state === "in";
  for (const c of tracked.all()) {
    const want = inLogic(c.rule, c.after, have, done, c.folder, c.id, nocturne), got = tracked.logicOf(c.id);
    if (JSON.stringify(got) !== JSON.stringify(want)) out.push(`${c.area}: ${c.name}: shown ${JSON.stringify(got)}, is ${JSON.stringify(want)}`);
  }
  return out;
}
const shownNow = (): Map<string, string> => new Map(tracked.all().map((c) => [c.id, JSON.stringify(tracked.logicOf(c.id))]));

/** The rules a frame may answer afresh, at most (checkspage.tsx LOGIC_FRESH), and its time in milliseconds (LOGIC_MS). */
const FRESH = 8, BUDGET_MS = 0.5;

const tests: Tests = {
  "page: pure: a frame's part of the logic pass ends once 0.5 ms are spent, by a clock that runs; else after 8 rules answered afresh or 16 checks": (_game, assert) => {
    /** One part from check 3 on, each check taking `ms` and answered afresh or not: the checks done and the time spent. */
    const part = (ms: number, fresh: (i: number) => boolean, n = 1000): { done: number; spent: number; next: number } => {
      let clock = 1000, done = 0;
      const next = logicPart(3, n, (i) => { assert.equal(i, 3 + done, "in turn, none left out"); done++; clock += ms; return fresh(i); }, () => clock);
      return { done, spent: clock - 1000, next };
    };
    for (const fresh of [true, false]) {
      for (const ms of [0.05, 0.125, 0.2, 0.3, 0.6, 5]) {
        const p = part(ms, () => fresh), said = `${ms} ms a check, ${fresh ? "afresh" : "known"}`;
        assert.equal(p.next, 3 + p.done, said);
        assert.ok(p.done >= 1, `${said}: at least one, or the pass never ends`);
        assert.ok(p.spent - ms <= BUDGET_MS + 1e-9, `${said}: ${p.done} checks, ${p.spent} ms: another begun after ${BUDGET_MS} ms were spent`);
      }
      assert.equal(part(0.3, () => fresh).done, 2);
      assert.equal(part(5, () => fresh).done, 1);
    }
    assert.equal(part(0, () => false).done, LOGIC_PER_FRAME, "known answers alone: 16 checks");
    assert.equal(part(0, () => false, 10).next, 10, "never past the last check");
    assert.equal(part(0, () => true).done, FRESH, "all afresh, no time spent: 8");
    assert.equal(part(0, (i) => i % 2 === 1).done, 2 * FRESH - 1, "every second one afresh");
  },

  "page: a frame of the first logic pass answers 8 rules afresh at most, and the pass answers every check": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 32);
      startChecks(null, "", "", null, null);
      setFiles(kept.files);
      const all = tracked.all(), known = new Set<string>(), seen = new Set<string>();
      let most = 0, frames = 0;
      for (; known.size < all.length && frames < 1000; frames++) {
        await game.frames(1);
        let fresh = 0;
        for (const c of all) {
          if (known.has(c.id) || !tracked.logicOf(c.id)) continue;
          known.add(c.id);
          // (as logicOnce shares them: by the rule and its story wait; a check of Kakariko or with no rule each its own)
          const key = !c.rule || c.folder === "KakarikoVillage" ? `id ${c.id}` : `${c.rule}\n${c.after?.join(",") ?? ""}`;
          if (!seen.has(key)) { seen.add(key); fresh++; }
        }
        most = Math.max(most, fresh);
      }
      log.info(`[measure] ${all.length} checks, ${seen.size} rules: the first pass over ${frames} frames, ${most} afresh in one at most`);
      assert.equal(known.size, all.length, "every check answered");
      assert.ok(most <= FRESH, `${most} rules answered afresh in one frame, ${FRESH} at most`);
    },
  },

  "page: what the rules read moves in the middle of a logic pass, and every check's answer at rest is inLogic's of what is held then": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      // (a seed with a check that waits for one story temple alone: 31 had one until the Spirit Temple's hand chests
      //  asked the temple's small keys, 2026-12-23, and nearly every seed's placement moved; 32 to 35 each have one)
      const kept = await madeSeed(game, 32);
      // (the page of this test's own copy of the module, as tracker.test.ts runs it: started with no seed, which hooks
      //  its frame's work, then given the made seed's files)
      startChecks(null, "", "", null, null);
      setFiles(kept.files);
      const checks: Check[] = readChecks(kept.files);
      assert.equal(tracked.all().length, checks.length, "the page's checks");
      const n = checks.length;
      // a pass: n / 16 frames; the items: all read once in `round` frames; the done marks' sweep: n / 8 frames
      const pass = Math.ceil(n / LOGIC_PER_FRAME), round = Math.ceil(LOGIC_ITEMS.length / ITEMS_PER_FRAME);
      const rest = Math.ceil(n / ITEMS_PER_FRAME) + pass + 2 * round + 20;
      // (a first move is seen in frames 1..round after it and starts a pass that ends `pass` frames later; a second,
      //  made `at` frames after the first, is seen at at+1..at+round: inside that pass whenever the first was seen)
      const at = pass - round - 1;
      assert.ok(at > round, `a pass of ${pass} frames is longer than two rounds of the items' reads (${round} frames)`);
      const held = new Map<string, number>();
      const hold = (item: string, count: number): void => { game.setHeld(item, count); held.set(item, count); };
      for (const i of LOGIC_ITEMS) if (!NOT_SET.includes(i)) hold(i, 1);
      await game.frames(rest);
      const counted = (): string[] => [...held].filter(([i, c]) => tracked.count(i) !== c).map(([i, c]) => `${i}: the page counts ${tracked.count(i)}, the test set ${c}`);
      assert.ok(counted().length === 0, `the page counts what the test gave Link: ${counted().join(" ; ")}`);
      { const bad = stale(game); assert.ok(bad.length === 0, `at rest before any move: ${bad.length} not inLogic's: ${bad.slice(0, 3).join(" ; ")}`); }

      // the two items whose loss moves the most answers, by inLogic alone (one for the move, one to start a pass)
      const lossOf = (item: string): number => {
        const have = pageHave(), without: Have = { count: (i) => (i === item ? 0 : have.count(i)), keys: have.keys };
        const done = templesOf(game), nocturne = nocturneOf(game);
        return checks.filter((c) => JSON.stringify(inLogic(c.rule, c.after, have, done, c.folder, c.id, nocturne)) !==
          JSON.stringify(inLogic(c.rule, c.after, without, done, c.folder, c.id, nocturne))).length;
      };
      const byLoss = [...held.keys()].map((i) => [i, lossOf(i)] as const).sort((a, b) => b[1] - a[1]);
      const [item, itemMoves] = byLoss[0], [starter, starterMoves] = byLoss[1];
      assert.ok(itemMoves > 0 && starterMoves > 0, `losing ${item} moves ${itemMoves} answers, ${starter} ${starterMoves}`);
      // a small key's check of the dungeon with the most small keys' checks; and the page without half of that
      // dungeon's (the same rules' words, another answer: "small keys (0 of 5)" is not "(0 of 3)")
      const keyChecks = checks.filter((c) => c.key && !c.key.boss);
      const dungeons = [...new Set(keyChecks.map((c) => c.key!.dungeon))].map((d) => [d, keyChecks.filter((c) => c.key!.dungeon === d)] as const).sort((a, b) => b[1].length - a[1].length);
      assert.ok(dungeons.length > 0 && dungeons[0][1].length >= 2, "a dungeon with two small keys' checks");
      // (the check done and undone: a chest of them, told by its flag as the game tells it)
      const [dungeon, itsKeys] = dungeons.find(([, cs]) => cs.length >= 2 && cs.some((c) => chestFlag(c) !== null)) ?? dungeons[0];
      const keyCheck = itsKeys.find((c) => chestFlag(c) !== null)!;
      assert.ok(keyCheck, "a chest that holds a small key");
      const gone = new Set(itsKeys.filter((c) => c !== keyCheck).slice(0, Math.ceil(itsKeys.length / 2)).map((c) => c.id));
      const other = { ...kept.files, "checks.txt": kept.files["checks.txt"]!.split("\n").filter((row) => !gone.has(row.split("|")[6])).join("\n") };
      const otherKeys = readChecks(other).filter((c) => c.key && !c.key.boss && c.key.dungeon === dungeon).length;
      assert.ok(otherKeys > 0 && otherKeys < itsKeys.length, `the other page's small keys' checks of ${dungeon}: ${otherKeys} of ${itsKeys.length} (${readChecks(other).length} of ${n} checks)`);
      const otherN = readChecks(other).length;
      log.info(`[measure] ${n} checks, a pass ${pass} frames, the items' round ${round} frames, the second move ${at} frames after the first, rest ${rest} frames; item ${item} (${itemMoves} answers), starter ${starter} (${starterMoves}), key check ${keyCheck.area}: ${keyCheck.name} (${dungeon}, ${itsKeys.length} small keys' checks, ${itsKeys.length - otherKeys} left out of the other page)`);

      const failed: string[] = [];
      let starterHeld = 1;
      /** A pass started (the starter item lost or found again), then `move` in the middle of it; at rest, the answers. */
      const mid = async (name: string, move: () => void, after?: () => string | null): Promise<void> => {
        const before = shownNow();
        starterHeld = 1 - starterHeld;
        hold(starter, starterHeld);
        await game.frames(at);
        move();
        await game.frames(rest);
        const now = shownNow();
        let moved = 0;
        for (const [id, l] of now) if (before.get(id) !== l) moved++;
        const said = after ? after() : null;
        const bad = stale(game), wrong = [...counted(), ...(said ? [said] : [])];
        log.info(`[measure] ${name}: ${moved} answers moved, ${bad.length} of ${now.size} not inLogic's${bad.length ? `: ${bad.slice(0, 3).join(" ; ")}` : ""}${wrong.length ? `; not as set: ${wrong.join(" ; ")}` : ""}`);
        if (bad.length) failed.push(`${name}: ${bad.length} answers kept from before the move, the first: ${bad[0]}`);
        if (wrong.length) failed.push(`${name}: the move did not reach the page: ${wrong.join(" ; ")}`);
        if (moved === 0) failed.push(`${name}: no answer moved`);
      };
      const keyDone = (want: boolean) => (): string | null => (tracked.isDone(keyCheck.id) === want ? null : `the key's check done: ${!want}`);
      const flag = chestFlag(keyCheck)!;
      // (done: the chest's flag, and the placement's word, which the page looks at in its frame; undone: the flag)
      const setKey = (is: boolean): void => {
        game.setFlag(flag, is ? 1 : 0);
        if (is && /^[0-9a-f]{16}$/.test(keyCheck.id)) game.checkPlace(keyCheck.id, { map: keyCheck.folder });
      };

      game.saveGame(1);   // (the save loaded below: no key's check done, no temple; the fake game's load gives back the flags, not what Link holds)
      await game.frames(3);
      await mid("an item lost", () => hold(item, 0));
      await mid("an item gained", () => hold(item, 1));
      await mid("a small key's check done", () => setKey(true), keyDone(true));
      {
        // (undone: only the sweep of the done marks sees a chest's flag go back, in its turn: tried at each fourth
        //  frame of a pass, so that one of them is the middle of it)
        for (let wait = 0; wait < pass; wait += 4) {
          const before = shownNow();
          starterHeld = 1 - starterHeld;
          hold(starter, starterHeld);
          await game.frames(wait);
          setKey(false);
          await game.frames(rest);
          const bad = stale(game);
          let moved = 0;
          for (const [id, l] of shownNow()) if (before.get(id) !== l) moved++;
          log.info(`[measure] a small key's check undone ${wait} frames into a move: ${moved} answers moved, ${bad.length} not inLogic's${bad.length ? `: ${bad.slice(0, 2).join(" ; ")}` : ""}`);
          if (bad.length) failed.push(`a small key's check undone (${wait} frames in): ${bad.length} answers kept from before the move, the first: ${bad[0]}`);
          if (tracked.isDone(keyCheck.id)) failed.push(`a small key's check undone (${wait} frames in): still done`);
          setKey(true);
          await game.frames(rest);
          assert.ok(tracked.isDone(keyCheck.id), "the key's check done again");
        }
        setKey(false);
        await game.frames(rest);
      }
      // a temple done: the one the most checks wait for. Their rules ask for the temple's keys too, so its keys'
      // checks are done first (a chest's by its flag, a shelf's by its own, another by its placement's word), and
      // everything is held (the starter found again): the checks then wait for the temple alone
      if (!starterHeld) { hold(starter, 1); starterHeld = 1; }
      // (a gift's check is done by its item given beside it: a temple with a key at one is passed over)
      const canDo = (t: string): boolean => checks.every((c) => c.key?.dungeon !== t || !(isGift(c) && c.gift));
      const most = STORY_TEMPLES.filter(canDo).map((t) => [t, checks.filter((c) => c.after?.length === 1 && c.after[0] === t).length] as const).sort((a, b) => b[1] - a[1])[0]?.[0];
      assert.ok(most, "a temple whose keys' checks the test can do");
      for (const c of checks) if (c.key?.dungeon === most) {
        const f = chestFlag(c);
        if (f !== null) game.setFlag(f, 1);
        else if (c.shelf) game.setFlag(c.shelf.flag, 0);
        else if (/^[0-9a-f]{16}$/.test(c.id)) game.checkPlace(c.id, { map: c.folder });
      }
      await game.frames(rest);
      starterHeld = 0;   // (so that the pass is started by the starter found again: everything is held when the temple is done)
      hold(starter, 0);
      await game.frames(rest);
      // (the checks that wait for the temple alone once the starter is found again: by inLogic)
      const have = pageHave(), withStarter: Have = { count: (i) => (i === starter ? 1 : have.count(i)), keys: have.keys };
      const waiting = checks.filter((c) => c.after?.includes(most) && inLogic(c.rule, c.after, withStarter, templesOf(game), c.folder, c.id, nocturneOf(game)).state === "after");
      const temple = most;
      assert.ok(waiting.length > 0, `a check waits for ${most} alone: ${checks.filter((c) => c.after?.length).map((c) => `${c.name} [${c.after}] ${inLogic(c.rule, c.after, withStarter, templesOf(game), c.folder, c.id, nocturneOf(game)).words}`).join(" ; ")}`);
      log.info(`[measure] ${most}'s keys' checks done: ${waiting.length} checks wait for the temple alone, the first at place ${checks.indexOf(waiting[0])} of the list: ${waiting.map((c) => `${c.area}: ${c.name}`).join(" ; ")}`);
      // (the temple's flag is read once in a round of the items, and the waiting check is far down the list: tried at
      //  each fourth frame of a pass, so that one of them is after the check's turn and before the pass's end)
      const scene = TEMPLE_SCENES[STORY_TEMPLES.indexOf(temple)], word = temple.replace("Temple", "");
      for (let wait = 0; wait < pass; wait += 4) {
        hold(starter, 1);
        await game.frames(wait);
        game.setFlag(scene, 1, { kind: "bool" });
        await game.frames(rest);
        const bad = stale(game), still = waiting.filter((c) => tracked.logicOf(c.id)?.state !== "in");
        log.info(`[measure] a temple done (${temple}) ${wait} frames into a move: ${bad.length} not inLogic's${bad.length ? `: ${bad.slice(0, 2).join(" ; ")}` : ""}`);
        if (bad.length) failed.push(`a temple done (${wait} frames in): ${bad.length} answers kept from before the move, the first: ${bad[0]}`);
        if (still.length) failed.push(`a temple done (${wait} frames in): ${still.length} checks still wait for the ${word} Temple`);
        game.setFlag(scene, 0, { kind: "bool" });
        hold(starter, 0);
        await game.frames(rest);
        assert.ok(!templesOf(game).has(temple), "the temple not done again");
      }
      game.setFlag(scene, 1, { kind: "bool" });
      starterHeld = 0;
      await game.frames(rest);
      hold(item, 0);
      setKey(true);
      await game.frames(rest);
      { const bad = stale(game); assert.ok(bad.length === 0, `at rest before the save is loaded: ${bad.length} not inLogic's: ${bad.slice(0, 3).join(" ; ")}`); }
      await mid("another save loaded", () => {
        game.loadSlot(1);
        game.setState({ mode: "play" }).enterMap("KakarikoVillage_Child");
      }, () => {
        // (what the loaded save holds is the fake game's to say: read back, and told)
        const back = [...held].filter(([i, c]) => (heldNow(i) ?? 0) !== c).map(([i]) => i);
        for (const i of back) held.set(i, heldNow(i) ?? 0);
        log.info(`[measure] the loaded save: ${back.length ? `holds again ${back.join(", ")}` : "holds what was held"}; temples done ${[...templesOf(game)].join(", ") || "none"}; the key's check done ${tracked.isDone(keyCheck.id)}`);
        return null;
      });
      await mid("another page (the seed's, without some of a dungeon's small keys' checks)", () => setFiles(other));
      assert.equal(tracked.all().length, otherN, "the other page is shown");
      await mid("the seed's page again", () => setFiles(kept.files));
      assert.equal(tracked.all().length, n, "the seed's page is shown");
      assert.ok(failed.length === 0, `${failed.length} moves in the middle of a pass left answers that are not inLogic's: ${failed.join(" | ")}`);
    },
  },
};

export default tests;
