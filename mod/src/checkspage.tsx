// The Checks page and the spoiler (plan step 7), in this mod's page of the Mods tab: the seed's checks by area, each
// done or not and in or out of logic, and the spoiler behind a question. Made from the small text files the worker's
// makeSeed writes for the seed (checks.ts readChecks: the willow-woods mod's seed_to_mod.py read_seed, the same
// fields), kept with the profile (storage.profile, PAGE_KEY) when the seed is made; a seed in force with none kept (made
// before this page) is made again in a worker of its own, the same seed for the same number and settings.
//
// What the owner sees is the willow-woods mod's Checks page (its src/checklist.tsx): the whole game's count, the checks
// in logic now, the Show row, an area per row that opens its checks, each check "Done", "In logic", "After temples" or
// "-", its help the logic's words and the Ocarina Atlas's way. The areas' maps and Go there are the tracker's (tracker.tsx,
// goto.ts). Not here yet: junk marks, the
// hints, doors, bosses and dungeon items (their settings are cut off in this mod).
//
// What is done is the save's own record (never what a check gives): a chest's flag IsTreasureBoxOpen.<its hash in
// decimal>, a shelf's "still for sale" flag put out, a gift its item given near it (the mod's record with the save
// slot), anything else its placement flag.

import { flags, state, update } from "longshot/game";
import { heardNow, startHeard } from "./heard.ts";
import { checked, checksReset, granted, held } from "longshot/items";
import { LAKE_SPOT, LAKE_TAKEN } from "./lake.ts";
import { profile, save } from "longshot/storage";
import { renderer } from "longshot/gfx";
import { Box, Icon, mount, notify, Text, useGame, useMemo, useState } from "longshot/ui";
import { Button, Column, Fact, Field, Link, Note, Progress, Row, Section } from "longshot/ui/kit";
import player from "longshot/player";
import time from "longshot/time";
import log from "longshot/log";
import { workerFile } from "./maker.ts";
import { nativeItemEligible } from "longshot/items";
import { bottleState, LETTER } from "./bottles.ts";
export { BOTTLE_BY_SAVE, bottleBySave } from "./bottles.ts";
import { ask, seedJob } from "./seedjobs.ts";
import { sendWorld } from "./worldstore.ts";
import { watchShelves } from "./shopsales.ts";
import { pedestalDone } from "./pedestal.ts";
import { byArea, chestFlag, giftFor, giftNotice, givesItem, holdsOf, isGift, readChecks, readHints, spoilerBlocks, spoilerParts, type Area, type Check, type Hint, type PageFiles } from "./checks.ts";
import { inLogic, LOGIC_ITEMS, STORY_TEMPLES, TEMPLE_SCENES, TOKEN_ITEM, type Have, type Logic } from "./rules.ts";

/** storage.profile's key: { seed, st, fp, files } of the seed made last (one kept: a new seed takes its place). */
export const PAGE_KEY = "page";
const GIFTS_KEY = "gifts";   // (storage.save: the gifts done in this slot)

export interface Kept { seed: number; st: string; fp: string; files: Record<string, string | null> }

/** Whether a kept page is the seed's: its number, settings and data the same. */
export function keptFits(v: unknown, seed: number, st: string, fp: string): v is Kept {
  if (!v || typeof v !== "object") return false;
  const k = v as Partial<Kept>;
  return k.seed === seed && k.st === st && k.fp === fp && !!k.files && typeof k.files === "object";
}

/** Keeps the page's files of a seed just made (main.ts make()): read at the next start, when it is in force. */
export function keepPage(seed: number, st: string, fp: string, files: Record<string, string | null> | undefined): void {
  if (!files) return;
  try {
    profile.set(PAGE_KEY, { seed, st, fp, files });
    log.info(`checks: the page of seed ${seed} kept (${Object.values(files).reduce((n, t) => n + (t?.length ?? 0), 0)} bytes)`);
  } catch (e) {
    log.warn(`checks: the page of seed ${seed} not kept: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---- the page's state ----

let areas: Area[] = [];
let all: Check[] = [];
let gifts: Check[] = [];
let spoiler: string[] = [];
let holds = new Map<string, string>();   // (what each check holds: the tracker's "Holds", shown only when asked)
let hints: Hint[] = [];
let heardHints: Hint[] | null = null;   // (the hints heard, worked out again when a stone is heard or a save loaded)
let why = "No seed is in force yet: the page shows its checks once a seed is made and the game restarted.";
const done = new Set<string>();
const giftsDone = new Set<string>();
let version = 0;
const areaVersion = new Map<string, number>();
const bumpArea = (area: string): void => { areaVersion.set(area, (areaVersion.get(area) ?? 0) + 1); };

// (the willow-woods page's pacing: a few reads a frame, each frame's reads stopped once their time is spent)
const PER_FRAME = 8;
const LOOK_MS = 1;
const LOGIC_PER_FRAME = 16;   // (24 until 2026-12-12: the Still needs parts cost more a check, and 24 went over 4 ms on the first pass)
const LOGIC_MS = 0.5;
let next = 0;
let nextItem = 0;
const counts = new Map<string, number>();
const templesDone = new Set<string>();
let nocturnePlayed: boolean | null = null;
const logic = new Map<string, Logic>();
let inputs = 0, logicFor = -1, logicAt = 0;
const logicMoved = new Set<string>();
let tokenSteps: number[] = [];

const MAGIC_ITEM = "Item_MagicMeter", MPMAX = "PlayerStatus.MPMax";

function readFlag(name: string): number | null {
  try { return flags.has(name) ? flags.get(name) : null; } catch { return null; }
}

/** The rules' "T<n>" thresholds, highest first. */
export function tokenThresholds(rules: readonly (string | undefined)[]): number[] {
  const at = new Set<number>();
  for (const r of rules) if (r) for (const m of r.matchAll(/(?:^|[,/])T(\d+)(?=$|[,/])/g)) at.add(Number(m[1]));
  return [...at].sort((a, b) => b - a);
}

/** An item's count as the rules can tell it: 1 or 0, the tokens the highest threshold reached. */
export function logicCount(item: string, n: number, steps: readonly number[]): number {
  if (item !== TOKEN_ITEM) return n > 0 ? 1 : 0;
  for (const t of steps) if (n >= t) return t;
  return 0;
}

let letterDelivered = false;
let lastBottles: ReturnType<typeof bottleState> | undefined;
function readItems(): void {
  for (let k = 0; k < PER_FRAME; k++, nextItem = (nextItem + 1) % LOGIC_ITEMS.length) {
    const item = LOGIC_ITEMS[nextItem];
    if (item === LETTER) continue; // sampled with the bottle in the same frame
    let n = 0;
    try {
      if (item === "Item_Bottle") {
        const b = bottleState(readFlag, held, nativeItemEligible, lastBottles);
        lastBottles = b;
        if ((counts.get(LETTER) ?? 0) !== Number(b.letter) || letterDelivered !== b.delivered) {
          counts.set(LETTER, Number(b.letter));
          letterDelivered = b.delivered;
          inputs++;
        }
        n = Number(b.usable);
      } else if (item === "Item_Bottle_Milk") {
        // The full-progression rule tracks the pickup even after drinking it.
        n = readFlag("IsGet.Item_Bottle_Milk") ?? 0;
      } else n = item === MAGIC_ITEM ? ((readFlag(MPMAX) ?? 0) >= 240 ? 1 : 0) : held(item) ?? 0;
    } catch { n = 0; }
    n = logicCount(item, n, tokenSteps);
    if ((counts.get(item) ?? 0) !== n) { counts.set(item, n); inputs++; }
  }
  if (nextItem < PER_FRAME) {
    STORY_TEMPLES.forEach((t, i) => {
      const flag = readFlag(TEMPLE_SCENES[i]);
      const is = flag === 1;
      if (t === "ShadowTemple") {
        const scene = readFlag("HavePlayedEvent.Dm_MelodyGet_Shadow");
        const played = flag === null || scene === null ? null : scene === 1;
        if (nocturnePlayed !== played) { nocturnePlayed = played; inputs++; }
      }
      if (is !== templesDone.has(t)) { if (is) templesDone.add(t); else templesDone.delete(t); inputs++; }
    });
  }
}

const keyCounts = new Map<string, { got: number; all: number }>();
const have: Have = {
  // Handing over the letter opens access permanently, but removes it from Items.
  count: (item) => item === LETTER && letterDelivered ? 1 : counts.get(item) ?? 0,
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

function logicStep(): void {
  if (inputs !== logicFor) { logicFor = inputs; logicAt = 0; }
  if (logicAt >= all.length) return;
  const end = Math.min(all.length, logicAt + LOGIC_PER_FRAME);
  const t0 = time.now();
  for (; logicAt < end; logicAt++) {
    const c = all[logicAt];
    const was = logic.get(c.id), l = inLogic(c.rule, c.after, have, templesDone, c.folder, c.id, nocturnePlayed);
    logic.set(c.id, l);
    if (!was || was.state !== l.state || was.words !== l.words) logicMoved.add(c.area);
    if (time.now() - t0 > LOGIC_MS) { logicAt++; break; }
  }
  if (logicAt >= all.length && logicMoved.size > 0) {
    for (const a of logicMoved) bumpArea(a);
    logicMoved.clear();
    version++;
  }
}

/** Whether the save has a check done (never what it gives). */
export function isDone(c: Check): boolean {
  if (c.id === LAKE_SPOT && readFlag(LAKE_TAKEN) === 1) return true;
  if (c.pedestal) return pedestalDone();   // (Shuffle the Master Sword: the save's record of the first trip's item, pedestal.ts)
  if (c.shelf) return readFlag(c.shelf.flag) === 0;
  if (isGift(c) && c.gift) return giftsDone.has(c.id);
  const flag = chestFlag(c);
  if (flag !== null) { const v = readFlag(flag); if (v !== null) return v === 1; }
  try { return flags.placement(c.id) === true; } catch { return false; }
}

function look(c: Check): void {
  const now = isDone(c);
  if (now === done.has(c.id)) return;
  if (now) done.add(c.id); else done.delete(c.id);
  version++;
  bumpArea(c.area);
  if (c.key) { keyCounts.clear(); inputs++; }
}

function step(): void {
  if (!all.length) return;
  const t0 = time.now();
  for (let k = 0; k < PER_FRAME; k++) {
    look(all[next]);
    next = (next + 1) % all.length;
    if (time.now() - t0 > LOOK_MS) break;
  }
  readItems();
  logicStep();
}

// (Longshot #3612's events, in rt-main-46a4285de: a check the placement watch sees is looked at in its frame, not when
//  the paced sweep comes round to it; a new baseline (a save loaded) starts the sweep again from the first. The watch is
//  on already for `granted`, so it costs nothing more. flagsChanged is not used: it reads every listed flag every
//  frame, more than the sweep's eight. The sweep stays for the checks a flag of their own tells.)
let byId: Map<string, Check> | null = null;
function onChecked(e: { id: string; resets: boolean }): void {
  if (!all.length || e.resets) return;
  if (!byId || byId.size === 0) byId = new Map(all.map((c) => [c.id, c]));
  const c = byId.get(e.id);
  if (c) look(c);
}

// Content bool flags persist across slot changes. Restore lesson completion
// only from the save being loaded and notify again on each actual gift.
let syncLessons: ((done: ReadonlySet<string>) => void) | undefined;
export function trackLessons(sync: (done: ReadonlySet<string>) => void): void {
  syncLessons = sync;
  sync(giftsDone);
}

function loadGifts(): void {
  lastBottles = undefined;
  letterDelivered = false;
  counts.delete(LETTER);
  counts.delete("Item_Bottle");
  inputs++;
  giftsDone.clear();
  try {
    const v = save.get(GIFTS_KEY);
    if (Array.isArray(v)) for (const id of v) if (typeof id === "string") giftsDone.add(id);
  } catch (e) { log.warn(`checks: the slot's gifts could not be read: ${e}`); }
  // (a save that got a giftOnce gift's item before the record)
  for (const g of gifts) if (g.giftOnce && !giftsDone.has(g.id) && readFlag(`IsGet.${g.gift}`) === 1) giftsDone.add(g.id);
  syncLessons?.(giftsDone);
  version++;
}

// (how the game gives a gift's item: anything but a pick-up, a sale or an item's own use)
const NOT_GIFT = new Set(["pickedUp", "bought", "sold", "used", "putBack", "borrowed", "broke"]);

/** Whether a grant may be a character's gift: the game's own (a mod's grant is none: the willow-woods mod's gifts.ts
 *  takes only e.mod === null), not picked up, bought or the like. */
export function mayBeGift(e: { mod: string | null; reason: string }): boolean {
  return e.mod === null && !NOT_GIFT.has(e.reason);
}

/** A grant: a gift ticked when it is one, and the notice naming its item shown (its text, else null). Exported for the
 *  fake test: the fake game makes no grant of the game's own. */
export function onGranted(e: { item: string; count: number; mod: string | null; reason: string }): string | null {
  if (!gifts.length || e.mod !== null) return null;
  // (a line when a gift not done gives this item and the grant is not taken for it: what the game reports for a gift's
  //  rupees or Piece of Heart, seen in the game, verified-way2-checks.md 3)
  const open = gifts.some((g) => givesItem(g, e.item) && !giftsDone.has(g.id));
  if (!mayBeGift(e)) { if (open) log.info(`checks: ${e.item} x${e.count} ${e.reason}: not taken for a gift`); return null; }
  let map: string | null = null, age: string | null = null;
  try { const current = state(); map = current.map; age = current.age ?? null; } catch { map = null; }
  let moatEvent = false;
  if (open && map === "HyruleField_Child" && e.reason === "event") {
    try { moatEvent = flags.enumValue("Step_DoorOfTime") === "Step04"; }
    catch { /* Without story evidence keep the normal proximity check. */ }
  }
  const position = player.state()?.position ?? null;
  const g = giftFor(gifts, giftsDone, e.item, map, position, 60, age, moatEvent);
  if (!g) {
    if (open) log.info(`checks: ${e.item} x${e.count} given (${e.reason}) in ${map}: no gift of it near Link at ${JSON.stringify(position)}`);
    return null;
  }
  giftsDone.add(g.id);
  syncLessons?.(giftsDone);
  try { save.set(GIFTS_KEY, [...giftsDone]); } catch (e2) { log.warn(`checks: the gifts' record not kept: ${e2}`); }
  log.info(`checks: ${g.name}: done (${e.item} given, ${e.reason})`);
  // A hook may take responsibility for its own notice once delivery settles.
  let deferred = false;
  for (const f of giftTicks) { try { if (f(g.id) === true) deferred = true; } catch (e3) { log.warn(`checks: ${e3}`); } }
  if (deferred) return null;
  // (the game's window names its own prize: the seed's item named on screen)
  let st: { rupees: number | null; maxRupees: number | null } | null = null;
  try { st = player.state(); } catch { st = null; }
  const text = giftNotice(e.item, st?.rupees ?? null, st?.maxRupees ?? null);
  try { notify(text, { key: "gift", seconds: 8 }); } catch (e3) { log.warn(`checks: the gift's notice not shown: ${e3}`); }
  log.info(`checks: notice "${text}"`);
  return text;
}

/** Run every hook. Returning true suppresses the original item's generic notice. */
export const giftTicks: ((id: string) => true | null | void)[] = [];

/** The page's checks and spoiler from the seed's files. */
export function setFiles(files: PageFiles): void {
  all = readChecks(files);
  watchShelves(all);   // (stage D: a shelf bought stays bought, shopsales.ts)
  byId = null;
  areas = byArea(all);
  gifts = all.filter((c) => isGift(c) && !!c.gift);
  spoiler = spoilerBlocks(files["spoiler.txt"]);
  spoilerPart = 0;
  holds = holdsOf(files);
  hints = readHints(files["rando_hints.txt"]);
  heardHints = null;
  startHeard(files["rando_hints.txt"], () => { heardHints = null; version++; });
  tokenSteps = tokenThresholds(all.map((c) => c.rule));
  done.clear(); logic.clear(); keyCounts.clear(); areaVersion.clear();
  next = 0; inputs++;
  loadGifts();
  version++;
  log.info(`checks: ${all.length} checks in ${areas.length} areas (${gifts.length} gifts), spoiler ${spoiler.length} blocks, ${hints.length} hints`);
}

/** What the tracker window reads of the page's state (tracker.tsx): the same checks, marks and logic, never a copy.
 *  `version` moves whenever a check's done mark or the logic of one moved. */
export const tracked = {
  version: (): number => version,
  areas: (): readonly Area[] => areas,
  all: (): readonly Check[] => all,
  why: (): string => why,
  isDone: (id: string): boolean => done.has(id),
  logicOf: (id: string): Logic | undefined => logic.get(id),
  /** What a check holds (the spoiler): ask only when the player asked to see it */
  holds: (id: string): string | null => holds.get(id) ?? null,
  /** The hints a Gossip Stone heard says (heard.ts): only those show */
  hints: (): readonly Hint[] => (heardHints ??= heardNow(hints)),
  /** Every hint of the seed, heard or not (their count) */
  allHints: (): readonly Hint[] => hints,
  /** How many of an item the logic counts Link has (its LOGIC_ITEMS, read a few a frame) */
  count: (item: string): number => counts.get(item) ?? 0,
};

// ---- the page ----

const FILTERS = ["All", "Not done", "In logic"] as const;
const MARK_WORDS: Record<string, string> = { "1": "Done", L: "In logic", A: "After temples", "0": "-" };
export function shown(mark: string, filter: number): boolean {
  if (filter === 1) return mark !== "1";
  if (filter === 2) return mark === "L";
  return true;
}

/** An area's marks, one a check ("1" done, "L" in logic, "A" held but waiting for temples, "0" else), and the words of
 *  each not done (apart by "|"). */
export function areaMarks(area: Area, isDoneId: (id: string) => boolean, logicOf: (id: string) => Logic | undefined): { marks: string; words: string } {
  let marks = "";
  const words: string[] = [];
  for (const c of area.checks) {
    const l = logicOf(c.id);
    marks += isDoneId(c.id) ? "1" : l?.state === "in" ? "L" : l?.state === "after" ? "A" : "0";
    words.push(isDoneId(c.id) || !l ? "" : l.words);
  }
  return { marks, words: words.join("|") };
}

const marksKept = new Map<string, { key: number; m: { marks: string; words: string } }>();
function marksOf(a: Area): { marks: string; words: string } {
  const key = areaVersion.get(a.name) ?? 0;
  const kept = marksKept.get(a.name);
  if (kept && kept.key === key) return kept.m;
  const m = areaMarks(a, (id) => done.has(id), (id) => logic.get(id));
  marksKept.set(a.name, { key, m });
  return m;
}

const openAreas = new Set<string>();
let filter = 0;
let spoilerShown = false;
let spoilerPart = 0;
let draws = 0;
/** The page's draws (the tests: none while the menu is shut). */
export function checksDraws(): number { return draws; }

function AreaSection({ area, marks, words, filter, open, redraw }:
    { area: Area; marks: string; words: string; filter: number; open: boolean; redraw: () => void }) {
  const n = [...marks].filter((m) => m === "1").length;
  const now = [...marks].filter((m) => m === "L").length;
  const says = `${n} / ${area.checks.length}${now ? `, ${now} in logic` : ""}`;
  const row = <Link key="area" label={area.name} value={says} focusKey={`area:${area.name}`}
    help={open ? "Shuts this area's checks." : "Opens this area's checks."}
    onPress={() => { if (open) openAreas.delete(area.name); else openAreas.add(area.name); redraw(); }} />;
  if (!open) return <Column>{row}</Column>;
  const why = words.split("|");
  const rows = area.checks.map((c, i) => {
    if (!shown(marks[i], filter)) return null;
    const help = [why[i], c.way?.replace(/\.$/, "")].filter(Boolean).join(". ") || undefined;
    return <Link key={c.id} label={`${i + 1}. ${c.name}`} value={MARK_WORDS[marks[i]] ?? "-"} focusKey={`check:${c.id}`} help={help} />;
  }).filter((r) => r !== null);
  return <Column>{row}{rows}</Column>;
}

function SpoilerSection({ shownNow, redraw }: { shownNow: boolean; redraw: () => void }) {
  return (
    <Section title="Spoiler" id="spoiler" shut value={spoiler.length ? "" : "none"}>
      <Note tone="muted" small>The spoiler says where every item of this seed is.</Note>
      {spoiler.length ? (
        <Field>
          <Button focusKey="spoiler" label={shownNow ? "Hide the spoiler" : "Show the spoiler"} variant="secondary"
            help={shownNow ? "Hides the spoiler again." : "Shows where every item of this seed is."}
            onPress={() => { spoilerShown = !spoilerShown; redraw(); }}>
            <Text>{shownNow ? "Hide the spoiler" : "Show the spoiler"}</Text>
          </Button>
        </Field>
      ) : <Note tone="muted">This seed has no spoiler kept.</Note>}
      {shownNow ? <SpoilerPart redraw={redraw} /> : null}
    </Section>
  );
}

/** The spoiler shown a part at a time (checks.ts spoilerParts: the page's height has a limit), with buttons to move. */
function SpoilerPart({ redraw }: { redraw: () => void }) {
  const parts = spoilerParts(spoiler);
  const k = Math.min(spoilerPart, parts.length - 1);
  const [from, to] = parts[k];
  return (
    <Column>
      {parts.length > 1 ? (
        <Field>
          <Row style={{ gap: 8 }}>
            <Button focusKey="spoiler:prev" label="Previous part" variant="secondary" disabled={k === 0}
              help="Shows the spoiler's part before this one." onPress={() => { spoilerPart = Math.max(0, k - 1); redraw(); }}>
              <Text>Previous part</Text>
            </Button>
            <Button focusKey="spoiler:next" label="Next part" variant="secondary" disabled={k === parts.length - 1}
              help="Shows the spoiler's next part." onPress={() => { spoilerPart = Math.min(parts.length - 1, k + 1); redraw(); }}>
              <Text>Next part</Text>
            </Button>
          </Row>
        </Field>
      ) : null}
      {parts.length > 1 ? <Fact label="Part" value={`${k + 1} of ${parts.length}`} /> : null}
      {spoiler.slice(from, to).map((b, i) => (
        <Box key={`sp:${from + i}`} style={{ padding: { left: 14, right: 14, top: 4, bottom: 4 } }}>
          <Text style={{ textWrapMode: "noWrap" }}>{b}</Text>
        </Box>
      ))}
    </Column>
  );
}

/** Where the tracker window is: its own key, not this page. */
let seedInfo = "";
function TrackerNote() {
  return <Note tone="muted">{seedInfo}Open the tracker with F6 or the pause menu.</Note>;
}

function menuOpen(): boolean {
  try { return renderer().menuOpen; } catch { return true; }
}
let shownKey = 0;

function Checks() {
  draws++;
  useGame(() => { if (menuOpen()) shownKey = version; return shownKey; });
  const [, setTick] = useState(0);
  const redraw = useMemo(() => () => setTick((n) => n + 1), []);
  const total = all.length;
  if (total === 0) return <Column><TrackerNote /><Note tone="muted">{why}</Note><SpoilerSection shownNow={spoilerShown} redraw={redraw} /></Column>;
  const nowIn = all.filter((c) => !done.has(c.id) && logic.get(c.id)?.state === "in").length;
  return (
    <Column>
      <TrackerNote />
      <Section title="The whole game" collapsible={false} value={`${done.size} / ${total}`}>
        <Fact label="Checks done" value={`${done.size} of ${total}`} />
        <Progress value={done.size} max={total} />
        <Fact label="In logic now" value={`${nowIn}`} />
        <Fact label="Show" value={FILTERS[filter]} />
        <Field>
          <Row style={{ gap: 8 }}>
            {FILTERS.map((name, i) => (
              <Button key={name} focusKey={`show:${i}`} label={`Show: ${name}`} variant="secondary"
                help="Which checks the areas list: every one, those not done, or those Link can get now."
                style={{ flexGrow: 1 }} onPress={() => { filter = i; redraw(); }}>
                <Row style={{ gap: 6, alignItems: "center" }}>
                  {i === filter ? <Icon name="check" /> : null}
                  <Text>{name}</Text>
                </Row>
              </Button>
            ))}
          </Row>
        </Field>
      </Section>
      <SpoilerSection shownNow={spoilerShown} redraw={redraw} />
      {areas.map((a) => {
        const m = marksOf(a);
        if (filter > 0 && ![...m.marks].some((k) => shown(k, filter))) return null;
        return <AreaSection key={a.name} area={a} marks={m.marks} words={m.words} filter={filter} open={openAreas.has(a.name)} redraw={redraw} />;
      })}
    </Column>
  );
}

// ---- the seed's files: kept, or made again ----

export interface Remake {
  seed: number; settings: Readonly<Record<string, number | string>>; gifts: readonly { key: string; item: string }[];
  /** the placement the seed was made at (its plan's: maker.ts OLD_PLACEMENT when left out of it) */
  placement: number;
  failTries?: Record<number, number>; budgetMs?: number;   // (tests only: worker.ts's)
}

/** The worker calls the last remake() took (tests: a slow seed's goes over several). */
export let remakeCalls = 0;

/** The page's files made again by makeSeed in a worker of the page's own (the same seed for the same number and
 *  settings): for a seed made before the page was kept. */
export async function remake(req: Remake): Promise<Record<string, string | null>> {
  // (a seed job, seedjobs.ts: after the entry's make or any other job, its worker stopped once the page is made)
  return seedJob(workerFile(req.placement), async (w) => {   // (a placement not made here: refused, not made at another)
    await sendWorld(w);   // (C1: the world kept by the entry, the player's own game's; none kept: said, the page not made)
    let resume: unknown;
    for (let calls = 1; calls <= 40; calls++) {
      const r = await ask(w, { ...req, standIn: false, chests: [], ...(resume ? { resume } : {}) });
      if (r.error) throw new Error(String(r.error));
      if (r.slow) { resume = r.slow; continue; }
      if (!r.page) throw new Error("the worker gave no page");
      log.info(`checks: the seed's page made in ${calls} worker call${calls === 1 ? "" : "s"}`);
      remakeCalls = calls;
      return r.page as Record<string, string | null>;
    }
    throw new Error("not made after 40 calls");
  });
}

let started = false;

/**
 * Starts the page (once, at the entry's start). `seed`: the seed in force (null: none, the page says why); `st`/`fp`
 * its settings' stamp and data; `remakeWith`: when its kept page is missing and it can be made again (its settings
 * are this mod's), the worker's request.
 */
export function startChecks(seed: number | null, st: string, fp: string, words: string | null, remakeWith: Remake | null, summary: readonly string[] = []): void {
  seedInfo = summary.length ? summary[0] + "   ·   " + summary[summary.length - 1] + "\n" : "";
  if (!started) {
    started = true;
    update.on(step);
    granted.on(onGranted);
    checked.on(onChecked);
    checksReset.on(() => { next = 0; byId = null; });
    save.loaded.on(() => { if (all.length) loadGifts(); });
    mount(<Checks />, { surface: "settings" });
  }
  if (words) { why = words; version++; }
  if (seed === null) return;
  let kept: unknown = null;
  try { kept = profile.get(PAGE_KEY); } catch (e) { log.warn(`checks: storage not read: ${e}`); }
  // (a page kept before the tracker has no hints file: made again when it can be, else shown without hints)
  const old = keptFits(kept, seed, st, fp) ? kept.files : null;
  if (old && ("rando_hints.txt" in old || !remakeWith)) {
    // Count raw rows before the tracker parser runs. The game test cannot read profile storage.
    const rows = (old["checks.txt"] ?? "").split(/\r?\n/).filter(r => r.trim() && !r.startsWith("#"));
    const areas = new Set(rows.map(r => r.split("|", 1)[0]));
    log.info(`checks: matched stored page for seed ${seed} ${st} with ${rows.length} checks in ${areas.size} areas`);
    setFiles(old);
    return;
  }
  if (!remakeWith) {
    why = "This seed's checks were not kept (it was made by another version of the mod's settings).";
    version++;
    return;
  }
  why = "Making this seed's check list...";
  version++;
  const t0 = time.now();
  remake(remakeWith).then((files) => {
    keepPage(seed, st, fp, files);
    setFiles(files);
    log.info(`checks: the page of seed ${seed} made again in ${(time.now() - t0).toFixed(0)} ms`);
  }, (e) => {
    const err = e instanceof Error ? e.message : String(e);
    if (old) {
      // (a page kept before the tracker: shown as it was kept, only without the stones' hints)
      log.warn(`checks: the page of seed ${seed} not made again (${err}): the kept page shown, without hints`);
      setFiles(old);
      return;
    }
    why = `This seed's checks could not be made: ${err}`;
    version++;
    log.warn(`checks: ${why}`);
  });
}
