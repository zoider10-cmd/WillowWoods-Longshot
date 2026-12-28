// A Gold Skulltula that holds arrows or bombs drops the seed's blue rupee instead while Link has no bag for them (bagless.ts):
// a reward by its place, as the first Deku Stick's (firststick.ts). Longshot's rewards name an enemy's drop too; READ in its
// source, not seen in the game for a Skulltula: were the rule not heard, the arrows' pick-up falls, and is paid as the
// rupee all the same (pickswap.ts). It is read as the map is loaded, so the rules are there from the mod's start.

import { held } from "longshot/items";
import log from "longshot/log";
import { noBagFor } from "./ammo.ts";
import { addReward, seedLoaded, seedUpdate } from "./seedplay.ts";

const EVERY = 10;   // (frames between two looks at the bags)
let started = false;
/** `skulls`: [the Skulltula's id, the game name of its blue rupee's pick-up, its ammunition]. Once a session. */
export function startBlueSkulls(skulls: readonly (readonly [string, string, string])[]): void {
  if (started || !skulls.length) return;
  started = true;
  const rules = new Map<string, { remove(): boolean }>();
  let frame = 0, failed = 0;
  const have = (item: string): number | null => { try { return held(item); } catch { return null; } };
  const sync = (): void => {
    let changed = 0;
    for (const [id, give, ammo] of skulls) {
      const want = noBagFor(ammo, have), rule = rules.get(id);
      if (want === !!rule) continue;
      if (rule) {
        try { rule.remove(); } catch { /* (gone with the mod) */ }
        rules.delete(id); changed++; continue;
      }
      try { rules.set(id, addReward({ where: { location: id }, give: { item: give } })); changed++; }
      catch (e) { if (failed++ < 3) log.warn(`blue rupees: ${id}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (changed) log.info(`blue rupees: ${rules.size} of ${skulls.length} Gold Skulltulas give one in place of what Link has no bag for`);
  };
  sync();
  seedLoaded.on(sync);
  seedUpdate.on(() => { if (++frame % EVERY === 0) sync(); });
}
