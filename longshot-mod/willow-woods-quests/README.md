# Willow Woods: story steps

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

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors. GPL-3.0-or-later.
