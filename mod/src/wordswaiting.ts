// WORDS WAIT FOR THE OWNER. Drafts of 2026-12-24, not approved: every line a player can see that the owner has not said
// yes to stands here and nowhere else. Approved, a line moves to the module that says it, with the date.
// A notice shows three lines, about 150 letters, and drops the rest: these are shorter drafts for that, not approved either.
//
// NOT IN FORCE, for the owner to choose: the card for a save of another version of the mod (saveguard.ts), which since the
// save folders is met only when a save is copied by hand. In force is the approved line for every save of another seed,
// "This save is from another seed. Start a New Game or load another save.": it does not say that the version is the reason:
//   "This save was last played with seed {old} in another version of Willow Woods. This version can't go on with it: start a New Game."
//
// NOT IN FORCE, for the owner to choose (bug 722): the notices that lose their end today (test/noticefit.ts TOO_LONG), and a
// shorter draft of each, measured to fit the three lines:
//   a hold's second notice, titleseed.ts HELD: "Play is held: " before each ending, the endings as they are
//   the Seed ID pasted: "Seed ID loaded. Restart once when its seed is ready, then start a new game. Compare the Check words with your friend's."
//     and a notice of its own: "Your settings before: {old Seed ID}"
//   one of another version: "This Seed ID is from another version of Willow Woods (placement {n}; yours is {m}). Ask your friend which version they play. Nothing was changed."
//   the maps: "The game's maps must be read again first. Close the game and start it: the new seed is made then, and one more restart plays it."
//   prepared files: "No seed was made: the prepared files are from another version ({what}). Install Willow Woods again."
//   an old Longshot: "Longshot {version} is too old: this mod needs nightly-1992 or newer, or 4.4.0 or newer. Play is held: update Longshot, or turn the mod off."

// NOT IN FORCE, DRAFT, for the owner: another mod with saves of its own was turned on or off since the seed's last start, so
// Longshot opens another folder and the list of saves is empty or another one (savefolder.ts otherFolders, in the log only):
//   "Another mod with its own saves was turned on or off, so this seed's earlier saves are not listed. Turn it back to see them again."

// NOT IN FORCE, DRAFT (bug 921, notesage.ts loaded; in the log only): a save that was saved after its notes were lost:
//   "Some of the randomizer's notes for this save were lost earlier. Some checks may give their item again, or not at all. An older save may be whole."

/** Longshot will not hand over the save's notes (bug 693, saveguard.ts): on the card and as a notice, play held. */
export const NOTES_REFUSED = "The randomizer's notes for this save can't be opened. " +
  "Update Willow Woods and Longshot, restart the game, or load another save.";

/** The save is older than the notes of it (bug 691, notesage.ts): a notice, once a load; play goes on. */
export const SAVE_OLDER = "This save is older than its randomizer notes. Checks done since then may give nothing. " +
  "Better put back a copy of the whole saves folder.";
