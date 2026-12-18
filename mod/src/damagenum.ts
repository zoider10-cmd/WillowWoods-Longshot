// Damage numbers (the owner, 2026-12-12; Willow Woods's Gameplay row "Damage numbers", gpu/vk/vk_menu.cpp draw_damage,
// Hookshot share/todo.md): each hit Link deals an enemy shows its amount over it for SHOW seconds, rising and fading.
// The amount in the game's damage points, as the hit dealt it (4 points a heart: Hookshot share/damage-values.md); white,
// gold when the hit defeated it. Enemies and bosses alone, never a pot, a rock or a cracked wall (bug 134: health.ts's
// isFoe), and only Link's hits (his blow, or what he threw or shot), not an enemy's on another or a fall. A text
// billboard of the world layer (gfx.world), set where the enemy was hit (not following it: a defeated one's actor goes
// at once, and its number with it), drawn over the scene as Willow Woods's were (w2h1h: one hidden inside the Deku Baba it
// hit). The mod's setting damage_numbers turns it off.

import { damaged, info } from "longshot/actors";
import { update } from "longshot/game";
import { world } from "longshot/gfx";
import { get } from "longshot/settings";
import log from "longshot/log";
import { barTop, isFoe } from "./health.ts";

export const NUM_SETTING = "damage_numbers";
export const SHOW = 1.1;     // (seconds a number shows: Willow Woods's kDamageShown)
export const RISE = 0.7;     // (metres it rises over SHOW)
const OVER_BAR = 0.3;        // (metres over the enemy's health bar it starts)
const MAX_SHOWN = 16;        // (numbers at once: Willow Woods's kDamageHits)
const WHITE = "ffffff", GOLD = "ffcd3c";

/** Whether a hit gets a number: an enemy's (bug 134), dealt by Link, of at least a point. */
export function numbered(type: string, sourceKind: string | null | undefined, amount: number): boolean {
  return isFoe(type) && sourceKind === "player" && amount > 0;
}

/** A number's look `t` seconds after its hit: its text, colour (#rrggbbaa: faded out over its last third, as Willow
 *  Woods's) and how far over where it started. */
export function numberLook(amount: number, life: number, t: number): { text: string; color: string; up: number } {
  const s = Math.max(0, Math.min(1, t / SHOW));
  const alpha = Math.round(255 * Math.min(1, (1 - s) * 3));
  return { text: String(Math.round(amount)), color: `#${life <= 0 ? GOLD : WHITE}${alpha.toString(16).padStart(2, "0")}`, up: s * RISE };
}

type Shape = ReturnType<typeof world.billboard>;
interface Shown { shape: Shape; at: { x: number; y: number; z: number }; amount: number; life: number; age: number }
const shown: Shown[] = [];
const on = (): boolean => { try { return get(NUM_SETTING) !== false; } catch { return true; } };

function drop(n: Shown): void {
  try { n.shape.release(); } catch { /* (gone with its mod) */ }
}

function onDamaged(e: { actor: Parameters<typeof info>[0]; key: string; type: string; amount: number; life: number; sourceKind: string | null }): void {
  if (!on() || !numbered(e.type, e.sourceKind, e.amount)) return;
  const p = info(e.actor)?.position;
  if (!p) return;
  if (shown.length >= MAX_SHOWN) drop(shown.shift()!);
  const at = { x: p.x, y: p.y + barTop(e.key) + OVER_BAR, z: p.z };
  const look = numberLook(e.amount, e.life, 0);
  try {
    const shape = world.billboard(at, { text: look.text, color: look.color, background: "#00000060", pixels: 34, occlude: "none" });
    shown.push({ shape, at, amount: e.amount, life: e.life, age: 0 });
    log.info(`damage numbers: ${e.amount} over ${e.type}${e.life <= 0 ? " (defeated)" : ""}`);
  } catch (err) { log.warn(`damage numbers: ${err}`); }
}

function step(f: { dt: number }): void {
  if (!shown.length) return;
  const off = !on();
  for (let i = shown.length - 1; i >= 0; i--) {
    const n = shown[i];
    n.age += f.dt;
    if (off || n.age >= SHOW) { drop(n); shown.splice(i, 1); continue; }
    const look = numberLook(n.amount, n.life, n.age);
    try { n.shape.moveTo({ x: n.at.x, y: n.at.y + look.up, z: n.at.z }); n.shape.setStyle({ color: look.color }); }
    catch { shown.splice(i, 1); }
  }
}

/** Starts the damage numbers (each hit Link deals an enemy, while the setting is on). */
export function startDamageNumbers(): void {
  damaged.on(onDamaged);
  update.on(step);
  log.info(`damage numbers: ${on() ? "on" : "off"} (the mod's setting)`);
}
