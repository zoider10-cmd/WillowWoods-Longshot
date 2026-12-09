// The Checks page: the seed's checks by area and which are done, the mod's page in the Mods tab (stage 2's simple
// checklist; Willow Woods's Tracker tab is the later, whole one). What is done is the save's own record, so checks done
// before the mod was on count too: a chest's flag IsTreasureBoxOpen.<its hash in decimal> (host/hos_main.c, bug 70:
// the game keeps no placement flag for a chest), a shop's shelf its "still for sale" flag put out (sales.ts), anything else
// its placement flag (a heart taken). Never what a check
// gives. With Triforce Hunt, the pieces Link has: the done checks that hold one (as Willow Woods counts them,
// host/hos_main.c oot_triforce_hunt: the piece is no item the pouch keeps), on the page and on the screen at each one.

import { hasMagic, MAGIC_ITEM, MPMAX } from "./magic.ts";
import { giftDone } from "./gifts.ts";
import { skullBombsDone } from "./holders.ts";
import { flags, state, update } from "longshot/game";
import { checked, held } from "longshot/items";
import { Box, Icon, mount, notify, Scroll, Text, useEffect, useGame, useState } from "longshot/ui";
import { pad } from "longshot/input";
import log from "longshot/log";
import { now } from "longshot/time";
import { Button, Checkbox, Column, Fact, Field, Link, Note, Progress, Row, Section } from "longshot/ui/kit";
import { goThere, inFolder, startGoThere, type Place } from "./goto.ts";
import { startWin } from "./win.ts";
import { FILTERS, isJunk, junkVersion, shown, startJunk, toggleJunk } from "./junk.ts";
import { potDone } from "./pots.ts";
import { pedestalDone } from "./pedestal.ts";
import { areaHint, heardLines, hintRows, hintsVersion, hintTotal, startHints, type Hint } from "./hints.ts";
import { doorLines, doorsSays, doorsVersion, startDoors, type Door } from "./doors.ts";
import { startWarp } from "./warp.ts";
import { BOSS_GO, goToBoss, setBossRooms, startBossDoors } from "./bosses.ts";
import { startKeys } from "./keys.ts";
import { dungeonRows } from "./dungeonitems.ts";
import { BOTTLE_GOT, bottleCount } from "./holders.ts";
import { played, runStats } from "./stats.ts";
import { AreaMap, checkOfLabel, loadPictures, mapChecks, mapKey, type LinkPlace } from "./areamap.tsx";
import player from "longshot/player";
import { inLogic, LOGIC_ITEMS, STORY_TEMPLES, TEMPLE_SCENES, type Have, type Logic } from "./logic.ts";

export interface Check extends Partial<Omit<Place, "name">> {
  area: string; name: string; id: string; piece?: boolean;
  magic?: boolean;   // (a Gift of Doubled Magic is here: magic.ts counts the ones done)
  upgrade?: string;   // (Progressive items: the upgrade the seed put here, progressive.ts)
  face?: [number, number, number];   // (the check itself, where the area's map draws it: seed_to_mod.py)
  way?: string;   // (how to get to it, Willow Woods's Tracker words: seed_to_mod.py, check_ways.txt)
  hole?: [number, number, number];   // (a grotto's check: its hole in the area, where the map draws it instead)
  rule?: string; after?: string[]; key?: { dungeon: string; boss: boolean };   // (the Tracker's logic: logic.ts)
  pot?: string; potLook?: string; potActor?: string;   // (a pot of the shuffle: what it holds, the game's pot it was, its own actor: pots.ts)
  shelf?: { flag: string; item: string; price?: number };   // (a shop's shelf: its "still for sale" flag, its item and price: sales.ts)
  swap?: { own: "piece" | "container" | "sun" | "letter"; gives: string };   // (its actor gives its own item: pieces.ts)
  pedestal?: string;   // (Shuffle the Master Sword: the pedestal's item, given on the first trip through time: pedestal.ts)
  gift?: string; giftOnce?: boolean;   // (a character's gift: what it gives, and whether nothing else does: gifts.ts)
}
export interface Triforce { need: number; total: number }
export interface Area { name: string; checks: Check[] }

/** The checks by area, the areas in the seed's order (checks.txt's, by name). */
export function byArea(checks: readonly Check[]): Area[] {
  const out: Area[] = [];
  const at = new Map<string, Area>();
  for (const c of checks) {
    let a = at.get(c.area);
    if (!a) { a = { name: c.area, checks: [] }; at.set(c.area, a); out.push(a); }
    a.checks.push(c);
  }
  return out;
}

/** The flag the game sets when a chest opens: IsTreasureBoxOpen.<the chest's hash in decimal>; null for another check. */
export function chestFlag(c: Check): string | null {
  // (kept by id: worked out at each read, a BigInt and a pattern per check, it was a part of the frames' own time)
  let f = chestFlags.get(c.id);
  if (f === undefined) {
    f = /chest/i.test(c.name) ? `IsTreasureBoxOpen.${BigInt("0x" + c.id).toString()}` : null;
    chestFlags.set(c.id, f);
  }
  return f;
}
const chestFlags = new Map<string, string | null>();

/** The pieces Link has: the done checks that hold one. */
export function piecesHeld(checks: readonly Check[], isDone: (id: string) => boolean): number {
  return checks.filter((c) => c.piece && isDone(c.id)).length;
}

/** What to say when the count goes from `was` to `now` in play (null: nothing). */
export function pieceWords(was: number, now: number, t: Triforce): string | null {
  if (now <= was) return null;
  if (now >= t.need && was < t.need) return `Triforce Piece ${now} of ${t.need}: you found them all! The ending begins.`;
  return `Triforce Piece ${now} of ${t.need}`;
}

let triforce: Triforce | null = null;
let pieces = 0;
let counted = -1;      // (the count after a whole round of the list; -1: none yet since the last map change or load)
let sinceLoad = 0;     // (checks read since the last map change or load: a whole round once it reaches all.length)
let lastMap: string | null = null;
let areas: Area[] = [];
let all: Check[] = [];
const done = new Set<string>();
let version = 0;
let next = 0;
const PER_FRAME = 8;   // (a read is about 20 microseconds: all of them at once took 2 ms of a frame)
// (and fewer when they are slow: two reads of placement flags took 6.4 ms on the owner's second PC, past the 5 ms of
// CPU a mod's update may take, and Longshot stopped the mod, 2026-12-07. The frame's reads stop once this is spent)
const LOOK_MS = 1;

// (the Tracker's logic: the items the rules read, a few each frame as the checks; the temples done; each check's answer,
// worked out again only when one of them or a check's done changes)
const counts = new Map<string, number>();
let nextItem = 0;
const templesDone = new Set<string>();
const logic = new Map<string, Logic>();
let logicFor = -1;
// (where Link last stood in play, for the areas' maps: the menu stops him, and player.state() is null while it is open)
let link: LinkPlace | null = null;
let linkVersion = 0;     // (the version the answers are of)
let linkMoved = false;   // (he moved since the page last showed where he is)
let inputs = 0;        // (bumped when an item's count or a temple changes)

/** A flag's value, or null when the game has none or it can't be read now. */
function readFlag(name: string): number | null {
  try { return flags.has(name) ? flags.get(name) : null; } catch { return null; }
}

function readItems(): void {
  for (let k = 0; k < PER_FRAME; k++, nextItem = (nextItem + 1) % LOGIC_ITEMS.length) {
    const item = LOGIC_ITEMS[nextItem];
    let n = 0;
    try {
      // (the first magic is in no pouch: the meter says, as Willow Woods's oot_item_count)
      n = item === MAGIC_ITEM ? (hasMagic(flags.has(MPMAX) ? flags.get(MPMAX) : null) ? 1 : 0)
        : item === "Item_Bottle" ? bottleCount(flags.has(BOTTLE_GOT) ? flags.get(BOTTLE_GOT) : null, held)   // (bug 156)
        : held(item) ?? 0;
    } catch { n = 0; }
    if ((counts.get(item) ?? 0) !== n) { counts.set(item, n); inputs++; }
  }
  if (nextItem < PER_FRAME) {   // (once a round: the temples)
    STORY_TEMPLES.forEach((t, i) => {
      let done = false;
      try { done = flags.has(TEMPLE_SCENES[i]) && flags.get(TEMPLE_SCENES[i]) === 1; } catch { done = false; }
      if (done !== templesDone.has(t)) { if (done) templesDone.add(t); else templesDone.delete(t); inputs++; }
    });
  }
}

const have: Have = {
  count: (item) => counts.get(item) ?? 0,
  // (each dungeon's count kept until a key's check is done: counted anew over every check for each key a rule names,
  // a seed with the keys shuffled took the frame's update past the 5 ms a mod's listener may take, 2026-12-06)
  keys: (dungeon, boss) => {
    const k = `${dungeon}:${boss ? "B" : "K"}`;
    let had = keyCounts.get(k);
    if (!had) {
      let got = 0, n = 0;
      for (const c of all) if (c.key && c.key.dungeon === dungeon && c.key.boss === boss) { n++; if (done.has(c.id)) got++; }
      had = { got, all: n };
      keyCounts.set(k, had);
    }
    return had;
  },
};
const keyCounts = new Map<string, { got: number; all: number }>();

/** Each check's logic, worked out again when what it reads changed. */
// (each check's logic, worked out a few a frame after what Link has changes, not as the page is drawn: all of a seed
// of 864 checks at once, in the page's draw, took it past the 5 ms of CPU a mod's draw may take, and three such faults
// in a minute stopped the mod, 2026-12-06. The page draws again when a round is done.)
const LOGIC_PER_FRAME = 24;
const LOGIC_MS = 0.5;  // (and fewer once this is spent: the owner's second PC, an i7-8700, is about half as fast as this one)
let logicAt = 0;       // (the next check of the round under way; all.length: none)

function logicStep(): void {
  if (inputs !== logicFor) { logicFor = inputs; logicAt = 0; }
  if (logicAt >= all.length) return;
  const end = Math.min(all.length, logicAt + LOGIC_PER_FRAME);
  const t0 = now();
  for (; logicAt < end; logicAt++) {
    const c = all[logicAt];
    logic.set(c.id, inLogic(c.rule, c.after, have, templesDone));
    if (now() - t0 > LOGIC_MS) { logicAt++; break; }
  }
  if (logicAt >= all.length) version++;   // (the round done: the page drawn again with it)
}

function logicNow(): Map<string, Logic> {
  return logic;
}

/** A shop's shelf is done once its "still for sale" flag is out (sales.ts); null: not a shelf. */
export function shelfDone(c: Check, get: (flag: string) => number | null): boolean | null {
  if (!c.shelf) return null;
  return get(c.shelf.flag) === 0;
}

function isDone(c: Check): boolean {
  const shelf = shelfDone(c, (f) => { try { return flags.has(f) ? flags.get(f) : null; } catch { return null; } });
  if (shelf !== null) return shelf;
  if (c.pedestal) return pedestalDone();
  const pot = potDone(c.id);   // (a pot comes back: done by the mod's own record, pots.ts)
  if (pot !== null) return pot;
  const gift = giftDone(c.id);   // (a character's gift: no flag of the game's, the mod's own record, gifts.ts)
  if (gift) return true;
  if (skullBombsDone(c.id)) return true;   // (a Gold Skulltula's bombs taken with no bag: the mod's own record, holders.ts)
  const flag = chestFlag(c);
  if (flag !== null) {
    try { if (flags.has(flag)) return flags.get(flag) === 1; } catch { /* (no game data yet) */ }
  }
  try { return flags.placement(c.id) === true; } catch { return false; }
}

/** Whether the Checks page counts a check done now (the scenario runner's item tests); null: no such check. */
export function checkDone(id: string): boolean | null {
  const c = all.find((x) => x.id === id);
  return c ? isDone(c) : null;
}

function look(c: Check): void {
  const now = isDone(c);
  if (now === done.has(c.id)) return;
  if (now) done.add(c.id); else done.delete(c.id);
  version++;
  if (c.key) { keyCounts.clear(); inputs++; }   // (a key's check: the keys counted anew, and what is in logic with them)
}

// (a few each frame, round the list: every check read again about every 13 frames; a save loaded changes them all)
function step(): void {
  const st = state();
  const map = st.map;
  const p = player.state()?.position;
  if (p && map) {
    // (a new place only when he moved a unit or changed map: the page is not drawn again for less)
    if (!link || link.map !== map || Math.abs(link.x - p.x) + Math.abs(link.z - p.z) + Math.abs(link.y - p.y) > 1 || link.age !== st.age) {
      link = { map, x: p.x, y: p.y, z: p.z, age: st.age ?? null };
      linkMoved = true;
    }
  } else if (linkMoved) {
    // (the page drawn again for where Link is only once he stands still for it: the menu open (player.state() null).
    // Drawn again at each unit he walked, the whole page took up to 2.5 ms of a frame while he walked, the menu shut,
    // and the owner's second PC (an i7-8700) is about half as fast, 2026-12-07)
    linkMoved = false;
    linkVersion++;
  }
  if (map !== lastMap) { lastMap = map; counted = -1; sinceLoad = 0; }   // (a load: its count is no news)
  const t0 = now();
  for (let k = 0; k < PER_FRAME && all.length > 0; k++) {
    look(all[next]);
    next = (next + 1) % all.length;
    sinceLoad++;
    if (now() - t0 > LOOK_MS) break;
  }
  readItems();
  logicStep();   // (what is in logic, a few checks a frame: the page draws again when its round is done)
  if (!triforce) return;
  pieces = piecesHeld(all, (id) => done.has(id));
  if (counted < 0) {
    // (a whole round read since the load: what Link has then is where the news starts)
    if (sinceLoad >= all.length) counted = pieces;
    return;
  }
  const words = pieceWords(counted, pieces, triforce);
  const won = counted < triforce.need && pieces >= triforce.need;
  counted = pieces;
  if (words) {
    log.info(`triforce: ${words}`);
    try { notify(words, { key: "willow-woods:triforce", seconds: 9 }); } catch { /* (no HUD now) */ }
  }
  // (only a piece found in play: a won save loaded again plays nothing, as in Willow Woods)
  if (won) startWin();
}

// (what it shows comes in its props: a part whose props did not change is not drawn again, seen 2026-12-06: the total
// went to 4 while Kokiri Forest's rows stayed at 0)
/** The areas the player has open on the page (this session). */
const openAreas = new Set<string>();
const ROWS_HEIGHT = 330;   // (an open area's rows, under its map: about five, scrolling)
const ROW_HEIGHT = 67;   // (a row and the room between rows, as the Mods tab draws them at 1440 lines: a Scroll's height is its style's, not its rows')

function AreaSection({ area, marks, words, hint, filter, junkMode, redraw, here, age }:
    { area: Area; marks: string; words: string; hint: string; filter: number; junkMode: boolean; redraw: () => void;
      here: LinkPlace | null; age: string | null }) {
  const n = [...marks].filter((m) => m === "1").length;
  const now = [...marks].filter((m) => m === "L").length;
  const why = words.split("|");
  const says = `${hint ? hint + ", " : ""}${n} / ${area.checks.length}${now ? `, ${now} in logic` : ""}`;
  // (the row the player is on, by its place among the rows shown: the rows' own Scroll keeps it in view, under the map)
  const [at, setAt] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);   // (its check, for the map's large mark)
  // (an area's rows are built only while the player has it open: a Section shut still had its rows made at every
  // redraw, and a seed of 864 checks took the page past the 5 ms of CPU a mod's draw may take: three such faults in a
  // minute and Longshot stopped the mod, 2026-12-06. So the open ones are the page's own to know: a shut area is one
  // row that opens it, an open one its section with a row that shuts it.)
  // (its row is the same Link in the same place shut and open: a Section with a row of its own in its place moved the
  // focus off it, and the menu went to its top with it, the owner, 2026-12-07)
  const open = openAreas.has(area.name);
  const row = <Link key="area" label={area.name} value={says} focusKey={`area:${area.name}`}
    help={open ? "Shuts this area's checks." : "Opens this area's checks."}
    onPress={() => { if (open) openAreas.delete(area.name); else openAreas.add(area.name); redraw(); }} />;
  if (!open) return <Column>{row}</Column>;
  const labels: string[] = [];
  const rows = area.checks.map((c, i) => {
    if (!shown(marks[i], filter)) return null;
    const value = MARK_WORDS[marks[i]] ?? "-";
    const help = [why[i], c.way?.replace(/\.$/, "")].filter(Boolean).join(". ") || undefined;
    const label = `${i + 1}. ${c.name}`;
    labels.push(label);
    if (junkMode)
      return <Link key={c.id} label={label} value={value} focusKey={`check:${c.id}`}
        help={marks[i] === "J" ? "Junk: press to count it again." : "Press to mark it junk: left out of the checks in logic."}
        onPress={() => { toggleJunk(c.id); redraw(); }} />;
    // (a check the seed gives a place for is a row that takes Link there; one with none only says it)
    return c.folder && c.ages && c.at
      ? <Link key={c.id} label={label} value={value} focusKey={`check:${c.id}`}
          help={`${help ? help + ". " : ""}Takes Link to this check: to its map first when he is elsewhere (close the menu to go). Square (Y): mark it junk.`}
          onPress={() => goThere({ name: c.name, folder: c.folder!, ages: c.ages!, at: c.at!, face: c.face })} />
      : <Fact key={c.id} label={label} value={value} />;
  }).filter((r) => r !== null);
  const { folder, elsewhere } = mapChecks(area.checks, here, age);
  return (
    <Column>
      {row}
      {/* (the map first and the rows under it in a Scroll of their own, so the map stays in view whichever row the player
          is on: under the rows, it was out of sight but for the last ones, the owner, 2026-12-07) */}
      <AreaMap checks={area.checks} marks={marks} link={here} age={age} focus={focus} />
      <Box onHelp={(h: { label: string }) => {
        const i = labels.indexOf(h.label), id = checkOfLabel(area.checks, h.label);
        if (i >= 0) setAt((was) => (was === i ? was : i));
        setFocus((was) => (was === id ? was : id));
        focusedCheck = id;
      }} />
      <Scroll style={{ size: { width: "100%", height: Math.min(ROWS_HEIGHT, rows.length * ROW_HEIGHT) }, margin: { top: 8 } }} selected={Math.min(at, Math.max(rows.length - 1, 0))}>
        <Column>{rows}</Column>
      </Scroll>
      {folder ? <Note tone="muted" small>{mapKey(!!here && inFolder(here.map, folder), elsewhere)}</Note> : null}
    </Column>
  );
}

// (the Doors and bosses tables: the dungeon's name at the start, where it leads at the end, every other row shaded, as
// Willow Woods's panel; not Fact, whose label's narrow column broke the dungeons' names in two, 2026-12-06)
function doorRows(rows: { key: string; label: string; value: string | null }[], from: string, to: string) {
  if (rows.length === 0) return null;
  return (
    <Column>
      {/* (each table's heading in the accent's colour, a line under it and room above: "make them stand out more so it's
          obvious it's 2 different sections", the owner, 2026-12-06) */}
      <Box style={{ flexDirection: "row", padding: { left: 14, right: 14, top: 18, bottom: 4 } }}>
        <Text style={{ flexGrow: 1, color: "$accent" }}>{from}</Text>
        <Text style={{ color: "$accent" }}>{to}</Text>
      </Box>
      <Box style={{ size: { height: 2 }, margin: { left: 14, right: 14, bottom: 4 }, background: "$accent" }} />
      {rows.map((r, i) => (
        <Box key={r.key} style={{ flexDirection: "row", gap: 12, padding: { left: 14, right: 14, top: 3, bottom: 3 },
                                  borderRadius: "$radius.small", ...(i % 2 ? { background: "$surfaceSunken" } : {}) }}>
          <Text style={{ flexGrow: 1, flexShrink: 1, minSize: { width: 0 } }} maxLines={1}>{r.label}</Text>
          <Text style={{ textWrapMode: "noWrap", color: r.value === null ? "$muted" : r.value === "itself" || r.value === "its own boss" ? "$ink" : "$inkBright" }}>
            {r.value ?? "not found yet"}</Text>
        </Box>
      ))}
    </Column>
  );
}

// (an area a hint heard names: first in its row, as Willow Woods's area rows say it)
const HINT_WORDS: Record<number, string> = { 1: "Foolish", 2: "Hinted" };

// (a check's mark: done, in logic, held but the story holds it back, out of logic or not known)
const MARK_WORDS: Record<string, string> = { "1": "Done", L: "In logic", A: "After temples", J: "Junk", "0": "-" };

/** An area's marks, one character a check in its order ("1" done, "L" in logic, "A" held but waiting for temples, "0"
 *  else; "J" junk, not done), and what each not done says (its logic's words, apart by "|"). */
export function areaMarks(area: Area, isDone: (id: string) => boolean, logicOf: (id: string) => Logic | undefined,
                          junk: (id: string) => boolean = () => false): { marks: string; words: string } {
  let marks = "";
  const words: string[] = [];
  for (const c of area.checks) {
    const l = logicOf(c.id);
    marks += isDone(c.id) ? "1" : junk(c.id) ? "J" : l?.state === "in" ? "L" : l?.state === "after" ? "A" : "0";
    words.push(isDone(c.id) || !l ? "" : l.words);
  }
  return { marks, words: words.join("|") };
}

// (the Show row and the junk switch: this session's, the page's own. A change of them is the page's state (useState): the
// page is drawn again for it, the mouse's click too; a module variable alone was seen only when the game's side changed,
// the keys' focus moving with it, 2026-12-06)
let filter = 0;
let junkMode = false;
// (the check row the player is on, for Square: Willow Woods's Tracker marked junk with Y on a row, Square on the owner's
// PS5 controller; the owner 2026-12-08: "mark items as junk with the same button". Null on any other row, and when the
// page is not drawn)
let focusedCheck: string | null = null;

/** Square's (the pad's Y's) press: true at the frame it goes down, given the frame before. */
export function squareDown(now: boolean, before: boolean): boolean {
  return now && !before;
}

// (each area's marks kept until a check is done, the logic's round ends or a junk mark changes: version and junkVersion)
const marksKept = new Map<string, { key: string; m: { marks: string; words: string } }>();

function marksOf(a: Area, l: Map<string, Logic>): { marks: string; words: string } {
  const key = `${version}:${junkVersion()}`;
  const kept = marksKept.get(a.name);
  if (kept && kept.key === key) return kept.m;
  const m = areaMarks(a, (id) => done.has(id), (id) => l.get(id), isJunk);
  marksKept.set(a.name, { key, m });
  return m;
}

function Checks() {
  // (the run's stats by the minute: a redraw each second would cost a big seed's page its frame time)
  const run = runStats();
  useGame(() => version * 1000003 + junkVersion() * 1009 + hintsVersion() * 31 + doorsVersion() + linkVersion * 7919
    + Math.floor(runStats().seconds / 60) * 104729 + runStats().deaths * 7 + (runStats().finished ? 3 : 0));
  const [, setTick] = useState(0);
  const redraw = () => setTick((n) => n + 1);
  // (Square on a check's row marks it junk, or counts it again, whatever the Mark junk switch: read while the page is drawn)
  const square = useGame(() => { try { return pad.state().buttons.y; } catch { return false; } });
  const [squareWas, setSquareWas] = useState(false);
  useEffect(() => {
    if (squareDown(square, squareWas) && focusedCheck) {
      toggleJunk(focusedCheck);
      log.info(`checks: ${focusedCheck} ${isJunk(focusedCheck) ? "marked junk" : "counted again"} (Square)`);
      redraw();
    }
    if (square !== squareWas) setSquareWas(square);
  }, [square]);
  useEffect(() => () => { focusedCheck = null; }, []);
  const total = areas.reduce((n, a) => n + a.checks.length, 0);
  const l = logicNow();
  const lines = heardLines(), hintsAll = hintTotal();
  const now = all.filter((c) => !done.has(c.id) && !isJunk(c.id) && l.get(c.id)?.state === "in").length;
  if (total === 0)
    return <Note tone="muted">This seed lists no checks (data/seed.json has none).</Note>;
  // (no Page of its own: in the Mods tab it is a part of the mod's page, which scrolls)
  return (
    <Column>
      <Section title="The whole game" collapsible={false} hints={[{ action: "confirm", label: "Go there" }]} value={`${done.size} / ${total}`}>
        <Fact label="Checks done" value={`${done.size} of ${total}`} />
        <Progress value={done.size} max={total} />
        <Fact label="In logic now" value={`${now}`} />
        <Fact label="This run" value={`${played(Math.floor(run.seconds / 60) * 60)} played, ${run.deaths} ${run.deaths === 1 ? "death" : "deaths"}${run.finished ? `, Ganon beaten at ${played(run.finished)}` : ""}`} />
        {triforce ? <Fact label="Triforce Pieces" value={`${pieces} of ${triforce.need}${triforce.total > triforce.need ? ` (${triforce.total} in the seed)` : ""}`} /> : null}
        {triforce && pieces >= triforce.need ? <Note>Every piece needed is found: the seed is won.</Note> : null}
        {/* (three buttons, not a Choice: its dropdown took no click of the mouse in play, 2026-12-06, the keys' Left and
            Right did; the fake game's pick did, so it is not seen there) */}
        <Fact label="Show" value={FILTERS[filter]} />
        <Field>
          <Row style={{ gap: 8 }}>
            {FILTERS.map((name, i) => (
              // (the chosen one by a check mark, not the "primary" fill: its text was hard to read under the pad's
              // focus, 2026-12-06)
              <Button key={name} focusKey={`show:${i}`} label={`Show: ${name}`} variant="secondary"
                help="Which checks the areas list: every one, those not done (junk left out), or those Link can get now."
                style={{ flexGrow: 1 }} onPress={() => { filter = i; redraw(); }}>
                <Row style={{ gap: 6, alignItems: "center" }}>
                  {i === filter ? <Icon name="check" /> : null}
                  <Text>{name}</Text>
                </Row>
              </Button>
            ))}
          </Row>
        </Field>
        <Checkbox label="Mark junk" value={junkMode} focusKey="junk-mode"
          help="On: pressing a check marks it junk (or counts it again) instead of going there. Junk is kept with the save."
          onChange={(v) => { junkMode = v; redraw(); }} />
      </Section>
      {hintsAll > 0 ? (
        <Section title="Gossip Stones" id="hints" shut value={`${lines.length} of ${hintsAll} heard`}>
          {lines.length === 0 ? <Note tone="muted">Talk to a Gossip Stone and what it says is kept here.</Note> : null}
          {lines.map((l, i) => (
            <Box key={`hint:${i}`} style={{ flexDirection: "column", padding: { left: 14, right: 14, top: 4, bottom: 4 } }}>
              {hintRows(l).map((row, k) => <Text key={k} style={{ textWrapMode: "noWrap" }}>{row}</Text>)}
            </Box>
          ))}
        </Section>
      ) : null}
      {/* (the owner, 2026-12-08: "need to add the keys and dungeons items you have to the menu": src/dungeonitems.ts) */}
      <Section title="Dungeon items" id="dungeon-items" shut>
        <Note tone="muted" small>Small keys held now (keys found of the seed's), and the Boss Key, Map and Compass held.</Note>
        {doorRows(dungeonRows(readFlag, (d) => have.keys(d, false)).map((r) => ({ key: r.key, label: r.label, value: r.any ? r.value : null })), "Dungeon", "Held")}
      </Section>
      <Section title="Bosses" id="bosses" shut value={`${BOSS_GO.length}`}>
        <Note tone="muted" small>Takes Link to the boss's room: he drops in and the fight starts (Barinade and Ganondorf: outside their door).</Note>
        {BOSS_GO.map((b) => (
          <Link key={b.boss} label={b.boss} focusKey={`boss:${b.folder}`}
            help="Takes Link to this boss: to its dungeon first when he is elsewhere (close the menu to go)."
            onPress={() => goToBoss(b)} />
        ))}
      </Section>
      {doorsSays() !== null ? (
        <Section title="Doors and bosses" id="doors" shut value={doorsSays()!}>
          <Note tone="muted" small>Each shows once Link has been through it.</Note>
          {doorRows(doorLines().filter((d) => !d.boss), "The door of", "leads to")}
          {doorRows(doorLines().filter((d) => d.boss), "The boss room of", "has the boss of")}
        </Section>
      ) : null}
      {areas.map((a) => {
        const m = marksOf(a, l);
        // (a shorter list leaves out an area with nothing in it)
        if (filter > 0 && ![...m.marks].some((k) => shown(k, filter))) return null;
        return <AreaSection key={a.name} area={a} marks={m.marks} words={m.words}
          hint={HINT_WORDS[areaHint(a.name, lines)] ?? ""} filter={filter} junkMode={junkMode} redraw={redraw}
          here={link && a.checks.some((c) => c.folder && inFolder(link!.map, c.folder)) ? link : null} age={link?.age ?? null} />;
      })}
    </Column>
  );
}

/** Shows the page for these checks (once, when the seed's file is read). */
export function startChecklist(checks: readonly Check[], hunt: Triforce | null = null, hints: readonly Hint[] = [],
                               doors: readonly Door[] = [], bosses: readonly Door[] = [], bossFlag: string | null = null,
                               keyrings: Readonly<Record<string, number>> = {}): void {
  triforce = hunt;
  areas = byArea(checks);
  all = areas.flatMap((a) => a.checks);
  update.on(step);
  startGoThere();
  startJunk();
  startHints(hints);
  startDoors(doors, bosses);
  startWarp(doors, bosses);
  setBossRooms(bosses, bossFlag);
  startBossDoors();
  startKeys(all, (c) => isDone(c as Check), keyrings);
  loadPictures().then((n) => { if (n) version++; });   // (the page drawn again with them)
  checked.on((e) => { for (const c of all) if (c.id === e.id) look(c); });
}

/** The Checks page put in the Mods tab: its first drawing is the most of a frame the mod takes (2.3 ms here, about
 *  twice that on the owner's i7-8700), so main.ts does it on a frame of its own, after startChecklist. */
export function mountChecklist(): void {
  mount(<Checks />, { surface: "settings" });
}
