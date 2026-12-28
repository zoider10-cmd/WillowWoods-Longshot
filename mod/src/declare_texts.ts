// Stage C in the content module (start 2): the seed's hint texts, kept in the plan by the entry (stones.ts withTexts),
// each declared by `text()` in every language read, as Python writes each Mals archive; and the stones' flow made to say
// the line without the Mask of Truth (a typed flow patch and the mod's flag it reads: texts.ts STONE_FLOW). The content
// module imports no game API: this file only longshot/content and log.

import { flag, text } from "longshot/content";
import { patch } from "./patched.ts";
import log from "longshot/log";
import { HEARD_FLAG, STONE_FILE, STONE_FLOW, STONE_HEARD_ID, STONE_TALK_BEFORE, STONE_TALK_FLAG, STONE_TALK_ID, STONE_TALK_THEN, decodeTexts, unpackTexts,
  type WithTexts } from "./texts.ts";

/** The content module's part: each text declared (text()), and the stones' flow (a flag and a patch), at most `room`
 *  declarations. Returns how many. */
export function declareTexts(plan: object, room: number): number {
  const tx = (plan as WithTexts).tx;
  if (!tx) return 0;
  const packed = decodeTexts(tx);
  const all = unpackTexts(packed);
  const n = all.length + (packed.F ? 2 : 0);
  if (n > room) {
    log.error(`content: the hints' ${n} declarations are more than Longshot's cap leaves (${room}): not declared`);
    return 0;
  }
  for (const [file, label, by] of all) text({ file, label, text: by });
  if (packed.F) {
    flag({ id: STONE_TALK_FLAG, kind: "bool", default: true });
    // (and a stone talked to is heard: the game's flag HEARD_FLAG set just before its line, which the entry sees and
    //  puts out: heard.ts; rando_seed.py stone_heard_flow did the same in Willow Woods)
    patch({ target: STONE_FLOW, flow: [
      { op: "action", id: STONE_HEARD_ID, actor: "GameDataActor", action: "EventTriggerSetGameDataBool",
        params: { GameDataName: HEARD_FLAG, Value: true, Index: -1 }, next: STONE_TALK_THEN },
      { op: "branch", id: STONE_TALK_ID, before: STONE_TALK_BEFORE, flag: `:${STONE_TALK_FLAG}`, then: STONE_HEARD_ID }] });
  }
  log.info(`content: ${all.length} hint texts declared (${all.filter(([f]) => f === STONE_FILE).length} stone lines), ` +
    `${Object.keys(all[0]?.[2] ?? {}).length} languages${packed.F ? "; the stones talk without the Mask of Truth" : ""}`);
  return n;
}
