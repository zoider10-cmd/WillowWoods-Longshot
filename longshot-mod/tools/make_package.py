"""Makes the Willow Woods for Longshot package: a folder a player unpacks anywhere, with its own Python, so nothing
needs installing on their PC.

  python -I tools/make_package.py --out <folder> --python <a Python folder with zstandard> [--willow-woods <the repository
        whose tools/rando is the seed maker, default this one>] [--ref <its commit, default HEAD>]

  <out>/
    Seed builder.bat, Play Willow Woods.bat, Make a new seed.bat, README.txt, LICENSE
    python/    the Python given, its standard library and zstandard alone (Willow Woods's builder ships one: its
               tools/python; the PSF licence is in it), and tkinter for the seed builder's window (--tkinter: the
               package Python's own, else the one of the Python running this)
    rando/     Willow Woods's seed maker, tools/rando of its repository at the commit (git archive: committed files only)
    tools/     this repository's seed tools (longshot_play.py and what it runs)
    mods/      the Longshot mods: willow-woods (the script), the code patch mods, the memory mods, and the pages
               willow-woods-settings and willow-woods-start (the seed builder's rows: not installed in a profile)

Nothing of the game is in it: no map pictures (willow-woods/maps is made on the player's PC), no seed, no patch made
from the game's code but the instructions the patch tools write. __pycache__ folders are left out (they hold this PC's
paths). Longshot is by the MagicBeanDev team and Longshot's contributors.
"""
import argparse
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
TOOLS = ("longshot_play.py", "seed_builder.py", "update_check.py", "longshot_seed.py", "seed_to_mod.py", "skip_table.py", "make_exefs_patches.py", "exefs_patches.toml", "ring_fix.py", "vine_catch.py", "map_pictures.py")
# (Willow Woods's map picture finder, beside map_pictures.py in the package: the repository's nx2)
NX2 = ("map_assets.py", "wheel_assets.py")
MODS = ("willow-woods", "willow-woods-wheel", "willow-woods-boots", "willow-woods-settings", "willow-woods-start", "willow-woods-crawl", "willow-woods-scarecrow", "willow-woods-pots", "willow-woods-clock", "willow-woods-quests", "willow-woods-tunics",
        "willow-woods-seed-script")   # (the seed mod's script: copied into each seed's mod, longshot_seed.give_seed_mod)
# (a mod's folders that are this PC's alone: the seed's data and the map pictures, made of the game; the API's types and
# the tests, a developer's; a code patch's file, written again by its tool as the mods are installed)
MOD_NOT = ("data", "maps", "types", "test", "node_modules", "exefs", "patches")
# (the standard library's parts the tools never load: tests, the IDE, the installers. tkinter stays: the seed builder's
# window)
LIB_NOT = ("site-packages", "test", "idlelib", "turtledemo", "ensurepip", "venv", "pydoc_data", "lib2to3", "__phello__")
# (tools/rando's folders the seed maker does not load: the Archipelago world's source, whose README names a folder of
# the PC it was written on)
RANDO_NOT = ("archipelago", "install.ps1")   # (and Willow Woods's own installer script, no use here)
SITE = ("zstandard", "texture2ddecoder")   # (the seed maker's zstandard; the map pictures' ASTC decoder, map_pictures.py)

PLAY = """@echo off
rem Willow Woods on Longshot: makes a seed when the seed builder's settings changed, then starts the game.
if not exist "%~dp0python\\python.exe" (
  echo This file was opened inside the zip. Unpack the whole zip first: right-click it, Extract All, then open
  echo the unpacked folder and double-click this file there.
  pause
  exit /b 1
)
"%~dp0python\\python.exe" -I -X utf8 "%~dp0tools\\longshot_play.py" %*
if errorlevel 1 pause
"""
BUILDER = """@echo off
rem Willow Woods on Longshot: the seed builder, a window with every setting and the starting items. Close the game first.
if not exist "%~dp0python\\python.exe" (
  echo This file was opened inside the zip. Unpack the whole zip first: right-click it, Extract All, then open
  echo the unpacked folder and double-click this file there.
  pause
  exit /b 1
)
start "" "%~dp0python\\python.exe" -I -X utf8 "%~dp0tools\\seed_builder.py" %*
"""
NEW = """@echo off
rem Willow Woods on Longshot: makes a new seed with the seed builder's settings. Close the game first.
if not exist "%~dp0python\\python.exe" (
  echo This file was opened inside the zip. Unpack the whole zip first: right-click it, Extract All, then open
  echo the unpacked folder and double-click this file there.
  pause
  exit /b 1
)
"%~dp0python\\python.exe" -I -X utf8 "%~dp0tools\\longshot_play.py" --new %*
echo.
pause
"""
README = """Willow Woods for Longshot
=========================

The Willow Woods randomizer as mods for Longshot 4.0, for the copy of Longshot you already have. Nothing needs
installing: this folder has its own Python. Unpack the whole zip anywhere (right-click, Extract All; not inside
Longshot's own folders): its files do not work from inside the zip.

Windows may say "Windows protected your PC" the first time a file here is opened, because it is not signed:
press More info, then Run anyway.

First time
1. Longshot must be installed and its game played once, so it is set up. In Longshot's launcher make a profile for
   Willow Woods (a new one, or a copy of yours): a randomizer's saves do not fit your other saves. Close the game.
2. Double-click "Seed builder.bat". It asks which Longshot profile to use (once). Pick the settings (Chests first:
   with Chests Off nothing is shuffled) and the starting items, then press Play. The first seed takes longer: the
   game's files are made ready for the seed maker once (a few minutes). It needs about 27 GB free on the drive of
   Longshot's profiles (usually C:, in %LOCALAPPDATA%\\Longshot), and 14 GB stay there.
3. The game starts. Longshot's menu opens on its Mods tab and asks to allow each Willow Woods mod's permissions, and
   warns about small code patches (the R item wheel, young Link's boots or tunics, the day's clock) and mods that
   write the game's memory (free Scarecrow's Song, pots that come back, the story steps of Ganon's bridge and
   Kakariko's gate, young Link's tunics, which hooks the game's code too): accept them to use them. If the Mods tab shows nothing to accept, wait a few seconds at the title
   and open the menu again. Longshot may rebuild the game once (a few minutes). Then start a new game.

After that
- "Seed builder.bat" is where the settings are changed, with the game closed: Make a new seed, or Play (a new seed
  first when the settings changed). Its Change... button switches to another Longshot profile; each profile keeps its
  own settings and seed.
- Colours (the seed builder's Colours section: tunics, hearts, magic meter, Navi, shields, swords) are made from your
  game at the next Play, with no new seed.
- Updates: the seed builder looks for a newer version when it opens; its Update button (top right) downloads it into a
  new folder beside this one and opens it from there. Use that folder from then on, and delete this one.
- "Play Willow Woods.bat" starts the game. When you changed the settings, it makes a new seed first.
- "Make a new seed.bat" makes a new seed with the same settings.
- A new seed needs a new game: a save belongs to the seed it was started with.
- The Checks page (Longshot's menu, Mods, Willow Woods) lists the seed's checks and takes Link to them, on the
  game's own map of each area: the maps are made from your game once, with the first seed (about 10 seconds).

What it changes on your PC: only the Longshot profile you chose (the Willow Woods mods in it, their entries in its
list of mods, and a folder "willow-woods-seed-maker" in it with the settings, the seed maker's copy of the game's files
and the seed before; never its saves, your other mods or the permissions you gave) and the file willow-woods.json in this folder. The seed and everything made for it
are made from your own game and stay on your PC.

Willow Woods and these mods: GPL-3.0-or-later. Longshot and its mod API are by the MagicBeanDev team and Longshot's
contributors. The Python in "python" is under the PSF licence (python/LICENSE.txt); texture2ddecoder in it, which
decodes the game's map pictures for the Checks page, is by K0lb3, MIT licence (its licence is in its .dist-info folder).
"""
SEED_NONE = {"seed": "none", "stamp": "no seed made yet", "startItems": [], "flags": {}, "checks": []}


def clean(names):
    """shutil.copytree's ignore: no __pycache__, no compiled files"""
    return lambda folder, items: [i for i in items if i == "__pycache__" or i.endswith((".pyc", ".pyo")) or i in names]


def tkinter_folder(src, given):
    """the tkinter package to put in the package's Python: given, else the Python folder's own, else the one of the
    Python running this (its _tkinter and Tcl/Tk DLLs are the package Python's own: Tcl 9 carries its library inside
    its DLL. 2026-12-07: the 3.15 tkinter on the builder's 3.14 Python opened the window, Tk 9.0.4); None: none found"""
    for folder in (given, os.path.join(src, "Lib", "tkinter")):
        if folder and os.path.isfile(os.path.join(folder, "__init__.py")):
            return folder
    try:
        import tkinter
        return os.path.dirname(tkinter.__file__)
    except ImportError:
        return None


def copy_python(src, dst, tk=None):
    """the Python folder with its standard library and SITE alone, tkinter added (tk) when it has none"""
    os.makedirs(dst)
    for name in os.listdir(src):
        path = os.path.join(src, name)
        if os.path.isfile(path):
            shutil.copyfile(path, os.path.join(dst, name))
        elif name == "Lib":
            shutil.copytree(path, os.path.join(dst, name), ignore=clean(LIB_NOT))
        elif name != "Scripts":
            shutil.copytree(path, os.path.join(dst, name), ignore=clean(()))
    if tk and not os.path.isdir(os.path.join(dst, "Lib", "tkinter")):
        shutil.copytree(tk, os.path.join(dst, "Lib", "tkinter"), ignore=clean(("test",)))
    site_src, site_dst = os.path.join(src, "Lib", "site-packages"), os.path.join(dst, "Lib", "site-packages")
    os.makedirs(site_dst)
    for name in os.listdir(site_src) if os.path.isdir(site_src) else []:
        if name == "__pycache__" or not name.lower().startswith(SITE):
            continue
        path = os.path.join(site_src, name)
        if os.path.isdir(path):
            shutil.copytree(path, os.path.join(site_dst, name), ignore=clean(()))
        else:
            shutil.copyfile(path, os.path.join(site_dst, name))


def copy_rando(repo, ref, dst):
    """tools/rando of Willow Woods's repository at a commit: committed files alone (git archive), as <dst>/..."""
    tar = subprocess.run(["git", "-C", repo, "archive", ref, "tools/rando"], capture_output=True, check=True).stdout
    os.makedirs(dst)
    with tarfile.open(fileobj=io.BytesIO(tar)) as t:
        for member in t.getmembers():
            rel = member.name[len("tools/rando/"):] if member.name.startswith("tools/rando/") else ""
            if not rel or not member.isfile() or ".." in rel.split("/") or rel.split("/")[0] in RANDO_NOT:
                continue
            out = os.path.join(dst, *rel.split("/"))
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, "wb") as f:
                f.write(t.extractfile(member).read())
    licence = subprocess.run(["git", "-C", repo, "show", ref + ":LICENSE"], capture_output=True)
    return licence.stdout if licence.returncode == 0 else b""


def unpack_wheel(wheel, site):
    """a wheel's files into site-packages (a wheel is a zip of them, its licence in its .dist-info)"""
    with zipfile.ZipFile(wheel) as z:
        for name in z.namelist():
            parts = name.split("/")
            if name.endswith("/") or ".." in parts or name.startswith("/") or ":" in name:
                continue
            out = os.path.join(site, *parts)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, "wb") as f:
                f.write(z.read(name))


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--out", required=True)
    p.add_argument("--python", required=True, help="a Python folder (python.exe, Lib) that has zstandard")
    p.add_argument("--willow-woods", default=os.path.normpath(os.path.join(REPO, "..")),
                   help="the repository whose tools/rando is the seed maker (left out: this one, whose seed maker the port keeps)")
    p.add_argument("--ref", default="HEAD", help="its commit (default HEAD): committed files alone are taken")
    p.add_argument("--release", help="the release's tag (v0.1.0-pre5), written in VERSION.txt for the seed builder's Update "
                   "button (left out: a test build, which has no Update button)")
    p.add_argument("--tkinter", help="a tkinter package folder for the seed builder (left out: found, tkinter_folder)")
    p.add_argument("--wheel", action="append", default=[], help="a package's wheel (.whl) unpacked into the package's Python "
                   "(texture2ddecoder's, cp311-abi3 win_amd64, for the map pictures, when --python has none)")
    a = p.parse_args()
    if os.path.exists(a.out) and os.listdir(a.out):
        raise SystemExit("%s is not empty: give a new folder" % a.out)
    os.makedirs(a.out, exist_ok=True)
    tk = tkinter_folder(a.python, a.tkinter)
    if not tk:
        raise SystemExit("no tkinter found for the seed builder's window: give --tkinter <a Python's Lib/tkinter>")
    copy_python(a.python, os.path.join(a.out, "python"), tk)
    site = os.path.join(a.out, "python", "Lib", "site-packages")
    for wheel in a.wheel:
        unpack_wheel(wheel, site)
    missing = [name for name in SITE if not any(n.lower().startswith(name) and not n.endswith(".dist-info") for n in os.listdir(site))]
    if missing:
        raise SystemExit("the package's Python has no %s: give --wheel <its .whl> (or a --python that has it)" % ", ".join(missing))
    licence = copy_rando(a.willow_woods, a.ref, os.path.join(a.out, "rando"))
    os.makedirs(os.path.join(a.out, "tools"))
    for name in TOOLS:
        shutil.copyfile(os.path.join(HERE, name), os.path.join(a.out, "tools", name))
    for name in NX2:
        shutil.copyfile(os.path.join(os.path.dirname(REPO), "nx2", name), os.path.join(a.out, "tools", name))
    for mod in MODS:
        shutil.copytree(os.path.join(REPO, mod), os.path.join(a.out, "mods", mod), ignore=clean(MOD_NOT))
    # (the script mod reads data/seed.json as it starts: one that says no seed is made yet, until the first is)
    data = os.path.join(a.out, "mods", "willow-woods", "data")
    os.makedirs(data)
    with open(os.path.join(data, "seed.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(SEED_NONE, f)
        f.write("\n")
    for name, text in (("Seed builder.bat", BUILDER), ("Play Willow Woods.bat", PLAY), ("Make a new seed.bat", NEW), ("README.txt", README)):
        with open(os.path.join(a.out, name), "w", encoding="utf-8", newline="\r\n") as f:
            f.write(text)
    if licence:
        with open(os.path.join(a.out, "LICENSE"), "wb") as f:
            f.write(licence)
    ref = subprocess.run(["git", "-C", a.willow_woods, "rev-parse", "--short", a.ref], capture_output=True, text=True).stdout.strip()
    own = subprocess.run(["git", "-C", REPO, "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    with open(os.path.join(a.out, "VERSION.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("Willow Woods for Longshot\nthe mods and tools: %s\nthe seed maker (Willow Woods tools/rando): %s\n" % (own, ref))
        if a.release:   # (update_check.current_release reads it: the seed builder's Update button)
            f.write("release: %s\n" % a.release)
    size = sum(os.path.getsize(os.path.join(r, n)) for r, _d, names in os.walk(a.out) for n in names)
    print("wrote %s: %.0f MB; the seed maker at %s, the mods at %s" % (a.out, size / 1e6, ref, own))


if __name__ == "__main__":
    main()
