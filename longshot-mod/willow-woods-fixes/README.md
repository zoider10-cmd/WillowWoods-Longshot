# Willow Woods: game fixes (Longshot mod)

Five Willow Woods settings that change the game's own code or memory, in one mod since 2026-12-10, so a profile asks
for one Allow instead of five. Each part is on when the seed was made with its setting: the seed mod's
`data/fixes.json` says which (written by `../tools/longshot_seed.py` `write_fixes`, read by `src/choose.ts`). No seed
mod, or one made before this mod: every part off. This folder holds no seed, so it is the same in every profile.

| Part | Files | Setting |
|---|---|---|
| Link crawls faster | `src/crawl-run.ts`, `src/crawl.ts`, `rules.toml` | Link crawls faster |
| Free Scarecrow's Song | `src/song-run.ts`, `src/song.ts` | Free Scarecrow's Song |
| Pots come back | `src/pots-run.ts`, `src/pots.ts` | a seed with pots shuffled |
| Story steps | `src/steps-run.ts`, `src/steps.ts` | Ganon's Castle bridge, Kakariko gate Open |
| Young Link's tunics | `src/tunics-run.ts`, `src/names.ts`, `sites.toml` | Either age's tunics |

The tunics' code patch (and the boots') is the code patches mod's, `../willow-woods-patches`.

Below, each part's notes from when it was a mod of its own.

## Link crawls faster

Willow Woods's setting "Link crawls faster" for Longshot 4.0: Link crawls through crawlspaces twice as fast.

- `rules.toml`: a rule at each of the game's two speed sites of Link's move (`player.speedMove`, `player.speedMoveOther`):
  his speed is scaled by the mod's snapshot. A crawl's goes by the second.
- `src/main.ts`, `src/crawl.ts`: say when: the snapshot is 2 while Link's crouched walk plays (`CrouchLockOnMove`, the
  crawl's animation) and he is between the two anchors of a crawlspace (`CrawlAnchor`, one at each end), and holds for
  no speed at any other time.

Longshot asks for its permissions once (`hooks.change`: a rule at one of the game's sites). The seed tool
(`tools/longshot_seed.py`) switches the mod on with the setting and off without it.

Seen in the game 2026-12-07 (Longshot 4.0, young Link in Kokiri Forest's crawlspace, 8 m): 1.5 m a second without the
rule's effect, 3.0 with it.

## Free Scarecrow's Song

Willow Woods's setting "Free Scarecrow's Song" for Longshot 4.0: Link knows the Scarecrow's Song from the start,
L R L R L. A save without a song of its own is given it, with the scarecrow's quest and the song's flags, as Willow
Woods does (`host/hos_main.c` `oot_scarecrow_free`); a song taught to Bonooru is kept.

- `src/song.ts`: where the song lives in the game's data and what is written (the recording, the notes, the quest, two
  steps' numbers and five flags), over a memory given to it; tested over a fake one (`test/`).
- `src/main.ts`: every two seconds in play, the game's memory read and the writes made, adjacent bytes as one. The
  five flags are written only once their place has been checked against the game's own values of eight named flags.

It needs Longshot's `memory.read` and `memory.write`, which Longshot rates unsafe ("can run any code on your PC"): the
game's flag tools cannot write the song's notes. That is why it is a mod of its own, with its source this short. The
seed tool (`tools/longshot_seed.py`) switches it on for a seed made with the setting (its `scarecrow_free.txt`) and
off without it.

## Pots come back

A pot of the shuffle that Link broke is whole again once he has left its area, as in Willow Woods. The game's own wait
is a long timer of play (the time of day and the Sun's Song do not move it). The Willow Woods mod keeps which pots gave
their item, so a pot that is back gives a green rupee, not its item again.

- `src/pots.ts`: the pot's broken flag in the game's data (the keyed list, by the pot's 64-bit id), and which to make
  whole; tested over a fake memory (`test/`).
- `src/main.ts`: the folders Link has been in; three seconds into play after he is in another, their broken pots made
  whole. Its pots are `data/pots.json`, written by the seed tool from the seed.

It needs Longshot's `memory.read` and `memory.write` (unsafe): the game's flag tools cannot write a pot's flag. The seed
tool switches it on for a seed with pots of the shuffle.

## Story steps

Two Willow Woods settings that move a quest of the story on, as Willow Woods did:

- **Ganon's Castle bridge**: Open (from the start) or Medallions (once Link holds as many as Bridge medallions says).
  The bridge is made as its own scene leaves things: the scene marked played (`HavePlayedEvent.GanonCastle_Adult_Field_Rainbow`) and
  Ganon's quest (`Step_Defeat_Ganon`) at `Step01`. The bridge is there the next time the castle's field loads.
- **Kakariko gate: Open**: the Goron's quest (`Step_Get_StoneOfFire`) taken to `DeathMtTrailIn`, the step the open
  gate's logic asks for, and the guard's flag (`Npc_Hylia_Soldier_003_GateOpen`) set.

- `src/steps.ts`: the two settings' work and the quest's step in the game's data manager; tested over fakes (`test/`).
- `src/main.ts`: each second in play. Its settings are `data/steps.json`, written by the seed tool.

A quest's step is an Enum flag, which Longshot's flag tools do not write, so it needs `memory.read` and `memory.write`
(unsafe). The seed tool switches the mod on only when one of the two settings is on.

## Young Link's tunics

Young Link's Goron and Zora Tunics (Willow Woods's Either age's tunics) on Longshot 4.0, in his own clothes:

- `exefs/<main's build id>.ips`: the young Link's boots' code patch with the tunics let through too, and the Equipment
  page's Equip on a tunic not refused a child (`python -I ../tools/make_boots_patch.py exefs --tunics`). It takes the
  boots mod's place: two code patches at the same instructions cannot both be on.
- `sites.toml`: the place the game reads a name of the player's equipment table (Willow Woods hooked the same place).
- `src/`: at each read of the tunic worn, its name is made the actor of Link's age where its text is, as Willow Woods's
  own build did (host/hos_main.c hos_oot_equip_name): the seed makes young Link an actor of each tunic
  (Armor_Child_Goron, Armor_Child_Zora, Armor_Child_Normal: the tunic's effect, his clothes kept).

Not yet working: the look. Young Link still shows the adult's tunic (spikes over his head and body): the game makes
his model where a mod's script cannot change the name in time (it is read as a map loads), and Longshot's rules,
which could, cannot name a mod's own site yet. The tunic's effect is his. Tried in the test copy 2026-12-07.

Use it with a seed made with Either age's tunics; the seed tool turns it on for such a seed and the boots mod off.

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).
