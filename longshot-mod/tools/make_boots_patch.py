"""Writes Willow Woods's young Link's boots (Either age's items), or with --tunics his tunics as an IPS32 file for Longshot's ExeFS loader: kept so the old command still works.
The words are in tools/exefs_patches.toml (mod willow-woods-boots, or willow-woods-tunics with --tunics), written by tools/make_exefs_patches.py since 2026-12-08.

  python -I tools/make_boots_patch.py <the mod's exefs folder> [--tunics] [--exefs <a dump's exefs, to check the old words>]
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_exefs_patches  # noqa: E402


def main():
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--tunics", action="store_true", help="the tunics' patch (willow-woods-tunics): kinds 8 and 9 through")
    p.add_argument("--exefs", help="a dump's exefs folder: the words at the sites are checked to be the game's")
    a = p.parse_args()
    make_exefs_patches.write("willow-woods-tunics" if a.tunics else "willow-woods-boots", a.out, exefs=a.exefs)


if __name__ == "__main__":
    main()
