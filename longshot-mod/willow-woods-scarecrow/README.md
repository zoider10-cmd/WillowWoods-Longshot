# Willow Woods: free Scarecrow's Song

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

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors. GPL-3.0-or-later.
