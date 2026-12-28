// One owner of the game's pause for the whole mod. Play is held for several reasons at once (the seed being made, a
// restart needed, a hold with its reason on screen: main.ts; a save of another seed: saveguard.ts), and each used to
// take a pause of its own: Start let the save guard's go for the game's menu while main.ts's stayed, so with both in
// force the menu could not open. Here each says that it wants play held (by its name), and one pause is taken while
// anyone wants it, asked again each frame until it holds. The want counts at once (seedplay.ts mayWrite); the pause
// waits for the game to have come out of what it was doing:
//
// THE WAIT (`settled`): after a load, the title or the game's own menu, SETTLE_MS of play in all, Link stepping. What the
// game does there it does in its own time, and a pause stops it half way: the picture fades in after a load for more than
// a second of play, and a hold taken at its first frame left it black for good (bug 987); 'Title Screen' chosen in the
// menu the player was sent to stood still on a black picture (bug 995). A scene does not count, the title's own film
// reads as one. Once settled the hold is taken in any mode the game allows it in, a talk's or a chest's scene too (it
// does not run on under a hold). The one that waits for no fade is main.ts's while the seed is made or its check runs
// (`atOnce`): there a pot gives the game's own item (bug 642). On the title and in a load nothing is taken at all (a mere reading of "title" under the hold is
// none, and it stays: Longshot reads it after 90 s without a player update, a mod's pause included, trackerpause.ts).
//
// THE LET-GO, the one way play runs under a hold, all of it in `letGoStep` and switched by LET_GO_AT_START: this game's
// own menu does not open under a mod's pause (seen in the game 2026-12-25, bug 985), so Start lets the pause go for
// MENU_MS for the menu to open. The press that did it opens nothing itself: the game has read the buttons of that frame
// before the mod's script runs. The next press opens the menu, and the save guard's card says so (saveguard.ts
// SAVE_SEED_LEAVE). While the menu is up nothing is held; closed, the pause waits as after a load, and with none opened
// in time it is taken again. The next press lets go anew: a dead time after a let-go that opened nothing left the player
// at a dead button. Whoever goes on pressing plays in those seconds, and nothing of the seed is given or written in them
// (seedplay.ts mayWrite). While the seed is made or checked (`atOnce`) that play could lose a pot its item (bug 642): the
// let-go is a second then, and after one that opened no menu there is none for ten.
//
// Pure: no Longshot import (src/holdgame.ts gives it the game).

/** Whether Start lets the hold go for the game's menu at all (see above). */
export const LET_GO_AT_START: boolean = true;
/** How long the hold is let go for, by the clock (a slow frame rate must not make it longer): the room for the second
 *  press. With a second, one 1.5 s after the first came too late (seen in the game). */
export const MENU_MS = 3000;
/** The same while the seed is made or checked, and how long Start lets nothing go then after a let-go that opened no menu. */
export const EARLY_MENU_MS = 1000, EARLY_AGAIN_MS = 10000;
/** The play the pause waits for (THE WAIT), by the clock. Over every picture the play kit took after a load, the last
 *  black one was 1.1 s into play and the first lit one 1.35 s (2026-12-25): twice that. */
export const SETTLE_MS = 2500;
/** The most one frame counts of it: after a long frame the game has not faded for as long as the clock went on. */
const FRAME_MS = 100;

export interface PlayHoldIo {
  /** holds the game; throws when it cannot now (a map loading, a movie, no such feature) */
  pause(): { release(): void };
  state(): { mode: string; loading?: boolean };
  /** Start is down, on the pad or by its key */
  menuButton(): boolean;
  /** the game's own pause is up (its pause menu and the screens inside it): the `paused` event's `game` */
  gameMenu(): boolean;
  /** play is held for what may not wait for the picture (left out: no) */
  atOnce?(): boolean;
  now(): number;
  log(text: string): void;
}

export class PlayHold {
  private readonly wants = new Set<string>();
  private held: { release(): void } | null = null;
  /** the hold let go for the game's menu: until when; `early`: while the seed was made or checked */
  private menu: { until: number; early: boolean } | null = null;
  /** no let-go before this time while the seed is made or checked (the last one opened no menu) */
  private earlyFrom = -Infinity;
  private buttonWas = false;
  private refused = false;
  /** the game has settled in play (THE WAIT), or since when it has not: a load or the title, or its own menu; and the
   *  play counted since */
  private settled = true;
  private since: "load" | "menu" = "load";
  private played = 0;
  private last = -Infinity;
  /** the game's own pause as last told */
  private told = false;
  constructor(private readonly io: PlayHoldIo, private readonly letGoAtStart = LET_GO_AT_START) {}

  /** the game's pause is held now */
  get holding(): boolean { return this.held !== null; }
  /** someone wants play held (it may be let go for the game's menu, or not taken yet) */
  get wanted(): boolean { return this.wants.size > 0; }
  /** let go for the game's menu */
  get forMenu(): boolean { return this.menu !== null; }
  /** The game's own menu is up. Told up and Link stepping for the whole of THE WAIT, it is not: after a Game Over left for
   *  the title Longshot goes on telling it (its state.rs says so), and the next save loaded was not held. */
  get menuUp(): boolean { return this.told && !this.settled; }
  /** Not in the save played: in the game's own menu, on the way out of it (till play has gone on), on the title, its film
   *  too, or in a load and the scene after it. */
  get away(): boolean {
    if (this.held) return false;
    const mode = this.mode();
    return mode === null || (!this.settled && (this.since === "menu" || mode !== "play"));
  }
  has(who: string): boolean { return this.wants.has(who); }

  /** `who` wants play held from now on: taken when the game has settled and allows it (step). */
  keep(who: string): void {
    this.wants.add(who);
    try { this.take(); } catch (e) { this.sayRefused(e); }
  }
  /** The same for a caller that asks again itself: throws when the game refuses the pause now, the want not kept. */
  hold(who: string): { release(): void } {
    const had = this.wants.has(who);
    this.wants.add(who);
    try { this.take(); } catch (e) { if (!had) this.wants.delete(who); throw e; }
    return { release: () => this.drop(who) };
  }
  /** `who` wants it no more: let go when no one does. */
  drop(who: string): void {
    // (a let-go for the game's menu stays as it is: one who wants the hold in those frames waits for the menu as well)
    if (!this.wants.delete(who) || this.wants.size) return;
    this.letGo("no one wants play held");
  }
  /** save.loaded: another save, a new game or the title. Let go; taken again in the playthrough, while it is wanted. */
  loaded(): void {
    this.menu = null;
    this.earlyFrom = -Infinity;
    this.unsettle("load");
    this.letGo("another save, a new game or the title");
  }

  private unsettle(since: "load" | "menu"): void { this.settled = false; this.since = since; this.played = 0; }
  /** The mode, or null: not to be told, on the title or in a load. */
  private mode(): string | null {
    try { const st = this.io.state(); return st.mode === "title" || st.mode === "loading" || st.loading === true ? null : st.mode; } catch { return null; }
  }
  private early(): boolean { try { return this.io.atOnce?.() === true; } catch { return false; } }
  /** A frame of THE WAIT. (Under the hold nothing is learned: the mode is the hold's own.) */
  private settle(now: number): void {
    const past = Math.min(FRAME_MS, Math.max(0, now - this.last));
    this.last = now;
    const was = this.told, mode = this.mode();
    try { this.told = this.io.gameMenu(); } catch { this.told = false; }
    if (this.held) return;
    if (mode === null) this.unsettle("load");
    // (told, the mode still reads "play" for a quarter of a second)
    else if (this.told && (!was || mode !== "play")) this.unsettle("menu");
    else if (!this.settled && mode === "play" && (this.played += past) >= SETTLE_MS) this.settled = true;
  }

  private take(): void {
    if (this.held || this.menu) return;   // (let go for the game's menu: taken again when that is over)
    const mode = this.mode();
    if (mode === null) return;
    if (!this.settled && !(this.since === "load" && mode === "play" && this.early())) return;
    this.held = this.io.pause();
    this.io.log("play hold: the pause is taken");
    this.refused = false;
  }
  private sayRefused(e: unknown): void {
    if (!this.refused) this.io.log(`play hold: not held yet (${e instanceof Error ? e.message : String(e)}): asked again each frame`);
    this.refused = true;
  }
  private letGo(why: string): void {
    if (!this.held) return;
    try { this.held.release(); } catch { /* (gone with the game's pause) */ }
    this.held = null;
    this.io.log(`play hold: let go (${why})`);
  }

  /** The let-go for the game's menu, all of it. */
  private letGoStep(now: number): void {
    let button = false;
    try { button = this.io.menuButton(); } catch { button = false; }
    const pressed = button && !this.buttonWas;
    this.buttonWas = button;
    const early = this.early();
    if (this.letGoAtStart && this.held && pressed && (!early || now >= this.earlyFrom)) {
      this.letGo("Start: the game's own menu");
      this.menu = { until: now + (early ? EARLY_MENU_MS : MENU_MS), early };
    } else if (this.menu && now >= this.menu.until) {   // (a menu open by then: THE WAIT begins as it closes)
      if (this.menu.early && (this.settled || this.since !== "menu")) this.earlyFrom = now + EARLY_AGAIN_MS;
      this.menu = null;
    }
  }

  /** Each frame, before those who want the hold look at it. */
  step(): void {
    const now = this.io.now();
    this.settle(now);
    this.letGoStep(now);
    // (asked again each frame until it holds: a refusal is the moment's, a map loading or a movie)
    if (this.wants.size && !this.held) try { this.take(); } catch (e) { this.sayRefused(e); }
  }
}
