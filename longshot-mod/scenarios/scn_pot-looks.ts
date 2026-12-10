// How a pot's item looks as it lies (src/spin.ts; the owner 2026-12-08 in the Market guard house: the Boomerang, the
// Slingshot and the arrows lay flat, hard to see, and did not turn; a Boss Key small). Each pot is found by what it
// holds, in the Market (any seed with them there). A key ring (the owner's choice 2026-12-08) is pictured the same way.
// Each pot: Link 3 m from it, the pot broken, the item's file noted, a picture from beside it twice, then that it stood
// up (pitch and roll near 0), turned, and stayed where it lay.
// pins: Market: Pot #7 = Item_Boomerang
// pins: Market: Pot #8 = Item_Range_SlingShot
// expect-log: spin: a pot's item turns as it lies
// (its model turns, not its body: the pictures show it)
// within: 300
import { damage, info, list, pose } from "longshot/actors";
import { state } from "longshot/game";
import { held, remove } from "longshot/items";
import { age, give, go, look, note, pressUntil, put, release, shot, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; at: [number, number, number]; potActor?: string; pot?: string };
const ALL = {{checks}} as Check[];
// (each found by what it holds, in the Market: any seed with them there. Pot #33's arrows: a green rupee in the test
//  copy whatever Link holds; the arrows' look is scn_arrows-look's)
const POTS: [RegExp, string][] = [[/^Item_Dungeon_BossKey/, "bosskey"], [/^Item_Boomerang/, "boomerang"], [/^Item_Range_SlingShot/, "slingshot"],
  [/^Item_Dungeon_SmallKey/, "keyring"]];   // (with Key rings on, a pot's small key is its dungeon's ring: silver-blue, 1.5x, KEYRING_LOOK)
const MID: [number, number] = [13.6, 57.5];   // (the guard house's floor, x and z)
let newFiles = "";
const me = () => list({ type: "Player", limit: 1 })[0];
const near = (at: [number, number, number], within: number) => list({ near: { position: { x: at[0], y: at[1], z: at[2] }, within }, nearest: true, limit: 128 });

function onePot(c: Check, label: string): Step[] {
  let before = new Set<string>();
  let item: { actor: any; key: string; file: string } | null = null;
  let yaw: number | null = null, was: { x: number; z: number } | null = null;
  let potAt: [number, number, number] = c.at;
  const pot = () => near(c.at, 3).find((a) => a.file === c.potActor);
  const now = () => (item ? info(item.actor) : null);
  return [
    wait(8),   // (one teleport every 8 s)
    go(`${c.name} (${label})`, c.folder, c.at, "CA"),
    wait(1),
    pressUntil("in play", ["A"], () => state().mode === "play" && !state().loading, 1.5, 30),
    until(`${label}: its pot found`, () => !!pot(), 10),
    put(() => { const d = Math.hypot(MID[0] - c.at[0], MID[1] - c.at[2]) || 1;   // (toward the room's middle: a wall is behind some)
      return [c.at[0] + (MID[0] - c.at[0]) / d * 2.5, c.at[1] + 0.5, c.at[2] + (MID[1] - c.at[2]) / d * 2.5]; }, `${label}: Link 2.5 m from the pot`),
    { say: `${label}: what lies near noted`, done: () => { const q = pot()?.position; if (q) potAt = [q.x, q.y, q.z];
      before = new Set(near(potAt, 8).map((a) => a.key)); return true; } },
    note(`${label}: new near the pot before`, () => newFiles || "none"),
    { say: `${label}: the pot hit until it breaks`, done: () => {
      const p = pot(), m = me();
      if (!p) return true;
      if (m) damage(p.actor, 10, m.actor);
      return false;
    }, within: 15 },
    wait(3),
    note(`${label}: what came near the pot`, () => near(potAt, 8).filter((a) => !before.has(a.key)).map((a) => a.file).join(", ") || "nothing"),
    look(() => potAt, `${label}'s pot`, 1.6, 1.8), wait(0.7), shot(`${label}-pot`), release(),
    until(`${label}: its item there`, () => {
      const fresh = near(potAt, 6).filter((a) => !before.has(a.key));
      if (fresh.length) newFiles = fresh.map((a) => a.file).join(", ");
      item = fresh.find((a) => /^(Item|Weapon|Armor|TBox|Tbox|Obj_ArrowBundle)_?/.test(a.file)) ?? null;
      return !!item;
    }, 10),
    note(`${label}: what lies there`, () => item?.file),
    wait(2.5),
    { say: `${label}: where it lies read`, done: () => { const i = now(); yaw = i?.rotation?.yaw ?? null; was = i?.position ? { x: i.position.x, z: i.position.z } : null; return yaw !== null; }, within: 5 },
    look(() => { const p = now()?.position; return p ? [p.x, p.y, p.z] : null; }, `${label}`, 1.4, 1.6),
    wait(0.7),
    note(`${label}: its model's root (rotation)`, () => { const b = item ? pose(item.actor) : null; return b && b[0] ? JSON.stringify(b[0]).slice(0, 200) : null; }),
    shot(label),
    wait(0.4),
    note(`${label}: its model's root later`, () => { const b = item ? pose(item.actor) : null; return b && b[0] ? JSON.stringify(b[0]).slice(0, 200) : null; }),
    shot(`${label}-later`),
    release(),
    note(`${label}: pitch, roll`, () => { const r = now()?.rotation; return r ? [Math.round(r.pitch), Math.round(r.roll)] : null; }),
    note(`${label}: moved (m)`, () => { const p = now()?.position; return p && was ? +Math.hypot(p.x - was.x, p.z - was.z).toFixed(2) : null; }),
  ];
}

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  give("Item_Range_Bow"),   // (arrows from a pot are a green rupee until the Bow and a quiver are had)
  give("Weapon_Range_Bow"),
  give("Item_Quiver_Small"),
  wait(1),
  { say: "the Bow's arrows taken (the owner: the Bow fills the quiver, so a pot gives no arrows)", done: () => {
    const n = held("Item_Arrow_Normal") ?? 0;
    if (n > 0) remove("Item_Arrow_Normal", { count: n });
    return (held("Item_Arrow_Normal") ?? 0) === 0;
  }, within: 5 },
  note("held: bows, quiver, arrows", () => ["Item_Range_Bow", "Weapon_Range_Bow", "Item_Quiver_Small", "Item_Arrow_Normal"].map((n) => `${n}=${held(n)}`).join(" ")),
  ...POTS.flatMap(([holds, label]) => { const c = ALL.filter((x) => x.folder === "Market" && !!x.potActor && holds.test(x.pot ?? ""))
      .sort((a, b) => Math.hypot(a.at[0] - MID[0], a.at[2] - MID[1]) - Math.hypot(b.at[0] - MID[0], b.at[2] - MID[1]))[0];   // (the guard house's first)
    return c ? onePot(c, label) : [note(`no Market pot holds ${label} in this seed`, () => label)]; }),
];
export default steps;
