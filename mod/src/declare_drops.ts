import { has } from "longshot";
// Stage B in the content module: the plan's drops declared (src/drops.ts). Each pick-up an item() copied from the Gold
// Skulltula token, with the item's model (modelOf) and pose, its pouch naming the item (got by touching it); taken, it
// is swapped for the seed's item (pickswap.ts). (The game's own item changed into a pick-up by changeActor, as near
// Python's pickup_pack as Longshot comes, dropped nothing in w2b6b.) Each Skulltula file's drop keys added by the placement's position (B2, typed
// key ops); each look an item() copied from the piece with the item's model
// (piece_variant_pack, its rows piece_rows), named by its placements (change()), swapped as the pick-ups are.

import { change, item, tree } from "longshot/content";
import { patch } from "./patched.ts";
import log from "longshot/log";
import { actorPath, bottlePickup, pickupGameName, LOOK_FROM, LOOK_POUCH, PICKUP_BASE, dropsByName, pickupActor, pickupLabel, pickupOptions, skullOps, standInOf } from "./drops.ts";
import type { Plan } from "./plan.ts";
import { potGameName, potsByName } from "./pots.ts";
import { lookGameModel, pickupGameModel } from "./gamemodels.ts";
import { LAKE_BOTTLE } from "./lake.ts";
import { POT_DETAIL, skullSceneDrop, looseWords, progressiveWords, skullDeathTree } from "./loosewords.ts";
import { isNamed, keyLabel, keyWords } from "./keys.ts";
import { pickupVisuals } from "./turns.ts";
import { HELD_LOW, MODEL_FEATURE, pickupInfo } from "./models.ts";

// On 4.2, modelOf and an added ModelInfoRef would both write ModelInfo.
function pickupModelFields(add: readonly { ref: string }[], model: string, modelOf: (name: string) => string) {
  return add.some(a => a.ref === "ModelInfoRef") ? {} : { model: modelOf(model) };
}

/** Declares the plan's drops; what was declared, said. `modelOf`: the content module's, asked once a model
 *  (src/gamemodels.ts modelMemo: every call of Longshot's own is a declaration). A declaration refused is logged and the rest go on (one
 *  refused throws in actor(): Longshot adds nothing of the mod's content then; a pick-up refused is thrown on, as a
 *  seed's item would be lost without it, a look refused leaves the piece's own look, and the entry's check then
 *  holds the seed: main.ts dropsHeld). */
export function declareDrops(plan: Plan, modelOf: (name: string) => string): { pickups: number; files: number; looks: number; named: number; pots: number } {
  // Older hosts reject unknown options. Keep the option absent there.
  const late = has("content.item.lateName");
  const naming = late ? { lateName: true } : {};
  log.info("content: actor prefix " + (late ? "Zed" : "Obj"));
  const d = dropsByName(plan);
  // (a key ring's or a Boss Key's own model: named by its files, as model: modelOf() can't name a mod's)
  const models = has(MODEL_FEATURE);
  const ownModel = (it: string): Record<string, string> | undefined => (models ? pickupInfo(it, plan.dk?.r) ?? undefined : undefined);
  const names: string[] = [];
  let skullTree: string | undefined;
  // (one pick-up: a Gold Skulltula's, by its check, or a pot's, one a kind of item (src/pots.ts); `self` its own game name)
  const declare = (p: { id: string; item: string; components: Parameters<typeof pickupOptions>[1]; add: readonly string[] }, self: string, taken: "touch" | "button", detail?: string): void => {
    const { components, rows } = pickupOptions(p.item, p.components);
    // A saved template can use an old name or belong to several pickups.
    if (isNamed(p.item) || standInOf(p.item) || bottlePickup(p.item)) {
      components.PouchContent.PouchActor = actorPath(self);
    }
    try {
      // (an item(), not an actor(): its row in the pouch's table and its texts. An actor() copy was taken in w2b4,
      //  its get scene played, and the pouch added nothing)
      // (a dungeon item by Longshot's name: the plain item's model and pose, its words naming the dungeon, keys.ts)
      //  (an item the game has no item actor of: its stand-in's pose, the real item's model and words, drops.ts STAND_INS)
      const actor = pickupActor(p.item), stand = standInOf(p.item);
      const own = ownModel(p.item);
      const scene = skullSceneDrop(p.item, plan.dk?.r, components.ModelInfo, own, detail, taken);
      if (scene) {
        skullTree ??= tree(skullDeathTree());
        const parts = { ...scene.components, AIInfo: { RootAIRef: skullTree } };
        names.push(item({ id: p.id, ...scene, ...naming, ...(own ? {} : pickupModelFields(scene.add, pickupGameModel(p.item), modelOf)), components: parts as never }));
        return;
      }
      // A token copied from itself may have no pouch edits. Empty change sets are invalid.
      const edits = Object.fromEntries(Object.entries(components).filter(([, fields]) => Object.keys(fields).length));
      const progressive = progressiveWords(p.item);
      const label = isNamed(p.item) ? keyLabel(p.item) : stand ? stand.words : pickupLabel(p.item);
      names.push(item({
        id: p.id, from: PICKUP_BASE, ...naming, model: modelOf(pickupGameModel(p.item)),
        ...(Object.keys(edits).length ? { components: edits as never } : {}), ...(rows ? { rows } : {}),
        name: progressive?.name ?? { en: label },
        getMessage: progressive?.getMessage ?? { en: isNamed(p.item) ? keyWords(p.item) : `You got ${label}!` },
        ...(p.add.length ? { add: p.add.map((ref) => ({ ref, from: actor })) } : {}),
      }));
    } catch (e) {
      // (never the item's own actor in its place: a chest's item can't be picked up so, and the seed's item would be
      //  lost; the throw adds none of the seed, and the entry's check holds it out of force and tells the player)
      throw new Error(`the pick-up of ${p.item} was refused (${e instanceof Error ? e.message : String(e)})`);
    }
  };
  for (const [index, p] of d.pickups.entries()) declare(p, pickupGameName(index, late), "touch");
  // (Pot shuffle: the pots' pick-ups after the Skulltulas', so a Skulltula's keeps its name; names[] holds only those)
  const potPicks = potsByName(plan).pickups;
  const skullNames = names.length;
  for (const [index, p] of potPicks.entries()) declare(p, potGameName(index, late), "button", POT_DETAIL);
  names.length = skullNames;
  const byFile = new Map<string, [number, number, number][]>();
  for (const s of d.skulls) byFile.set(s.file, [...(byFile.get(s.file) ?? []), [s.at, s.pick, s.dyn]]);
  for (const [file, rows] of byFile) {
    patch({ target: file, description: "Willow Woods: the Gold Skulltulas' drops", ops: skullOps(rows, names) as never });
  }
  const looks: string[] = [];
  for (const l of d.looks) {
    try {
      // (an item(), as the pick-ups: its rows, the pouch's among them. An actor() copy stood untaken under Link in w2b6b,
      //  nothing granted; Way 1's look had the piece's rows in the three lists, rando_seed.py piece_rows. Taken, the
      //  game grants it by its own name and pickswap.ts gives the seed's item: swaps.ts leaves its placements out)
      //  (every look a copy of the piece, LOOK_FROM, its SpecialDeal None: a container's copy raised max life in
      //  w2b13-w2b15 whatever its pouch said; l.base still says which it stands for: the drive's kind, the heal guard)
      // The piece's graph stays, which turns it, with the item's own pose where it has one (turns.ts).
      const { add, ELink, ActorInfo } = pickupVisuals(l.item);
      const own = ownModel(l.item);
      looks.push(item({ id: l.id, from: LOOK_FROM, ...naming, ...(own ? {} : pickupModelFields(add, lookGameModel(l), modelOf)), ...(add.length ? { add } : {}),
        components: { ELink, ...(own ? { ModelInfo: own } : {}), PouchContent: { ...LOOK_POUCH, ...(own ? HELD_LOW : {}) } } as never,
        rows: { ActorInfo: { ...ActorInfo, ...own } },
        // (its row in the pouch's table stays the piece's, the mark HeartPiece too: marked None, the game tells the mod of
        //  no look taken. The menu's heart is heartrow.ts's, bug 1041)
        ...looseWords(l.item) }));
    } catch (e) {
      if (l.base === LAKE_BOTTLE) throw e;
      looks.push("");
      log.warn(`content: ${l.base} showing ${l.item} not declared (${e instanceof Error ? e.message : String(e)}): it keeps its look`);
    }
  }
  let named = 0;
  for (const n of d.named) {
    if (!looks[n.look]) continue;
    change({ file: n.file, placement: n.id, actor: looks[n.look] });
    named++;
  }
  return { pickups: d.pickups.length, files: byFile.size, looks: d.looks.length, named, pots: potPicks.length };
}
