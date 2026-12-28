// The word Randomizer under the game's logo (src/titlepicture.tsx), in the fake game: on the title and nowhere else, at
// its place on every screen, and nothing broken without its file. UI_Debug_IsOpenedTitle is the game's flag that its
// title graph runs: set under the start's intro, before the logo, so not what the word waits for.

import type { FakeGame, Tests } from "longshot/testing";
import { FILM_FRAMES, INTRO_END, INTRO_FRAMES, pictureBox, titleWatch } from "../src/titlepicture.tsx";
import * as picture from "../src/titlepicture.tsx";
import { update } from "longshot/game";

const OPENED = "UI_Debug_IsOpenedTitle";
const image = (game: FakeGame) => game.ui.findAll({ kind: "Image" }).filter((n) => n.surface === "hud");
const there = (game: FakeGame): boolean => image(game).length > 0;
async function press(game: FakeGame, button: "a" | "b"): Promise<void> {
  game.input.setPad({ buttons: { [button]: true } });
  await game.frames(3);
  game.input.setPad({ buttons: { [button]: false } });
  await game.frames(3);
}
/** The title with its logo: the intro skipped with B (no choice of the title's). */
async function title(game: FakeGame): Promise<void> {
  game.setFlag(OPENED, 1);
  await game.frames(30);
  await press(game, "b");
  await game.frames(30);
}

/** How much of the word is seen `frames` after this one, each looked at, though its root may be gone and fading. */
async function seen(game: FakeGame, node: ReturnType<typeof image>[number], frames: number[]): Promise<number[]> {
  const look = (n: typeof node): number => { try { return game.ui.look(n).opacity; } catch { return 0; } };   // (its exit over: not laid out)
  const out: number[] = [];
  let at = 0;
  for (const f of frames) { await game.frames(f - at); at = f; out.push(look(node)); }
  return out;
}

/** A picture of the tests' own beside the mod's, handed whether the save folder is surely empty: nothing of this PC's folder
 *  counts. Its words up now; the mod's own word is another mod's to the fake game, and the first. */
type Node = ReturnType<typeof image>[number];
type Made = { titlePicture(none: () => boolean, id: string, has: () => boolean): { step(dt: number): void } };
async function handed(game: FakeGame, none: () => boolean): Promise<() => Node[]> {
  await game.start();
  const own = (picture as unknown as Made).titlePicture(none, "title-word-test", () => true);
  update.on(({ dt }) => own.step(dt));
  await title(game);
  await game.frames(120);
  const all = image(game);
  if (all.length !== 2) throw new Error(`${all.length} words, not the mod's and ours`);
  const mods = all[0].mod;
  return () => image(game).filter((n) => n.mod !== mods);
}

export default {
  "pure: bug 1283: Continue on the first visible menu frame cannot put the sign over Load": { fake: true, run: (_game, assert) => {
    // The menu appeared at 1559 and 1563 on 4.2. The word waits until 1600.
    for (const first of [1559, 1563, INTRO_END - 1, INTRO_END]) {
      const t = titleWatch();
      const step = (frame: number, a = false, b = false) => t({ title: true, frame, a, b });
      step(0);
      assert.equal(step(first, true), false);
      assert.equal(step(first + 1), false, "the file list opened at " + first);
      assert.equal(step(INTRO_END + 120), false);
      assert.equal(step(INTRO_END + 121, false, true), true, "back to title");
    }
  } },

  // ---- a game run on 4.2 ----
  "Title picture: a fresh start: not over the intro's landscape, though the title's flag is set; there with the logo": { fake: true, run: async (game, assert) => {
    // (the game sets UI_Debug_IsOpenedTitle as its title graph starts, under the intro; the menu and the logo come at
    //  about frame 1560 of the start, unless a button skips the intro)
    game.setFlag(OPENED, 1);
    await game.start();
    await game.frames(1000);
    assert.equal(there(game), false, "over the intro");
    await game.frames(700);
    assert.ok(there(game), "with the logo");
  } },

  "Title picture: a start after a restart: the 4.2 title's load flag on, seen off first, and the game's other flags set: there all the same": { fake: true, run: async (game, assert) => {
    // (Longshot 4.2's title says loading at every frame; a mod started at the first frame sees it off in the start-up
    //  logos first. The save-load and reset flags are not trusted on the title either)
    game.setState({ mode: "title", loading: false });
    await game.start();
    await game.frames(30);
    game.setState({ mode: "title", loading: true });
    game.setFlag(OPENED, 1);
    game.setFlag("System_IsSaveLoading", 1);
    game.setFlag("Sequence_IsAlreadyResetForLoadSave", 1);
    await game.frames(300);
    await press(game, "a");   // (the intro skipped: no choice of the title's)
    await game.frames(60);
    assert.ok(there(game), "after the intro, skipped");
    await press(game, "a");
    assert.equal(there(game), false, "Continue's list");
    await press(game, "b");
    assert.ok(there(game), "back on the title");
    game.setFlag(OPENED, 0);
    await game.frames(5);
    assert.ok(there(game), "the debug flag not needed");
  } },

  "Title picture: back on the title from play: after a button or the intro's time, never at once over its landscape": { fake: true, run: async (game, assert) => {
    await game.start();
    game.enterMap("KokiriForest_Child");
    await game.frames(30);
    game.setState({ mode: "title", map: null, loading: true });
    await game.frames(60);
    assert.equal(there(game), false, "the next title's intro");
    await game.frames(900);
    assert.ok(there(game), "the next title");
    game.enterMap("KokiriForest_Child");
    await game.frames(30);
    game.setState({ mode: "title", map: null, loading: true });
    await game.frames(60);
    await press(game, "b");
    await game.frames(30);
    assert.ok(there(game), "a button skips its intro");
  } },

  "Title picture: on the title with no seed, faded in, in its place, under the seed card; it takes no input": { fake: true, run: async (game, assert) => {
    await game.start();
    await game.frames(20);
    assert.equal(there(game), false, "not before the title's menu is up");
    game.input.setPad({ buttons: { b: true } });
    await game.frames(3);
    game.input.setPad({ buttons: { b: false } });
    assert.equal(image(game).length, 1);
    assert.ok(game.ui.look(image(game)[0]).opacity < 0.5, "fades in");
    await game.frames(120);
    assert.equal(game.ui.look(image(game)[0]).opacity, 1);
    assert.equal(game.ui.image(image(game)[0])?.state, "ready", JSON.stringify(game.ui.image(image(game)[0])));
    const at = game.ui.layout(image(game)[0])!;
    assert.deepEqual([at.width, at.height], [559, 117]);
    assert.deepEqual(game.ui.focused(), { window: null, control: null, pointer: false, entered: null });
    // (the card's words, whichever it says now, end above the logo's picture)
    const card = game.ui.findAll({ kind: "Text" }).filter((n) => n.surface === "hud").map((n) => game.ui.layout(n)!);
    for (const c of card) assert.ok(c.y + c.height < 300, `the card ends at ${c.y + c.height}`);
    assert.deepEqual(game.faults, []);
  } },

  "Title picture: gone in the file list, back with the title": { fake: true, run: async (game, assert) => {
    await game.start();
    await title(game);
    assert.ok(there(game));
    await press(game, "a");
    assert.equal(there(game), false, "the file list");
    // (a file chosen with A loads it on 4.2: no question of its own)
    await press(game, "b");
    assert.ok(there(game), "back on the title");
    await press(game, "b");
    assert.ok(there(game), "B on the title does nothing");
  } },

  // (nb-start2-sheet.png, 12-25: New Game with no save asks nothing; the logo is there a second later and gone after two or three)
  "Title picture: bug 1105: New Game in an empty save folder: the word goes with the logo, not before it": { fake: true, run: async (game, assert) => {
    const ours = await handed(game, () => true);
    const node = ours()[0];
    game.input.setPad({ buttons: { a: true } });
    const [first, half, second, late, end] = await seen(game, node, [3, 30, 78, 100, 150]);
    assert.ok(first > 0.95 && half > 0.95, `at once: ${first}, half a second: ${half}`);
    assert.ok(second > 0.2 && second < 0.95 && late < second, `in between: ${second}, ${late}`);
    assert.equal(end, 0, "gone");
    game.input.setPad({ buttons: { a: false } });
    assert.equal(ours().length, 0);
    assert.deepEqual(game.faults, []);
  } },

  "Title picture: bug 1105: at once, as before, wherever a list or a question may open: the cursor moved, a list opened before": { fake: true, timeout: 20000, run: async (game, assert) => {
    let none = (): boolean => true;
    const ours = await handed(game, () => none());
    const pressed = async (what: string, fades = false): Promise<void> => {
      await game.frames(120);
      const node = ours()[0];
      game.input.setPad({ buttons: { a: true } });
      const [soon] = await seen(game, node, [14]);
      game.input.setPad({ buttons: { a: false } });
      assert.equal(soon, fades ? 1 : 0, `${what}: ${soon}`);
      await game.frames(3);
    };
    const again = async (): Promise<void> => {
      game.enterMap("KokiriForest_Child");
      await game.frames(30);
      game.setState({ mode: "title", map: null, loading: true });
      await title(game);
      assert.equal(ours().length, 1);
    };
    await pressed("no save, nothing touched: New Game", true);
    await press(game, "b");
    await game.frames(130);
    assert.equal(ours().length, 1, "back");
    await pressed("a list opened before: the cursor may be anywhere");
    for (const [what, pad, rest] of [
      ["the stick", { left: { y: -1 } }, { left: { y: 0 } }], ["the D-pad", { buttons: { dpadDown: true } }, { buttons: { dpadDown: false } }],
      ["another button", { buttons: { zr: true } }, { buttons: { zr: false } }],
    ] as const) {
      await again();
      game.input.setPad(pad);
      await game.frames(5);
      game.input.setPad(rest);
      await pressed(what);
    }
    for (const [what, says] of [["a save there, or not sure", () => false], ["a folder that can't be read", () => { throw new Error("not to be read"); }]] as const) {
      await again();
      none = says;
      await pressed(what);
      none = () => true;
    }
    // (and with the stick held as A is pressed)
    await again();
    game.input.setPad({ left: { y: -1 } });
    await pressed("moved with the press");
    game.input.setPad({ left: { y: 0 } });
    assert.deepEqual(game.faults, []);
  } },

  // (the word that goes can't be stopped: Longshot plays a root's exit to its end)
  "Title picture: bug 1105: B while the word goes with the logo: never two words, and it is back once the first is gone": { fake: true, run: async (game, assert) => {
    const ours = await handed(game, () => true);
    const first = ours()[0];
    game.input.setPad({ buttons: { a: true } });
    await game.frames(3);
    game.input.setPad({ buttons: { a: false } });
    await game.frames(20);
    game.input.setPad({ buttons: { b: true } });
    let back = -1;
    for (let f = 0; f < 200; f++) {
      const [going] = await seen(game, first, [1]);
      if (f === 3) game.input.setPad({ buttons: { b: false } });
      const now = ours().length;
      assert.ok(now + (going > 0 ? 1 : 0) <= 1, `two at ${f}: ${now} up, the first at ${going}`);
      if (now && back < 0) back = f;
    }
    assert.ok(back > 60 && back < 130, `back at ${back}`);
    assert.deepEqual(game.faults, []);
  } },

  "pure: Title picture: bug 1105: an empty save folder only when every answer says so": (_game, assert) => {
    const none = (picture as unknown as { noSaveIn(from: unknown): boolean }).noSaveIn;
    const start = { newest: null, kind: "newest", slot: null, asked: null, why: null };
    const folder = (over: object) => ({ current: () => ({ separate: true }), start: () => start, slots: () => [], ...over });
    assert.equal(none(folder({})), true);
    for (const [what, over] of [
      ["a save", { start: () => ({ ...start, newest: "slot_00/progress.sav" }) }], ["no word of the newest", { start: () => ({}) }],
      ["a slot the launcher chose", { start: () => ({ ...start, kind: "slot" }) }], ["a slot the newest left out", { slots: () => [{ slot: 0 }] }],
      ["no list of slots", { slots: () => null }], ["not the mod's own folder", { current: () => ({ separate: false }) }],
    ] as const) assert.equal(none(folder(over)), false, what);
    assert.throws(() => none(folder({ slots: () => { throw new Error("not to be read"); } })));   // (newGameWatch: no)
  },

  "pure: Title picture: bug 1105: a save there, a folder or a controller that cannot be read, and B: never the slow way; the folder asked once": (_game, assert) => {
    const buttons = Object.fromEntries("a b x y l r zl zr plus minus ls rs dpadLeft dpadUp dpadRight dpadDown".split(" ").map((n) => [n, false]));
    const pad = (over: Record<string, boolean> = {}) => ({ buttons: { ...buttons, ...over }, left: { x: 0.1, y: 0 }, right: { x: 0, y: -0.1 } }) as never;
    let asked = 0;
    const run = (none: () => boolean, last: never | null = pad({ a: true })): boolean => {
      const t = picture.newGameWatch();
      assert.equal(t(false, null, false, none), false);
      for (let i = 0; i < 100; i++) assert.equal(t(true, pad(), false, none), false);
      assert.equal(t(true, pad({ b: true }), false, none), false, "the intro skipped");
      const out = t(true, last, true, none);
      assert.equal(t(true, pad({ a: true }), true, none), false, "a second choice on the same title");
      return out;
    };
    assert.equal(run(() => { asked++; return true; }), true);
    assert.equal(asked, 1);
    assert.equal(run(() => false), false, "a save there");
    assert.equal(run(() => { throw new Error("no such feature"); }), false, "not to be read");
    assert.equal(run(() => true, null), false, "no controller to read");
    assert.equal(run(() => true, pad()), false, "the word goes for another reason");
    for (const n of Object.keys(buttons)) if (n !== "a" && n !== "b") assert.equal(run(() => true, pad({ a: true, [n]: true })), false, n);
  },

  "Title picture: the New Game question cancelled with A: the first B brings the word back": { fake: true, run: async (game, assert) => {
    await game.start();
    await title(game);
    await press(game, "a");
    assert.equal(there(game), false, "the question");
    await press(game, "a");   // (Down, then A on Cancel: the title again, the word not yet: A also opens lists)
    await press(game, "b");
    assert.ok(there(game), "the first B");
  } },

  "Title picture: gone in a load, the opening movie and play; there on the next title": { fake: true, run: async (game, assert) => {
    await game.start();
    await title(game);
    // (New Game, Yes: the first map loads, then the opening movie, where B may be pressed)
    await press(game, "a");
    await press(game, "a");
    assert.equal(there(game), false, "the new game begins");
    game.enterMap("KokiriForest_Child");
    await game.frames(5);
    game.setState({ mode: "movie" });
    await game.frames(3);
    assert.equal(game.state().mode, "movie");
    for (let i = 0; i < 4; i++) await press(game, "b");
    assert.equal(there(game), false, "the opening movie");
    game.enterMap("KokiriForest_Child");
    await game.frames(10);
    assert.equal(there(game), false, "play");
    game.setState({ mode: "title", map: null });
    await game.frames(10);
    await press(game, "b");
    assert.ok(there(game), "the next title");
    await press(game, "a");
    await press(game, "a");
    game.setState({ loading: true });
    await game.frames(10);
    assert.equal(there(game), false, "a save picked in the list loads");
    for (const mode of ["loading", "play", "paused", "movie"] as const) {
      game.setState({ mode, map: "KokiriForest_Child", loading: mode === "loading" });
      await game.frames(5);
      assert.equal(there(game), false, mode);
    }
  } },

  "Title picture: Longshot 4.2's title says loading at every frame, and its save-load flag is not trusted: shown all the same": { fake: true, run: async (game, assert) => {
    game.setState({ mode: "title", loading: true });
    await game.start();
    game.setState({ mode: "title", loading: true });
    game.setFlag("System_IsSaveLoading", 1);
    await title(game);
    assert.equal(image(game).length, 1, "the word on 4.2's title");
    game.setState({ loading: false });
    await game.frames(5);
    game.setState({ loading: true });
    await game.frames(5);
    assert.ok(there(game), "the load flag's turns");
  } },

  "Title picture: bug 1068: not over 'The End': a title Longshot reads out of a long film is none, whatever is pressed; the real title after it has the word": { fake: true, timeout: 20000, run: async (game, assert) => {
    // (Longshot says "title" once Link has not moved for 90 s and nothing holds the game: in the ending, out of "movie",
    //  4 endings of 4. Its film is no load, and 4.2's title says loading at every frame)
    await game.start();
    await title(game);
    const film = async (): Promise<void> => {
      game.enterMap("KokiriForest_Child");
      await game.frames(10);
      game.setState({ mode: "movie", loading: false });
      await game.frames(30);
      game.setState({ mode: "title", map: null, loading: false });
      for (let i = 0; i < 120; i++) { await game.frames(10); assert.equal(there(game), false, `the ending, frame ${i * 10}`); }
      for (const b of ["b", "a", "b", "b"] as const) { await press(game, b); assert.equal(there(game), false, `the ending, ${b} pressed`); }
    };
    await film();
    // (a map of the credits loads in it: a moment)
    game.setState({ loading: true }); await game.frames(1000); await press(game, "b"); await press(game, "b");
    game.setState({ loading: false }); await game.frames(1000);
    assert.equal(there(game), false, "after a short load in it");
    game.setState({ mode: "movie", map: "KokiriForest_Child" });
    await game.frames(30);
    // (the title itself, out of the film: its load flag stays on)
    game.setState({ mode: "title", map: null, loading: true });
    await game.frames(100);
    assert.equal(there(game), false, "the real title's intro");
    await game.frames(FILM_FRAMES);
    assert.ok(there(game), "the real title");
    // (and with no film between: the same reading goes on into it)
    await film();
    game.setState({ loading: true });
    await game.frames(FILM_FRAMES + 60);
    assert.ok(there(game), "the real title, straight after the ending's");
    await press(game, "a");
    assert.equal(there(game), false, "its lists as on any title");
    await press(game, "b");
    assert.ok(there(game), "and back");
    // (a title that comes out of play is as it was)
    game.enterMap("KokiriForest_Child");
    await game.frames(10);
    game.setState({ mode: "title", map: null, loading: false });
    await game.frames(10);
    await press(game, "b");
    assert.ok(there(game), "out of play");
  } },

  "Title picture: bug 1068: not over 'The End' either when a loading or paused frame stands between the film and that title; a load that takes its time ends the film": { fake: true, timeout: 20000, run: async (game, assert) => {
    await game.start();
    await title(game);
    const film = async (): Promise<void> => {
      game.enterMap("KokiriForest_Child");
      await game.frames(10);
      game.setState({ mode: "movie", loading: false });
      await game.frames(30);
    };
    for (const between of ["loading", "paused"] as const) for (const n of [1, 6]) {
      await film();
      game.setState({ mode: between, loading: between === "loading" });
      await game.frames(n);
      game.setState({ mode: "title", map: null, loading: false });
      await game.frames(1000);
      assert.equal(there(game), false, `${n} ${between}: the ending`);
      for (const b of ["b", "a", "b", "b"] as const) { await press(game, b); assert.equal(there(game), false, `${n} ${between}: the ending, ${b} pressed`); }
    }
    // (a return to the title out of a scene, by a load as long as a load is: its title is as any other)
    await film();
    game.setState({ mode: "loading", loading: true });
    await game.frames(120);
    game.setState({ mode: "title", map: null, loading: true });
    await game.frames(60);
    assert.equal(there(game), false, "its intro");
    await press(game, "b");
    await game.frames(30);
    assert.ok(there(game), "the title after a load");
    // (and play between ends the film, however short the load after it)
    await film();
    game.setState({ mode: "play" });
    await game.frames(3);
    game.setState({ mode: "loading", loading: true });
    await game.frames(2);
    game.setState({ mode: "title", map: null, loading: true });
    await game.frames(30);
    await press(game, "b");
    await game.frames(30);
    assert.ok(there(game), "the title after play");
  } },

  "pure: the picture's place: under the logo as 16:9 is fitted in the middle, at every shape": { fake: true, run: async (_game, assert) => {
    // (pixels: centre and width at 1920 x 1080 are 1131, 690 and 559; the game's title is 16:9, fitted and centred)
    for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440], [3840, 2160], [1280, 800], [2560, 1600], [2560, 1080], [3440, 1440], [5120, 1440], [1024, 768]]) {
      const k = Math.min(w / 1920, h / 1080), b = pictureBox({ width: w, height: h, scale: k });
      const x = (b.x + b.width / 2) * k, y = (b.y + b.height / 2) * k;
      assert.ok(Math.abs(x - (w / 2 + 171 * k)) <= 1.01 && Math.abs(y - (h / 2 + 150 * k)) <= 1.01, `${w} x ${h}: ${x}, ${y}`);
      // (the logo's last line ends at 636 of 1080 and the first button's line starts at 792: the plate, 58 high, is between)
      assert.ok(y - 32 * k > h / 2 + (636 - 540) * k && y + 32 * k < h / 2 + (792 - 540) * k, `${w} x ${h}: between them`);
      assert.ok(Math.abs(b.x * k - Math.round(b.x * k)) < 1e-6 && Math.abs(b.y * k - Math.round(b.y * k)) < 1e-6, "on whole pixels");
      assert.equal(b.src, k > 1.2 ? "images/randomizer-large.png" : "images/randomizer.png");
    }
  } },

  "pure: when it shows: after the intro (its frame, or A or B, no choice); A held from before is no choice; lists by A and B": { fake: true, run: async (_game, assert) => {
    const t = titleWatch();
    let frame = 0;
    const at = (over: Partial<{ title: boolean; a: boolean; b: boolean }> = {}) => t({ title: true, frame: frame++, a: false, b: false, ...over });
    assert.equal(at({ a: true }), false, "the start, A held from before");
    while (frame < INTRO_END - 1) assert.equal(at(), false, `frame ${frame}`);
    assert.equal(at(), false);
    assert.equal(at(), true, "the intro's end");
    assert.equal(at({ a: true }), false, "a list");
    for (let i = 0; i < 9; i++) { at(); at({ a: true }); }   // (many choices in the options: one step back at most)
    at(); at({ b: true }); at();
    assert.equal(at({ b: true }), true);
    // (a later title: its own intro, skipped by B, which is no step back)
    at({ title: false });
    const from = frame;
    assert.equal(at(), false);
    assert.equal(at({ b: true }), false, "the press that skips");
    assert.equal(at(), true);
    at({ title: false });
    while (frame < from + INTRO_FRAMES + 40) at();
    assert.equal(at(), true, "a later intro's end");
  } },
} satisfies Tests;
