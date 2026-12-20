// Tests only, never in the mod: the game writes of test/health.test.ts's real-game drive. A test's own writes did not
// reach the game (2026-12-12: w2h1c's actors.spawn never settled; w2h1g's actors.damage was queued and never landed;
// player.set said true and Link's life went on falling), while the entry's do (src/dropsdrive.ts's hits on Gohma and the
// Gold Skulltulas). So the run's own copy of the mod takes this file into its src/ and starts it from its main.ts, with
// actors.spawn added to its mod.toml (tools/w2run.py's W2_MOD; see the test's notes). With the setting healthDrive on,
// in play, by seconds of play:
//   4  the Kokiri Sword given and equipped when not held; Link's life kept full from then on (the Deku Baba bites);
//   12 a Deku Baba 3.5 m before Link, facing him (w2h1i: at 1.6 m the camera, close and low, left its bar above the
//      picture);  15 hit by Link through the game's damage path for 1 point, pictured
//      as its number shows and as it rises;  18 the test presses the buttons (his sword);  27 the defeating hit, pictured;
//   40 a pot 1.2 m before him, 42 hit by Link for 4, pictured;  55 a rock, the same.
// Each said: "healthspawn: ...". Pictures: "w2d: SHOT h-..." (the runner's).

import { damage, list, spawn } from "longshot/actors";
import { state, update } from "longshot/game";
import { grant, held, setEquipment } from "longshot/items";
import player from "longshot/player";
import { get } from "longshot/settings";
import log from "longshot/log";

type Ev = { at: number; run: () => void };

export function startHealthSpawns(): void {
  try { if (get("healthDrive") !== true) return; } catch { return; }
  log.info("healthspawn: on");
  let t = 0, keep = false;
  const keys: Record<string, string | null> = {};
  const me = () => list({ type: "Player", limit: 1 })[0];
  const actor = (name: string) => {
    const k = keys[name];
    return k ? list({ key: k })[0] : undefined;
  };
  const make = (name: string, type: string, d: number) => () => {
    const m = me(), p = m?.position, yaw = m?.rotation?.yaw ?? 0, y = (yaw * Math.PI) / 180;
    if (!p) { log.warn(`healthspawn: no Link for ${type}`); return; }
    try {
      void spawn({ type, position: { x: p.x + Math.sin(y) * d, y: p.y, z: p.z + Math.cos(y) * d }, rotation: { yaw: yaw + 180 } })
        .then((k) => { keys[name] = k; log.info(`healthspawn: made ${type} ${k}`); }, (e) => log.warn(`healthspawn: ${type}: ${e}`));
    } catch (e) { log.warn(`healthspawn: ${type}: ${e}`); }
  };
  const hit = (name: string, amount: number | "all", shot: string) => () => {
    const a = actor(name), m = me();
    if (!a || !m) { log.info(`healthspawn: no ${name} to hit (${keys[name] ?? "not made"})`); return; }
    const life = amount === "all" ? a.life : amount;
    if (life === null) { log.warn("healthspawn: life unavailable"); return; }
    const n = amount === "all" ? Math.max(1, life) : life;
    let q: unknown;
    try { q = damage(a.actor, n, m.actor); } catch (e) { q = `${e}`; }
    log.info(`healthspawn: ${name} (life ${a.life} of ${a.maxLife}) hit by Link for ${n}: queued ${q}`);
    plan.push({ at: t + 0.2, run: () => log.info(`w2d: SHOT ${shot}`) }, { at: t + 0.7, run: () => log.info(`w2d: SHOT ${shot}-later`) });
  };
  const plan: Ev[] = [
    { at: 4, run: () => {
      try {
        if (!(held("Weapon_Sword_Kokiri") ?? 0)) void grant("Weapon_Sword_Kokiri", { show: false }).then((r) => log.info(`healthspawn: the Kokiri Sword: ${JSON.stringify(r)}`));
        else log.info("healthspawn: the Kokiri Sword held");
      } catch (e) { log.warn(`healthspawn: sword: ${e}`); }
      keep = true;
    } },
    { at: 6, run: () => { try { log.info(`healthspawn: the sword equipped: ${setEquipment("weapon", "Weapon_Sword_Kokiri")}`); } catch (e) { log.warn(`healthspawn: equip: ${e}`); } } },
    { at: 12, run: make("baba", "Enemy_Dekubaba", 3.5) },
    { at: 14.5, run: () => log.info("w2d: SHOT h-baba-before") },
    { at: 15, run: hit("baba", 1, "h-baba-number") },
    { at: 16.5, run: () => log.info("w2d: SHOT h-baba-bar") },
    { at: 21, run: () => log.info("w2d: SHOT h-baba-bar-6s") },
    { at: 18, run: () => log.info("healthspawn: buttons now") },
    { at: 27, run: hit("baba", "all", "h-baba-defeated") },
    { at: 40, run: make("pot", "Obj_Pot_A_01", 1.2) },
    { at: 42, run: hit("pot", 4, "h-pot-hit") },
    { at: 55, run: make("rock", "Obj_LiftRock_A_01", 1.2) },
    { at: 57, run: hit("rock", 4, "h-rock-hit") },
    { at: 60, run: () => { keep = false; log.info("healthspawn: end"); } },
  ];
  let lastKeep = 0;
  update.on((f: { dt: number }) => {
    const st = state();
    if (st.mode !== "play" || st.loading) return;
    t += f.dt;
    if (keep && t - lastKeep > 0.5) { lastKeep = t; try { player.set({ life: 12 }); } catch { /* (not now) */ } }
    for (let i = 0; i < plan.length; i++) if (plan[i].at <= t) { const e = plan.splice(i--, 1)[0]; e.run(); }
  });
}
