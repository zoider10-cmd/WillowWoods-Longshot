"""Writes the Willow Woods code patch mods' IPS32 files for Longshot's ExeFS loader, from tools/exefs_patches.toml.

Willow Woods changed a few of the game's instructions in its own build (nx2/oot_patches.py). A Longshot mod does the
same to the instructions themselves, as an IPS32 file Longshot writes into main before it translates it. The wheel's,
the clock's, the boots' and the tunics' makers were near copies of one program until 2026-12-08: the words now live in
one table, one row a word, naming the mod, main's build, the address, the game's word and the new one, the Willow Woods
patch it stands for and the bug.

  python -I tools/make_exefs_patches.py <mod folder name> <the mod's exefs folder> [--exefs <a dump's exefs, to check
        the game's words>] [--build <main's build id, default every build the table has for the mod>]
  python -I tools/make_exefs_patches.py --list

Each file is named for main's build id, as Atmosphere and Longshot read it; the offset counts the NSO header (0x100).
"""
import argparse
import os
import struct
import sys
import tomllib

HERE = os.path.dirname(os.path.abspath(__file__))
TABLE = os.path.join(HERE, "exefs_patches.toml")
FIELDS = ("mod", "build", "at", "old", "new", "replaces", "bug", "what")


def load(path=TABLE):
    """the table: (main_base, nso_header, [row, ...]); each row a dict of FIELDS, checked"""
    with open(path, "rb") as f:
        data = tomllib.load(f)
    rows = data.get("word", [])
    seen = set()
    for i, row in enumerate(rows):
        missing = [k for k in FIELDS if k not in row]
        if missing:
            raise ValueError("%s: row %d (%s) has no %s" % (path, i + 1, row.get("mod"), ", ".join(missing)))
        for k in ("at", "old", "new"):
            if not 0 <= row[k] <= (0xFFFFFFFF if k != "at" else 0xFFFFFFFFFF):
                raise ValueError("%s: row %d's %s is out of range" % (path, i + 1, k))
        if row["at"] < data["main_base"]:
            raise ValueError("%s: row %d's address is before main" % (path, i + 1))
        key = (row["mod"], row["build"].upper(), row["at"])
        if key in seen:   # (two words at one address in one file: the second would win in silence)
            raise ValueError("%s: %s writes %#x twice for build %s" % (path, row["mod"], row["at"], row["build"]))
        seen.add(key)
    # (a joined mod: the rows of the mods it is made of, in their order, under its own name. Its words are theirs, so
    # the joined file and the separate ones never say different things)
    for joined in data.get("joined", []):
        parts = joined.get("of", [])
        if joined.get("mod") in mods(rows) or not parts or any(p not in mods(rows) for p in parts):
            raise ValueError("%s: joined mod %s must be new and name mods of the table" % (path, joined.get("mod")))
        made = [dict(r, mod=joined["mod"]) for p in parts for r in rows if r["mod"] == p]
        ats = [(r["build"].upper(), r["at"]) for r in made]
        if len(set(ats)) != len(ats):
            raise ValueError("%s: joined mod %s writes one address twice" % (path, joined["mod"]))
        rows = rows + made
    return data["main_base"], data["nso_header"], rows


def mods(rows):
    """the mod folders the table names, in its order"""
    return list(dict.fromkeys(r["mod"] for r in rows))


def words(rows, mod, build):
    """the mod's rows for main's build, in the table's order"""
    return [r for r in rows if r["mod"] == mod and r["build"].upper() == build.upper()]


def ips32(records):
    out = bytearray(b"IPS32")
    for offset, data in records:
        out += struct.pack(">IH", offset, len(data)) + data
    return bytes(out + b"EEOF")


def ips_for(mod, build, table=None):
    """the IPS32 file's bytes for the mod and build (None: the table has no word for them)"""
    main_base, header, rows = table or load()
    picked = words(rows, mod, build)
    if not picked:
        return None
    return ips32([(r["at"] - main_base + header, struct.pack("<I", r["new"])) for r in picked])


def check_game(rows, main_base, exefs):
    """each row's old word is the game's at its address, in a dump's exefs folder (another build stops here)"""
    sys.path.insert(0, os.path.join(HERE, "..", "..", "nx2"))
    import kit, nso2, nso  # noqa: F401
    main_mod = [m for m in nso.load_exefs(exefs) if m.name == "main"][0]
    for r in rows:
        word = struct.unpack_from("<I", main_mod.image, r["at"] - main_base)[0]
        if word != r["old"]:
            raise SystemExit("the game's word at %#x is %08x, not %08x (%s): another build?" % (r["at"], word, r["old"], r["what"]))


def write(mod, out, build=None, exefs=None, table=None):
    """the mod's IPS32 files written into out (its exefs folder), one per build the table has for it (or build alone):
    the paths written"""
    main_base, header, rows = table or load()
    builds = [build] if build else list(dict.fromkeys(r["build"].upper() for r in rows if r["mod"] == mod))
    if not builds or mod not in mods(rows):
        raise SystemExit("the table has no words for %s" % mod)
    written = []
    os.makedirs(out, exist_ok=True)
    for b in builds:
        picked = words(rows, mod, b)
        if not picked:
            raise SystemExit("the table has no words for %s on build %s" % (mod, b))
        if exefs:
            check_game(picked, main_base, exefs)
        path = os.path.join(out, b.upper() + ".ips")
        with open(path, "wb") as f:
            f.write(ips_for(mod, b, (main_base, header, rows)))
        written.append(path)
        print("wrote %s: %s, %d instruction%s" % (path, mod, len(picked), "" if len(picked) == 1 else "s"))
    return written


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("mod", nargs="?", help="the mod folder's name, as the table has it (willow-woods-wheel, ...)")
    p.add_argument("out", nargs="?", help="the mod's exefs folder")
    p.add_argument("--exefs", help="a dump's exefs folder: the words at the sites are checked to be the game's")
    p.add_argument("--build", help="main's build id (left out: every build the table has for the mod)")
    p.add_argument("--list", action="store_true", help="list the table's rows")
    a = p.parse_args(argv)
    table = load()
    if a.list:
        for r in table[2]:
            print("%-20s %s %#x %08x -> %08x  %-18s bug %-3s %s" % (r["mod"], r["build"][:8], r["at"], r["old"], r["new"],
                                                                   r["replaces"], r["bug"] or "-", r["what"]))
        return
    if not a.mod or not a.out:
        p.error("give the mod's folder name and its exefs folder (or --list)")
    write(a.mod, a.out, a.build, a.exefs, table)


if __name__ == "__main__":
    main()
