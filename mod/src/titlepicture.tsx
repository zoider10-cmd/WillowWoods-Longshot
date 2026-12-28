// The word Randomizer under the game's logo on the title screen (owner 2026-12-21, "D Gilded Seal"): a picture of our own
// (images/, CREDITS.md) in a HUD root of its own. A HUD root takes no input, so the title's buttons work as they do.
//
// Longshot says "title" from the first frame on: the start-up logos, the intro's landscape, the title itself, the file
// list, the options and a new game's question. What tells them apart (a game run on 4.2, 2026-12-21):
//   - The intro: the game's flag that its title graph runs (UI_Debug_IsOpenedTitle) is set under it, about 15 s before
//     the logo. The menu and the logo come at about frame 1560 of the start, or at once on A or B. A later title (back
//     from play) is given the same: a button, or 15 s.
//   - A opens the file list, the New Game question or the options, B goes back. There is no telling for sure when the
//     title is back, so when in doubt the picture stays away: it is never over a list, and the next B brings it back
//     (one B, whatever was chosen in the list or the question: New Game's Cancel goes back with A). A
//     save's load and a new game begin with A, so they are hidden already.
//   - One A is known to open nothing (bug 1105): in a save folder with no save at all the title has no Continue, New Game
//     stands first and asks nothing. With no other button and no stick touched on this title and no list opened, that A
//     begins the game, and the word goes with the logo, which the game takes about two seconds for. Any doubt: at once.
//   - Not trusted on the title: the game's load flag (on at every frame of 4.2's title once its first logos are over)
//     and its save-load and reset flags.
//   - Out of a film (bug 1068): Longshot says "title" too once Link has not moved for 90 s and nothing holds the game, as
//     in the ending, over its credits and "The End". The film is no load, and the real title says loading at every frame:
//     so after a film the word waits for FILM_FRAMES of loading without a break (the ending's own longest dark stretch in a
//     log of 2026-12-25 took 606 frames). Should a title ever not say so, the word is missing on that one. Back from play
//     the title comes out of a load, not a film (90 times of 90 in the second PC's logs): as before.
//     A loading or paused frame or a few between the film and that title change nothing (FILM_KEPT).

import { exists } from "longshot/files";
import { state, update } from "longshot/game";
import type { PadState } from "longshot";
import { pad } from "longshot/input";
import log from "longshot/log";
import { saves } from "longshot/storage";
import { Image, mount, screen, styles, type Mounted } from "longshot/ui";

/** The picture's middle from the middle of the title (1131, 690 of 1920 x 1080), and its size there. */
const FROM_MIDDLE = { x: 171, y: 150 }, SIZE = { width: 559, height: 117 };
const SMALL = "images/randomizer.png", LARGE = "images/randomizer-large.png";

/** Where the picture lies, in the UI's units from the screen's top left, and which file is drawn. The game fits its 16:9
 *  title in the middle of any other shape, and the UI's unit is 1/1920 of that title's width, so its size stays. */
export function pictureBox(s: { width: number; height: number; scale: number }): { x: number; y: number; width: number; height: number; src: string } {
  const at = (side: number, off: number, size: number): number => Math.round(side / 2 + (off - size / 2) * s.scale) / s.scale;
  return { x: at(s.width, FROM_MIDDLE.x, SIZE.width), y: at(s.height, FROM_MIDDLE.y, SIZE.height), ...SIZE,
    src: s.scale > 1.2 ? LARGE : SMALL };   // (the large one is twice the size: sharp up to 4K)
}

/** The sixtieth of a second of the start at which the menu and the logo come up when nothing skips the intro (1559 and 1563 in two
 *  starts on 4.2 at 60), with a little room; a later title's intro, in sixtieths from its start. */
export const INTRO_END = 1600, INTRO_FRAMES = 900;
// Bug 1283. The menu can accept Continue before our extra margin for showing the word has elapsed.
const MENU_FIRST = 1559;
/** A title out of a film is one once its load flag has been on for so many sixtieths without a break. */
export const FILM_FRAMES = 1800;
/** A film is still the last thing played this many sixtieths into a load or a pause (a real load takes far longer). */
export const FILM_KEPT = 30;

/** What a frame says: the game's mode is the title's, the sixtieths of a second since the start, A and B held; its mode is a
 *  film's or play's, and its load flag (left out: no). */
export interface TitleFrame { title: boolean; frame: number; a: boolean; b: boolean; film?: boolean; play?: boolean; loading?: boolean }

/** Told of every frame: whether the title itself is up, its logo shown, and not a list or a question of it. */
export function titleWatch(): (f: TitleFrame) => boolean {
  let deep = 0, a = true, b = true;   // (a button held from before the title is no choice made there)
  let introEnd = INTRO_END, wasTitle = true;
  let filmAt = -Infinity;   // (the last frame of a film with no play after it)
  let film = false, loadingFrom: number | null = null;   // (the title came out of a film and is not known to be one; its load flag on since)
  return (f) => {
    if (f.title && !wasTitle) introEnd = f.frame + INTRO_FRAMES;
    wasTitle = f.title;
    const pressA = f.a && !a, pressB = f.b && !b;
    a = f.a; b = f.b;
    if (!f.title) {
      if (f.film) filmAt = f.frame; else if (f.play) filmAt = -Infinity;
      deep = 0; film = f.frame - filmAt <= FILM_KEPT; loadingFrom = null;
      return false;
    }
    if (film) {
      if (!f.loading) { loadingFrom = null; return false; }
      // (the real title may begin here: its intro, and no choice made in it yet)
      if (loadingFrom === null) { loadingFrom = f.frame; introEnd = f.frame + INTRO_FRAMES; deep = 0; }
      if (f.frame - loadingFrom >= FILM_FRAMES) film = false;
    }
    if (f.frame < introEnd) {
      // A in the margin may have opened Load. Keep the word away until B in that case.
      if (pressA && f.frame >= introEnd - (INTRO_END - MENU_FIRST)) deep = 1;
      if (pressA || pressB) introEnd = f.frame;
      return false;
    }
    if (pressA) deep = 1;   // (one step: a second A is a choice in it, or Cancel back to the title; the next B shows it)
    if (pressB) deep = Math.max(deep - 1, 0);
    return deep === 0 && !film;
  };
}

type Held = Pick<PadState, "buttons" | "left" | "right">;
/** Told of every frame: whether the word goes in this one because a New Game that asks nothing was chosen. `p`: the
 *  controller (null: not to be read), `goes`: the word is up and goes in this frame, `noSave`: whether the save folder has
 *  no save of either quest, asked at that press alone. */
export function newGameWatch(): (title: boolean, p: Held | null, goes: boolean, noSave: () => boolean) => boolean {
  let first = true;   // (the title's cursor is where the title put it, and no list was opened)
  const still = (p: Held): boolean => [p.left.x, p.left.y, p.right.x, p.right.y].every((v) => Math.abs(v) <= 0.3)
    && Object.entries(p.buttons).every(([name, down]) => !down || name === "a" || name === "b");
  return (title, p, goes, noSave) => {
    if (!title) { first = true; return false; }
    if (!p || !still(p)) first = false;
    if (!goes) return false;
    const was = first;
    first = false;
    try { return was && !!p?.buttons.a && noSave(); } catch { return false; }
  };
}

const s = styles({ withLogo: { exit: { opacity: 0, duration: 1.2, delay: 0.6, easing: "ease-in-out" } }, word: { enter: { opacity: 0, duration: 0.8, delay: 0.1, easing: "ease-out" }, exit: { opacity: 0, duration: 0.15 } } });

function Word(p: { box: ReturnType<typeof pictureBox>; withLogo?: boolean }) {
  const { x, y, width, height, src } = p.box;
  return <Image src={src} fit="fill" style={[s.word, p.withLogo && s.withLogo, { translate: { x, y }, size: { width, height } }]} />;
}

/** Whether it is sure that the save folder this start plays with holds no save: it is a folder of the mod's own, the newest
 *  save's search and the slots' list both say none, and the launcher chose no slot. Anything else, or no answer: not sure
 *  (newGameWatch: the word goes at once). */
export function noSaveIn(from: Pick<typeof saves, "current" | "start" | "slots">): boolean {
  if (from.current().separate !== true) return false;
  const start = from.start(), slots = from.slots();
  return start.newest === null && start.kind === "newest" && Array.isArray(slots) && slots.length === 0;
}

/** How long the word goes with the logo, in frames of `clock` (s.withLogo's 1.8 s, and a little). */
const GOING = 120;

/** The picture itself, told of every frame. `noSave`: as newGameWatch asks it; `id`, `has`: its root's and
 *  whether a picture is there (the tests put one of their own up beside the mod's). */
export function titlePicture(noSave: () => boolean, id = "title-word", has = exists): { step(dt: number): void; stop(): void } {
  const watch = titleWatch(), begun = newGameWatch();
  let root: Mounted | null = null, drawn = "", said: boolean | null = null, clock = -1;
  let box: ReturnType<typeof pictureBox> | null = null;
  /** The word told to go with the logo: taken away a frame later, when its new exit is known. */
  let leaving: Mounted | null = null;
  /** Till when one goes with the logo: no other is put up beside it. */
  let gone = 0;

  const step = (dt: number): void => {
    const now = state(), title = now.mode === "title";
    if (leaving) { leaving.unmount(); leaving = null; }
    // (real time, at any frame rate; a frame that hangs counts for two at most, so the word is never early)
    clock = clock < 0 ? now.frame : clock + Math.min(dt * 60, 2);
    let p: PadState | null = null;
    if (title) try { p = pad.state(); } catch { /* (not allowed to read the buttons: no skip, no lists) */ }
    const held = p?.buttons ?? { a: false, b: false };
    const show = watch({ title, frame: clock, a: held.a, b: held.b, film: now.mode === "movie", play: now.mode === "play", loading: now.loading === true });
    const begins = begun(title, p, !show && !!root, noSave);
    if (title && show !== said) { said = show; log.info(`title picture: ${show ? "shown" : "hidden"} at frame ${now.frame}`); }
    const size = show && clock >= gone ? screen() : null;
    if (!size) {
      if (root) {
        if (begins && box && root.isMounted) { root.update(<Word box={box} withLogo />); leaving = root; gone = clock + GOING; }
        else root.unmount();
        root = null; drawn = "";
      }
      return;
    }
    box = pictureBox(size);
    const key = JSON.stringify(box);
    if (key === drawn && root?.isMounted) return;
    if (!has(box.src)) throw new Error(`${box.src} is not in the mod's folder`);   // (else its place would be a dark box)
    drawn = key;
    if (root?.isMounted) root.update(<Word box={box} />);
    else root = mount(<Word box={box} />, { surface: "hud", stack: false, id, hideWithGame: false });
  };
  return { step, stop: () => { try { root?.unmount(); leaving?.unmount(); } catch { /* (gone already) */ } root = leaving = null; } };
}

/** Each frame. Anything wrong with the picture takes it away for this start, told once, and nothing else. */
export function startTitlePicture(): void {
  const picture = titlePicture(() => noSaveIn(saves));
  let off = false;
  update.on(({ dt }) => {
    if (off) return;
    try { picture.step(dt); } catch (e) {
      off = true;
      picture.stop();
      log.warn(`title picture: not shown: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
}
