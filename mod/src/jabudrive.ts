// Tests only (setting `doorDrive` = "jabu"): bug 298 seen in play. A seed with another dungeon behind Jabu-Jabu's door
// starts a new game with his mouth's flag and the fish's (JABU_MOUTH). The drive: the flags as the save has them, then
// the door that leads into his belly (its first scene moves the quest to Step09, as in the owner's seed 15), then Zora's
// Fountain: Link put to one side of him and before his mouth. The walking is the runner's (the control bridge's left
// stick: the mod presses no button): each "jabu drive: WALK <key> <x> <z> <seconds>" asks it to walk Link toward that
// point, each "jabu drive: SHOT <name>" for a picture. Each step is a "jabu drive:" line; test/jabu.test.ts reads them.

import { flags, state, update } from "longshot/game";
import player, { setAge, setPosition } from "longshot/player";
import { read } from "longshot/content";
import { travel } from "longshot/world";
import log from "longshot/log";
import { expandDoors, mapOf, type DoorsPlan } from "./doors.ts";

type V3 = [number, number, number];
const MOUTH = ["JabJabOpenedMouth", "GaveFishToJabJab", "HavePlayedEvent.Dm_Zora_0010"];
const STEP_NAMES = ["Step_Get_StoneOfWater", "Get_StoneOfWater"];
const DEKU_OPEN = "KokiriForest_Npc_Kokiri_Mido_Child_Blocker";

const frame = (): Promise<number> => new Promise((resolve) => { const s = update.on((f: { dt: number }) => { s.off(); resolve(f.dt); }); });
async function seconds(n: number, each?: (elapsed: number) => void): Promise<void> {
  let t = 0;
  while (t < n) { t += await frame(); each?.(t); }
}
const say = (text: string): void => log.info(`jabu drive: ${text}`);
const fmt = (p: readonly number[]): string => p.map((v) => v.toFixed(1)).join(" ");
const where = (): string => { const p = player.state()?.position; return p ? fmt([p.x, p.y, p.z]) : "?"; };

function step(): string {
  for (const n of STEP_NAMES) {
    try { if (flags.has(n)) return `${n}=${flags.enumValue(n)}`; } catch { /* the next name */ }
  }
  return "story step unknown";
}
function mouthFlags(): string {
  return MOUTH.map((n) => { try { return `${n}=${flags.has(n) ? flags.get(n) : "?"}`; } catch (e) { return `${n}:${String(e)}`; } }).join(" ");
}

async function settle(map: string, need = 3): Promise<boolean> {
  let s = 0;
  for (let k = 0; k < 60 * 90 && s < need; k++) {
    const dt = await frame();
    const st = state();
    s = st.mode === "play" && !st.loading && st.map === map ? s + dt : 0;
  }
  return s >= need;
}
async function go(map: string): Promise<boolean> {
  let r: { done: boolean; why?: string | null } = { done: false };
  for (let tries = 0; tries < 4 && !r.done; tries++) {
    if (tries) await seconds(9);
    r = await travel(map).catch((e) => ({ done: false, why: String(e) }));
  }
  const ok = await settle(map);
  say(`travel ${map}: ${JSON.stringify(r)}, in ${state().map}`);
  return ok;
}
/** play again after a movie or a talk: A asked of the runner while it lasts */
async function inPlay(): Promise<boolean> {
  for (let k = 0; k < 30 && state().mode !== "play"; k++) {
    say(`in ${state().mode}: A`);
    say("PRESS_A 4");
    await seconds(6);
  }
  return state().mode === "play";
}
async function put(at: V3): Promise<boolean> {
  await inPlay();
  // (far moves in hops of 12 m, a second each, high enough to land: the ground streams in around Link, and a long
  //  jump lands him where none is yet, through the floor)
  for (let hop = 0; hop < 40; hop++) {
    const p = player.state()?.position;
    if (!p) break;
    const d = Math.hypot(at[0] - p.x, at[2] - p.z);
    if (d <= 12) break;
    const k = 12 / d, y = Math.max(p.y, at[1]) + 2;
    let ok = false;
    for (let f = 0; f < 120 && !ok; f++) { await frame(); ok = setPosition({ x: p.x + (at[0] - p.x) * k, y, z: p.z + (at[2] - p.z) * k }); }
    await seconds(1);
  }
  let ok = false;
  for (let k = 0; k < 600 && !ok; k++) { await frame(); ok = setPosition({ x: at[0], y: at[1], z: at[2] }); }
  await seconds(1.5);
  say(`put at ${fmt(at)}: ${ok}, now at ${where()}`);
  return ok;
}
/** the runner walks Link toward (x, z) for `s` seconds; the maps he is in meanwhile, and his nearest to the point */
async function walk(key: string, to: V3, s: number): Promise<{ maps: string[]; nearest: number }> {
  say(`WALK ${key} ${to[0].toFixed(2)} ${to[2].toFixed(2)} ${s}`);
  const maps: string[] = [];
  const approach: number[] = [];
  let nearest = Infinity, tick = 0;
  await seconds(s + 3, (elapsed) => {
    if (state().map === "ZoraFountain_Child" && (tick = (tick + 1) % 30) === 0) say(`  ${key}: at ${where()}${state().mode !== "play" ? ` (${state().mode})` : ""}`);
    const st = state(), at = `${st.mode}${st.loading ? "/loading" : ""} ${st.map}`;
    if (maps[maps.length - 1] !== at) maps.push(at);
    const p = player.state()?.position;
    if (p && !st.loading) {
      const distance = Math.hypot(p.x - to[0], p.z - to[2]);
      nearest = Math.min(nearest, distance);
      if (key === "side" && elapsed >= s - 2 && elapsed <= s && st.mode === "play") approach.push(distance);
    }
  });
  if (key === "side") say(`side stop: ${approach.length >= 30 && Math.max(...approach) - Math.min(...approach) < 0.5}`);
  say(`walked ${key}: maps ${JSON.stringify(maps)}, nearest ${nearest.toFixed(2)} m, now at ${where()}`);
  return { maps, nearest };
}
async function shot(name: string): Promise<void> {
  say(`SHOT ${name}`);
  await seconds(2);
}

/** Whether the quest is past Step08 (the belly's first scene played): the fountain's open-mouth areas exist then. */
function pastStep08(): boolean | null {
  for (const n of STEP_NAMES) {
    try {
      if (!flags.has(n)) continue;
      const v = flags.enumValue(n), all = flags.enumValues(n);
      return v !== null && all.indexOf(v) > all.indexOf("Step08") && all.indexOf("Step08") >= 0;
    } catch { /* the next name */ }
  }
  return null;
}

/** Both modes observe the save's own flags. Only the control accepts a save from before the fix. */
export async function jabuDrive(part: DoorsPlan | undefined, fish = true): Promise<void> {
  say(`start (${fish ? "the fish's flag as a new game has it" : "control: the save's own flags"})`);
  if (!part) { say("no doors in this seed: end"); return; }
  const dr = expandDoors(part);
  for (let k = 0; k < 7200 && (state().mode !== "play" || state().loading || !player.state()?.position); k++) await frame();
  if (state().mode !== "play" || state().loading || !player.state()?.position) { say("no player in play: end"); return; }
  // where his belly is led from, and where his mouth leads
  const toBelly = dr.p.find(([file, , dyn]) => /_Child_Static\./.test(file) && dyn.NextBancParamNameChild === "InsideJabuJabuBelly");
  const mouth = dr.p.find(([file]) => file.includes("/ZoraFountain_Child_Static."));
  say(`the belly's door: ${toBelly ? `${toBelly[0]} ${toBelly[1]}` : "none"}; his mouth leads to ${mouth ? String(mouth[2].NextBancParamNameChild) : "his own belly"}`);
  say(`as loaded: ${mouthFlags()}; ${step()}`);
  if (!mouth) { say("end"); return; }
  say(`child: ${JSON.stringify(await setAge("child").catch((e) => ({ why: String(e) })))}`);
  await seconds(2);
  // 1. Step09: through the door that leads into his belly (its first scene), as the owner did
  const past = pastStep08();
  say(`past Step08: ${past}`);
  if (toBelly && !past) {
    const map = mapOf(toBelly[0].replace(/_Static\.bcett\.byml\.zs$/, ""));
    if (await go(map)) {
      if (map === "KokiriForest_Child") {
        // (Mido out of the way only: the forest exit's state starts its own scene, which ends in Hyrule Field)
        say(`Mido aside: ${(() => { try { return flags.set(DEKU_OPEN, 0); } catch (e) { return String(e); } })()}`);
      }
      await seconds(2);
      await inPlay();
      const all = (await read.placements(map)) ?? [];
      const p = all.find((x) => x.file === toBelly[0] && x.id === toBelly[1]);
      if (p) {
        const at: V3 = [p.position[0], p.position[1], p.position[2]];
        say(`the belly's door at ${fmt(at)}`);
        const close = all.filter((q) => Math.hypot(q.position[0] - at[0], q.position[2] - at[2]) < 40 && !/^(Land_|Obj_Grass|Obj_Flower|BGM_|Se_)/.test(q.actor));
        for (const q of close.slice(0, 40)) say(`near the door: ${q.actor} ${fmt(q.position)}`);
        // (the door's actor hangs over the way in: Link starts where he comes out (the StartPos nearest the door), on the
        //  ground, and walks through the door's Area and on, away from the StartPos)
        const start = close.filter((q) => q.actor === "StartPos").sort((u, v) => Math.hypot(u.position[0] - at[0], u.position[2] - at[2]) - Math.hypot(v.position[0] - at[0], v.position[2] - at[2]))[0];
        const area = close.filter((q) => q.actor === "Area").sort((u, v) => Math.hypot(u.position[0] - at[0], u.position[2] - at[2]) - Math.hypot(v.position[0] - at[0], v.position[2] - at[2]))[0];
        say(`start ${start ? fmt(start.position) : "none"}, area ${area ? fmt(area.position) : "none"}`);
        if (start && area) {
          const s0: V3 = [start.position[0], start.position[1] + 0.3, start.position[2]];
          const dx = area.position[0] - s0[0], dz = area.position[2] - s0[2], n = Math.hypot(dx, dz) || 1;
          for (let tries = 0; tries < 3 && state().map === map; tries++) {
            await put(s0);
            await shot(`deku-${tries}`);
            const w = await walk(`belly door ${tries}`, [area.position[0] + dx / n * 6, area.position[1], area.position[2] + dz / n * 6], 8);
            if (w.maps.some((m) => !m.endsWith(` ${map}`))) break;
          }
        }
        for (let k = 0; k < 60 * 60 && state().map !== "InsideJabuJabuBelly"; k++) await frame();
        if (state().map === "InsideJabuJabuBelly") {
          say(`in the belly (${state().mode}): A through its first scene`);
          await inPlay();
          await seconds(5);
          say(`in the belly: ${step()}; ${mouthFlags()}`);
        } else say(`never in the belly (in ${state().map})`);
      } else say("the belly's door not found");
    }
  }
  // 2. Zora's Fountain
  if (!(await go("ZoraFountain_Child"))) { say("never at the fountain: end"); return; }
  await seconds(3);
  say(`at the fountain: ${mouthFlags()}; ${step()}; Link at ${where()}`);
  await shot("fountain-arrive");
  const places = (await read.placements("ZoraFountain_Child")) ?? [];
  const door = places.find((x) => x.file === mouth[0] && x.id === mouth[1]);
  const jabu = places.find((x) => /JabuJabu/.test(x.actor) && /^Npc_/.test(x.actor)) ?? places.find((x) => /JabuJabu/.test(x.actor));
  if (!door || !jabu) { say(`not found: door ${!!door}, Jabu-Jabu ${!!jabu}: end`); return; }
  const trig: V3 = [door.position[0], door.position[1], door.position[2]], body: V3 = [jabu.position[0], jabu.position[1], jabu.position[2]];
  say(`his door ${fmt(trig)}; ${jabu.actor} at ${fmt(body)}`);
  for (const x of places.filter((q) => Math.hypot(q.position[0] - trig[0], q.position[2] - trig[2]) < 25)) say(`near: ${x.actor} ${fmt(x.position)}`);
  // his front: from his middle toward his door, flat
  let fx = trig[0] - body[0], fz = trig[2] - body[2];
  const n = Math.hypot(fx, fz) || 1;
  fx /= n; fz /= n;
  // The side stops Link about 10 m from the middle. Starting at 8 m can put him inside the body.
  const side: V3 = [body[0] - fz * 16, body[1], body[2] + fx * 16];
  if (!await put(side)) { say("side placement failed: end"); return; }
  await shot("side-before");
  const from = player.state()?.position;
  say(`side start: ${from ? Math.hypot(from.x - body[0], from.z - body[2]).toFixed(2) : "unknown"}`);
  const s = await walk("side", body, 8);
  await shot("side-after");
  say(`side: ${JSON.stringify({ through: s.maps.some((m) => !m.endsWith(" ZoraFountain_Child")), nearest: +s.nearest.toFixed(2) })}`);
  if (state().map !== "ZoraFountain_Child") await go("ZoraFountain_Child");
  // 2b. his front: put 14 m out, a picture, walked toward his door: the mouth should open as Link nears, and lead in
  const far: V3 = [trig[0] + fx * 14, body[1], trig[2] + fz * 14];
  if (!await put(far)) { say("front placement failed: end"); return; }
  await shot("front-far");
  say(`front, far: ${mouthFlags()}`);
  const near: V3 = [trig[0] + fx * 2, body[1], trig[2] + fz * 2];
  await walk("front-near", near, 4);
  await shot("front-near");
  await seconds(3);
  await shot("front-near-later");
  // Crossing can start on the close approach. Don't walk Link again inside the next dungeon.
  const outside = () => state().map === "ZoraFountain_Child" && state().mode === "play" && !state().loading;
  if (outside()) await walk("front-close", [trig[0] - fx * 3, body[1], trig[2] - fz * 3], 3);
  if (outside()) await shot("front-close");
  if (outside()) await walk("mouth", body, 12);
  const want = String(mouth[2].NextBancParamNameChild);
  const settled = await settle(want, 3);
  say(`settled: ${settled}`);
  await shot("arrived");
  say(`mouth: ${JSON.stringify({ want, arrived: state().map })}`);
  say(`after: ${mouthFlags()}; ${step()}`);
  say("end");
}
