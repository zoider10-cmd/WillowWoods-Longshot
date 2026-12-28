// What the seed's shop shelves show: a named Boss Key, a key ring (Key rings on) and the Triforce Piece in our own models
// (models.ts), as a chest shows them (the owner, 2026-12-24; bug 609). The shelf's actor is what stands on the shelf,
// over the counter and in Link's hands, so its model, size and height are set here once. Nothing of it is in a seed:
// each start reads the kept plan so, and a Longshot without static meshes shows the game's items from the same plan.
// What is sold stays the seed's item: the item, the price, the flag, the name and the pouch content are not touched.
// Pure: the content module (what it declares), the entry (what it reads back, the poses) and the tests share it.
//
// The heaps stay the shelf's own. A shelf's (planShops) are at least the Goron Tunic's shelf's and 32 KB: 147,096 and
// 70,824 bytes. Ours are the small key's and the token's models with their one shape's lines changed (the same bones,
// materials and shapes, so the same instance): 93,576 and 7,624 bytes in the game's own list of actors, their animation
// graphs included, which these shelves lack. The mesh and its images are resources, in heaps Longshot sizes by the file.

import { SHELF_LIFT, SHELF_LOOKS, modelInfo, pickupInfo, shelfModels, type ShelfLook } from "./models.ts";
import type { Plan } from "./plan.ts";
import { plainOf, SMALL_KEY } from "./keys.ts";
import type { ShelfPlan, ShopPlan } from "./shops.ts";
import { TRIFORCE_ITEM } from "./triforce.ts";

function shown(s: ShelfPlan, info: { ModelProjectName: string; FmdbName: string }, look: ShelfLook): ShelfPlan {
  // (its own model, place and turn left out, with what it took of other actors for them: addsOf's are its pouch content)
  const { lift: _l, scale: _s, turn: _t, m: _m, x: _x, a: _a, f: _f, ...kept } = s;
  const [x, y, z] = look.box, v = look.scale;
  return { ...kept, o: 1, lift: SHELF_LIFT, scale: v, m: { ...info, DebugModelScale: { X: v, Y: v, Z: v } },
    x: { ...info, "ModelAabbMin/X": -x, "ModelAabbMin/Y": 0, "ModelAabbMin/Z": -z, "ModelAabbMax/X": x, "ModelAabbMax/Y": y, "ModelAabbMax/Z": z } };
}

/** The plan's shops as this start shows them. `own`: this Longshot shows our models (has(MODEL_FEATURE)). The same
 *  object where no shelf shows one. */
export function shownShelves(plan: Pick<Plan, "sh" | "dk" | "tf">, own: boolean): ShopPlan | undefined {
  const sh = plan.sh;
  if (!sh) return sh;
  const keys = own ? shelfModels(plan) : null;
  const S = sh.S.map((s) => {
    // Bug 1275. Apply these at display time so existing seeds also benefit. The game's Slingshot
    // pose stands it up. The old extra turn for the bare model would tip it back onto its edge.
    if (s.item === "Item_Range_SlingShot") {
      const { turn: _turn, ...rest } = s;
      return { ...rest, lift: 0.22 };
    }
    if (s.item === "Item_StickBag_Large") {
      const scale = 0.64;
      return { ...s, scale, ...(s.m ? { m: { ...s.m, DebugModelScale: { X: scale, Y: scale, Z: scale } } } : {}) };
    }
    if (!keys) return s;
    const key = keys.get(s.id);
    if (key) return shown(s, modelInfo(key.model), plainOf(key.item) === SMALL_KEY ? SHELF_LOOKS.ring : SHELF_LOOKS.boss);
    return s.tp && plan.tf ? shown(s, pickupInfo(TRIFORCE_ITEM)!, SHELF_LOOKS.piece) : s;
  });
  return S.some((s, i) => s !== sh.S[i]) ? { ...sh, S } : sh;
}
