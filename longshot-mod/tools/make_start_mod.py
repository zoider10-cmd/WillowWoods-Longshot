"""Writes the Willow Woods starting items mod's mod.toml from the Willow Woods launcher's list (launcher/Launcher.cs
StartItemsForm.Items: each { code, name }, the codes of tools/rando/rando_seed.py START_ITEMS), so Longshot's menu has
a tick box for each item the launcher's Starting items window has.

  python -I tools/make_start_mod.py ../launcher/Launcher.cs willow-woods-start   (this repository's launcher list)

Each is a toggle whose id is start_<its code, lower case> (start_ks: the Kokiri Sword). tools/longshot_seed.py reads
them through `Longshot.exe mod settings` and writes the options file's line rando_start_items=<the codes ticked>. A mod
of its own: the seed settings' mod has Longshot's 64 settings a mod already. It has no script.
"""
import argparse
import os
import re

MOD_ID = "willowwoods/start-items"
PREFIX = "start_"
ITEM = re.compile(r'new\[\]\s*\{\s*"([A-Z0-9]{2})"\s*,\s*"([^"]+)"\s*\}')

HEAD = '''#:schema https://longshot.magicbean.dev/schemas/mod.schema.json
# Written by tools/make_start_mod.py from the Willow Woods launcher's list (launcher/Launcher.cs StartItemsForm.Items).
id = "%s"
name = "Willow Woods: starting items"
version = "0.1.0"
description = "A new game starts with the items ticked. They are taken out of the shuffle (a song stays in it), and the seed's logic counts them as held. They take effect when a new seed is made (Make a new seed)."
license = "GPL-3.0-or-later"
api = "0.1"
multiplayer = "all"

[game]
builds = ["*"]
'''


def items(launcher):
    """the launcher's starting items, in its order: [(code, name)]"""
    start = launcher.index("class StartItemsForm")
    block = launcher[start:launcher.index("};", start)]
    found = ITEM.findall(block)
    if not found:
        raise ValueError("no starting items in the launcher's StartItemsForm.Items")
    return found


def manifest(rows):
    out = [HEAD % MOD_ID]
    for code, name in rows:
        out.append('\n[[settings]]\nid = "%s%s"\ntype = "toggle"\nlabel = "%s"\nhelp = "A new game starts with: %s."\ndefault = false\n' % (
            PREFIX, code.lower(), name.replace('"', '\\"'), name.replace('"', '\\"')))
    return "".join(out)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("launcher")
    p.add_argument("out")
    a = p.parse_args()
    with open(a.launcher, encoding="utf-8-sig") as f:
        rows = items(f.read())
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, "mod.toml")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(manifest(rows))
    print("wrote %s: %d starting items" % (path, len(rows)))


if __name__ == "__main__":
    main()
