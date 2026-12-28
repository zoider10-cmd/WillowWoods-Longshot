"""Stage E: quality-of-life fixes that move no item, for make_fixes.py (kept apart from it: make_fixes.py is shared).

Each is Python's own fix function (tools/rando/rando_seed.py at ef7532a2, its main()'s line numbers below) run on the
game's file, as make_fixes.py's are, and each follows its setting as the cut has it (mod/src/fixed.ts). `entries()`
says where each goes in make_fixes' list (after which of its fixes: Python's order where two touch one file).

- malon_egg (every seed, 15468): Malon's schedule with the egg talk's condition last (malon_egg_schedule); a loose file.
- epona_song (rando_epona_song 1, 15366): Epona's Song's flow sends an adult with no horse, where he may ride, to an
  event of ours that gives him Epona (epona_song_flows), but not on Ingo's paid ride or in his race (epona_song, bug 798). Three
  parts: the song's flow, an asset patch; the event's own flow, WillowEponaOwn, a file the game does not have (an asset
  patch needs the game's file): served whole from the mod's romfs, made here; its rows in the two event tables (epona_event_rows), typed rows patches (`add` from Pierre's
  row, `set` of the ocarina event's child events): the tables' BYML is written anew, so an asset patch would be most of
  the table.
  Needs `--whole-files` (a file made from the game's own flow: for this PC's tests only, never shippable; shipping it
  needs Longshot to make a flow file whole from a declaration): without, epona_song is left out.
- adult_ruto (every seed, 16158): the adult's animation graph names the bomb's clips for Ruto's (adult_ruto_graph).
- soil_bottle (rando_soil_bottle 1, 16111): the ten bean-soil Gold Skulltulas there once Link has had a bottle, not
  the soil's bugs (soil_by_bottle: their Presence's FlagName IsGet.Item_Bottle, typed placement patches). The rules ask
  what they asked (a bottle).
- skulltulas_day (rando_skulltulas_day 1, 16361): the night-only Gold Skulltulas out by day: their map files'
  Enemy_Skulltula_Gold_Nocturnal false (skulltulas_by_day: typed placement patches, as make_fixes writes map files),
  their AI (skulltula_ai_day, in their pack) and their map groups' logic (night_skulltula_logic_day) never told it is
  day. Moves no item (the rules never asked for the night); with Skulltulas cut off, their tokens still count for the
  Skulltula House's gifts.

The event tables' typed rows are written here for make_fixes' fixes too (bowling_out's row of the analyzed table): a
row that gains a field (a rows `set` adds none) is put back whole, `remove` then `add` from the row Python copies from.

Made from the game on this PC: never committed (C1 is open), as all of make_fixes' output.
"""
import collections
import copy
import os
import struct

# the files these fixes make that the game does not have: served whole from the mod's romfs (compressed as Python
# writes them), never an asset patch
NEW_FILES = set()
# the tables these fixes change by typed rows patches (their asset patches would be most of the file)
TYPED_TABLES = set()   # (entries() fills it: both event tables)
# a new row's row to copy, as Python copies it (epona_event_rows: Pierre's); else the old row most like it
LIKE = {}


# Bug 798. Sung in the paddock during Ingo's paid ride, the song gave Epona and ended the quest Get_Epona. The ranch's
# logic takes the race's group (Ingo on his horse, the goal) away once that quest is done, so the race he then offers
# began without him and never ended, saving and leaving shut off. The game's own flow asks for the ride by this formula:
# the step of the quest MiniGame_GambleRace is HorseRidingPlaying. Ingo's payment sets it; his "enough", the evening at
# the ranch and the race's end set it back. While it is set his talk offers the way out, so it can't stay for good.
# In the race itself that step is another one: there the race's own flag is asked, the one the ranch's logic makes Ingo's
# horse by. It is set before the race and put out at its end, won or lost, and no save keeps it. (Whether Link can play
# the ocarina in the race stands in no file.)
PAID_RIDE, RACE = "LonLonRanch_PlayingHorseRiding", "LonLonRanch_PlayingGambleRace"


def epona_song(R, raw):
    """(Epona's Song's flow, the new event's): epona_song_flows', and two questions before our steps for an adult without
    a horse: on Ingo's paid ride and in his race the song goes the game's own way, else ours as before. `raw`: the game's
    flow of the song. ValueError: not the flow known"""
    import io
    song, own = R.epona_song_flows(raw)
    evfl = R.evfl_module()
    flow = evfl.EventFlow()
    flow.read(song)
    events = {e.name: e for e in flow.flowchart.events}
    asks = [e for e in events.values() if isinstance(e.data, evfl.SwitchEvent) and e.data.params
            and e.data.params.data.get("GameDataName") == PAID_RIDE]
    ours = events["WillowEpona0"]
    horse = [e for e in events.values() if isinstance(e.data, evfl.SwitchEvent) and any(c.v is ours for c in e.data.cases.values())]
    flags = [e for e in events.values() if isinstance(e.data, evfl.SwitchEvent) and e.data.actor_query.v.v == "EventQueryIsGameDataBool"]
    if len(asks) != 1 or not flags or len(horse) != 1 or horse[0].data.cases[1].v is not ours or {"WillowEpona3", "WillowEpona4"} & set(events):
        raise ValueError("the song's questions of Ingo's paid ride and of a flag, or our own first step, are not the one known")

    def ask(name, like, about, no):
        e = evfl.Event()
        e.name, e.data = name, evfl.SwitchEvent()
        e.data.actor.v, e.data.actor_query.v = like.actor.v, like.actor_query.v
        e.data.params = evfl.Container()
        e.data.params.data.update(like.params.data, GameDataName=about)
        for value, to in ((0, ours.data.cases[1].v), (1, no)):   # (0: yes, the game's own way, where ours leads who can't ride)
            e.data.cases[value] = evfl.util.RequiredIndex()
            e.data.cases[value].v = to
        flow.flowchart.events.append(e)
        return e

    horse[0].data.cases[1].v = ask("WillowEpona3", asks[0].data, PAID_RIDE, ask("WillowEpona4", flags[0].data, RACE, ours))
    out = io.BytesIO()
    flow.write(out)
    return out.getvalue(), own


def short_talk(R, data):
    """Retain choices, subflows and both ends of the live practice patches."""
    steps, starts, _ = R.scene_steps(data)
    passed = set()
    anchors = set()
    for i, step in enumerate(steps):
        if ((step["kind"] == 4 and (step["what"], step["entry"]) in R.SCENE_LESSON)
                or step["what"] == "EventPlayerPlayOcarinaFree"):
            anchors.add(i)
            anchors.add(struct.unpack_from("<H", data, step["next"])[0])
        elif (step["kind"] == 0 and (step["what"], step.get("life")) == R.SCENE_MUSIC):
            passed.add(i)
        elif (step["kind"] == 0 and step["what"] in R.SCENE_SHOWS
              and not step["choices"] and step.get("as") not in R.SCENE_MOVES):
            passed.add(i)
    return R.lead_past(data, steps, starts, passed - anchors, {})


# Bugs 1233 and 1186. The step that puts Link in his place for a scene is kept, its cameras are passed over: the picture
# stayed on whatever was looked at before (the Ice Cavern's chest, the light over the medallion's floor) while the gift was
# told. So a scene keeps its one camera step on Link right before the words, {flow: {step: {value: (the game's, ours)}}}, as
# a still picture that nothing waits for:
# - Sheik's Serenade: the game's own cut to Link's face (MoveTime 0), as it is;
# - the Shadow Medallion: a film of 578 frames, waited for, that starts in the empty light and stands still on Link from frame 300
#   to its end. One of those frames, looped and NOT waited for (waited for, a loop would hold the scene for good): the way
#   the game itself holds a film still beside a talk, as in Dm_HrlField_0010's step 16.
HELD = {"OverwriteStartFrame": (-1.0, 500.0), "OverwriteEndFrame": (-1.0, 501.0), "IsLoop": (False, True), "IsWaitEnd": (True, False)}
# - Darunia's Spiritual Stone (bug 1243): a film of 826 frames, waited for, whose first frame has young Link whole in the middle.
#   That frame held, in the same way (its last ones aim where a movement we pass over would put him).
HELD_FIRST = {**HELD, "OverwriteStartFrame": (-1.0, 0.0), "OverwriteEndFrame": (-1.0, 1.0)}
GIFT_VIEWS = {
    "Dm_MelodyGet_Water": {122: {}},
    "Dm_Awake_Shadow_Get": {4: HELD},
    # (the same step in the same place, found in the files: the other four medallions' film, the Nocturne's own cut, and the
    #  Sun's Song's slow move onto Link, a child's and an adult's, which is a cut here)
    "Dm_Awake_Fire_Get": {5: HELD},
    "Dm_Awake_Forest_Get": {3: HELD},
    "Dm_Awake_Spirit_Get": {4: HELD},
    "Dm_Awake_Water_Get": {3: HELD},
    "Dm_MelodyGet_Shadow": {223: {}},
    "Dm_MelodyGet_Sun_03": {25: {"MoveTime": (150, 0)}, 24: {"MoveTime": (120, 0)}},
    "Dm_DeathMtTrail_0025": {120: HELD_FIRST},
    # (bug 1279, the Kokiri Emerald: only sky was left. Its last film, of the same 826 frames' length, begins with Link in the
    #  middle, low, the stone's place above him)
    "Dm_Kokiri_0130": {81: HELD_FIRST},
}
CUT_TOLD = "EventNorifyCutChangeForGraphics"   # (the game's own spelling)
VIEW_STEPS = ("EventMoveToTargetPosCamera", "EventMoveCameraAnimationInstructionsForFlowchart")


def with_view(R, data, short, step, values, emerald=False):
    """`short` (the scene `data` shortened) with the camera step `step` back in its own fork, first, and `values` written
    over its own. In the game's scene its branch may tell the graphics of the cut first (CUT_TOLD): passed over, as every such
    step of a shortened scene. ValueError: not a camera step that ends its branch of one fork, or not the values known"""
    u16, u64 = (lambda at: struct.unpack_from("<H", data, at)[0]), (lambda at: struct.unpack_from("<Q", data, at)[0])
    steps, _, _ = R.scene_steps(data)
    led = [i for i, s in enumerate(steps) if "next" in s and u16(s["next"]) == step]
    head = led[0] if len(led) == 1 and steps[led[0]]["what"] == CUT_TOLD else step
    forks = [s for s in steps if head in [u16(p) for p in s.get("forks", [])]]
    if steps[step]["what"] not in VIEW_STEPS or u16(steps[step]["next"]) != 0xFFFF or len(forks) != 1:
        raise ValueError("step %d is not a camera step that ends its branch of one fork" % step)
    fork, out = forks[0], bytearray(short)
    count = struct.unpack_from("<H", short, fork["at"] + 0x0a)[0]
    left = [struct.unpack_from("<H", short, p)[0] for p in fork["forks"][:count]]
    # The held frame of the forest gift also needs the Emerald's own non-waiting pose.
    # Its earlier two poses wait until the film catches up. Leave them out.
    if emerald:
        pose = 80
        if (step != 81 or pose not in (u16(p) for p in fork["forks"]) or pose in left
                or steps[pose].get("as") != ("Item_Stone_Forest", "C08")
                or u16(steps[pose]["next"]) != 0xFFFF):
            raise ValueError("unexpected Emerald pose at the gift")
        left.insert(0, pose)
    if step in left or head in left or len(left) >= len(fork["forks"]):
        raise ValueError("step %d's fork has no place for it" % step)
    for place, to in zip(fork["forks"], [step, *left]):
        struct.pack_into("<H", out, place, to)
    struct.pack_into("<H", out, fork["at"] + 0x0a, len(left) + 1)
    text = lambda at: bytes(data[at + 2:at + 2 + u16(at)]).decode("utf-8")
    params = u64(steps[step]["at"] + 0x10)
    keys, names = u64(params + 8), u16(params + 2)
    if any(i != step and s["kind"] in (0, 1) and u64(s["at"] + 0x10) == params for i, s in enumerate(steps)):
        raise ValueError("step %d shares its values with another" % step)
    items = {text(u64(keys + 16 * (k + 1) + 16)): u64(params + 0x10 + 8 * k) for k in range(names)}
    for name, (old, new) in values.items():   # (the kinds of a value: 2 a whole number, 3 true or false, 4 a float)
        kind, form = {int: (2, "<i"), bool: (3, "<I"), float: (4, "<f")}[type(new)]
        if kind == 3:
            old, new = (0x80000001 if v else 0 for v in (old, new))
        at = items.get(name)
        if at is None or data[at] != kind or u16(at + 2) != 1 or struct.unpack_from(form, data, at + 0x10)[0] != old:
            raise ValueError("step %d's %s is not the one known" % (step, name))
        struct.pack_into(form, out, at + 0x10, new)
    return bytes(out)


def quiet_scenes(R):
    """Only audited flowcharts. The bridge handover already has its own patch."""
    names = """
        Awake_Fire_Get Awake_Forest_Get Awake_Shadow_Get Awake_Spirit_Get Awake_Water_Get
        DeathMtTrail_0025 DeathMtTrail_0050 DesertColossus_0025 FireTemple_0010 FireTemple_0020
        Gerudo_0010 Gerudo_0020 Gerudo_0025 Goron_0028 Goron_0030 Graveyard_0010
        HrlCastle_0000 HrlCastle_0020 HrlCastle_0035 HrlCastle_0050
        HrlField_0010 HrlField_0020 HrlField_0030 HrlField_0040 HrlField_0050 HrlField_0080
        InsideGanonCastle_0005 InsideGanonCastle_0090 InsideJabu_Jabu_0020 InsideJabu_Jabu_0030
        InsideJabu_Jabu_0050 Kakariko_0010 Kakariko_0060 Kokiri_0060 Kokiri_0075 Kokiri_0080
        Kokiri_0130 Kokiri_0145 Kokiri_0162 LonLon_0040 LostWood_0000 LostWood_0010
        LostWood_0015 LostWood_0025 MelodyGet_Sun_03 SageRoom_0005 TimeTemple_0055
        TimeTemple_0130 WaterTemple_0015 Zora_0010 ZoraFountain_0030 ZoraRiver_0000 ZoraRiver_0005
    """.split()
    lessons = {"Dm_MelodyGet_" + n for n in
               "Epona Fire Forest Saria Shadow Shine Spilit Storm Sun Time Water Zelda".split()}
    called = {
        "AllSage": ("MeetSheik_And_Gone", "MelodyOfShine", "MelodyOfSpirit_01", "MelodyOfSpirit_02"),
        "Npc_Hylia_009_Adult": ("After_GetStormSong",),
        **R.SCENE_STOPS,
    }
    paths = {f"{R.SCENE_FLOWS}/{n}.bfevfl.zs": n for n in
             [*("Dm_" + n for n in names), *sorted(lessons), *called]}

    # The event table selects the versioned file for these seven scenes.
    twins = {"Dm_Awake_" + sage + "_Get" for sage in ("Fire", "Forest", "Shadow", "Spirit", "Water")}
    twins.update(("Dm_HrlCastle_0020", "Dm_InsideJabu_Jabu_0030"))
    for name in sorted(twins):
        paths[f"{R.SCENE_FLOWS}/{name}.110.bfevfl.zs"] = name

    def change(files):
        changed = {}
        for path, name in paths.items():
            data = files[path]
            if ".110." in path and data != files[path.replace(".110.", ".")]:
                raise ValueError(f"{name}: unexpected versioned scene")
            if int.from_bytes(data[32:34], "little") != 1:
                raise ValueError(f"{name}: expected a flowchart")
            _, _, used = R.scene_steps(data)
            if name in called:
                after, _ = R.quiet_scene(data, called[name])
            elif name in R.SCENE_KEEP or any(k in w for k in R.SCENE_KEEP_IF for w in used | {name}):
                raise ValueError(f"{name}: interactive scene")
            elif name in lessons or name == "Dm_HrlCastle_0050":
                # The original choice-folding pass loses seven local calls in the castle scene.
                after = short_talk(R, data)
            else:
                after, _ = R.quiet_scene(data, silent=name in R.SCENE_SILENT)
            if after is None:
                raise ValueError(f"{name}: expected presentation steps")
            for step, values in GIFT_VIEWS.get(name, {}).items():
                after = with_view(R, data, after, step, values, emerald=name == "Dm_Kokiri_0130")
            changed[path] = after
        return changed

    return "quiet_scenes", list(paths), change


def entries(R, cut, maps=(), whole=False):
    """[(after: the make_fixes fix it follows, (name, [romfs paths], fn(files) -> {path: new bytes}))]; `maps`: the
    world's map files (test/local/world.json, this PC's reference world), where the night-only Gold Skulltulas are looked for; `whole`: files the game
    lacks made too (epona_song's flow)"""
    global NEW_FILES, TYPED_TABLES
    import bridge_view
    import door_story
    import quest_steps
    out = [("zora_heal", door_story.entry(R)), ("zora_heal", quest_steps.entry(R))]
    if cut.get("rando_skip_cutscenes"):
        out.append(("door_story", quiet_scenes(R)))
        out.append(("door_story", bridge_view.entry(R)))
    TYPED_TABLES = {plain(t) for t in R.EVENT_TABLES}
    LIKE[R.BOWLING_OUT_EVENT] = R.BOWLING_WIN_EVENT   # (bowling_out_rows: the out row given the winner's lists)
    if cut.get("rando_epona_song") and whole:
        NEW_FILES = {R.EPONA_OWN_FLOW}
        LIKE[R.EPONA_OWN] = R.EPONA_TEMPLATE

        def epona(fs):   # (15366: the song's flow and the new event's, then each table's row)
            song, own = epona_song(R, fs[R.EPONA_SONG_FLOW])
            got = {R.EPONA_SONG_FLOW: song, R.EPONA_OWN_FLOW: own}
            for rel, analyzed in zip(R.EVENT_TABLES, (False, True)):
                got[rel] = R.epona_event_rows(fs[rel], analyzed)
            return got
        out.append(("fountains", ("epona_song", [R.EPONA_SONG_FLOW] + list(R.EVENT_TABLES), epona)))
    out.append(("fountains", ("malon_egg", [R.MALON_SCHEDULE], lambda fs: {R.MALON_SCHEDULE: R.malon_egg_schedule(fs[R.MALON_SCHEDULE])})))
    if cut.get("rando_soil_bottle"):
        def soil(fs):   # (16111: each bean-soil Gold Skulltula there for a bottle got, not the soil's bugs)
            got, count = {}, 0
            for rel in R.SOIL_FILES:
                got[rel], k = R.soil_by_bottle(fs[rel])
                count += k
            if count != R.SOIL_COUNT:
                raise ValueError("%d bean-soil Gold Skulltulas found, not %d" % (count, R.SOIL_COUNT))
            return got
        out.append(("water_gate", ("soil_bottle", list(R.SOIL_FILES), soil)))
    out.append(("lake_tree", ("adult_ruto", [R.ADULT_RUTO_FILE], lambda fs: {R.ADULT_RUTO_FILE: R.adult_ruto_graph(fs[R.ADULT_RUTO_FILE])})))
    if cut.get("rando_skulltulas_day"):
        statics = sorted(m for m in maps if m.startswith("Banc/") and "_Static." in m)

        def by_day(fs):   # (16361: the map files' NOCTURNAL made false, on what the fixes before made; the AI; the logic)
            got, count = {}, 0
            for rel in statics:
                new, k = R.skulltulas_by_day(fs[rel])
                if new is not None:
                    got[rel], count = new, count + k
            if not count:
                raise ValueError("no night-only Gold Skulltula found in the world's map files")
            parts = R.sarc_read(fs[R.SKULLTULA_PACK])
            parts[R.SKULLTULA_AI] = R.skulltula_ai_day(parts[R.SKULLTULA_AI])
            got[R.SKULLTULA_PACK] = R.sarc_write(parts)
            got[R.NIGHT_SKULLTULA_LOGIC] = R.night_skulltula_logic_day(fs[R.NIGHT_SKULLTULA_LOGIC])
            return got
        out.append(("bomb_lift", ("skulltulas_day", statics + [R.SKULLTULA_PACK, R.NIGHT_SKULLTULA_LOGIC], by_day)))
    return out


def merge(todo, extra):
    """make_fixes' list with each of `extra` put after its anchor (in extra's order after the same anchor)"""
    out = list(todo)
    for after, entry in extra:
        names = [e[0] for e in out]
        if after not in names:
            raise SystemExit("qol_fixes: %s goes after %s, which make_fixes no longer has" % (entry[0], after))
        at = names.index(after) + 1
        while at < len(out) and getattr(out[at], "_qol", None):
            at += 1
        e = _Entry(entry)
        out.insert(at, e)
    return [tuple(e) for e in out]


class _Entry(tuple):
    _qol = True


def plain(rel):
    return rel[:-3] if rel.lower().endswith(".zs") else rel


# ---- typed rows of a table (`add` copied from a row, `set` a path of a row), checked against Python's table ----

SCALAR = {0xD0: "<I", 0xD1: "<i", 0xD2: "<f", 0xD3: "<I", 0xD4: "<q", 0xD5: "<Q", 0xD6: "<d"}


def json_of(v):
    """a BYML value as plain JSON (a typed patch's value)"""
    if v[0] == "array":
        return [json_of(x) for x in v[1]]
    if v[0] == "dict":
        return collections.OrderedDict((k, json_of(x)) for k, x in v[1].items())
    if v[0] == "string":
        return v[1]
    fmt = SCALAR.get(v[0])
    if fmt is None:
        raise ValueError("a value of BYML type %r: not written here" % (v[0],))
    x = struct.unpack(fmt, v[1])[0]
    return x != 0 if v[0] == 0xD0 else x


def rows_of(R, data):
    tree, _ = R.byml_parse(data)
    if tree is None or tree[0] != "array":
        raise ValueError("not a table of rows")
    return collections.OrderedDict((r[1]["__RowId"][1], r) for r in tree[1] if r[0] == "dict" and "__RowId" in r[1])


def row_ops(R, was, now):
    """rows ops turning the table `was` into `now`: a new row added as a copy of the old row most like it (`from`) with
    the fields that differ `set`; a changed row's fields `set` whole. A row or field taken out is refused."""
    a, b = rows_of(R, was), rows_of(R, now)
    if set(a) - set(b):
        raise ValueError("rows taken out: not written here")
    ops = []
    for key in b:
        if key in a and set(b[key][1]) - set(a[key][1]):   # (a field added: a rows set adds none; the row put back whole)
            new = b[key][1]
            like = [k for k in ([LIKE[key]] if LIKE.get(key) in a else []) + sorted(a) if k != key and not set(a[k][1]) - set(new)]
            if not like:
                raise ValueError("%s gains a field, and no row to copy it from has no field it lacks" % key)
            base = a[like[0]][1]
            ops.append({"op": "remove", "key": key})
            ops.append({"op": "add", "key": key, "from": like[0],
                        "set": collections.OrderedDict((f, json_of(v)) for f, v in new.items() if f != "__RowId" and base.get(f) != v)})
            continue
        if key in a:
            for field, v in b[key][1].items():
                if a[key][1].get(field) != v:
                    ops.append({"op": "set", "key": key, "path": field, "value": json_of(v)})
            if set(a[key][1]) - set(b[key][1]):
                raise ValueError("%s: a field taken out: not written here" % key)
            continue
        new = b[key][1]
        best = LIKE[key] if LIKE.get(key) in a else min(a, key=lambda k: (sum(1 for f in set(a[k][1]) | set(new) if f != "__RowId" and a[k][1].get(f) != new.get(f)), k))
        base = a[best][1]
        if set(base) - set(new):
            raise ValueError("%s: copied from %s, which has fields the new row lacks" % (key, best))
        ops.append({"op": "add", "key": key, "from": best,
                    "set": collections.OrderedDict((f, json_of(v)) for f, v in new.items() if f != "__RowId" and base.get(f) != v)})
    return ops


def apply_rows(R, was, ops):
    """the ops applied to the table `was` as Longshot's docs say (add: a copy of `from` with `set` set or added, at its
    sorted place; set: a path of a row, the value's own BYML type where the row has it): the rows, as byml_parse's tree"""
    rows = rows_of(R, was)

    def infer(value):   # (Longshot's apply.rs `infer` and `convert`: a new value's type from its JSON alone)
        if isinstance(value, list):
            return ("array", [infer(x) for x in value])
        if isinstance(value, dict):
            return ("dict", collections.OrderedDict((k, infer(x)) for k, x in value.items()))
        if isinstance(value, str):
            return ("string", value)
        if isinstance(value, bool):
            return (0xD0, struct.pack("<I", int(value)))
        if isinstance(value, int):
            if -0x80000000 <= value <= 0x7FFFFFFF:
                return (0xD1, struct.pack("<i", value))
            return (0xD4, struct.pack("<q", value)) if -(1 << 63) <= value < (1 << 63) else (0xD5, struct.pack("<Q", value))
        if isinstance(value, float):   # (json writes a float's whole number as 1.0: a fraction, a float)
            return (0xD2, struct.pack("<f", value))
        raise ValueError("a rows value %r: not written here" % (value,))

    def typed(old, value):   # (apply.rs apply_at: a scalar set over a scalar keeps its type; else the type inferred)
        if old is None or old[0] in ("array", "dict") or isinstance(value, (list, dict)):
            return infer(value)
        if isinstance(value, str) or old[0] == "string":
            if not (isinstance(value, str) and old[0] == "string"):
                raise ValueError("a string over a number, or a number over a string: Longshot refuses it")
            return ("string", value)
        if old[0] not in SCALAR:
            raise ValueError("a number or truth value over a value of no number type")
        fmt = SCALAR[old[0]]
        return (old[0], struct.pack(fmt, int(value) if old[0] in (0xD0, 0xD1, 0xD3, 0xD4, 0xD5) else value))

    def put(row, path, value, add):
        parts = path.split("/")
        node = row
        for k in parts[:-1]:
            node = node[1][int(k)] if node[0] == "array" else node[1][k]
        last = int(parts[-1]) if node[0] == "array" else parts[-1]
        if node[0] == "dict" and last not in node[1] and not add:
            raise ValueError("a rows set of %s, a field the row lacks: Longshot adds none" % path)
        old = node[1].get(last) if node[0] == "dict" else node[1][last]
        node[1][last] = typed(old, value)

    for op in ops:   # (in order, as Longshot applies them; an op it refuses refused here)
        if op["op"] == "add":
            if op["key"] in rows:
                raise ValueError("an add of %s, a row the table has" % op["key"])
            row = copy.deepcopy(rows[op["from"]])
            row[1]["__RowId"] = ("string", op["key"])
            if row[1].get("ActorName") == ("string", op["from"]):   # (Longshot: a copied row's ActorName naming it names the new one)
                row[1]["ActorName"] = ("string", op["key"])
            for path, v in op.get("set", {}).items():
                put(row, path, v, True)
            rows[op["key"]] = row
        elif op["op"] == "set":
            put(rows[op["key"]], op["path"], op["value"], False)
        elif op["op"] == "remove":
            del rows[op["key"]]
        else:
            raise ValueError("a rows op %r: not written here" % op["op"])
    return [rows[k] for k in sorted(rows)]


def unordered(v):
    """a byml_parse value with its dictionaries' key order left out"""
    if v[0] == "dict":
        return ("dict", {k: unordered(x) for k, x in v[1].items()})
    if v[0] == "array":
        return ("array", [unordered(x) for x in v[1]])
    return v


def typed_rows(R, now, orig, write):
    """the typed rows patches for TYPED_TABLES changed in `now` (checked: the ops on the game's table give Python's
    rows, field by field and type by type); `write(rel, data)` puts the game's copy back for `mod asset diff`"""
    out = []
    for rel in sorted(now):
        if rel not in TYPED_TABLES or now[rel] == orig[rel]:
            continue
        ops = row_ops(R, orig[rel], now[rel])
        got = apply_rows(R, orig[rel], ops)
        want = list(rows_of(R, now[rel]).values())
        if [r[1]["__RowId"][1] for r in want] != [r[1]["__RowId"][1] for r in got]:
            raise ValueError("%s: the typed rows' order is not Python's" % rel)
        for g, w in zip(got, want):
            if unordered(g) != unordered(w):   # (a BYML dictionary's keys are written sorted: their order here is no part of it)
                raise ValueError("%s: row %s from the typed ops is not Python's" % (rel, w[1]["__RowId"][1]))
        out.append({"target": rel + ".zs", "description": "Willow Woods: table rows (quality of life)", "rows": ops})
        write(rel, orig[rel])
    return out


def place_new(now, romfs, extracted):
    """each of NEW_FILES as made: written whole into the mod's romfs (zstd, as Python writes them) and taken out of
    extracted-assets (`mod asset diff` patches only the game's files); {served path: plain bytes}"""
    import zstandard
    made = {}
    for rel in sorted(NEW_FILES):
        p = plain(rel)
        if p not in now:
            continue
        data = now[p]
        out = os.path.join(romfs, *rel.split("/"))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "wb") as f:
            f.write(zstandard.ZstdCompressor(level=9).compress(data) if rel.lower().endswith(".zs") else data)
        gone = os.path.join(extracted, *p.split("/"))
        if os.path.exists(gone):
            os.remove(gone)
        made[rel] = data
    return made
