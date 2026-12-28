// Malon's lesson at Lon Lon Ranch, shut for good once the Epona quest leaves the lesson's step without it, on (bug 886) or
// back (bug 908). Read in the game's files on this PC 2026-12-24 and 25, names only; of it all, the mark set at night and
// the lesson shut by an Epona's Song found elsewhere were seen in the game.
//
//   - Malon answers young Link's ocarina with her lesson only while the saved Bool MALON_DEAF is off. A new game starts
//     with it set. Nothing but the four below names it, and no formula of the flag list reads it.
//   - Her own talk at the ranch by day clears it, once in a game: the step before marks the line as said (MALON_LINE).
//     Just before that line the same talk moves the quest to QUEST_HERS, if it is not that far yet.
//   - An area at her singing spot, there only while the quest is at exactly QUEST_HERS, clears it while she stands in it
//     and SETS it while she does not (in bed at night). At that step the game decides by itself.
//   - The lesson's scene sets it as it ends, after its item is handed over, and moves the quest to AfterGetEponaSong.
// A child who hears her line without an ocarina has the lesson still to come. If the quest then leaves QUEST_HERS, the area
// is never there again, and her line, with the one request for that step, is used up: a mark left on stays on. That it is
// left on as she or Link goes is concluded from the wiring; left off, nothing is to do here and nothing is done. All the
// requests that move the quest (every flow and map logic searched; the game takes an earlier step too, but moves no quest
// that is finished or not begun):
//   - on: Epona's Song played (our own event ends the quest, rando_epona_song). Ingo's Yes, Malon's talk about Epona and
//     the races won ask for steps past hers as well, the first two only once the quest is past it.
//   - back: grown Malon's hint after a race lost on another horse asks for GuideToLonLonRanchAdult, whenever the quest is
//     not past hers. Young Malon at the castle or the Market asks for GuideToLonLonRanch, whatever the step; she is there
//     only until Link first comes in by the ranch's gate, so that is met only by a Link who came to her another way.
// So no list of steps: young Link, her line said, the lesson not played and the quest at neither of the two steps where the
// game itself decides: the mark is cleared, as her line does for a child who meets her with the quest that far already
// (bug 52: she taught, seen in play). Like there it then stays off until the lesson, at night too. The quest is not moved.
// At QUEST_HERS the area sees to it; a quest at QUEST_TAUGHT is left alone: only the lesson's scene sets that, with its
// item given. Her line said is asked for always, so she never teaches before the plain game would let her.
// The game's own flag of the scene decides, not our notes of the check: it is saved with the item, our tick may come from
// elsewhere, and shutting her on a wrong tick would lose the item. Every seed, new or running, songs shuffled or not.
import { flags, state } from "longshot/game";
import log from "longshot/log";
import { seedLoaded, seedUpdate } from "./seedplay.ts";

/** The saved Bool that keeps her deaf to the ocarina. */
export const MALON_DEAF = "Forbid_MelodyGet_Epona";
/** Set by her one-time talk at the ranch by day, one step before it clears MALON_DEAF. */
export const MALON_LINE = "IsNpc_Hylia_Malon_Child_Talk_02_Played";
/** Set by the game for the lesson's own scene. */
export const MALON_TAUGHT = "HavePlayedEvent.Dm_MelodyGet_Epona";
export const EPONA_QUEST = "Step_Get_Epona";
/** The one step her area at the ranch is there at: it sets and clears MALON_DEAF itself, by day and by night. */
const QUEST_HERS = "ReadyForGetEponaSong";
/** The step the lesson's own scene asks for. */
const QUEST_TAUGHT = "AfterGetEponaSong";
const EVERY = 30;   // (frames between two looks)
/** Looks in a row that must find it so, some 3 s of play: the scene's flag may come a moment after its end, and the flags
 *  of the game before can stand for a while after a load (checkspage.tsx BACK_AFTER). */
const LOOKS = 6;

/** One look at the game: null where it cannot say now. */
export interface MalonSeen { readonly age: string | null; readonly deaf: number | null; readonly line: number | null; readonly taught: number | null; readonly quest: string | null }

/** Whether her lesson is shut for good (pure): not had, and nothing of the game's opens it again. Anything not known says no. */
export function malonShut(seen: MalonSeen): boolean {
  return seen.age === "child" && seen.deaf === 1 && seen.line === 1 && seen.taught === 0 && !!seen.quest && seen.quest !== QUEST_HERS && seen.quest !== QUEST_TAUGHT;
}

const quiet = <T>(read: () => T | null): T | null => { try { return read(); } catch { return null; } };
const bool = (name: string): number | null => quiet(() => (flags.has(name) ? (flags.get(name) ? 1 : 0) : null));

let started = false;
/** Starts the look, with a seed in force. Once a session. */
export function startMalonLesson(): void {
  if (started) return;
  started = true;
  let frame = EVERY - 11, shut = 0, refused = false;   // (its first look on a frame of its own: midoway.ts startMidoWay)
  // (once a load: with the quest off her step only the lesson's own scene sets the mark, so one set again was taught, should
  //  the scene's flag fail to say so)
  let done = false;
  seedLoaded.on(() => { shut = 0; done = false; });
  // (not called in a boss dream, nor for another seed's save: seedplay.ts)
  seedUpdate.on(() => {
    if (++frame % EVERY || done) return;
    const s = quiet(state);
    // (a scene or a talk is no play, nor the ocarina where the game counts it as an event; were it not, she would only hear it)
    if (s?.mode !== "play" || s.loading || s.age !== "child") { shut = 0; return; }
    const deaf = bool(MALON_DEAF);
    if (deaf !== 1 || !malonShut({ age: s.age, deaf, line: bool(MALON_LINE), taught: bool(MALON_TAUGHT),
      quest: quiet(() => (flags.has(EPONA_QUEST) ? flags.enumValue(EPONA_QUEST) : null)) })) { shut = 0; return; }
    if (++shut < LOOKS) return;
    shut = 0;
    done = !!quiet(() => flags.set(MALON_DEAF, 0));
    if (done) log.info(`malon's lesson: the Epona quest left its step without it: ${MALON_DEAF} cleared, she hears the ocarina again`);
    else if (!refused) { refused = true; log.warn(`malon's lesson: ${MALON_DEAF} not cleared: asked again, said once`); }
  });
}
