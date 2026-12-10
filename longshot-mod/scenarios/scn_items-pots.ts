// The item tests, pots (2026-12-08, the owner: every item a pot can hold, how it looks and what it does). Run on the
// item test seed 777001 (F:\Games\longshot-ww-test\rando-pins\test_pins.txt) from a new game (--saves
// F:\Games\longshot-ww-test\items-empty-saves). Each pot, in the Market: Link taken to it, the pot broken
// (actors.damage), what it dropped pictured, Link put on it and A pressed, then what he holds, the Checks page's mark,
// and what the item should do (scn_lib.ts didWhat: bombs with no Bomb Bag give none, the first Doubled Magic only 240).
// pins: Market|(-54.0, 97.2, -9.5) = Item_BombBundle_Small
// pins: Market|(-43.9, 98.0, 25.8) = Item_FairyBless_MPDouble
// pins: Market|(-42.0, 98.2, 25.8) = Item_TriforcePiece
// pins: Market|(-19.1, 104.6, -1.9) = Item_Token_Gold
// pins: Market|(-19.1, 104.6, 11.4) = Item_Wallet_Medium
// pins: Market|(-18.2, 104.6, 11.4) = Item_Longshot
// pins: Market|(11.0, 102.1, 53.6) = Item_DekuStickBundle_Small
// pins: Market|(11.0, 105.0, 62.4) = Item_Range_Bow
// saves: empty (items-empty-saves: tools/overnight.py runs it from them)
// within: 900
import { damage, list } from "longshot/actors";
import { setPosition } from "longshot/player";
import { age, control, quiet, go, look, note, press, put, release, shot, soft, until, wait, holdings, judges, type Holdings, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face?: [number, number, number]; potActor?: string };
const ALL = {{checks}} as Check[];
const PINS: [string, [number, number, number], string][] = [
  ["Market", [-54.0, 97.2, -9.5], "Item_BombBundle_Small"],
  ["Market", [-43.9, 98.0, 25.8], "Item_FairyBless_MPDouble"],
  ["Market", [-42.0, 98.2, 25.8], "Item_TriforcePiece"],
  ["Market", [-19.1, 104.6, -1.9], "Item_Token_Gold"],
  ["Market", [-19.1, 104.6, 11.4], "Item_Wallet_Medium"],
  ["Market", [-18.2, 104.6, 11.4], "Item_Longshot"],
  ["Market", [11.0, 102.1, 53.6], "Item_DekuStickBundle_Small"],
  ["Market", [11.0, 105.0, 62.4], "Item_Range_Bow"],
];
const close = (a: [number, number, number] | undefined, p: [number, number, number]) => !!a && Math.hypot(a[0] - p[0], a[1] - p[1], a[2] - p[2]) < 0.3;
const at = (folder: string, p: [number, number, number]) => ALL.find((c) => c.folder === folder && !!c.potActor && (close(c.at, p) || close(c.face, p)));
const me = () => list({ type: "Player", limit: 1 })[0];
const near = (q: [number, number, number], within: number) => list({ near: { position: { x: q[0], y: q[1], z: q[2] }, within }, nearest: true, limit: 128 });

function pot(folder: string, p: [number, number, number], item: string): Step[] {
  const c = at(folder, p);
  const label = `pot ${folder} ${p.join(",")} (${item})`;
  if (!c) return [note(`${label}: NO POT CHECK AT THIS PLACE`, () => null)];
  let before: Holdings | null = null, seen = new Set<string>();
  let drop: { key: string; file: string; position?: { x: number; y: number; z: number } } | null = null;
  const thePot = () => near(p, 3).find((a) => a.file === c.potActor);
  return [
    note(`== ${label}`, () => [c.name, c.potActor]),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    wait(4),   // (teleports spaced)
    soft(go(c.name, c.folder, c.at, c.ages)),
    soft(control(1, 30)),
    soft(until(`${label}: its pot found`, () => !!thePot(), 10)),
    { say: `${label}: what lies near noted`, done: () => { seen = new Set(near(p, 8).map((a) => a.key)); return true; } },
    soft({ say: `${label}: the pot hit until it breaks`, done: () => {
      const q = thePot(), m = me();
      if (!q) return true;
      if (m) damage(q.actor, 10, m.actor);
      return false;
    }, within: 15, anyMode: true }),
    wait(1.5), shot(`${item}-broken`),
    soft(control(1, 30)),   // (an item the pot gives at once, with its message: pressed through)
    wait(2),   // (most fall into Link's hands at once, POT_FALL_AS: none lies there then)
    { say: `${label}: what lies there read`, done: () => {
      drop = near(p, 6).find((a) => !seen.has(a.key) && /^(Item|Weapon|Armor|TBox|Tbox|Obj_ArrowBundle)_?/.test(a.file ?? "")) ?? null; return true; } },
    note(`${label}: what lies there`, () => drop?.file ?? "nothing"),
    wait(2),
    look(() => (drop?.position ? [drop.position.x, drop.position.y, drop.position.z] : p), `${label}'s drop`, 1.6, 1.2), wait(0.7), shot(`${item}-lying`), release(),
    soft({ say: "Link on the drop, if one lies there", done: () => {
      const d = drop && list({ key: drop.key })[0];
      if (!d?.position) return true;
      setPosition({ x: d.position.x, y: d.position.y, z: d.position.z });
      return true;
    } }),
    wait(1), press("A"),
    wait(3), shot(`${item}-get`),
    soft(control(2, 40)),
    wait(5), shot(`${item}-after`),   // (a family's swap and its settling: progressive.ts SETTLE)
    ...judges(label, item, c.id, () => before),
  ];
}

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  ...PINS.flatMap(([f, q, i]) => pot(f, q, i)),
];
export default steps;
