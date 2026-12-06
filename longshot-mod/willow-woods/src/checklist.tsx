// The Checks page: the seed's checks by area and which are done, the mod's page in the Mods tab (stage 2's simple
// checklist; Willow Woods's Tracker tab is the later, whole one). What is done is the save's own record, so checks done
// before the mod was on count too: a chest's flag IsTreasureBoxOpen.<its hash in decimal> (host/hos_main.c, bug 70:
// the game keeps no placement flag for a chest), anything else its placement flag (a heart taken). Never what a check
// gives. With Triforce Hunt, the pieces Link has: the done checks that hold one (as Willow Woods counts them,
// host/hos_main.c oot_triforce_hunt: the piece is no item the pouch keeps), on the page and on the screen at each one.

import { flags, state, update } from "longshot/game";
import { checked } from "longshot/items";
import { mount, notify, useGame } from "longshot/ui";
import log from "longshot/log";
import { Column, Fact, Link, Note, Progress, Section } from "longshot/ui/kit";
import { goThere, startGoThere, type Place } from "./goto.ts";
import { startWin } from "./win.ts";

export interface Check extends Partial<Omit<Place, "name">> { area: string; name: string; id: string; piece?: boolean }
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
  return /chest/i.test(c.name) ? `IsTreasureBoxOpen.${BigInt("0x" + c.id).toString()}` : null;
}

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
let roundAt = 0;
let lastMap: string | null = null;
let areas: Area[] = [];
let all: Check[] = [];
const done = new Set<string>();
let version = 0;
let next = 0;
const PER_FRAME = 8;   // (a read is about 20 microseconds: all of them at once took 2 ms of a frame)

function isDone(c: Check): boolean {
  const flag = chestFlag(c);
  if (flag !== null) {
    try { if (flags.has(flag)) return flags.get(flag) === 1; } catch { /* (no game data yet) */ }
  }
  try { return flags.placement(c.id) === true; } catch { return false; }
}

function look(c: Check): void {
  const now = isDone(c);
  if (now === done.has(c.id)) return;
  if (now) done.add(c.id); else done.delete(c.id);
  version++;
}

// (a few each frame, round the list: every check read again about every 13 frames; a save loaded changes them all)
function step(): void {
  const map = state().map;
  if (map !== lastMap) { lastMap = map; counted = -1; roundAt = next; }   // (a load: its count is no news)
  for (let k = 0; k < PER_FRAME && all.length > 0; k++, next = (next + 1) % all.length) look(all[next]);
  if (!triforce) return;
  pieces = piecesHeld(all, (id) => done.has(id));
  if (counted < 0) {
    // (a whole round read since the load: what Link has then is where the news starts)
    if ((next - roundAt + all.length) % all.length < PER_FRAME) counted = pieces;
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
function AreaSection({ area, marks }: { area: Area; marks: string }) {
  const n = [...marks].filter((m) => m === "1").length;
  return (
    <Section title={area.name} id={`area:${area.name}`} shut value={`${n} / ${area.checks.length}`}>
      {area.checks.map((c, i) => {
        const value = marks[i] === "1" ? "Done" : "-";
        // (a check the seed gives a place for is a row that takes Link there; one with none only says it)
        return c.folder && c.ages && c.at
          ? <Link key={c.id} label={c.name} value={value} focusKey={`check:${c.id}`}
              help="Takes Link to this check: to its map first when he is elsewhere (close the menu to go)."
              onPress={() => goThere({ name: c.name, folder: c.folder!, ages: c.ages!, at: c.at! })} />
          : <Fact key={c.id} label={c.name} value={value} />;
      })}
    </Section>
  );
}

/** An area's checks done, one character each ("1" done, "0" not), in its order. */
export function marksOf(area: Area, isDone: (id: string) => boolean): string {
  return area.checks.map((c) => (isDone(c.id) ? "1" : "0")).join("");
}

function Checks() {
  useGame(() => version);
  const total = areas.reduce((n, a) => n + a.checks.length, 0);
  if (total === 0)
    return <Note tone="muted">This seed lists no checks (data/seed.json has none).</Note>;
  // (no Page of its own: in the Mods tab it is a part of the mod's page, which scrolls)
  return (
    <Column>
      <Section title="The whole game" collapsible={false} hints={[{ action: "confirm", label: "Go there" }]} value={`${done.size} / ${total}`}>
        <Fact label="Checks done" value={`${done.size} of ${total}`} />
        <Progress value={done.size} max={total} />
        {triforce ? <Fact label="Triforce Pieces" value={`${pieces} of ${triforce.need}${triforce.total > triforce.need ? ` (${triforce.total} in the seed)` : ""}`} /> : null}
        {triforce && pieces >= triforce.need ? <Note>Every piece needed is found: the seed is won.</Note> : null}
      </Section>
      {areas.map((a) => <AreaSection key={a.name} area={a} marks={marksOf(a, (id) => done.has(id))} />)}
    </Column>
  );
}

/** Shows the page for these checks (once, when the seed's file is read). */
export function startChecklist(checks: readonly Check[], hunt: Triforce | null = null): void {
  triforce = hunt;
  areas = byArea(checks);
  all = areas.flatMap((a) => a.checks);
  update.on(step);
  startGoThere();
  checked.on((e) => { for (const c of all) if (c.id === e.id) look(c); });
  mount(<Checks />, { surface: "settings" });
}
