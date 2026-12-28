// Pot shuffle at play (src/pots.ts): each pot's drop given by a reward by place, its break owed, its take paid once.
//   - With the mod's start (main.ts), before any map is loaded, one rules.rewards rule a pot: its pick-up (one a kind of
//     item, by game name), its field drop, or the green rupee once the pot is done in this save. A rule is read when the pot is made: a change applies from the next
//     map load (a pot already there keeps what it was made with; a done pot that comes back gives the green rupee, one
//     of the game's four stick pots its stick: no rule of ours, or firststick.ts's while no stick bag is held).
//   - `checked` for a pot (resets: true: pots come back): a field drop's pot is done at once (its supply or rupee falls);
//     a pick-up's pot is owed, and the take of a pick-up of its kind (pickswap.ts) pays it: its item granted with the
//     pot's own key (pots.ts potKey), the pot done.
//   - The save slot keeps the pots done (pots.ts POTS_DONE); another slot's record is read at its load, and the rules
//     follow it.

import { checked, granted, held } from "longshot/items";
import { rewards } from "longshot/rules";
import { state, update } from "longshot/game";
import { save } from "longshot/storage";
import { saveOfAnotherSeed } from "./saveguard.ts";
import { putSave, saveLoaded } from "./saveseed.ts";
import { has } from "longshot";
import log from "longshot/log";
import { noBagFor } from "./ammo.ts";
import { bagAmmo } from "./bagless.ts";
import { MOD_ID } from "./fixed.ts";
import { POTS_DONE, PotGrants, PotOwed, potOfKey, potRewards, potsByName, potsDoneText, readPotsDone, type PotPlan } from "./pots.ts";
import { addReward, seedChecked, seedGranted, seedUpdate, seedUpdateAsleepToo } from "./seedplay.ts";

/** What the pick-ups' swap (pickswap.ts) asks of the pots. */
export interface PotPay {
  /** the seed's item of pick-up `k` */
  item(k: number): string | undefined;
  /** the pot a take of pick-up `k` pays (pots.ts PotOwed.take), or null: every pot of its kind done */
  take(k: number): string | null;
  /** a take of pot `id` the save had not paid yet, taken up again at its load: its pay is this load's (bug 959) */
  took(id: string): void;
  /** the pot's item given (or known): the pot done, its rule the green rupee from the next map load */
  paid(id: string): void;
  /** the rules the game refused asked for again */
  again(): void;
}

let done = new Set<string>();
let active: { seed: string } | null = null;

const SONG = "Item_Melody_";
const SETTLED = 30;   // (frames of play on end after which the bag is the save's: Longshot itself waits as many after a load)
/** Whether `item` is a song Link knows already. */
function songKnown(item: string | undefined): boolean {
  try { return !!item?.startsWith(SONG) && (held(item) ?? 0) > 0; } catch { return false; }
}

/** Whether the save played has pot `id` done (the tracker's tick: checkspage.tsx). False with no pots in play. */
export function potDone(id: string): boolean { return !!active && done.has(id); }

/** Called with a pot's id as it is done (the Checks page's look, checkspage.tsx). */
export const potTicks: ((id: string) => void)[] = [];

/** Starts the pots of a plan; null when it has none (Pot shuffle Off: nothing is listened to, no rule added). */
export function startPots(plan: { I: readonly string[]; pt?: PotPlan }, seed: string): PotPay | null {
  const named = potsByName(plan);
  if (!named.pots.length) return null;
  active = { seed };
  const late = has("content.item.lateName");
  const owed = new PotOwed(named.pots, (id) => done.has(id));
  const rules = new Map<string, { give: string; rule: { remove(): void } | null }>();
  const load = (): void => {
    let raw: unknown = null;
    // (the record names the seed's number alone: a save of this number with other settings is told by its mark. saveguard.ts)
    try { raw = saveOfAnotherSeed() ? null : save.get(POTS_DONE); } catch { raw = null; }
    done = readPotsDone(raw, seed);
  };
  const keep = (): void => {
    if (saveOfAnotherSeed()) return;   // (another seed's record is left as it is)
    try { putSave(POTS_DONE, potsDoneText(seed, done)); } catch (e) { log.warn(`pots: the done pots not kept: ${e}`); }
  };
  // (the ammunition the seed's pots drop that Link has no bag for now: a blue rupee in its place, bagless.ts. A pot takes its
  //  drop as its map is loaded, so a bag got in the area counts from the next one)
  const ammos = [...new Set(named.pots.flatMap((p) => (p.drop && bagAmmo(p.drop)) || []))];
  let noBag = new Set<string>();
  const bags = (): boolean => {
    const now = new Set(ammos.filter((a) => { try { return noBagFor(a, held); } catch { return false; } }));
    if (now.size === noBag.size && [...now].every((a) => noBag.has(a))) return false;
    noBag = now;
    return true;
  };
  let failed = 0;
  const sync = (): void => {
    let changed = 0;
    for (const [id, give] of potRewards(plan, done, late, (a) => noBag.has(a))) {
      const had = rules.get(id);
      if (give === null) {   // (a stick pot done: the game's own drop again, or firststick.ts's stick)
        if (!had) continue;
        try { had.rule?.remove(); } catch { /* (gone with the mod) */ }
        rules.delete(id);
        changed++;
        continue;
      }
      if (had?.rule && had.give === give) continue;
      let rule: { remove(): void } | null = null;
      try { rule = addReward({ where: { location: id }, give: { item: give } }); changed++; }
      catch (e) { if (failed++ < 3) log.warn(`pots: ${id} -> ${give}: ${e instanceof Error ? e.message : String(e)}`); }
      // (a later reward for the same place wins: the old one taken away after the new is in)
      try { had?.rule?.remove(); } catch { /* (gone with the mod) */ }
      rules.set(id, { give, rule });
    }
    if (changed) log.info(`pots: ${changed} rules (${done.size} of ${named.pots.length} pots done in this save)`);
  };
  const finish = (id: string, why: string): void => {
    if (done.has(id)) return;
    done.add(id);
    keep();
    sync();
    log.info(`pots: ${id} done (${why})`);
    for (const f of potTicks) { try { f(id); } catch (e) { log.warn(`pots: ${e}`); } }
  };
  // Songs' pots broken, not ticked yet: a load tells of breaks again before the bag is the save's own (seen in a log), so what
  // Link knows is asked only after some frames of play on end, and never of a save loaded since.
  const songs = new Set<string>();
  let settled = 0;
  load();
  bags();
  owed.newMap();
  sync();
  if (ammos.length) {
    let frame = 0;
    seedUpdate.on(() => { if (++frame % 10 === 0 && bags()) sync(); });
  }
  const grants = new PotGrants();
  saveLoaded.on((e?: { playthroughId?: string }) => {
    load();
    songs.clear(); settled = 0;
    bags();
    owed.newMap();
    sync();
    // (items given for this save while it was being loaded: its own record read first, then these)
    for (const id of grants.loaded(e?.playthroughId)) finish(id, "its item given, for this save");
  });
  seedChecked.on((e: { id: string }) => {
    const id = e.id.includes("/") ? e.id.slice(e.id.lastIndexOf("/") + 1) : e.id;   // (the id alone, as progressive.ts)
    const k = owed.pickOf(id);
    if (k === undefined) return;
    if (k === null) { finish(id, "its drop fell"); return; }
    // (bug 1072: a song Link knows already. The game adds nothing for its pick-up and tells of no take, so the pot stayed open
    //  for good. He has what it holds: done, as a chest with it is; a take told after all pays no pot)
    if (owed.broke(id)) {
      log.info(`pots: ${id} broken: pick-up ${k} owed`);
      if (named.pickups[k]?.item.startsWith(SONG)) { songs.add(id); settled = 0; }
    } else log.info(`pots: ${id} broken again: its item was given, a take after it pays no pot`);
  });
  seedUpdate.on(() => {
    if (!songs.size) return;
    const s = state();
    settled = s.mode === "play" && !s.loading ? settled + 1 : 0;
    if (settled < SETTLED) return;
    for (const id of songs) if (songKnown(named.pickups[owed.pickOf(id) ?? -1]?.item)) finish(id, "Link knows its song already");
    songs.clear();
  });
  // (bug 601: a death, or an older save, takes the done pots back to the last save, and Longshot then gives again what
  //  it had given since. The item given again: its pot done again too, not open with its item already Link's)
  seedGranted.on((e) => {
    const id = e.mod === MOD_ID ? potOfKey(seed, e.key) : null;
    if (id === null || owed.pickOf(id) === undefined) return;
    if (grants.seen(id, e)) finish(id, "its item given");
    else log.info(`pots: ${id}: its item given, not in the save played (${e.pendingPlaythroughId ? "kept for the save being loaded" : "another playthrough's"})`);
  });
  let map: string | null = null;
  seedUpdateAsleepToo.on(() => {
    let now: string | null = null;
    try { now = state().map; } catch { now = null; }
    if (now !== map) { map = now; owed.newMap(); }
  });
  return {
    item: (k) => named.pickups[k]?.item,
    take: (k) => { const id = owed.take(k); if (id !== null) grants.took(id); return id; },
    took: (id) => grants.took(id),
    again: sync,
    paid: (id) => {
      if (grants.mayPay(id)) finish(id, "its item given");
      else log.info(`pots: ${id}: its pay arrived after another save was loaded, not marked here`);
    },
  };
}
