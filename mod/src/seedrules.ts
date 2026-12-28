// The seed's reward rules (rules.rewards): in the game while the save is not another seed's, out of it while it is.
// A rule of the game's gives by itself, with no listener of ours to ask seedplay.ts mayWrite, so the rules themselves
// are taken out. All at once, at the load itself (seedplay.ts calls `stand` in save.loaded and each frame): a pot
// broken or a chest opened in the first frame after a direct load must find them. One call for all of them is what
// the mod always did (potplay.ts adds every pot's rule in one call at its start and at each load, several hundred of
// a seed; Longshot's limit is 4,096 rewards a mod, rules.rewards.add's doc, and it names none on calls a frame), and
// the fake game's callback budget takes 400 out and back in a frame each (test/pots.test.ts).
// A rule that fails to go back is tried again each RETRY_MS, RETRY_TIMES times, and said once in the log.
//
// A rule for any event's give (progressive.ts) would act on what a boss dream's own scenes give too: added with `awake`,
// it is out of the game while Link dreams (dream.ts). A rule for a place stays: the game reads it as the map loads.
//
// Pure: no Longshot import.

export const RETRY_MS = 1000, RETRY_TIMES = 5;

interface Rule<S> { spec: S; live: { remove(): unknown } | null; gone: boolean; awake: boolean }

export class SeedRules<S> {
  private rules: Rule<S>[] = [];
  private standing = true;
  private asleep = false;
  /** rules not in the game though they should be, when they are tried next, and how often they were */
  private retryAt: number | null = null;
  private tries = 0;
  private said = false;
  constructor(private readonly put: (spec: S) => { remove(): unknown }, private readonly now: () => number,
    private readonly log: (text: string, warn?: boolean) => void) {}

  get count(): number { return this.rules.reduce((n, r) => n + (r.gone ? 0 : 1), 0); }
  get inGame(): number { return this.rules.reduce((n, r) => n + (r.live ? 1 : 0), 0); }

  /** As rules.rewards.add: throws when the rule is put in now and the game refuses it. `awake`: only while Link is. */
  add(spec: S, awake = false): { remove(): boolean } {
    const r: Rule<S> = { spec, live: null, gone: false, awake };
    if (this.standing && !(awake && this.asleep)) r.live = this.put(spec);
    this.rules.push(r);
    return { remove: () => {
      if (r.gone) return false;
      r.gone = true;
      const live = r.live;
      r.live = null;
      if (!live) return true;
      try { return live.remove() !== false; } catch { return false; }
    } };
  }

  /** `on`: whether the rules are to be in the game now. All put in, or all taken out, in this call when that changed;
   *  else the rules that failed to go back are tried again when their time has come. `asleep`: whether Link dreams, the
   *  `awake` rules out while he does. */
  stand(on: boolean, asleep = false): void {
    const turned = asleep !== this.asleep;
    this.asleep = asleep;
    if (on !== this.standing) {
      this.standing = on;
      this.rules = this.rules.filter((r) => !r.gone);
      this.retryAt = null; this.tries = 0; this.said = false;
      if (on) this.putBack(true);
      else for (const r of this.rules) if (r.live) { try { r.live.remove(); } catch { /* (gone with the mod) */ } r.live = null; }
      this.log(`seed rules: ${this.rules.length} reward rules ${on ? "put back: the save is not another seed's" : "taken out: the save is another seed's"}`);
      return;
    }
    if (on && turned) {
      const mine = this.rules.filter((r) => r.awake && !r.gone);
      if (!mine.length) return;
      if (asleep) for (const r of mine) { if (r.live) { try { r.live.remove(); } catch { /* (gone with the mod) */ } r.live = null; } }
      else { this.retryAt = null; this.tries = 0; this.said = false; this.putBack(true); }
      this.log(`seed rules: ${mine.length} rules for an event's give ${asleep ? "taken out: Link dreams" : "put back: Link is awake"}`);
      return;
    }
    if (on && this.retryAt !== null && this.now() >= this.retryAt) this.putBack(false);
  }
  private putBack(first: boolean): void {
    let failed = 0, why = "";
    for (const r of this.rules) {
      if (r.gone || r.live || (r.awake && this.asleep)) continue;
      try { r.live = this.put(r.spec); } catch (e) { failed++; why = e instanceof Error ? e.message : String(e); }
    }
    if (!failed) { if (!first && this.said) this.log("seed rules: the rules that had not gone back are back"); this.retryAt = null; return; }
    if (!this.said) { this.said = true; this.log(`seed rules: ${failed} reward rules not put back (${why}): tried again each second, ${RETRY_TIMES} times`, true); }
    this.retryAt = ++this.tries > RETRY_TIMES ? null : this.now() + RETRY_MS;
  }
}
