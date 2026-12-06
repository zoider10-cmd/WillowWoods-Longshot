// The Checks page: the seed's checks by area and which are done, the mod's page in the Mods tab (stage 2's simple
// checklist; Willow Woods's Tracker tab is the later, whole one). What is done is the save's own record (game.flags'
// placement: a chest opened, a heart taken), so checks done before the mod was on count too. Never what a check gives.

import { flags, update } from "longshot/game";
import { checked } from "longshot/items";
import { mount, useGame } from "longshot/ui";
import { Fact, Note, Page, PageBody, Progress, Section } from "longshot/ui/kit";

export interface Check { area: string; name: string; id: string }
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

let areas: Area[] = [];
let done = new Set<string>();
let version = 0;

// (read again every half second and at each check: about a hundred reads of one entry each)
function refresh(): void {
  const now = new Set<string>();
  for (const a of areas)
    for (const c of a.checks)
      if (flags.placement(c.id) === true) now.add(c.id);
  if (now.size !== done.size || [...now].some((id) => !done.has(id))) { done = now; version++; }
}

function AreaSection({ area }: { area: Area }) {
  const n = area.checks.filter((c) => done.has(c.id)).length;
  return (
    <Section title={area.name} id={`area:${area.name}`} shut value={`${n} / ${area.checks.length}`}>
      {area.checks.map((c) => <Fact key={c.id} label={c.name} value={done.has(c.id) ? "Done" : "-"} />)}
    </Section>
  );
}

function Checks() {
  useGame(() => version);
  const total = areas.reduce((n, a) => n + a.checks.length, 0);
  if (total === 0)
    return <Page><PageBody><Note tone="muted">This seed lists no checks (data/seed.json has none).</Note></PageBody></Page>;
  return (
    <Page>
      <PageBody page="checks">
        <Section title="The whole game" collapsible={false} value={`${done.size} / ${total}`}>
          <Fact label="Checks done" value={`${done.size} of ${total}`} />
          <Progress value={done.size} max={total} />
        </Section>
        {areas.map((a) => <AreaSection key={a.name} area={a} />)}
      </PageBody>
    </Page>
  );
}

/** Shows the page for these checks (once, when the seed's file is read). */
export function startChecklist(checks: readonly Check[]): void {
  areas = byArea(checks);
  refresh();
  let frames = 0;
  update.on(() => { if (++frames % 30 === 0) refresh(); });
  checked.on(() => refresh());
  mount(<Checks />, { surface: "settings" });
}
