// The game's own count of what each shop shelf has sold, Shop_SoldNum.<keeper>.<place 0-7>, which a shelf with one in stock
// is "Sold out" by. It is kept in the save, and the game sets it back when a new day comes (its ResetTypeValue, one bit an
// occasion as potsback.ts says: 2), not at New Game (8): so a New Game after a purchase in the same session, or after a save
// with sales was loaded, began with those shelves sold out, and was saved so (bug 1271). Two cures:
// - a seed's plan names the counts' places in the game's flag list (main.ts startFlags, when the seed has shops), and the
//   content module gives them the New Game bit too. A load does the same reset, then puts the save's own numbers in;
// - what is wrong already, in a save made before or a seed whose plan has no such places, is put back in play: SoldCounts.
//
// SoldCounts looks once after a load or a New Game, when the flags are the save's own for sure and no shop is visited. A
// shelf of ours for sale by its flag, with no sale of it known, whose count is above 0 then, carries another game's sale: the
// next look puts it back to 0. A count that goes up after that first look, of one shelf and with rupees paid to a keeper, is a
// sale made here, whether or not shopsales.ts found the shelf: the save keeps that (COUNTED_KEY), and such a shelf is never put
// back, nor one of a payment given up before the first look. So a shelf bought is not sold twice by this.
//
// A count that goes up any other way is never kept as a sale. With no talk since the last looks nothing can have been bought: the
// save's flags were read again. An ordinary Try Again is told as a load (save.loaded; seen in the game, 12-25) and begins anew
// here; the one after Ganondorf is not told, by our reading. Such a count is put back like one of the first look. One that goes up
// in a talk with nothing paid, or two shelves' at once, is left as it is until the next load.
//
// A payment made before the first look can be for any shelf of its price, and one of them may carry another game's count.
// They are told apart by a reading made before it, in quiet play with no payment waiting: what was up then was sold out,
// and nobody could buy it. With no such reading (he went to a counter within seconds of the load) the sale tells, once it is
// found; if none is found, all of them stay sold out, one with another game's count too.
//
// Rupees paid to a keeper before the first look with no shelf found that they can be for: one of his shelves may be bought, and
// nothing of that shop is put back, nor kept as sold, until the next load (of any shop, where Link's place is not known).
//
// A purchase that 0.0.4 or older found no shelf for left no record of its own, and looks like another game's count. Two notes
// may tell of it still: the last payment's shelves (shelfnet.ts, ammopaid.ts; the save's `paid`), and Link having what only
// that shelf had (`held`). A shelf is then left sold out. Not where the note names several with a count: which was bought is
// not known, and the others would be shut for good. What stays shut wrongly: another game's count on a shelf the note names
// alone, when its payment was no shop's (a scrub's at the door, of that price).
//
// Known limits, accepted (12-27): a one-of-a-kind item given by a cheat keeps a spoiled shelf that sells it shut; and so may a
// purchase of the same price within four seconds of loading a spoiled save, when no shelf is found for it.

/** The game's New Game (8) beside its new day (2). */
export const RESET_DAY = 2, RESET_NEW_GAME = RESET_DAY + 8;
const PLACES = 8;
/** Each shop's keepers, child's and adult's, by the names the counts have (rando_seed.py's `params` name goods lists, some
 *  without the age). A shop's shelves are the same for all of its keepers. */
export const KEEPERS: Readonly<Record<string, readonly string[]>> = {
  kokiri: ["Npc_Kokiri_001_Shop_Child", "Npc_Kokiri_001_Shop_Child_ShortStock", "Npc_Kokiri_001_Shop_Adult"],
  general: ["Npc_Hylia_018_Shop_Child"], medicine: ["Npc_Hylia_020_Shop_Child"], bombchu: ["Npc_Hylia_021_Shop_Child"],
  goron: ["Npc_Goron_011_Shop_Child", "Npc_Goron_011_Shop_Adult"], zora: ["Npc_Zora_011_Shop_Child", "Npc_Zora_011_Shop_Adult"],
  kgeneral: ["Npc_Hylia_018_Shop_Adult"], kmedicine: ["Npc_Hylia_020_Shop_Adult"],
};
/** the Happy Mask Shop's: none of our shelves */
const MASKS = "Npc_Hylia_023_Shop_Child";
const nameOf = (keeper: string, place: number): string => `Shop_SoldNum.${keeper}.${place}`;
/** The counts of a shelf by its id in the plan ("kokiri_5"); none for a shop not known here. */
export function countsOf(id: string): string[] {
  const m = /^([a-z]+)_([0-7])$/.exec(id);
  return m && Object.hasOwn(KEEPERS, m[1]) ? KEEPERS[m[1]].map((k) => nameOf(k, Number(m[2]))) : [];
}
/** All of the game's: 13 keepers of eight places. */
export const allCounts = (): string[] => [...Object.values(KEEPERS).flat(), MASKS].flatMap((k) => Array.from({ length: PLACES }, (_, i) => nameOf(k, i)));

/** The save's record of the shelves whose count went up in its own play, by check id. */
export const COUNTED_KEY = "shelvesCounted";
/** A shelf: its check id, its name for the log, its counts' names. */
export interface Counted { readonly id: string; readonly name: string; readonly counts: readonly string[] }
export interface CountsIo {
  /** null for a name the game does not have now */
  read(names: string[]): (number | null)[];
  write(name: string, value: number): void;
  keep(ids: string[]): void;
  /** whether Link has the item of a shelf that is the seed's only one of it */
  held(id: string): boolean;
  /** a load: names that could not be read may be now */
  fresh(): void;
  info(text: string): void;
  warn(text: string): void;
}
/** A shelf now: for sale by its flag; the same, and a payment waits that may be its; else sold, for all that is known. */
export type ShelfNow = "open" | "paying" | "sold";
/** The counts read: all at once, and after a throw one by one, those that throw left out until the next load (`fresh`), null.
 *  Says once what is left out, or that the repair is off as none can be read. */
export function readerOf(many: (names: string[]) => (number | null)[], warn: (text: string) => void): ((names: string[]) => (number | null)[]) & { fresh(): void } {
  const bad = new Set<string>(), said = new Set<string>();
  const once = (text: string): void => { if (!said.has(text)) { said.add(text); warn(text); } };
  const read = (names: string[]): (number | null)[] => {
    const ask = names.filter((n) => !bad.has(n)), got = new Map<string, number | null>();
    if (ask.length) {
      try { many(ask).forEach((v, i) => got.set(ask[i], v)); }
      catch (e) {
        for (const n of ask) { try { got.set(n, many([n])[0]); } catch { bad.add(n); } }
        const out = ask.filter((n) => bad.has(n));
        if (!got.size) once(`sales: none of the game's sold counts can be read, putting them back is off until the next load: ${e}`);
        else if (out.length) once(`sales: sold counts that can't be read, left out: ${out.join(", ")}: ${e}`);
      }
    }
    return names.map((n) => got.get(n) ?? null);
  };
  return Object.assign(read, { fresh: (): void => bad.clear() });
}
/** writes of one count before it is left as it is */
const TRIES = 10;

export class SoldCounts {
  private shelves: readonly Counted[] = [];
  /** the counts at the last look (null: no first look since the load) */
  private seen: Map<string, number> | null = null;
  /** another game's counts, to be put back: what each was, and the times it was written */
  private wrong = new Map<string, { shelf: Counted; was: number; tries: number }>();
  /** shelves whose count went up since the first look, or was up at it with a sale of theirs under way */
  private rose = new Set<string>();
  /** those of them no sale was known for at the last look */
  private due = new Set<string>();
  /** rupees were paid to a keeper, a talk was on: since the last two quiet looks */
  private paidIn = false;
  private talked = false;
  private calm = 0;
  /** the one shelf whose count went up in a talk before any payment was seen in it: the payment may be seen a look later */
  private loose: string | null = null;
  /** the shelves of the shops where rupees were paid before the first look and no shelf was found for them */
  private doubt = new Set<string>();
  private bought = new Set<string>();
  /** the counts above 0 in quiet play before the first look, before any payment (null: not read) */
  private early: Set<string> | null = null;
  /** shelves with a count at the first look whose payment was still waiting: one of them bought, or none */
  private unsure = new Set<string>();
  private paid: readonly (readonly string[])[] = [];
  private known = false;
  constructor(private readonly io: CountsIo) {}

  /** A load, a New Game: `bought` the save's record (COUNTED_KEY); null: it can't be read, or the save may be one that no
   *  New Game of this seed began, and nothing is put back in it. `paid`: the shelves of payments of the save's that no
   *  shelf was found for. */
  begin(shelves: readonly Counted[], bought: unknown, paid: readonly (readonly string[])[] = []): void {
    this.shelves = shelves.filter((s) => s.counts.length);
    this.seen = null;
    this.wrong.clear();
    this.rose.clear();
    this.due.clear();
    this.paidIn = this.talked = false;
    this.calm = 0;
    this.loose = null;
    this.early = null;
    this.unsure.clear();
    this.doubt.clear();
    this.io.fresh();
    this.paid = paid;
    this.known = bought !== null;
    this.bought = new Set(Array.isArray(bought) ? bought.filter((x): x is string => typeof x === "string") : []);
  }

  private names(): string[] { return this.shelves.flatMap((s) => s.counts); }
  private readNow(n: number): string {
    const all = this.names().length;
    return `, first look, ${n === all ? "all" : `${n || "none"} of ${all}`} read`;
  }
  private now(): Map<string, number> {
    const names = this.names(), out = new Map<string, number>();
    if (names.length) this.io.read(names).forEach((v, i) => { if (v !== null) out.set(names[i], v); });
    return out;
  }
  private isBought(ids: readonly string[]): void {
    const more = ids.filter((id) => !this.bought.has(id));
    if (!more.length) return;
    for (const id of more) this.bought.add(id);
    this.io.info(`sales: the game counts ${more.join(", ")} as sold here, no shelf found for the sale: left sold out`);
    this.io.keep([...this.bought]);
  }

  /** Before the flags are the save's own for sure: what is up already. Read in quiet play with no payment waiting; from then
   *  on a count seen at 0 is off it. */
  before(shelf: (id: string) => ShelfNow, quiet: boolean): void {
    if (!this.known || !this.shelves.length || this.seen) return;
    if (!this.early && (!quiet || this.shelves.some((s) => shelf(s.id) === "paying"))) return;
    const now = this.now(), up = (n: string): boolean => (now.get(n) ?? 0) > 0;
    this.early = new Set(this.early ? [...this.early].filter(up) : [...now.keys()].filter(up));
  }

  /** Rupees were paid to a keeper. */
  payment(): void {
    this.paidIn = true;
    this.calm = 0;
    if (this.loose) this.rose.add(this.loose);
    this.loose = null;
  }

  /** Rupees were paid to a keeper and no shelf can be told for them. `ids`: his shop's shelves (null: which shop is not known). */
  unplaced(ids: readonly string[] | null): void {
    if (!this.known || this.seen) return;
    const more = this.shelves.map((s) => s.id).filter((id) => !this.doubt.has(id) && (!ids || ids.includes(id)));
    if (!more.length) return;
    for (const id of more) this.doubt.add(id);
    this.io.info(`sales: rupees paid right after the load, for no shelf known: no sold count of ${more.join(", ")} is put back until the next load`);
  }

  /** The counts gone up since the last look: one shelf's by a purchase, or the save's flags read again. */
  private risen(ups: readonly { s: Counted; name: string; n: number }[], shelf: (id: string) => ShelfNow): void {
    const mine = ups.filter(({ s }) => !this.bought.has(s.id) && shelf(s.id) !== "sold"), ids = [...new Set(mine.map(({ s }) => s.id))];
    if (!ids.length) return;
    if (!this.paidIn && !this.talked) {
      this.io.info(`sales: ${ids.join(", ")}: counted as sold with nothing bought, the save's flags read again`);
      for (const { s, name, n } of mine) if (!this.doubt.has(s.id)) this.wrong.set(name, { shelf: s, was: n, tries: 0 });
      return;
    }
    for (const { name } of mine) this.wrong.delete(name);
    if (ids.length === 1 && this.paidIn) this.rose.add(ids[0]);
    else {
      this.loose = ids.length === 1 ? ids[0] : null;
      this.io.info(`sales: ${ids.join(", ")}: counted as sold with no payment seen${ids.length > 1 ? " for so many" : ""}: left so, not kept`);
    }
  }

  /** `quiet`: in play, no shop visited. The first look is a quiet one; the later ones may be in a visit, which only tell what
   *  was sold. `talk`: a shop is visited. */
  look(shelf: (id: string) => ShelfNow, quiet: boolean, talk: boolean): void {
    if (!this.known || !this.shelves.length || (!this.seen && !quiet)) return;
    const open = (id: string): boolean => shelf(id) === "open";
    if (talk) { this.talked = true; this.calm = 0; }
    const now = this.now(), was = this.seen, changed: string[] = [], ups: { s: Counted; name: string; n: number }[] = [];
    // (those to be put back at this look: one found now waits for the next, when the flags read with it are in)
    const due = new Set(this.wrong.keys());
    for (const s of this.shelves) for (const name of s.counts) {
      const n = now.get(name);
      if (n === undefined) continue;
      const before = was ? was.get(name) : 0;
      if (before === undefined) continue;   // (not read until now: it has not gone up)
      if (n !== before) changed.push(`${name} ${was ? `${before} -> ` : ""}${n}`);
      if (n <= before) { if (n === 0) this.wrong.delete(name); continue; }
      if (was) { ups.push({ s, name, n }); continue; }
      if (this.doubt.has(s.id) && shelf(s.id) === "open") continue;
      const is = this.bought.has(s.id) ? "sold" : shelf(s.id);
      if (is === "open" || is === "paying" && this.early?.has(name)) this.wrong.set(name, { shelf: s, was: n, tries: 0 });
      else if (is === "paying") this.unsure.add(s.id);
      else { this.rose.add(s.id); this.wrong.delete(name); }
    }
    this.seen = new Map([...(was ?? []), ...now]);
    for (const s of this.shelves) if (this.rose.has(s.id) && s.counts.every((n) => !this.seen!.get(n))) this.rose.delete(s.id);
    // (what the test in the game reads: the counts found, and each that changes)
    if (!was || changed.length) this.io.info(`sales: the game's sold counts${was ? "" : this.readNow(now.size)}${was || now.size ? `: ${changed.join(", ") || (now.size === this.names().length ? "all 0" : "all of them 0")}` : ""}`);
    if (was) this.risen(ups, shelf);
    else this.sureOnes(now);
    this.settleUnsure(shelf, now);
    // (at the second look that finds it so: the count may be up a moment before the payment is seen)
    const alone = [...this.rose].filter(open);
    this.isBought(alone.filter((id) => this.due.has(id)));
    this.due = new Set(alone);
    if (was && quiet) this.putBack(shelf, due);
    if (quiet && ++this.calm >= 2) { this.paidIn = this.talked = false; this.loose = null; }
  }

  /** At the first look: the shelves a note of the save says were bought. */
  private sureOnes(now: ReadonlyMap<string, number>): void {
    const up = (id: string): boolean => this.shelves.some((s) => s.id === id && s.counts.some((n) => (now.get(n) ?? 0) > 0));
    const wrong = new Set([...this.wrong.values()].map((w) => w.shelf.id));
    const named = this.paid.map((ids) => [...new Set(ids)].filter(up)).filter((ids) => ids.length === 1).flat();
    this.isBought([...wrong].filter((id) => named.includes(id) || this.io.held(id)));
  }
  /** The payment that waited at the first look is over: found to be one shelf's, the others' counts are another game's. Gone
   *  with no word of it, any of them may be bought. */
  private settleUnsure(shelf: (id: string) => ShelfNow, now: ReadonlyMap<string, number>): void {
    const ids = [...this.unsure];
    if (!ids.length || ids.some((id) => shelf(id) === "paying")) return;
    this.unsure.clear();
    if (ids.some((id) => shelf(id) === "sold")) this.others(ids.filter((id) => shelf(id) === "open"), now);
    else for (const id of ids) this.rose.add(id);
  }
  private others(ids: readonly string[], now: ReadonlyMap<string, number>): void {
    for (const s of this.shelves) if (ids.includes(s.id) && !this.doubt.has(s.id)) for (const name of s.counts) {
      const n = now.get(name) ?? 0;
      if (n > 0) this.wrong.set(name, { shelf: s, was: n, tries: 0 });
    }
  }

  private putBack(shelf: (id: string) => ShelfNow, due: ReadonlySet<string>): void {
    for (const [name, w] of this.wrong) {
      if (!due.has(name)) continue;
      const is = shelf(w.shelf.id);
      if (is === "paying") continue;   // (sold out, so not the one paid for: when that is over)
      if (is === "sold" || this.bought.has(w.shelf.id)) { this.wrong.delete(name); continue; }
      if (w.tries++ >= TRIES) { this.wrong.delete(name); this.io.warn(`sales: ${name} stays ${w.was} (${w.shelf.name}): written ${TRIES} times`); continue; }
      try {
        this.io.write(name, 0);
        if (w.tries === 1) this.io.info(`sales: ${name} was ${w.was} with no sale of it in this save (${w.shelf.name}): put back to 0`);
      } catch (e) { this.wrong.delete(name); this.io.warn(`sales: ${name} could not be put back (${w.shelf.name}): ${e}`); }
    }
  }

  /** A payment given up, no shelf found for it. `real`: something was bought here for all that is known, so before the
   *  first look any count above 0 may be its own but those up before it. */
  unresolved(ids: readonly string[], real: boolean): void {
    if (!this.known) return;
    const now = this.now(), mine = this.shelves.filter((s) => ids.includes(s.id));
    const unsure = mine.filter((s) => this.unsure.has(s.id)).map((s) => s.id);
    for (const id of unsure) this.unsure.delete(id);
    if (!real) this.others(unsure, now);
    const rises = (n: string): boolean => (now.get(n) ?? 0) > (this.seen?.get(n) ?? 0) && (this.seen ? this.paidIn : !this.early?.has(n));
    this.isBought(mine.filter((s) => this.rose.has(s.id) || real && unsure.includes(s.id) || (this.seen || real) && s.counts.some(rises)).map((s) => s.id));
  }
}
