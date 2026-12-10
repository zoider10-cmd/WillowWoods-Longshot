// The item tests, Gold Skulltulas (2026-12-08, the owner: every item a Gold Skulltula can drop, how it looks and what it
// does). Run on the item test seed 777001 (F:\Games\longshot-ww-test\rando-pins\test_pins.txt) from a new game (--saves
// F:\Games\longshot-ww-test\items-empty-saves). The pinned ones are bean-soil Skulltulas: a bottle is given first (they
// come for a bottle got, bug 261). Each: Link taken to it, the Skulltula killed (actors.damage), its drop pictured, Link
// put at it, then what he holds, the Checks page's mark, and what the item should do.
// pins: KokiriForest|(8.2, 112.6, -23.3) = Item_DekuStickBundle_Small
// pins: LostWood|(-33.2, 100.2, 31.4) = Item_BombBundle_Small
// pins: LostWood|(10.9, 99.8, -52.1) = Item_Arrow_Fire
// pins: Graveyard|(-12.1, 103.4, -12.2) = Item_Bottle
// saves: empty (items-empty-saves: tools/overnight.py runs it from them)
// within: 900
import { damage, list } from "longshot/actors";
import player from "longshot/player";
import { done, age, control, quiet, give, go, look, note, press, put, release, shot, soft, until, wait, holdings, judges, flag, type Holdings, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face?: [number, number, number] };
const ALL = {{checks}} as Check[];
const PINS: [string, [number, number, number], string][] = [
  // ["KokiriForest", [8.2, 112.6, -23.3], "Item_DekuStickBundle_Small"],   (passed 2026-12-08)
  // ["LostWood", [-33.2, 100.2, 31.4], "Item_BombBundle_Small"],
  // ["LostWood", [10.9, 99.8, -52.1], "Item_Arrow_Fire"],
  ["Graveyard", [-12.1, 103.4, -12.2], "Item_Bottle"],
];
const close = (a: [number, number, number] | undefined, p: [number, number, number]) => !!a && Math.hypot(a[0] - p[0], a[1] - p[1], a[2] - p[2]) < 0.3;
const at = (folder: string, p: [number, number, number]) => ALL.find((c) => c.folder === folder && /Skulltula/i.test(c.name) && (close(c.at, p) || close(c.face, p)));
const me = () => list({ type: "Player", limit: 1 })[0];
const skull = () => {
  const p = player.state()?.position;
  return p ? list({ typePrefix: "Enemy_", near: { position: p, within: 14 }, nearest: true, limit: 16 }).find((a) => /Skulltula_Gold/i.test(a.type + (a.file ?? ""))) : undefined;
};

/** a step passed at once when the check is done already (its drop taken as it fell) */
function unlessDone(id: string, st: Step): Step {
  return { ...st, done: () => (done(id) === true ? true : st.done ? st.done() : true) };
}

function one(folder: string, p: [number, number, number], item: string): Step[] {
  const c = at(folder, p);
  const label = `skull ${folder} ${p.join(",")} (${item})`;
  if (!c) return [note(`${label}: NO SKULLTULA CHECK AT THIS PLACE`, () => null)];
  let before: Holdings | null = null, seen = new Set<string>();
  let drop: { key: string; file: string; position?: { x: number; y: number; z: number } } | null = null;
  const near = () => { const q = player.state()?.position; return q ? list({ near: { position: q, within: 15 }, nearest: true, limit: 128 }) : []; };   // (nearest: past 128 actors the drop was cut off, the retest 2026-12-10)
  return [
    note(`== ${label}`, () => c.name),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    wait(4),
    soft(go(c.name, c.folder, c.at, c.ages)),
    soft(control(1, 30)),
    wait(2),
    note(`${label}: Skulltulas near`, () => list({ typePrefix: "Enemy_", near: { position: player.state()!.position!, within: 20 }, limit: 16 }).map((a) => a.file)),
    shot(`${item}-skull`),
    soft(until(`${label}: the Skulltula there`, () => !!skull(), 10)),
    press("A"), wait(1.5), soft(control(1, 20)), wait(2), shot(`${item}-skull-out`),   // (a soil Skulltula in its soil: "Check" brings it out)
    { say: `${label}: what lies near noted`, done: () => { seen = new Set(near().map((a) => a.key)); return true; } },
    soft({ say: `${label}: the Skulltula hit until it dies`, done: () => {
      const s = skull(), m = me();
      if (!s) return true;
      if (m) damage(s.actor, 10, m.actor);
      return false;
    }, within: 15, anyMode: true }),
    soft(control(1, 30)),
    soft(until(`${label}: its drop there`, () => {
      drop = near().find((a) => (a.file ?? "").startsWith(item)) ?? near().find((a) => !seen.has(a.key) && /^(Item|Weapon|Armor|TBox|Tbox|Obj_ArrowBundle)_?/i.test(a.file ?? "")) ?? null;
      return !!drop || done(c.id) === true;   // (taken at once as the Skulltula fell by Link: its check done, nothing to see)
    }, 10)),
    note(`${label}: what it dropped`, () => drop?.file ?? "nothing"),
    note(`${label}: everything new near`, () => near().filter((a) => !seen.has(a.key)).map((a) => [a.type, a.file, a.position && +a.position.y.toFixed(1)])),
    wait(1.5),
    soft(look(() => (drop?.position ? [drop.position.x, drop.position.y, drop.position.z] : c.at), `${label}'s drop`, 1.6, 0.6)), wait(0.7), shot(`${item}-drop`), release(),
    soft(unlessDone(c.id, put(() => { const d = drop && list({ key: drop.key })[0]; return d?.position ? [d.position.x, d.position.y - 0.5, d.position.z] : null; }, "at the drop"))),
    wait(1), press("A"),
    wait(3), shot(`${item}-get`),
    soft(control(2, 40)),
    wait(4), shot(`${item}-after`),
    note(`${label}: the drop still there`, () => (drop && list({ key: drop.key })[0] ? "YES" : "gone")),
    ...judges(label, item, c.id, () => before),
  ];
}

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  give("Item_Bottle"),
  wait(2),
  note("bottle got flag", () => flag("IsGet.Item_Bottle")),
  ...PINS.flatMap(([f, q, i]) => one(f, q, i)),
];
export default steps;
