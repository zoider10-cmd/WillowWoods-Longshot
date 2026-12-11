// Young Link's tunics (Willow Woods's Either age's tunics, on Longshot). Three parts:
// - exefs/: the young Link's boots' code patch with the tunics let through too, and the Equipment page's Equip on a
//   tunic not refused a child (tools/make_boots_patch.py --tunics);
// - sites.toml: where the game gives out a name of the player's equipment table, the text's place in a register;
// - this script: when that name is the tunic worn (EquipArmor) and not Link's age's own actor (src/names.ts), the
//   register is pointed at the age's name, kept by this mod in the game's memory (STAGE), so the game makes the right
//   actor at once; and the table's text is written over too, as Willow Woods's host did (host/hos_main.c
//   hos_oot_equip_name), so every later read is right even where the register could not be changed. The seed makes
//   young Link an actor of each tunic (tools/rando/rando_seed.py TUNIC_CHILD: the tunic's effect, his clothes kept).
//   The adult's on a child was the adult's body on bones he has not: red spikes and a lump.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { state, update } from "longshot/game";
import { listen } from "longshot/hooks";
import { read, regions, write } from "longshot/memory";
import log from "longshot/log";
import { EQUIP_ARMOR, NAMES, STAGE, bytesOf, nameFor, stageOf } from "./names.ts";

function text(at: number): string {
  const b = new Uint8Array(read(at, 24));
  let s = "";
  for (const c of b) { if (!c) break; s += String.fromCharCode(c); }
  return s;
}

// The names kept in the game's memory: written once at the start, used once read back as written.
let staged = false, stageSaid = false;
function stage(): void {
  if (staged) return;
  try {
    if (!stageSaid) {
      const r = regions().find((x) => x.start <= STAGE && STAGE + NAMES.length * 32 <= x.start + x.size);
      log.info(`tunics: the names' place ${STAGE.toString(16)}: ${r ? `${r.kind}, ${r.writable ? "writable" : "not writable"}` : "in no region"}`);
      stageSaid = true;
      if (!r || !r.writable) { staged = true; stageOk = false; return; }
    }
    if (NAMES.every((n) => text(stageOf(n)) === n)) { staged = true; stageOk = true; log.info("tunics: the names are in place"); return; }
    NAMES.forEach((n) => write(stageOf(n), bytesOf(n)));
  } catch (e) {
    staged = true; stageOk = false;
    log.warn(`tunics: the names could not be kept in the game's memory (${e}): the table's text alone is written`);
  }
}
let stageOk = false;
let on = false;

/** Young Link's tunics from now on: the names kept, and the tunic worn read as his age's. */
export function startTunics(): void {
  on = true;
  log.info("tunics: on (young Link's own actor of the tunic worn)");
  update.on(stage);
}

// (the site is heard from the start, as a mod's hooks are placed at its load; it does nothing until startTunics)
let said = 0;
listen("tunics.equipText", (a) => {
  if (!on || Number(a.hash) >>> 0 !== EQUIP_ARMOR) return;
  const at = Number(a.text);
  try {
    const now = text(at), age = state().age, want = nameFor(now, age);
    if (said++ < 40) log.info(`tunics: the tunic worn read: "${now}" (Link ${age ?? "not in a save"})${want ? `: "${want}"${stageOk ? ", now" : ""}` : ""}`);
    if (!want) return;
    write(at, bytesOf(want));
    if (stageOk) a.text = stageOf(want);
  } catch (e) {
    if (said++ < 40) log.warn(`tunics: the tunic worn not read: ${e}`);
  }
});
