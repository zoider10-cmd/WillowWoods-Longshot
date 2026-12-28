// @way2-check suite=rules needs=data seconds=3 why="what needs the four carpenters freed asks for an adult who can win the cell fights: the Master Sword or the Bomb Bag, not the Bow or the Hookshot alone"
// The horseback archery's keeper, the Training Ground's keeper, the Wasteland gate's guard and the fortress's patrols turn friendly only once the
// four carpenters are freed, and each is freed by beating a Gerudo fighter at his cell. Seen in the game on b6fc19a
// (runs Grove660 and after): arrows take 2 of her 18 health at each opening, but five tries with the Bow and no
// sword all ended in the cell with her at 8 or 10. The owner, from play: bombs do beat her. The game's own numbers
// say the Hookshot does nothing to her. So the fights are won with the Master Sword or the Bomb Bag; the Bow may be
// added to that one list (RESCUE_WEAPONS, logic/src/needs.ts) when a win with it is seen.
// The rules asked for the Bow at the archery and for no weapon at all on several ways (the Gerudo's Card is no item
// here, so the word was dropped from the ways that named it). Now each of these asks for the Master Sword (when it
// is shuffled; otherwise the adult has it) or the Bomb Bag, and not the Bow or the Hookshot alone:
//  - the horseback archery's two prizes;
//  - everything in the Haunted Wasteland, and every way to the Desert Colossus that is not the Requiem's;
//  - in Gerudo's Fortress, what lies past the patrols: its Gold Skulltulas and the rooftop chest (the red rupee
//    chest by the gate is left: "nothing but reaching it as an adult", the owner 2026-11-23).
// With "Gerudo guards let Link pass" On the patrols do not see him, so the fortress's own checks ask nothing more;
// the keeper and the gate's guard still wait for the rescue. The Kokiri Sword in an adult's hand is not accepted:
// not seen against her.
//  - the Training Ground's keeper: its door, for the Training Ground or whatever dungeon is behind it. Its entry asks
//    for the Bomb Bag today (with everything else an adult may need), so it passes as it is.
// The Spirit Temple's way by land is the Wasteland's: its entry (DESERT) holds the Bomb Bag, so it passes as it is
// too (the rule names the rescue there all the same). The temple's two hand
// chests lie in the Colossus's area but are reached from inside the temple: with the temple moved behind another
// door their ways hold no Requiem and are still not "by land", so they are left out then.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { giftHash } from "../../mod/src/gifts.ts";
import { waysOf } from "../src/py.ts";

const WASTELAND = "HountedWasteland", COLOSSUS = "DesertColossus", FORTRESS = "GerudoFortress";
const RED_RUPEE_CHEST = "e6a415884d4825c9", NIGHT_SKULL = "81ed4ed76699e3d8", TRAINING = "GerudoTrainingGround", SPIRIT = "SpiritTemple";
// (the Spirit Temple's two hand chests, by the names the rules' own list gives them: SPIRIT_HANDS)
const byName = new Map<string, string>(Object.entries(JSON.parse(readFileSync(new URL("../../mod/data/rules65.json", import.meta.url), "utf8")).dungeon.by_actor)
  .filter(([, v]) => (v as { names: string[] }).names.length === 1).map(([d, v]) => [(v as { names: string[] }).names[0], BigInt(d).toString(16).padStart(16, "0")]));
const handsOf = (run: any): Set<string> => {
  const ids = (run.raw.SPIRIT_HANDS as string[]).map(n => byName.get(n));
  assert.ok(ids.length === 2 && ids.every(h => h && run.made.place.spots.get(h)?.[0] === COLOSSUS), "the two hand chests, in the Colossus's area");
  return new Set(ids as string[]);
};
type W = { has(w: string): boolean; a: string[] };
const problems: string[] = [];
const swordKept = new Set<string>();
const seen = { archery: 0, wasteland: 0, colossus: 0, fortress: 0, guardsOpen: 0, training: 0 };

function look(name: string, seed: number, settings: Record<string, number | string>) {
  const run = observe69(seed, settings) as any;
  const P = run.made.place, MASTER = run.raw.MASTER as string, BB = run.raw.BB as string, REQUIEM = run.raw.REQUIEM as string;
  const shuffled = !!settings.rando_master_sword, guards = !!settings.rando_gerudo_guards, SPIRIT_HANDS = handsOf(run);
  const wins = (w: W) => w.has(BB) || (shuffled ? w.has(MASTER) : true);
  const rows: Array<[string, string, string, unknown]> = [];   // [who, id, area, rule]
  for (const [who, rules] of [["seed maker", run.made.needs], ["Tracker", run.tr.tneeds]] as const)
    for (const [h, s] of P.spots) rows.push([who, h, s[0], rules.get(h)]);
  for (const [h, s] of run.w.skulls) if (!P.spots.has(h)) rows.push(["skull's own", h, s[0], run.made.skullAsks(h, s[0])]);
  for (const [h, s] of run.w.pieces) if (!P.spots.has(h)) rows.push(["piece's own", h, s[0], run.made.heartAsks(h)]);
  const archery = new Set(["archery_heart", "archery_quiver"].map(k => giftHash(k)));
  const fortressSkulls = new Set([...run.w.skulls].filter(([, s]: any) => s[0] === FORTRESS).map(([h]: any) => h));
  for (const [who, h, area, rule] of rows) {
    if (rule == null) continue;
    const ways = waysOf(rule as never) as unknown as W[];
    const bad = (which: W[], what: string) => {
      const loose = which.filter(w => !wins(w));
      if (loose.length) problems.push(`${name} ${seed}: ${what} ${h} (${who}) has a way for an adult who cannot win the cell fights: ${loose[0].a.join(", ")}`);
    };
    if (archery.has(h)) { seen.archery++; bad(ways, "the horseback archery"); }
    else if (area === WASTELAND) { seen.wasteland++; bad(ways, "the Wasteland's"); }
    else if (area === COLOSSUS) {
      if (SPIRIT_HANDS.has(h) && P.doorOf.has(SPIRIT)) continue;   // (reached from inside a moved temple: not by land)
      seen.colossus++; bad(ways.filter(w => !w.has(REQUIEM)), "the Colossus's, by land,");
    }
    else if ((P.doorOf.get(area) ?? area) === TRAINING) { seen.training++; bad(ways, "behind the Training Ground's door,"); }
    else if (area === FORTRESS && h !== RED_RUPEE_CHEST) {
      if (!guards) { seen.fortress++; bad(ways, "the fortress's"); }
      else if (h === NIGHT_SKULL && ways.some(w => !w.has(BB) && !w.has(MASTER))) seen.guardsOpen++;
    }
    // The Master Sword not shuffled: the adult has it, so nothing more is asked anywhere behind the rescue: the
    // sword is never named, and in each group some check keeps a way without the Bomb Bag.
    if (!shuffled) {
      const group = archery.has(h) ? "archery" : area === WASTELAND ? "wasteland" : area === COLOSSUS ? "colossus" : area === FORTRESS && h !== RED_RUPEE_CHEST ? "fortress" : null;
      if (group === null) continue;
      if (ways.some(w => w.has(MASTER))) problems.push(`${name} ${seed}: ${group} ${h} (${who}) names the Master Sword, which is not shuffled`);
      if (ways.some(w => !w.has(BB))) swordKept.add(group);
    }
  }
  assert.ok(fortressSkulls.size >= 2, "the fortress's Gold Skulltulas");
}
for (const [name, preset] of [["Beginner", 1], ["Standard", 2], ["Everything", 3]] as const)
  for (const seed of [1, 2]) look(name, seed, presetSettings(preset, false));
look("Standard, guards let Link pass", 1, { ...presetSettings(2, false), rando_gerudo_guards: 1 });
look("Standard, Master Sword not shuffled", 1, { ...presetSettings(2, false), rando_master_sword: 0 });
{   // Quest rewards Off: the archery's prizes stay where they are, with the same keeper.
  const run = observe69(1, { ...presetSettings(2, false), rando_quests: 0 }) as any;
  const quiver = run.made.fixedQuests.filter(([, item]: [unknown, string]) => item === "Item_Quiver_Large");
  assert.equal(quiver.length, 1, "the archery's quiver among the rewards that stay");
  for (const [rule] of quiver) for (const w of waysOf(rule) as unknown as W[])
    if (!w.has(run.raw.BB) && !w.has(run.raw.MASTER)) problems.push("Quest rewards Off: the archery's quiver has a way for an adult who cannot win the cell fights: " + w.a.join(", "));
}
assert.deepEqual(problems, []);
assert.deepEqual([...swordKept].sort(), ["archery", "colossus", "fortress", "wasteland"], "the Master Sword not shuffled: a group asks for the Bomb Bag on every way");
for (const [k, n] of Object.entries(seen)) assert.ok(n > 0, k + ": nothing looked at " + JSON.stringify(seen));
console.log("gerudo_rescue: ok", JSON.stringify(seen));
