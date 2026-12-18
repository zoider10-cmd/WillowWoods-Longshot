// Tests only (setting `dropsDrive`): stage B seen in the game. The entry takes Link to a Gold Skulltula of the plan,
// kills it (actors.damage, as the willow-woods mod's item tests did), says what it dropped, puts Link on the drop and
// says what was granted; then to a lying piece that shows another item: what stands there, Link put on it, what was
// granted (the swap, src/swaps.ts, says the rest). Each step a "drops drive: " line; the drops test reads them.

import { state, update } from "longshot/game";
import player, { setPosition } from "longshot/player";
import { alive, damage, damaged, info, list, setRotation } from "longshot/actors";
import { read } from "longshot/content";
import { travel } from "longshot/world";
import { granted, held } from "longshot/items";
import { lookOf, pickOf } from "./pickswap.ts";
import { state as cameraState } from "longshot/camera";
import log from "longshot/log";

type V3 = [number, number, number];
export interface DropTarget { readonly kind: "skull" | "piece" | "container"; readonly map: string; readonly id: string; readonly want: string; readonly item?: string }

const say = (s: string): void => log.info(`drops drive: ${s}`);
/** Link's life, most life and pieces held: a heart container's or a piece's take seen in them. */
function lifeSaid(): string {
  const p = player.state();
  let pieces: number | null = null;
  try { pieces = held("Obj_Heart_Piece"); } catch { pieces = null; }
  return `life ${p?.life ?? "?"}/${p?.maxLife ?? "?"}, pieces ${pieces ?? "?"}`;
}
/** The Gold Skulltula count two ways: the player's (player.state().skulltulas) and the pouch's tokens held. A pick-up is
 *  a copy of the token (w2b11: held() of one read the tokens' 20 plus it), so its take and take-back are watched. */
function tokensSaid(): string {
  let tokens: number | null = null;
  try { tokens = held("Item_Token_Gold"); } catch { tokens = null; }
  return `skulltulas ${player.state()?.skulltulas ?? "?"}, tokens held ${tokens ?? "?"}`;
}
/** The map the drive goes to and back from, to see a look taken come back (or not) when its map is made again. */
export const AWAY_MAP = "KokiriForest_Child";
const near = (p: V3, r: number) => list({ near: { position: { x: p[0], y: p[1], z: p[2] }, within: r }, nearest: true, limit: 128 });

/** The targets' positions read (read.placements), then each driven in turn. */
export async function dropsDrive(targets: readonly DropTarget[]): Promise<void> {
  const at = new Map<string, V3>();
  for (const m of new Set(targets.map((t) => t.map))) {
    for (const p of (await read.placements(m)) ?? []) at.set(`${m}|${p.id}`, [p.position[0], p.position[1], p.position[2]]);
  }
  const got: string[] = [];
  // (a hit on Link said with what dealt it: w2b10's start 2 began its first Skulltula at 5 of 12 quarters)
  damaged.on((e) => { if (/^Player/.test(e.file || e.type)) say(`Link hit: ${e.amount} quarters, life ${e.life} after, by ${e.sourceType ?? e.sourceKind ?? "?"}${e.damageType ? ` (${e.damageType})` : ""}`); });
  granted.on((e) => { got.push(e.item); say(`granted ${e.item} x${e.count} (${e.reason}${e.mod ? `, mod ${e.mod}` : ""}${e.key ? `, key ${e.key}` : ""})`); });
  let i = 0, phase = "go", t = 0, settled = 0, asked = false, hits = 0;
  let seen = new Set<string>(), dropKey: string | null = null, dropFile: string | null = null, g0 = 0, held0: number | null = null, waited = 0;
  // (a piece: the camera's way along the ground, Link walked in along it; w2b9: Link put on the look took nothing)
  let fwd: [number, number] = [0, 1], lookKey: string | null = null;
  const next = (why: string): void => {
    say(`${targets[i].kind} ${targets[i].id}: ${why}`);
    i++; phase = "go"; t = 0; settled = 0; asked = false; hits = 0; dropKey = null; dropFile = null; held0 = null; waited = 0; lookKey = null;
    if (i >= targets.length) { say(`at the end: ${tokensSaid()}`); say("end"); }
  };
  say(`${targets.length} targets`);
  if (!targets.length) { say("end"); return; }
  const sub = update.on((f: { dt: number }) => {
    if (i >= targets.length) { sub.off(); return; }
    const g = targets[i], st = state(), pos = at.get(`${g.map}|${g.id}`);
    t += f.dt;
    if (!pos) { next("not in its map's placements"); return; }
    if (st.mode !== "play" || st.loading) {
      settled = 0;
      // (a get-item message waits for a button: said once a second, the game test presses A on each line; a cap)
      if (!st.loading && (phase === "take" || phase === "drop" || phase === "linger" || phase === "walk" || phase === "nextTo" || phase === "boss" || phase === "again")) {
        waited += f.dt;
        if (Math.floor(waited) !== Math.floor(waited - f.dt)) say(`waiting in ${st.mode} (${Math.floor(waited)} s)`);
        if (waited > 60) next(`held in ${st.mode} for 60 s`);
      }
      return;
    }
    if (phase === "go") {
      if (st.map !== g.map) {
        if (!asked) { asked = true; travel(g.map).then((r) => { if (!r.done) { say(`travel: ${r.why}`); asked = false; } }, (e) => say(`travel: ${e}`)); }
        if (t > 90) next("never got to its map");
        return;
      }
      settled += f.dt;
      if (settled < 5) return;
      const to: V3 = g.kind === "skull" ? [pos[0] + 1.5, pos[1], pos[2]] : [pos[0], pos[1] + 0.3, pos[2]];
      if (g.kind !== "skull") {
        const there = near(pos, 2).map((a) => a.file ?? a.type);
        say(`${g.kind} ${g.id}: stands there: ${there.slice(0, 8).join(", ")} (the seed's ${g.want}); ${lifeSaid()}`);
      }
      if (!setPosition({ x: to[0], y: to[1], z: to[2] })) { if (t > 90) next("never put"); return; }
      say(`${g.kind} ${g.id}: Link put at ${to.map((v) => v.toFixed(1)).join(" ")}`);
      phase = g.kind === "skull" ? "kill" : g.kind === "container" ? "boss" : "take"; t = 0; g0 = got.length;
      return;
    }
    if (phase === "boss") {
      // (a boss's Heart Container stands once its boss falls: the boss near killed as a Skulltula is, then its look
      //  waited for, 40 s at most; the get scenes answered with A)
      if (t < 3) return;
      const look = near(pos, 4).find((a) => lookOf(a.file ?? "") !== null || /Heart_Container/.test(a.file ?? ""));
      if (look) { say(`container ${g.id}: ${look.file} stands there; ${lifeSaid()}, ${tokensSaid()}`); phase = "take"; t = 0; g0 = got.length; return; }
      const boss = near(pos, 40).find((a) => /Boss|Gohma|Dodongo|Barinade|Phantom|Volvagia|Morpha|Bongo|Twinrova/.test(`${a.type} ${a.file ?? ""}`) && alive(a.actor));
      const me = list({ type: "Player", limit: 1 })[0];
      if (boss && me && t > 3 + hits * 0.5 && hits < 80) {
        let life = "?";
        try { const i = info(boss.actor); life = i ? `${i.life}/${i.maxLife}` : "no info"; } catch (e) { life = `info: ${e}`; }
        if (hits % 10 === 0) say(`container ${g.id}: ${boss.file ?? boss.type} hit ${hits + 1}, life ${life} before`);
        damage(boss.actor, 10, me.actor);
        hits++;
      }
      if (t > 90) next(`no container stood there in 90 s (${hits} hits on ${boss ? boss.file ?? boss.type : "no boss near"}); ${lifeSaid()}`);
      return;
    }
    if (phase === "take" && g.kind !== "skull" && t >= 1 && t - f.dt < 1) {
      // (a second after the teleport: where Link is and what stands near the piece, loaded now)
      const me = player.state()?.position ?? null;
      say(`piece ${g.id}: Link at ${me ? [me.x, me.y, me.z].map((v) => v.toFixed(1)).join(" ") : "?"}; near: ${near(pos, 3).map((a) => `${a.file ?? a.type}@${a.position ? [a.position.x, a.position.y, a.position.z].map((v) => v.toFixed(1)).join(",") : "?"}`).slice(0, 8).join(" ") || "nothing"}`);
      // (the look's pouch and how it is taken, as the game serves them: the game's piece is taken with A, its
      //  AttentionSender PickUpItem (Item_Catch), not on touch as a token (AutoPickUpItem))
      const look = near(pos, 2).find((a) => /_Look\d+$|Heart_(Piece|Container)/.test(a.file ?? ""));
      lookKey = look?.key ?? null;
      for (const c of ["PouchContent", "AttentionSender"]) {
        const file = look?.file;
        if (!file) { say(`piece ${g.id}: no look near to read`); break; }
        void read.component(file, c).then((v) => say(`piece ${g.id}: ${file} ${c} ${JSON.stringify(v).slice(0, 500)}`),
          (e) => say(`piece ${g.id}: ${file} ${c} not read: ${e}`));
      }
    }
    if (phase === "take" && g.kind !== "skull") {
      if (t < 3) return;
      if (got.length > g0) { next(`granted ${got.slice(g0).join(", ")} with Link put on it; ${lifeSaid()}`); return; }
      // (nothing with Link on it: a standing piece is taken with a button, the owner: "Standing piece of hearts
      //  require a button press to collect" (its AttentionSender PickUpItem, Item_Catch; a token's AutoPickUpItem).
      //  Link put 1 m from it, along the camera's way, turned to face it, what Navi attends said, A pressed by the
      //  game test; then, nothing still, walked in from 3 m with the stick up)
      const cam = cameraState();
      if (cam) {
        const dx = cam.target.x - cam.position.x, dz = cam.target.z - cam.position.z, n = Math.hypot(dx, dz);
        if (n > 0.01) fwd = [dx / n, dz / n];
      }
      if (!setPosition({ x: pos[0] - 1 * fwd[0], y: pos[1] + 0.3, z: pos[2] - 1 * fwd[1] })) return;
      phase = "nextTo"; t = 0; g0 = got.length;
      return;
    }
    if (phase === "nextTo") {
      const me = list({ type: "Player", limit: 1 })[0];
      // (yaw toward the piece: atan2(x, z) in degrees, the game's way read back below)
      const yaw = Math.atan2(fwd[0], fwd[1]) * 180 / Math.PI;
      if (t < 1) { if (me) setRotation(me.actor, { yaw, pitch: 0, roll: 0 } as never); return; }
      if (t - f.dt < 1) {
        let rot = "?", att = "none";
        try { const r = me ? info(me.actor)?.rotation : null; rot = r ? JSON.stringify(r) : "?"; } catch (e) { rot = `${e}`; }
        try { const a = player.attention(); att = a ? `${a.target.file ?? a.target.type} kind ${a.kind}` : "none"; } catch (e) { att = `${e}`; }
        const p = player.state()?.position ?? null;
        say(`${g.kind} ${g.id}: ${lifeSaid()}, ${tokensSaid()} before; 1 m from it (camera's way ${fwd.map((v) => v.toFixed(2)).join(", ")}), Link at ${p ? [p.x, p.y, p.z].map((v) => v.toFixed(1)).join(" ") : "?"}, turned to yaw ${yaw.toFixed(0)} (reads ${rot}); Navi attends ${att}`);
        say(`${g.kind} ${g.id}: beside it, A now`);
        return;
      }
      if (t < 8) return;
      const there = lookKey ? list({ key: lookKey }).length > 0 : null;
      const line = `A pressed 1 m from it: granted ${got.slice(g0).join(", ") || "nothing"}; the look ${there === null ? "?" : there ? "still there" : "gone"}; ${lifeSaid()}, ${tokensSaid()}`;
      // (taken: then away to AWAY_MAP and back, its map made again: the look must be gone, and A there gives nothing)
      if (got.length > g0) { say(`${g.kind} ${g.id}: ${line}`); phase = "away"; t = 0; asked = false; return; }
      say(`${g.kind} ${g.id}: ${line}`);
      if (!setPosition({ x: pos[0] - 3 * fwd[0], y: pos[1] + 0.3, z: pos[2] - 3 * fwd[1] })) { next(`${line}; not put back for the walk`); return; }
      say(`${g.kind} ${g.id}: walk in: Link 3 m back along the camera, stick up 2 s`);
      phase = "walk"; t = 0;
      return;
    }
    if (phase === "away" || phase === "back") {
      const to = phase === "away" ? AWAY_MAP : g.map;
      if (st.map !== to) {
        if (!asked) { asked = true; say(`${g.kind} ${g.id}: to ${to}`); travel(to).then((r) => { if (!r.done) { say(`travel: ${r.why}`); asked = false; } }, (e) => say(`travel: ${e}`)); }
        if (t > 90) next(`never got to ${to}`);
        settled = 0;
        return;
      }
      settled += f.dt;
      if (settled < 5) return;
      if (phase === "away") { phase = "back"; t = 0; asked = false; settled = 0; return; }
      const looks = near(pos, 3).filter((a) => lookOf(a.file ?? "") !== null);
      say(`${g.kind} ${g.id}: back, its map made again: ${looks.length ? `the look stands: ${looks.map((a) => a.file).join(", ")}` : "no look stands there"}; ${lifeSaid()}`);
      if (!setPosition({ x: pos[0] - 1 * fwd[0], y: pos[1] + 0.3, z: pos[2] - 1 * fwd[1] })) return;
      say(`${g.kind} ${g.id}: beside it, A now`);
      phase = "again"; t = 0; g0 = got.length;
      return;
    }
    if (phase === "again") {
      if (t < 8) return;
      const looks = near(pos, 3).filter((a) => lookOf(a.file ?? "") !== null);
      next(`after its map was made again, A pressed 1 m from it: granted ${got.slice(g0).join(", ") || "nothing"}; ${looks.length ? "the look still stands" : "no look stands"}; ${lifeSaid()}`);
      return;
    }
    if (phase === "walk") {
      if (t < 5) return;
      const me = player.state()?.position ?? null;
      const there = lookKey ? list({ key: lookKey }).length > 0 : null;
      next(`walked in: granted ${got.slice(g0).join(", ") || "nothing"}; Link at ${me ? [me.x, me.y, me.z].map((v) => v.toFixed(1)).join(" ") : "?"}, ${me ? Math.hypot(me.x - pos[0], me.z - pos[2]).toFixed(1) : "?"} m from it; the look ${there === null ? "?" : there ? "still there" : "gone"}; ${lifeSaid()}`);
      return;
    }
    if (phase === "kill") {
      if (t < 2) return;
      const s = near(pos, 6).find((a) => /Skulltula_Gold/.test(`${a.type} ${a.file ?? ""}`));
      if (hits === 0) {
        seen = new Set(near(pos, 12).map((a) => a.key));
        let tod: unknown = null;
        try { tod = (state() as { timeOfDay?: unknown }).timeOfDay ?? null; } catch { tod = null; }
        say(`skull ${g.id}: ${s ? `found (${s.file})` : "none near its place"}; time of day ${tod}`);
      }
      if (!s) { phase = "drop"; t = 0; return; }
      const me = list({ type: "Player", limit: 1 })[0];
      if (me && t > 2 + hits * 0.5) {
        // (its life, most life and state each hit: a hit at or above the life is a kill, actors.damage)
        let life = "?";
        try { const i = info(s.actor); life = i ? `${i.life}/${i.maxLife}, alive ${alive(s.actor)}` : "no info"; } catch (e) { life = `info: ${e}`; }
        const queued = damage(s.actor, 10, me.actor);
        say(`skull ${g.id}: hit ${hits + 1}: life ${life} before; queued ${queued}`);
        hits++;
      }
      if (hits > 30) next("never died");
      return;
    }
    if (phase === "drop") {
      if (t < 1.5) return;
      const fresh = near(pos, 12).filter((a) => !seen.has(a.key));
      const d = fresh.find((a) => (a.file ?? "").endsWith(g.want)) ?? fresh.find((a) => /^(Obj|Item|Weapon|TBox)_/.test(a.file ?? ""));
      if (!d && t < 6) return;
      say(`skull ${g.id}: new near: ${fresh.map((a) => a.file ?? a.type).slice(0, 10).join(", ") || "nothing"}`);
      say(`skull ${g.id}: dropped ${d?.file ?? "nothing"} (the plan's pick-up ${g.want})`);
      if (got.length > g0) { next(`taken as it fell: ${got.slice(g0).join(", ")}`); return; }
      if (!d?.position) { next("no drop to take"); return; }
      dropKey = d.key; dropFile = d.file ?? null;
      const item = g.item ?? null;
      try { held0 = item ? held(item) : null; } catch { held0 = null; }
      say(`skull ${g.id}: before the take: ${tokensSaid()}`);
      if (setPosition({ x: d.position.x, y: d.position.y + 0.2, z: d.position.z })) { phase = "take"; t = 0; }
      return;
    }
    if (phase === "take") {
      // (a pick-up of the mod's taken is swapped for the item once its scene is over, pickswap.ts: wait for the item)
      if (t < 12 && !got.slice(g0).some((x) => pickOf(x) === null)) return;
      if (t < 4) return;
      const still = dropKey ? list({ key: dropKey }).length > 0 : false;
      if (g.item) {
        let h: number | null = null;
        try { h = held(g.item); } catch { h = null; }
        say(`${g.kind} ${g.id}: ${g.item} held ${held0 ?? "?"} -> ${h ?? "?"}; ${tokensSaid()}`);
      }
      if (dropFile) {
        // (the pick-up's pouch as the game serves it: the token's paths with the item's values, drops.ts pouchSets;
        //  its name kept here: next() below clears dropFile before the read settles, w2b4's "pick-up null")
        const f = dropFile;
        void read.component(f, "PouchContent").then((c) => say(`pick-up ${f}: PouchContent ${JSON.stringify(c).slice(0, 600)}`),
          (e) => say(`pick-up ${f}: PouchContent not read: ${e}`));
      }
      const line = `granted ${got.slice(g0).join(", ") || "nothing"}${dropKey ? `; the drop ${still ? "still there" : "gone"}` : ""}; life ${player.state()?.life ?? "?"}`;
      // (a drop still there after it was taken (w2b5b's Pick17): watched 6 s more, Link on it, for a second take)
      if (still && dropKey) { say(`${g.kind} ${g.id}: ${line}`); phase = "linger"; t = 0; g0 = got.length; return; }
      next(line);
      return;
    }
    if (phase === "linger") {
      if (t < 6) return;
      const there = dropKey ? list({ key: dropKey }) : [];
      next(`after 6 s more: the drop ${there.length ? `still there${there[0].position ? ` at ${[there[0].position.x, there[0].position.y, there[0].position.z].map((v) => v.toFixed(1)).join(" ")}` : ""}` : "gone"}; granted since ${got.slice(g0).join(", ") || "nothing"}`);
    }
  });
}
