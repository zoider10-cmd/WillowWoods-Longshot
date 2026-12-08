// Health bars (Willow Woods's Gameplay row "Health bars", host/hos_main.c oot_health_*, gpu/vk/vk_menu.cpp): a slim bar
// over each enemy hit lately, its life against its most, kept KEEP seconds after its last hit (a boss's while it lives)
// and gone with its life at 0 or with the actor. Here a text billboard following the actor (gfx.world.billboard: it
// always faces the camera, its height the same on the screen at any distance), its bars' count and colour from the life
// left. The mod's setting health_bars turns it off.

import { damaged, died, info, removed } from "longshot/actors";
import { update } from "longshot/game";
import { world } from "longshot/gfx";
import { get } from "longshot/settings";
import log from "longshot/log";

export const SETTING = "health_bars";
export const BARS = 10;      // (the bar's length in marks)
const KEEP = 8;              // (seconds a bar stays after the last hit: Willow Woods's OOT_HEALTH_KEEP_NS)
const ABOVE = 1.4;           // (metres over the actor's place)
const MAX_SHOWN = 8;         // (bars at once: Willow Woods's slots)

/** The bar's text and colour for a life of a most: BARS marks, "|" for the life left, "." for the life lost. */
export function barOf(life: number, most: number): { text: string; color: string } {
  const share = most > 0 ? Math.max(0, Math.min(1, life / most)) : 0;
  const n = life > 0 ? Math.max(1, Math.round(share * BARS)) : 0;
  const color = share > 0.5 ? "#4cd964" : share > 0.25 ? "#ffcc00" : "#ff3b30";
  return { text: "|".repeat(n) + ".".repeat(BARS - n), color };
}

type Shape = ReturnType<typeof world.billboard>;
const bars = new Map<string, { shape: Shape; most: number; last: number; boss: boolean }>();
let now = 0;

function drop(key: string): void {
  const b = bars.get(key);
  if (!b) return;
  bars.delete(key);
  try { b.shape.release(); } catch { /* (gone with its mod) */ }
}

function onDamaged(e: { actor: Parameters<typeof info>[0]; key: string; type: string; amount: number; life: number }): void {
  if (!get(SETTING) || /^Player/.test(e.type)) return;   // (Link's own hits: his hearts say them)
  if (e.life <= 0) { drop(e.key); return; }
  let b = bars.get(e.key);
  if (!b) {
    if (bars.size >= MAX_SHOWN) {   // (the oldest goes)
      let old: string | null = null, at = Infinity;
      for (const [k, v] of bars) if (v.last < at) { at = v.last; old = k; }
      if (old) drop(old);
    }
    const a = info(e.actor);
    const most = Math.max(a?.maxLife ?? 0, e.life + e.amount);
    const look = barOf(e.life, most);
    let shape: Shape;
    try {
      shape = world.billboard({ x: 0, y: ABOVE, z: 0 }, { text: look.text, color: look.color, background: "#000000a0", pixels: 16 });
      shape.follow(e.actor);
    } catch (err) { log.warn(`health bars: ${err}`); return; }
    b = { shape, most, last: now, boss: /^Boss|^Enemy_Boss|_Boss/.test(e.type) };
    bars.set(e.key, b);
    log.info(`health bars: a bar over ${e.type} (${e.life} of ${most})`);
  }
  b.last = now;
  b.most = Math.max(b.most, e.life);
  const look = barOf(e.life, b.most);
  try { b.shape.setText(look.text); b.shape.setStyle({ color: look.color }); } catch { drop(e.key); }
}

function step(f: { dt: number }): void {
  now += f.dt;
  if (!bars.size) return;
  const off = !get(SETTING);
  for (const [k, b] of [...bars]) if (off || (!b.boss && now - b.last > KEEP)) drop(k);
}

/** Starts the health bars (each hit of an enemy, while the setting is on). */
export function startHealth(): void {
  damaged.on(onDamaged);
  died.on((e: { key: string }) => drop(e.key));
  removed.on((e: { key: string }) => drop(e.key));
  update.on(step);
  log.info(`health bars: ${get(SETTING) ? "on" : "off"} (the mod's setting)`);
}
