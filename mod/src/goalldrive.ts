// Tests only (the setting trackerShots' "goall"): Go there to every check with a kept place, one by one, as the
// tracker's button takes Link (goto.ts), young Link's checks first, then the adult's after the age switch (as the door
// drive switches it). Each check's line says where he landed 2 s after he was put: the map, how far from the place
// asked (across and up or down), whether he is in the air (falling), his hearts, and the seconds it took; a line
// "FAIL" when he is not there on the ground (a wall pushed him out, he fell or sank, the map is another), or the Go there
// did not end with him put. The owner, 2026-12-12: "run some tests on the tracker menu for other problems players may
// run into"; Go there for every check, both ages.

import { state, update } from "longshot/game";
import player, { setAge } from "longshot/player";
import log from "longshot/log";
import { tracked } from "./checkspage.tsx";
import { goThere, onGoEnd, placeOf, inFolder, type GoEnd } from "./goto.ts";
import type { Check } from "./checks.ts";

const LOOK = 2;        // (seconds after he is put that where he stands is read)
const GAP = 0.5;       // (seconds between one check's line and the next Go there)
const NEAR = 1.5;      // (metres: put farther than this across, or up or down, is a FAIL)

type Pos = { x: number; y: number; z: number };
const where = (): Pos | null => { try { return player.state()?.position ?? null; } catch { return null; } };
const air = (): boolean => { try { const a = player.state()?.airPeakY; return a !== null && a !== undefined; } catch { return false; } };
const life = (): number | null => { try { return player.state()?.life ?? null; } catch { return null; } };

/** The checks for an age, by folder (one travel a folder), Link's own folder first */
export function goOrder(cs: readonly Check[], age: "child" | "adult", here: string | null): Check[] {
  const mine = cs.filter((c) => !!placeOf(c) && c.ages.includes(age === "child" ? "C" : "A"));
  const folders = [...new Set(mine.map((c) => c.folder))].sort((a, b) => Number(inFolder(here, b)) - Number(inFolder(here, a)) || a.localeCompare(b));
  return folders.flatMap((f) => mine.filter((c) => c.folder === f));
}

export function goAllDrive(): void {
  const all = tracked.all();
  const noPlace = all.filter((c) => !placeOf(c));
  log.info(`goall: ${all.length} checks, ${noPlace.length} with no place${noPlace.length ? `: ${noPlace.map((c) => `${c.area}: ${c.name}`).join("; ")}` : ""}`);
  const ages: ("child" | "adult")[] = state().age === "adult" ? ["adult", "child"] : ["child", "adult"];
  let ai = 0, list: Check[] = [], i = -1, t = 0, phase: "next" | "going" | "look" | "gap" | "age" = "next";
  let ended: GoEnd | null = null, life0: number | null = null;
  const fails: string[] = [], tally = { ok: 0, fail: 0 };
  const startAge = (): void => {
    list = goOrder(all, ages[ai], state().map ?? null);
    i = -1;
    log.info(`goall: ${ages[ai]}: ${list.length} checks with a place for this age, ${new Set(list.map((c) => c.folder)).size} maps`);
  };
  startAge();
  onGoEnd((e) => { ended = e; });
  const sub = update.on((f: { dt: number }) => {
    t += f.dt;
    if (phase === "next") {
      i++;
      if (i >= list.length) {
        ai++;
        if (ai >= ages.length) {
          sub.off(); onGoEnd(null);
          log.info(`goall: done: ${tally.ok} ok, ${tally.fail} FAIL${fails.length ? `: ${fails.join("; ")}` : ""}`);
          return;
        }
        phase = "age"; t = 0;
        log.info(`goall: switching to ${ages[ai]}`);
        setAge(ages[ai]).then((r) => log.info(`goall: age: ${JSON.stringify(r)}`), (e) => log.warn(`goall: age: ${e}`));
        return;
      }
      const c = list[i];
      ended = null; life0 = life(); t = 0;
      if (!goThere(c)) {
        // (refused at once: the reason was said; a moment, then once again, then the next)
        tally.fail++; fails.push(`${ages[ai]} ${c.area}: ${c.name} (refused at once)`);
        log.warn(`goall: FAIL ${ages[ai]} ${i + 1}/${list.length} ${c.area}: ${c.name}: refused at once (in ${state().map}, ${state().mode})`);
        phase = "gap"; t = 0;
        return;
      }
      phase = "going";
      return;
    }
    if (phase === "age") {
      // (the switch is a map change of its own: in play again, settled, then the next age's list)
      const st = state();
      // (12 s at least: the game takes one travel every 8 s, and the switch was one)
      if (t > 12 && st.mode === "play" && !st.loading && st.age === ages[ai]) { startAge(); phase = "next"; return; }
      if (t > 90) { log.warn(`goall: the age switch to ${ages[ai]} not seen in 90 s (age ${st.age})`); startAge(); phase = "next"; }
      return;
    }
    if (phase === "going") {
      if (!ended) return;
      const c = list[i], e = ended as GoEnd;
      if (!e.ok) {
        tally.fail++; fails.push(`${ages[ai]} ${c.area}: ${c.name} (${e.why})`);
        log.warn(`goall: FAIL ${ages[ai]} ${i + 1}/${list.length} ${c.area}: ${c.name}: not put: ${e.why} after ${e.seconds.toFixed(1)} s`);
        phase = "gap"; t = 0;
        return;
      }
      phase = "look"; t = 0;
      return;
    }
    if (phase === "look") {
      if (t < LOOK) return;
      const c = list[i], p = where(), st = state(), e = ended as GoEnd;
      const at = placeOf(c)!.at;
      const across = p ? Math.hypot(p.x - at[0], p.z - at[2]) : NaN, dy = p ? p.y - at[1] : NaN, up = air(), l = life();
      const bad = [
        !inFolder(st.map, c.folder) ? `in ${st.map}` : "",
        !p ? "no position" : "",
        across > NEAR ? `${across.toFixed(1)} m across` : "",
        Math.abs(dy) > NEAR ? `${dy > 0 ? "up" : "down"} ${Math.abs(dy).toFixed(1)} m` : "",
        up ? "in the air" : "",
        l !== null && life0 !== null && l < life0 ? `hurt ${life0 - l}/4 hearts` : "",
        st.mode !== "play" ? st.mode : "",
      ].filter(Boolean);
      const line = `${ages[ai]} ${i + 1}/${list.length} ${c.area}: ${c.name}: ${e.seconds.toFixed(1)} s, in ${st.map}, ${p ? `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}` : "?"} (asked ${at.map((v) => v.toFixed(1)).join(" ")}; ${across.toFixed(2)} m across, ${dy.toFixed(2)} up)`;
      if (bad.length) { tally.fail++; fails.push(`${ages[ai]} ${c.area}: ${c.name} (${bad.join(", ")})`); log.warn(`goall: FAIL ${line}: ${bad.join(", ")}`); }
      else { tally.ok++; log.info(`goall: ok ${line}`); }
      phase = "gap"; t = 0;
      return;
    }
    if (phase === "gap" && t >= GAP) phase = "next";
  });
}
