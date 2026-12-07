# Willow Woods: Link crawls faster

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

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors. GPL-3.0-or-later.
