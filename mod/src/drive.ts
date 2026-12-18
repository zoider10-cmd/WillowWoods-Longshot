// Tests only (setting `play`): the entry puts Link before each chest and gift the play test opens, as the
// willow-woods mod's Go there does (goto.ts: in play, the map settled, player.setPosition asked each frame until it
// takes). A test's own realm cannot put him (its setPosition was never taken in the game); it presses A and reads what
// the game gives. Each step is a "drive:" line the test follows.

import { flags, state, update } from "longshot/game";
import player, { setPosition } from "longshot/player";
import { list, setRotation } from "longshot/actors";
import { read } from "longshot/content";
import { travel } from "longshot/world";
import { granted } from "longshot/items";
import log from "longshot/log";

type V3 = [number, number, number];
export interface DriveTarget { readonly key: string; readonly map: string; readonly at?: V3; readonly chest?: V3; readonly face?: V3; readonly id?: string }

const SIDES: readonly [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const PER_SIDE = 6, GIFT_TIME = 40, SETTLE_SAME = 1.5, SETTLE_TRAVEL = 5, GIVE_UP = 60;

/** The chests of `ids` in `map` with their positions (read.placements) as targets, then `gifts`. */
export async function driveTargets(map: string, ids: readonly string[], gifts: readonly DriveTarget[]): Promise<DriveTarget[]> {
  const places = (await read.placements(map)) ?? [];
  const at = new Map(places.map((p) => [p.id, p.position] as const));
  const out: DriveTarget[] = [];
  for (const id of ids) {
    const p = at.get(id);
    if (p) out.push({ key: `chest ${id}`, map, chest: p, id });
    else log.warn(`drive: chest ${id} not found in ${map}`);
  }
  return [...out, ...gifts];
}

let waits: { left: number; fire: () => void }[] = [];
/** `fire` 9 s of play on (the update's dt) */
function setTimeout9(fire: () => void): void { waits.push({ left: 9, fire }); }

/** The actors within `r` metres of Link, for a drive's log: "file (type) x y z" each. */
export function around(r: number): string[] {
  const p = player.state()?.position;
  if (!p) return ["Link's position unknown"];
  return list({}).filter((a) => a.position && Math.hypot(a.position.x - p.x, a.position.y - p.y, a.position.z - p.z) <= r)
    .map((a) => `${a.file} (${a.type}) ${[a.position!.x, a.position!.y, a.position!.z].map((v) => v.toFixed(1)).join(" ")}`);
}

export function drive(targets: DriveTarget[]): void {
  let i = 0, side = 0, t = 0, settled = 0, put = false, travelled = false, asked = false, facing: V3 | null = null, turned = 0;
  log.info(`drive: ${targets.length} targets`);
  let gotSince = 0;   // (items granted since Link was put: a chest done, whatever the save's placement flag says)
  granted.on(() => { if (put) gotSince++; });
  const next = (why: string): void => {
    log.info(`drive: ${targets[i].key}: ${why}`);
    i++; side = 0; t = 0; settled = 0; put = false; travelled = false; asked = false; facing = null; gotSince = 0;
    if (i >= targets.length) log.info("drive: end");
  };
  const sub = update.on((f: { dt: number }) => {
    if (i >= targets.length) { sub.off(); return; }
    const g = targets[i], st = state();
    t += f.dt;
    for (const w of waits) w.left -= f.dt;
    for (const w of waits.filter((x) => x.left <= 0)) w.fire();
    waits = waits.filter((x) => x.left > 0);
    if (facing && turned > 0) {
      turned -= f.dt;
      const me = list({ type: "Player", limit: 1 })[0], p = player.state()?.position;
      if (me && p) setRotation(me.actor, { yaw: (Math.atan2(facing[0] - p.x, facing[2] - p.z) * 180) / Math.PI, pitch: 0, roll: 0 });
    }
    if (g.id && flags.placements([g.id])[0] === true && st.mode === "play") { next("done"); return; }
    if (g.id && put && gotSince > 0 && st.mode === "play" && !st.loading) { next("granted"); return; }
    // (during an event or a load the map may read otherwise: nothing is decided then)
    if (st.mode !== "play" || st.loading) { settled = 0; return; }
    if (!put) {
      if (st.map !== g.map) {
        // (a travel refused, as "another teleport is still in progress (one every 8 s)", is asked again 9 s on)
        if (!asked) { asked = true; travelled = true; travel(g.map).then((r) => { if (!r.done) { log.warn(`drive: travel: ${r.why}`); setTimeout9(() => { asked = false; }); } }, (e) => log.warn(`drive: travel: ${e}`)); }
        if (t > GIVE_UP) next("never got to its map");
        return;
      }
      settled += f.dt;
      if (settled < (travelled ? SETTLE_TRAVEL : SETTLE_SAME)) return;
      const [dx, dz] = SIDES[side];
      const to: V3 = g.chest ? [g.chest[0] + 1.1 * dx, g.chest[1] + 0.2, g.chest[2] + 1.1 * dz] : g.at!;
      if (!setPosition({ x: to[0], y: to[1], z: to[2] })) { if (t > GIVE_UP) next("never put"); return; }
      put = true; t = 0; facing = g.chest ?? g.face ?? null; turned = 0.6;
      log.info(`drive: at ${g.key} side ${side}`);
      if (side === 0) { const a = around(25); for (let k = 0; k < a.length; k += 6) log.info(`drive: near ${g.key}: ${a.slice(k, k + 6).join("; ")}`); }
      return;
    }
    if (t > (g.chest ? PER_SIDE : GIFT_TIME)) {
      if (g.chest && side < SIDES.length - 1) { side++; put = false; t = 0; settled = SETTLE_TRAVEL; return; }
      next("time up");
    }
  });
}
