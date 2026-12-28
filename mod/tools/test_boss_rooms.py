"""src/doors.ts's tables of the boss rooms (bug 621) against THIS PC's game files, read only: what the fix rests on.

The mod's own tests play made-up flows on a model of the game written out by hand; they cannot catch a misread game
file. Here the game's own files are asked (names only are compared, nothing is written):
  - each boss room's logic file (Logic/<name>.logic.module.ainb and the modules it uses): its Heart Container is made
    by what BOSS_WON names (the boss is beaten), and its fight request is taken away by the room's own boss's state,
    as the notes at the top of doors.ts say (or never: the Water Temple's);
  - the blue warps' flow (WARP_FLOW): each room's entry of WARPS is there, its first event is reached by that entry
    alone, and the first question it asks is the one WARPS names.

    WAY2_ROMFS=<the game's romfs> [WAY2_RANDO=<tools/rando>] python -I -B mod/tools/test_boss_rooms.py -v

Without WAY2_ROMFS every test is skipped (said in the run's last line: skipped=N). The flow is packed with the game's
dictionary: its test also needs WAY2_RANDO (the seed maker's unpack) and the zstandard module, and is skipped without.
"""
import os
from pathlib import Path
import re
import functools
import struct
import sys
import unittest

HERE = Path(__file__).resolve().parent
ROMFS = os.environ.get("WAY2_ROMFS")
RANDO = os.environ.get("WAY2_RANDO")
DOORS = (HERE.parent / "src" / "doors.ts").read_text(encoding="utf-8")

# Each boss room's logic file, by its name in the game (the map's AiGroup names it).
ROOM_LOGIC = {
    "InsideTheDekuTree": "InsideTheDekuTree_Level_Room_L_Common_865f",
    "DodongoCavern": "Gimmick_DodongoCavern_BossBattle_75a7",
    "ForestTemple": "ForestTemple_Level_Room_22_Prefab_c724",
    "FireTemple": "FireTemple_Level_Room_26_Prefab_80f5",
    "WaterTemple": "WaterTemple_Level_Room_23_Prefab_eb85",
    "ShadowTemple": "ShadowTemple_Level_Room_B3FB4F_Q_Prefab_f38f",
    "SpiritTemple": "SpiritTemple_Level_Room_34_Prefab_90de",
}
# What takes each room's fight request away, as the notes at the top of doors.ts say (a name the deciding node holds),
# None: nothing does. And the fight's event each room's request asks is BOSS_ROOMS', not read here (the maps are packed).
REQUEST_GONE = {
    "InsideTheDekuTree": "Get_StoneOfForest_IsAfter_DefeatBoss_Exp", "DodongoCavern": "DodongoCavern_BossGroundChange",
    "ForestTemple": "SageOfForest_IsAfter_Step07_Exp", "FireTemple": "Dm_FireTemple_BossIn", "WaterTemple": None,
    "ShadowTemple": "BeforeBossRoom", "SpiritTemple": "SageOfSpirit_IsAfter_Step09_Exp",
}
WARP_MODULE = "Gimmick_Warp_FromDungeon"   # (the blue warp's own module: its request is not the fight's)


def table(name):
    """a Record<string, ...> of doors.ts as {dungeon: [its strings]}"""
    body = re.search(r"export const %s\b[^=]*=\s*\{(.*?)\n\};" % name, DOORS, re.S).group(1)
    return {m.group(1): re.findall(r'"([^"]+)"', m.group(2)) for m in re.finditer(r"(\w+):\s*(\[[^\]]*\]|\"[^\"]*\")", body)}


WARPS, BOSS_WON = table("WARPS"), {d: v[0] for d, v in table("BOSS_WON").items()}
WARP_FLOW = re.search(r'export const WARP_FLOW = "([^"]+)"', DOORS).group(1)


# ---- a logic file (AINB): its nodes, each input's sources ----

@functools.lru_cache(maxsize=None)
def logic(name):
    d = (Path(ROMFS) / "Logic" / ("%s.logic.module.ainb" % name)).read_bytes()
    u32 = lambda a: struct.unpack_from("<I", d, a)[0]
    s16 = lambda a: struct.unpack_from("<h", d, a)[0]
    u16 = lambda a: struct.unpack_from("<H", d, a)[0]
    pool = u32(0x24)
    S = lambda off: d[pool + off:].split(b"\0")[0].decode("utf-8", "replace")
    imm0, io0, multi0 = u32(0x2C), u32(0x34), u32(0x38)
    immoff, iooff = [u32(imm0 + 4 * i) for i in range(6)], [u32(io0 + 4 * i) for i in range(12)]
    immsz, insz, outsz = [12, 12, 12, 12, 20, 16], [16, 16, 16, 16, 24, 20], [4, 4, 4, 4, 4, 8]
    nodes = []
    for i in range(u32(0x10)):
        na = 0x74 + 0x3C * i
        node = {"cls": S(u32(na + 8)), "imm": {}, "inp": [], "out": {}}
        a = u32(na + 0x14)
        for t in range(6):
            idx, cnt = u32(a), u32(a + 4)
            a += 8
            for k in range(cnt):
                e = immoff[t] + immsz[t] * (idx + k)
                if t == 3:
                    node["imm"][S(u32(e))] = S(u32(e + 8))
        for t in range(6):
            ii, ic, oi, oc = u32(a), u32(a + 4), u32(a + 8), u32(a + 12)
            a += 16
            for k in range(ic):
                e = iooff[2 * t] + insz[t] * (ii + k)
                name_, e = S(u32(e)), e + (4 if t == 5 else 0)
                src, par, srcs = s16(e + 4), s16(e + 6), []
                if src <= -100:
                    srcs = [(u16(multi0 + 8 * (-100 - src + m)), u16(multi0 + 8 * (-100 - src + m) + 2)) for m in range(par)]
                elif src >= 0:
                    srcs = [(src, par)]
                node["inp"].append((t, name_, srcs, S(u32(e + 12)) if t == 3 else None))
            node["out"][t] = [S(u32(iooff[2 * t + 1] + outsz[t] * (oi + k)) & 0x7FFFFFFF) for k in range(oc)]
        nodes.append(node)
    return nodes


def leaves(mod, node, out, stack, seen):
    """what decides output `out` of a node: the names its deciding nodes hold, each with the output read"""
    key = (mod, node, out, len(stack))
    if key in seen:
        return set()
    seen.add(key)
    nodes = logic(mod)
    n = nodes[node]
    if n["cls"] == "":   # (a module's own input: what its user wires to it)
        if not stack:
            return set()
        pmod, pnode = stack[-1]
        want = n["imm"].get("Name")
        return set().union(*[leaves(pmod, s, logic(pmod)[s]["out"][t][p], stack[:-1], seen)
                             for t, nm, srcs, _ in logic(pmod)[pnode]["inp"] if nm == want for s, p in srcs] or [set()])
    if n["cls"].startswith(("HoldGameData", "HoldChallenge")):
        return {"%s.%s" % (text, out) for t, _, _, text in n["inp"] if t == 3 and text}
    return set().union(*[leaves(mod, s, nodes[s]["out"][t][p], stack, seen) for t, nm, srcs, _ in n["inp"]
                         if t == 1 and nm not in ("UpdateOnce",) for s, p in srcs] or [set()])


def walk(mod, stack=()):
    """every node of a logic file and of the modules it uses: (module, its users, index, node)"""
    for i, n in enumerate(logic(mod)):
        yield mod, list(stack), i, n
        if n["cls"].endswith(".logic.module"):
            yield from walk(n["cls"][:-len(".logic.module")], tuple(stack) + ((mod, i),))


def decides(mod, stack, i, n, input_name):
    got = [srcs for t, nm, srcs, _ in n["inp"] if nm == input_name]
    if not got or not got[0]:
        return None
    return set().union(*[leaves(mod, s, logic(mod)[s]["out"][1][p], stack, set()) for s, p in got[0]])


@unittest.skipIf(not ROMFS, "WAY2_ROMFS (the game's romfs on this PC) not set")
class RoomLogic(unittest.TestCase):
    def test_the_tables_name_the_seven_rooms(self):
        self.assertEqual(sorted(WARPS), sorted(ROOM_LOGIC))
        self.assertEqual(sorted(BOSS_WON), sorted(ROOM_LOGIC))

    def test_heart_container_made_by_what_says_the_boss_is_beaten(self):
        for room, top in ROOM_LOGIC.items():
            hearts = [(m, st, i, n) for m, st, i, n in walk(top) if n["imm"].get("InstanceName", "").startswith("Obj_Heart_Container")]
            self.assertEqual(len(hearts), 1, room)
            made = decides(*hearts[0], "Logic_Create")
            self.assertTrue(made, "%s: its Heart Container is made by nothing" % room)
            won = BOSS_WON[room]
            # (a stored switch or a question by its own name; or the same question asked of the quest's step: the
            #  question <Quest>_IsAfter_<Step>_Exp is "the quest is past <Step>")
            step = re.fullmatch(r"(\w+?)_IsAfter_(\w+)_Exp", won)
            fine = any(x.startswith(won + ".") for x in made) or (
                step is not None and ("%s.IsAfter" % step.group(2)) in made and any(("/%s." % step.group(1)) in x for x in made))
            self.assertTrue(fine, "%s: BOSS_WON says %s, the game makes the Heart Container by %s" % (room, won, sorted(made)))

    def test_fight_request_taken_away_by_the_rooms_own_boss(self):
        for room, top in ROOM_LOGIC.items():
            requests = [(m, st, i, n) for m, st, i, n in walk(top)
                        if n["cls"] == "ActorLogicEventRequestActor" and not m.startswith(WARP_MODULE)
                        and decides(m, st, i, n, "Logic_Create") is None]   # (not one made after the fight: the Shadow Temple's)
            self.assertEqual(len(requests), 1, "%s: %d fight requests" % (room, len(requests)))
            gone = decides(*requests[0], "Logic_Delete")
            want = REQUEST_GONE[room]
            if want is None:
                self.assertIsNone(gone, "%s: its request is taken away by %s" % (room, gone))
            else:
                self.assertTrue(gone and any(want in x for x in gone), "%s: taken away by %s, not %s" % (room, gone and sorted(gone), want))
            # every room has the blue warp's own request, which nothing takes away
            warps = [(m, st, i, n) for m, st, i, n in walk(top) if n["cls"] == "ActorLogicEventRequestActor" and m.startswith(WARP_MODULE)]
            self.assertEqual(len(warps), 1, room)
            self.assertIsNone(decides(*warps[0], "Logic_Delete"), "%s: its warp's request is taken away" % room)


def unpacked_flow():
    sys.path.insert(0, RANDO)
    import rando_seed as R
    import zstandard
    raw = (Path(ROMFS) / WARP_FLOW).read_bytes()
    return R.unpack(raw, zstandard, R.dictionaries(ROMFS, zstandard))


def have_zstd():
    try:
        import zstandard  # noqa: F401
        return True
    except ImportError:
        return False


@unittest.skipIf(not ROMFS, "WAY2_ROMFS (the game's romfs on this PC) not set")
@unittest.skipIf(not RANDO or not have_zstd(), "WAY2_RANDO (tools/rando: the game's dictionary unpack) or zstandard not there")
class WarpFlow(unittest.TestCase):
    def test_each_warps_entry_and_its_question(self):
        d = unpacked_flow()
        u16 = lambda a: struct.unpack_from("<H", d, a)[0]
        u64 = lambda a: struct.unpack_from("<Q", d, a)[0]
        text = lambda p: bytes(d[p + 2:p + 2 + u16(p)]).decode("utf-8", "replace") if 0 < p < len(d) - 2 else ""
        c = u64(u64(0x28))
        nevt, nent = u16(c + 0x16), u16(c + 0x18)
        actors, events, names, entries = u64(c + 0x28), u64(c + 0x30), u64(c + 0x38), u64(c + 0x40)
        entry = {text(u64(names + 8 + 16 * (k + 1) + 8)): u16(entries + 0x20 * k + 0x1C) for k in range(nent)}

        def step(i):
            e = events + 0x30 * i
            kind = d[e + 8]
            if kind == 0:
                return {"next": [u16(e + 0x0A)], "what": "action"}
            if kind in (1, 5):
                a, cases = u16(e + 0x0C), u64(e + 0x18)
                params, flag = u64(e + 0x10), None
                if params:
                    dic = u64(params + 8)
                    for k in range(u16(params + 2)):
                        if text(u64(dic + 8 + 16 * (k + 1) + 8)) == "GameDataName":
                            flag = text(u64(u64(params + 0x10 + 8 * k) + 0x10))
                return {"next": [u16(cases + 8 * k + 4) for k in range(u16(e + 0x0A))],
                        "what": text(u64(u64(actors + 0x38 * a + 0x20) + 8 * u16(e + 0x0E))), "flag": flag}
            if kind == 2:
                forks = u64(e + 0x10)
                return {"next": [u16(forks + 2 * k) for k in range(u16(e + 0x0A))] + [u16(e + 0x0C)], "what": "fork"}
            return {"next": [u16(e + 0x0A)], "what": "other"}
        linked = {}
        for i in range(nevt):
            for n in step(i)["next"]:
                linked.setdefault(n, []).append(i)
        for room, (name, question) in WARPS.items():
            self.assertIn(name, entry, "%s: no entry %s in the game's %s" % (room, name, WARP_FLOW))
            first = entry[name]
            self.assertEqual(linked.get(first, []), [], "%s: its warp's first event is reached from other events" % room)
            self.assertEqual([n for n, f in entry.items() if f == first], [name], room)
            # the first question on the way from the entry is the one WARPS names
            at, asked = first, None
            for _ in range(6):
                st = step(at)
                if st.get("flag"):
                    asked = (st["what"], st["flag"])
                    break
                at = st["next"][0]
            self.assertEqual(asked, ("EventQueryIsGameDataBoolExp", question), "%s: its warp's entry first asks %s" % (room, asked))


if __name__ == "__main__":
    unittest.main()
