// Probe (2026-12-10): what stuns King Dodongo so a hit kills him. actors.damage took his life to 0 and he lived on
// (the run of 09:59): in the game a bomb in his open mouth stuns him first. Here: his room, his fight started by the
// drop, then for 150 s his behaviour logged as it changes, and each time it changes a candidate bomb made 3 m in front
// of him at his mouth's height (Obj_BombFlower_Fruit, Obj_Bomb, Weapon_Bomb, in turn), the result logged ("PROBE ...").
// The kill steps of boss_lib then follow up from what this shows.
// FOUND (runs 2026-12-10 12:18 and 12:21): Obj_BombFlower_Fruit and Weapon_Bomb are refused by spawn (outcome 3);
// Obj_Bomb is made, but lies there: no blast. His behaviours: Stop, BasicAttack, Walk, SpinAttack (no stun seen).
// Hits from Link or from a lying Obj_Bomb take him 24 -> 16 -> 8 -> 1 and no lower, in any behaviour: the last hit
// needs a bomb Link throws into his mouth.
// within: 600
import { list, spawn, damage } from "longshot/actors";
import { update } from "longshot/game";
import log from "longshot/log";
import player from "longshot/player";
import { BOSS_GO } from "./src/bosses.ts";
import { age, control, go, note, quiet, wait, type Step } from "./scn_lib.ts";

const KINDS = ["Obj_Bomb"];
const room = BOSS_GO.find((b) => b.boss === "King Dodongo")!;
let nextHit = 0, on = false, last = "", n = 0, t = 0, lastLife: number | null = null;
const seen: Record<string, number> = {};
const him = () => { try { return list({ type: "Enemy_DungeonBoss_Dodongo", limit: 1 })[0]; } catch { return undefined; } };
update.on((f) => {
  if (!on) return;
  t += f.dt;
  const d = him();
  if (!d) return;
  try { const p = player.state(); if (p?.maxLife && p.life !== null && p.life > 0 && p.life < p.maxLife) player.set({ life: p.maxLife }); } catch { /* (Link kept alive) */ }
  const b = String(d.behaviour ?? "?");
  seen[b] = (seen[b] ?? 0) + 1;
  if (d.life !== lastLife) { log.info(`PROBE life ${lastLife} -> ${d.life} in ${b} at ${t.toFixed(1)} s`); lastLife = d.life; }
  if (b === last) return;
  log.info(`PROBE behaviour ${last} -> ${b} at ${t.toFixed(1)} s, at ${JSON.stringify(d.position)} yaw ${d.rotation?.yaw}`);
  last = b;
  const p = d.position, yaw = ((d.rotation?.yaw ?? 0) * Math.PI) / 180;
  if (!p) return;
  const kind = KINDS[n++ % KINDS.length];
  const at = { x: p.x + Math.sin(yaw) * 3, y: p.y + 1.5, z: p.z + Math.cos(yaw) * 3 };
  spawn({ type: kind, position: at }).then(
    (k) => log.info(`PROBE made ${kind} (${k}) in ${b} at ${JSON.stringify(at)}`),
    (e) => log.info(`PROBE ${kind} not made in ${b}: ${e}`));
});

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  go("King Dodongo", room.folder, room.at),
  control(1, 60),
  { say: "watch him", done: () => { on = true; return true; }, anyMode: true },
  wait(20),
  // (then hits as boss_lib's, each 2 s, to see in which behaviour a hit at life 0 kills)
  { say: "hits for 60 s", start: () => { t = 0; nextHit = 0; }, done: () => {
    const d = him(), m = (() => { try { return list({ type: "Player", limit: 1 })[0]; } catch { return undefined; } })();
    // (the source: a bomb lying by him (made at each behaviour change), else Link)
    const bomb = (() => { try { return list({ type: "Obj_Bomb", limit: 1 })[0]; } catch { return undefined; } })();
    if (d && m && t >= nextHit) {
      nextHit = t + 2;
      try { log.info(`PROBE hit from ${bomb ? "Obj_Bomb" : "Link"} in ${d.behaviour} life ${d.life}: ${damage(d.actor, 8, (bomb ?? m).actor)}`); } catch (e) { log.info(`PROBE hit refused: ${e}`); }
    }
    return t > 60 || !d;
  }, within: 90, anyMode: true },
  note("behaviours seen (frames)", () => seen),
  note("he is", () => { const d = him(); return d ? [d.life, d.behaviour] : "gone"; }),
];
export default steps;
