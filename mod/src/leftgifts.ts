// The gifts asked of Longshot that have not come yet (bug 912). Longshot ties a gift to the save slot played when it was
// asked for, and gives it only while that slot is played. It holds every gift while a save or a load is under way (10 to
// 12 s after a load), and an autosave in that time goes to another slot. A gift asked for since the load goes along with
// that save; one asked for before it stays with the old slot. In the new one its check was done and noted as paid, and
// nobody asked again: the item was lost to the play that went on.
//
// So the save keeps the gifts asked for and not come, and they are asked for again, by their own keys, once the slot
// played has changed, and after a load. What keeps it to once is Longshot's list of keys, one for each slot: a save into
// another slot takes the keys of what was given along, so a gift that came, or that went along, is answered "known" there
// and nothing is given. A gift that came is off the list, and with none on it nothing is asked, read or written.
//
// One refused (bugs 833, 930), or taken off the queue again by the game ("dropped": its key is forgotten), stays on the
// list and is asked for again by the same key. One leaves the list only when it came: Longshot says so, or calls its key
// known while nothing of the mod's waits.
//
// Longshot can forget the slot in the middle of a play (standstill.ts, bugs 688 and 921): the notes are put back, but it
// knows no key where no slot is, and the next save drops those of the slot saved to (its items.rs, New). Asked for then,
// a gift that came would come again. So nothing is asked for while no slot is known, and what is on the list as the notes
// come back is marked (`was`), in the save too: it is asked for again only from a save made before that. What waited comes
// by itself, as Longshot hands it to that next save; saved in the slot it was in, with nothing waiting, it came. Saved in
// another slot it can't be told which, and is not asked for: not come there is less harm than twice.
//
// One that Longshot never took (`no`: "new": refused, or dropped, and never accepted before) did not come, a standstill or
// not (bug 988): it is asked for again after the next save. A refusal of a later asking tells nothing of whether it came
// before ("again"): after a standstill such a one is neither asked for nor counted as come. The mod's own gate (GateShut:
// a boss dream, play held, the notes away) is no answer of Longshot's, and no try.
//
// Not on the list, though they go the same road (they ask Longshot by themselves): the shop shelves' (shopsales.ts, one
// paid for after a load; shelfnet.ts, a shelf's upgrade), progressive.ts's (a lost step, a bag's fill, a chest's net), the
// ammunition of ammo.ts, the adult start's sword and the starting items.
// Pure: the caller gives it the game.

/** A gift asked for: its grant's key, the item asked for (an upgrade's own step, never worked out anew), and how many when
 *  more than one. `was`: the slot it was asked in, forgotten by Longshot since (NO_SLOT: not known): never asked for again.
 *  `no`: its last asking was refused, and it never was Longshot's ("new"), or may have been ("again"). */
export interface LeftGift { readonly key: string; readonly item: string; readonly count?: number; readonly was?: number; readonly no?: Refused }
type Refused = "new" | "again";
/** The mod's own gate is shut (holders.ts grantPrize): Longshot was not asked. */
export class GateShut extends Error {}
const NO_SLOT = -1;

/** The gifts of a save's record, each once. */
function giftsOf(raw: unknown): LeftGift[] {
  const out: LeftGift[] = [];
  if (Array.isArray(raw)) for (const g of raw as (Partial<LeftGift> | null)[])
    if (typeof g?.key === "string" && typeof g.item === "string" && !out.some((o) => o.key === g.key))
      out.push({ key: g.key, item: g.item, ...(Number.isInteger(g.count) && g.count! > 1 ? { count: g.count! } : {}),
        ...(Number.isInteger(g.was) ? { was: g.was! } : {}), ...(g.no === "new" || g.no === "again" ? { no: g.no } : {}) });
  return out;
}

export interface LeftDeps {
  /** the save slot played (null: none yet) */
  readonly slot: () => number | null;
  /** the map Link is in (null: not known) */
  readonly map: () => string | null;
  /** how many of the mod's gifts wait for the slot played (null: not known) */
  readonly waiting: () => number | null;
  /** the save's record (anything but a list: none) */
  readonly load: () => unknown;
  readonly keep: (gifts: LeftGift[]) => void;
  /** asks Longshot for it once more */
  readonly ask: (gift: LeftGift) => Promise<unknown>;
  readonly log: (text: string) => void;
}

/** Frames of play between a change of slot, or a load, and the asking: Longshot moves its list to the new slot at the end
 *  of the frame that tells of it, and asked before that a key could be answered for what the slot held until then. */
export const ASK_AFTER = 3;
/** Frames between two looks at whether anything still waits. */
export const LOOK_EVERY = 60;

/** Frames between two asks for one that was refused, and how many times after each load, change of slot or new map. */
export const REFUSED_EVERY = 300;
export const REFUSED_TRIES = 5;

export class LeftGifts {
  private gifts: LeftGift[] = [];
  private slot: number | null = null;
  /** frames until they are asked for (0: they were, in this slot) */
  private due = 0;
  private looked = 0;
  /** counts the loads: an answer to what was asked in the save before is not this save's */
  private loads = 0;
  /** the gifts refused since the load, the change of slot or the last map: how often (0: by the mod's own gate alone) */
  private readonly refused = new Map<string, number>();
  private again = 0;
  /** the slot last known before it was forgotten */
  private home: number | null = null;
  private map: string | null = null;
  /** the keys Longshot is known to have had, this session: a refusal of one of these is never "new" */
  private readonly met = new Set<string>();
  constructor(private readonly d: LeftDeps) { this.loaded(); }

  /** Another save's data is current (or the mod starts): its own gifts. `back`: no load, the notes put back.
   *  `read`: the slot the load is told of. Told while Longshot knows no slot (the notes put back after a load that read as
   *  the title once more), what waits stays with that slot, so nothing is given up: it is asked for after the next save. */
  loaded(back = false, read: number | null = null): void {
    this.loads++;
    this.refused.clear();
    this.gifts = this.read();
    const now = this.slotNow();
    if (!back) this.home = now ?? read ?? this.slot ?? this.home;
    if (back || (now === null && read === null)) this.forgotten();
    this.slot = now;
    this.due = this.gifts.some((g) => g.was === undefined) ? ASK_AFTER : 0;
  }

  /** Longshot no longer knows the keys of these: marked so in the save too, before it is written. Not one it never had. */
  private forgotten(): void {
    if (!this.gifts.some((g) => g.was === undefined && g.no !== "new")) return;
    this.gifts = this.gifts.map((g) => {
      if (g.was !== undefined || g.no === "new") return g;
      if (g.no) this.d.log(`${g.item} (${g.key}): whether it came is not known: neither asked for again nor counted as come`);
      return { ...g, was: g.no ? NO_SLOT : this.home ?? NO_SLOT };
    });
    this.d.keep([...this.gifts]);
  }
  /** The save's own list. (One noted as never taken in a save from before it came, that save loaded again: Longshot has its key.) */
  private read(): LeftGift[] {
    try {
      return giftsOf(this.d.load()).map((g) => { const { no, ...rest } = g; return no && this.met.has(g.key) ? rest : g; });
    } catch { return []; }
  }
  /** Notes how the last asking of `key` was refused (undefined: it was not). */
  private note(key: string, no: Refused | undefined): void {
    if (!this.gifts.some((g) => g.key === key && g.no !== no)) return;
    this.gifts = this.gifts.map((g) => { if (g.key !== key) return g; const { no: _, ...rest } = g; return no ? { ...rest, no } : rest; });
    this.d.keep([...this.gifts]);
  }
  private has(key: string): boolean { return this.gifts.some((g) => g.key === key); }
  private slotNow(): number | null { try { return this.d.slot(); } catch { return null; } }
  /** On another map than before: those refused past their tries have theirs anew. */
  private lookAtMap(): void {
    let map: string | null = null;
    try { map = this.d.map(); } catch { map = null; }
    if (map === null || map === this.map) return;
    const first = this.map === null;
    this.map = map;
    if (!first) for (const [key, times] of this.refused) if (times > REFUSED_TRIES) { this.refused.set(key, 0); this.again = ASK_AFTER; }
  }

  /** A gift is asked for now, `answer` Longshot's. */
  asked(key: string, item: string, answer: Promise<unknown>, count = 1): void {
    // (the save's own list, read anew: one asked for by another's listener to the load, before this one's, must not carry
    //  the gifts of the save before into the save loaded)
    this.gifts = this.read();
    if (!this.gifts.length) { this.slot = this.slotNow(); this.due = 0; }
    const had = this.gifts.find((g) => g.key === key), no = had ? had.no : this.met.has(key) ? "again" : "new";
    if (had?.no) this.note(key, undefined);
    if (!had) { this.gifts.push({ key, item, ...(count > 1 ? { count } : {}) }); this.d.keep([...this.gifts]); }
    this.looked = 0;
    this.heed({ key, item, ...(count > 1 ? { count } : {}) }, answer, no);
  }
  /** One of the list asked for once more. Until the answer it may be Longshot's, so its `no` goes, and is put back. */
  private askAgain(g: LeftGift, idle = false): Promise<unknown> {
    this.note(g.key, undefined);
    const answer = this.d.ask(g);
    this.heed(g, answer, g.no, idle);
    return answer;
  }
  /** "given": it came. "known": it came long ago, or is still on its way; `idle`, asked while nothing waited: it came.
   *  `no`: what was known of it before this asking. */
  private heed(gift: LeftGift, answer: Promise<unknown>, no: Refused | undefined, idle = false): void {
    const load = this.loads, slot = this.slot;
    void answer.then((r) => {
      if (load !== this.loads) return;
      if (r === "dropped") { this.wasRefused(gift, "new"); return; }
      if (r === "known") this.met.add(gift.key);
      this.refused.delete(gift.key);
      if (r === "given" || (idle && r === "known" && slot === this.slot)) this.came(gift.key);
    }, (e) => {
      if (load !== this.loads) return;
      if (e instanceof GateShut) this.wasRefused(gift, no, 0); else this.wasRefused(gift, no ?? "again");
    });
  }
  /** `tries`: 0 for the mod's own gate, which this list's steps wait for (seedplay.ts): asked for again soon after. */
  private wasRefused(gift: LeftGift, no: Refused | undefined, tries = 1): void {
    if (!this.has(gift.key)) {
      if (!this.gifts.length) { this.slot = this.slotNow(); this.due = 0; }
      this.gifts.push(gift); this.d.keep([...this.gifts]);
    }
    this.note(gift.key, no);
    const times = (this.refused.get(gift.key) ?? 0) + tries;
    this.refused.set(gift.key, times);
    if (this.again <= 0) this.again = tries ? REFUSED_EVERY : ASK_AFTER;
    if (tries && times > REFUSED_TRIES) this.d.log(`${gift.item} (${gift.key}) refused ${times} times: asked for again on the next map, after a load or in another slot`);
  }

  /** The gift of `key` came into the save played. */
  came(key: string): void {
    this.met.add(key);
    if (!this.has(key)) return;
    this.gifts = this.read();
    if (!this.has(key)) return;
    this.gifts = this.gifts.filter((g) => g.key !== key);
    this.d.keep([...this.gifts]);
  }

  /** Each frame in play. */
  step(): void {
    if (!this.gifts.length) return;
    const now = this.slotNow();
    if (now === null) return;   // (asked in no slot, no key is known: it would be given again)
    this.lookAtMap();
    if (now !== this.slot) {
      this.looked = 0;
      // (a new game's first save: what was asked for in no slot is every slot's, and goes along)
      if (this.slot !== null) this.due = ASK_AFTER;
      this.slot = now;
    }
    if (this.due > 0) {
      if (--this.due) return;
      this.looked = 0;
      this.refused.clear();
      for (const g of this.gifts) if (g.was === undefined) {
        void this.askAgain(g).then((r) => this.d.log(`${g.item} (${g.key}) had not come yet, asked for again in slot ${now}: ${String(r)}`),
          (e) => this.d.log(`${g.item} (${g.key}) had not come yet, not asked for again: ${e}`));
      }
      return;
    }
    if (this.refused.size && this.again > 0 && --this.again === 0)
      for (const g of this.gifts) if (g.was === undefined && (this.refused.get(g.key) ?? REFUSED_TRIES + 1) <= REFUSED_TRIES) {
        this.d.log(`${g.item} (${g.key}) was refused: asked for again`);
        void this.askAgain(g);
      }
    // (one whose coming the save could not note, being made in that very moment, or that nobody told of; or one the game
    //  took off the queue, its asking before the load. Its key tells: known, it came; else it waits anew)
    if (++this.looked % LOOK_EVERY) return;
    let waiting: number | null = null;
    try { waiting = this.d.waiting(); } catch { waiting = null; }
    if (waiting !== 0) return;
    for (const g of this.gifts) {
      if (this.refused.has(g.key)) continue;
      if (g.was === undefined) void this.askAgain(g, true);
      else if (now === g.was) {
        this.d.log(`${g.item} (${g.key}): asked for before Longshot forgot slot ${now}, saved in it now and nothing waits: it came`);
        this.came(g.key);
      }
    }
  }
}
