// A pot's item turns as it lies (bug 211; the owner 2026-12-08 on the Longshot port: "skull token from a pot doesnt move").
// A pot of the seed drops a falling pick-up of its own (tools/rando/rando_seed.py POT_FALL_AS, "<item>_Fall"): the
// token's pick-up on the green rupee's falling body, so it lands where the pot broke. It loses the token's own turn (its
// pose plays where the body stays put), and lies still, a bottle on its side. Here each such actor near Link is, once it
// has landed, stood the right way up (one actors.setRotation of its body, and its model's root posed upright, lifted:
// actors.pose, asked for once) and then turned about the up axis (its body's yaw every other frame, held still on the
// others, one write a frame). The game's own arrows (WORLD) lie by their own animation: theirs is replaced by a pose of
// ours each frame, upright and turning, their body left be. A Gold Skulltula's drop turns too. Looked for every LOOK
// frames, near Link only.

import { alive, list, poseBone, setPosition, setRotation, setVelocity, type Actor } from "longshot/actors";
import { state, update } from "longshot/game";
import player from "longshot/player";
import log from "longshot/log";
import { has, request } from "longshot/permissions";

export const FALL = /_Fall$/;
export const TURN = 120;        // (degrees a second: about a Gold Skulltula drop's)
const LOOK = 30;                // (frames between two looks for them)
const NEAR = 30;                // (metres around Link)

export const SKULL = /^Enemy_Skulltula_Gold/;
export const ITEM = /^(Item|Weapon|Armor|TBox)_/;
const DROP_NEAR = 3;            // (metres from where the Skulltula was)
const DROP_FOR = 10;            // (seconds after it went)
const LINK_NEAR = 1.2;          // (metres: what Link holds is this close)
// (the owner, 2026-12-08, watching the test: "the key also seemed to move away from link". A pot's item is a physics
//  body: turned each frame it was shoved along the floor, about a metre in half a second; pinned in place as well, it
//  shook ("glitchy looking ... like it was quickly moving every frame"): two writes in one frame, the later winning. So
//  it is left to land (SETTLE frames), then given one write a frame: its yaw on one, a stop on the next.)
const SETTLE = 45;              // (frames: a pot's item has fallen and come to rest)
const MOST = 16;                // (actors a mod may pose at once)
const DEBUG = false;            // (a line in the log for each turned actor every 2 s)
const LIFT = 0.25;              // (metres over where it lay)
const WORLD_LIFT = 0.35;        // (metres: the game's own pick-up's model root over its body, in place of its 0.05)
// (the owner, 2026-12-08: the arrows, the Slingshot and the Boomerang lay flat, "i want them to stand up and rotate".
//  Their models rest flat (pitch 0 lies on the floor); these are tipped up on end, and lifted by half their length.)
export const STAND: readonly [RegExp, number, number, number][] = [   // (file, pitch, roll, lift in metres)
  [/^Item_Range_SlingShot/, 0, 90, 0.2], [/^Item_Boomerang/, 90, 0, 0.2], [/^(TBox|Item)_ArrowBundle/, 90, 0, 0.3],
  [/^(Item|Weapon)_Range_Bow/, 90, 0, 0.4],
];

/** How an item is stood: its pitch and roll, and how much higher than LIFT. */
export function standFor(file: string): { pitch: number; roll: number; lift: number } {
  const s = STAND.find(([re]) => re.test(file));
  return s ? { pitch: s[1], roll: s[2], lift: s[3] } : { pitch: 0, roll: 0, lift: 0 };
}

type V = { x: number; y: number; z: number };
const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Whether an actor first seen at `at` is a Skulltula's drop: an item by its file, near a spot a Skulltula left (each
 *  with the frames since), not at Link's hands, and new (never seen before this look). */
export function isSkullDrop(file: string, at: V | null, link: V | null, spots: readonly { at: V; ago: number }[], isNew: boolean): boolean {
  if (!isNew || !at || !ITEM.test(file)) return false;
  if (link && dist(at, link) < LINK_NEAR) return false;
  return spots.some((s) => s.ago <= DROP_FOR * 60 && dist(at, s.at) <= DROP_NEAR);
}

// (bug 268, the item tests 2026-12-08 and the test copy 2026-12-09: a bean-soil Gold Skulltula's Empty Bottle lies on the
// soil, and the soil's own "Check" is the press offered there, never the bottle's: it could not be taken. Moved 1.8 m
// off the soil it was taken at once, "You got an empty bottle!". So a Skulltula's drop lying on a soil (Obj_SmallFarm_*,
// within SOIL_NEAR) is moved SOIL_OFF from the soil's middle: toward Link when he stands off it, else along x.)
export const SOIL = /^Obj_SmallFarm_/;
export const SOIL_NEAR = 1.2;   // (metres from the soil's middle: on it)
export const SOIL_OFF = 1.8;    // (metres from the soil's middle it is moved to)

/** Where a drop lying at `at` is moved to, off the bean soil it lies on (`soils`, their middles); null: on none. */
export function offSoil(at: V, soils: readonly V[], link: V | null): V | null {
  const soil = soils.find((o) => dist(at, o) <= SOIL_NEAR);
  if (!soil) return null;
  let dx = 1, dz = 0;
  if (link) {
    const lx = link.x - soil.x, lz = link.z - soil.z, n = Math.hypot(lx, lz);
    if (n > 0.5) { dx = lx / n; dz = lz / n; }
  }
  return { x: soil.x + dx * SOIL_OFF, y: at.y, z: soil.z + dz * SOIL_OFF };
}

/** The game's own pick-ups that are stood and turned as a pot's item is: the arrows (a pot's, the grass's, an enemy's:
 *  the owner 2026-12-08, "the way they are makes them hard to see"). */
export const WORLD = /^Obj_ArrowBundle_/;

/** Whether an actor's file is a pot's falling pick-up, or a pick-up of the game's stood the same way. */
export function isFall(file: string | null | undefined): boolean {
  return FALL.test(file ?? "") || WORLD.test(file ?? "");
}

/** Its yaw after dt seconds: turned TURN a second, kept within 0..360. */
export function nextYaw(yaw: number, dt: number): number {
  return (yaw + TURN * dt) % 360;
}

type Spun = { actor: Actor; yaw: number; age: number; upright: boolean; fall: boolean; world?: boolean; pitch: number; roll: number; lift: number };
let spinning = new Map<string, Spun>();
let frame = 0;
let told = false;
let toldSkull = false;
let posing: boolean | null = null;   // (actors.pose held; null: not asked yet. Without it the items stand, still)

function canPose(): boolean {
  if (posing === null) {
    posing = false;
    try {
      if (has("actors.pose")) posing = true;
      else void request("actors.pose").then((ok) => { posing = ok; log.info(`spin: turning items by their model ${ok ? "allowed" : "not allowed: they stand still"}`); }, () => { /* (no answer) */ });
    } catch { /* (an older Longshot) */ }
  }
  return posing;
}
let skulls = new Map<string, V>();                 // (Gold Skulltulas seen at the last look: where)
let spots: { at: V; frame: number }[] = [];        // (where one went, and when)
let seen = new Set<string>();                      // (every actor seen near Link since the map was entered)

function step(f: { dt: number }): void {
  frame++;
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) {
    if (spinning.size) spinning = new Map();
    if (st.loading) { skulls = new Map(); spots = []; seen = new Set(); }
    return;
  }
  if (frame % LOOK === 0) {
    const at = player.state()?.position;
    if (at) {
      let near: readonly { actor: Actor; key: string; file: string; position?: V | null }[] = [];
      try { near = list({ near: { position: at, within: NEAR }, limit: 256 }); } catch { near = []; }
      const first = seen.size === 0;   // (the first look in a map: everything there is old)
      const skullsNow = new Map<string, V>();
      for (const a of near) if (SKULL.test(a.file) && a.position) skullsNow.set(a.key, a.position);
      for (const [key, where] of skulls) if (!skullsNow.has(key)) spots.push({ at: where, frame });
      skulls = skullsNow;
      spots = spots.filter((s) => frame - s.frame <= DROP_FOR * 60);
      const ago = spots.map((s) => ({ at: s.at, ago: frame - s.frame }));
      const now = new Map<string, Spun>();
      if (ago.length) {   // (a Skulltula just went: its drop, new and on a bean soil, moved off it: offSoil)
        const soils = near.filter((a) => SOIL.test(a.file) && a.position).map((a) => a.position!);
        for (const a of soils.length ? near : []) {
          if (first || seen.has(a.key) || !ITEM.test(a.file) || !a.position) continue;
          if (!ago.some((s) => dist(a.position!, s.at) <= DROP_NEAR)) continue;
          const to = offSoil(a.position, soils, at);
          if (to && setPosition(a.actor, to)) log.info(`spin: a Gold Skulltula's ${a.file} moved off the bean soil it lay on (its Take was the soil's Check)`);
        }
      }
      for (const a of near) {
        const kept = spinning.get(a.key);
        if (isFall(a.file) || kept) { now.set(a.key, kept ?? { actor: a.actor, yaw: 0, age: 0, upright: false, fall: true, world: WORLD.test(a.file), ...standFor(a.file) }); continue; }
        if (isSkullDrop(a.file, a.position ?? null, at, ago, !first && !seen.has(a.key))) {
          now.set(a.key, { actor: a.actor, yaw: 0, age: 0, upright: true, fall: false, ...standFor(a.file) });
          if (!toldSkull) { toldSkull = true; log.info(`spin: a Gold Skulltula's item turns as it hangs (${a.file})`); }
        }
      }
      for (const a of near) seen.add(a.key);
      const falls = near.filter((a) => isFall(a.file)).map((a) => a.file);
      if (falls.length && !told) { told = true; log.info(`spin: a pot's item turns as it lies (${falls.join(", ")})`); }
      spinning = new Map([...now].slice(0, MOST));
    }
  }
  const dt = f?.dt ?? 1 / 60;
  for (const [key, s] of spinning) {
    s.age++;
    if (s.fall && s.age < SETTLE) continue;   // (still falling: left to land)
    let ok = false;
    try {
      if (s.world) {   // (the game's own pick-up lies by its own animation: that replaced by ours, the body left be. Its model
        //  stands at no turn at all, set in place of the game's (the test copy, 2026-12-08: yaw, pitch and roll of 45
        //  and 80 pictured one by one; pitch and roll tip it over): so it is only turned about the up axis)
        s.yaw = nextYaw(s.yaw, dt);
        s.upright = true;
        ok = !canPose() || poseBone(s.actor, { index: 0, mode: "set", rotation: { yaw: s.yaw, pitch: 0, roll: 0 }, translation: { x: 0, y: WORLD_LIFT, z: 0 } });
      } else if (!s.upright) {   // (once: the body the right way up, and its model stood and lifted by a pose of its root)
        ok = setRotation(s.actor, { yaw: 0, pitch: 0, roll: 0 });
        if (canPose()) poseBone(s.actor, { index: 0, mode: "add", rotation: { pitch: s.pitch, roll: s.roll }, translation: { y: LIFT + s.lift } });
        s.upright = true;
      } else if (s.age % 2 === 0) {   // (turned on one frame, held still on the next: one write a frame, none lost)
        s.yaw = nextYaw(s.yaw, 2 * dt);
        ok = setRotation(s.actor, { yaw: s.yaw, pitch: 0, roll: 0 });
      } else ok = !s.fall || setVelocity(s.actor, { x: 0, y: 0, z: 0 });
      if (DEBUG && s.age % 120 === 0) log.info(`spin: debug ${key} yaw ${s.yaw.toFixed(1)} ok ${ok}`);
    } catch (e) { ok = false; if (DEBUG) log.info(`spin: debug ${key} threw ${e}`); }
    // (a write not taken this frame is tried again: only an actor gone, taken or out of play, is dropped)
    if (!ok) { let here = false; try { here = alive(s.actor); } catch { here = false; } if (!here) spinning.delete(key); }
  }


}

/** Starts it (every seed: a pot's item is a falling pick-up whatever the settings). */
export function startSpin(): void {
  update.on(step);
}
