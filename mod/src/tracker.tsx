// The tracker window (Way 2's Option A, share/research-2026-12-12/way2-tracker-design.md): its own key (the keybind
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

import { Box, ButtonPrompt, Canvas, Icon, Image, List, Pressable, Text, Window, measure, mount, styles, useGame, useMemo, useState } from "longshot/ui";
import type { Draw, DrawColor, Mounted, StyleId, UiNode } from "longshot/ui";
import { Divider, Tabs } from "longshot/ui/kit";
import { held, nativeItemEligible } from "longshot/items";
import time from "longshot/time";
import { action, pad } from "longshot/input";
import { pause, pauseMenu, update } from "longshot/game";
import { rememberPause, trackerState as state } from "./trackerpause.ts";
import player from "longshot/player";
import settings from "longshot/settings";
import { profile } from "longshot/storage";
import log from "longshot/log";
import { hintShort, hintsFor, itemWords, type Area, type Check, type Hint } from "./checks.ts";
import { tracked } from "./checkspage.tsx";
import { goThere, startGoThere } from "./goto.ts";
import { goAllDrive } from "./goalldrive.ts";
import { KEEP, backgroundFor, backgroundState, onPictureEvicted, pictureReady, pictureStats, pictureOf as mapPictureOf, pictureState, pictureWhy, type AreaPicture } from "./mapload.ts";
import { SHOWS, SHOW_NAMES, KIND_NAMES, ITEM_ROWS, ITEM_ROW_NAMES, areaCounts, areaHere, areaOrder, cellOf, groupsOf, hintGroups, keyRows, stoneArea,
  needsText, rowKey, rowsOf, totals, trackState, areaMap, folderOf, pictureBox, bottleOf, dotAt, faintOf, hintLine, markPaint, pictureOf, scaleBar,
  IN_LOGIC, LINK, PIN_R, RING, SEAM, cellsToBox, mapPlace, rectsInBox, toBox, zoomView,
  type AreaCount, type Drawn, type AreaMap, type Family, type MapDot, type MapMark, type Row, type Show, type TrackState } from "./trackview.ts";
import { KEY_DUNGEONS, LOGIC_ITEMS } from "./rules.ts";

export const TRACKER_KEY = "tracker_open";
import { BUILD_VERSION } from "./fixed.ts";
export const TRACKER_TITLE = "Willow Woods tracker v" + BUILD_VERSION;
const STORE_KEY = "tracker";   // (storage.profile: { show }; never the plan)

const ZONE_ROW = 44;
const ROW = 40;
const TEXT = 21;
const SMALL = 17;
const BAR = 14;
const EDGE = 22;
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

const s = styles({
  win: { padding: 0 },
  page: { flexDirection: "column", flexGrow: 1, flexShrink: 1, minSize: { height: 0 }, size: { width: "100%", height: "100%" }, background: "$card", fontSize: TEXT },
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
  fillIn: { background: "$warn" },
  counts: { flexDirection: "row", flexShrink: 0 },
  bigText: { fontSize: 18, color: "$muted" },
  body: { flexDirection: "row", flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { height: 0 }, margin: { top: 10 } },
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
  chip: { flexShrink: 0, maxSize: { width: 520 }, padding: { left: 12, right: 12, top: 2, bottom: 2 }, borderRadius: "$radius.pill",
    background: "$surfaceRaised", fontSize: SMALL },
  detailRule: { margin: { top: 4, right: BAR } },
  detailTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  detailNameGrow: { flexGrow: 1, flexShrink: 1, minSize: { width: 0 } },
  detail: { flexDirection: "column", gap: 4, flexShrink: 0, margin: { top: 2, right: BAR }, padding: { left: 16, right: 16, top: 6, bottom: 8 },
    background: "$surfaceSunken", border: 2, borderColor: "$border", borderRadius: "$radius" },
  detailName: { fontSize: 23, fontWeight: "bold" },
  detailHow: { fontSize: 19, color: "$muted" },
  help: { flexDirection: "row", alignItems: "center", gap: 26, flexShrink: 0, padding: { left: EDGE, right: EDGE, top: 9, bottom: 9 },
    border: { top: 1 }, borderColor: "$border" },
  helpItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  helpText: { fontSize: 18, color: "$muted" },
  muted: { color: "$muted" },
  good: { color: "$good" },
  warn: { color: "$warn" },
  danger: { color: "$danger" },
  accent: { color: "$accent" },
  // (the Items tab: rows of cells, each the game's own icon, dim until had)
  items: { flexDirection: "column", gap: 10, padding: { left: EDGE, right: EDGE, top: 14, bottom: 14 }, flexGrow: 1 },
  itemRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexDirection: "column", alignItems: "center", gap: 2, size: { width: 112, height: 104 }, padding: { top: 6, bottom: 4, left: 4, right: 4 },
    borderRadius: "$radius", background: "$surfaceSunken", border: 2, borderColor: "#00000000" },
  cellOff: { opacity: 0.35 },
  cellIcon: { size: { width: 56, height: 56 } },
  cellName: { fontSize: 14, color: "$ink" },
  cellLevel: { fontSize: 14, color: "$accent", fontWeight: "bold" },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: 18 },
  // (the Map tab: the area's checks beside the areas for the pad, the map and its legend on their right)
  mapBody: { flexDirection: "row", gap: 12, flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { height: 0 } },
  mapSide: { flexDirection: "column", gap: 4, flexShrink: 0 },
  mapCanvas: { size: { width: MAP_W, height: MAP_H }, flexShrink: 0 },
  mapLegend: { size: { width: MAP_W, height: LEGEND_H }, flexShrink: 0 },
  // (the row's height, not its rows': an area of 12 rows (480 px) stood 4 px out of the 476 px row, the sweep of 2026-12-12)
  mapList: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minSize: { width: 0, height: 0 }, size: { height: "100%" } },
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
/** What the "Holds" line says for a check: "?" until the player asks, then the item's words. Exported for the tests. */
export function holdsWords(id: string): string {
  if (!revealed.has(id)) return "?";
  const item = tracked.holds(id);
  return item ? itemWords(item) : "nothing known";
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

/** A bar: done (green), in logic (mustard), the rest the track's */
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
      <Text style={[style as never, s.warn]}>{words ? `${inLogic} in logic` : String(inLogic)}</Text>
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

/** The tracker's words at the title screen */
export const TITLE_WORDS = "Load a save: the tracker shows its seed's checks once you are in the game.";

function Tracker({ onClose }: { onClose: () => void }): UiNode {
  const [tab, setTab] = useState(tabNow);
  const popOut = useGame(popOutOn);
  // (at the title, nothing of a seed until a save is loaded: the last one's checks may not be the save's; the owner,
  //  2026-12-12)
  const atTitle = useGame(() => { try { return state().mode === "title"; } catch { return false; } });
  return (
    <Window title={TRACKER_TITLE} width={1520} height={880} style={s.win} closeOn={TRACKER_KEY} onClose={onClose}
      popOut={popOut} popOutOnTop={popOut}>
      {atTitle ? <Box style={s.head}><Text style={s.muted}>{TITLE_WORDS}</Text></Box> : <Tabs style={s.tabs} titles={TAB_TITLES} selected={tab} onChange={(i) => { tabNow = i; setTab(i); }}>
        <Box style={s.page}>{tab === 0 ? <ChecksTab /> : null}</Box>
        <Box style={s.page}>{tab === 1 ? <MapTab /> : null}</Box>
        <Box style={s.page}>{tab === 2 ? <ItemsTab /> : null}</Box>
        <Box style={s.page}>{tab === 3 ? <HintsTab /> : null}</Box>
        <Box style={s.page}>{tab === 4 ? <Box style={{flexDirection:"column", gap:16, padding:24}}>
          {currentSeed.map(line => <Text key={line}>{line}</Text>)}
          <Text style={s.muted}>{currentSeed.length ? "Change options in Mods before choosing a new seed number. This seed keeps its settings." : "No active seed."}</Text>
        </Box> : null}</Box>
      </Tabs>}
    </Window>
  );
}

// ---- the Hints tab ----

/** A row of the Hints tab: a group's heading, or a hint */
type HintRow = { title: string; n: number } | { hint: Hint; alt: boolean };

function HintsTab(): UiNode {
  useGame(() => tracked.version());   // (drawn again when a stone is heard or a save loaded)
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
      ? `No hint heard yet: ${total} hints, each shown once a Gossip Stone that says it is heard.` : "This seed has no hints."}</Text></Box>;
  const sel = Math.min(at, rows.length - 1);
  return (
    <Box style={s.right}>
      <Box style={s.title}>
        <Text style={s.titleText}>Hints</Text>
        <Text style={s.titleNote}>{`${hints.length} of ${total} hints heard: what the Gossip Stones said`}</Text>
      </Box>
      <List items={rows} itemSize={ROW} style={s.list} focusKey="hints" selected={sel}
        keyOf={(r, i) => ("hint" in r ? `h${r.hint.stone}` : `g${i}`)}
        onChange={(i) => { kept.hintAt = i; setAt(i); }}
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
  if (LOGIC_SET.has(item) && item !== "Item_Token_Gold") return tracked.count(item) > 0;
  try { return (held(item) ?? 0) > 0; } catch { return false; }
}
function countOf(item: string): number {
  try { return held(item) ?? 0; } catch { return 0; }
}

const DUNGEON_NAMES: Record<string, string> = Object.fromEntries(KEY_DUNGEONS.map((d) => [d, d.replace(/([a-z])([A-Z])/g, "$1 $2")]));

function ItemsTab(): UiNode {
  // (read again once a second while it shows, and when the logic moved: some sixty reads of the pouch)
  const version = useGame(() => tracked.version());
  const second = useGame(() => Math.floor(time.now() / 1000));
  const cells = ITEM_ROWS.map((row) => row.map((f) => ({ f, c: cellOf(f, hasItem, countOf) })));
  const keys = keyRows(tracked.all(), tracked.isDone);
  return (
    <Box style={s.items}>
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
            {keys.map((k) => <Text key={k.dungeon} style={s.helpText}>{`${DUNGEON_NAMES[k.dungeon] ?? k.dungeon}: ${k.small[0]}/${k.small[1]} small${k.boss[1] ? `, Boss Key ${k.boss[0] ? "found" : "not yet"}` : ""}`}</Text>)}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

function ItemCell({ f, c }: { f: Family; c: ReturnType<typeof cellOf>; at: number }): UiNode {
  // (the Bottle: what the first one holds, and how many when more than one)
  let item = c.item, name = c.name, level = c.level;
  if (f.name === "Bottle") {
    const b = bottleOf(countOf, nativeItemEligible);
    item = b.item;
    if (b.n) { name = `Bottle: ${b.contents}`; level = b.n > 1 ? `x${b.n}` : ""; }
  }
  const pic = pictureOf(item);
  return (
    <Box style={[s.cell, c.on ? null : s.cellOff]}>
      {"icon" in pic ? <Icon item={pic.icon} style={s.cellIcon} />
        : <Canvas style={s.cellIcon} onDraw={(d) => drawItem(d, pic.drawn, !c.on)} />}
      <Text style={s.cellName} maxLines={1}>{name}</Text>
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
  } else if (x.shape === "hammer") {
    d.rect({ x: 25, y: 18, w: 6, h: 34, radius: 2, fill: faint("#8a6a44") });
    d.rect({ x: 8, y: 6, w: 40, h: 16, radius: 3, fill: c, stroke: ink, lineWidth: 2 });
  } else {
    d.rect({ x: 6, y: 22, w: 44, h: 12, radius: 6, fill: faint("#00000060"), stroke: ink, lineWidth: 1.5 });
    d.rect({ x: 8, y: 24, w: 28, h: 8, radius: 4, fill: c });
  }
}

function ChecksTab(): UiNode {
  const version = useGame(() => tracked.version());
  const here = useGame(() => { try { return state().map ?? null; } catch { return null; } });
  const [show, setShow] = useState<Show>(loadShow);
  // (kept by the module too: the window made again opens where it was)
  const [zone, setZoneNow] = useState<string | null>(kept.checksZone);
  const [at, setAtNow] = useState(kept.checksAt);
  const setZone = (z: string | null): void => { kept.checksZone = z; setZoneNow(z); };
  const setAt = (a: { i: number; key: string }): void => { kept.checksAt = a; setAtNow(a); };
  const [focusIn, setFocusNow] = useState<string | null>(null);
  // (the list that took the focus last stays lit: its Blur comes with each draw; a button taking it (Reveal, Warp,
  //  Show) puts the lists out, so one ring shows at a time: the owner, 2026-12-12)
  const setFocusIn = (f: (was: string | null) => string | null): void => { const n = f(litNow); if (n !== litNow) { litNow = n; log.info(`tracker: the focus in the ${String(n)} list`); setFocusNow(n); } };
  litSet = setFocusIn;
  const [, setTick] = useState(0);
  const areas = tracked.areas();
  const link = useMemo(() => areaHere(areas, here), [areas, here]);
  const list = useMemo(() => areaOrder(areaCounts(areas, stateOf), link), [version, areas, link]);
  if (!areas.length) return <Box style={s.head}><Text style={s.muted}>{tracked.why()}</Text></Box>;
  const chosen = zone ?? link ?? list[0].name;
  const area = areas.find((a) => a.name === chosen) ?? areas[0];
  // (In logic with nothing in logic here: the area's checks all listed, the not-yet ones locked, so a check is always
  //  chosen and Go there there; the owner, 2026-12-12)
  const inRows = rowsOf(groupsOf(area, show, stateOf));
  const allShown = show === "in" && !inRows.length && area.checks.length > 0;
  const rows = allShown ? rowsOf(groupsOf(area, "all", stateOf)) : inRows;
  const atRow = rows.findIndex((r) => rowKey(r) === at.key);
  const sel = atRow >= 0 ? atRow : Math.max(0, Math.min(at.i, rows.length - 1));
  const pickRow = rows.findIndex((r, i) => i >= sel && "check" in r);
  const picked = pickRow < 0 ? null : (rows[pickRow] as { check: Check }).check;
  const all = totals(list);
  const count = list.find((z) => z.name === area.name);
  return (
    <>
      <Box style={s.head}>
        <Stat icon="check" tone={s.good} n={all.done} of={`/${all.total}`} />
        <Stat icon="star" tone={s.warn} n={all.inLogic} of="in logic" />
        <Box style={s.grow} />
        <Text style={s.helpText}>Show</Text>
        <Box style={s.seg}>
          {SHOWS.map((sh) => (
            <Pressable key={sh} focusKey={`show:${sh}`} style={[s.segItem, show === sh ? s.segOn : null]} label={`Show: ${SHOW_NAMES[sh]}`}
              onFocus={buttonsFocused} onPress={() => { setShow(sh); keepShow(sh); }}>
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
        <Zones list={list} chosen={area.name} link={link} lit={focusIn === "areas"} onFocusIn={setFocusIn} onChoose={(name) => { setZone(name); setAt({ i: 0, key: "" }); }} />
        <Divider vertical />
        <Box style={s.right}>
          <Box style={s.title}>
            <Text style={s.titleText} maxLines={1}>{area.name}</Text>
            {count ? <Text style={s.titleNote} maxLines={1}>{`${count.done} done · ${count.inLogic} in logic · ${count.total - count.done - count.inLogic} not yet`}</Text> : null}
          </Box>
          {allShown ? <Text style={s.helpText} maxLines={1}>{`None in logic here yet; showing all ${area.checks.length}`}</Text> : null}
          {rows.length ? (
            <List items={rows} itemSize={ROW} style={s.list} focusKey="checks" selected={sel} keyOf={rowKey}
              onFocus={() => setFocusIn(() => "checks")}
              onChange={(i, r) => { focusMoved(); setAt({ i, key: rowKey(r) }); }}
              render={(r, i) => <CheckRow r={r} on={i === pickRow} lit={focusIn === "checks"} />} />
          ) : <Box style={s.list}><Text style={s.muted}>{show === "in" ? "Nothing in logic here now." : "Nothing to show here with this choice."}</Text></Box>}
          {picked ? <Detail c={picked} holds={holdsWords(picked.id)} version={version} redraw={() => setTick((n) => n + 1)} /> : null}
        </Box>
      </Box>
      <HelpBar />
    </>
  );
}

/** The left column: the areas, each with its counts and bar (Link's marked, a hint's word under its name) */
function Zones({ list, chosen, link, onChoose, focusKey = "areas", lit = true, onFocusIn }: { list: AreaCount[]; chosen: string;
    link: string | null; onChoose: (name: string) => void; focusKey?: string; lit?: boolean;
    onFocusIn?: (f: (was: string | null) => string | null) => void }): UiNode {
  const hints = tracked.hints();
  return (
    <Box style={s.left}>
      <Text style={s.helpText} maxLines={1}>Area: done / in logic / all checks</Text>
      <List items={list} itemSize={ZONE_ROW} style={s.list} focusKey={focusKey}
        selected={Math.max(0, list.findIndex((x) => x.name === chosen))}
        keyOf={(x) => x.name}
        onFocus={() => onFocusIn?.(() => "areas")}
        onChange={(_i, x) => onChoose(x.name)}
        render={(x, i) => {
          const h = hintsFor(hints, x.name)[0];
          return (
            <Box style={[s.zone, i % 2 ? s.lineAlt : null, x.name === chosen ? ZONE_MARK[rowMark(true, lit)!] : null]}>
              <Box style={s.zoneTop}>
                {x.name === link ? <Box style={s.zoneMark}><Icon name="person" style={s.accent} /></Box>
                  : x.done === x.total ? <Box style={s.zoneMark}><Icon name="check" style={s.good} /></Box>
                    : <Box style={s.zoneMark} />}
                <Text style={s.zoneName} maxLines={1}>{x.name}</Text>
                {h ? <Text style={[s.zoneCount, h.kind === "barren" ? s.muted : s.accent]} maxLines={1}>{h.kind === "way" ? "hero" : h.kind === "barren" ? "foolish" : "hint"}</Text> : null}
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
        : st === "in" ? <Box style={s.state}><Text style={[s.stateGlyph, s.warn]}>{"◆"}</Text></Box>
          : <Box style={s.state}><Icon name="lock" style={s.muted} /></Box>}
      <Text style={[s.lineName, st === "done" ? s.muted : null]} maxLines={1}>{c.name}</Text>
      <Text style={[s.chip, st === "done" ? s.good : st === "in" ? s.warn : s.danger]} maxLines={1}>
        {st === "done" ? "Done" : needsText(l)}</Text>
    </Box>
  );
}

/** The check chosen, in full: its state and what it needs, its way and the hints that name its area when there are
 *  any, the item once revealed, and Warp here (cheat) with what it does (its props carry what may change, so it is
 *  drawn again when they do) */
function Detail({ c, holds, redraw }: { c: Check; holds: string; version: number; redraw: () => void }): UiNode {
  const st = stateOf(c), l = tracked.logicOf(c.id);
  const hs = hintsFor(tracked.hints(), c.area).map(hintShort);
  if (c.id !== detailId) { detailId = c.id; focusMoved(); }
  const asking = askingFor === c.id;
  return (
    <>
      <Divider style={s.detailRule} />
      <Box style={s.detail}>
        {/* (the buttons on the name's line, under the list: Right from a check reaches them, Reveal first. A Window's own
            input is the arrows, Enter, A, B and Esc: the pad's Y (Square) and the keyboard's Y never reach a mod's
            Window (Longshot's docs/modding/ui.md; host/nn_hid.c)) */}
        <Box style={s.detailTop}>
          <Text style={[s.detailName, s.detailNameGrow]} maxLines={1}>{c.name}</Text>
          <RevealButton c={c} redraw={redraw} />
          <WarpButton c={c} st={st} />
        </Box>
        <Text style={[s.helpText, st === "done" ? s.good : st === "in" ? s.warn : s.danger]} maxLines={2}>
          {st === "done" ? "Done" : st === "in" ? `In logic now${c.ages === "C" ? " (as a child)" : c.ages === "A" ? " (as an adult)" : ""}` : needsText(l)}</Text>
        {c.way ? <Text style={s.detailHow} maxLines={2}>{`Way: ${c.way}`}</Text> : null}
        {hs.length ? <Text style={s.detailHow} maxLines={2}>{`Hint: ${hs.join("; ")}`}</Text> : null}
        {asking ? <RevealAsk c={c} redraw={redraw} /> : revealed.has(c.id) ? <Text style={s.detailHow} maxLines={1}>{`Holds: ${holds}`}</Text> : null}
        <Text style={s.detailHow} maxLines={1}>{warpWords(st)}</Text>
      </Box>
    </>
  );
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
      label={`Warp here (cheat): ${c.name}${out ? " (not in logic yet)" : ""}`}
      onFocus={() => { focusMoved(); buttonsFocused(); }}
      onPress={() => {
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
  const going = goThere(c);
  if (going) closeTracker();
  return going;
}

/** The check whose Reveal is asking "are you sure" (one at a time), and the session's "don't ask again" */
let askingFor: string | null = null;
let revealNoAsk = false;
/** The chosen check's Reveal item (spoiler): asks once (or not, after "don't ask again"), then the Holds line; pressed
 *  again, hidden */
function RevealButton({ c, redraw }: { c: Check; redraw: () => void }): UiNode {
  const shown = revealed.has(c.id);
  return (
    <Pressable focusKey="reveal" style={s.segItem} label={shown ? "Hide the item" : "Reveal item (spoiler)"}
      onFocus={buttonsFocused} onPress={() => {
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
    askingFor = null;
    if (always) revealNoAsk = true;
    if (yes) { reveal(c.id, true); log.info(`tracker: ${c.name}: item revealed${always ? " (no more asking this session)" : ""}`); }
    redraw();
  };
  return (
    <Box style={s.detailTop}>
      <Text style={[s.detailHow, s.detailNameGrow]} maxLines={1}>Reveal the item? This is a spoiler for this check.</Text>
      <Pressable focusKey="reveal:yes" style={s.segItem} label="Yes, reveal it" autoFocus onPress={() => answer(true)}><Text style={s.segText}>Yes</Text></Pressable>
      <Pressable focusKey="reveal:always" style={s.segItem} label="Yes, and don't ask again this session" onPress={() => answer(true, true)}><Text style={s.segText}>Yes, don't ask again</Text></Pressable>
      <Pressable focusKey="reveal:no" style={s.segItem} label="No" onPress={() => answer(false)}><Text style={s.segText}>No</Text></Pressable>
    </Box>
  );
}

// ---- the Map tab: the area chosen as our own drawing, a mark a check where it lies, coloured by its state ----

import { dungeonLevels } from "./floors.ts";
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

/** The legend line over the map, as Willow Woods' had it: north, the shapes, then the states */
function drawLegend(d: Draw, dungeon: boolean): void {
  let x = 10;
  const y = LEGEND_H / 2;
  d.text("Map: north is up", { x, y: y - 9, size: 15, color: "$muted" });
  x += d.measure("Map: north is up", { size: 15 }).width + 18;
  const item = (draw: () => void, words: string): void => {
    draw();
    d.text(words, { x: x + 12, y: y - 9, size: 15, color: "$muted" });
    x += 12 + d.measure(words, { size: 15 }).width + 16;
  };
  for (const [mark, words] of [["chest", "chest"], ["skulltula", "Skulltula"], ["other", "other"]] as const)  // (no pot: pots not shuffled)
    item(() => { shape(d, mark, x + 3, y, 5, null, "$muted"); if (mark === "other") d.circle({ x: x + 3, y, r: PIN_R, fill: "$muted" }); }, words);
  x += 6;
  item(() => shape(d, "other", x + 3, y, 5, IN_LOGIC, null), "in logic");
  item(() => shape(d, "other", x + 3, y, 5, "#00000080", "$ink"), "not yet");
  item(() => d.circle({ x: x + 3, y, r: 3.5, fill: "$muted" }), "done");
  if (dungeon) item(() => shape(d, "other", x + 3, y, 5, null, "$border"), "another floor");
}

function MapTab(): UiNode {
  const version = useGame(() => tracked.version());
  const here = useGame(() => { try { return state().map ?? null; } catch { return null; } });
  const [zone, setZoneNow] = useState<string | null>(kept.mapZone);
  const [pick, setPickNow] = useState<string | null>(kept.mapPick);
  const setZone = (z: string | null): void => { kept.mapZone = z; setZoneNow(z); };
  const setPick = (p: string | null): void => { kept.mapPick = p; setPickNow(p); };
  const [focusIn, setFocusNow] = useState<string | null>(null);
  // (the list that took the focus last stays lit: its Blur comes with each draw; a button taking it (Reveal, Warp,
  //  Show) puts the lists out, so one ring shows at a time: the owner, 2026-12-12)
  const setFocusIn = (f: (was: string | null) => string | null): void => { const n = f(litNow); if (n !== litNow) { litNow = n; log.info(`tracker: the focus in the ${String(n)} list`); setFocusNow(n); } };
  litSet = setFocusIn;
  const [, setTick] = useState(0);
  const areas = tracked.areas();
  const link = useMemo(() => areaHere(areas, here), [areas, here]);
  const list = useMemo(() => areaOrder(areaCounts(areas, stateOf), link), [version, areas, link]);
  if (!areas.length) return <Box style={s.head}><Text style={s.muted}>{tracked.why()}</Text></Box>;
  const shot = useGame(() => shotZone);   // (tests only: the setting trackerShots' "cycle")
  const chosen = shot ?? zone ?? link ?? list[0].name;
  const area = areas.find((a) => a.name === chosen) ?? areas[0];
  const folder = folderOf(area.checks);
  // (drawn again when this area's picture changes, not when another is made in the background)
  useGame(() => (folder ? pictureState(folder) : ""));
  const pic = folder ? mapPictureOf(folder) : null;
  const why = folder ? pictureWhy(folder) : "no place";
  const dungeon = !!folder && DUNGEON_SET.has(folder);
  const levels = useGame(() => dungeon && folder ? dungeonLevels(folder, area.checks) : null);
  const [choice, setChoice] = useState<{ area: string; name: string } | null>(null);
  const level = choice?.area === area.name ? levels?.find(f => f.name === choice.name) : undefined;
  const art = level?.art;
  const shownArea = useMemo(() => level ? { name: area.name, checks: level.checks } : area, [area, level]);
  const map = useMemo(() => {
    if (!level) return mapOf(area, pic);
    const view = art ? { x: art.x, z: art.z, scale: Math.min(MAP_W / art.width, MAP_H / art.height) } : undefined;
    // The boss arena shares a floor number but can sit outside the pictured rooms.
    const off = art ? level.checks.filter(c => c.name.startsWith("Heart Container, ")) : [];
    const dots = areaMap(level.checks.filter(c => !off.includes(c)), MAP_W, MAP_H, MAP_PAD, view);
    return { ...dots, ground: art ? { native: true, colors: [], rects: [] } : null, off };
  }, [area, level, pic]);
  const offCount = map.off.length;
  const estimateHeight = dungeon && !levels?.length;
  // (the list beside the map, for the pad: the area's checks kind by kind, in logic first, as the Checks tab's All)
  const checks = groupsOf(shownArea, "all", stateOf).flatMap((g) => g.checks);
  const shotPicked = useGame(() => shotPick);   // (tests only: trackerShots' "perf")
  const at = Math.max(0, checks.findIndex((c) => c.id === (shotPicked ?? pick)));
  const picked = checks[at] ?? null;
  const zoomed = level ? null : zoomOf(area, pic, picked);
  const shown = zoomed ?? map;
  // (Link's point, when his map is the area's folder: one read a frame while the Map tab shows, to the half metre)
  const linkAt = useGame(() => {
    try {
      if (!folder || !here || here.split("_")[0] !== folder) return "";
      const p = markerPoint(marker, here, player.state()?.position);
      return p ? `${Math.round(p.x * 2) / 2} ${Math.round(p.z * 2) / 2}` : "";
    } catch { return ""; }
  });
  const count = list.find((z) => z.name === area.name);
  // (the map's canvas made again only when what it draws changed: a canvas of typed rectangles is sent whole each
  //  time it is drawn)
  const pickedId = picked?.id ?? null;
  const mapCanvas = useMemo(() => {
    const linkPos = linkAt ? linkAt.split(" ").map(Number) as [number, number] : null;
    const marks = (
      <Canvas style={s.mapCanvas} cursor="pointer"
        onDraw={(d) => drawMap(d, shown, pickedId, estimateHeight, stateOf, level ? null : linkPos, offCount)}
        onPointer={(e) => {
          if (e.kind !== "down") return;
          const i = dotAt(shown.dots, e.x, e.y);
          if (i >= 0) setPick(shown.dots[i].check.id);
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
  }, [shown, pic, pickedId, estimateHeight, linkAt, version, offCount]);
  const pickedOff = !!picked && map.off.some((c) => c.id === picked.id);
  return (
    <>
      <Box style={s.body}>
        <Zones list={list} chosen={area.name} link={link} focusKey="map:areas" lit={focusIn === "areas"} onFocusIn={setFocusIn} onChoose={(name) => { setZone(name); setChoice(null); setPick(null); }} />
        <Divider vertical />
        <Box style={s.right}>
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
                style={[s.segItem, { padding: { left: 8, right: 8, top: 4, bottom: 4 } }, selected ? s.segOn : null]} onFocus={buttonsFocused}
                onPress={() => { setChoice(f ? { area: area.name, name: f.name } : null); setPick(null); }}>
                <Text style={selected ? s.segTextOn : s.segText}>{name}</Text>
              </Pressable>;
            })}
          </Box> : <Text style={s.helpText} maxLines={1}>{pic ? `The game's map of the area, read from your game; north up${pickedOff ? `; ${picked!.name}: not on this picture` : zoomed ? "; close by the check chosen, the whole in the corner" : ""}`
            : why === "loading" ? "Map picture being made... (the checks' places meanwhile)" : dungeon ? "All checks · north up" : "Where the checks are, north up (the game has no map picture of this place)"}</Text>}
          <Box style={s.mapBody}>
            <List items={checks} itemSize={ROW} style={s.mapList} focusKey="map:checks" selected={at} keyOf={(c) => c.id}
              onFocus={() => setFocusIn(() => "checks")}
              onChange={(_i, c) => { focusMoved(); setPick(c.id); }}
              render={(c, i) => <MapRow c={c} on={i === at} alt={i % 2 === 1} lit={focusIn === "checks"} />} />
            <Box style={s.mapSide}>
              <Canvas style={s.mapLegend} onDraw={(d) => drawLegend(d, estimateHeight)} />
              {mapCanvas}
            </Box>
          </Box>
          {picked ? <Detail c={picked} holds={holdsWords(picked.id)} version={version} redraw={() => setTick((n) => n + 1)} /> : null}
        </Box>
      </Box>
      <HelpBar />
    </>
  );
}

/** A row of the Map tab's list: its state's mark and its name (the words are the detail's) */
function MapRow({ c, on, alt, lit = true }: { c: Check; on: boolean; alt: boolean; lit?: boolean }): UiNode {
  const st = stateOf(c);
  return (
    <Box style={[s.line, s.rowBox, alt ? s.lineAlt : null, on ? MARK_STYLE[rowMark(true, lit)!] : null]}>
      {st === "done" ? <Box style={s.state}><Icon name="check" style={s.good} /></Box>
        : st === "in" ? <Box style={s.state}><Text style={[s.stateGlyph, s.warn]}>{"◆"}</Text></Box>
          : <Box style={s.state}><Icon name="lock" style={s.muted} /></Box>}
      <Text style={[s.lineName, st === "done" ? s.muted : null]} maxLines={1}>{c.name}</Text>
    </Box>
  );
}

/** The bottom bar of the Checks and Map tabs */
function HelpBar(): UiNode {
  return (
    <>
    {activeNoLogic ? <Text style={s.helpText}>No Logic — Gossip Stones give no “way of the hero” hints. “In logic” is best effort. It skips small keys, some Boss Keys, the Nocturne door, the nuts scrub’s Bomb Bag and some story gift requirements.</Text> : null}
    <Box style={s.help}>
      <Box style={s.helpItem}><ButtonPrompt action="updown" /><Text style={s.helpText}>Choose a check</Text></Box>
      <Box style={s.helpItem}><ButtonPrompt action="leftright" /><Text style={s.helpText}>Areas ← · → to the buttons</Text></Box>
      <Box style={s.helpItem}><ButtonPrompt action="confirm" /><Text style={s.helpText}>Press a button</Text></Box>
      <Box style={s.helpItem}><ButtonPrompt action="back" /><Text style={s.helpText}>Close</Text></Box>
    </Box>
    </>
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

/** What the tabs had chosen, kept while the game runs: the window made again opens where it was */
const kept = { hintAt: 0, checksZone: null as string | null, checksAt: { i: 0, key: "" }, mapZone: null as string | null, mapPick: null as string | null };

// ---- opening and closing ----

let win: Mounted | null = null;
let openedAt = 0;
export const trackerOpen = (): boolean => win?.isMounted === true;
// Focus can leave the window between frames. Keep this pause through a focus remount,
// and release only our own handle, including when the UI closes without a callback.
type Point = { x: number; z: number };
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
  if (!trackerOpen()) {
    trackerPause?.release();
    trackerPause = null;
    marker.paused = null;
    rememberPause(null);
  } else if (!trackerPause) {
    const s = state();
    if (!s.loading && (s.mode === "play" || s.mode === "paused")) {
      // The player API can return null while paused. Keep the map marker where Link stopped.
      const p = player.state()?.position;
      trackerPause = pause();
      rememberPause(s);
      marker.paused = p ? { map: s.map ?? null, x: p.x, z: p.z } : null;
    }
  }
}
export function openTracker(): void {
  if (trackerOpen()) return;
  win = mount(<Tracker onClose={closeTracker} />, { open: true, focus: true });
  openedAt = frameNow;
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
/** Each frame: the tracker open but the game reading the pad again takes the input back */
export function retakeInput(): boolean {
  frameNow++;
  const fresh = padPressedNow();
  if (!fresh || !trackerOpen() || frameNow - openedAt < PAD_GRACE) return false;
  log.info("tracker: the game had the input again (a click outside it): taken back");
  win?.unmount();
  win = mount(<Tracker onClose={closeTracker} />, { open: true, focus: true });
  openedAt = frameNow;
  return true;
}
export function closeTracker(): void {
  if (win) log.info("tracker: closed");
  win?.unmount();
  win = null;
  syncPause();
}
export function toggleTracker(): void {
  if (trackerOpen()) closeTracker(); else openTracker();
}

let started = false;
/** The key and the pause menu's button (once, at the entry's start). */
let currentSeed: readonly string[] = [];
let activeNoLogic = false;
export function startTracker(summary: readonly string[] = [], noLogic = false): void {
  activeNoLogic = noLogic;
  currentSeed = summary;
  if (started) return;
  started = true;
  try {
    action(TRACKER_KEY).pressed.on(toggleTracker);
  } catch (e) {
    log.warn(`tracker: its key not bound: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    pauseMenu.addButton({ label: "Tracker" }).pressed.on(openTracker);
  } catch (e) {
    // (two buttons for every mod together: Longshot's own menu button may hold one, another mod the other)
    log.info(`tracker: no pause menu button (${e instanceof Error ? e.message : String(e)}): its key opens it`);
  }
  startGoThere();
  log.info("tracker: ready (its key, and the pause menu's Tracker button)");
  // (the Map tab's pictures made in the background: Link's area, then the ones beside it; his map looked at twice a second)
  let frames = 0;
  update.on(() => {
    if (win || trackerPause) syncPause();
    retakeInput();
    if (++frames % 30) return;
    let map: string | null = null;
    try { map = state().map ?? null; } catch { map = null; }
    if (map) backgroundFor(map.split("_")[0]);
  });
  const shots = String(settings.get("trackerShots") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (shots.length) shotsDrive(shots);
}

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
