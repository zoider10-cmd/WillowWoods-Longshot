// Young Link's tunics (Willow Woods's Either age's tunics, on Longshot). Three parts:
// - exefs/: the young Link's boots' code patch with the tunics let through too, and the Equipment page's Equip on a
//   tunic not refused a child (tools/make_boots_patch.py --tunics);
// - sites.toml: where the game reads a name of the player's equipment table (Willow Woods hooked the same place);
// - this script: at each read of the tunic worn (EquipArmor) the name is made his age's own actor's where its text is,
//   as Willow Woods's host did (host/hos_main.c hos_oot_equip_name; src/names.ts). The seed makes young Link an actor
//   of each tunic (tools/rando/rando_seed.py TUNIC_CHILD: the tunic's effect, his own clothes kept). The adult's on a
//   child was the adult's body on bones he has not: red spikes and a lump. A write is made at the frame's end, so the
//   name read now is the one before: the game reads it again as Link is made in a map.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { state } from "longshot/game";
import { listen } from "longshot/hooks";
import { read, write } from "longshot/memory";
import log from "longshot/log";
import { EQUIP_ARMOR, bytesOf, nameFor } from "./names.ts";

function text(at: number): string {
  const b = new Uint8Array(read(at, 24));
  let s = "";
  for (const c of b) { if (!c) break; s += String.fromCharCode(c); }
  return s;
}

let hits = 0;
listen("tunics.equipName", (a) => {
  if (Number(a.hash) >>> 0 !== EQUIP_ARMOR) return;
  const out = Number(a.out);
  try {
    const at = Number(new DataView(read(out, 8)).getBigUint64(0, true));
    if (!at) return;
    const now = text(at);
    const age = state().age;
    const want = nameFor(now, age);
    if (hits++ < 40) log.info(`tunics: the tunic worn read: "${now}" (Link ${age ?? "not in a save"})${want ? `: made "${want}"` : ""}`);
    if (want) write(at, bytesOf(want));
  } catch (e) {
    log.warn(`tunics: the tunic worn not read: ${e}`);
  }
});
