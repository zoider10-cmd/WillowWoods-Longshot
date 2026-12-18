// Tests only (setting `doorDrive`): stage F seen in play. The entry takes Link to a door the seed led elsewhere and puts
// him on it (the door's placement, read.placements), and says the map he is in after; then (as an adult) to a boss room
// that leads elsewhere, on its request's placement, and says the map he arrives in and the boss doors' flag. Each step is
// a "door drive:" line; test/doors.test.ts reads them.

import { flags, state, update } from "longshot/game";
import { setAge, setPosition } from "longshot/player";
import { read } from "longshot/content";
import { travel } from "longshot/world";
import log from "longshot/log";
import { expandDoors, mapOf, outFile, type DoorsPlan } from "./doors.ts";

type Step = { key: string; map: string; file: string; id: string; adult: boolean; want: string };
const CONTROL_MAPS = ["DeathMountainTrail_Child", "KakarikoVillage_Child", "KokiriForest_Child", "ZoraFountain_Child"];

const frame = (): Promise<number> => new Promise((resolve) => { const s = update.on((f: { dt: number }) => { s.off(); resolve(f.dt); }); });
async function seconds(n: number, each?: () => void): Promise<void> {
  let t = 0;
  while (t < n) { t += await frame(); each?.(); }
}

export async function doorDrive(part: DoorsPlan | undefined, want: string): Promise<void> {
  if (!part || !want) return;
  const dr = expandDoors(part);
  const steps: Step[] = [];
  // a door of a child's map first (a new game is young Link's), then a boss room (an adult's)
  // (the child's doors first that a child walks to in the game: the Deku Tree's, Dodongo's, Jabu-Jabu's, the well's)
  const near = (file: string): number => (/KokiriForest|DeathMountain|ZoraFountain|KakarikoVillage/.test(file) ? 0 : 1);
  const doors = dr.p.filter(([file]) => /_Child_Static\./.test(file)).sort((a, b) => near(a[0]) - near(b[0])).slice(0, 2);
  doors.forEach(([file, id, dyn], n) => steps.push({ key: `door${n}`, map: mapOf(file.replace(/_Static\.bcett\.byml\.zs$/, "")), file, id, adult: false, want: String(dyn.NextBancParamNameChild) }));
  const room = dr.r.find(([file]) => file !== outFile("InsideTheDekuTree")) ?? dr.r[0];
  if (room) steps.push({ key: "boss", map: mapOf(room[0].replace(/_Static\.bcett\.byml\.zs$/, "")), file: room[0], id: room[1], adult: !room[0].includes("InsideTheDekuTree") && !room[0].includes("DodongoCavern"),
    want: dr.bm.find(([d]) => outFile(d) === room[0])?.[1] ?? "" });
  // a control first: a door of the game's own, not led elsewhere, driven the same way (does the drive itself go through?)
  const set = new Set(dr.p.map(([file, id]) => `${file}|${id}`));
  for (const map of CONTROL_MAPS) {
    const own = ((await read.placements(map, { actor: "FieldAndDungeonEntranceEventRequestActor" })) ?? []).find((p) => !set.has(`${p.file}|${p.id}`) && /_Static\./.test(p.file));
    if (own) { steps.unshift({ key: "control", map, file: own.file, id: own.id, adult: false, want: String((own.params as Record<string, unknown>).NextBancParamNameChild) }); break; }
  }
  for (let k = 0; k < 1200 && (state().mode !== "play" || state().loading); k++) await frame();
  for (const s of steps) {
    if (s.adult) log.info(`door drive: adult: ${JSON.stringify(await setAge("adult").catch((e) => ({ why: String(e) })))}`);
    for (let k = 0; k < 600 && (state().mode !== "play" || state().loading); k++) await frame();
    let r: { done: boolean; why?: string | null } = { done: false };
    for (let tries = 0; tries < 4 && !r.done; tries++) {
      // (one teleport every 8 s: the age switch is one)
      if (tries) await seconds(9);
      r = await travel(s.map).catch((e) => ({ done: false, why: String(e) }));
    }
    log.info(`door drive: ${s.key}: travel to ${s.map}: ${JSON.stringify(r)}; the seed leads to ${s.want}`);
    let settled = 0;
    for (let k = 0; k < 60 * 60 && settled < 5; k++) {
      const dt = await frame();
      const st = state();
      settled = st.mode === "play" && !st.loading && st.map === s.map ? settled + dt : 0;
    }
    if (state().map !== s.map) { log.warn(`door drive: ${s.key}: never in ${s.map} (in ${state().map})`); continue; }
    const p = ((await read.placements(s.map)) ?? []).find((x) => x.file === s.file && x.id === s.id);
    if (!p) { log.warn(`door drive: ${s.key}: ${s.id} not in ${s.map}`); continue; }
    log.info(`door drive: ${s.key}: ${s.id} ${p.actor} at ${p.position.map((v) => v.toFixed(1)).join(" ")}: ${JSON.stringify(p.params)}`);
    let put = false;
    for (let k = 0; k < 600 && !put; k++) { await frame(); put = setPosition({ x: p.position[0], y: p.position[1] + 0.1, z: p.position[2] }); }
    log.info(`door drive: ${s.key}: put ${put}`);
    const seen: string[] = [];
    await seconds(90, () => {
      const st = state(), at = `${st.mode}${st.loading ? "/loading" : ""} ${st.map}`;
      if (seen[seen.length - 1] !== at) { seen.push(at); log.info(`door drive: ${s.key}: now ${at}${dr.bf ? ` (${dr.bf} ${flags.has(dr.bf) ? flags.get(dr.bf) : "?"})` : ""}`); }
    });
    log.info(`door drive: ${s.key}: ended in ${state().map}: ${JSON.stringify([s.want, seen.some((x) => x.endsWith(` ${s.want}`) || x.includes(` ${s.want}_`))])}`);
  }
  log.info("door drive: end");
}
