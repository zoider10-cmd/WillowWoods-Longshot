// Dungeon items in the other kinds of check, from placement 64 (the owner, 2026-12-09: "dungeon items can be placed in
// the other places too", all of them; rando_seed.py ANYWHERE_ALL_FROM): a lying Piece of Heart, a shop's shelf and a gift.
// Each got; what the dungeons count (scn_lib.ts didWhat: the dungeon items' counts summed), the Checks page's mark, and
// pictures for their looks and sizes. Made by the next placement's rules (test_placement.txt) before it is raised.
// needs: placement=64 rando_keys=2 rando_boss_keys=1 rando_maps=1 rando_keyrings=0 rando_shops=3 rando_heart_pieces=1
// pins: Hyrule Field: Piece of Heart, Lon Lon Ranch = Item_Dungeon_SmallKey@ForestTemple#2
// pins: Kakariko Village: Piece of Heart, by the Bottom of the Well exit = Item_Dungeon_Map@FireTemple
// pins: KokiriForest|the Kokiri shop: shelf 1 = Item_Dungeon_BossKey@InsideGanonCastle
// pins: KokiriForest|the Kokiri shop: shelf 2 = Item_Dungeon_Compass@DodongoCavern
// pins: KokiriForest|the Kokiri shop: shelf 3 = Item_Dungeon_SmallKey@FireTemple#2
// pins: KakarikoVillage|the Skulltula house: 10 tokens = Item_Dungeon_Map@InsideTheDekuTree
// within: 900
import { list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { held } from "longshot/items";
import { age, control, quiet, give, go, holdings, judges, near, note, press, pressUntil, put, setFlag, shot, soft, turn, until, wait, type Holdings, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face?: [number, number, number]; shelf?: { flag: string; item: string; price: number } };
const ALL = {{checks}} as Check[];
const named = (folder: string, start: string) => ALL.find((c) => c.folder === folder && c.name.startsWith(start));

function piece(folder: string, name: string, item: string): Step[] {
  const c = named(folder, name);
  const label = `piece ${name} (${item})`;
  if (!c) return [note(`${label}: NO SUCH PIECE`, () => null)];
  let before: Holdings | null = null;
  const lying = () => { const p = player.state()?.position; return p ? list({ near: { position: p, within: 6 }, limit: 64 }).filter((a) => /^(Item|Obj_Heart|Heart)/.test(a.file ?? "")).map((a) => a.file) : []; };
  return [
    note(`== ${label}`, () => c.id),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    wait(3),
    soft(go(c.name, c.folder, c.at, "C")),
    wait(2),
    note(`${label}: what lies near`, lying),
    soft(put([c.at[0] + 0.9, c.at[1], c.at[2]], "beside the piece")),
    wait(1), shot(`${item}-piece-size`),
    soft(put(c.at, "on the piece")),
    wait(1),
    press("A"), wait(3), shot(`${item}-piece-get`),
    soft(pressUntil(`${label}: back in play`, ["A"], () => state().mode === "play" && !state().loading, 2.5, 30)),
    wait(3),
    note(`${label}: what lies near after`, lying),
    ...judges(label, item, c.id, () => before),
  ];
}

// ---- the Kokiri shop's shelves (scn_shop-heart.ts's way: every shelf bought, 99 rupees) ----
const SHELVES = ALL.filter((c) => c.shelf && c.name.startsWith("The Kokiri shop:"));
const SHOP = SHELVES[0]?.at;
let keeper: [number, number, number] | null = null;
const counter = (): [number, number, number] | null => {
  const k = near(8, "NpcCommon").find((a) => /Shop/.test(a[1]));
  if (!k || !SHOP) return null;
  keeper = [k[2], k[3], k[4]];
  const dx = SHOP[0] - keeper[0], dz = SHOP[2] - keeper[2], n = Math.hypot(dx, dz) || 1;
  return [keeper[0] + (dx / n) * 2, SHOP[1] - 0.5, keeper[2] + (dz / n) * 2];
};
const HOME = ["DOWN", "LEFT", "LEFT", "LEFT"];
const MOVES = ["RIGHT", "RIGHT", "RIGHT", "UP", "LEFT", "LEFT", "LEFT"];
const PINNED: [string, string][] = [["shelf 1,", "Item_Dungeon_BossKey"], ["shelf 2,", "Item_Dungeon_Compass"], ["shelf 3,", "Item_Dungeon_SmallKey"]];
let shopBefore: Holdings | null = null;

// (what the pouch says of the dungeon items, for the sale's signal: sales.ts tells a shelf bought by what Link gained)
const pouch = () => ["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey", "Item_Dungeon_Map", "Item_Dungeon_Compass"].map((i) => { try { return held(i); } catch { return "x"; } });
// (one shelf bought, from the keeper's choices ("I'd like to browse" first): browse, the cursor taken home and along
// MOVES to the n-th shelf, A (its words), A until paid, its "You got" and "Thank you" closed: the choices again)
function shelf(n: number): Step[] {
  let rupees: number | null = null;
  return [
    { say: `shelf ${n}: rupees before`, done: () => { rupees = player.state()?.rupees ?? null; return true; }, anyMode: true },
    press("A"), wait(2.5),
    ...HOME.flatMap((k) => [press(k), wait(0.5)]),
    ...MOVES.slice(0, n - 1).flatMap((k) => [press(k), wait(0.6)]),
    press("A"), wait(1.8),
    shot(`shelf${n}-words`),
    soft(pressUntil(`shelf ${n}: paid`, ["A"], () => (player.state()?.rupees ?? rupees) !== rupees, 2.5, 12)),
    wait(3), shot(`shelf${n}-got`),
    note(`shelf ${n}: rupees, the pouch's dungeon items, the dungeons' counts`, () => [player.state()?.rupees, pouch(), holdings().dungeon]),
    press("A"), wait(3),
    shot(`shelf${n}-after`),
    press("A"), wait(3),
  ];
}

function shop(): Step[] {
  if (!SHOP) return [note("NO KOKIRI SHOP SHELVES", () => null)];
  return [
    note("== the Kokiri shop's shelves", () => SHELVES.map((c) => [c.name, c.shelf!.item])),
    { say: "99 rupees", done: () => player.set({ rupees: 99 }), within: 5 },
    { say: "the shop: what Link holds before", done: () => { shopBefore = holdings(); return true; } },
    wait(3),
    go("The Kokiri shop", "KokiriForest", SHOP, "C"),
    soft(control(1, 30)),
    wait(1), shot("shelves-size"),   // (the shelves seen as Link walks in: the items' sizes against the others')
    put(counter, "2 m from the shopkeeper"),
    turn(() => keeper, "the shopkeeper"),
    wait(1),
    press("A"), wait(3),
    shot("shelves-browse"),
    ...Array.from({ length: 8 }, (_, i) => shelf(i + 1)).flat(),
    pressUntil("back in play", ["B"], () => state().mode === "play" && !state().loading, 2.5, 60),
    wait(4),
    ...PINNED.flatMap(([start, item]) => { const c = SHELVES.find((x) => x.name.includes(start)); return c ? judges(`shelf ${start} (${item})`, item, c.id, () => shopBefore) : [note(`NO ${start}`, () => null)]; }),
  ];
}

// ---- a gift: the Skulltula house's 10 tokens (Link given 10 tokens, the cursed man talked to) ----
function house(): Step[] {
  const c = named("KakarikoVillage", "The Skulltula house: 10 tokens");
  const item = "Item_Dungeon_Map";
  if (!c) return [note("NO SKULLTULA HOUSE CHECK", () => null)];
  let before: Holdings | null = null;
  return [
    note("== the Skulltula house (Item_Dungeon_Map)", () => c.id),
    give("Item_Token_Gold", 10),
    wait(2),
    note("tokens", () => player.state()?.skulltulas),
    { say: "the house: what Link holds before", done: () => { before = holdings(); return true; } },
    wait(3),
    soft(go(c.name, c.folder, c.at, "C")),
    soft(control(1, 30)),
    note("who is near", () => near(6, "Npc").map((a) => a[1])),
    shot("house"),
    soft(turn(() => { const k = near(6, "Npc")[0]; return k ? [k[2], k[3], k[4]] : null; }, "the cursed man")),
    soft(pressUntil("the house's reward given, back in play", ["A"], () => {
      const b = before?.dungeon?.map ?? 0;
      return (holdings().dungeon?.map ?? 0) > b && state().mode === "play";
    }, 2.5, 90)),
    shot(`${item}-house-after`),
    ...judges("the Skulltula house: 10 tokens", item, c.id, () => before),
  ];
}

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  setFlag("IsGet.Item_Bottle", 1),
  wait(2),
  ...piece("HyruleField", "Piece of Heart, Lon Lon Ranch", "Item_Dungeon_SmallKey"),
  ...piece("KakarikoVillage", "Piece of Heart, by the Bottom of the Well exit", "Item_Dungeon_Map"),
  ...shop(),
  ...house(),
];
export default steps;
