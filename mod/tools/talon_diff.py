"""Stage G's check of Talon's words against Python: the frozen seed maker's own plain_line (rando_seed.py at ef7532a2,
TALON_LINES) on the game's two English archives' Talon lines, against the mod's (src/talon.ts talonLine on the line as
read.text { tags: true } gives it, test/tagcodec.ts, then written back as Longshot writes a text with tags), byte for byte.
Reads the game's archives from a RomFS folder (read only); the game's lines go to --work under %TEMP%, deleted unless --keep.

    python -I mod/tools/talon_diff.py --rando <tools/rando frozen at Hookshot ef7532a2> --romfs <romfs> --work <%TEMP% folder>
        --node <node.exe> [--keep]

Which seeds change his words (his gift giving another item than the milk) is the gift's item: tools/diff_checks.py compares
makeSeed's gifts with Python's, seed by seed.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.dirname(HERE)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--node", required=True)
    p.add_argument("--keep", action="store_true")
    o = p.parse_args()
    sys.path.insert(0, o.rando)
    import rando_seed as R
    import zstandard as zs
    dicts = R.dictionaries(o.romfs, zs)
    os.makedirs(o.work, exist_ok=True)
    rec = {"words": list(R.TALON_LINES.items()), "langs": {}}
    folder = os.path.join(o.romfs, "Mals")
    for lang in R.SCRUB_LANGS:
        names = sorted(n for n in os.listdir(folder) if n.startswith(lang + ".") and n.endswith(".sarc.zs"))
        if len(names) != 1:
            sys.exit("%s: %d archives" % (lang, len(names)))
        parts = R.sarc_read(R.unpack(open(os.path.join(folder, names[0]), "rb").read(), zs, dicts))
        was = parts[R.TALON_TEXT]
        now = was
        for label, words in R.TALON_LINES.items():
            now = R.plain_line(now, label, words) or now
        lines = {}
        for label in R.TALON_LINES:
            a, b = R.msbt_text(was, label)
            c, d = R.msbt_text(now, label)
            # (a line's bytes and its one closing zero, as Longshot writes a text: the section's fill after the last left out)
            cut = lambda data, s, e: bytes(data[s:e]).rstrip(b"\0") + b"\0"
            lines[label] = [cut(was, a, b).hex(), cut(now, c, d).hex()]
        rec["langs"][lang] = {"archive": "Mals/" + names[0], "lines": lines}
    path = os.path.join(o.work, "talon.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rec, f)
    r = subprocess.run([o.node, "--experimental-transform-types", "--no-warnings", os.path.join("tools", "talon_diff.ts"), path], cwd=MOD)
    if not o.keep:
        shutil.rmtree(o.work, ignore_errors=True)
    return r.returncode


if __name__ == "__main__":
    sys.exit(main())
