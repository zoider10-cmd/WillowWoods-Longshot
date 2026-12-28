// The seed made on the title screen (the player's first New Game is no longer needed to start it): where a seed can be
// made now, and the title's own words. main.ts makes it; titlepanel.tsx shows the words.
//
// Nothing the maker reads needs a save or a map: the world, the flag list, the flows and the texts are files of the game
// (romfs.load, read.*: Longshot's reader threads), and the maker is a worker. The title has frames as play has. Only
// holding the game (game.pause) needs play, so nothing is held on the title.
//
// Pure: no Longshot import.

/** Where a seed is made: on the title, or in play (its map; the tests' own `maps`). */
export interface MakePlace { title: boolean; maps: string[] }

/** The place's name in the list of makes that failed: one that failed on the title is made again in play. */
export const placeKey = (p: MakePlace): string => (p.title ? "title" : p.maps.join(","));

/**
 * Where a seed can be made now, or null. `named`: the tests' maps. In play, with a map (as always). On the title when no
 * save is being loaded (`loading`: main.ts makePlace's, a load flag seen off on this title and then on; Longshot 4.2's
 * title says loading at every frame) and the maker reads no map of its own
 * (`standIn`, tests only: its chests are read in the map Link is in).
 */
export function placeNow(s: { mode: string; map?: string | null; loading?: boolean }, named: readonly string[], standIn: boolean): MakePlace | null {
  if (named.length) return { title: false, maps: [...named] };
  if (s.mode === "play" && s.map) return { title: false, maps: [s.map] };
  if (s.mode === "title" && !s.loading && !standIn) return { title: true, maps: [] };
  return null;
}

/** How long the settings must have stayed as they are before a seed is made of a change on the title, or made again: a
 *  number being typed and a row being stepped through are each told as they change. */
export const QUIET_MS = 3000;

// ---- the words ----

/** Told at a start that keeps a seed whose settings differ from the menu's (seedchange.ts: the difference could not be
 *  told from an update's, or there was no record of the rows). Wording approved by the owner 2026-12-23 12:14, in place
 *  of 2026-12-20's "Reset the Seed number to Random (or type a new one) ...". True of every such start: it records the
 *  rows, so one changed again is the player's change (test/alwaysreseed.test.ts "Kept seeds"). */
export const KEPT = "This seed keeps its original settings. To use your new settings, close the game, change one of them again in the launcher and start.";
// (wording approved 2026-12-21: the three below)
export const MAKING = "Making your seed. This can take a little while. Please wait before you choose New Game.";
/** While play is held for the start's check of the stored seed, as a notice, and on the title's card while it runs there;
 *  and the hold of a check that errors or cuts did not let end, which says itself what to do (a seed that is really not
 *  whole keeps its own words). Both: wording approved by the owner 2026-12-23. */
export const CHECKING = "Checking your seed. Play starts in a moment.";
export const CHECK_STOPPED = "The mod could not finish checking the seed at this start. Close the game and start it again.";
export const FAILED_THEN = "It is tried again when you choose New Game.";
export const STALE = "Your settings changed. Restart the game to make a new seed with them, or change them back to keep this seed.";
/** Beside "a new seed is ready", when the mod made it because the settings changed since the seed in force was made (owner
 *  2026-12-23: that seed is overwritten, with a warning). Wording approved by the owner 2026-12-23, of the saves 21:58.
 *  `back`: its Seed ID is known and brings it back with its saves (main.ts idBringsBack); else that sentence is left out. */
export const REPLACED = (made: number, old: number, back: boolean): string =>
  `Your settings changed, so a new seed was made: seed ${made} replaces seed ${old}.` + (back ? ` Seed ${old}'s saves are kept: paste its Seed ID to go back to them.` : "");
/** The same, when the number is the player's own (typed or pasted): the same number's seed, made with the new settings
 *  (owner 2026-12-23: changed settings always make a new seed). Wording approved by the owner 2026-12-23 21:58. */
export const REPLACED_SAME = (n: number): string =>
  `Your settings changed, so seed ${n} was made again.`;
/** On the title's card after either of them, when the old seed's ID was put under Previous Seed ID (main.ts keepOldId).
 *  Wording approved by the owner 2026-12-26. */
export const OLD_ID = "Your old Seed ID is under Previous Seed ID in the settings.";
// The owner approved both lines for bug 1282 on 2026-12-27.
/** Only settings changed that move no item (seedchange.ts playsOn): the seed is played on, and is stored with them. */
export const COUNTS_NEXT = "Your changed settings count from the next start of the game. You can play on now.";
/** The first line of the panel over the darkened picture while play is held (holdpanel.tsx). */
export const PAUSED = "Willow Woods has paused the game.";
// (the save folders, savefolder.ts: approved by the owner 2026-12-23 21:58, used exactly. Each says what to do itself)
/** The first start after the update that brought the folders: the seed was played in the player's normal saves until now. */
export const FROM_BEFORE = "Every seed now has its own saves. Close the game and start it again. Your saves from before are with your normal saves: turn the mod off to see them.";
/** This start is in other saves than the seed's, for any other reason. */
export const OTHER_SAVES = "This seed has its own saves. Close the game and start it again to open them.";
/** The folder could not be chosen (Longshot's own words, which say nothing to a player, go to the log). */
export const FOLDER_REFUSED = "This seed's save folder could not be set up. Close the game and start it again.";
/** Settings the seed maker refuses while a seed is in force: the maker's own reason, then that the seed is kept (before:
 *  KEPT, which named no reason). The second sentence: wording approved by the owner 2026-12-23. */
export const REFUSED_KEPT = (why: string): string => `${why} The seed you are playing is kept as it was made.`;
/** When the seed that was to replace a seed in force cannot be made: the way back to the seed the player had. On the
 *  title, after FAILED_THEN (wording approved by the owner 2026-12-23); in play, what the hold's notice says to do, in
 *  place of HOLD_WHAT. */
export const PUT_BACK = "Or put your settings back to keep the seed you had.";
/** A hold's second notice begins with this, then what to do (the first is the reason). The words are the ones a hold
 *  has always said; with the longest ending below the notice is 190 characters, within the 199 Longshot shows. */
export const HELD = "This mod changes some of the game's files even without a seed, so play is held: ";
/** What a hold's notice says to do (after "... so play is held: "). The owner approved on 2026-12-23, for every message
 *  that holds play, "Close the game, change it in the launcher and start again." in place of "choose a new seed number"
 *  and of "change the settings and restart": here after a colon, so in lower case. HOLD_REFUSED is that sentence alone. */
export const HOLD_WHAT = "close the game, change it in the launcher and start again, or turn the mod off to play without it.";
export const HOLD_REFUSED = "close the game, change it in the launcher and start again.";
/** The same when the seed that cannot be made was to replace a seed in force. NOT the owner's wording: the coordinator's
 *  joining of the approved sentence above with the approved PUT_BACK (2026-12-23); to be shown to the owner. */
/**
 * The start's own notices beside a hold's: the Seed ID paste's and the preset's. Longshot shows three notices of a mod
 * and drops the OLDEST for a fourth, which at a start is the hold's reason: so with a hold in force (`held`) one of
 * them at most.
 */
export function besideHold(held: boolean, paste: string | null, preset: string | null): string[] {
  // (with a hold: its pair, the reason and what to do, and one more are the three. The paste's refusal or its "loaded"
  //  is the player's own act of this start; the preset's notice is left to the log)
  if (held) return [paste ?? preset].filter((x): x is string => !!x);
  return [preset, paste].filter((x): x is string => !!x);
}
/** What the hold of a seed that could not be made says to do after its reason (`replacing`: the seed was to replace a
 *  seed in force); null: nothing more than the reason. */
export function failedHoldWhat(reason: string, replacing: boolean): string | null {
  // (prepared files left by another version of the mod, fixcheck.ts older(): the reason says to install the mod again,
  //  and nothing changed in the launcher helps, nor settings put back)
  // (nor for a save folder that could not be set up: its words say what to do)
  if (reason.endsWith(INSTALL_AGAIN) || reason === FOLDER_REFUSED) return null;
  return replacing ? HOLD_PUT_BACK : HOLD_WHAT;
}
/** How fixcheck.ts older() ends (titleseed.ts is pure: test/holdtold.test.ts holds the two together). */
export const INSTALL_AGAIN = "Install this version of Willow Woods again.";
export const HOLD_PUT_BACK = "close the game, change it in the launcher and start again, or put your settings back to keep the seed you had.";
