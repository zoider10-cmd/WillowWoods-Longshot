// How much of a notice the player sees: Longshot's notices.rs cuts a text at 200 characters (TEXT_MAX), and shows three
// lines of it (maxLines 3) in a card at most 640 wide, 16 in and a border of 2 at each side (CARD_STYLE), in the theme's
// body size, 27 (modern-dark.theme.toml); the rest is dropped with an ellipsis. Read at the Longshot of 2026-12-24. The
// lines are broken here at the spaces, by the widths the game's own text has (longshot/ui measure): about 150 letters,
// 133 to 151 of the lines below. A picture of the game (2026-12-18, nightly-1859) breaks the preset's notice the same way
// (test/alwaysreseed.test.ts "Notices").

import { measure } from "longshot/ui";
import { PASTE_NOTICES } from "../src/fixed.ts";
import { older } from "../src/fixcheck.ts";
import { HELD, HOLD_PUT_BACK, HOLD_WHAT } from "../src/titleseed.ts";

const TEXT_MAX = 200, LINES = 3, ROOM = 640 - 2 * (16 + 2), STYLE = { fontSize: 27 };

/** A notice's lines as the card breaks them. */
export function noticeLines(text: string): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && measure(longer, STYLE).width > ROOM) { lines.push(line); line = word; } else line = longer;
  }
  if (line) lines.push(line);
  return lines;
}

/** What of a notice the player never sees ("": it is shown whole). */
export function noticeLost(text: string): string {
  const lost = noticeLines(text).slice(LINES).join(" ");
  return lost || (text.length > TEXT_MAX ? text.slice(TEXT_MAX - 1) : "");
}

/** Known to be too long (bug 722), and what of each is lost. Their words are the owner's, and shorter ones wait for them:
 *  a line that gets shorter comes off this list, and none is added to it. */
export const TOO_LONG: readonly (readonly [text: string, lost: string])[] = [
  [HELD + HOLD_WHAT, "the mod off to play without it."],
  [HELD + HOLD_PUT_BACK, "your settings back to keep the seed you had."],
  [HELD + "turn one of them off (Mods, in the launcher's profile) and start again.", "again."],
  [PASTE_NOTICES.loaded, "game. Compare the Check words with your friend's."],
  [PASTE_NOTICES.placement(64), "changed."],
  ["Before a new seed can be made, the game's maps must be read without the old seed in them. Close the game and start it again; " +
    "the new seed is made at that start, and one more restart plays it.", "at that start, and one more restart plays it."],
  ["No seed was made: " + older("it has no sword age data"), "Willow Woods again."],
  ["This Longshot (4.3.0) is too old for this mod: it needs Longshot nightly-1992 or newer, or release 4.4.0 or newer. " +
    "Play is held: update Longshot in the launcher, or turn the mod off.", "the launcher, or turn the mod off."],
];

/** noticeLost, "" for the ones of TOO_LONG too: what a new or a changed notice would lose. */
export function newlyLost(text: string): string {
  return TOO_LONG.some(([known]) => known === text) ? "" : noticeLost(text);
}
