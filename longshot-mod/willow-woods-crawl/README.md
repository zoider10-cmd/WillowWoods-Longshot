# Willow Woods: Link crawls faster

Willow Woods's setting "Link crawls faster" for Longshot 4.0: Link crawls through crawlspaces twice as fast.

- `rules.toml`: one rule at the game's own speed site (`player.speedMove`): Link's speed is scaled by the mod's snapshot.
- `src/main.ts`: says when: the snapshot is 2 while Link's crawl animation plays, and holds for no speed at any other time.

Longshot asks for its permissions once (`hooks.change`: a rule at one of the game's sites). The seed tool
(`tools/longshot_seed.py`) switches the mod on with the setting and off without it.

Not yet seen in a game run (2026-12-06): the permission is the player's to grant.

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors. GPL-3.0-or-later.
