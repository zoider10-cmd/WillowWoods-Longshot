// A save older than the mod's notes of it is told (bug 691): a save file put back from a backup comes with the notes of
// later play, for Longshot keeps a slot's notes beside the game's saves and loads them by the slot's number alone. The
// time played, kept in the notes, is compared with the slot's own. Simulated clocks and events: no save file is read.
import type { FakeGame, Tests } from "longshot/testing";
import { GIVE_UP_MS, NotesAge, OLDER, PLAY_KEY, gameNotesAge, notesBehind, slotListed } from "../src/notesage.ts";
import { NOTICE_MOST } from "../src/saveguard.ts";
import { putSave } from "../src/saveseed.ts";
import { NOTES_REFUSED, SAVE_OLDER } from "../src/wordswaiting.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

const PLAY = { mode: "play", loading: false }, LOADING = { mode: "loading", loading: true }, TITLE = { mode: "title", loading: false }, MENU = { mode: "paused", loading: false };

/** A game of 60 frames a second: the save's own count, the slots' files with their notes, and the watch on them. */
function world() {
  const files = new Map<number, { time: number | null; notes: number | null }>();
  const g = { st: TITLE as { mode: string; loading: boolean }, t: 0, live: 0 as number | null, slot: null as number | null, notes: null as number | null, warned: 0, frames: 0, noTimes: false };
  const age = new NotesAge({
    state: () => g.st, slot: () => g.slot, now: () => g.t, live: () => g.live,
    slotTime: (n) => (g.noTimes ? null : files.get(n)?.time ?? null),
    notes: () => g.notes, keep: (v) => { g.notes = v; }, warn: () => { g.warned++; }, log: () => {},
  });
  const w = {
    g, files, age,
    /** `s` seconds in `st`; the game counts them in play */
    run(s: number, st = PLAY) {
      g.st = st;
      for (let k = 0; k < s * 60; k++) {
        g.t += 1000 / 60;
        if (st === PLAY && ++g.frames % 60 === 0 && g.live !== null) g.live++;
        age.step();
      }
    },
    /** the game writes the slot; `notes`: the copy Longshot took (left out: as they are now) */
    save(n: number, notes = g.notes) { files.set(n, { time: g.live, notes }); g.slot = n; },
    /** the slot is loaded: its notes at once, the game's own flags after `late` seconds of play */
    load(n: number, late = 0) {
      const f = files.get(n)!;
      g.st = LOADING; g.slot = n; g.notes = f.notes;
      age.loaded(n);
      w.run(2, LOADING);
      if (late) w.run(late);
      if (g.live !== null) g.live = f.time;
      w.run(1);
    },
    title() { g.st = TITLE; g.slot = null; g.notes = null; age.loaded(null); w.run(3, TITLE); },
    begin() { w.title(); g.live = 0; w.run(1); },
  };
  return w;
}

export default {
  "save notes: a save put back from a backup is told, once a load, and no more once it is saved again (bug 691)": (_game, assert) => {
    const w = world();
    w.begin();
    w.run(600); w.save(0);
    const backup = { ...w.files.get(0)! };
    w.run(300); w.save(0);
    assert.ok(w.g.notes! >= 899, `the time played is in the notes: ${w.g.notes}`);
    w.title();
    w.files.set(0, { time: backup.time, notes: w.files.get(0)!.notes });   // (the game's file put back, the notes left)
    w.load(0);
    assert.equal(w.g.warned, 1, "five minutes older than its notes");
    w.run(120);
    assert.equal(w.g.warned, 1, "said once");
    w.load(0);
    assert.equal(w.g.warned, 2, "loaded again unsaved: said again");
    w.run(10); w.save(0);
    w.load(0);
    assert.equal(w.g.warned, 2, "saved since: the notes are of this play now");
  },
  "save notes: a backup is told too when it is loaded from the pause menu, the game's flags coming late (bug 691)": (_game, assert) => {
    for (const before of [30, 5000]) {   // (the count of the game played before is the lower, or the higher)
      const w = world();
      w.begin();
      w.run(600); w.save(0);
      const old = w.g.live;
      w.run(300); w.save(0);
      w.files.set(0, { time: old, notes: w.g.notes });
      w.g.live = before;
      w.load(0, 8);
      assert.equal(w.g.warned, 1, `after a game of ${before} s`);
    }
  },
  "save notes: ordinary play never warns (bug 691)": (_game, assert) => {
    const w = world(), quiet = (why: string) => assert.equal(w.g.warned, 0, why);
    w.begin();
    w.run(400); w.save(0);
    w.run(200); w.load(0); quiet("back to the last save: the play since is dropped, its notes with it");
    w.run(300);
    const asked = w.g.notes;
    w.run(9); w.save(0, asked); w.load(0); quiet("the pause menu's save with the notes of a request nine seconds before (bug 684)");
    w.run(300); w.run(200, MENU); w.save(0); w.load(0); quiet("saved from the pause menu after a long look at it");
    w.run(300); w.save(2); w.run(300); w.save(0); w.load(2); quiet("another slot, older: its own notes");
    w.load(0, 8); quiet("a later slot, the flags of the other coming first");
    w.run(900); w.save(3); w.load(2, 8); quiet("an earlier slot, the flags of the later coming first");
    w.save(2); w.load(2); quiet("saved at once and loaded");
    // (the game sets Link back without reading a file, as at Try Again it may: no load is told, the count goes back)
    w.run(900);
    const back = w.g.live! - 600;
    w.run(2, LOADING); w.g.live = back; w.run(0.05, LOADING); w.save(0); w.load(0); quiet("set back ten minutes and saved before play goes on");
    w.run(100); w.save(0); w.load(0); quiet("and after");
    // (a new game after a long one, its flags the old one's for a moment, saved at its start)
    w.run(3000); w.title(); w.run(3600, TITLE);
    w.run(0.5); w.g.live = 0; w.run(0.1); w.save(4); w.load(4); quiet("a new game");
    w.run(61); w.save(4); w.load(4); quiet("a minute on");
    // (Longshot reads "title" after 90 s without Link moving, a mod's pause included: no title)
    w.run(200); w.run(100, TITLE); w.run(200); w.save(4);
    assert.ok(w.g.live! - w.g.notes! <= 1, `still kept: ${w.g.notes} of ${w.g.live}`);
    w.load(4); quiet("after a pause read as the title");
    // (played with the mod off: the file is the newer)
    w.files.get(4)!.time! += 5000; w.load(4); quiet("a save newer than its notes");
    w.run(60); w.save(4); w.load(4); quiet("and saved again with the mod on");
  },
  "save notes: what cannot be told says nothing (bug 691)": (_game, assert) => {
    const w = world(), quiet = (why: string) => assert.equal(w.g.warned, 0, why);
    w.begin(); w.run(600); w.save(0);
    const t = w.files.get(0)!.time!;
    w.files.set(1, { time: t, notes: null }); w.load(1); quiet("notes from before the time was kept, or none");
    w.files.set(1, { time: t, notes: t + OLDER }); w.load(1); quiet("a minute, no more");
    w.files.set(1, { time: t, notes: t + OLDER + 1 }); w.load(1); assert.equal(w.g.warned, 1, "more than a minute");
    w.g.warned = 0;
    // (the list of the slots says older, the game's own count does not: its file was being written, or it is another slot's)
    w.files.set(1, { time: t, notes: t + 500 });
    const load = () => { w.g.st = LOADING; w.g.slot = 1; w.g.notes = t + 500; w.age.loaded(1); w.run(2, LOADING); w.g.live = t + 500; w.run(GIVE_UP_MS / 1000 + 5); };
    load(); quiet("the game itself is at the notes' time");
    w.g.live = t; w.run(5); quiet("and after a while the question is dropped");
    w.g.noTimes = true; w.g.notes = t + 500; w.g.live = t; w.age.loaded(1); w.run(60); quiet("a slot whose time is not known");
    w.g.noTimes = false;
    w.g.live = null; w.age.loaded(1); w.run(60); quiet("a game without the count");
  },
  "save notes: a save's slot is its folder's number, the list's the game's own (bug 691)": (_game, assert) => {
    // (Longshot save_start.rs normal_slot: folders 0 to 5, then 12, 14 ... 98; the rest are Master Quest's, not listed)
    assert.deepEqual([0, 1, 5, 6, 11, 12, 13, 14, 24, 98, 99, 100, -1].map(slotListed), [0, 1, 5, null, null, 6, null, 7, 12, 49, null, null, null]);
  },
  "save notes: in the game the time played goes into the notes with each save, and a slot whose time is not known is played as before (bug 691)": {
    fake: true, run: async (game: FakeGame, assert) => {
      keepSeed(game, 771);
      game.seedStorage("save", { seedOf: { seed: identityOf(771) }, [PLAY_KEY]: 5000 }, { slot: 1 });
      await game.start();
      await game.frames(SAID);
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      await game.frames(300);   // (the fake game counts the seconds played itself, as the game does)
      game.saveGame(2);
      await game.frames(5);
      const played = game.flag("PlayReport_PlaySecond")!;
      assert.ok(played >= 3, String(played));
      assert.equal(game.storedData("save", 2)?.[PLAY_KEY], played);
      // (the fake game lists no slot's file, so no time to compare)
      game.loadSlot(1);
      await game.frames(120);
      assert.equal(game.paused, false);
      assert.deepEqual(game.logs.map(l => l.text).filter(t => t.startsWith("told the player:") && t.includes(SAVE_OLDER)), []);
      assert.equal(game.logs.filter(l => l.text === "save notes: the time played of slot 1's file is not known").length, 1, "the mod hears the load, with the slot's folder");
      assert.ok(Number(game.storedData("save")?.[PLAY_KEY]) < 60, "and goes on keeping the count from the notes");
      assert.deepEqual(game.faults, []);
    },
  },
  "save notes: whether the save loaded was played on after its notes were written, by its file (684, 696)": {
    fake: true, run: async (game: FakeGame, assert) => {
      await game.start();
      const behind = (slot: number, playTime: number | null) => notesBehind(() => [{ slot, playTime }]);
      assert.equal(behind(3, 5000), false, "no slot loaded");
      putSave(PLAY_KEY, 100); game.saveGame(3); await game.frames(2); game.loadSlot(3);
      assert.deepEqual([99, 100, 101, 109].map((s) => behind(3, s)), [false, false, true, true]);
      assert.deepEqual([behind(3, null), behind(4, 5000)], [false, false], "a time not known");
      assert.equal(notesBehind(() => { throw new Error("not read"); }), false);
      game.saveGame(12); await game.frames(2); game.loadSlot(12);
      assert.deepEqual([behind(12, 109), behind(6, 109)], [false, true], "by the list's own number");
    },
  },
  "save notes: from a load to the notice, with the list of the slots the game gives (bug 691)": {
    fake: true, run: async (game: FakeGame, assert) => {
      // (the fake game lists no slots, and a test hears none of the game's events: so the mod's own watch, on the game's
      //  save, clock, log and notices, is given a list of the test's and told of loads and frames by it. That the mod
      //  tells it the same is the test before this one's. The list has the game's numbers, in which the Save slots mod's
      //  folder 12 is slot 6 and folder 24 slot 12)
      keepSeed(game, 771);   // (with none the mod holds play)
      const mark = { seedOf: { seed: identityOf(771) } }, list = new Map<number, number | null>();
      for (const slot of [0, 7, 12]) game.seedStorage("save", { ...mark, [PLAY_KEY]: 5000 }, { slot });
      await game.start();
      await game.frames(SAID);
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      await game.frames(60);
      const age = gameNotesAge(() => [...list].map(([slot, playTime]) => ({ slot, playTime })));
      const run = async (frames: number) => { for (let k = 0; k < frames; k++) { await game.frames(1); age.step(); } };
      // (its log is the test's own, not the game's: its warnings are counted as they are made, and looked for on screen)
      let warned = 0;
      const warn = age["io"].warn;
      age["io"].warn = () => { warned++; warn(); };
      const said = () => warned;
      const shown = () => game.ui.text().includes(SAVE_OLDER);
      const played = () => game.flag("PlayReport_PlaySecond")!;
      age.loaded(null); await run(60);
      // (play, saved by the autosave and from the System page, the same slot and a new one; each loaded again)
      const save = async (folder: number, listed: number) => { game.saveGame(folder); list.set(listed, played()); await run(5); };
      const load = async (folder: number) => {
        // (the notes the slot was stored with: by the time a test could read them the started mod, which has no list to
        //  judge by, has written its own count over them. That the mod reads them as the load is told: the test before)
        const notes = game.storedData("save", folder)?.[PLAY_KEY] ?? null, now = age["io"].notes;
        game.loadSlot(folder);
        age["io"].notes = () => notes as number | null;
        age.loaded(folder);
        age["io"].notes = now;
        await run(90);
      };
      await save(3, 3); await load(3);
      assert.equal(said(), 0, "the autosave's slot, loaded again");
      assert.ok(typeof game.storedData("save", 3)?.[PLAY_KEY] === "number", "its time in the notes");
      await run(120);
      await save(3, 3); await save(14, 7); await load(14);
      assert.equal(said(), 0, "saved as new in folder 14, slot 7 of the list");
      await load(3);
      assert.equal(said(), 0, "and the first again");
      assert.equal(shown(), false);
      // (folder 0: a file put back, its notes of 5000 s. The game's own count agrees with the file)
      list.set(0, played()); await load(0);
      assert.equal(said(), 1, "a backup in slot 0: told once");
      assert.equal(shown(), true, "on screen");
      assert.equal(game.paused, false, "play is not held");
      await run(300);
      assert.equal(said(), 1);
      await save(0, 0); await load(0);
      assert.equal(said(), 1, "saved since: right again");
      await run(900);
      assert.equal(shown(), false, "the notice is gone by itself");
      // (folder 12: its own number in the list is another save's, a short one, which must not be taken for it)
      list.set(12, played()); list.set(6, 5000); await load(12);
      assert.equal(said(), 1, "folder 12 is as old as its notes: slot 6 of the list says so");
      game.seedStorage("save", { ...mark, [PLAY_KEY]: 5000 }, { slot: 16 });
      list.set(16, 5000); list.set(8, played()); await load(16);
      assert.equal(said(), 2, "a backup in folder 16, slot 8 of the list");
      assert.equal(shown(), true, "on screen again");
      list.set(7, 1); await load(7);
      assert.equal(said(), 2, "a Master Quest folder is not in the list: nothing is said");
      list.set(1, null);
      game.seedStorage("save", { ...mark, [PLAY_KEY]: 5000 }, { slot: 1 });
      await load(1);
      assert.equal(said(), 2, "a slot whose file could not be read");
      assert.deepEqual(game.faults, []);
    },
  },
  "save notes: the count goes on being kept in a play whose slot Longshot forgot (bugs 688 and 691)": (_game, assert) => {
    // (after 90 s of standstill Longshot empties the notes and forgets the slot; the records are put back: standstill.ts
    //  of another branch. The save's own count is then known from the notes alone)
    const w = world();
    w.begin(); w.run(600); w.save(0); w.load(0); w.run(100);
    const notes = w.g.notes;
    w.g.slot = null; w.g.notes = null; w.age.loaded(null); w.run(0.05, TITLE);
    w.age.loaded(null); w.g.notes = notes;
    w.run(200);
    assert.ok(w.g.live! - w.g.notes! <= 1, `${w.g.notes} of ${w.g.live}`);
    w.save(0); w.load(0);
    assert.equal(w.g.warned, 0);
  },
  "save notes: the words fit a notice": (_game, assert) => {
    for (const words of [SAVE_OLDER, NOTES_REFUSED]) assert.ok(words.length <= NOTICE_MOST, `${words.length}: ${words}`);
  },
} satisfies Tests;
