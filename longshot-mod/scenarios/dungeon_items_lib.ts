// The dungeon item tests (2026-12-09, the owner: "verify dungeon items work in every spot ... the keyring, compass, map,
// boss keys, and small keys without the keyring. Check their sizes"). A dungeon item may lie in a chest, a pot or a Gold
// Skulltula (rando_seed.py drop_holds: never a piece, a shelf or a gift). Each spot: Link taken to it, the item got,
// pictured lying beside Link (its size against his) and held up, then the dungeons' count (scn_lib.ts didWhat) and the
// Checks page's mark. Shared by scn_dungeon-items.ts (small keys, Boss Keys, maps, compasses) and
// scn_dungeon-items-rings.ts (key rings).
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import player, { setPosition } from "longshot/player";
import { control, go, holdings, judges, look, note, press, pressUntil, put, release, shot, soft, turn, until, wait, type Holdings, type Step } from "./scn_lib.ts";

export type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face?: [number, number, number]; potActor?: string };

const me = () => list({ type: "Player", limit: 1 })[0];
const around = (q: { x: number; y: number; z: number } | undefined, within: number) =>
  q ? list({ near: { position: q, within }, nearest: true, limit: 128 }) : [];
const DROP = /^(Item|Weapon|Armor|TBox|Tbox|Obj_ArrowBundle)_?/;
export type Drop = { key: string; file: string; position?: { x: number; y: number; z: number } };

/** a step about the drop, passed at once when there is none to see: Link took it already (a pot's drop lands where he
 *  stands; the overnight run 2026-12-09 counted those as misses while the item had come) */
function ifDrop(drop: () => Drop | null, s: Step): Step {
  const there = () => { const d = drop(); return !!(d && list({ key: d.key })[0]); };
  return { ...s, start: s.start && (() => (there() ? s.start!() : undefined)), done: () => (!there() ? true : s.done ? s.done() : true) };
}

/** the size picture: Link put 0.9 m from the drop, the camera 2.2 m back from it, so both are in it */
function sizeShot(label: string, item: string, drop: () => Drop | null): Step[] {
  return [
    soft(ifDrop(drop, put(() => { const d = drop() && list({ key: drop()!.key })[0]; return d?.position ? [d.position.x + 0.9, d.position.y, d.position.z] : null; }, "beside the drop"))),
    wait(1),
    soft(ifDrop(drop, look(() => { const d = drop() && list({ key: drop()!.key })[0]; return d?.position ? [d.position.x + 0.45, d.position.y + 0.3, d.position.z] : null; }, `${label}: the drop and Link`, 2.2, 0.5))),
    wait(0.7), shot(`${item}-${label.split(" ")[0]}-size`), release(),
    note(`${label}: what lies there`, () => { const d = drop(); return d ? [d.file, d.position && [+d.position.x.toFixed(1), +d.position.y.toFixed(1), +d.position.z.toFixed(1)]] : "nothing"; }),
  ];
}

/** Link slid into the drop until it is gone (a pick-up needs Link to move into it), its words pressed through */
export function pickUp(label: string, drop: () => Drop | null): Step[] {
  return [
    soft(ifDrop(drop, put(() => { const d = drop() && list({ key: drop()!.key })[0]; return d?.position ? [d.position.x + 1.2, d.position.y + 0.2, d.position.z] : null; }, "1.2 m from the drop"))),
    wait(1),
    soft({ say: `${label}: Link slid into the drop`, done: () => {
      const d = drop() && list({ key: drop()!.key })[0];
      if (!d?.position || state().mode !== "play") return true;
      const p = player.state()?.position;
      if (!p) return false;
      const dx = d.position.x - p.x, dz = d.position.z - p.z, n = Math.hypot(dx, dz);
      if (n < 0.05) return false;
      setPosition({ x: p.x + (dx / n) * Math.min(0.05, n), y: d.position.y + 0.1, z: p.z + (dz / n) * Math.min(0.05, n) });
      return false;
    }, within: 8, anyMode: true }),
    wait(0.5),
  ];
}

function done(label: string, item: string): Step[] {
  return [
    soft(pressUntil(`${label}: back in play`, ["A"], () => state().mode === "play" && !state().loading, 2.5, 30)),
    wait(4), shot(`${item}-${label.split(" ")[0]}-after`),
  ];
}

/** a first move to a check's place and a wait: the first chest of a run was never opened (Link stood beside it, not
 *  facing it, whichever chest it was: the runs of 2026-12-09) */
export function warmUp(all: readonly Check[], folder: string, name: string): Step[] {
  const c = all.find((x) => x.folder === folder && x.name === name);
  return c ? [soft(go(c.name, c.folder, c.at, c.ages)), soft(control(1, 30)), wait(6)] : [];
}

export function chest(all: readonly Check[], folder: string, name: string, item: string): Step[] {
  const c = all.find((x) => x.folder === folder && x.name === name);
  const label = `chest ${name} (${item})`;
  if (!c || !c.face) return [note(`${label}: NO SUCH CHEST`, () => null)];
  const f = c.face;
  let before: Holdings | null = null;
  return [
    note(`== ${label}`, () => c.id),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    wait(3),
    soft(go(c.name, c.folder, c.at, c.ages)),
    soft(control(1, 30)),
    soft(put(() => { const d = Math.hypot(c.at[0] - f[0], c.at[2] - f[2]) || 1;
      return [f[0] + ((c.at[0] - f[0]) / d) * 0.9, c.at[1], f[2] + ((c.at[2] - f[2]) / d) * 0.9]; }, "0.9 m before the chest")),
    soft(turn(f)),
    wait(1.5), press("A"),
    wait(3.5), shot(`${item}-chest-get`),   // (held up over Link's head: its size against his)
    ...done(label, item),
    ...judges(label, item, c.id, () => before),
  ];
}

export function pot(all: readonly Check[], folder: string, name: string, item: string): Step[] {
  const c = all.find((x) => x.folder === folder && x.name === name);
  const label = `pot ${folder} ${name} (${item})`;
  if (!c || !c.potActor) return [note(`${label}: NO SUCH POT`, () => null)];
  const at = { x: c.at[0], y: c.at[1], z: c.at[2] };
  let before: Holdings | null = null, seen = new Set<string>(), drop: Drop | null = null;
  const thePot = () => around(at, 3).find((a) => a.file === c.potActor);
  return [
    note(`== ${label}`, () => [c.id, c.potActor]),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    wait(4),
    soft(go(c.name, c.folder, c.at, c.ages)),
    soft(control(1, 30)),
    soft(until(`${label}: its pot found`, () => !!thePot(), 10)),
    { say: `${label}: what lies near noted`, done: () => { seen = new Set(around(at, 8).map((a) => a.key)); return true; } },
    soft({ say: `${label}: the pot hit until it breaks`, done: () => {
      const q = thePot(), m = me();
      if (!q) return true;
      if (m) damage(q.actor, 10, m.actor);
      return false;
    }, within: 15, anyMode: true }),
    wait(1.5), shot(`${item}-pot-broken`),
    soft(control(1, 30)),   // (an item the pot gives at once, with its words: pressed through)
    wait(2),
    { say: `${label}: its drop read`, done: () => {
      drop = around(at, 6).find((a) => !seen.has(a.key) && DROP.test(a.file ?? "")) ?? null; return true; }, anyMode: true },
    ...sizeShot(label, item, () => drop),
    ...pickUp(label, () => drop),
    wait(1.5), shot(`${item}-pot-get`),
    ...done(label, item),
    note(`${label}: the drop still there`, () => (drop && list({ key: drop.key })[0] ? "YES" : "gone")),
    ...judges(label, item, c.id, () => before),
  ];
}

/** a bean-soil Gold Skulltula's (out once a bottle is got: IsGet.Item_Bottle set before) */
export function skull(all: readonly Check[], folder: string, name: string, item: string): Step[] {
  const c = all.find((x) => x.folder === folder && x.name === name);
  const label = `skull ${folder} ${name} (${item})`;
  if (!c) return [note(`${label}: NO SUCH SKULLTULA`, () => null)];
  let before: Holdings | null = null, seen = new Set<string>(), drop: Drop | null = null;
  const theSkull = () => around(player.state()?.position, 14).find((a) => /^Enemy_/.test(a.type ?? "") && /Skulltula_Gold/i.test(a.type + (a.file ?? "")));
  return [
    note(`== ${label}`, () => c.id),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    wait(4),
    soft(go(c.name, c.folder, c.at, c.ages)),
    soft(control(1, 30)),
    wait(2),
    soft(until(`${label}: the Skulltula there`, () => !!theSkull(), 10)),
    { say: `${label}: what lies near noted`, done: () => { seen = new Set(around(player.state()?.position, 15).map((a) => a.key)); return true; } },
    soft({ say: `${label}: the Skulltula hit until it dies`, done: () => {
      const s = theSkull(), m = me();
      if (!s) return true;
      if (m) damage(s.actor, 10, m.actor);
      return false;
    }, within: 15, anyMode: true }),
    soft(control(1, 30)),
    soft(until(`${label}: its drop there`, () => {
      drop = around(player.state()?.position, 15).find((a) => !seen.has(a.key) && DROP.test(a.file ?? "")) ?? null;
      return !!drop;
    }, 10)),
    wait(2),   // (spin.ts moves a drop off the bean soil, bug 268)
    ...sizeShot(label, item, () => drop),
    ...pickUp(label, () => drop),
    wait(1.5), shot(`${item}-skull-get`),
    ...done(label, item),
    note(`${label}: the drop still there`, () => (drop && list({ key: drop.key })[0] ? "YES" : "gone")),
    ...judges(label, item, c.id, () => before),
  ];
}
