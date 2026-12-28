// Triforce Hunt: the seed is won by finding a number of
// Triforce Pieces, as in Willow Woods (rando_seed.py at ef7532a2: triforce_numbers, triforce_take, triforce_win_flow and
// triforce_win_rows; the first port's win.ts and triforce-patches/, worked in the game on 12-06). Pure: the entry, the
// content module, the worker and the tests share it (no Longshot import here: src/triforcewin.ts is the run-time part).
//
// - The settings: rando_triforce_hunt, the pieces in the seed (COUNTS by its value, 0 off), and rando_triforce_need, the
//   pieces required (0 all of them, else that many times NEED_STEP, never more than there are). Custom only, off in every
//   preset (src/fixed.ts).
// - The pieces: the seed maker puts each where junk was and places them late, at any kind of spot (placement 81). Each is
//   an item of ours copied from the Gold Skulltula token, without the token's own count (pouch PouchSpecialDeal "None", as
//   Willow Woods made it): a chest drops it, a character's scene hands it over (songs.ts), a shelf sells it (shops.ts).
//   A Gold Skulltula, a pot and a lying piece show it as a pick-up (drops.ts STAND_INS), and nothing more is granted for
//   it (holders.ts): the count is the checks'.
// - The count: the done checks that hold a piece (checks.ts marks them `piece`): the save's own record of each check, so
//   it is kept across a save and a reload and a piece given twice is never counted twice (bug 578).
// - The win: our event WillowTriforceWin (the game's ending and credits, four steps of Defeat_Ganon's own flow), served
//   as an alias of Defeat_Ganon's flow and a patch of it made on the player's PC (tools/triforce_alias.py). On a hunt
//   seed the plain map arrival checks a flag of ours at its end and plays the event (winOps, winRows); the entry sets the
//   flag once enough pieces are found and takes Link to Hyrule Field (src/triforcewin.ts). Beating Ganon still wins.
// - Ganon's bridge (stage D's row) is not changed by the hunt, as in Willow Woods: the castle, the
//   bridge and Ganon stay as their own settings say, and beating him is the game's own ending either way.

/** The seed maker's piece (TRIFORCE_ITEM) and the game's item it is copied from (TRIFORCE_PARENT). */
export const TRIFORCE_ITEM = "Item_TriforcePiece";
export const PIECE_FROM = "Item_Token_Gold";
/** Our item's id: short, so its game name stays under 25 letters (Item_M<8 hex>_TriPiece, 23; Willow Woods' note: a
 *  longer one stopped the item get in another randomizer). */
export const PIECE_ID = "TriPiece";
/** What a scene hands over where the seed holds a piece (a gift, a Great Fairy, a song's lesson): one green rupee. A scene
 *  can't hand over the piece itself, an item of ours the pouch holds none of: seen in the game 2026-12-22 (bug 612), the
 *  bridge's gift and a fairy's showed their scene and no grant came, so the gift stayed open and the piece uncounted. A
 *  gift of rupees is seen to tick (bug 611's purple rupee); the piece is the check's tick alone (holders.ts). */
export const PIECE_GIFT = "TBox_Rupee_Green";
/** Willow Woods' words for the piece (TRIFORCE_WORDS), English. */
export const PIECE_WORDS = { name: "Triforce Piece", description: "A shard of the sacred Triforce. Find enough of them to win.",
  getMessage: "You found a Triforce Piece!" } as const;
/** The pouch's row of the piece: no Gold Skulltula count (Willow Woods' PouchSpecialDeal). */
export const PIECE_POUCH = { PouchSpecialDeal: "None" } as const;
/** TRIFORCE_COUNTS and TRIFORCE_NEED_STEP (the seed maker's, checked against its tables by the tests). */
export const COUNTS = [0, 10, 20, 30, 40, 50] as const;
export const NEED_STEP = 5;
/** The largest rando_triforce_need (45 required). */
export const NEED_MAX = 9;

/** The ending: our event's flow, served as an alias of the game's Defeat_Ganon flow (tools/triforce_alias.py) */
export const WIN_EVENT = "WillowTriforceWin";
export const WIN_FLOW = "Event/EventFlow/WillowTriforceWin.bfevfl.zs";
export const WIN_BASE = "Event/EventFlow/Defeat_Ganon.bfevfl.zs";
/** The event's rows are copied from the row of Ganon's fall (TRIFORCE_WIN_FROM), its two scenes its child events. */
export const WIN_FROM = "InsideGanonCastle_Dungeon_BossDie_2";
export const WIN_SCENES = ["Dm_Ending_0000", "Dm_StaffCredit_0000"] as const;
/** The two event tables (EVENT_TABLES): the settings' and the analyzed one's. */
export const EVENT_TABLES = ["RSDB/EventSetting.Product.111.rstbl.byml.zs", "RSDB/GameAnalyzedEventInfo.Product.111.rstbl.byml.zs"] as const;
/** The plain map arrival (its flow and its row), whose end checks WON. */
export const ARRIVE = "Dm_SY_BancChangeArrive";
export const ARRIVE_FLOW = "Event/EventFlow/Dm_SY_BancChangeArrive.bfevfl.zs";
/** Its last step (UISystemActor EventWaitCloseLoadingFade): the check goes before it (12-06: at the arrival's start Link froze). */
export const ARRIVE_LAST = "Event4";
/** Our flag (not saved): set by the entry at the win, cleared by the arrival as it plays the ending. */
export const WON = "TriforceWon";
const COPY = "WillowArriveCopy";

/** triforce_numbers(hunt, need): [the pieces in the seed, the pieces required]; [0, 0] when the hunt is off. */
export function triforceNumbers(hunt: number, need: number): [number, number] {
  const total = hunt > 0 && hunt < COUNTS.length ? COUNTS[hunt] : 0;
  return [total, need > 0 ? Math.min(total, need * NEED_STEP) : total];
}

/** The hunt's settings as the seed has them: null when off. */
export function huntOf(s: Readonly<Record<string, number | string>>): { total: number; need: number } | null {
  const [total, need] = triforceNumbers(Number(s.rando_triforce_hunt ?? 0), Number(s.rando_triforce_need ?? 0));
  return total ? { total, need } : null;
}

/** The pieces at a spot the mod has no way to give at (`nowhere`: their hashes): such a piece could never be had. */
export function triforceLost(gives: Iterable<readonly [string, string]>, nowhere: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const [h, item] of gives) if (item === TRIFORCE_ITEM && nowhere.has(h)) out.push(h);
  return out;
}

/** Our own copies of items, by the id the content module gives each (main.ts COPIES), and the item each stands for. */
const OUR_COPIES: Readonly<Record<string, string>> = { [PIECE_ID]: TRIFORCE_ITEM, HeldOcarinaTime: "Item_Ocarina_Time",
  HeldOcarinaFairy: "Item_Ocarina_Fairy", MasterSwordGet: "Weapon_Sword_Master" };
/** The seed's name of an item the game says it gave: a scene that hands over a copy of ours tells the copy's game name
 *  (Item_M<8 hex>_HeldOcarinaTime), which no check holds, so its check stayed open (bug 599). */
export function seedItemOf(name: string): string {
  const id = /^[A-Za-z]+_M[0-9a-f]{8}_(\w+)$/.exec(name)?.[1];
  return (id !== undefined && Object.hasOwn(OUR_COPIES, id) ? OUR_COPIES[id] : undefined) ?? name;
}

/** The pieces found: the done checks that hold one. */
export function piecesFound<C extends { piece?: boolean }>(checks: Iterable<C>, done: (c: C) => boolean): number {
  let n = 0;
  for (const c of checks) if (c.piece && done(c)) n++;
  return n;
}

/** The screen's and the tracker's words for the count. */
export function countWords(found: number, need: number, total: number): string {
  return `Triforce Piece ${found} of ${need}` + (need < total ? ` (${total} in the seed)` : "");
}

/** What one look at the count does (pure, for the tests): "win" once `need` are found and the win is not kept yet;
 *  "told" when the count moved past what was told; "none" else. */
/** `waits`: the save says itself that the ending has not started (triforcewin.ts): a win left before it is played after all. */
export function huntLook(found: number, need: number, told: number, won: boolean, savedTarget?: unknown, waits = false): "win" | "resume" | "told" | "none" {
  // A chest autosave can include the last piece before startWin can mark it.
  // Only the first count of a loaded, tracked hunt is a resume. A live crossing wins.
  if (told < 0 && !won && !waits && need > 0 && found >= need && savedTarget === need) return "resume";
  if (!won && found >= need && need > 0) return "win";
  return found !== told ? "told" : "none";
}

/** The arrival's typed flow ops (the first port's, worked 12-06): before its last step, while our flag is set, a copy of
 *  the loading fade's wait, the flag cleared, then the ending. `wonName`: our flag's game name (content's flag()). */
export function winOps(wonName: string) {
  return [
    { op: "action", id: "TriforceWin", actor: "EventSystemActor", action: "EventTransition",
      params: { IsWaitEnd: true, SpecialEventActionType: 1, FadeInTypeEventEnd: 0, EventName: WIN_EVENT } },
    { op: "action", id: "TriforceWonClear", actor: "GameDataActor", action: "EventTriggerSetGameDataBool",
      params: { GameDataName: wonName, Index: -1, Value: false }, next: "TriforceWin" },
    { op: "action", id: "TriforceFade", actor: "UISystemActor", action: "EventWaitCloseLoadingFade",
      params: { IsWaitEnd: true }, next: "TriforceWonClear" },
    { op: "branch", id: "TriforceIfWon", before: ARRIVE_LAST, flag: `:${WON}`, then: "TriforceFade" },
  ];
}

/** The two tables' rows patches ([table, ops], as triforce_win_rows and the first port's): our event's row copied from
 *  Ganon's fall's, with our flow and entry (the settings' table) or the two scenes as its children and no subflow (the
 *  analyzed one); and the plain arrival's analyzed row given our event as its one child event. That row has no list of
 *  child events, and a rows `set` adds no field, so it is made again from a copy (add's set adds what the copy lacks). */
export function winRows(): [string, unknown[]][] {
  return [
    [EVENT_TABLES[0], [{ op: "add", key: WIN_EVENT, from: WIN_FROM,
      set: { FlowchartFileName: `Work/Event/EventFlow/${WIN_EVENT}.evfc`, EntryPointName: WIN_EVENT } }]],
    [EVENT_TABLES[1], [
      { op: "add", key: WIN_EVENT, from: WIN_FROM, set: { ChildEventList: [...WIN_SCENES], SubFlowList: [] } },
      { op: "add", key: COPY, from: ARRIVE, set: { ChildEventList: [WIN_EVENT] } },
      { op: "remove", key: ARRIVE },
      { op: "add", key: ARRIVE, from: COPY },
      { op: "remove", key: COPY },
    ]],
  ];
}

/** What a hunt seed declares in the content module: the piece, our flag, the arrival's flow patch and two rows patches. */
export const TRIFORCE_DECLARATIONS = 5;

/** The read-back of winRows as the game serves the tables ([table name, ops] for rowcheck.ts rowsHeld): our event's row
 *  in each, and the arrival's one child event. */
export function winRowChecks(): [string, { op: "set"; key: string; path: string; value: unknown }[]][] {
  return [
    ["EventSetting", [{ op: "set", key: WIN_EVENT, path: "FlowchartFileName", value: `Work/Event/EventFlow/${WIN_EVENT}.evfc` },
      { op: "set", key: WIN_EVENT, path: "EntryPointName", value: WIN_EVENT }]],
    ["GameAnalyzedEventInfo", [{ op: "set", key: WIN_EVENT, path: "ChildEventList", value: [...WIN_SCENES] },
      { op: "set", key: ARRIVE, path: "ChildEventList", value: [WIN_EVENT] }]],
  ];
}
