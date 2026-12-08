"""Willow Woods for Longshot: the seed builder. A window, outside the game, with every seed setting and the starting
items: Make a new seed makes one, Play makes one when the settings changed and starts the game. Nothing needs the game
open, and the game never needs a restart for a setting.

  python -I tools/seed_builder.py                      (the player's package: Longshot and the profile as Play finds them)
  python -I tools/seed_builder.py --profile <folder> --longshot <Longshot.exe> [--rando <folder>] [--mods <folder>]
                                  [--romfs <folder>]   (a test copy: as tools/longshot_seed.py takes them)

The settings are declared by the mod.toml files of willow-woods-settings and willow-woods-start (in the package's
mods/, never put in the profile: Longshot's menu ran past its time over them). The values picked are kept in the
profile's seed maker folder (longshot_seed.settings_home, picked.json). The seed itself is tools/longshot_seed.py's
(--menu-settings), run as the package's two .bat files run it; its words are shown in the window. The rows are laid
out as in Willow Woods's launcher (its sections, launcher/Launcher.cs RandoSettings.Sections). Its Update button finds
a newer release on the package's GitHub page (tools/update_check.py).

Windows and Linux: tkinter, the Python's own window toolkit (the package's Python carries it: tools/make_package.py).
Longshot is by the MagicBeanDev team and Longshot's contributors.
"""
import argparse
import json
import os
import queue
import subprocess
import sys
import threading

try:
    import tomllib
except ImportError:   # (Python before 3.11: the pages' declarations are then read by the small reader below)
    tomllib = None

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import longshot_seed  # noqa: E402

SETTINGS_FOLDER, START_FOLDER = "willow-woods-settings", "willow-woods-start"

# The sections and their rows, as Willow Woods's launcher has them (RandoSettings.Sections; its paired rows are two rows
# here, side by side in its window). "-Words": a smaller heading over the rows after it. Each setting of the settings
# page is in exactly one place (tools/test_seed_tools.py test_seed_builder); one not placed would show under "More".
SECTIONS = (
    ("What's shuffled", "where items can be", (
        "-Where items hide", "rando_chests", "rando_heart_pieces", "rando_scrubs", "rando_pots",
        "rando_skulltulas", "rando_skulltulas_day", "rando_quests", "rando_light_arrows", "rando_frogs", "rando_songs", "rando_ocarinas",
        "rando_shops", "rando_shop_shelves", "rando_fairy_prices",
        "-Which items take part", "rando_major", "rando_sword_shield", "rando_master_sword", "rando_gerudo_card", "rando_magic",
        "-Dungeon items", "rando_keys", "rando_keyrings", "rando_boss_keys", "rando_maps", "rando_dungeon_rewards")),
    ("Open world", "what's open from a new game's start", (
        "rando_open_deku", "rando_open_forest", "rando_open_door", "rando_letter", "rando_adult_doors", "rando_ganon_bridge",
        "rando_bridge_medallions",
        "-Items: how items work", "rando_progressive", "rando_ageless", "rando_ageless_items", "rando_ageless_tunics",
        "-Goal: how the seed is won", "rando_triforce_hunt", "rando_triforce_need")),
    ("Quality of life", "moves no item: can be changed for a seed being played", (
        "-Faster", "rando_skip_intro", "rando_skip_cutscenes", "rando_fast_push", "rando_fast_crawl", "rando_skull_kid_fast",
        "rando_skip_tower", "rando_any_fish", "rando_archery_wins",
        "-Help", "rando_hints", "rando_house_hints", "rando_chest_size",
        "-Easier", "rando_start_rupees", "rando_rupee_fill", "rando_ammo_pickups", "rando_infinite_ammo", "rando_epona_song",
        "rando_free_scarecrow", "rando_castle_guards", "rando_gerudo_guards", "rando_soil_bottle", "rando_low_health")),
    ("Colours", "experimental: how Link, Navi and the screen look, changed at the next Play, no new seed", (
        "-Tunics", "cosmetic_tunic_kokiri", "cosmetic_tunic_goron", "cosmetic_tunic_zora",
        "-Screen and Navi", "cosmetic_hearts", "cosmetic_magic", "cosmetic_navi",
        "-Shields", "cosmetic_colour_shield_deku", "cosmetic_colour_shield_hylian", "cosmetic_colour_shield_mirror",
        "-Swords", "cosmetic_colour_sword_kokiri", "cosmetic_colour_sword_master", "cosmetic_colour_sword_biggoron")),
    ("Experimental", "not finished: a seed may break or not be beatable", (
        "rando_entrances", "rando_entrances_mix", "rando_boss_shuffle", "rando_jabu_adult", "rando_no_logic")),
)
# (as the launcher's NeedsChests: with Chests Off the seed maker shuffles nothing, so these rows are greyed out)
NEEDS_CHESTS = {
    "rando_heart_pieces", "rando_scrubs", "rando_pots", "rando_skulltulas", "rando_skulltulas_day", "rando_quests",
    "rando_light_arrows", "rando_songs", "rando_ocarinas", "rando_shops", "rando_shop_shelves", "rando_fairy_prices",
    "rando_major", "rando_sword_shield", "rando_master_sword", "rando_gerudo_card", "rando_magic", "rando_keys",
    "rando_keyrings", "rando_boss_keys", "rando_maps", "rando_dungeon_rewards", "rando_triforce_hunt", "rando_triforce_need",
    "rando_entrances", "rando_entrances_mix", "rando_boss_shuffle", "rando_no_logic"}
# (the starting items page's headings, by the first item of each group: the page's own order, grouped as the game's
# item screens are: tools/rando START_ITEMS)
START_GROUPS = (("ks", "Swords"), ("ds", "Shields"), ("gt", "Tunics"), ("ib", "Boots"), ("dk", "Items"),
                ("gb", "Upgrades"), ("fa", "Arrows and spells"), ("bo", "A bottle and the stone"),
                ("zl", "Songs"))


# (the presets, the owner 2026-12-08: "add a couple of pre-set choices". Each sets the What's shuffled, Open world and
# Quality of life rows; a row it leaves out goes to its default. Colours, Experimental, the seed's number and the
# starting items are left as they are. By id: a toggle True/False, a choice the index of its option, as mod.toml lists)
QOL = {"rando_skip_intro": True, "rando_skip_cutscenes": True, "rando_fast_push": True, "rando_fast_crawl": True,
       "rando_skull_kid_fast": True, "rando_any_fish": True, "rando_archery_wins": True, "rando_hints": True,
       "rando_house_hints": True, "rando_chest_size": True, "rando_start_rupees": 1, "rando_rupee_fill": True,
       "rando_ammo_pickups": 1, "rando_epona_song": True, "rando_free_scarecrow": True, "rando_castle_guards": True,
       "rando_gerudo_guards": True, "rando_soil_bottle": True}
PRESETS = (
    ("Beginner", "chests, heart pieces, quests and songs at song spots; the world open, items progressive, no dungeon "
                 "keys shuffled; every help", dict(QOL, **{
        "rando_chests": 3, "rando_heart_pieces": True, "rando_quests": True, "rando_songs": 1, "rando_major": True,
        "rando_open_deku": True, "rando_open_forest": True, "rando_open_door": 1, "rando_ganon_bridge": 1,
        "rando_progressive": True, "rando_maps": 2})),
    ("Standard", "Beginner, and Gold Skulltulas, scrubs, shops, the frogs, Light Arrows, sword and shield; songs "
                 "anywhere; small keys anywhere as key rings; the bridge by six medallions", dict(QOL, **{
        "rando_chests": 3, "rando_heart_pieces": True, "rando_quests": True, "rando_songs": 2, "rando_major": True,
        "rando_skulltulas": 3, "rando_scrubs": 1, "rando_shops": 1, "rando_shop_shelves": True, "rando_frogs": True,
        "rando_light_arrows": True, "rando_sword_shield": True, "rando_keys": 2, "rando_keyrings": True,
        "rando_open_deku": True, "rando_open_forest": True, "rando_open_door": 1, "rando_ganon_bridge": 2,
        "rando_progressive": True, "rando_maps": 2})),
    ("Everything", "Standard, and pots, the ocarinas, the Master Sword, the Gerudo's Card, magic, Boss Keys, maps and "
                   "dungeon rewards anywhere, either age's items; the Door of Time shut", dict(QOL, **{
        "rando_chests": 3, "rando_heart_pieces": True, "rando_quests": True, "rando_songs": 3, "rando_major": True,
        "rando_skulltulas": 3, "rando_scrubs": 1, "rando_shops": 1, "rando_shop_shelves": True, "rando_fairy_prices": 2,
        "rando_frogs": True, "rando_light_arrows": True, "rando_sword_shield": True, "rando_pots": True,
        "rando_ocarinas": True, "rando_master_sword": True, "rando_gerudo_card": True, "rando_magic": True,
        "rando_keys": 2, "rando_keyrings": True, "rando_boss_keys": 1, "rando_maps": 1, "rando_dungeon_rewards": 2,
        "rando_open_deku": True, "rando_open_forest": True, "rando_ganon_bridge": 2, "rando_progressive": True,
        "rando_ageless": True, "rando_ageless_items": True})),
)
PRESET_TABS = ("What's shuffled", "Open world", "Quality of life")


def preset_values(name, settings):
    """the values a preset gives the rows of PRESET_TABS: its own, the rest their defaults (id -> value)"""
    chosen = dict(next(v for n, _w, v in PRESETS if n == name))
    by_id = {s["id"]: s for s in settings}
    out = {}
    for title, _words, rows in SECTIONS:
        if title not in PRESET_TABS:
            continue
        for key in rows:
            if key.startswith("-") or key not in by_id:
                continue
            s = by_id[key]
            default = s.get("default", False if s["type"] == "toggle" else 0)
            out[key] = chosen.get(key, default)
    return out


# ---- what the window shows and writes (no window: tools/test_seed_tools.py tests these) ----

def declared(mod_folder):
    """a page's settings as its mod.toml declares them: [{id, type, label, help, options, default}], in its order"""
    path = os.path.join(mod_folder, "mod.toml")
    with open(path, "rb") as f:
        return list(tomllib.load(f).get("settings", []))


def placed(settings):
    """the settings page's ids in the window's order: [(section title, its words, [rows])], a row a setting's id or
    "-Words"; the settings no section names last, under "More"; the seed's number is not a row (it is above them)"""
    known = {s["id"] for s in settings}
    out, used = [], set()
    for title, words, rows in SECTIONS:
        keep = [r for r in rows if r.startswith("-") or r in known]
        used.update(r for r in keep if not r.startswith("-"))
        out.append((title, words, keep))
    more = [s["id"] for s in settings if s["id"] not in used and s["id"] != "rando_seed"]
    if more:
        out.append(("More", "settings newer than this window's layout", more))
    return out


def start_groups(settings):
    """the starting items page's toggles in groups: [(heading, [ids])], the page's order kept"""
    heads = {"start_" + code: name for code, name in START_GROUPS}
    out = []
    for s in settings:
        if not s["id"].startswith("start_"):
            continue
        if s["id"] in heads or not out:
            out.append((heads.get(s["id"], "Items"), []))
        out[-1][1].append(s["id"])
    return out


def current(declarations, listed):
    """{id: value}: Longshot's values (`mod settings`' rows) where it has them, else the declaration's default"""
    have = {row["id"]: row.get("value") for row in listed or []}
    out = {}
    for s in declarations:
        v = have.get(s["id"], s.get("default"))
        if s["type"] == "toggle":
            out[s["id"]] = bool(v)
        elif s["type"] == "choice":
            out[s["id"]] = int(v or 0)
        else:
            out[s["id"]] = "" if v is None else str(v)
    return out


def set_args(before, now):
    """`mod settings <id>`'s --set arguments for the values changed: a toggle true/false, a choice its number, a text as it
    is (the seed's number: digits alone)"""
    out = []
    for key, value in now.items():
        if before.get(key) == value:
            continue
        if isinstance(value, bool):
            text = "true" if value else "false"
        elif isinstance(value, int):
            text = str(value)
        else:
            text = str(value).strip()
        out += ["--set", "%s=%s" % (key, text)]
    return out


def seed_number_ok(text):
    """whether a seed's number as typed can be used: empty (a new one each time) or 0 to 2147483647"""
    text = text.strip()
    return not text or (text.isdigit() and int(text) <= 2147483647)


# ---- seed codes: a seed shared (Willow Woods's seed ID, its launcher's Copy and Paste seed ID) ----
# A code is "WWL1-" and the seed's number, every setting and the starting items, as JSON, zlib-packed and in base64
# (letters a player can paste in a chat). The same code makes the same seed with the same seed maker: the code says the
# release it was made with, and a paste from another warns that the items may lie elsewhere.
CODE_HEAD = "WWL1-"


def make_code(seed, settings, start, made_with=None, defaults=None):
    """a seed code: the seed's number, the settings and the starting items ({id: value}), and the release. A setting at
    its default (defaults: {id: value}) is left out, and a starting item not ticked: a paste puts those back"""
    import base64
    import zlib
    defaults = defaults or {}
    kept = {k: v for k, v in settings.items() if k != "rando_seed" and not (k in defaults and defaults[k] == v)}
    body = {"seed": int(seed), "settings": kept, "start": {k: v for k, v in start.items() if v}}
    if made_with:
        body["release"] = made_with
    raw = zlib.compress(json.dumps(body, separators=(",", ":"), sort_keys=True).encode("utf-8"), 9)
    return CODE_HEAD + base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def read_code(text):
    """a seed code's {"seed", "settings", "start", "release"}; ValueError with words a player reads when it is none"""
    import base64
    import binascii
    import zlib
    text = "".join((text or "").split())   # (a code broken over lines in a chat)
    if not text.startswith(CODE_HEAD):
        raise ValueError("it does not start with %s" % CODE_HEAD)
    data = text[len(CODE_HEAD):]
    try:
        body = json.loads(zlib.decompress(base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))).decode("utf-8"))
    except (binascii.Error, zlib.error, ValueError, UnicodeDecodeError):
        raise ValueError("it is cut short or changed (copy all of it)")
    if not isinstance(body, dict) or not isinstance(body.get("seed"), int) or not seed_number_ok(str(body["seed"])) \
            or not isinstance(body.get("settings"), dict) or not isinstance(body.get("start", {}), dict):
        raise ValueError("it holds no seed")
    return {"seed": body["seed"], "settings": body["settings"], "start": body.get("start", {}), "release": body.get("release")}


def seed_made(profile):
    """the seed number of the profile's seed (its rando_stamp.txt), or None when no seed is made"""
    import re
    try:
        with open(os.path.join(profile, *longshot_seed.SEED_MOD[1].split("/"), "rando_stamp.txt"), encoding="utf-8") as f:
            m = re.search(r"\bseed (\d+)", f.readline())
    except OSError:
        return None
    return int(m.group(1)) if m else None


def spoiler_path(profile):
    """the profile's seed's spoiler.txt, or None"""
    p = os.path.join(profile, *longshot_seed.SEED_MOD[1].split("/"), "spoiler.txt")
    return p if os.path.isfile(p) else None


# ---- Longshot ----

def no_window():
    """subprocess's flags so a console program shows no window on Windows"""
    return {"creationflags": 0x08000000} if os.name == "nt" else {}   # (CREATE_NO_WINDOW)


def read_page(longshot, profile, mod_id):
    """`mod settings`' rows for a mod of the profile, or None when the profile has no such mod yet"""
    ran = subprocess.run([longshot, "--profile", profile, "--output", "json", "mod", "settings", mod_id],
                         capture_output=True, text=True, encoding="utf-8", errors="replace", **no_window())
    try:
        said = json.loads(ran.stdout)
    except ValueError:
        return None
    return said["result"]["settings"] if said.get("ok") else None


def write_page(longshot, profile, mod_id, args):
    """the values changed written to Longshot's profile; Longshot's words when it refused (else None)"""
    if not args:
        return None
    ran = subprocess.run([longshot, "--profile", profile, "--output", "json", "mod", "settings", mod_id] + args,
                         capture_output=True, text=True, encoding="utf-8", errors="replace", **no_window())
    try:
        said = json.loads(ran.stdout)
    except ValueError:
        return (ran.stdout + ran.stderr)[-400:] or "no answer"
    return None if said.get("ok") else json.dumps(said.get("error", said))[:400]


class Paths:
    """where Longshot, the profile, the seed maker and the mods are: the arguments, else the package's own (Play's
    choices, kept in willow-woods.json beside it)"""

    def __init__(self, a):
        import longshot_play
        self.package = not a.profile
        kept = {}
        if self.package and os.path.isfile(longshot_play.KEPT):
            try:
                with open(longshot_play.KEPT, encoding="utf-8") as f:
                    kept = json.load(f)
            except (OSError, ValueError):
                kept = {}
        self.data = longshot_play.longshot_data()
        self.longshot = a.longshot or (kept.get("longshot") if kept.get("longshot") and os.path.isfile(kept["longshot"]) else None) \
            or longshot_play.find_longshot(self.data)
        self.profile = a.profile or (kept.get("profile") if kept.get("profile") and os.path.isfile(os.path.join(kept["profile"], "profile.json")) else None)
        root = longshot_play.ROOT
        self.rando = a.rando or (os.path.join(root, "rando") if self.package else longshot_seed.RANDO)
        self.mods = a.mods or (os.path.join(root, "mods") if self.package else None)
        self.romfs = a.romfs
        self.kept_file = longshot_play.KEPT if self.package else None

    def profiles(self):
        import longshot_play
        return longshot_play.profiles(self.data)

    def keep(self):
        """the package's choices kept for Play (willow-woods.json)"""
        if not self.kept_file:
            return
        with open(self.kept_file, "w", encoding="utf-8", newline="\n") as f:
            json.dump({"longshot": self.longshot, "profile": self.profile}, f, indent=2)
            f.write("\n")

    def seed_args(self, play):
        """tools/longshot_seed.py's arguments: the seed builder's settings; Play: a seed only when they changed,
        then the game; Make a new seed: a seed whatever they are"""
        args = ["--profile", self.profile, "--rando", self.rando, "--longshot", self.longshot, "--menu-settings"]
        if self.mods:
            args += ["--mods", self.mods]
        if self.romfs:
            args += ["--romfs", self.romfs]
        return args + (["--if-changed", "--play"] if play else [])

    def page_folder(self, folder):
        """a page's mod folder to read its declarations from: the mods to copy, else the profile's own"""
        for base in (self.mods, os.path.join(self.profile or "", "mods")):
            if base and os.path.isfile(os.path.join(base, folder, "mod.toml")):
                return os.path.join(base, folder)
        return None


# ---- the look: light, dark, or as Windows is set (the owner asked for a dark mode, 2026-12-07) ----

# (the dark colours. "note": the grey words under a tab's name; "off": a row Chests Off greys out, dimmer on purpose.
# tools/test_seed_tools.py test_seed_builder_looks checks each pair a player reads is clear enough)
DARK = {"bg": "#1f1f1f", "fg": "#e6e6e6", "note": "#a8a8a8", "off": "#767676", "field": "#2d2d2d", "button": "#333333",
        "hover": "#404040", "border": "#4a4a4a", "select": "#2f5f9e", "selfg": "#ffffff", "help": "#262626", "log": "#181818",
        "thumb": "#555555", "box": "#383838", "boxline": "#8a8a8a"}
LIGHT_WORDS = {"note": "#666666", "off": "#999999"}   # (the light look's grey words, as they always were)
DARK_THEME = "willow-woods-dark"
LOOKS = (("auto", "Like Windows"), ("light", "Light"), ("dark", "Dark"))   # (the Look list: what is kept, what is shown)


def look_names():
    """the Look list's entries: "Like Windows" on Windows only (elsewhere there is no setting it reads)"""
    return [(k, n) for k, n in LOOKS if k != "auto" or os.name == "nt"]


def look_file():
    """where the look picked is kept: the player's own settings folder, not the package's (an update unpacks a new
    folder) nor the profile's (it is the player's choice, whichever profile)"""
    if os.name == "nt":
        base = os.environ.get("APPDATA") or os.path.expanduser("~")
    else:
        base = os.environ.get("XDG_CONFIG_HOME") or os.path.join(os.path.expanduser("~"), ".config")
    return os.path.join(base, "Willow Woods", "seed-builder.json")


def read_look(path=None):
    """the look kept ("auto", "light" or "dark"); none kept yet: as Windows is set (light elsewhere)"""
    try:
        with open(path or look_file(), encoding="utf-8") as f:
            look = json.load(f).get("look")
    except (OSError, ValueError, AttributeError):
        look = None
    known = [k for k, _n in look_names()]
    return look if look in known else known[0]


def save_look(look, path=None):
    """the look picked, kept for the next time (the file's other entries left as they are)"""
    path = path or look_file()
    kept = {}
    try:
        with open(path, encoding="utf-8") as f:
            kept = json.load(f)
    except (OSError, ValueError):
        kept = {}
    if not isinstance(kept, dict):
        kept = {}
    kept["look"] = look
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(kept, f, indent=2)
        f.write("\n")


def windows_dark():
    """Windows is set to dark for apps (Settings, Personalization, Colours: "Choose your app mode")"""
    if os.name != "nt":
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as k:
            return winreg.QueryValueEx(k, "AppsUseLightTheme")[0] == 0
    except (OSError, ImportError):
        return False


def is_dark(look, windows_is_dark):
    return look == "dark" or (look == "auto" and windows_is_dark)


def dark_theme(c=DARK):
    """the dark look's ttk theme (made from "clam", the one theme whose colours can all be set on Windows too)"""
    plain = {"background": c["button"], "foreground": c["fg"], "bordercolor": c["border"], "lightcolor": c["button"],
             "darkcolor": c["button"]}
    field = {"fieldbackground": c["field"], "foreground": c["fg"], "insertcolor": c["fg"], "bordercolor": c["border"],
             "lightcolor": c["field"], "darkcolor": c["field"], "selectbackground": c["select"], "selectforeground": c["selfg"]}
    return {
        ".": {"configure": {"background": c["bg"], "foreground": c["fg"], "troughcolor": c["bg"], "bordercolor": c["border"],
                            "lightcolor": c["bg"], "darkcolor": c["bg"], "focuscolor": c["border"], "selectbackground": c["select"],
                            "selectforeground": c["selfg"], "fieldbackground": c["field"], "insertcolor": c["fg"]},
              "map": {"foreground": [("disabled", c["off"])]}},
        "TLabel": {"configure": {"background": c["bg"], "foreground": c["fg"]}},
        "Note.TLabel": {"configure": {"foreground": c["note"]}},
        "Off.TLabel": {"configure": {"foreground": c["off"]}},
        "TButton": {"configure": dict(plain, padding=(10, 3), focuscolor=c["border"]),
                    "map": {"background": [("disabled", c["bg"]), ("pressed", c["border"]), ("active", c["hover"])],
                            "foreground": [("disabled", c["off"])],
                            "lightcolor": [("active", c["hover"])], "darkcolor": [("active", c["hover"])]}},
        "TCheckbutton": {"configure": {"background": c["bg"], "foreground": c["fg"], "indicatorbackground": c["box"],
                                       "indicatorforeground": c["fg"], "focuscolor": c["bg"], "bordercolor": c["boxline"],
                                       "upperbordercolor": c["boxline"], "lowerbordercolor": c["boxline"]},
                         "map": {"background": [("active", c["bg"])],
                                 "indicatorbackground": [("disabled", c["bg"]), ("pressed", c["hover"]), ("active", c["hover"])],
                                 "indicatorforeground": [("disabled", c["off"])], "foreground": [("disabled", c["off"])]}},
        "TEntry": {"configure": field, "map": {"fieldbackground": [("disabled", c["bg"])], "foreground": [("disabled", c["off"])]}},
        "TCombobox": {"configure": dict(field, background=c["button"], arrowcolor=c["fg"]),
                      "map": {"fieldbackground": [("disabled", c["bg"]), ("readonly", c["field"])],
                              "foreground": [("disabled", c["off"]), ("readonly", c["fg"])],
                              "background": [("disabled", c["bg"]), ("active", c["hover"])],
                              "arrowcolor": [("disabled", c["off"])],
                              "selectbackground": [("readonly", c["field"])], "selectforeground": [("readonly", c["fg"])]}},
        "TNotebook": {"configure": {"background": c["bg"], "bordercolor": c["border"], "lightcolor": c["bg"], "darkcolor": c["bg"],
                                    "tabmargins": (2, 4, 2, 0)}},
        "TNotebook.Tab": {"configure": {"background": c["field"], "foreground": c["note"], "bordercolor": c["border"],
                                        "lightcolor": c["field"], "padding": (10, 3)},
                          "map": {"background": [("selected", c["bg"]), ("active", c["hover"])],
                                  "foreground": [("selected", c["fg"]), ("active", c["fg"])],
                                  "lightcolor": [("selected", c["bg"])]}},
        "TScrollbar": {"configure": {"background": c["thumb"], "troughcolor": c["bg"], "bordercolor": c["bg"], "arrowcolor": c["fg"],
                                     "lightcolor": c["thumb"], "darkcolor": c["thumb"], "gripcount": 0},
                       "map": {"background": [("active", c["border"])]}},
        "TProgressbar": {"configure": {"background": c["select"], "troughcolor": c["field"], "bordercolor": c["border"],
                                       "lightcolor": c["select"], "darkcolor": c["select"]}},
    }


# (the plain Tk parts ttk's themes don't colour: what each kind takes in the dark look)
PLAIN = {
    "top": lambda c: {"background": c["bg"]},
    "canvas": lambda c: {"background": c["bg"]},
    "help": lambda c: {"background": c["help"], "foreground": c["fg"]},
    "text": lambda c: {"background": c["log"], "foreground": c["fg"], "insertbackground": c["fg"],
                       "selectbackground": c["select"], "selectforeground": c["selfg"]},
    "list": lambda c: {"background": c["field"], "foreground": c["fg"], "selectbackground": c["select"],
                       "selectforeground": c["selfg"], "highlightbackground": c["border"], "highlightcolor": c["select"]},
    "popdown": lambda c: {"background": c["box"], "foreground": c["fg"], "selectbackground": c["select"],
                          "selectforeground": c["selfg"]},
}
# (a combo box's open list, in either look: a blue edge, so it is not read as the rows under it (the owner, 2026-12-08:
# Dungeon keys' list open, "Maps and compasses" looked one of its choices))
POPDOWN_EDGE = {"highlightthickness": 2, "highlightbackground": "#2f5f9e", "highlightcolor": "#2f5f9e", "borderwidth": 0}


class TkPart:
    """a widget Tk made itself (a combo box's list), by its name: cget and configure as a Python widget's"""

    def __init__(self, near, name):
        self.tk, self.name = near.tk, name
        self.tk.call(name, "cget", "-background")   # (no such widget: TclError here, not later)

    def cget(self, key):
        return self.tk.call(self.name, "cget", "-" + key)

    def configure(self, **kw):
        for key, value in kw.items():
            self.tk.call(self.name, "configure", "-" + key, value)


class Looks:
    """the window's look, light or dark, switched while it is open: the ttk theme, the plain Tk parts, the combo boxes'
    lists, and the title bar (Windows 10 and 11)"""

    def __init__(self, root, look):
        from tkinter import ttk
        self.root, self.look, self.style = root, look, ttk.Style(root)
        self.light = self.style.theme_use()
        self.parts = []   # ((widget, kind, its light colours))
        self.dark = None
        self.style.theme_create(DARK_THEME, parent="clam", settings=dark_theme())
        self.apply()
        self.add(root, "top")
        root.after(3000, self.follow)

    def add(self, w, kind):
        """a plain Tk part (or a combo box: its list) to colour with the look"""
        if kind == "combo":   # (its list is Tk's own widget, not one Python made: reached by its name)
            try:
                w = TkPart(w, str(w.tk.call("ttk::combobox::PopdownWindow", w)) + ".f.l")
                w.configure(**POPDOWN_EDGE)
            except Exception:   # (a Tk without the popdown's usual names: its list left light)
                return
            kind = "popdown"
        light = {k: w.cget(k) for k in PLAIN[kind](DARK)}
        self.parts.append((w, kind, light))
        if self.dark:
            w.configure(**PLAIN[kind](DARK))

    def apply(self):
        dark = is_dark(self.look, windows_dark())
        if dark == self.dark:
            return
        self.dark = dark
        self.style.theme_use(DARK_THEME if dark else self.light)
        if not dark:
            for name, colour in LIGHT_WORDS.items():
                self.style.configure("%s.TLabel" % name.capitalize(), foreground=colour)
        for w, kind, light in self.parts:
            try:
                w.configure(**(PLAIN[kind](DARK) if dark else light))
            except Exception:   # (a part already closed)
                pass
        self.title_bar(self.root)

    def title_bar(self, win):
        """Windows: the title bar dark too (DWMWA_USE_IMMERSIVE_DARK_MODE: 20, 19 on Windows 10 before 20H1)"""
        if os.name != "nt":
            return
        try:
            import ctypes
            win.update_idletasks()
            hwnd = ctypes.windll.user32.GetParent(win.winfo_id())
            on = ctypes.c_int(1 if self.dark else 0)
            for attribute in (20, 19):
                if ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, attribute, ctypes.byref(on), ctypes.sizeof(on)) == 0:
                    break
            if win.winfo_viewable():   # (Windows draws the bar again only when the window changes: a size nudged)
                w, h = win.winfo_width(), win.winfo_height()
                win.geometry("%dx%d" % (w + 1, h))
                win.after(30, lambda: win.geometry("%dx%d" % (w, h)))
        except (OSError, AttributeError, ValueError):
            pass

    def pick(self, look):
        self.look = look
        try:
            save_look(look)
        except OSError:   # (not kept: the look still changes now)
            pass
        self.apply()

    def follow(self):
        """Like Windows: Windows's setting changed while the window is open"""
        if self.look == "auto":
            self.apply()
        self.root.after(3000, self.follow)


# ---- the window ----

def run_window(paths):
    import tkinter as tk
    from tkinter import messagebox, ttk

    sharp_on_high_dpi()
    root = tk.Tk()
    root.title("Willow Woods for Longshot: seed builder")
    root.geometry("880x780")
    root.minsize(640, 480)
    root.looks = Looks(root, read_look())

    if not paths.profile:
        # (none found is no stop: a portable Longshot's profiles are beside it, not in the installed one's folder, and
        # the list's Browse... finds them, the owner, 2026-12-07)
        paths.profile = pick_profile(root, paths.profiles())
        if not paths.profile:
            messagebox.showinfo("Seed builder", "No profile was picked: nothing was changed.")
            return
        paths.keep()
    if paths.package or not paths.longshot:   # (the profile's own Longshot, wherever it is (a portable one's too), and the
        import longshot_play                  # version it plays, not an older one an update of Longshot left: longshot_play)
        now = longshot_play.longshot_for(paths.data, paths.profile)
        if now and now != paths.longshot:
            paths.longshot = now
            paths.keep()
    if not paths.longshot:
        messagebox.showerror("Seed builder", "Longshot was not found for this profile. Install Longshot (or unpack the "
                             "portable one) and start it once, then try again.")
        return
    settings_dir, start_dir = paths.page_folder(SETTINGS_FOLDER), paths.page_folder(START_FOLDER)
    if not settings_dir:
        messagebox.showerror("Seed builder", "The Willow Woods mods were not found (mods/willow-woods-settings).")
        return
    settings = declared(settings_dir)
    starts = declared(start_dir) if start_dir else []
    by_id = {s["id"]: s for s in settings + starts}

    status = tk.StringVar(value="Reading the settings...")
    values = {}   # (id -> tk variable)
    widgets = {}  # (id -> the row's widgets, greyed out with Chests Off)
    before = {"settings": {}, "start": {}}

    # the top: the profile and the seed's number
    top = ttk.Frame(root, padding=(10, 8))
    top.pack(fill="x")
    ttk.Label(top, text="Profile:").pack(side="left")
    ttk.Label(top, text=profile_name(paths.profile), font=("TkDefaultFont", 9, "bold")).pack(side="left", padx=(4, 6))

    def change_profile():
        """another Longshot profile: the window made again for it (its own settings and seed). Longshot's launcher keeps
        no record of the profile picked there that this could follow (the owner switched in it and the old one still
        showed, 2026-12-07)"""
        if str(make_b.cget("state")) == "disabled":
            messagebox.showinfo("Seed builder", "Wait until the seed builder is done, then change the profile.")
            return
        found = paths.profiles()
        if paths.profile and not any(os.path.normcase(f) == os.path.normcase(paths.profile) for _n, f in found):
            found.append((profile_name(paths.profile), paths.profile))
        picked = pick_profile(root, found)
        if not picked or os.path.normcase(picked) == os.path.normcase(paths.profile or ""):
            return
        paths.profile = picked
        import longshot_play   # (another Longshot's profile, a portable one's: its own program)
        paths.longshot = longshot_play.longshot_for(paths.data, picked) or paths.longshot
        paths.keep()
        paths.again = True
        root.destroy()
    change_b = ttk.Button(top, text="Change...", command=change_profile)
    change_b.pack(side="left", padx=(0, 18))
    ttk.Label(top, text="Seed number:").pack(side="left")
    seed_var = tk.StringVar()
    seed_entry = ttk.Entry(top, textvariable=seed_var, width=14)
    seed_entry.pack(side="left", padx=4)
    ttk.Label(top, text="(empty: a new one each time)").pack(side="left")
    values["rando_seed"] = seed_var
    code_b = ttk.Button(top, text="Copy seed code")
    paste_b = ttk.Button(top, text="Paste seed code")
    code_b.pack(side="left", padx=(12, 4))
    paste_b.pack(side="left")
    # (the Update button: a package from a release only, which knows its own release: update_check)
    import update_check
    import longshot_play
    release_now = update_check.current_release(longshot_play.ROOT) if paths.package else None
    offered = {}
    upd_b = ttk.Button(top, text="Check for updates")
    if release_now:
        upd_b.pack(side="right")
        ttk.Label(top, text=release_now, style="Note.TLabel").pack(side="right", padx=6)

    # the presets: one picked sets the rows of PRESET_TABS, after a yes
    pre = ttk.Frame(root, padding=(10, 0, 10, 6))
    pre.pack(fill="x")
    ttk.Label(pre, text="Preset:").pack(side="left")
    preset_box = ttk.Combobox(pre, values=[n for n, _w, _v in PRESETS], state="readonly", width=14)
    preset_box.set("Pick one...")
    preset_box.pack(side="left", padx=4)
    root.looks.add(preset_box, "combo")
    ttk.Label(pre, text="sets What's shuffled, Open world and Quality of life; your Colours, Experimental and starting "
                        "items stay", style="Note.TLabel").pack(side="left", padx=(6, 0))

    def preset_picked(_e=None):
        name = preset_box.get()
        preset_box.selection_clear()
        words = next((w for n, w, _v in PRESETS if n == name), None)
        if words is None:
            return
        if messagebox.askyesno("Seed builder", "Use the %s preset?\n\n%s.\n\nIt replaces what is picked on the What's "
                               "shuffled, Open world and Quality of life pages." % (name, words[0].upper() + words[1:])):
            for key, value in preset_values(name, settings).items():
                if key in values:
                    values[key].set(value)
            chests_changed()
            say("The %s preset is picked: look it over, then Make a new seed or Play." % name)
        preset_box.set("Pick one...")
    preset_box.bind("<<ComboboxSelected>>", preset_picked)

    # the help line: the setting under the mouse
    help_var = tk.StringVar(value="Point at a setting to read what it does.")
    # (a fixed height, room for the longest help: a box that grew with each text pushed the settings' list about and hid
    # its last rows. The owner's second PC, 2026-12-07. Its lines wrap at the window's width)
    help_box = tk.Label(root, textvariable=help_var, height=6, anchor="nw", justify="left", padx=10, pady=4,
                        relief="groove", borderwidth=1, wraplength=820)
    root.looks.add(help_box, "help")
    help_box.bind("<Configure>", lambda e: help_box.configure(wraplength=max(200, e.width - 24)))

    def explain(key):
        s = by_id.get(key)
        if s:
            help_var.set("%s: %s" % (s["label"], s.get("help") or ""))

    tabs = ttk.Notebook(root)
    tabs.pack(fill="both", expand=True, padx=8)

    def scrolled(parent):
        """a frame that scrolls (the mouse wheel over it too)"""
        outer = ttk.Frame(parent)
        canvas = tk.Canvas(outer, highlightthickness=0)
        root.looks.add(canvas, "canvas")
        bar = ttk.Scrollbar(outer, orient="vertical", command=canvas.yview)
        inner = ttk.Frame(canvas, padding=(10, 6))
        inner.bind("<Configure>", lambda _e: canvas.configure(scrollregion=canvas.bbox("all")))
        canvas.create_window((0, 0), window=inner, anchor="nw")
        canvas.configure(yscrollcommand=bar.set)
        canvas.pack(side="left", fill="both", expand=True)
        bar.pack(side="right", fill="y")

        def wheel(e):
            delta = -1 if (getattr(e, "num", 0) == 4 or e.delta > 0) else 1
            canvas.yview_scroll(delta, "units")
        for w in (canvas, inner):
            w.bind("<Enter>", lambda _e: (root.bind_all("<MouseWheel>", wheel), root.bind_all("<Button-4>", wheel), root.bind_all("<Button-5>", wheel)))
            w.bind("<Leave>", lambda _e: (root.unbind_all("<MouseWheel>"), root.unbind_all("<Button-4>"), root.unbind_all("<Button-5>")))
        return outer, inner

    def row(parent, r, key):
        s = by_id[key]
        label = ttk.Label(parent, text=s["label"])
        label.grid(row=r, column=0, sticky="w", padx=(12, 10), pady=2)
        if s["type"] == "toggle":
            var = tk.BooleanVar()
            w = ttk.Checkbutton(parent, variable=var, text="On")
        elif s["type"] == "choice":
            var = tk.IntVar()
            names = list(s.get("options", []))
            w = ttk.Combobox(parent, values=names, state="readonly", width=24)
            w.bind("<<ComboboxSelected>>", lambda _e, v=var, c=w: (v.set(c.current()), chests_changed()))
            var.trace_add("write", lambda *_a, v=var, c=w, n=names: c.current(v.get()) if 0 <= v.get() < len(n) else None)
        else:
            var = tk.StringVar()
            w = ttk.Entry(parent, textvariable=var, width=26)
        w.grid(row=r, column=1, sticky="w", pady=2)
        if isinstance(w, ttk.Combobox):
            root.looks.add(w, "combo")
        for x in (label, w):
            x.bind("<Enter>", lambda _e, k=key: explain(k))
        values[key] = var
        widgets[key] = (label, w)

    for title, words, rows in placed(settings):
        outer, inner = scrolled(tabs)
        tabs.add(outer, text=title)
        ttk.Label(inner, text=words, style="Note.TLabel").grid(row=0, column=0, columnspan=2, sticky="w", pady=(0, 6))
        r = 1
        for entry in rows:
            if entry.startswith("-"):
                ttk.Label(inner, text=entry[1:], font=("TkDefaultFont", 10, "bold")).grid(row=r, column=0, columnspan=2, sticky="w", pady=(10, 2))
            else:
                row(inner, r, entry)
            r += 1
    if starts:
        outer, inner = scrolled(tabs)
        tabs.add(outer, text="Starting items")
        ttk.Label(inner, text="A new game starts with the items ticked; they are taken out of the shuffle (a song stays in it).",
                  style="Note.TLabel").grid(row=0, column=0, columnspan=4, sticky="w", pady=(0, 6))
        r = 1
        for heading, ids in start_groups(starts):
            ttk.Label(inner, text=heading, font=("TkDefaultFont", 10, "bold")).grid(row=r, column=0, columnspan=4, sticky="w", pady=(10, 2))
            r += 1
            for n, key in enumerate(ids):
                var = tk.BooleanVar()
                w = ttk.Checkbutton(inner, variable=var, text=by_id[key]["label"])
                w.grid(row=r + n // 4, column=n % 4, sticky="w", padx=(12, 16), pady=1)
                w.bind("<Enter>", lambda _e, k=key: explain(k))
                values[key] = var
            r += (len(ids) + 3) // 4
        bar = ttk.Frame(inner)
        bar.grid(row=r, column=0, columnspan=4, sticky="w", pady=(12, 0))
        ttk.Button(bar, text="None", command=lambda: [values[s["id"]].set(False) for s in starts]).pack(side="left")

    help_box.pack(fill="x", padx=8, pady=(6, 0))

    # the bottom: the buttons, the progress and the seed maker's words
    bottom = ttk.Frame(root, padding=(8, 6))
    bottom.pack(fill="x")
    make_b = ttk.Button(bottom, text="Make a new seed")
    play_b = ttk.Button(bottom, text="Play")
    make_b.pack(side="left")
    play_b.pack(side="left", padx=6)
    spoiler_b = ttk.Button(bottom, text="Spoiler...")
    spoiler_b.pack(side="left")
    bar = ttk.Progressbar(bottom, mode="indeterminate", length=160)   # (shown only while the seed tool works)
    status_l = ttk.Label(bottom, textvariable=status)
    status_l.pack(side="left", padx=10)
    # (the look: light, dark or as Windows is set, kept for the next time: Looks)
    look_names_now = look_names()
    look_box = ttk.Combobox(bottom, values=[n for _k, n in look_names_now], state="readonly", width=13)
    look_box.current([k for k, _n in look_names_now].index(root.looks.look))
    look_box.bind("<<ComboboxSelected>>", lambda _e: (look_box.selection_clear(), root.looks.pick(look_names_now[look_box.current()][0])))
    look_box.pack(side="right")
    ttk.Label(bottom, text="Look:").pack(side="right", padx=(0, 4))
    root.looks.add(look_box, "combo")
    log = tk.Text(root, height=5, wrap="word", state="disabled", font=("TkFixedFont", 9))
    root.looks.add(log, "text")
    log.pack(fill="both", padx=8, pady=(0, 8))

    def say(line):
        log.configure(state="normal")
        log.insert("end", line.rstrip("\n") + "\n")
        log.see("end")
        log.configure(state="disabled")

    def chests_changed():
        off = values["rando_chests"].get() == 0 if "rando_chests" in values else False
        for key, (label, w) in widgets.items():
            if key in NEEDS_CHESTS:
                state = "disabled" if off else ("readonly" if isinstance(w, ttk.Combobox) else "normal")
                w.configure(state=state)
                label.configure(style="Off.TLabel" if off else "TLabel")

    def now(decls):
        out = {}
        for s in decls:
            v = values.get(s["id"])
            if v is not None:
                out[s["id"]] = v.get()
        return out

    def busy(on, words):
        status.set(words)
        for b in (make_b, play_b, upd_b, code_b, paste_b, spoiler_b):
            b.configure(state="disabled" if on else "normal")
        if on:
            bar.pack(side="left", padx=(10, 0), before=status_l)
            bar.start(12)
        else:
            bar.stop()
            bar.pack_forget()

    lines = queue.Queue()

    def pump():
        try:
            while True:
                kind, text = lines.get_nowait()
                if kind == "line":
                    say(text)
                elif kind == "loaded":
                    for key, value in text.items():
                        if key in values:
                            values[key].set(value)
                    chests_changed()
                    busy(False, "Ready.")
                elif kind == "done":
                    code, play = text
                    if code == 0 and play:
                        busy(False, "The game is starting.")
                        root.after(2500, root.destroy)
                    else:
                        busy(False, "Done." if code == 0 else "Stopped: read the words above.")
                elif kind == "update":
                    found, asked, error = text
                    if found:
                        offered["release"] = found
                        upd_b.configure(text="Update to %s" % found["tag_name"])
                        if not asked:
                            say("A newer version is out: %s. Press \"Update to %s\" (top right) to get it."
                                % (found["tag_name"], found["tag_name"]))
                    if asked:
                        status.set("Ready.")
                        if found:
                            offer_update()
                        elif error:
                            messagebox.showwarning("Seed builder", "The releases could not be read (%s). They are at %s"
                                                   % (error, update_check.PAGE))
                        else:
                            messagebox.showinfo("Seed builder", "This is the newest version (%s)." % release_now)
                elif kind == "updated":
                    folder, error = text
                    if error:
                        busy(False, "The update stopped: read the words above.")
                        say("The update stopped: %s" % error)
                        messagebox.showerror("Seed builder", "The update stopped: %s\n\nThis version is left as it was." % error)
                    else:
                        busy(False, "Updated.")
                        messagebox.showinfo("Seed builder", (
                            "The new version is in:\n%s\n\nUse the files in that folder from now on: its seed builder opens "
                            "now. Your profile, its seed and its saves are as they were. This folder (%s) can be deleted.")
                            % (folder, longshot_play.ROOT))
                        # (the new folder's own Python, where this one's is in this folder)
                        python = os.path.join(folder, os.path.relpath(sys.executable, longshot_play.ROOT))
                        subprocess.Popen([python, "-I", "-X", "utf8",
                                          os.path.join(folder, "tools", "seed_builder.py")], cwd=folder)
                        root.destroy()
                        return
        except queue.Empty:
            pass
        root.after(100, pump)

    def load():
        # (the seed builder's own values, kept in the profile's seed maker folder: longshot_seed.settings_home. The
        # first time, the ones Longshot kept for the old menu pages are taken over, and those pages taken out)
        try:
            kept = longshot_seed.settings_home(paths.profile, paths.longshot, paths.mods or os.path.dirname(settings_dir),
                                               retire=not longshot_seed.game_running())
        except (OSError, ValueError) as e:
            lines.put(("line", "The settings kept for this profile could not be read (%s): the defaults are shown." % e))
            kept = {"settings": {}, "start": {}}
        got = {}
        for decls, key in ((settings, "settings"), (starts, "start")):
            before[key] = current(decls, longshot_seed.rows(kept[key]))
            got.update(before[key])
        lines.put(("loaded", got))

    def go(play):
        typed = seed_var.get().strip()
        if not seed_number_ok(typed):
            messagebox.showwarning("Seed builder", "The seed's number is 0 to 2147483647, or empty for a new one each time.")
            return
        if values.get("rando_chests") is not None and values["rando_chests"].get() == 0:
            messagebox.showwarning("Seed builder", "Chests is Off: the seed maker shuffles nothing. Pick Chests first (What's shuffled).")
            return
        if longshot_seed.game_running():
            messagebox.showwarning("Seed builder", "Longshot's game is running: close it first.")
            return
        missing = longshot_seed.licences_missing(paths.profile) if play else []
        if missing:   # (the game's build would stop: only Longshot's launcher asks for a licence)
            messagebox.showwarning("Seed builder", longshot_seed.licence_words(missing, profile_name(paths.profile)))
            return
        busy(True, "Making the seed (a minute or two; the first one a few minutes more)..." if not play else "Getting ready to play...")
        want = {"settings": now(settings), "start": now(starts)}
        threading.Thread(target=work, args=(play, want), daemon=True).start()

    def copy_code():
        # (the seed made last, with the settings it was made with: the ones kept for the profile, not the ones changed
        # since in the window)
        seed = seed_made(paths.profile)
        if seed is None:
            messagebox.showinfo("Seed builder", "No seed is made in this profile yet: make one first, then copy its code.")
            return
        kept = longshot_seed.settings_home(paths.profile, paths.longshot, paths.mods or os.path.dirname(settings_dir), retire=False)
        code = make_code(seed, current(settings, longshot_seed.rows(kept["settings"])),
                         current(starts, longshot_seed.rows(kept["start"])), release_now, current(settings, []))
        root.clipboard_clear()
        root.clipboard_append(code)
        say("The seed's code is copied (seed %d with its settings): paste it to a friend. Their Paste seed code makes the same "
            "seed with the same version of Willow Woods for Longshot." % seed)

    def paste_code():
        try:
            text = root.clipboard_get()
        except tk.TclError:
            text = ""
        try:
            got = read_code(text)
        except ValueError as e:
            messagebox.showinfo("Seed builder", "The clipboard has no seed code: %s." % e)
            return
        start_ids = {x["id"] for x in starts}
        unknown = [k for k in list(got["settings"]) + list(got["start"]) if k not in values]
        given = dict(current(settings, []))   # (a setting the code leaves out is at its default)
        given.update(got["settings"])
        given.pop("rando_seed", None)
        for key in values:
            if key in given:
                values[key].set(given[key])
            elif key in start_ids:
                values[key].set(bool(got["start"].get(key)))
        seed_var.set(str(got["seed"]))
        chests_changed()
        say("Seed code pasted: seed %d and its settings. Press Make a new seed (or Play) to make it." % got["seed"])
        if got["release"] != release_now:
            say("It was made with %s, this is %s: the same code may place the items differently."
                % (got["release"] or "a test build", release_now or "a test build"))
        if unknown:
            say("Settings this version does not have were left out: %s." % ", ".join(sorted(unknown)))

    def open_spoiler():
        path = spoiler_path(paths.profile)
        if not path:
            messagebox.showinfo("Seed builder", "No seed is made in this profile yet, so there is no spoiler.")
            return
        if messagebox.askyesno("Seed builder", "The spoiler says where every item of this seed is. Open it?"):
            os.startfile(path)

    code_b.configure(command=copy_code)
    paste_b.configure(command=paste_code)
    spoiler_b.configure(command=open_spoiler)

    def work(play, want):
        try:
            # (the values kept as the seed builder's own, in the profile's seed maker folder; longshot_seed.py reads
            # them there, and copies the mods in)
            longshot_seed.save_picked(paths.profile, want)
            for key in want:
                before[key] = dict(want[key])
            # (-u: each line shown as it is said, not minutes later: the first run's long wait had an empty log)
            cmd = [sys.executable, "-I", "-u", "-X", "utf8", os.path.join(HERE, "longshot_seed.py")] + paths.seed_args(play)
            ran = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8",
                                   errors="replace", **no_window())
            for line in ran.stdout:
                lines.put(("line", line))
            lines.put(("done", (ran.wait(), play)))
        except Exception as e:   # (shown in the window: a player has no console to read)
            lines.put(("line", "%s: %s" % (type(e).__name__, e)))
            lines.put(("done", (1, False)))

    def look(asked):
        # (a thread: GitHub's release list read, the newest one to offer put on the queue)
        try:
            lines.put(("update", (update_check.newest(update_check.fetch_releases(), release_now), asked, None)))
        except Exception as e:   # (no network, GitHub refusing: said only when the player asked)
            lines.put(("update", (None, asked, "%s: %s" % (type(e).__name__, e))))

    def check_updates():
        if offered.get("release"):
            offer_update()
            return
        status.set("Looking for a newer version...")
        threading.Thread(target=look, args=(True,), daemon=True).start()

    def offer_update():
        found = offered["release"]
        asset = update_check.package_asset(found)
        target = os.path.join(os.path.dirname(longshot_play.ROOT), "%s-%s" % (update_check.TOP, found["tag_name"]))
        if not messagebox.askyesno("Seed builder", (
                "Update to %s?\n\nIt is downloaded from the release page (%.0f MB) and unpacked beside this folder, as\n%s\n\n"
                "Your profile, its seed and its saves are not changed, and the profile picked goes with it. The next Play "
                "puts the new version's mods in the profile; your seed stays until you make a new one.\n\nWhat changed: %s")
                % (found["tag_name"], (asset.get("size") or 0) / 1e6, target, found.get("html_url") or update_check.PAGE)):
            return
        busy(True, "Downloading %s..." % found["tag_name"])

        def fetch():
            try:
                lines.put(("updated", (update_check.update(longshot_play.ROOT, found), None)))
            except Exception as e:
                lines.put(("updated", (None, "%s: %s" % (type(e).__name__, e))))
        threading.Thread(target=fetch, daemon=True).start()

    upd_b.configure(command=check_updates)
    if release_now:   # (looked for once as the window opens; a newer one renames the button)
        threading.Thread(target=look, args=(False,), daemon=True).start()
    make_b.configure(command=lambda: go(False))
    play_b.configure(command=lambda: go(True))
    busy(True, "Reading the settings...")
    threading.Thread(target=load, daemon=True).start()
    root.after(100, pump)
    root.mainloop()


def profile_name(folder):
    """a profile's name as Longshot's launcher shows it (its profile.json), else its folder's"""
    try:
        with open(os.path.join(folder, "profile.json"), encoding="utf-8") as f:
            return str(json.load(f).get("name") or os.path.basename(folder.rstrip("\\/")))
    except (OSError, ValueError):
        return os.path.basename(folder.rstrip("\\/"))


def pick_profile(root, found):
    """ask_profile, and a profile with saves of its own that Willow Woods was never added to asked about again (No, the
    default: the list again)"""
    from tkinter import messagebox
    import longshot_play
    while True:
        picked = ask_profile(root, found)
        if not picked or not longshot_play.saves_at_risk(picked):
            return picked
        if messagebox.askyesno("Seed builder", (longshot_play.SAVES_WARNING % profile_name(picked)) + "\n\nUse it anyway?",
                               icon="warning", default="no"):
            return picked


def ask_profile(root, found):
    """the Longshot profile to add Willow Woods to, picked from a list (the first time, in the package)"""
    import tkinter as tk
    from tkinter import ttk
    win = tk.Toplevel(root)
    win.title("Pick a Longshot profile")
    win.transient(root)
    looks = getattr(root, "looks", None)
    if looks:
        looks.add(win, "top")
    ttk.Label(win, padding=10, wraplength=460, justify="left",
              text="Willow Woods is added to one Longshot profile: its mods, its seed and its settings. Use a profile of its "
                   "own (in Longshot's launcher: a new profile, or a copy of yours): saves of other games do not fit a "
                   "randomizer seed.").pack(fill="x")
    found = list(found)
    box = tk.Listbox(win, height=min(12, max(3, len(found))), width=70)
    for name, folder in found:
        box.insert("end", "%s   (%s)" % (name, folder))
    box.pack(fill="both", expand=True, padx=10)
    if looks:
        looks.add(box, "list")
    ttk.Label(win, padding=(10, 6, 10, 0), wraplength=460, justify="left",
              text=("A portable Longshot, or a profile not listed: press Browse... and pick its folder (the portable "
                    "Longshot's folder, or the profile's own)." if found else
                    "No profile was found in the installed Longshot. A portable Longshot: press Browse... and pick its "
                    "folder. Else start Longshot once and make a profile for Willow Woods in its launcher.")).pack(fill="x")
    picked = {}

    def ok():
        if box.curselection():
            picked["folder"] = found[box.curselection()[0]][1]
        win.destroy()

    def browse():
        """a folder the player picks: a profile's own, or one with Longshot's profiles under it (a portable Longshot's),
        its profiles added to the list (one alone: chosen)"""
        import longshot_play
        from tkinter import filedialog, messagebox
        folder = filedialog.askdirectory(parent=win, title="A Longshot folder (a portable one's) or a profile's folder")
        if not folder:
            return
        more = [p for p in longshot_play.profiles_in(folder)
                if not any(os.path.normcase(p[1]) == os.path.normcase(f) for _n, f in found)]
        known = [f for _n, f in found if os.path.normcase(f).startswith(os.path.normcase(os.path.normpath(folder)))]
        if not more and not known:
            messagebox.showerror("Pick a Longshot profile", "No Longshot profile was found in %s. Pick the portable "
                                 "Longshot's folder (the one its launcher is in), or a profile's own folder." % folder, parent=win)
            return
        for p in more:
            found.append(p)
            box.insert("end", "%s   (%s)" % p)
        box.configure(height=min(12, max(3, len(found))))
        win.geometry("")   # (its own size again, the longer list's: title_bar had set one, 2026-12-07: the buttons cut off)
        first = next(i for i, (_n, f) in enumerate(found) if (more and f == more[0][1]) or (not more and f in known))
        box.selection_clear(0, "end")
        box.selection_set(first)
        box.see(first)
        if len(more) + len(known) == 1:
            ok()
    box.bind("<Double-Button-1>", lambda _e: ok())
    buttons = ttk.Frame(win)
    buttons.pack(pady=10)
    ttk.Button(buttons, text="Use this profile", command=ok).pack(side="left", padx=4)
    ttk.Button(buttons, text="Browse...", command=browse).pack(side="left", padx=4)
    if looks:   # (last: it sets the window's size, 2026-12-07: called before the buttons, they were cut off)
        looks.title_bar(win)
    root.update_idletasks()   # (over the seed builder's window, not in the screen's corner: 2026-12-07)
    win.geometry("+%d+%d" % (max(0, root.winfo_rootx() + 40), max(0, root.winfo_rooty() + 60)))
    win.grab_set()
    root.wait_window(win)
    return picked.get("folder")


def sharp_on_high_dpi():
    """Windows: the window drawn at the screen's own scale (Tk then sizes its fonts by it), not small and blurred on a
    high-resolution screen (2026-12-07: tiny text on the owner's 1440p screen)"""
    if os.name != "nt":
        return
    try:
        import ctypes
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except (OSError, AttributeError):
        pass


def hide_console():
    """the console window the package's .bat opens, hidden: the window is the builder (Windows)"""
    if os.name != "nt":
        return
    try:
        import ctypes
        w = ctypes.windll.kernel32.GetConsoleWindow()
        if w:
            ctypes.windll.user32.ShowWindow(w, 0)
    except (OSError, AttributeError):
        pass


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--profile", help="the Longshot profile's folder (left out: the package's choice, asked the first time)")
    p.add_argument("--longshot", help="Longshot.exe (left out: the newest on this PC)")
    p.add_argument("--rando", help="the folder rando_seed.py is in")
    p.add_argument("--mods", help="the Willow Woods mods to copy into the profile")
    p.add_argument("--romfs", help="the game's RomFS, extracted")
    p.add_argument("--console", action="store_true", help="keep the console window (to read errors)")
    a = p.parse_args(argv)
    try:
        import tkinter  # noqa: F401
    except ImportError:
        raise SystemExit("This Python has no tkinter, the window toolkit the seed builder needs. On Linux: install your "
                         "system's python3-tk (or tkinter) package. The Play and Make a new seed files work without it.")
    if not a.console:
        hide_console()
    try:
        paths = Paths(a)
        while True:   # (made again after Change... picked another profile)
            paths.again = False
            run_window(paths)
            if not paths.again:
                break
    except Exception as e:   # (the console is hidden: what went wrong said in a box, not lost)
        import traceback
        said = traceback.format_exc()[-1500:]
        try:
            import tkinter as tk
            from tkinter import messagebox
            box = tk.Tk()
            box.withdraw()
            messagebox.showerror("Seed builder", "The seed builder stopped: %s\n\n%s" % (e, said))
            box.destroy()
        except Exception:
            pass
        raise


if __name__ == "__main__":
    main()
