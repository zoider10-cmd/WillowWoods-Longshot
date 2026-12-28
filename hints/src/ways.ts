// The Tracker's "Way:" words, held to the seed's settings (bug 721). The texts are Ocarina Atlas' and describe the game
// as it comes; what a setting makes untrue in one is cut out here. Where a cut left no plain sentence the line has the
// owner's words for it (`say`; the list approved 2026-12-24, held to the letter by tools/true_ways_check.mjs): a new word
// here is the owner's to give. A text whose words are not the ones known below shows no way at all rather than a wrong one.
// It goes by the settings alone, never by what this seed put where, so no line tells a secret.

export interface WayFacts {
  day: boolean;        // Skulltulas by day
  soil: boolean;       // Skulltulas of the soft soil without bugs
  songs: boolean;      // the songs lie anywhere
  quests: boolean;     // the quests' gifts lie anywhere
  smallKeys: boolean;  // small keys lie elsewhere than in the game, and the next three so
  bossKeys: boolean;
  maps: boolean;
  scrubs: boolean;     // a scrub sells another thing
  bosses: boolean;     // Shuffle bosses: a boss may be behind another dungeon's door
  pots: boolean;       // the pots hold other things
  scarecrow: boolean;  // Free Scarecrow's Song: Pierre is up at each of his places, with no song played
}
/** `when`: the setting that makes `cut` untrue (`unless` another cut it already); `say`: [the Atlas' words, those shown for
 *  them], in the name when `name`. */
interface Cut { when: keyof WayFacts | "always"; unless?: keyof WayFacts; cut?: readonly string[]; say?: readonly (readonly [string, string])[]; name?: readonly [string, string] }

const SOIL = ["Bugs in the soft soil", "Skulltula on the soft soil"] as const;
const soil = (theirs: string, ours: string): Cut => ({ when: "soil", name: SOIL, say: [[theirs, ours]] });
const allDay = (theirs: string, ours: string): Cut => ({ when: "always", say: [[theirs, ours]] });
/** Skulltulas the Atlas has as the night's, though the map does not mark them so: there at all hours (bug 1037). Said here
 *  and not in the Atlas' table: a seed is known by that table's hash (mod/src/fp.ts), and every seed made would be refused. */
const ALL_DAY: ReadonlySet<string> = new Set(["sendero-gs-03", "sendero-gs-04", "dominio-gs-01", "perdido-gs-03", "kakariko-gs-02"]);
const CUTS: Readonly<Record<string, readonly Cut[]>> = {
  // (there at all hours: the five above, and Dampé's race below)
  // (its rocks take the Hammer alone, seen in the game: bug 937)
  "sendero-gs-03": [allDay("Adult, at night. On", "Adult. On"), allDay("Break them with the Hammer or a bomb and kill", "Break them with the Hammer (bombs do not break them) and kill")],
  "sendero-gs-04": [allDay("Adult, at night. Past", "Adult. Past")],
  "dominio-gs-01": [allDay("Adult, at night, with the Domain frozen.", "Adult, with the Domain frozen.")],
  "perdido-gs-03": [allDay("Return as an adult at night, ride", "Return as an adult, ride")],
  "kakariko-gs-02": [allDay("Child, at night. The", "Child. The")],
  "cementerio-gs-02": [soil("Release a bottle of Bugs on the soft soil in the back left corner of the graveyard, by the wall near Dampé's grave. Kill the Skulltula that comes up.",
    "The Skulltula is on the soft soil in the back left corner of the graveyard, by the wall near Dampé's grave.")],
  "coloso-gs-01": [soil("The soft soil is left of the entrance against the rock. Release Bugs on it and kill the Skulltula that comes up.",
    "The Skulltula is on the soft soil left of the entrance, against the rock.")],
  "crater-gs-02": [soil("Release Bugs on the soft soil a few steps from the warp pad, kill the Skulltula and leave quickly: the heat costs hearts.",
    "The Skulltula is on the soft soil a few steps from the warp pad: kill it and leave quickly, the heat costs hearts."),
    { when: "songs", cut: [" (learned as an adult, so go back in time)"] }],
  "kokiri-gs-02": [soil("The soft soil just behind the Kokiri Shop. Release a bottle of Bugs on it and kill the Skulltula that comes up.",
    "The Skulltula is on the soft soil just behind the Kokiri Shop.")],
  "lago-gs-01": [soil("The soft soil against the lab's wall, by the barrels and sacks. Release Bugs on it and sword the Skulltula that comes up.",
    "The Skulltula is on the soft soil against the lab's wall, by the barrels and sacks.")],
  "perdido-gs-01": [soil("The soft soil is by the path: release Bugs and kill the Skulltula.", "The Skulltula is on the soft soil by the path."),
    { when: "scrubs", cut: [" and the Deku Stick upgrade scrub"] }],
  "perdido-gs-02": [soil("Release Bugs on the soft soil on the right by a scrub and kill the Skulltula.", "The Skulltula is on the soft soil on the right by a scrub.")],
  "rio-gs-01": [soil("Beside the bean seller where the river begins is soft soil. Release a bottle of Bugs on it and kill the Skulltula.",
    "The Skulltula is on the soft soil beside the bean seller, where the river begins.")],
  "sendero-gs-01": [soil("The soft soil in front of Dodongo's Cavern (once its entrance is open). Release Bugs and sword the Skulltula.",
    "The Skulltula is on the soft soil in front of Dodongo's Cavern (once its entrance is open).")],
  "valle-gs-02": [soil("A corner at the foot of the big waterfall with a cow, a Gerudo and soft soil.",
    "The Skulltula is on the soft soil in a corner at the foot of the big waterfall, with a cow and a Gerudo."), { when: "soil", cut: [" Release Bugs and kill the Skulltula."] }],
  "lago-gs-05": [{ when: "day", say: [["(the Hookshot is too short), play the Sun's Song if it is day, and sword", "(the Hookshot is too short) and sword"]] }],
  "coloso-gs-02": [{ when: "day", say: [["on top. Play the Sun's Song if it is day, then kill the Skulltula.", "on top and kill the Skulltula."]] }],
  "fuente-heart-02": [{ when: "quests", cut: [" (King Zora's gift)"] }],
  // (every chest holds another thing, in every seed)
  "cementerio-heart-02": [allDay("Adult, at night. Pull", "Adult. Pull"), { when: "always", say: [["The first race with his ghost gives the Hookshot; this check is the second.", "This check is for the second race with his ghost."]] }],
  "pozo-gs-01": [{ when: "always", cut: [" (in the basement)"] }, { when: "smallKeys", cut: [" (from a chest the Lens reveals in a wall nook)"] }],
  "pozo-gs-02": [{ when: "smallKeys", cut: [" (the Gibdo room's coffin has one)"] }],
  // (Pierre is there already: bug 1117)
  "bosque-gs-03": [{ when: "scarecrow", cut: ["Needs the Scarecrow's Song. ", ", and play it"] }],
  "dodongos-gs-05": [{ when: "scarecrow", cut: [", with the Scarecrow's Song", " and play the song"] }],
  "espiritu-gs-05": [{ when: "scarecrow", cut: ["Play the Scarecrow's Song and "] }],
  "fuego-gs-03": [{ when: "scarecrow", cut: [" play the Scarecrow's Song and"] }],
  "sombra-gs-04": [{ when: "scarecrow", cut: [" the Scarecrow's Song and"], say: [["Play the song there and longshot to Pierre", "Longshot to Pierre"]] }],
  "fuego-gs-05": [{ when: "smallKeys", cut: [" (from the Goron past the hammer's Time Block room)"] }],
  "sombra-gs-03": [{ when: "smallKeys", cut: [" for a Small Key"] }],
  // (the Boss Key stands for the place where its chest is)
  "bosque-gs-04": [{ when: "bossKeys", say: [["and the Boss Key, drop", "and the Boss Key's chest, drop"]] }],
  // (the chest's size is the seed's own with Chest sizes match rewards on; the words are the owner's, 2026-12-26)
  // (what a chest holds is the seed's own: approved 2026-12-26)
  "bosque-gs-01": [allDay("near the Small Key chest (", "near the chest (")],
  "espiritu-gs-03": [allDay("to get the Small Key chest, and", "to get the chest, and")],
  "deku-gs-01": [allDay("behind the small chest: one sword hit", "behind the chest: one sword hit"), { when: "maps", cut: [" instead of going for the Compass"] }],
  // (a boss's fight is his wherever he is; the way to his door is not. Barinade never moves)
  "deku-heart-01": [{ when: "bosses", say: [["Beat the Deku Scrubs in the right order (2, 3, 1) to open Gohma's room on the lowest floor. She drops", "Gohma drops"]] }],
  "bosque-heart-01": [{ when: "bosses", cut: ["Boss Key opens the door in the basement's turning room; go up to the painting room. "] }],
  "agua-heart-01": [{ when: "bosses", cut: ["Boss Key needed, water at its highest. On 3F, longshot the target on the north gold pillar, climb up and run the wet ramp past the sliding spikes. "] }],
  "dodongos-heart-01": [{ when: "bosses", cut: ["No Boss Key needed. After the Armos cave, push a block onto the big floor switch in the block room to open the barred door. " +
      "Get bombs from the pots in the next room and bomb the cracked floor to drop in. "] },
    { when: "pots", unless: "bosses", say: [["Get bombs from the pots in the next room and bomb", "In the next room, bomb"]] }],
};
/** Checks whose text in the tables (Ocarina Atlas') is another check's, or that have none there, by the check's own hash: said
 *  here, for the tables' hash is part of what a seed is made from (mod/src/fp.ts), so a word changed there would hold every
 *  seed made before. `was`: the name the tables have for it; another there now, and no way is shown rather than a wrong one. */
interface Way { id?: string; name: string; way: string; night?: unknown }
const MIDO: { was: null; now: Way } = { was: null, now: { name: "Mido's house", way: "One of the four chests inside." } };
const MENDED: Readonly<Record<string, { was: string | null; now: Way }>> = {
  // (bug 840: these two had each other's kind of text. The crate's: the child's kill comes first, seen in the game, bug 937)
  "7d8ec14bdd1f6341": { was: "Grotto south-west of the ranch", now: { name: "Crate in the grotto southeast of the ranch",
    way: "First, as a child, bomb open the grotto near the pond (the one with a Fairy Thought) and kill the plain Skulltula in it. " +
      "Then come back as an adult and roll into the crate against the back wall: a Gold Skulltula comes out." } },
  "25e6072d4df023b3": { was: "Crate in the grotto south of the ranch", now: { name: "Inside the stone tower", night: true,
    way: "At night. Go into the stone tower behind the corral and look up: the Skulltula is high on the wall over the hay under the window. " +
      "As a child, use the Boomerang from the floor (the Slingshot kills it but leaves the token out of reach). As an adult, use the Hookshot." } },
  // (bug 841: the first chests most players see; their names in the seed's files say only "by the Lost Woods exit")
  "3f38f9b9a399e19a": MIDO, "b171aee0229fa97e": MIDO, "86f700bfe72c18fc": MIDO, "9652edaf3158c9b6": MIDO,
};
/** A check's text: the mended one, else the tables' own (`theirs`); null: none to show. */
export function wayOf(hash: string, theirs: Way | undefined): Way | null {
  const m = Object.prototype.hasOwnProperty.call(MENDED, hash) ? MENDED[hash] : null;
  if (!m) return theirs ?? null;
  if (m.was === null) return theirs ?? m.now;
  return theirs?.name === m.was ? m.now : null;
}

/** what a Skulltula of the night is said to need, the longest first */
const NIGHT = [" (by day a gold web marks the spot)", " (by day its web is there; the Sun's Song brings night)",
  " Play the Sun's Song if it is day, then kill the Skulltula.", " play the Sun's Song if it is day,", "At night. ", ", at night", " at night"];

/** a text without `part`; its next word begins a sentence when the cut left it at one's start. Null: the text lacks it. */
function without(text: string, part: string): string | null {
  const at = text.indexOf(part);
  if (at < 0) return null;
  const left = text.slice(0, at), right = text.slice(at + part.length);
  return left === "" || /[.!?] $/.test(left) ? left + right.slice(0, 1).toUpperCase() + right.slice(1) : left + right;
}

/** The place's name and the way to it as this seed's settings have them, and whether it is the night's; null: no way is shown. */
export function wayFor(w: Way, f: WayFacts): { name: string; way: string; night: boolean } | null {
  const night = !!w.night && !ALL_DAY.has(w.id ?? "");
  let name = w.name, way = w.way;
  for (const c of CUTS[w.id ?? ""] ?? []) {
    if ((c.when !== "always" && !f[c.when]) || (c.unless && f[c.unless])) continue;
    const put = (text: string, [theirs, ours]: readonly [string, string]): string | null => (text.includes(theirs) ? text.replace(theirs, () => ours) : null);
    if (c.name) {
      const n = put(name, c.name);
      if (n === null) return null;
      name = n;
    }
    for (const p of c.say ?? []) {
      const said = put(way, p);
      if (said === null) return null;
      way = said;
    }
    for (const p of c.cut ?? []) {
      const left = without(way, p);
      if (left === null) return null;
      way = left;
    }
  }
  if (f.day && night) {
    for (const p of NIGHT) way = without(way, p) ?? way;
    if (/night|by day/i.test(way)) return null;
  }
  return { name, way: way.trim(), night };
}
