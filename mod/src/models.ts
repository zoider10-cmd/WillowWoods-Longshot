import { dropsByName } from "./drops.ts";
import { MOD_ID } from "./fixed.ts";
import { giftHash } from "./gifts.ts";
import { SMALL_KEY, dungeonOf, grantCountIn, isNamed, plainOf, type KeysPlan } from "./keys.ts";
import type { Plan } from "./plan.ts";
import { potsByName } from "./pots.ts";
import { modWord } from "./race.ts";
import { PIECE_ID, TRIFORCE_ITEM } from "./triforce.ts";

// Our own models: a key ring for each dungeon, a Boss Key for each, and the Triforce Piece. Pure: the content module,
// the entry and the tests share it.
//
// - A small key keeps the game's look unless Key rings is on; then each ring is its dungeon's own (a ring of one key
//   too, as the Well's). A named Boss Key is one the seed moved, so it is always its dungeon's own.
// - Each model used is one item of ours, copied from the small key: it makes the model file, and it is what a chest
//   gives. The Gold Skulltulas', the lying pieces', the pots' and the shop shelves' looks name the same file.
// - A shop's shelf shows it at a size and a height of its own (SHELF_LOOKS, shelflooks.ts) and sells the seed's item.
// - A gift's scene keeps the game's look: it hands over the game's plain key, by whose coming the gift is told as given.
// - Nothing of this is in the seed: a Longshot without static meshes shows the game's items from the same plan.
// - To change a model, replace its six files under the same names (models/<file>.lsmesh, skins/<file>_*.png) and run
//   tools/accept_models.py: seeds, plans and saves know no file, size or hash, and Longshot makes a changed file again.
//   The ids stay as they are: they are the items' names in the game.

/** There is no feature name for static meshes alone. This one came in the same Longshot change. */
export const MODEL_FEATURE = "content.prop";

export interface Model { readonly id: string; readonly file: string }

// (ids of 9 letters at most: a game name of 25 letters or more stopped the item get, triforce.ts PIECE_ID)
const WORDS: Readonly<Record<string, readonly [string, string]>> = {
  ForestTemple: ["Forest", "forest"], FireTemple: ["Fire", "fire"], WaterTemple: ["Water", "water"],
  ShadowTemple: ["Shadow", "shadow"], SpiritTemple: ["Spirit", "spirit"], InsideGanonCastle: ["Castle", "castle"],
  BottomOfTheWell: ["Well", "well"], GerudoTrainingGround: ["Ground", "training"],
};
const NO_BOSS_KEY: ReadonlySet<string> = new Set(["BottomOfTheWell", "GerudoTrainingGround"]);
export const RINGS: Readonly<Record<string, Model>> = Object.fromEntries(Object.entries(WORDS)
  .map(([d, [id, file]]) => [d, { id: `Rg${id}`, file: `ring_${file}` }]));
export const BOSS_KEYS: Readonly<Record<string, Model>> = Object.fromEntries(Object.entries(WORDS)
  .filter(([d]) => !NO_BOSS_KEY.has(d)).map(([d, [id, file]]) => [d, { id: `Bk${id}`, file: `boss_${file}` }]));
export const PIECE_FILE = "bright_edge";

/** The model of a dungeon item by Longshot's name, or null: the game's own look. */
export function modelFor(item: string, rings: KeysPlan["r"] = []): Model | null {
  const dungeon = isNamed(item) ? dungeonOf(item) : null;
  if (!dungeon) return null;
  if (plainOf(item) === "Item_Dungeon_BossKey") return BOSS_KEYS[dungeon] ?? null;
  return plainOf(item) === SMALL_KEY && rings.some(([d]) => d === dungeon) ? RINGS[dungeon] ?? null : null;
}

/** The game's model our mesh stands in for: its material, whose images are all replaced. */
export const KEY_MODEL = "Obj_Dungeon_SmallKey";
export const TOKEN_MODEL = "Obj_Token_Gold";

/** An item's mesh and images. */
export function meshOf(file: string, from: string) {
  const m = `Mt_${from}`;
  return {
    mesh: { file: `models/${file}.lsmesh`, shape: `${from.slice("Obj_".length)}__${m}` },
    skin: { [`${m}_Alb`]: `skins/${file}_basecolor.png`, [`${m}_Nrm`]: `skins/${file}_normal.png`,
      [`${m}_Rgh`]: `skins/${file}_roughness.png`, [`${m}_Mtl`]: `skins/${file}_metallic.png`, [`${m}_AO`]: `skins/${file}_ao.png` },
  };
}

/** Ours stand on their base where the game's are centred, so Link holds them up without the usual 0.2 m. */
export const HELD_LOW = { "GetDemoOffsetPos/Y": 0 };

export const modelGameName = (m: Model): string => `Item_${modWord(MOD_ID)}_${m.id}`;
/** The dungeon item a model's game name stands for (modelGameName's way back: "Item_M<8 hex>_BkWater" the Water
 *  Temple's Boss Key by Longshot's name, "..._RgFire" the Fire Temple's small key), any other name as it is. A chest
 *  that gives a model reports this name, which no check holds: the Checks page asks what it is of the seed. */
export function modelSeedItem(name: string): string {
  const m = /^[A-Za-z]+_M[0-9a-f]{8}_(Rg|Bk)([A-Za-z]+)$/.exec(name);
  if (!m) return name;
  const dungeon = Object.keys(WORDS).find((d) => WORDS[d][0] === m[2] && (m[1] === "Rg" || !NO_BOSS_KEY.has(d)));
  return dungeon ? `${m[1] === "Rg" ? SMALL_KEY : "Item_Dungeon_BossKey"}_${dungeon}` : name;
}
/** The model a pick-up of `item` names, or null: the game's own look. The Triforce Piece's is made by its item (content.ts). */
export function pickupInfo(item: string, rings: KeysPlan["r"] = []): { ModelProjectName: string; FmdbName: string } | null {
  if (item === TRIFORCE_ITEM) return { ModelProjectName: `${modWord(MOD_ID)}_${PIECE_ID}`, FmdbName: TOKEN_MODEL };
  const m = modelFor(item, rings);
  return m && modelInfo(m);
}
/** The model file a model's item makes, as another item's ModelInfo and ActorInfo row name it. */
export const modelInfo = (m: Model) => ({ ModelProjectName: `${modWord(MOD_ID)}_${m.id}`, FmdbName: KEY_MODEL });

export interface ChestModel { readonly model: Model; readonly item: string; readonly count: number }
/** The chests that give a model of ours, by placement. */
export function chestModels(dk: KeysPlan | null | undefined): Map<string, ChestModel> {
  const out = new Map<string, ChestModel>();
  for (const [h, item, kind] of dk?.n ?? []) {
    const model = kind === "c" ? modelFor(item, dk!.r) : null;
    if (model) out.set(h, { model, item, count: grantCountIn(item, dk!.r) });
  }
  return out;
}

/** What a shelf needs to know of our models: the size it shows one at, and its box at its own size (half its width and
 *  its depth, and its height, in metres; it stands on its base), which the shop's arrows go by. The box holds every
 *  file of the kind (tools/test_models.py). Each stands a third of a metre on its shelf, as the game's small key there
 *  (0.56 m at 0.6). The shop's camera is nearer than a chest's when Link holds one up: there the game's Boss Key, 0.21 m
 *  at 0.2 m over his hands, reached the screen's top (the owner's picture, 2026-12-24); ours are held 0.2 m lower. */
export interface ShelfLook { readonly scale: number; readonly box: readonly [number, number, number] }
export const SHELF_LOOKS = {
  ring: { scale: 0.53, box: [0.33, 0.62, 0.12] }, boss: { scale: 0.6, box: [0.17, 0.55, 0.07] }, piece: { scale: 0.95, box: [0.21, 0.35, 0.03] },
} as const satisfies Record<string, ShelfLook>;
/** How much higher ours stand than their place: over the price board, as low as the Gold Skulltulas' tokens hang there
 *  (shops.ts shelfDisplay: 0.08 and 0.25 up, the token reaching 0.19 under its middle). */
export const SHELF_LIFT = 0.14;

/** The shelves that show a dungeon item's model, by the shelf's id ("kokiri_0"). */
export function shelfModels(plan: Pick<Plan, "sh" | "dk">): Map<string, ChestModel> {
  const out = new Map<string, ChestModel>(), r = plan.dk?.r ?? [];
  const named = new Map((plan.dk?.n ?? []).filter(([, , k]) => k === "h").map(([h, n]) => [h, n] as const));
  if (named.size) for (const s of plan.sh?.S ?? []) {
    const item = named.get(giftHash(`shop_${s.id}`));
    const model = item && plainOf(item) === s.item ? modelFor(item, r) : null;
    if (model) out.set(s.id, { model, item: item!, count: grantCountIn(item!, r) });
  }
  return out;
}

/** The models a plan shows, each with its item: a chest's, a Gold Skulltula's, a pot's, a lying piece's or a shelf's. */
export function modelItems(plan: Pick<Plan, "F" | "I" | "dp" | "pt" | "dk" | "sh">): ChestModel[] {
  const r = plan.dk?.r ?? [], used = new Map<string, ChestModel>();
  const items = [...[...chestModels(plan.dk).values()].map(c => c.item),
    ...dropsByName(plan).pickups.map(p => p.item), ...potsByName(plan).pickups.map(p => p.item),
    ...dropsByName(plan).looks.map(l => l.item), ...[...shelfModels(plan).values()].map(s => s.item)];
  for (const item of items) {
    const model = modelFor(item, r);
    if (model) used.set(model.id, { model, item, count: grantCountIn(item, r) });
  }
  return [...used.values()].sort((a, b) => (a.model.id < b.model.id ? -1 : 1));
}
