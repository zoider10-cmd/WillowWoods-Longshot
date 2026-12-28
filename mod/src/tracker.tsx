// The tracker window: its own key (the keybind
// setting tracker_open, F6 by default, no controller chord (L+R played the ocarina too); the player rebinds it on the
// Mods tab's Keybinds page) and
// the pause menu's "Tracker" button open it; the key, Esc, B or its close box close it. The Checks tab is Progress's
// atlas filled with this seed: the areas on the left (Link's first), each with done / in logic / all and a bar; the
// area chosen on the right, its checks kind by kind, in logic first, then not yet ("Still needs: ..."), then done; the check
// chosen in full below: its way, the hints that name its area, and "Holds: ?" (the spoiler, that one check, when
// asked: the "What it holds?" button, Right from the row); A (Enter) on a check's row is Go there (goto.ts), as
// Willow Woods' tracker had it; a click only chooses a row, a double-click goes). The Map tab draws the area's map
// with a mark per check where it lies, its shape by kind and its colour by state, the area's checks
// listed beside it for the pad, a mark clicked or a row chosen ringed and shown in full below.
//
// The data are the Checks page's (checkspage.tsx `tracked`: the same marks and logic, worked out a few a frame whether
// the window is open or not); the rules of what shows are trackview.ts's. Nothing of the window runs while it is closed:
// it is mounted when it opens.
//
// The window's layout, styles, bars and counts are adapted from Longshot's Progress window
// (game/mods/progress/src/main.tsx at Longshot main 46a4285de: Progress, Atlas, Head, Zones, Lines, Detail, Bar,
// Counts, Stat and their styles), Copyright (C) 2026 the Longshot contributors, under the GNU General Public License,
// version 3 or (at your option) any later version. Changed for Way 2 (2026-12-12): the seed's checks and logic in place
// of Longshot's catalogue and states (no story box, chapters or rewards filter); the header's hearts and Skulltulas
// counts replaced by "in logic"; the detail's way, hints and "Holds"; the key and the pause menu's button; Show kept
// in the profile's storage under "tracker".

import { Box, ButtonPrompt, Canvas, Icon, Image, List, Pressable, Text, Window, measure, mount, styles, useEffect, useGame, useMemo, useRef, useState } from "longshot/ui";
import type { Draw, DrawColor, Mounted, StyleId, UiNode } from "longshot/ui";
import { Divider, Tabs } from "longshot/ui/kit";
import { held, nativeItemEligible } from "longshot/items";
import time from "longshot/time";
import { action, pad } from "longshot/input";
import { flags, pause, pauseMenu, update } from "longshot/game";
import { rememberPause, trackerState as state } from "./trackerpause.ts";
import player from "longshot/player";
import settings from "longshot/settings";
import { profile } from "longshot/storage";
import log from "longshot/log";
import { POT_FALLS, checkLabel, hintShort, hintsFor, listWords, ofBoss, rowHint, rowWord, type Area, type Check, type Hint } from "./checks.ts";
import { LETTER } from "./bottles.ts";
import { tracked } from "./checkspage.tsx";
import { TRACKER_KEY, trackerKey } from "./trackerkey.ts";
import { huntLine } from "./triforcewin.ts";
import { HOME_WORDS, goHome, goThere, homeAsks, homeGoes, mayGoHome, startGoThere } from "./goto.ts";
import { mayHear } from "./seedplay.ts";
// @driver-begin go-import
import { goAllDrive } from "./goalldrive.ts";
// @driver-end go-import
import { KEEP, backgroundFor, backgroundState, noneShown, onPictureEvicted, pictureReady, pictureStats, pictureOf as mapPictureOf, pictureState, pictureWhy, type AreaPicture } from "./mapload.ts";
import { SHOWS, SHOW_NAMES, KIND_NAMES, ITEM_ROWS, ITEM_ROW_NAMES, areaCounts, areaHere, areaOrder, cellOf, groupsOf, hintGroups, keyRows, kindOf, noneInLogic, NONE_IN_LOGIC, stoneArea,
  needsText, textRows, wholeChoices, rowKey, rowsOf, totals, trackState, areaMap, folderOf, pictureBox, bottleOf, dotAt, faintOf, hintLine, markPaint, pictureOf, scaleBar,
  IN_EDGE, IN_LOGIC, IN_WORDS, LINK, PIN_R, RING, SEAM, cellsToBox, mapPlace, rectsInBox, toBox, zoomView,
  type AreaCount, type Drawn, type AreaMap, type Family, type MapDot, type MapMark, type Row, type Show, type TrackState } from "./trackview.ts";
import { KEY_DUNGEONS, LOGIC_ITEMS } from "./rules.ts";
import { SMALL_KEY, dungeonTitle, keyLabel, namedItem } from "./keys.ts";

import { BUILD_VERSION } from "./fixed.ts";
import { DATA_CHECK_LABEL } from "./fp.ts";
import { isPotCheck } from "./pots.ts";
/** (Longshot puts the mod's name before it: "Willow Woods Randomizer: Tracker v0.0.6", bug 1050) */
export const TRACKER_TITLE = "Tracker v" + BUILD_VERSION;
const STORE_KEY = "tracker";   // (storage.profile: { show }; never the plan)

const ZONE_ROW = 44;
const ROW = 40;
const TEXT = 21;
const LINE_MID = 18;
const SMALL = 17;
const BAR = 14;
/** The room under the Map tab's list for the mark that more rows follow */
const MORE_H = 16;
const EDGE = 22;
/** An area's name of more letters than these is in smaller type beside a hint's word ("foolish"), which leaves it less
 *  room (bug 1098); a shorter one too beside a longer word, "hero (Lon Lon Ranch)" (bug 1224) */
const ZONE_LONG = 19;
const MAP_W = 600;
const MAP_H = 420;
const LEGEND_H = 26;
const MAP_PAD = 26;
/** The close-up: this many times the whole picture's scale, centred on the check chosen (the owner, 2026-12-12) */
export const ZOOM = 2.5;
/** The inset in the map's top-right corner: the whole area small, the close-up's part outlined */
export const INSET_BOX = { w: 132, h: 96, pad: 8 };
/** The map canvas's commands at most (Longshot's 10,000 a canvas), the ground's share what the rest leaves */
// (the map's rectangles at most: the game's UI draws each a fill and an edge, every frame it shows (the owner's game,
//  2026-12-12: 97-112 fps with some 8,000 drawn against 137 closed); past it the overview's, bigger)
const CANVAS_MOST = 4000;

/** The room of Return home's question, and of a refusal, between the tabs, the keys' caps beside them (bug 1172)
 *  and their buttons: longer words take a second line. */
export const HOME_ASK_W = 570;
export const HOME_REFUSED_W = 690;

const s = styles({
  win: { padding: 0 },
  page: { flexDirection: "column", flexGrow: 1, flexShrink: 1, minSize: { height: 0 }, size: { width: "100%", height: "100%" }, background: "$card", fontSize: TEXT },
  tabsRoom: { position: "relative", flexDirection: "column", flexGrow: 1, flexShrink: 1, minSize: { height: 0 }, size: { width: "100%", height: "100%" } },
  tabs: { flexGrow: 1, size: { width: "100%", height: "100%" }, background: "$card" },
  head: { flexDirection: "row", alignItems: "center", gap: 22, flexShrink: 0, padding: { left: EDGE, right: EDGE, top: 10, bottom: 10 } },
  stat: { flexDirection: "row", alignItems: "center", gap: 8 },
  statIcon: { size: { width: 18, height: 28 }, justifyContent: "center", alignItems: "center" },
  statIconGlyph: { fontSize: 18 },
  statNum: { fontSize: 23, fontWeight: "bold" },
  statOf: { fontSize: 18, color: "$muted" },
  grow: { flexGrow: 1 },
  seg: { flexDirection: "row", gap: 4 },
  segItem: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6, padding: { left: 14, right: 14, top: 4, bottom: 4 },
    borderRadius: "$radius.tab", border: 2, borderColor: "#00000000", hover: { background: "$tabHover" }, focus: { borderColor: "$focus" } },
  segOn: { background: "$tab" },
  segCheck: { fontSize: 16, color: "$ink" },
  segText: { fontSize: 19, color: "$sand" },
  segTextOn: { fontSize: 19, color: "$ink", fontWeight: "bold" },
  big: { flexDirection: "row", alignItems: "center", gap: 14, flexShrink: 0, margin: { left: EDGE, right: EDGE, top: 10 } },
  track: { flexGrow: 1, size: { height: 10 }, borderRadius: 5, background: "$border" },
  trackThin: { size: { height: 4 }, borderRadius: 2, background: "$border" },
  fill: { position: "absolute", inset: { left: 0, top: 0 } },
  fillDone: { background: "$good" },
  fillIn: { background: IN_LOGIC },
  counts: { flexDirection: "row", flexShrink: 0 },
  bigText: { fontSize: 18, color: "$muted" },
  body: { flexDirection: "row", flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { height: 0 }, margin: { top: 10 } },
  noLogic: { flexShrink: 0, margin: { left: EDGE, right: EDGE, bottom: 6 } },
  left: { flexDirection: "column", size: { width: 470 }, flexShrink: 0, padding: { left: EDGE, right: 4, top: 10, bottom: 10 }, gap: 4 },
  list: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { height: 0 } },
  zone: { flexDirection: "column", justifyContent: "center", gap: 4, size: { height: ZONE_ROW }, margin: { right: BAR }, padding: { left: 8, right: 8 },
    borderRadius: "$radius", border: 2, borderColor: "#00000000" },
  zoneOn: { background: "$hover", borderColor: "$focus" },
  // (the chosen row of the list the focus is not in: a quiet fill, no ring; the owner, 2026-12-12: both lists' rows ringed,
  //  "no way to know which one your on")
  zoneChosen: { background: "#ffffff16" },
  zoneTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  zoneMark: { size: { width: 30 }, flexShrink: 0, flexDirection: "row", justifyContent: "center", alignItems: "center", fontSize: 20, color: "$accent" },
  zoneName: { flexGrow: 1, flexShrink: 1, minSize: { width: 0 }, fontSize: TEXT, fontWeight: "bold" },
  zoneCount: { fontSize: SMALL, color: "$muted" },
  zoneTrack: { margin: { left: 40 } },
  right: { flexDirection: "column", flexGrow: 1, flexShrink: 1, minSize: { width: 0 }, padding: { left: 18, right: EDGE - BAR, top: 10, bottom: 12 }, gap: 6 },
  title: { flexDirection: "row", alignItems: "flexEnd", gap: 14, flexShrink: 0 },
  titleText: { fontSize: 30, fontWeight: "bold", color: "$inkBright" },
  titleNote: { fontSize: 18, color: "$muted" },
  group: { flexDirection: "column", justifyContent: "flexEnd", gap: 4, size: { height: ROW }, margin: { right: BAR }, padding: { left: 10, right: 10, bottom: 4 } },
  groupTop: { flexDirection: "row", alignItems: "flexEnd" },
  groupText: { fontSize: 17, color: "$accent", fontWeight: "bold", letterSpacing: 1.5, flexGrow: 1 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, size: { height: ROW }, margin: { right: BAR }, padding: { left: 8, right: 8 },
    borderRadius: "$radius", border: 2, borderColor: "#00000000" },
  lineAlt: { background: "#1c1611e6" },
  lineOn: { background: "$hover", borderColor: "$focus" },
  lineChosen: { background: "#ffffff16" },
  // (a row's own pointer catcher, over it: a click selects, a double-click goes there; the pad's A is the List's)
  rowBox: { position: "relative" },
  state: { size: { width: 26 }, flexShrink: 0, flexDirection: "row", justifyContent: "center", alignItems: "center" },
  stateGlyph: { fontSize: 20, fontWeight: "bold" },
  lineName: { flexGrow: 1, flexShrink: 1, minSize: { width: 0 }, fontSize: TEXT },
  // (a name too long for its row, bug 1092: smaller type, and smaller still on two lines, in the row's one height)
  lineMid: { fontSize: LINE_MID },
  lineSmall: { fontSize: 15, lineHeight: { px: 18 } },
  // (a row that goes on with the line above: set in)
  lineMore: { margin: { left: 24 } },
  chip: { flexShrink: 0, maxSize: { width: 520 }, padding: { left: 12, right: 12, top: 2, bottom: 2 }, borderRadius: "$radius.pill",
    background: "$surfaceRaised", fontSize: SMALL },
  detailRule: { margin: { top: 4, right: BAR } },
  detailTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  detailNameGrow: { flexGrow: 1, flexShrink: 1, minSize: { width: 0 } },
  detail: { flexDirection: "column", gap: 4, flexShrink: 0, margin: { top: 2, right: BAR }, padding: { left: 16, right: 16, top: 6, bottom: 8 },
    background: "$surfaceSunken", border: 2, borderColor: "$border", borderRadius: "$radius" },
  detailName: { fontSize: 23, fontWeight: "bold" },
  detailSmall: { fontSize: 16, lineHeight: { px: 19 } },
  detailHow: { fontSize: 19, color: "$muted" },
  detailWay: { fontSize: 19, color: "$muted", flexShrink: 0 },
  help: { flexDirection: "row", alignItems: "center", gap: 26, flexShrink: 0, padding: { left: EDGE, right: EDGE, top: 9, bottom: 9 },
    border: { top: 1 }, borderColor: "$border" },
  // (Return home: over the free right end of the tabs' own strip, 52 high, so no tab loses a line of its room to it; its
  //  middle a little above the strip's, so that Up from the tabs goes to it and Down never does)
  //  (no gap between its two buttons: the tabs' strip runs under them, and the focus goes to what is nearest: bug 815)
  home: { position: "absolute", inset: { right: EDGE, top: 5 }, flexDirection: "row", alignItems: "flexStart", background: "$card" },
  // (its words, level with the buttons; a second line goes on below them, inside the strip, and moves neither)
  homeSays: { flexDirection: "column", justifyContent: "center", flexShrink: 0, margin: { right: 10 }, minSize: { height: 37 } },
  homeAsk: { maxSize: { width: HOME_ASK_W } },
  homeRefused: { maxSize: { width: HOME_REFUSED_W } },
  homeEnd: { size: { width: 150 }, justifyContent: "center" },
  helpItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  helpText: { fontSize: 18, color: "$muted" },
  helpWrap: { flexWrap: "wrap" },
  // (a popped-out window has no ground of its own: what is not on a page lies on the bare game, bug 1157)
  ground: { background: "$card" },
  controls: { fontSize: 18, fontWeight: "bold", color: "$inkBright" },
  // (behind everything in the window: a click on its blank parts)
  behind: { position: "absolute", inset: { left: 0, top: 0, right: 0, bottom: 0 } },
  muted: { color: "$muted" },
  good: { color: "$good" },
  warn: { color: "$warn" },
  inLogic: { color: IN_WORDS },
  danger: { color: "$danger" },
  accent: { color: "$accent" },
  // (the Items tab: rows of cells, each the game's own icon, dim until had)
  items: { flexDirection: "column", gap: 10, padding: { left: EDGE, right: EDGE, top: 14, bottom: 14 }, flexGrow: 1 },
  // (beside the running game: room under them for the window's bar)
  itemsTight: { gap: 3, padding: { left: EDGE, right: EDGE, top: 6, bottom: 4 } },
  itemRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexDirection: "column", alignItems: "center", size: { width: 112, height: 104 }, padding: { top: 3, bottom: 1, left: 2, right: 2 },
    borderRadius: "$radius", background: "$surfaceSunken", border: 2, borderColor: "#00000000" },
  cellOff: { opacity: 0.35 },
  cellIcon: { size: { width: 56, height: 56 } },
  // (two lines for a long name, bug 1091: the level stands beside the picture, in the cell's corner, not under them)
  cellName: { fontSize: 14, color: "$ink", textAlign: "center" },
  cellLevel: { position: "absolute", inset: { right: 0, top: 2 }, fontSize: 14, color: "$accent", fontWeight: "bold" },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: 18 },
  // (the Map tab: the area's checks beside the areas for the pad, the map and its legend on their right)
  mapBody: { flexDirection: "row", gap: 12, flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { height: 0 } },
  mapLeft: { flexDirection: "column", gap: 6, flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { width: 0, height: 0 } },
  mapSide: { flexDirection: "column", gap: 4, flexShrink: 0 },
  mapCanvas: { size: { width: MAP_W, height: MAP_H }, flexShrink: 0 },
  mapLegend: { size: { width: MAP_W, height: LEGEND_H }, flexShrink: 0 },
  // (the room left, not its rows': an area of 12 rows (480 px) stood 4 px out of the 476 px row, the sweep of 2026-12-12)
  mapList: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { width: 0, height: 0 } },
  mapRows: { flexDirection: "column", flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { width: 0, height: 0 }, overflow: "hidden" },
  mapMore: { flexDirection: "row", justifyContent: "center", alignItems: "center", flexGrow: 1, flexShrink: 0, minSize: { height: MORE_H }, margin: { right: BAR } },
  mapMoreMark: { fontSize: 16, color: "$muted" },
});

// ---- what the window keeps: Show between openings, the checks whose "Holds" the player asked to see ----

function loadShow(): Show {
  try {
    const v = profile.get(STORE_KEY) as { show?: unknown } | null;
    return SHOWS.includes(v?.show as Show) ? (v!.show as Show) : "in";
  } catch {
    return "in";
  }
}
function keepShow(show: Show): void {
  try { profile.set(STORE_KEY, { show }); } catch { /* (not kept: the window still shows it) */ }
}

/** The checks whose item the player asked to see (this session; a new seed's ids are other ids). */
const revealed = new Set<string>();
/** What the "Holds" line says for a check: "?" until the player asks, then the item's words (a progressive item's
 *  "Progressive <Item>"). Exported for the tests. */
export function holdsWords(id: string): string {
  if (!revealed.has(id)) return "?";
  const item = tracked.holds(id);
  if (!item) return "nothing known";
  // (a dungeon's key, map or compass with its dungeon, which the seed's list says of its check: bug 1081)
  if (item.startsWith("Item_Dungeon_")) {
    const c = tracked.all().find((x) => x.id === id), named = namedItem(item, (c?.key ?? c?.dungeonItem)?.dungeon);
    // (Key rings: its small keys are one item, in the words of the notice of one got: approved 2026-12-26)
    if (named !== item) return item === SMALL_KEY && tracked.keyRings() ? keyLabel(named).replace(/Small Key$/, "key ring") : keyLabel(named);
  }
  // (a pot's drop where it is another thing or number than the item, checks.ts POT_FALLS: only then is the check looked up)
  const pot = Object.prototype.hasOwnProperty.call(POT_FALLS, item) && tracked.all().some((c) => c.id === id && isPotCheck(c));
  return listWords(item, tracked.progressive(), pot);   // (a progressive item: "Progressive Bomb Bag", owner 12-20)
}
export function reveal(id: string, on = true): void {
  if (on) revealed.add(id); else revealed.delete(id);
}

const stateOf = (c: Check): TrackState => trackState(tracked.isDone(c.id), tracked.logicOf(c.id));

// ---- drawing ----

function Stat({ icon, tone, n, of }: { icon: "check" | "star"; tone: unknown; n: number; of: string }): UiNode {
  return (
    <Box style={s.stat}>
      <Box style={s.statIcon}><Icon name={icon} style={[s.statIconGlyph, tone as never]} /></Box>
      <Text style={s.statNum}>{String(n)}</Text>
      <Text style={s.statOf}>{of}</Text>
    </Box>
  );
}

/** A bar: done (green), in logic (blue, as on the map), the rest the track's */
function Bar({ done, inLogic, total, thin }: { done: number; inLogic: number; total: number; thin?: boolean }): UiNode {
  const fill = (n: number): object => ({ size: { width: `${total ? (100 * n) / total : 0}%`, height: "100%" }, borderRadius: thin ? 2 : 5 });
  return (
    <Box style={thin ? [s.trackThin, s.zoneTrack] : s.track}>
      {inLogic ? <Box style={[s.fill, s.fillIn, fill(done + inLogic)]} /> : null}
      {done ? <Box style={[s.fill, s.fillDone, fill(done)]} /> : null}
    </Box>
  );
}

function Counts({ done, inLogic, total, style, words }: { done: number; inLogic: number; total: number; style: unknown; words?: boolean }): UiNode {
  return (
    <Box style={s.counts}>
      <Text style={[style as never, s.good]}>{words ? `${done} done` : String(done)}</Text>
      <Text style={style as never}>{words ? " · " : "/"}</Text>
      <Text style={[style as never, s.inLogic]}>{words ? `${inLogic} in logic` : String(inLogic)}</Text>
      <Text style={style as never}>{words ? ` · ${total} checks` : `/${total}`}</Text>
    </Box>
  );
}

/** The tabs, the one chosen kept between openings (this session) */
export const TAB_TITLES = ["Checks", "Map", "Items", "Hints", "Seed"] as const;
let tabNow = 0;

function popOutOn(): boolean {
  try { return settings.get("trackerPopOut") === true; } catch { return false; }
}

// With the pop-out box on, the game runs beside the open tracker and keeps its input (the owner, 2026-12-23: "keep it
// running when its popped out"). A mod is told nothing of its window being out: Longshot keeps that to itself (no
// property, no event, the same size and layout; nightly 1859), so the setting decides, in the picture or out. It opens
// without the controls (Link keeps the keys and the pad), and a click on it gives it them, as any window's. Mounting the
// window again would bring one popped out back into the picture, so its input is never taken back either.
/** The open tracker holds the game and keeps its input: as it always has, unless its pop-out box is on. */
const holdsGame = (): boolean => !popOutOn();

// Beside the running game a click on the tracker gives it the controls, and its line says how Link gets them back.
// Longshot has no event for a window's focus, and a control's Focus and Blur do not tell it (moving between two controls
// blurs one, a click on the game blurs none, and a window without the focus can still get a Focus). What tells it:
// - onHelp gives the help of the control in focus, or of the one under the pointer, only while its window has the focus,
//   and "" once it has not. So each control's help is its name here (`told`; a floating window shows none): a name is
//   the tracker's hand, and "" the game's, unless the tabs' strip has the focus (focusAt null), which has no help.
// - onHelp speaks when the control changes, not its words alone: with the strip in focus, "" after "" is the window's
//   focus come or gone (unless a tab was just chosen or a control left: the focus moving about in it).
// - What only the player's hand makes: a press, a row, a tab, the map, the blank behind it all, the title bar dragged.
// - The game reading the pad again, for what is missed (a list in focus gone with its tab, by the tabs' key to the Items
//   tab, which has no control: Longshot tells nothing more of it): the line goes with Link's first step at the latest.
//   Popped out, the pad is the game's all along: a player with it in hand has Link, and no line.
let controls: "game" | "asked" | "tracker" = "game";
let controlsAt = 0;
let handled = false;   // (since it opened: useUntilHandled)
let focusAt: string | null = null;   // (the control in focus by its name; null: none, or the strip)
let windowHas = false;   // (the window has the focus, the pad read or not)
let helpWas = "";
let movedAt = -100;      // (the frame of the last tab chosen or control left)
const MOVED_FRAMES = 8;
const ASKED_FRAMES = 10;   // (the pad's read may lag the click: a press held longer than this is Link's)
function tookControls(): void {
  windowHas = true;
  if (holdsGame() || controls === "tracker") return;
  controls = "asked";
  handled = true;
  controlsAt = frameNow;
}
/** Each frame, with whether the game reads a press or a pushed stick now */
function followControls(read: boolean): void {
  if (controls === "tracker") { if (read) controls = "game"; }
  else if (controls === "asked") {
    if (!read) controls = "tracker";
    else if (frameNow - controlsAt > ASKED_FRAMES) controls = "game";
  }
}
/** The window's onHelp */
function helpTold(help: string): void {
  const was = helpWas;
  helpWas = help;
  if (help) { tookControls(); return; }
  if (focusAt === null) {
    if (!windowHas) { tookControls(); return; }
    if (was || frameNow - movedAt <= MOVED_FRAMES) return;   // (the pointer off a control, or the focus on its way)
  }
  windowHas = false;
  controls = "game";
}
/** A control's props that let onHelp tell the focus, with its own onFocus if any (that alone where the tracker holds
 *  the game) */
function told(name: string, onFocus?: () => void): { help?: string; onFocus?: () => void; onBlur?: () => void } {
  if (holdsGame()) return onFocus ? { onFocus } : {};
  return { help: name, onFocus: () => { focusAt = name; onFocus?.(); }, onBlur: () => { movedAt = frameNow; if (focusAt === name) focusAt = null; } };
}
/** tookControls for a control's event, or none where the tracker holds the game: nothing more asked of Longshot then */
const taking = (): (() => void) | undefined => (holdsGame() ? undefined : tookControls);
/** Whether the areas list takes the focus with the window's (autoFocus), so that its pop-out box pressed first of all
 *  is told too. Until the tracker first has the controls only: later a control gone would send the focus here. */
const useUntilHandled = (): boolean => useGame(() => !holdsGame() && !handled);
const canvasTaking = (): ((e: { kind: string }) => void) | undefined => (holdsGame() ? undefined : (e) => { if (e.kind === "down") tookControls(); });
/** Whether to say it: "Click the game ..." */
const useControlsLine = (): boolean => useGame(() => controls === "tracker" && !holdsGame());
// The mouse is the game's as the tracker opens, and no mod can take it alone (Longshot, nightlies 1992 to 2012): it lets
// the mouse go only for a window that takes the keys and the pad as well (api menu_input.rs window_has_input; not with
// passInput), a system window opens without the focus (host/display.c SW_SHOWNA), and pointer.capture stops the camera
// but shows no pointer and brings no click. So the tracker only says how to use it, by its window's focus and not by the
// pad's read: popped out and clicked it has the mouse while the pad plays on.
/** Whether to say it: "Click here ..." */
const useMouseLine = (): boolean => useGame(() => !windowHas && !holdsGame());

/** With the game running beside the tracker, how often what is drawn of the game is read, ms: all of it on the same
 *  frame, so a tab is drawn again twice a second at most (the Map tab's canvas, thousands of rectangles, is sent whole
 *  each time: at each half metre Link ran, up to 5 ms of script a time, where Longshot warns a mod) */
const PACE_MS = 500;
/** useGame, read at that pace while the game runs beside the tracker, each frame while the tracker holds it. `of`: what
 *  the reading is of; another one is read at once. */
function usePaced<T>(read: () => T, of = ""): T {
  const last = useRef<{ beat: number; of: string; value: T } | null>(null);
  return useGame(() => {
    const beat = Math.floor(time.now() / PACE_MS), was = last.current;
    if (was && was.beat === beat && was.of === of && !holdsGame()) return was.value;
    const value = read();
    last.current = { beat, of, value };
    return value;
  });
}

/** The tracker's line while it has the controls beside the running game (wording: the owner, 2026-12-23) */
export const CONTROLS_WORDS = "Click the game to control Link again.";
/** The tracker's line while the game has the mouse. Wording approved 2026-12-27. */
export const MOUSE_WORDS = "Click here to use the tracker";
/** The tracker's words at the title screen */
export const TITLE_WORDS = "Load a save: the tracker shows its seed's checks once you are in the game.";

/** Whether the tab keys stand beside the tabs (pure): a controller's shoulders, or Q and R, which turn a window's tabs only
 *  while they are shown (bug 1172). Beside the running game (not `holds`) only while the tracker has the controls: until
 *  then they are Link's. */
export const showsTabKeys = (holds: boolean, hasControls: boolean): boolean => holds || hasControls;

function Tracker({ onClose }: { onClose: () => void }): UiNode {
  const [tab, setTab] = useState(tabNow);
  const popOut = useGame(popOutOn);
  // (at the title, nothing of a seed until a save is loaded: the last one's checks may not be the save's; the owner,
  //  2026-12-12)
  const atTitle = useGame(() => { try { return state().mode === "title"; } catch { return false; } });
  const listed = useGame(() => tracked.areas().length > 0);
  const line = useControlsLine();
  return (
    <Window title={TRACKER_TITLE} width={1520} height={880} style={s.win} closeOn={TRACKER_KEY} onClose={onClose}
      popOut={popOut} popOutOnTop={popOut} onMove={taking()}>
      {popOut ? <Canvas style={s.behind} onPointer={(e) => { if (e.kind === "down") tookControls(); }} /> : null}
      {popOut ? <Box style={s.behind} onHelp={(h) => helpTold(h.help)} /> : null}
      {atTitle ? <Box style={[s.head, popOut ? s.ground : null]}><Text style={s.muted}>{TITLE_WORDS}</Text></Box> : <Box style={s.tabsRoom}><Tabs style={s.tabs} titles={TAB_TITLES} selected={tab} prompts={showsTabKeys(!popOut, line)} onChange={(i) => { focusAt = null; movedAt = frameNow; tookControls(); askingFor = null; tabNow = i; setTab(i); }}>
        <Box style={s.page}>{tab === 0 ? <ChecksTab /> : null}</Box>
        <Box style={s.page}>{tab === 1 ? <MapTab /> : null}</Box>
        <Box style={s.page}>{tab === 2 ? <ItemsTab /> : null}</Box>
        <Box style={s.page}>{tab === 3 ? <HintsTab /> : null}</Box>
        <Box style={s.page}>{tab === 4 ? <SeedTab /> : null}</Box>
      </Tabs><HomeLine key={`home${tab}`} /></Box>}
      {popOut ? <BesideBar tips={!atTitle && listed && tab < 2} play={!atTitle} /> : null}
    </Window>
  );
}

/** What a press on Return home or Warp here was refused with, said beside the tabs for REFUSED_MS: a notice of the game's
 *  lies behind this window, and of a long one its second line was not seen (bug 821). Beside a running game, where the
 *  window may be popped out, the notice is shown too. */
const REFUSED_MS = 10000;
let refused: { text: string; at: number } | null = null;
const refusal = (text: string): boolean => { refused = { text, at: time.now() }; return trackerOpen() && holdsGame(); };
const refusalNow = (): string => (refused && time.now() - refused.at < REFUSED_MS ? refused.text : "");

/** Return home, on every tab: a button of its own, not a check's (it stays where Warp here is not shown). It asks once
 *  (in a dungeon, whether to go to that dungeon's entrance), on "Stay here", which stands where the button stood: a double
 *  click stays. Where Link can't go the reason is said at the first press. Only in the seed's own save. (Made anew with
 *  each tab: the focus goes on to the new tab's own controls, and an open question goes.) */
function HomeLine(): UiNode {
  const [at, setAt] = useState<"button" | "asking" | "stayed">("button");
  const age = useGame(() => { try { return mayHear() ? state().age ?? null : null; } catch { return null; } });
  const question = useGame(() => { try { return age ? homeAsks(age) : ""; } catch { return ""; } });
  const yes = useGame(() => { try { return homeGoes(); } catch { return HOME_WORDS.go; } });
  const no = useGame(refusalNow);
  // (Warp here refused while it asks: the question ends, and the refusal stands beside the button)
  useEffect(() => { if (at === "asking" && refusalNow()) setAt("button"); }, [at, no]);
  const says = no ? <Box key="says" style={s.homeSays}><Text style={[s.helpText, s.homeRefused, s.warn]}>{no}</Text></Box> : null;
  if (!age) return says ? <Box style={s.home}>{says}</Box> : null;   // (Warp here's)
  const answer = (go: boolean): void => {
    refused = null;
    tookControls();
    setAt("stayed");
    log.info(`tracker: Return home: ${go ? "go" : "stay"}`);
    if (go && goHome(refusal)) closeTracker();
  };
  if (at === "asking" && !no) return (
    <Box style={s.home}>
      <Box key="says" style={s.homeSays}><Text style={[s.helpText, s.homeAsk]}>{question}</Text></Box>
      <Pressable key="go" focusKey="home:go" {...told("home:go", buttonsFocused)} style={s.segItem} label={yes} onPress={() => answer(true)}><Text style={s.segText}>{yes}</Text></Pressable>
      <Pressable key="stay" focusKey="home:stay" {...told("home:stay", buttonsFocused)} style={[s.segItem, s.homeEnd]} label={HOME_WORDS.stay} autoFocus onPress={() => answer(false)}><Text style={s.segText}>{HOME_WORDS.stay}</Text></Pressable>
    </Box>
  );
  return (
    <Box style={s.home}>
      {says}
      <Pressable key="home" focusKey="home" {...told("home", buttonsFocused)} {...(at === "stayed" ? { autoFocus: true } : null)} style={[s.segItem, s.homeEnd]} label={HOME_WORDS.button}
        onPress={() => { tookControls(); if (mayGoHome(refusal)) { refused = null; setAt("asking"); } }}><Text style={s.segText}>{HOME_WORDS.button}</Text></Pressable>
    </Box>
  );
}

// ---- the Hints tab ----

/** A row of the Hints tab: a group's heading, or a hint */
type HintRow = { title: string; n: number } | { hint: Hint; alt: boolean };

/** How wide a line of the Seed tab's list may be before it is broken, virtual px: a row's text has 1438, and on a picture
 *  480 px high, where no text is drawn under 11 px, the same words take a sixth more. */
const SEED_LINE_W = 1200;
/** The Seed tab's lines as its list's rows, which are all one height: a line too wide for one goes on in the next, its
 *  words as they are, broken after a comma (not one in brackets). `more`: a row that goes on with the line above. */
function seedRows(lines: readonly string[]): { text: string; more: boolean }[] {
  const fits = (text: string): boolean => measure(text, s.lineName).width <= SEED_LINE_W;
  return lines.flatMap((line) => {
    if (fits(line)) return [{ text: line, more: false }];
    const rows: string[] = [];
    for (const part of line.split(/(?<=,) (?![^(]*\))/)) {
      const last = rows.length - 1;
      if (last >= 0 && fits(rows[last] + " " + part)) rows[last] += " " + part;
      else rows.push(part);
    }
    return rows.map((text, i) => ({ text, more: i > 0 }));
  });
}

function SeedTab(): UiNode {
  const [selected, setSelected] = useState(0);
  // Keep the sharing details visible even when the list extends beyond the window.
  const id = currentSeed.find(line => line.startsWith("Seed ID — "));
  const check = currentSeed.find(line => line.startsWith(DATA_CHECK_LABEL + " "));
  const options = currentSeed.slice(2).filter(line => line !== id && line !== check);
  const rows = useMemo(() => seedRows(options), [options.join("\n")]);   // (a setting changed during the game: the same list, another line)
  if (!currentSeed.length) return <Box style={s.head}><Text style={s.muted}>No active seed.</Text></Box>;
  return (
    <Box style={[s.page, { padding: 24, gap: 12 }]}>
      <Text>{currentSeed[0]}</Text>
      <Text>{currentSeed[1]}</Text>
      {id ? <Text>{id}</Text> : null}
      {check ? <Text style={s.muted}>{check}</Text> : null}
      <List items={rows} itemSize={ROW} style={s.list} focusKey="seedOptions" selected={selected}
        keyOf={(_, i) => String(i)} {...told("seedOptions")} onPress={taking()} onChange={(i) => { tookControls(); setSelected(i); }}
        render={(line, i) => <Box style={[s.line, i === selected ? s.lineOn : null]}><Text style={[s.lineName, line.more ? s.lineMore : null]}>{line.text}</Text></Box>} />
      <Text style={s.muted}>Most settings are changed in the launcher, with the game closed. Most changes make a new seed.</Text>
    </Box>
  );
}

function HintsTab(): UiNode {
  usePaced(() => tracked.version());   // (drawn again when a stone is heard or a save loaded)
  const hints = tracked.hints();
  const total = tracked.allHints().length;
  const areas = tracked.areas();
  const rows = useMemo(() => {
    let n = 0;
    return hintGroups(hints).flatMap((g): HintRow[] => [{ title: g.title, n: g.hints.length },
      ...g.hints.map((hint) => ({ hint, alt: n++ % 2 === 1 }))]);
  }, [hints, areas]);
  const [at, setAt] = useState(kept.hintAt);
  if (!rows.length)
    return <Box style={s.head}><Text style={s.muted}>{!areas.length ? tracked.why() : total
      ? `No hints yet. Talk to Gossip Stones: this seed has ${total} hints, and each one you hear is kept here.` : "This seed has no hints."}</Text></Box>;
  const sel = Math.min(at, rows.length - 1);
  return (
    <Box style={s.right}>
      <Box style={s.title}>
        <Text style={s.titleText}>Hints</Text>
        <Text style={s.titleNote}>{`${hints.length} of ${total} hints heard: what the Gossip Stones said`}</Text>
      </Box>
      <List items={rows} itemSize={ROW} style={s.list} focusKey="hints" selected={sel}
        keyOf={(r, i) => ("hint" in r ? `h${r.hint.stone}` : `g${i}`)}
        {...told("hints")} onPress={taking()} onChange={(i) => { tookControls(); kept.hintAt = i; setAt(i); }}
        render={(r, i) => "hint" in r ? (
          <Box style={[s.line, r.alt ? s.lineAlt : null, i === sel ? s.lineOn : null]}>
            <Box style={s.state}>{r.hint.kind === "way" ? <Icon name="star" style={s.accent} /> : r.hint.kind === "barren"
              ? <Icon name="cross" style={s.muted} /> : <Text style={[s.stateGlyph, s.accent]}>{"◆"}</Text>}</Box>
            <Text style={s.lineName} maxLines={1}>{hintLine(r.hint.words)}</Text>
            <Text style={[s.chip, s.muted]} maxLines={1}>{`Stone: ${stoneArea(areas, r.hint.folder)}`}</Text>
          </Box>
        ) : (
          <Box style={s.group}>
            <Box style={s.groupTop}>
              <Text style={s.groupText}>{r.title.toUpperCase()}</Text>
              <Text style={s.zoneCount}>{String(r.n)}</Text>
            </Box>
            <Divider />
          </Box>
        )} />
    </Box>
  );
}

// ---- the Items tab ----

const LOGIC_SET = new Set(LOGIC_ITEMS);
/** Whether Link has an item now: the logic's reading for its items (a bottle, magic: as the logic knows them), the
 *  pouch's for the rest */
function hasItem(item: string): boolean {
  if (item === LETTER && tracked.letterShown()) return true;   // (had, as Zelda's once the guard has it: bug 1207)
  if (item === "Item_ZeldaLetter" && gateFromStart) return countOf(item) > 0;   // (the open gate tells nothing: bug 1209. Nor
  // does the guard take the letter then: the game's ShowItemReplaceEventParam of Npc_Hylia_Soldier_003 bars his showing scene, the
  // one place of the game's flows that takes it, once the gate's flag is on, and here it is from the start)
  if (LOGIC_SET.has(item) && item !== "Item_Token_Gold") return tracked.count(item) > 0;
  try { return (held(item) ?? 0) > 0; } catch { return false; }
}
function countOf(item: string): number {
  try { return held(item) ?? 0; } catch { return 0; }
}

/** A dungeon's name in KEYS FOUND: the keys' own words (keys.ts), not its folder's letters ("Inside Ganon Castle"). */
export const keyDungeonName = (folder: string): string => dungeonTitle(folder);

/** A dungeon's line there: its small keys found of all, or its key ring (`rings`, the seed's setting), and its Boss Key. */
export function keysFoundLine(k: ReturnType<typeof keyRows>[number], rings: boolean): string {
  const small = !rings ? `${k.small[0]}/${k.small[1]} small` : k.small[1] ? `key ring: ${k.small[0] ? "found" : "not yet"}` : "";
  const boss = k.boss[1] ? `Boss Key ${k.boss[0] ? "found" : "not yet"}` : "";
  return `${keyDungeonName(k.dungeon)}: ${[small, boss].filter(Boolean).join(", ")}`;
}

function ItemsTab(): UiNode {
  // (read again once a second while it shows, and when the logic moved: some sixty reads of the pouch)
  const version = usePaced(() => tracked.version());
  const second = useGame(() => Math.floor(time.now() / 1000));
  const cells = ITEM_ROWS.map((row) => row.map((f) => ({ f, c: cellOf(f, hasItem, countOf) })));
  const keys = keyRows(tracked.all(), tracked.isDone);
  return (
    <Box style={[s.items, holdsGame() ? null : s.itemsTight]}>
      {cells.map((row, r) => (
        <Box key={`row${r}`} style={{ flexDirection: "column", gap: 4 }}>
          {ITEM_ROW_NAMES[r] ? <Text style={s.groupText}>{ITEM_ROW_NAMES[r].toUpperCase()}</Text> : null}
          <Box style={s.itemRow}>{row.map(({ f, c }) => <ItemCell key={f.name} f={f} c={c} at={version + second} />)}</Box>
        </Box>
      ))}
      {keys.length ? (
        <Box style={{ flexDirection: "column", gap: 4 }}>
          <Text style={s.groupText}>KEYS FOUND</Text>
          <Box style={s.keys}>
            {keys.map((k) => <Text key={k.dungeon} style={s.helpText}>{keysFoundLine(k, tracked.keyRings())}</Text>)}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

function ItemCell({ f, c }: { f: Family; c: ReturnType<typeof cellOf>; at: number }): UiNode {
  // (the Bottle: what the first one holds, and how many when more than one)
  let on = c.on, item = c.item, name = c.name, level = c.level;
  if (f.name === "Bottle") {
    const b = bottleOf(countOf, nativeItemEligible, names => flags.getMany(names));
    item = b.item;
    on = b.n > 0;
    if (on && b.contents) name = `Bottle: ${b.contents}`;
    level = b.n > 1 ? `x${b.n}` : "";
  }
  const pic = pictureOf(item);
  return (
    <Box style={[s.cell, on ? null : s.cellOff]}>
      {"icon" in pic ? <Icon item={pic.icon} style={s.cellIcon} />
        : <Canvas style={s.cellIcon} onDraw={(d) => drawItem(d, pic.drawn, !on)} onPointer={canvasTaking()} />}
      <Text style={s.cellName} maxLines={2}>{name}</Text>
      {level ? <Text style={s.cellLevel}>{level}</Text> : null}
    </Box>
  );
}

/** Our own picture of an item the game has no icon of a mod can show (56 x 56): a note for a song, a gem for a
 *  Spiritual Stone, a disc for a medallion, a hammer, a magic bar; `off` (not held) faint, as the game's icons of the
 *  items not held are (a cell's opacity does not reach a Canvas's drawing: the owner, 2026-12-12) */
export const OFF_ALPHA = "59";
export function drawItem(d: Draw, x: Drawn, off = false): void {
  const faint = (col: string): DrawColor => (off && /^#[0-9a-f]{6}$/i.test(col) ? `${col}${OFF_ALPHA}` : off && /^#[0-9a-f]{8}$/i.test(col) ? `${col.slice(0, 7)}${(Math.round(parseInt(col.slice(7), 16) * 0x59 / 255)).toString(16).padStart(2, "0")}` : col) as DrawColor;
  const c = faint(x.color), ink = faint("#00000099");
  if (x.shape === "note") {
    d.circle({ x: 22, y: 40, r: 8, fill: c, stroke: ink, lineWidth: 1.5 });
    d.rect({ x: 28, y: 10, w: 4, h: 31, fill: c });
    d.path({ points: [[32, 10], [44, 16], [44, 24], [32, 18]], closed: true, fill: c });
  } else if (x.shape === "stone") {
    d.path({ points: [[28, 6], [46, 22], [28, 50], [10, 22]], closed: true, fill: c, stroke: ink, lineWidth: 2 });
    d.path({ points: [[28, 6], [34, 22], [28, 50], [22, 22]], closed: true, fill: faint("#ffffff40") });
  } else if (x.shape === "medal") {
    d.circle({ x: 28, y: 28, r: 21, fill: c, stroke: ink, lineWidth: 2 });
    d.circle({ x: 28, y: 28, r: 12, fill: faint("#ffffff30"), stroke: ink, lineWidth: 1.5 });
  } else if (x.shape === "arrow") {
    d.path({ points: [[14, 39], [36, 17], [39, 20], [17, 42]], closed: true, fill: faint("#8a6a44") });
    d.path({ points: [[48, 8], [44, 25], [31, 12]], closed: true, fill: c, stroke: ink, lineWidth: 2 });
    d.path({ points: [[8, 38], [16, 34], [22, 40], [18, 48]], closed: true, fill: c, stroke: ink, lineWidth: 1.5 });
  } else if (x.shape === "shield") {
    d.path({ points: [[12, 8], [28, 5], [44, 8], [46, 28], [38, 44], [28, 51], [18, 44], [10, 28]], closed: true, fill: c, stroke: ink, lineWidth: 2 });
    d.path({ points: [[28, 12], [36, 24], [28, 40], [20, 24]], closed: true, fill: faint("#c0392b"), stroke: ink, lineWidth: 1.5 });
  } else if (x.shape === "hammer") {
    d.rect({ x: 25, y: 18, w: 6, h: 34, radius: 2, fill: faint("#8a6a44") });
    d.rect({ x: 8, y: 6, w: 40, h: 16, radius: 3, fill: c, stroke: ink, lineWidth: 2 });
  } else {
    d.rect({ x: 6, y: 22, w: 44, h: 12, radius: 6, fill: faint("#00000060"), stroke: ink, lineWidth: 1.5 });
    d.rect({ x: 8, y: 24, w: 28, h: 8, radius: 4, fill: c });
  }
}

export function ChecksTab(): UiNode {
  const version = usePaced(() => tracked.version());
  const here = useGame(() => { try { return state().map ?? null; } catch { return null; } });
  const [show, setShow] = useState<Show>(loadShow);
  const { zone, at, setZone, setAt } = useChoice();
  const [focusIn, setFocusNow] = useState<string | null>(null);
  // (the list that took the focus last stays lit: its Blur comes with each draw; a button taking it (Reveal, Warp,
  //  Show) puts the lists out, so one ring shows at a time: the owner, 2026-12-12)
  const setFocusIn = (f: (was: string | null) => string | null): void => { const n = f(litNow); if (n !== litNow) { litNow = n; log.info(`tracker: the focus in the ${String(n)} list`); setFocusNow(n); } };
  litSet = setFocusIn;
  const [, setTick] = useState(0);
  const [side, setSide] = useSide();
  const areas = tracked.areas();
  const link = useMemo(() => areaHere(areas, here), [areas, here]);
  const list = useMemo(() => areaOrder(areaCounts(areas, stateOf), link), [version, areas, link]);
  const chosen = zone ?? link ?? list[0]?.name;
  const area = areas.find((a) => a.name === chosen) ?? areas[0];
  const linkFloor = usePaced(() => (area && floorOf(area, linkHeight(area))?.name) ?? "", `${chosen}|${here}`);
  if (!areas.length) return <Box style={s.head}><Text style={s.muted}>{tracked.why()}</Text></Box>;
  // (In logic with nothing in logic here: the area's checks all listed, the not-yet ones locked, so a check is always
  //  chosen and Go there there; the owner, 2026-12-12)
  const inRows = rowsOf(groupsOf(area, show, stateOf));
  const allShown = show === "in" && !inRows.length && area.checks.length > 0;
  const rows = allShown ? rowsOf(groupsOf(area, "all", stateOf)) : inRows;
  // (the one chosen; one Show hides now: the row at its place, or as with none chosen when it was chosen on the map; none
  //  chosen in this area: the first in logic, else the first row; on Link's floor when he stands on one, as the map's)
  const mine = at.area === area.name, atRow = mine ? rows.findIndex((r) => rowKey(r) === at.key) : -1;
  const sel = atRow >= 0 ? atRow : mine && at.i >= 0 ? Math.max(0, Math.min(at.i, rows.length - 1))
    : firstRow(rows, linkFloor ? floorOf(area, linkHeight(area))?.checks : undefined);
  const pickRow = rows.findIndex((r, i) => i >= sel && "check" in r);
  const picked = pickRow < 0 ? null : (rows[pickRow] as { check: Check }).check;
  const all = totals(list);
  const count = list.find((z) => z.name === area.name);
  return (
    <>
      <Box style={s.head}>
        <Stat icon="check" tone={s.good} n={all.done} of={`/${all.total}`} />
        <Stat icon="star" tone={s.inLogic} n={all.inLogic} of="in logic" />
        {huntLine() ? <Text style={s.statOf}>{huntLine()}</Text> : null}
        <Box style={s.grow} />
        <Text style={s.helpText}>Show</Text>
        <Box style={s.seg}>
          {SHOWS.map((sh) => (
            <Pressable key={sh} focusKey={`show:${sh}`} style={[s.segItem, show === sh ? s.segOn : null]} label={`Show: ${SHOW_NAMES[sh]}`}
              {...told(`show:${sh}`, buttonsFocused)} onPress={() => { tookControls(); askingFor = null; setShow(sh); keepShow(sh); }}>
              {show === sh ? <Icon name="check" style={s.segCheck} /> : null}
              <Text style={show === sh ? s.segTextOn : s.segText}>{SHOW_NAMES[sh]}</Text>
            </Pressable>
          ))}
        </Box>
      </Box>
      <Box style={s.big}>
        <Bar done={all.done} inLogic={all.inLogic} total={all.total} />
        <Counts done={all.done} inLogic={all.inLogic} total={all.total} style={s.bigText} words />
      </Box>
      <Box style={s.body}>
        <Zones list={list} chosen={area.name} link={link} lit={focusIn === "areas"} onFocusIn={setFocusIn} onChoose={(name) => { askingFor = null; setZone(name); setAt(NONE); }} />
        <Divider vertical />
        <Box style={s.right} onLayout={setSide}>
          <Box style={s.title}>
            <Text style={s.titleText} maxLines={1}>{area.name}</Text>
            {count ? <Text style={s.titleNote} maxLines={1}>{`${count.done} done · ${count.inLogic} in logic · ${count.total - count.done - count.inLogic} not yet`}</Text> : null}
          </Box>
          {allShown ? <Text style={s.helpText} maxLines={1}>{noneInLogic(area.checks, stateOf, (c) => tracked.logicOf(c.id))}</Text> : null}
          {rows.length ? (
            <List items={rows} itemSize={ROW} style={s.list} focusKey="checks" selected={sel} keyOf={rowKey}
              {...told("checks", () => setFocusIn(() => "checks"))} onPress={taking()}
              onChange={(i, r) => { tookControls(); focusMoved(); askingFor = null; setAt({ area: area.name, i, key: rowKey(r) }); }}
              render={(r, i) => <CheckRow r={r} on={i === pickRow} lit={focusIn === "checks"} />} />
          ) : <Box style={s.list}><Text style={s.muted}>{show === "in" ? NONE_IN_LOGIC.gone : NOTHING_HERE}</Text></Box>}
          {picked ? <Detail c={picked} holds={holdsWords(picked.id)} version={version} redraw={() => setTick((n) => n + 1)} side={side} /> : null}
        </Box>
      </Box>
      <HelpBar />
    </>
  );
}

/** Said for a list without a row: a Show with none in the area, a dungeon's floor without a check on the Map tab */
const NOTHING_HERE = "Nothing to show here with this choice.";

/** The left column: the areas, each with its counts and bar (Link's marked, a hint's word under its name) */
function Zones({ list, chosen, link, onChoose, focusKey = "areas", lit = true, onFocusIn }: { list: AreaCount[]; chosen: string;
    link: string | null; onChoose: (name: string) => void; focusKey?: string; lit?: boolean;
    onFocusIn?: (f: (was: string | null) => string | null) => void }): UiNode {
  const hints = tracked.hints();
  const first = useUntilHandled();
  return (
    <Box style={s.left}>
      <Text style={s.helpText} maxLines={1}>Area: done / in logic / all checks</Text>
      <List items={list} itemSize={ZONE_ROW} style={s.list} focusKey={focusKey} {...(first ? { autoFocus: true } : null)}
        selected={Math.max(0, list.findIndex((x) => x.name === chosen))}
        keyOf={(x) => x.name}
        {...told(focusKey, () => onFocusIn?.(() => "areas"))} onPress={taking()}
        onChange={(_i, x) => { tookControls(); onChoose(x.name); }}
        render={(x, i) => {
          const h = rowHint(hintsFor(hints, x.name)), word = h ? rowWord(h) : "";
          return (
            <Box style={[s.zone, i % 2 ? s.lineAlt : null, x.name === chosen ? ZONE_MARK[rowMark(true, lit)!] : null]}>
              <Box style={s.zoneTop}>
                {x.name === link ? <Box style={s.zoneMark}><Icon name="person" style={s.accent} /></Box>
                  : x.done === x.total ? <Box style={s.zoneMark}><Icon name="check" style={s.good} /></Box>
                    : <Box style={s.zoneMark} />}
                <Text style={[s.zoneName, h && (x.name.length > ZONE_LONG || x.name.length + word.length > ZONE_LONG + "foolish".length) ? s.lineMid : null]} maxLines={1}>{x.name}</Text>
                {h ? <Text style={[s.zoneCount, h.kind === "barren" ? s.muted : s.accent]} maxLines={1}>{word}</Text> : null}
                <Counts done={x.done} inLogic={x.inLogic} total={x.total} style={s.zoneCount} />
              </Box>
              <Bar done={x.done} inLogic={x.inLogic} total={x.total} thin />
            </Box>
          );
        }} />
    </Box>
  );
}

function CheckRow({ r, on, lit = true }: { r: Row; on: boolean; lit?: boolean }): UiNode {
  if (!("check" in r))
    return (
      <Box style={s.group}>
        <Box style={s.groupTop}>
          <Text style={s.groupText}>{KIND_NAMES[r.kind].toUpperCase()}</Text>
          <Text style={s.zoneCount}>{`${r.done}/${r.total}`}</Text>
        </Box>
        <Divider />
      </Box>
    );
  const c = r.check, st = stateOf(c), l = tracked.logicOf(c.id);
  return (
    <Box style={[s.line, s.rowBox, r.alt ? s.lineAlt : null, on ? MARK_STYLE[rowMark(true, lit)!] : null]}>
      {st === "done" ? <Box style={s.state}><Icon name="check" style={s.good} /></Box>
        : st === "in" ? <Box style={s.state}><Text style={[s.stateGlyph, s.inLogic]}>{"◆"}</Text></Box>
          : <Box style={s.state}><Icon name="lock" style={s.muted} /></Box>}
      <Text style={[s.lineName, st === "done" ? s.muted : null]} maxLines={1}>{checkLabel(c)}</Text>
      <Text style={[s.chip, st === "done" ? s.good : st === "in" ? s.inLogic : s.danger]} maxLines={1}>
        {st === "done" ? "Done" : needsText(l)}</Text>
    </Box>
  );
}

/** The room of the chosen check's name on the Map tab, beside its two buttons: a wider one is in small type, on two lines
 *  of the same height (bug 1092) */
const DETAIL_NAME_W = 510;
/** The right side as the window opens, till its own size is told, and what of its width is not a line of the details' */
const SIDE = { width: 1040, height: 716 };
const SIDE_BESIDE = 18 + EDGE + 36;
const helpWide = (word: string): number => measure(word, s.helpText).width, wayWide = (word: string): number => measure(word, s.detailWay).width;
/** The most rows the details say a check's needs in, and the rows of the Checks tab's list that they leave in a window
 *  made small or with large menus (bug 1156): there LIST_REST and the way's own rows go off too. Two they have always.
 *  On the Map tab, whose map is one size, only what is left beside it: MAP_REST is what the rest of that side takes, then
 *  a row of floors, a hint and the item's line or question, each when it is there. */
const NEEDS_ROWS = 6;
const MAP_REST = 208 + LEGEND_H + 4 + MAP_H;
const LIST_KEEPS = 5 * ROW, LIST_REST = 208;
const FLOORS_H = 16, HINT_H = 52, REVEAL_H = 46;

/** What a width goes to and fro by as others change, which is no change (useSide, MapChecks) */
const FLICKER = 2;
/** The right side's size. Its width goes to and fro by one as the lists beside it change, which is no news: told each time,
 *  the tab was drawn again between the presses of a held button, and some were lost. */
function useSide(): [typeof SIDE, (now: typeof SIDE) => void] {
  const [side, setSide] = useState(SIDE);
  return [side, (z) => setSide((was) => (Math.abs(was.width - z.width) > FLICKER || Math.abs(was.height - z.height) > FLICKER ? z : was))];
}

/** The check chosen, in full: its state and what it needs, its way and the hints that name its area when there are
 *  any, the item once revealed, and Warp here (cheat) with what it does (its props carry what may change, so it is
 *  drawn again when they do) */
function Detail({ c, holds, redraw, wayApart, side, floors }: { c: Check; holds: string; version: number; redraw: () => void;
    wayApart?: boolean; side: { width: number; height: number }; floors?: boolean }): UiNode {
  const st = stateOf(c), l = tracked.logicOf(c.id);
  const words = st === "done" ? "Done" : st === "in" ? `In logic now${c.ages === "C" ? " (as a child)" : c.ages === "A" ? " (as an adult)" : ""}` : needsText(l);
  const hs = c.elsewhere ? [] : hintsFor(tracked.hints(), c.area).map(hintShort);
  const name = checkLabel(c), long = useMemo(() => measure(name, s.detailName).width, [name]) > DETAIL_NAME_W;
  if (c.id !== detailId) { detailId = c.id; focusMoved(); if (askingFor !== c.id) askingFor = null; }
  const asking = askingFor === c.id;
  const rowH = useMemo(() => measure("A", s.helpText).height, []), wide = side.width - SIDE_BESIDE;
  const wayH = useMemo(() => (wayApart || !c.way ? 0 : 4 + textRows(`Way: ${c.way}`, wide, wayWide) * measure("A", s.detailWay).height), [c.way, wide, wayApart]);
  const left = side.height - (wayApart ? MAP_REST : LIST_REST + LIST_KEEPS + wayH) - (floors ? FLOORS_H : 0) - (hs.length ? HINT_H : 0) - (asking || revealed.has(c.id) ? REVEAL_H : 0);
  const rows = Math.min(NEEDS_ROWS, Math.max(2, Math.floor(left / rowH)));
  const state = useMemo(() => wholeChoices(words, rows, wide, helpWide), [words, rows, wide]);
  return (
    <>
      <Divider style={s.detailRule} />
      <Box style={s.detail}>
        {/* (the buttons on the name's line, under the list: Right from a check reaches them, Reveal first. A Window's own
            input is the arrows, Enter, A, B and Esc: the pad's Y (Square) and the keyboard's Y never reach a mod's
            Window (Longshot's docs/modding/ui.md; host/nn_hid.c)) */}
        <Box style={s.detailTop}>
          <Text style={[s.detailName, s.detailNameGrow, long ? s.detailSmall : null]} maxLines={2}>{name}</Text>
          <RevealButton c={c} redraw={redraw} />
          <WarpButton c={c} st={st} />
        </Box>
        <Text style={[s.helpText, st === "done" ? s.good : st === "in" ? s.inLogic : s.danger]} maxLines={rows}>{state}</Text>
        {wayApart ? null : <Way c={c} />}
        {hs.length ? <Text style={s.detailHow} maxLines={2}>{`Hint: ${hs.join("; ")}`}</Text> : null}
        {asking ? <RevealAsk c={c} redraw={redraw} /> : revealed.has(c.id) ? <Text style={s.detailHow} maxLines={1}>{`Holds: ${holds}`}</Text> : null}
        <Text style={s.detailHow} maxLines={1}>{warpWords(st)}</Text>
      </Box>
    </>
  );
}

/** The way to a check, whole: its end is where the thing is (bug 721; the longest is four lines under the Checks tab's
 *  list). On the Map tab it stands under the narrow list, which gives way: the map beside it is one size. */
function Way({ c }: { c: Check }): UiNode {
  return c.way ? <Text style={s.detailWay}>{`Way: ${c.way}`}</Text> : null;
}

/** Warp here on a check out of logic (the owner, 2026-12-12: a debug and cheat tool, allowed, said so): false, only
 *  checks in logic (or done) may be warped to */
export const WARP_OUT_OF_LOGIC = true;
/** Warp's line in the details: what it does, and "(not in logic yet)" for a check Link can't get yet */
export function warpWords(st: TrackState): string {
  const out = st !== "in" && st !== "done";
  if (out && !WARP_OUT_OF_LOGIC) return "Warp here (cheat): only to a check in logic";
  return `Warp here (cheat) moves Link to this check: a debug and cheat tool${out ? " (not in logic yet)" : ""}`;
}

// (a press that comes as the focus or the chosen check moves, on the frames after, is not the Warp button's: the
//  owner, 2026-12-12, "a single click counts as a double click, and that warps Link": a click on a row's edge was the
//  List's press, which was Go there. Rows warp no more; the Warp button wants its own press, WARP_GUARD frames after the
//  focus or the check last moved)
const WARP_GUARD = 12;
let warpFrom = -WARP_GUARD;
let detailId: string | null = null;
/** The focus or the chosen check moved: Warp waits WARP_GUARD frames */
function focusMoved(): void { warpFrom = frameNow; }

/** The chosen check's Warp here (cheat): Link taken to where the seed puts him for it (goto.ts), the tracker closed
 *  so the game goes on; when he can't be taken (no place, no map, another travel on its way, a scene playing) the reason
 *  is said */
function WarpButton({ c, st }: { c: Check; st: TrackState }): UiNode {
  const out = st !== "in" && st !== "done";
  return (
    <Pressable focusKey="warp" style={s.segItem} disabled={out && !WARP_OUT_OF_LOGIC}
      label={`Warp here (cheat): ${checkLabel(c)}${out ? " (not in logic yet)" : ""}`}
      {...told("warp", () => { focusMoved(); buttonsFocused(); })}
      onPress={() => {
        tookControls();
        if (frameNow - warpFrom < WARP_GUARD) { log.info(`tracker: a press on Warp ignored (${frameNow - warpFrom} frames after the focus moved)`); return; }
        goTo(c);
      }}>
      <Icon name="arrow-right" style={s.segCheck} />
      <Text style={s.segText}>Warp here (cheat)</Text>
    </Pressable>
  );
}
/** Warp pressed: the tracker closed when Link is on his way (the game takes him once it runs) */
export function goTo(c: Check, via = "its button"): boolean {
  log.info(`tracker: Warp here: ${c.name} (${via})`);
  refused = null;
  const going = goThere(c, refusal);
  if (going) closeTracker();
  return going;
}

/** The check whose Reveal is asking "are you sure" (one at a time), and the session's "don't ask again". Forgotten in the press
 *  itself that chooses another check, area, floor, Show or tab, and with the window made anew (mountTracker), so it never
 *  comes back by itself with the cursor on "Yes" (bug 1174). Not in an effect's cleanup: that runs only once the next tab
 *  is drawn, with the question on it when the same check is chosen there. */
let askingFor: string | null = null;
let revealNoAsk = false;
/** The chosen check's Reveal item (spoiler): asks once (or not, after "don't ask again"), then the Holds line; pressed
 *  again, hidden */
function RevealButton({ c, redraw }: { c: Check; redraw: () => void }): UiNode {
  const shown = revealed.has(c.id);
  return (
    <Pressable focusKey="reveal" style={s.segItem} label={shown ? "Hide the item" : "Reveal item (spoiler)"}
      {...told("reveal", buttonsFocused)} onPress={() => {
        tookControls();
        // (the state as it is at the press: a handler of an earlier draw may be the one called)
        if (revealed.has(c.id)) { reveal(c.id, false); log.info(`tracker: ${c.name}: item hidden`); }
        else if (revealNoAsk) { reveal(c.id, true); log.info(`tracker: ${c.name}: item revealed`); }
        else { askingFor = c.id; log.info(`tracker: ${c.name}: Reveal asks first`); }
        redraw();
      }}>
      <Icon name="eye" style={s.segCheck} />
      <Text style={s.segText}>{shown ? "Hide the item" : "Reveal item (spoiler)"}</Text>
    </Pressable>
  );
}
function RevealAsk({ c, redraw }: { c: Check; redraw: () => void }): UiNode {
  const answer = (yes: boolean, always = false): void => {
    tookControls();
    askingFor = null;
    if (always) revealNoAsk = true;
    if (yes) { reveal(c.id, true); log.info(`tracker: ${c.name}: item revealed${always ? " (no more asking this session)" : ""}`); }
    redraw();
  };
  return (
    <Box style={s.detailTop}>
      <Text style={[s.detailHow, s.detailNameGrow]} maxLines={1}>Reveal the item? This is a spoiler for this check.</Text>
      <Pressable focusKey="reveal:yes" {...told("reveal:yes")} style={s.segItem} label="Yes, reveal it" autoFocus onPress={() => answer(true)}><Text style={s.segText}>Yes</Text></Pressable>
      <Pressable focusKey="reveal:always" {...told("reveal:always")} style={s.segItem} label="Yes, and don't ask again this session" onPress={() => answer(true, true)}><Text style={s.segText}>Yes, don't ask again</Text></Pressable>
      <Pressable focusKey="reveal:no" {...told("reveal:no")} style={s.segItem} label="No" onPress={() => answer(false)}><Text style={s.segText}>No</Text></Pressable>
    </Box>
  );
}

// ---- the Map tab: the area chosen as our own drawing, a mark a check where it lies, coloured by its state ----

import { dungeonLevels, floorAt, floorToOpen, type Level } from "./floors.ts";
const DUNGEON_SET = new Set<string>(KEY_DUNGEONS);
/** Each area's map, made once for its checks (the area's list of checks the same: a new seed's are new lists). */
const mapCache = new Map<string, { checks: readonly Check[]; pic: AreaPicture | null; map: AreaMap & { ground: Ground | null; off: Check[] } }>();
/** The game's picture as drawn in the box: where, and each colour's rectangles in px (made once a picture). */
interface Ground { colors: string[]; rects: Float32Array[]; native?: boolean }
/** The inset: the whole area small in the map's corner, its colours' rectangles in px, the close-up's part outlined */
interface Inset extends Ground { window: { x: number; y: number; w: number; h: number }; at: (x: number, z: number) => [number, number] }
/** The close-up of an area on its check chosen: its marks, the finer picture's part in the box, the inset */
type Zoomed = AreaMap & { ground: Ground; inset: Inset };

/** The close-up kept for the last few checks chosen (made again only when another is chosen) */
const zoomCache = new Map<string, { pic: AreaPicture; checks: readonly Check[]; map: Zoomed }>();

// Background loads can evict a picture while the window is closed. Its
// overview and every close-up still hold the same picture and its tiles.
onPictureEvicted(pic => {
  for (const [key, entry] of mapCache) if (entry.pic === pic) mapCache.delete(key);
  for (const [key, entry] of zoomCache) if (entry.pic === pic) zoomCache.delete(key);
});

/** The close-up centred on a check (the owner, 2026-12-12, as Willow Woods' map): the finer picture's tiles that show,
 *  each rectangle that shows, in the map canvas's room (else the overview's, made bigger), the marks at the close-up's
 *  scale; null with no picture or a check with no place. */
export function zoomOf(area: Area, pic: AreaPicture | null, c: Check | null): Zoomed | null {
  const at = c ? mapPlace(c) : null;
  if (!pic || !c || !at) return null;
  const off = mapOf(area, pic).off;
  if (off.some((x) => x.id === c.id)) return null;   // (not on the picture: the whole, and said under it)
  const key = `${area.name}|${c.id}`, kept = zoomCache.get(key);
  if (kept && kept.pic === pic && kept.checks === area.checks) return kept.map;
  const view = zoomView(pic.w, pic.h, MAP_W, MAP_H, pic.place, ZOOM, [at[0], at[2]]);
  const offIds = new Set(off.map((x) => x.id)), all = areaMap(area.checks, MAP_W, MAP_H, MAP_PAD, view);
  const map = { ...all, dots: all.dots.filter((x) => !offIds.has(x.check.id)) };
  // (the canvas's room: the marks two commands each with their edge and a pin, the ring, the inset, the scale and frame)
  const room = CANVAS_MOST - pic.inset.count - 3 * map.dots.length - 40;
  const colors = pic.native ? [] : pic.colors, out: number[][] = colors.map(() => []);
  let used = 0, fits = true;
  const dt = cellsToBox(pic.detail.w, pic.detail.h, MAP_W, MAP_H, pic.place, view);
  for (const tile of pic.native ? [] : pic.detail.tiles) {
    const x = dt.ax + tile.x * dt.k, y = dt.ay + tile.y * dt.k;
    if (x + tile.w * dt.k <= 0 || y + tile.h * dt.k <= 0 || x >= MAP_W || y >= MAP_H) continue;
    for (let i = 0; i < tile.rects.length && fits; i++) {
      const before = out[i].length;
      fits = rectsInBox(tile.rects[i], dt, MAP_W, MAP_H, out[i], room - used);
      used += (out[i].length - before) / 4;
    }
    if (!fits) break;
  }
  if (!fits) {
    // (too many: the overview's rectangles, bigger)
    out.forEach((o) => { o.length = 0; });
    const ov = cellsToBox(pic.w, pic.h, MAP_W, MAP_H, pic.place, view);
    pic.rects.forEach((r, i) => rectsInBox(r, ov, MAP_W, MAP_H, out[i], Infinity));
    log.info(`map pictures: ${area.name}: the close-up on ${c.name} over ${room} rectangles: the overview's, bigger`);
  }
  // the inset: the whole small in the corner, the close-up's part outlined
  const ib = pictureBox(pic.inset.w, pic.inset.h, INSET_BOX.w, INSET_BOX.h, pic.place);
  const ox = MAP_W - INSET_BOX.w - INSET_BOX.pad + ib.x, oy = INSET_BOX.pad + ib.y;
  const inset: Inset = {
    colors: pic.inset.colors,
    rects: pic.inset.rects.map((r) => {
      const o = new Float32Array(r.length);
      for (let i = 0; i < r.length; i += 4) { o[i] = ox + r[i] * ib.cell - SEAM; o[i + 1] = oy + r[i + 1] * ib.cell - SEAM; o[i + 2] = r[i + 2] * ib.cell + 2 * SEAM; o[i + 3] = r[i + 3] * ib.cell + 2 * SEAM; }
      return o;
    }),
    window: (() => {
      const s0 = ib.view.scale, hw = MAP_W / 2 / view.scale, hh = MAP_H / 2 / view.scale;
      const cx = MAP_W - INSET_BOX.w - INSET_BOX.pad + INSET_BOX.w / 2, cy = INSET_BOX.pad + INSET_BOX.h / 2;
      return { x: cx + (view.x - hw - pic.place.x) * s0, y: cy + (view.z - hh - ib.view.z) * s0, w: 2 * hw * s0, h: 2 * hh * s0 };
    })(),
    at: (x, z) => [MAP_W - INSET_BOX.w - INSET_BOX.pad + INSET_BOX.w / 2 + (x - pic.place.x) * ib.view.scale,
      INSET_BOX.pad + INSET_BOX.h / 2 + (z - pic.place.z) * ib.view.scale],
  };
  const made: Zoomed = { ...map, ground: { native: !!pic.native, colors, rects: out.map((o) => Float32Array.from(o)) }, inset };
  zoomCache.delete(key);
  zoomCache.set(key, { pic, checks: area.checks, map: made });
  if (zoomCache.size > 4) zoomCache.delete(zoomCache.keys().next().value!);
  return made;
}
export function mapOf(area: Area, pic: AreaPicture | null = null): AreaMap & { ground: Ground | null; off: Check[] } {
  const kept = mapCache.get(area.name);
  if (kept && kept.checks === area.checks && kept.pic === pic) return kept.map;
  let map: AreaMap, ground: Ground | null = null, offChecks: Check[] = [];
  if (pic) {
    const box = pictureBox(pic.w, pic.h, MAP_W, MAP_H, pic.place);
    map = areaMap(area.checks, MAP_W, MAP_H, MAP_PAD, box.view);
    // (the marks off the picture, said once an area and picture: where the game's map and the checks' places disagree)
    const pw = pic.w * box.cell, ph = pic.h * box.cell;
    const off = map.dots.filter((x) => x.x < box.x - 4 || x.x > box.x + pw + 4 || x.y < box.y - 4 || x.y > box.y + ph + 4);
    if (off.length) log.info(`map pictures: ${area.name}: ${off.length} of ${map.dots.length} marks off the picture (${off.map((x) => x.check.name).join("; ")})`);
    // (not drawn: said under the map, "not on this area's picture" (a grave's chests are inside, the owner's Graveyard))
    offChecks = off.map((x) => x.check);
    const gone = new Set(offChecks.map((c) => c.id));
    map = { ...map, dots: map.dots.filter((x) => !gone.has(x.check.id)) };
    ground = {
      native: !!pic.native, colors: pic.native ? [] : pic.colors,
      rects: pic.native ? [] : pic.rects.map((r) => {
        const out = new Float32Array(r.length);
        for (let i = 0; i < r.length; i += 4) {
          out[i] = box.x + r[i] * box.cell - SEAM; out[i + 1] = box.y + r[i + 1] * box.cell - SEAM;
          out[i + 2] = r[i + 2] * box.cell + 2 * SEAM; out[i + 3] = r[i + 3] * box.cell + 2 * SEAM;
        }
        return out;
      }),
    };
  } else map = areaMap(area.checks, MAP_W, MAP_H, MAP_PAD);
  mapCache.delete(area.name);
  const made = { ...map, ground, off: offChecks };
  mapCache.set(area.name, { checks: area.checks, pic, map: made });
  if (mapCache.size > KEEP) mapCache.delete(mapCache.keys().next().value!);
  return made;
}

/** The dark edge round the marks and the ring over the game's picture */
export const OUTLINE = "#0a0a0acc";

/** A mark's shape at (x, y), r its half width */
function shape(d: Draw, mark: MapMark, x: number, y: number, r: number, fill: string | null, stroke: string | null, lineWidth = 2): void {
  const paint = { fill: fill as DrawColor | null, stroke: stroke as DrawColor | null, lineWidth };
  if (mark === "chest") d.rect({ x: x - r, y: y - r, w: 2 * r, h: 2 * r, ...paint });
  else if (mark === "skulltula") d.path({ points: [[x, y - r], [x + r, y], [x, y + r], [x - r, y]], closed: true, ...paint });
  else d.circle({ x, y, r, ...paint });
}

/** The map: its ground, the scale, the marks (the faint ones under), the one chosen ringed; over a picture, a dark
 *  edge round each, and with a close-up the whole small in the corner, the close-up's part outlined. */
export function drawMap(d: Draw, map: AreaMap & { ground?: Ground | null; inset?: Inset | null }, chosenId: string | null, dungeon: boolean, stateOfCheck: (c: Check) => TrackState, link: readonly [number, number] | null = null, off = 0): void {
  if (!map.ground?.native) d.rect({ x: 0, y: 0, w: MAP_W, h: MAP_H, radius: 8, fill: "$surfaceSunken", stroke: "$border", lineWidth: 2 });
  d.clip({ x: 0, y: 0, w: MAP_W, h: MAP_H }, (d) => {
    // (the game's own picture of the place, read from the player's game: a colour's rectangles a call)
    if (map.ground) map.ground.rects.forEach((r, i) => { if (r.length) d.rects(r, { color: map.ground!.colors[i] as DrawColor }); });
    const chosen = map.dots.find((x) => x.check.id === chosenId) ?? null;
    const faint = map.dots.map((x) => faintOf(x, chosen, dungeon));
    for (const pass of [true, false])
      map.dots.forEach((x, i) => {
        if (faint[i] !== pass) return;
        const st = stateOfCheck(x.check), p = markPaint(x.mark, st, faint[i]), mark = st === "done" ? "other" : x.mark;
        // (over the game's picture, a dark edge round each, to read on busy ground)
        if (map.ground) shape(d, mark, x.x, x.y, p.r + 1.5, null, OUTLINE, 2);
        shape(d, mark, x.x, x.y, p.r, p.fill, p.stroke);   // (done: a small dot whatever its kind)
        if (mark === "other" && st !== "done") d.circle({ x: x.x, y: x.y, r: PIN_R, fill: (st === "in" ? "#0a0a0a" : p.stroke ?? "$ink") as DrawColor });
      });
    if (chosen) {
      if (map.ground) d.circle({ x: chosen.x, y: chosen.y, r: 13, stroke: OUTLINE, lineWidth: 6 });
      d.circle({ x: chosen.x, y: chosen.y, r: 13, stroke: "$focus", lineWidth: 3 });
    }
    // (Link, when he is in the area shown: a green triangle with a dark edge, over the marks)
    const me = link ? toBox(map, MAP_W, MAP_H, link[0], link[1]) : null;
    if (me) linkMark(d, me[0], me[1], 9);
  });
  if (map.inset) {
    const n = map.inset, x0 = MAP_W - INSET_BOX.w - INSET_BOX.pad, y0 = INSET_BOX.pad;
    d.rect({ x: x0 - 3, y: y0 - 3, w: INSET_BOX.w + 6, h: INSET_BOX.h + 6, radius: 4, fill: "#000000b0", stroke: "$border", lineWidth: 1 });
    n.rects.forEach((r, i) => { if (r.length) d.rects(r, { color: n.colors[i] as DrawColor }); });
    d.rect({ ...n.window, stroke: RING, lineWidth: 2 });
    if (link) linkMark(d, n.at(link[0], link[1])[0], n.at(link[0], link[1])[1], 5);
  }
  // (the scale on a dark backing, to read over the picture: the owner, 2026-12-12, "hard to read")
  const bar = scaleBar(map.scale, MAP_W), words = `${bar.metres} m`, ww = d.measure(words, { size: 14 }).width;
  d.rect({ x: 8, y: MAP_H - 32, w: bar.px + ww + 24, h: 26, radius: 5, fill: "#000000c0" });
  d.line({ x1: 16, y1: MAP_H - 18, x2: 16 + bar.px, y2: MAP_H - 18, color: "$ink", lineWidth: 2 });
  d.text(words, { x: 22 + bar.px, y: MAP_H - 27, size: 14, color: "$ink" });
  // (the checks not drawn, counted on the map, on its backing: a line of names under it made the map's column taller
  //  than its room, over the chosen check's detail (the sweep of 2026-12-12); the list beside names them all)
  const notDrawn = [off ? `${off} off this picture` : "", map.unplaced.length ? `${map.unplaced.length} with no place` : ""].filter(Boolean);
  if (notDrawn.length) {
    const t = `${notDrawn.join(", ")}: on the list only`, tw = d.measure(t, { size: 14 }).width;
    d.rect({ x: MAP_W - tw - 20, y: MAP_H - 32, w: tw + 12, h: 26, radius: 5, fill: "#000000c0" });
    d.text(t, { x: MAP_W - 14, y: MAP_H - 27, size: 14, align: "end", color: "$ink" });
  }
}

/** Link's point: a triangle, point up, green with a dark edge (none of the checks' shapes) */
function linkMark(d: Draw, x: number, y: number, r: number): void {
  d.path({ points: [[x, y - r], [x + r * 0.9, y + r * 0.7], [x - r * 0.9, y + r * 0.7]], closed: true, fill: LINK, stroke: "#0a0a0a", lineWidth: 2 });
}

/** The legend line over the map, as Willow Woods' had it: north, the shapes, then the states. With all of its words it is
 *  longer than the map is wide (bug 1098): then the room between them is less, and the type a little smaller. */
function drawLegend(d: Draw, dungeon: boolean, pots = false): void {
  const y = LEGEND_H / 2;
  const north = "Map: north is up";
  // (a pot only where the list has pots: Pot shuffle, src/pots.ts)
  const items: [draw: (x: number) => void, words: string][] = [];
  for (const [mark, words] of [["chest", "chest"], ["skulltula", "Skulltula"], ...(pots ? [["pot", "pot"]] as const : []), ["other", "other"]] as const)
    items.push([(x) => { shape(d, mark, x, y, 5, null, "$muted"); if (mark === "other") d.circle({ x, y, r: PIN_R, fill: "$muted" }); }, words]);
  const states = items.length;
  items.push([(x) => shape(d, "other", x, y, 5, IN_LOGIC, IN_EDGE), "in logic"],
    [(x) => shape(d, "other", x, y, 5, "#00000080", "$ink"), "not yet"],
    [(x) => d.circle({ x, y, r: 3.5, fill: "$muted" }), "done"]);
  if (dungeon) items.push([(x) => shape(d, "other", x, y, 5, null, "$border"), "another floor"]);
  const wide = (size: number): number => [north, ...items.map((i) => i[1])].reduce((n, words) => n + d.measure(words, { size }).width, 10 + items.length * 12);
  const size = [15, 14].find((n) => wide(n) + items.length * 7 <= MAP_W - 4) ?? 13;
  const gap = Math.min(16, Math.floor((MAP_W - 4 - wide(size)) / items.length));
  let x = 10;
  d.text(north, { x, y: y - 9, size, color: "$muted" });
  x += d.measure(north, { size }).width + gap;
  items.forEach(([draw, words], i) => {
    if (i === states && gap === 16) x += 6;
    draw(x + 3);
    d.text(words, { x: x + 12, y: y - 9, size, color: "$muted" });
    x += 12 + d.measure(words, { size }).width + gap;
  });
}

/** The Map tab: why there is no list, or the map. The list can come while the tab is open, and a component's hooks are
 *  the same each time it renders, so the map's are its own component's. */
export function MapTab(): UiNode {
  const version = usePaced(() => tracked.version());
  if (!tracked.areas().length) return <Box style={s.head}><Text style={s.muted}>{tracked.why()}</Text></Box>;
  return <AreaMapTab version={version} />;
}

function AreaMapTab({ version }: { version: number }): UiNode {
  const here = useGame(() => { try { return state().map ?? null; } catch { return null; } });
  const [side, setSide] = useSide();
  const { zone, at: choiceAt, setZone, setAt } = useChoice();
  const [focusIn, setFocusNow] = useState<string | null>(null);
  // (the list that took the focus last stays lit: its Blur comes with each draw; a button taking it (Reveal, Warp,
  //  Show) puts the lists out, so one ring shows at a time: the owner, 2026-12-12)
  const setFocusIn = (f: (was: string | null) => string | null): void => { const n = f(litNow); if (n !== litNow) { litNow = n; log.info(`tracker: the focus in the ${String(n)} list`); setFocusNow(n); } };
  litSet = setFocusIn;
  const [, setTick] = useState(0);
  const areas = tracked.areas();
  const link = useMemo(() => areaHere(areas, here), [areas, here]);
  const list = useMemo(() => areaOrder(areaCounts(areas, stateOf), link), [version, areas, link]);
// @driver-begin zone
  const shot = useGame(() => shotZone);   // (tests only: the setting trackerShots' "cycle")
// @driver-end zone
  const chosen =
// @driver-begin zone-value
    shot ??
// @driver-end zone-value
    zone ?? link ?? list[0].name;
  const area = areas.find((a) => a.name === chosen) ?? areas[0];
  // (the area's checks kind by kind, in logic first, as the Checks tab's All; the one chosen, null none in this area. A
  //  kind's line chosen on the Checks tab: its first check, the one shown there)
  const inOrder = groupsOf(area, "all", stateOf).flatMap((g) => g.checks);
  const pick = choiceAt.area !== area.name ? null
    : inOrder.find((c) => choiceAt.key === `c${c.id}` || choiceAt.key === `k${kindOf(c)}`)?.id ?? null;
  // (with none chosen: the first in logic, else the first, as on the Checks tab)
  const first = inOrder[Math.max(0, firstIn(inOrder))]?.id ?? null;
  const setPick = (id: string): void => setAt({ area: area.name, i: -1, key: `c${id}` });
  const folder = folderOf(area.checks);
  // (drawn again when this area's picture changes, not when another is made in the background)
  useGame(() => (folder ? pictureState(folder) : ""));
  const pic = folder ? mapPictureOf(folder) : null;
  useEffect(() => noneShown, []);
  const why = folder ? pictureWhy(folder) : "no place";
  const dungeon = !!folder && DUNGEON_SET.has(folder);
  const levels = useGame(() => dungeon && folder ? dungeonLevels(folder, area.checks) : null);
  // (the player's own choice of a floor, null All floors; until there is one, the floor of the check chosen (All floors for
  //  a check on none that has a picture), and once Link stands on another than when it was chosen, or with none chosen,
  //  the floor the dungeon opened on, Link's, else the first in logic's: it follows Link from floor to floor and else
  //  stays, whatever is done meanwhile. The check stays chosen, its floor shown or not)
  const [choice, setChoice] = useState<{ area: string; name: string | null } | null>(null);
  const opened = useRef<{ area: string; name: string | null } | null>(null);
  const linkFloor = usePaced(() => {
    try {
      if (!levels?.length || !folder || !here || here.split("_")[0] !== folder) return "";
      const y = markerPoint(marker, here, player.state()?.position)?.y;
      return y === undefined ? "" : floorAt(levels, y)?.name ?? "";
    } catch { return ""; }
  }, `${folder}|${here}|${levels?.length ?? 0}`);
  const chose = choice?.area === area.name;
  const drawnOn = (id: string | null): string | null => levels?.find((f) => f.art && f.checks.some((c) => c.id === id))?.name ?? null;
  const onDrawn = !!levels?.some((f) => f.name === linkFloor && f.art);
  if (levels?.length && !chose && (opened.current?.area !== area.name || onDrawn))
    opened.current = { area: area.name, name: onDrawn || drawnOn(first) ? floorToOpen(levels, linkFloor, first, c => stateOf(c) === "done")?.name ?? null : null };
  const walked = onDrawn && linkFloor !== floorOf(area, choiceAt.y ?? null)?.name;
  const levelName = chose ? choice!.name : pick !== null && !walked ? drawnOn(pick)
    : opened.current?.area === area.name ? opened.current.name : null;
  const level = levelName === null ? undefined : levels?.find(f => f.name === levelName);
  const pickCheck = (id: string): void => { askingFor = null; setPick(id); };
  const art = level?.art;
  const shownArea = useMemo(() => level ? { name: area.name, checks: level.checks } : area, [area, level]);
  const map = useMemo(() => {
    if (!level) return mapOf(area, pic);
    const view = art ? { x: art.x, z: art.z, scale: Math.min(MAP_W / art.width, MAP_H / art.height) } : undefined;
    // The boss arena shares a floor number but can sit outside the pictured rooms.
    const off = art ? level.checks.filter(ofBoss) : [];
    const dots = areaMap(level.checks.filter(c => !off.includes(c)), MAP_W, MAP_H, MAP_PAD, view);
    return { ...dots, ground: art ? { native: true, colors: [], rects: [] } : null, off };
  }, [area, level, pic]);
  const offCount = map.off.length;
  const estimateHeight = dungeon && !levels?.length;
  // (the list beside the map, for the pad: the area's checks, or the floor's)
  const checks = level ? groupsOf(shownArea, "all", stateOf).flatMap((g) => g.checks) : inOrder;
// @driver-begin pick
  const shotPicked = useGame(() => shotPick);   // (tests only: trackerShots' "perf")
// @driver-end pick
  const pickAt = checks.findIndex((c) => c.id === (
// @driver-begin pick-value
    shotPicked ??
// @driver-end pick-value
    pick));
  // (-1: the one chosen is on another floor than the one shown)
  const at = pickAt >= 0 || pick !== null ? pickAt : Math.max(0, firstIn(checks));
  // (a floor without a check, none chosen: the first of the area, as on the Checks tab)
  const picked = checks[at] ?? inOrder.find((c) => c.id === (pick ?? first)) ?? null;
  const zoomed = level ? null : zoomOf(area, pic, picked);
  const shown = zoomed ?? map;
  // (Link's point, when his map is the area's folder: one read a frame while the Map tab shows, to the half metre; twice
  //  a second with the game running beside it)
  const linkAt = usePaced(() => {
    try {
      if (!folder || !here || here.split("_")[0] !== folder) return "";
      const live = player.state()?.position, p = markerPoint(marker, here, live);
      // (beside the running game: where he was last read stays his mark while he is not, in the game's own pause menu)
      if (live && !holdsGame()) marker.paused = { map: here, x: live.x, y: live.y, z: live.z };
      return p ? `${Math.round(p.x * 2) / 2} ${Math.round(p.z * 2) / 2}` : "";
    } catch { return ""; }
  }, `${folder}|${here}`);
  const count = list.find((z) => z.name === area.name);
  // (the map's canvas made again only when what it draws changed: a canvas of typed rectangles is sent whole each
  //  time it is drawn)
  const pickedId = picked?.id ?? null;
  const mapCanvas = useMemo(() => {
    const linkPos = linkAt ? linkAt.split(" ").map(Number) as [number, number] : null;
    const marks = (
      <Canvas style={s.mapCanvas} cursor="pointer"
        onDraw={(d) => drawMap(d, shown, pickedId, estimateHeight, stateOf, level && level.name !== linkFloor ? null : linkPos, offCount)}
        onPointer={(e) => {
          if (e.kind !== "down") return;
          tookControls();
          const i = dotAt(shown.dots, e.x, e.y);
          if (i >= 0) pickCheck(shown.dots[i].check.id);
        }} />
    );
    if (level) {
      if (!art) return marks;
      const width = art.width * map.scale, height = art.height * map.scale;
      return <Box style={[s.mapCanvas, { overflow: "hidden", background: "$surfaceSunken" }]}>
        {art.layers.map(texture => <Image key={texture} map={texture} fit="fill"
          style={{ position: "absolute", inset: { left: (MAP_W - width) / 2, top: (MAP_H - height) / 2 },
            size: { width, height } }} />)}
        {marks}
      </Box>;
    }
    if (!pic?.native) return marks;
    // Use exactly the view that projects the marks, including the off-centre zoom.
    const view = shown.mid ? { x: shown.mid[0], z: shown.mid[1], scale: shown.scale }
      : pictureBox(pic.w, pic.h, MAP_W, MAP_H, pic.place).view;
    return <Box style={[s.mapCanvas, { overflow: "hidden", background: "$surfaceSunken" }]}>
      {pic.native.map(layer => {
        const box = cellsToBox(layer.w, layer.h, MAP_W, MAP_H, layer.place, view);
        return <Image key={layer.texture} map={layer.texture} fit="fill"
          style={{ position: "absolute", inset: { left: box.ax, top: box.ay },
            size: { width: layer.w * box.k, height: layer.h * box.k } }} />;
      })}
      {marks}
    </Box>;
  }, [shown, pic, pickedId, estimateHeight, linkAt, linkFloor, version, offCount]);
  // (a floor without a check: nothing of another floor's check under it; the check stays chosen)
  const onFloor = checks.length ? picked : null;
  const pickedOff = !!picked && map.off.some((c) => c.id === picked.id);
  return (
    <>
      <Box style={s.body}>
        <Zones list={list} chosen={area.name} link={link} focusKey="map:areas" lit={focusIn === "areas"} onFocusIn={setFocusIn} onChoose={(name) => { askingFor = null; setZone(name); setChoice(null); setAt(NONE); }} />
        <Divider vertical />
        <Box style={s.right} onLayout={setSide}>
          <Box style={s.title}>
            <Text style={s.titleText} maxLines={1}>{area.name}</Text>
            {level ? <Text style={s.titleNote}>{level.name + " · " + checks.length + (checks.length === 1 ? " check" : " checks") + (pickedOff ? " · boss room on list only" : art ? "" : " · markers only")}</Text>
              : count ? <Text style={s.titleNote} maxLines={1}>{`${count.done} done · ${count.inLogic} in logic · ${count.total - count.done - count.inLogic} not yet`}</Text> : null}
          </Box>
          {levels?.length ? <Box style={[s.seg, { justifyContent: "end" }]}>
            {[null, ...levels].map(f => {
              const selected = f ? level === f : !level;
              const name = f?.name ?? "All floors";
              return <Pressable key={name} focusKey={"floor:" + (f?.name ?? "all")} label={name}
                style={[s.segItem, { padding: { left: 8, right: 8, top: 4, bottom: 4 } }, selected ? s.segOn : null]} {...told("floor:" + (f?.name ?? "all"), buttonsFocused)}
                onPress={() => {
                  tookControls(); askingFor = null; setChoice({ area: area.name, name: f?.name ?? null });
                  // (the check shown stays the one chosen where the floor has it, else the floor's first in logic, or first)
                  const on = f ? groupsOf({ name: area.name, checks: f.checks }, "all", stateOf).flatMap((g) => g.checks) : inOrder;
                  const next = on.find((c) => c.id === pickedId) ?? on[Math.max(0, firstIn(on))];
                  if (next) setPick(next.id);
                }}>
                <Text style={selected ? s.segTextOn : s.segText}>{name}</Text>
              </Pressable>;
            })}
          </Box> : <Text style={s.helpText} maxLines={1}>{pic ? `The game's map of the area, read from your game; north up${pickedOff ? `; ${checkLabel(picked!)}: not on this picture` : zoomed ? "; close by the check chosen, the whole in the corner" : ""}`
            : why === "loading" ? "Map picture being made... (the checks' places meanwhile)" : dungeon ? "All checks · north up" : "Where the checks are, north up (the game has no map picture of this place)"}</Text>}
          <Box style={s.mapBody}>
            <Box style={s.mapLeft}>
              {checks.length ? <MapChecks view={area.name + ":" + (level?.name ?? "")} checks={checks} at={at} lit={focusIn === "checks"} version={version} onFocusIn={() => setFocusIn(() => "checks")} onPick={pickCheck} />
                : <Box style={s.mapRows}><Text style={s.muted}>{NOTHING_HERE}</Text></Box>}
              {onFloor ? <Way c={onFloor} /> : null}
            </Box>
            <Box style={s.mapSide}>
              <Canvas style={s.mapLegend} onDraw={(d) => drawLegend(d, estimateHeight, checks.some(isPotCheck))} onPointer={canvasTaking()} />
              {mapCanvas}
            </Box>
          </Box>
          {onFloor ? <Detail c={onFloor} holds={holdsWords(onFloor.id)} version={version} redraw={() => setTick((n) => n + 1)} wayApart side={side} floors={!!levels?.length} /> : null}
        </Box>
      </Box>
      <HelpBar />
    </>
  );
}

/** The rows past those in view that Longshot names in a List's range (its crates/ui: "with some to spare", counted from the
 *  view alone, never cut at the list's end) */
const RANGE_SPARE = 4;
/** What a row of the Map tab's list has beside its name: its edges, paddings and mark, and the scroll bar's room */
const ROW_BESIDE = BAR + 4 + 16 + 26 + 10;

/** A new list per area and floor. Longshot remembers the last clicked row while the initial selection is the same,
 *  so reusing the list can swallow a click on the same row number on a different map (bug 1287).
 *  One longer than its room is as high as its whole rows, so none is cut where it opens,
 *  with a mark under it while more follow (bug 1107): the List's own scroll bar shows for the mouse alone. For the frame in
 *  which its room has shrunk and the rows are not counted anew yet it gives way, so nothing stands over the box's edge. */
function MapChecks({ view, checks, at, lit, onFocusIn, onPick }: { view: string; checks: Check[]; at: number; lit: boolean; version: number;
    onFocusIn: () => void; onPick: (id: string) => void }): UiNode {
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [, setEnd] = useState(0);
  const end = useRef(0);   // (the rows down to the view's lower edge)
  const long = room.height > 0 && checks.length * ROW > room.height;
  const rows = Math.max(1, Math.floor((room.height - MORE_H) / ROW));
  // (a check whose way takes more lines makes the list lower once it is chosen, and the row chosen was then below its
  //  edge: a List brings its row into view when `selected` changes alone, so it is told the row before it and then it again)
  const [again, setAgain] = useState(false);
  useEffect(() => { if (long && at > 0) setAgain(true); }, [rows]);
  useEffect(() => { if (again) setAgain(false); }, [again]);
  const more = (last: number): boolean => last < checks.length;
  // (at -1, the check chosen on another floor: a List made anew. The old one keeps the row last stepped to with none
  //  told: it would press that row at a click on its blank or at Enter, and tell no change when it is clicked. The new
  //  one takes the cursor, once, if the old one had it)
  const none = useRef({ view, was: false, lists: 0, focus: false });
  if (view !== none.current.view || (at < 0 && !none.current.was)) {
    none.current = { view, was: true, lists: none.current.lists + 1, focus: lit && askingFor === null };
  }
  none.current.was = at < 0;
  useEffect(() => { none.current.focus = false; }, [none.current.lists]);
  return (
    <Box style={s.mapRows} onLayout={(z) => { if (Math.abs(z.width - room.width) > FLICKER || z.height !== room.height) setRoom({ width: z.width, height: z.height }); }}>
      <List key={none.current.lists} {...(none.current.focus ? { autoFocus: true } : null)} items={checks} itemSize={ROW} style={long ? { size: { height: rows * ROW }, minSize: { height: 0 }, flexShrink: 1 } : s.mapList} focusKey="map:checks" selected={at < 0 ? undefined : again && at ? at - 1 : at} keyOf={(c) => c.id}
        {...told("map:checks", onFocusIn)} onPress={taking()}
        onRange={(r) => { const was = more(end.current); end.current = r.last - RANGE_SPARE; if (more(end.current) !== was) setEnd(end.current); }}
        onChange={(i, c) => {
          tookControls(); focusMoved();
          // (told the row before for a moment, the List steps from there: the step is made from the row chosen)
          const off = i - (at - 1);
          onPick(again && at > 0 && Math.abs(off) === 1 ? checks[Math.min(checks.length - 1, at + off)].id : c.id);
        }}
        render={(c, i) => <MapRow c={c} on={i === at} alt={i % 2 === 1} lit={lit} room={room.width - ROW_BESIDE} />} />
      {long && more(end.current) ? <Box style={s.mapMore}><Icon name="chevron-down" style={s.mapMoreMark} /></Box> : null}
    </Box>
  );
}

/** A row of the Map tab's list: its state's mark and its name (the words are the detail's); one wider than its `room` in
 *  smaller type, at last on two lines */
function MapRow({ c, on, alt, room, lit = true }: { c: Check; on: boolean; alt: boolean; room: number; lit?: boolean }): UiNode {
  const st = stateOf(c), name = checkLabel(c);
  const width = useMemo(() => measure(name, s.lineName).width, [name]);
  return (
    <Box style={[s.line, s.rowBox, alt ? s.lineAlt : null, on ? MARK_STYLE[rowMark(true, lit)!] : null]}>
      {st === "done" ? <Box style={s.state}><Icon name="check" style={s.good} /></Box>
        : st === "in" ? <Box style={s.state}><Text style={[s.stateGlyph, s.inLogic]}>{"◆"}</Text></Box>
          : <Box style={s.state}><Icon name="lock" style={s.muted} /></Box>}
      <Text style={[s.lineName, width <= room ? null : width * LINE_MID / TEXT < room ? s.lineMid : s.lineSmall, st === "done" ? s.muted : null]} maxLines={2}>{name}</Text>
    </Box>
  );
}

/** The bottom bar of the Checks and Map tabs (beside the running game: BesideBar, the window's own) */
function HelpBar(): UiNode {
  return (
    <>
    {activeNoLogic ? <Text style={[s.helpText, s.noLogic]}>No Logic — Gossip Stones give no “way of the hero” hints. “In logic” is best effort. It skips small keys, some Boss Keys, the Nocturne door, the nuts and sticks scrubs’ Bomb Bag and some story gift requirements.</Text> : null}
    {holdsGame() ? <Box style={s.help}>
      <Box style={s.helpItem}><ButtonPrompt action="updown" /><Text style={s.helpText}>Choose a check</Text></Box>
      <Box style={s.helpItem}><ButtonPrompt action="leftright" /><Text style={s.helpText}>Areas ← · → to the buttons</Text></Box>
      <Box style={s.helpItem}><ButtonPrompt action="confirm" /><Text style={s.helpText}>Press a button</Text></Box>
      <Box style={s.helpItem}><ButtonPrompt action="back" /><Text style={s.helpText}>Close</Text></Box>
    </Box> : null}
    </>
  );
}

/** The bottom bar beside the running game: the tracker's key, which works at any time (`tips`: on the Checks and Map
 *  tabs), and while the tracker has the controls what else works then and, on every tab, the line that says how Link gets
 *  them back. Never Back, which only puts a popped out one back in the picture. The window's, not a tab's, so a tab
 *  being drawn does not take it away for a moment. In a narrow window its parts go on to more lines. `play`: not at the
 *  title, where there is nothing to use: while the game has the mouse the line says how to use the tracker, and its place
 *  is kept when neither line stands, so that nothing over it moves at a click. */
function BesideBar({ tips, play }: { tips: boolean; play: boolean }): UiNode {
  const line = useControlsLine();
  const mouse = useMouseLine();
  const key = tips ? trackerKey() : null;
  if (!key && !line && !play) return null;
  return (
    <Box style={[s.help, s.helpWrap, s.ground]}>
      {line ? <Text style={s.controls}>{CONTROLS_WORDS}</Text> : play ? <Text style={s.helpText}>{mouse ? MOUSE_WORDS : " "}</Text> : null}
      {key ? <Box style={s.helpItem}><ButtonPrompt action="key" keyName={key} /><Text style={s.helpText}>Close</Text></Box> : null}
      {line && tips ? <Box style={s.helpItem}><ButtonPrompt action="updown" /><Text style={s.helpText}>Choose a check</Text></Box> : null}
      {line && tips ? <Box style={s.helpItem}><ButtonPrompt action="leftright" /><Text style={s.helpText}>Areas ← · → to the buttons</Text></Box> : null}
      {line && tips ? <Box style={s.helpItem}><ButtonPrompt action="confirm" /><Text style={s.helpText}>Press a button</Text></Box> : null}
    </Box>
  );
}

/** A chosen row's mark: the gold ring in the list the focus is in, a quiet fill in the other (none unchosen) */
export const rowMark = (on: boolean, lit: boolean): "ring" | "fill" | null => (on ? (lit ? "ring" : "fill") : null);
const MARK_STYLE = { ring: s.lineOn, fill: s.lineChosen } as const;
const ZONE_MARK = { ring: s.zoneOn, fill: s.zoneChosen } as const;
/** Which list has the focus, its chosen row ringed (logged: the fake game shows no styles) */
let litNow: string | null = null;
/** The tab drawn's setter of the lit list (a button's focus puts the lists out) */
let litSet: ((f: (was: string | null) => string | null) => void) | null = null;
/** A button took the focus: no list's row ringed, the game's own ring on the button the only one */
function buttonsFocused(): void { litSet?.(() => "buttons"); }

/** The check chosen, in its area: its row's key (rowKey; a kind's line too), and its row on the Checks tab, -1 when it was
 *  chosen on the map. `y`: Link's height in that dungeon then (null: he was not in it). */
interface Choice { area: string; i: number; key: string; y?: number | null }
const NONE: Choice = { area: "", i: -1, key: "" };
/** What the tabs had chosen, kept while the game runs: the window made again opens where it was. One area (null: Link's)
 *  and one check for the Checks tab and the Map tab (bug 1189) */
const kept = { hintAt: 0, zone: null as string | null, at: NONE };
/** Link's height in an area that is a dungeon, null when he is elsewhere or it can't be told (held: where he stood last) */
function linkHeight(area: Area): number | null {
  try {
    const folder = folderOf(area.checks), here = state().map;
    if (!folder || !DUNGEON_SET.has(folder) || !here || here.split("_")[0] !== folder) return null;
    return markerPoint(marker, here, player.state()?.position)?.y ?? null;
  } catch { return null; }
}
/** An area's floor at a height, of those with a picture */
const floorOf = (area: Area, y: number | null): Level | undefined => {
  const f = y === null ? undefined : floorAt(dungeonLevels(folderOf(area.checks)!, area.checks), y);
  return f?.art ? f : undefined;
};
/** The Checks tab's row with none chosen: the first in logic, else the first row; of `floor`'s checks when it has a row */
function firstRow(rows: readonly Row[], floor?: readonly Check[]): number {
  const ids = floor && new Set(floor.map((c) => c.id));
  const near = rows.flatMap((r, i) => ("check" in r && (!ids || ids.has(r.check.id)) ? [i] : []));
  if (ids && !near.length) return firstRow(rows);
  return near.find((i) => stateOf((rows[i] as { check: Check }).check) === "in") ?? (ids ? near[0] : 0);
}
/** The area Link was in last (the page's; a map with no checks is none), and whether he has come to another since the area
 *  or the check was chosen: the tracker is then opened on his (the owner, 2026-12-26). An open window keeps the choice. */
let lastArea: string | null = null, wentOn = false;
let areaMemo: { map: string | null; areas: readonly Area[]; name: string | null } | null = null;
function watchArea(map: string | null): void {
  const areas = tracked.areas();
  if (!areaMemo || areaMemo.map !== map || areaMemo.areas !== areas) areaMemo = { map, areas, name: areaHere(areas, map) };
  const name = areaMemo.name;
  if (name === null || name === lastArea) return;
  if (lastArea !== null) wentOn = true;
  lastArea = name;
}
/** What is chosen is chosen where Link is now */
function choseHere(): void {
  try { watchArea(state().map ?? null); } catch { /* (not in play: as last seen) */ }
  wentOn = false;
}
/** That area and check, for the tab that is drawn */
function useChoice(): { zone: string | null; at: Choice; setZone(z: string): void; setAt(a: Choice): void } {
  const [zone, setZoneNow] = useState(kept.zone);
  const [at, setAtNow] = useState(kept.at);
  return { zone, at, setZone: (z) => { choseHere(); kept.zone = z; setZoneNow(z); }, setAt: (a) => {
    choseHere();
    const area = a.key ? tracked.areas().find((x) => x.name === a.area) : undefined;
    kept.at = area ? { ...a, y: linkHeight(area) } : a;
    setAtNow(kept.at);
  } };
}
/** The first check in logic of a list, -1 for none */
const firstIn = (checks: readonly Check[]): number => checks.findIndex((c) => stateOf(c) === "in");

// ---- opening and closing ----

let win: Mounted | null = null;
let openedAt = 0;
export const trackerOpen = (): boolean => win?.isMounted === true;
// Focus can leave the window between frames. Keep this pause through a focus remount,
// and release only our own handle, including when the UI closes without a callback.
// With the pop-out box on there is none (holdsGame); turned on while the tracker is open, it is let go.
type Point = { x: number; y?: number; z: number };
type Marker = { paused: (Point & { map: string | null }) | null };
const marker: Marker = { paused: null };
/** A teleport or map change invalidates the point recorded when the world stopped. */
export function markerPoint(state: Marker, here: string, live?: Point | null): Point | null {
  const old = state.paused;
  if (old && (old.map !== here || (live && (live.x !== old.x || live.z !== old.z)))) state.paused = null;
  return live ?? state.paused;
}
let trackerPause: ReturnType<typeof pause> | null = null;
function syncPause(): void {
  if (!trackerOpen() || !holdsGame()) {
    trackerPause?.release();
    trackerPause = null;
    if (!trackerOpen()) marker.paused = null;
    rememberPause(null);
  } else if (!trackerPause) {
    const s = state();
    if (!s.loading && (s.mode === "play" || s.mode === "paused")) {
      // The player API can return null while paused. Keep the map marker where Link stopped.
      const p = player.state()?.position;
      trackerPause = pause();
      rememberPause(s);
      marker.paused = p ? { map: s.map ?? null, x: p.x, y: p.y, z: p.z } : null;
    }
  }
}
/** Whether the window was mounted to hold the game, with the controls (holdsGame then) */
let mountedHolding = true;
/** The window mounted: with the controls when it holds the game, without them beside the running game */
function mountTracker(): void {
  mountedHolding = holdsGame();
  controls = "game";
  handled = false;
  focusAt = null;
  windowHas = false;
  helpWas = "";
  askingFor = null;   // (a question left open is not asked again: bug 1174)
  win = mount(<Tracker onClose={closeTracker} />, { open: true, focus: mountedHolding });
  openedAt = frameNow;
}
/** The pop-out box turned on or off with the tracker open: mounted again, where it was (kept), as the setting now says.
 *  No call takes the focus from a window; turned on, it was in the picture, so none popped out is lost. */
function followSetting(): void {
  if (!trackerOpen() || mountedHolding === holdsGame()) return;
  win?.unmount();
  mountTracker();
}
export function openTracker(): void {
  if (trackerOpen()) return;
  try { watchArea(state().map ?? null); } catch { /* (not in play: as last seen) */ }
  if (wentOn) {   // (a check looked up for the very place he went to stays; on a map with no checks, where he was last)
    kept.zone = areaMemo?.name ? null : lastArea;
    if (kept.at.area !== lastArea) kept.at = NONE;
    wentOn = false;
  }
  mountTracker();
  syncPause();
  log.info("tracker: opened");
}

// (the input taken back. A Window with the focus gives the input back to the game at the first click outside it, and
//  stays drawn (Longshot's docs/modding/ui.md, "Windows and the game's input"): the owner, 2026-12-12, Alt+Tab away and
//  back (a click on the game), the tracker still shown and the pad moving Link. No mod API says which window has the
//  focus, but while a window holds the input the game reads no pad (host/nn_hid.c): a new press or a stick pushed in the
//  game's read with the tracker open is the input gone back to the game, and the tracker is mounted again with the
//  focus, where it was (kept). The press itself has gone to the game, one frame of it.)
let frameNow = 0;
let padWas = false;
const PAD_GRACE = 20;   // (frames after opening: the press that opened it may still be in the game's read)
/** Whether the game reads a press or a pushed stick now (a press new since the last frame: true once) */
function padPressedNow(): boolean {
  let now = false;
  try {
    const p = pad.state();
    now = Object.values(p.buttons).some(Boolean) || Math.hypot(p.left.x, p.left.y) > 0.5;
  } catch { now = false; }
  const fresh = now && !padWas;
  padWas = now;
  return fresh;
}
/** Each frame: the tracker open but the game reading the pad again takes the input back (not with the pop-out box on:
 *  the player plays on beside it) */
export function retakeInput(): boolean {
  frameNow++;
  const fresh = padPressedNow();
  followControls(padWas);
  if (!fresh || !trackerOpen() || frameNow - openedAt < PAD_GRACE || !holdsGame()) return false;
  log.info("tracker: the game had the input again (a click outside it): taken back");
  win?.unmount();
  mountTracker();
  return true;
}
export function closeTracker(): void {
  if (win) log.info("tracker: closed");
  refused = null;
  win?.unmount();
  win = null;
  syncPause();
}
/** Whether the pause menu's button closes the tracker (pure): it is open, and the game runs beside it (the pop-out box on).
 *  It has not the controls then, and a controller has nothing else to close it with (bug 755). */
export const buttonCloses = (open: boolean, holds: boolean): boolean => open && !holds;
/** The pause menu's button added, and what a press does (`menu`, `t`: the tests' own; the fake game cannot press it). */
export function addTrackerButton(
  menu: { addButton(button: { label: string }): { pressed: { on(fn: () => void): unknown } } } = pauseMenu,
  t = { isOpen: trackerOpen, holds: holdsGame, open: openTracker, close: closeTracker },
): void {
  menu.addButton({ label: "Tracker" }).pressed.on(() => { if (buttonCloses(t.isOpen(), t.holds())) t.close(); else t.open(); });
}
export function toggleTracker(): void {
  if (trackerOpen()) closeTracker(); else openTracker();
}

let started = false;
/** The key and the pause menu's button (once, at the entry's start). */
let currentSeed: readonly string[] = [];
let activeNoLogic = false;
let gateFromStart = false;   // (the seed in force has Letter for Kakariko Off: its gate is open and no letter was shown)
export function startTracker(summary: readonly string[] = [], noLogic = false, gateOpen = false): void {
  activeNoLogic = noLogic;
  gateFromStart = gateOpen;
  currentSeed = summary;
  if (started) return;
  started = true;
  try {
    action(TRACKER_KEY).pressed.on(toggleTracker);
  } catch (e) {
    log.warn(`tracker: its key not bound: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    addTrackerButton();
  } catch (e) {
    // (two buttons for every mod together: Longshot's own menu button may hold one, another mod the other)
    log.info(`tracker: no pause menu button (${e instanceof Error ? e.message : String(e)}): its key opens it`);
  }
  startGoThere();
  log.info("tracker: ready (its key, and the pause menu's Tracker button)");
  // (the Map tab's pictures made in the background: Link's area, then the ones beside it; his map looked at twice a second)
  let frames = 0;
  update.on(() => {
    followSetting();
    if (win || trackerPause) syncPause();
    retakeInput();
    if (++frames % 30) return;
    let map: string | null = null;
    try { map = state().map ?? null; } catch { map = null; }
    watchArea(map);
    if (map) backgroundFor(map.split("_")[0]);
  });
// @driver-begin shots
  const shots = String(settings.get("trackerShots") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (shots.length) shotsDrive(shots);
// @driver-end shots
}

// @driver-begin shot-drives
/** Tests only: the area the Map tab shows (trackerShots' "cycle"), over the one chosen */
let shotZone: string | null = null;
let shotPick: string | null = null;

/** Tests only (trackerShots' "perf"): the frame rate with the tracker closed, then with the Map tab's close-up on a
 *  check of the Market (the Light Arrows when the seed has it there) and of Hyrule Field, 10 s each, the close-up's
 *  rectangles, where the check is drawn, and the frames until its picture was there ("tracker: perf: ...") */
function perfDrive(): void {
  const areas = tracked.areas();
  const pickIn = (name: string, want: RegExp | null): { area: Area; c: Check } | null => {
    const area = areas.find((a) => a.name === name);
    if (!area) return null;
    const placed = area.checks.filter((c) => mapPlace(c));
    const c = (want && placed.find((x) => want.test(x.name))) || placed[0];
    return c ? { area, c } : null;
  };
  const light = areas.flatMap((a) => a.checks.map((c) => ({ area: a, c }))).find((x) => /Light Arrows/.test(x.c.name));
  const steps: { label: string; at: { area: Area; c: Check } | null }[] = [
    { label: "closed", at: null },
    { label: "Market", at: light && light.area.name === "Market" ? light : pickIn("Market", null) },
    { label: "Light Arrows", at: light && light.area.name !== "Market" ? light : null },
    { label: "Hyrule Field", at: pickIn("Hyrule Field", null) },
    { label: "closed again", at: null },
  ].filter((x) => x.label.startsWith("closed") || x.at);
  let k = -1, dts: number[] = [], frames = 0, ready = -1;
  const next = (): void => {
    k++;
    dts = []; frames = 0; ready = -1;
    const st = steps[k];
    if (!st) { sub.off(); log.info("tracker: perf: done"); return; }
    log.info(`tracker: shots step ${k + 1}: ${st.label}${st.at ? ` (${st.at.area.name}: ${st.at.c.name})` : ""}`);
    if (!st.at) { if (trackerOpen()) closeTracker(); return; }
    shotZone = st.at.area.name; shotPick = st.at.c.id;
    tabNow = TAB_TITLES.findIndex((x) => x.toLowerCase() === "map");
    if (!trackerOpen()) openTracker();
  };
  const sub = update.on((f: { dt: number }) => {
    if (k < 0) { next(); return; }
    const st = steps[k];
    frames++;
    if (st.at && ready < 0) {
      const folder = folderOf(st.at.area.checks), pic = folder ? mapPictureOf(folder) : null;
      if (!pic) return;
      ready = frames;
    }
    if (frames - Math.max(0, ready) > 30) dts.push(f.dt * 1000);
    if (frames - Math.max(0, ready) < 30 + 600) return;
    const o = [...dts].sort((a, b) => a - b), mean = o.reduce((a, b) => a + b, 0) / Math.max(1, o.length);
    let more = "";
    if (st.at) {
      const folder = folderOf(st.at.area.checks)!, pic = mapPictureOf(folder)!, z = zoomOf(st.at.area, pic, st.at.c);
      const ground = z ? z.ground.rects.reduce((a, r) => a + r.length / 4, 0) : 0, inset = z ? z.inset.rects.reduce((a, r) => a + r.length / 4, 0) : 0;
      const dot = z?.dots.find((x) => x.check.id === st.at!.c.id);
      more = `; ${st.at.c.name}: ${z ? `close-up ${ground} + inset ${inset} rectangles, the check drawn at ${dot ? `${dot.x.toFixed(0)}, ${dot.y.toFixed(0)}` : "none"} of ${MAP_W} x ${MAP_H}` : "no close-up (not on the picture or no place)"}; its picture there after ${ready} frames`;
    }
    log.info(`tracker: perf: ${st.label}: ${o.length} frames, mean ${mean.toFixed(2)} ms (${(1000 / mean).toFixed(1)} fps), p99 ${(o[Math.floor(0.99 * (o.length - 1))] ?? 0).toFixed(2)} ms${more}`);
    next();
  });
}

/** Tests only (the setting trackerShots, for a real game run's pictures): once the seed's checks are read and Link is
 *  in play, Show as asked ("all", "left", "in"), the first check's Holds shown ("holds"), the Map, Items or Hints tab chosen ("map", "items", "hints"),
 *  and the window opened ("open"); the run's driver takes its pictures when the log says "tracker: shots ready". */
function shotsDrive(shots: readonly string[]): void {
  let frames = 0;
  // "background": the window opened once the background has made Link's area's pictures and its neighbours', and the
  // frames' times (update's dt) while it made them and after, logged then
  const bg = shots.includes("background");
  const dts: { on: number[]; off: number[] } = { on: [], off: [] };
  let seenRunning = false, idle = 0, inPlay = 0;
  const sub = update.on((f: { dt: number }) => {
    if (bg && frames > 0) {
      const st = backgroundState();
      if (st.running) seenRunning = true;
      (st.running ? dts.on : dts.off).push(f.dt * 1000);
    }
    if (++frames < 120 || !tracked.all().length) return;
    let map: string | null = null;
    try { map = state().map ?? null; } catch { map = null; }
    if (!map) return;
    if (bg) {
      const st = backgroundState();
      // (made, then 10 s of frames with nothing being made to set beside them; 3 minutes at most)
      if (++inPlay < 60 * 180 && (!seenRunning || st.running || st.queue.length || ++idle < 600)) return;
      const sum = (xs: number[]): string => {
        const o = [...xs].sort((a, b) => a - b), q = (p: number): number => o[Math.min(o.length - 1, Math.floor(p * o.length))] ?? 0;
        return `${o.length} frames, mean ${(o.reduce((a, b) => a + b, 0) / Math.max(1, o.length)).toFixed(2)} ms, p50 ${q(0.5).toFixed(2)}, p99 ${q(0.99).toFixed(2)}, most ${q(1).toFixed(2)}, over 25 ms ${o.filter((x) => x > 25).length}`;
      };
      const ps = pictureStats();
      const folder = map.split("_")[0];
      log.info(`tracker: background cache ready=${pictureReady(folder)} maps=${mapCache.size} zooms=${zoomCache.size}`);
      log.info(`tracker: frame times while the background made pictures: ${sum(dts.on)}; with none being made: ${sum(dts.off)}; ${ps.background} made in the background, the entry's busiest slice ${ps.busiestMs.toFixed(2)} ms`);
    }
    sub.off();
    const show = SHOWS.find((sh) => shots.includes(sh));
    if (show) keepShow(show);
    if (shots.includes("holds")) {
      const areas = tracked.areas();
      const area = areas.find((a) => a.name === areaHere(areas, map)) ?? areas[0];
      const first = groupsOf(area, show ?? loadShow(), stateOf)[0]?.checks[0];
      if (first) reveal(first.id);
    }
    for (const t of ["map", "items", "hints"]) if (shots.includes(t)) tabNow = TAB_TITLES.findIndex((x) => x.toLowerCase() === t);
    if (shots.includes("open")) openTracker();
    if (shots.includes("perf")) perfDrive();
    if (shots.includes("goall")) goAllDrive();
    log.info(`tracker: shots ready (${shots.join(",")}; ${tracked.all().length} checks, map ${map})`);
    // "cycle": the Map tab shows each area with a picture made, Link's first, 8 s each ("tracker: shots step N: <area>")
    if (shots.includes("cycle")) {
      const areas = tracked.areas(), mine = areaHere(areas, map);
      const ready = areas.filter((a) => { const f = folderOf(a.checks); return !!f && pictureReady(f); })
        .sort((a, b) => Number(b.name === mine) - Number(a.name === mine));
      ready.forEach((a, k) => time.after(2 + 8 * k, () => { shotZone = a.name; log.info(`tracker: shots step ${k + 1}: ${a.name}`); }));
    }
  });
}
// @driver-end shot-drives
