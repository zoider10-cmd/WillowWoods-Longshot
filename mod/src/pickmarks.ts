// A death can restore an older map while Longshot replays unsaved rewards.
// Track confirmed grants separately from picksPaid, which also covers requests and old saves.
// These marks only inform readers. They never pay a reward or write a game placement.
import log from "longshot/log";
import { MOD_ID } from "./fixed.ts";
import { lookKey } from "./lookswap.ts";
import { PotGrants } from "./pots.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import { seedGranted, seedLoaded } from "./seedplay.ts";

const RECORD = "pickupReceipts";
let received = new Set<string>();
export const pickupReceived = (id: string): boolean => received.has(id);

export function trackReceipts(seed: string, spiders: Iterable<string>, pieces: Iterable<string>): void {
  const ids = new Map<string, string>();
  for (const id of spiders) ids.set(`skull:${seed}:${id}`, id);
  for (const id of pieces) ids.set(lookKey(seed, id), id);
  const allowed = new Set(ids.values());
  const pending = new PotGrants();
  function remember(id: string) {
    if (received.has(id)) return;
    received.add(id);
    try { keepRecord(RECORD, [...received]); }
    catch (e) { log.warn(`pick-ups: cannot store receipts: ${e}`); }
  }
  seedLoaded.on(e => {
    received = new Set();
    try {
      const saved = recordOf(RECORD);
      if (Array.isArray(saved)) for (const id of saved) if (allowed.has(id)) received.add(id);
    } catch (e) { log.warn(`pick-ups: cannot read receipts: ${e}`); }
    for (const id of pending.loaded(e.playthroughId)) remember(id);
  });
  seedGranted.on(e => {
    if (e.mod !== MOD_ID || e.reason !== "script" || !e.key) return;
    const id = ids.get(e.key);
    if (id && pending.seen(id, e)) remember(id);
  });
}
