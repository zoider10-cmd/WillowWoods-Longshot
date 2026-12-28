// Health bars, from Way 1 (the willow-woods mod's src/health.ts, itself Willow Woods's Gameplay row "Health bars",
// host/hos_main.c oot_health_*, gpu/vk/vk_menu.cpp): a slim bar over each enemy hit lately, its life against its most,
// kept KEEP seconds after its last hit (a boss's while it lives) and gone with its life at 0 or with the actor. Here a
// text billboard following the actor (gfx.world.billboard: it always faces the camera, its height the same on the screen
// at any distance; drawn over the scene, as Willow Woods drew its bars, so a body or a wall in front hides none), its
// bars' count and colour from the life left. A boss's is a row at the foot of the screen with its
// name (bossbar.tsx). The mod's setting health_bars turns it off; boss_health shows a boss's as a bar or as hearts.
// Asked for in Way 2 by the owner, 2026-12-12.

import { damaged, died, info, removed } from "longshot/actors";
import { update } from "longshot/game";
import { world } from "longshot/gfx";
import { ray } from "longshot/world";
import { get } from "longshot/settings";
import log from "longshot/log";
import { bossName, dropBoss, showBoss } from "./bossbar.tsx";

export const SETTING = "health_bars";
export const BOSS_SETTING = "boss_health";   // (0: a bar, 1: hearts: Willow Woods's Boss health row)
export const BARS = 10;      // (the bar's length in marks)
const KEEP = 8;              // (seconds a bar stays after the last hit: Willow Woods's OOT_HEALTH_KEEP_NS)
export const ABOVE = 1.4;    // (metres over the actor's place, until its top is found)
const OVER_TOP = 0.35;       // (metres over the top of its body)
const LOOK_FROM = 6;         // (metres over its place the ray down starts)
const MAX_SHOWN = 8;         // (bars at once: Willow Woods's slots)

/** The bar's height over an enemy's place, from where a ray cast down hit its body (the owner, 2026-12-08: a ReDead's bar
 *  at 1.4 m sat in the middle of it, hard to see). null: its own body not hit (the bar stays at ABOVE). */
export function barHeight(base: number, top: number | null): number | null {
  if (top === null || top <= base) return null;
  return Math.max(0.6, top - base + OVER_TOP);
}

/** The bar's text and colour for a life of a most: BARS marks, "|" for the life left, "." for the life lost. */
export function barOf(life: number, most: number): { text: string; color: string } {
  const share = most > 0 ? Math.max(0, Math.min(1, life / most)) : 0;
  const n = life > 0 ? Math.max(1, Math.round(share * BARS)) : 0;
  const color = share > 0.5 ? "#4cd964" : share > 0.25 ? "#ffcc00" : "#ff3b30";
  return { text: "|".repeat(n) + ".".repeat(BARS - n), color };
}

/** Whether a hit actor is an enemy (a bar, a damage number): enemies and bosses alone (bug 134, Willow Woods's
 *  hos_oot_hit: a pot, a rock or a cracked wall got one; in the Way 1 port too, 2026-12-07: "WallCrack hit for 200"). */
export function isFoe(type: string): boolean {
  return /^Enemy_/.test(type);
}

type Shape = ReturnType<typeof world.billboard>;
// (a boss's has no shape: its row at the foot of the screen, bossbar.tsx)
const bars = new Map<string, { shape: Shape | null; name: string | null; most: number; last: number; boss: boolean; y: number }>();
const hearts = (): boolean => { try { return get(BOSS_SETTING) === 1; } catch { return false; } };
const on = (): boolean => { try { return get(SETTING) !== false; } catch { return true; } };
let now = 0;

/** How high over an enemy's place its bar sits (its top found, or ABOVE): the damage numbers start over it. */
export function barTop(key: string): number {
  return bars.get(key)?.y ?? ABOVE;
}

function drop(key: string): void {
  const b = bars.get(key);
  if (!b) return;
  bars.delete(key);
  if (!b.shape) { dropBoss(key); return; }
  try { b.shape.release(); } catch { /* (gone with its mod) */ }
}

function onDamaged(e: { actor: Parameters<typeof info>[0]; key: string; type: string; amount: number; life: number }): void {
  if (!on() || !isFoe(e.type)) return;   // (Link's own hits: his hearts say them; a pot or a wall: none)
  log.info(`health bars: ${e.type} hit for ${e.amount}, ${e.life} left`);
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
    const name = bossName(e.type);
    if (name) {
      bars.set(e.key, { shape: null, name, most, last: now, boss: true, y: ABOVE });
      showBoss(e.key, { name, life: e.life, most }, hearts());
      log.info(`health bars: ${name}'s bar (${e.life} of ${most})`);
      return;
    }
    const look = barOf(e.life, most);
    let shape: Shape;
    try {
      shape = world.billboard({ x: 0, y: ABOVE, z: 0 }, { text: look.text, color: look.color, background: "#000000a0", pixels: 16, occlude: "none" });
      shape.follow(e.actor);
    } catch (err) { log.warn(`health bars: ${err}`); return; }
    const at = a?.position, key = e.key, made = shape, type = e.type;
    if (at) {   // (its top: a ray down through characters alone, its own body's hit)
      try {
        void ray({ x: at.x, y: at.y + LOOK_FROM, z: at.z }, at, { ground: false, objects: false, water: false, characters: true }).then((h) => {
          const y = barHeight(at.y, h && h.hit && h.actorKey === key ? h.position.y : null);
          const held = bars.get(key);
          if (y === null || held?.shape !== made) return;
          try { made.moveTo({ x: 0, y, z: 0 }); held.y = y; log.info(`health bars: ${type}'s bar at ${y.toFixed(2)} m`); } catch { /* (gone) */ }
        }, () => { /* (no ray: ABOVE) */ });
      } catch { /* (no ray this frame: ABOVE) */ }
    }
    b = { shape, name: null, most, last: now, boss: false, y: ABOVE };
    bars.set(e.key, b);
    log.info(`health bars: a bar over ${e.type} (${e.life} of ${most})`);
  }
  b.last = now;
  b.most = Math.max(b.most, e.life);
  if (!b.shape) { showBoss(e.key, { name: b.name ?? "", life: e.life, most: b.most }, hearts()); return; }
  const look = barOf(e.life, b.most);
  try { b.shape.setText(look.text); b.shape.setStyle({ color: look.color }); } catch { drop(e.key); }
}

function step(f: { dt: number }): void {
  now += f.dt;
  if (!bars.size) return;
  const off = !on();
  for (const [k, b] of [...bars]) if (off || (!b.boss && now - b.last > KEEP)) drop(k);
}

/** Starts the health bars (each hit of an enemy, while the setting is on). */
export function startHealth(): void {
  damaged.on(onDamaged);
  died.on((e: { key: string }) => drop(e.key));
  removed.on((e: { key: string }) => drop(e.key));
  update.on(step);
  log.info(`health bars: ${on() ? "on" : "off"} (the mod's setting)`);
  // @driver-begin health-log
  // (tests only: the real-game test (test/health.test.ts) reads its setting here, the entry's, as a test's own reads none)
  try { if (get("healthDrive") === true) log.info("health drive: on (tests)"); } catch { /* (no such setting) */ }
  // @driver-end health-log
}
