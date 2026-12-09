# Willow Woods: code patches (Longshot mod, an option)

The R wheel fix (`../willow-woods-wheel`, bug 57) and the day and night fix (`../willow-woods-clock`, bug 58) as one
mod: `exefs/<main's build id>.ips` with both instructions, made by `python -I ../tools/make_exefs_patches.py
willow-woods-patches exefs` from the same rows of `../tools/exefs_patches.toml` (its `[[joined]]` entry), so the two
can never say different things.

Longshot asks the player to accept each mod with code patches once, and again whenever its code changes. These two
always go together and rarely change, so as one mod they ask once instead of twice. It is installed only by
`longshot_seed.py --one-patch-mod`, which turns the two separate mods off beside it (one word written by two mods is
not wanted); without that option the separate mods stay as they were. See `../REVIEW-BRANCH.md`.

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).
