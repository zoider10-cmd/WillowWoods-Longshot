// Willow Woods on Longshot: the randomizer's script part (stage 2 of share/design-longshot-mod.md in Willow Woods).
// The seed's game files are a mod of their own (its romfs, as tools/rando/rando_seed.py writes it); this script does what
// Willow Woods's own build did in its host code, through Longshot's mod API (by the MagicBeanDev team and Longshot's
// contributors, GPL-3.0-or-later):
// - the seed's starting items, given once to a save that lacks them (host/hos_main.c oot_start_items);
// - the flags a setting keeps set in a save made before it (Open Door of Time: oot_time_door).
// The R item wheel's fix (bug 57) is no script: exefs/ holds it as a code patch (tools/make_wheel_patch.py).
// What the seed asks for is data/seed.json, written by tools/seed_to_mod.py from the seed's folder.

import { update, state, flags } from "longshot/game";
import { grant, held } from "longshot/items";
import { json } from "longshot/files";
import log from "longshot/log";

export interface StartItem { item: string; ammo?: string; count?: number }
export interface Seed { seed: string; startItems: StartItem[]; flags: Record<string, number> }

let seed: Seed | null = null;
const asked = new Set<string>();    // (this session's grants, so a frame doesn't ask twice before the item arrives)
let flagsDone = false;              // (set again at each load: a save loaded may lack them)
let lastMap: string | null = null;
const missing = new Set<string>();   // (flags this game lacks, said once)

// An item counts as held when Link has it, or a bigger one of its family (as oot_start_held).
export function holds(name: string, have: (n: string) => number | null): boolean | null {
  const own = have(name);
  if (own === null) return null;
  if (own > 0) return true;
  if (name === "Item_Hookshot") return (have("Item_Longshot") ?? 0) > 0;
  if (name === "Item_Ocarina_Fairy") return (have("Item_Ocarina_Time") ?? 0) > 0;
  if (name.endsWith("_Small")) {
    const stem = name.slice(0, -"_Small".length);
    return (have(stem + "_Medium") ?? 0) > 0 || (have(stem + "_Large") ?? 0) > 0;
  }
  return false;
}

function giveStartItems(s: Seed): void {
  for (const it of s.startItems) {
    const key = `start:${s.seed}:${it.item}`;
    if (asked.has(key)) continue;
    const has = holds(it.item, held);
    if (has === null) return;          // (the pouch can't be read yet: next frame)
    asked.add(key);
    if (has) continue;
    log.info(`starting item ${it.item}`);
    void grant(it.item, { key });
    if (it.ammo && it.count && it.count > 0)
      void grant(it.ammo, { count: Math.min(it.count, 999), key: `${key}:ammo` });
  }
}

function setFlags(s: Seed): void {
  for (const [name, value] of Object.entries(s.flags)) {
    if (!flags.has(name)) {
      if (!missing.has(name)) { missing.add(name); log.warn(`flag ${name}: not in this game`); }
      continue;
    }
    if (flags.get(name) === value) continue;
    if (flags.set(name, value)) log.info(`flag ${name} set to ${value} (a save from before the setting)`);
    else return;                        // (not in play after all: the next frame)
  }
  flagsDone = true;
}

json("data/seed.json").then((v) => {
  seed = v as unknown as Seed;
  log.info(`seed ${seed.seed}: ${seed.startItems.length} starting items, ${Object.keys(seed.flags).length} flags`);
}, (e) => log.warn(`no data/seed.json (${e}): the seed's starting items and flags are left out`));

update.on(() => {
  if (!seed) return;
  const st = state();
  if (st.map !== lastMap) { lastMap = st.map; flagsDone = false; asked.clear(); }
  if (st.mode !== "play") return;
  if (!flagsDone) setFlags(seed);
  giveStartItems(seed);
});
