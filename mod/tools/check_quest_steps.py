# @way2-check suite=rules needs=scene seconds=? why="the Bolero's lesson and seven step requests, against the game's files"
"""The Bolero's lesson stays until it was had, and a quest part-way is never put back, in the files as the fixes make
them, whatever the order a shuffled world is played in. The game's own files, without launching the game.

    python -I -B mod/tools/check_quest_steps.py RANDO ROMFS

Ordinary order: the crater's logic answers as the game's own at every step up to the one the lesson sets, each request
is made as the game makes it, and nothing else of the five files differs. A quest's steps are the flag list's own, from
NotReady to Complete: the game's questions (IsAfter) compare places in that list. The patches in mod/romfs are read too: the prepared flows play as the ones made here.
The last Sages' quest (bug 975) is played through its flow's own events, with Skip cutscenes and without: see below.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(1, sys.argv[1])
import ainb_read as A
import lspatch
import make_fixes as maker
import rando_seed as R
import typed_flows as T
import zstandard as zs

root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
ev = R.evfl_module()
CRATER = "Logic/DeathMountainCrater_Adult_Prefab_e63c.logic.module.ainb"
PLAYED, FIRE = "HavePlayedEvent.Dm_MelodyGet_Fire", "SageOfFire"
FLOWS = {   # flow: {the request: (its quest, its step, the event that leads to it)}
    "SageOfWater": {"Event280": ("SageOfWater", "Step05", "Event285"), "Event282": ("SageOfWater", "Step04", "Event284")},
    "MiniGame_DampeRace": {"Event97": ("SageOfForest", "Step02", "Event136"), "Event132": ("SageOfForest", "Step03", "Event130")},
    # (the Nocturne's scene: with the Eye of Truth or without; one event leads to both, so its answer is named)
    "Dm_SY_BancChangeArrive": {"Event49": ("SageOfShadow", "GoToDungeon", "Event79", 1),
                               "Event176": ("SageOfShadow", "GotGlassTruth", "Event79", 0)},
    # (bug 820, Ruto's Letter shown to King Zora: the event before it takes the letter out of its bottle, at every step)
    "Get_StoneOfWater": {"Event65": ("Get_StoneOfWater", "Step07", "Event231")},
}
PROGRESS = "EventExecuteProgressChallengeStep"
paths = {name: "%s/%s.bfevfl.zs" % (R.SCENE_FLOWS, name) for name in FLOWS}


def game(rel):
    raw = (root / rel).read_bytes()
    return R.unpack(raw, zs, ds) if rel.endswith(".zs") else raw


base = {p: game(p) for p in (CRATER, *paths.values())}   # (the game's own, with every other fix of these files)
now = dict(base)
cut = dict(maker.cut_settings(), rando_fast_push=0, rando_skulltulas_day=0)
for name, inputs, change in maker.qol().merge(maker.fixes(R, [], [], cut), maker.qol().entries(R, cut)):
    if set(inputs) & set(base):
        now.update(change({p: now[p] if p in now else game(p) for p in inputs}))
        if name != "quest_steps":
            base.update({p: b for p, b in change({p: base[p] if p in base else game(p) for p in inputs}).items() if p in base})
flags = game(next(p.relative_to(root).as_posix() for p in (root / "GameData").glob("GameDataList.*.byml.zs")))


def step_lists(data):
    """{the hash of Step_<quest>: the steps in the flag list's own order} (Data.Enum's RawValues; a big-endian BYML)"""
    u32 = lambda at: R.struct.unpack_from(">I", data, at)[0]
    size = lambda at: int.from_bytes(data[at + 1:at + 4], "big")

    def texts(at):
        starts = [at + u32(at + 4 + 4 * k) for k in range(size(at))]
        return [data[x:data.index(b"\0", x)].decode() for x in starts]
    keys, strings = texts(u32(4)), texts(u32(8))
    fields = lambda at: {keys[int.from_bytes(data[e:e + 3], "big")]: u32(e + 4) for e in range(at + 4, at + 4 + 8 * size(at), 8)}
    items = lambda at: [u32(at + 4 + (size(at) + 3 & ~3) + 4 * k) for k in range(size(at))]
    rows = map(fields, items(fields(fields(u32(12))["Data"])["Enum"]))
    return {row["Hash"]: [strings[v] for v in items(row["RawValues"])] for row in rows}


lists = step_lists(flags)
orders = {q: lists[R.flag_hash("Step_" + q)] for q in {FIRE, *(row[0] for rows in FLOWS.values() for row in rows.values())}}
for quest, order in orders.items():
    assert order[:2] == ["NotReady", "Ready"] and order[-1] == "Complete", (quest, order)
wrong = []


def expect(good, what):
    if not good:
        wrong.append(what)


# ---- the crater's logic: Sheik's area, and the step at the lesson's end

def answer(nodes, src, at, played, finished):
    """an output's value: the quest `FIRE` at its step `at`, the scene played or not, the scene just finished or not"""
    i, name = src
    node = nodes[i]
    kind = node["kind"]
    value = lambda k: node["in"][k]["value"]
    many = lambda k: [answer(nodes, s, at, played, finished) for s in node["in"][k]["from"]]
    if kind == "HoldGameDataGetBoolSimple":
        assert value("GameDataNameBool") == PLAYED, value("GameDataNameBool")
        return played
    if kind == "HoldChallengeCurrentStepCheckOrder":
        assert value("ChallengeName").split("/")[-1].startswith(FIRE + "."), value("ChallengeName")
        here, step = orders[FIRE].index(at), orders[FIRE].index(value("ChallengeStepName"))
        return {"IsBefore": here < step, "IsEqual": here == step, "IsAfter": here > step}[name]
    if kind == "InvBool.module":
        return not many("BoolMulti")[0]
    if kind == "OperateAND":
        return all(many("BoolMulti")) == (name == "True")
    if (kind, name) == ("ActorLogicEventRequestActor", "EventFinish"):
        return finished
    raise AssertionError("a node this check does not know: %s.%s" % (kind, name))


def crater(raw):
    """(there(at, played): Sheik's area stands; sets(at): the step the lesson's end asks for, or None)"""
    nodes = A.graph(raw)
    area, = [n for n in nodes if n["kind"] == "ActorLogicAreaActor"]
    ask, = [n for n in nodes if n["kind"] == "TriggerChallengeSetStep"]
    said = lambda row, *state: answer(nodes, row["from"][0], *state) if row["from"] else bool(row["value"])
    return (lambda at, played: said(area["in"]["Logic_Create"], at, played, False),
            lambda at: ask["in"]["StepName"]["value"] if said(ask["in"]["IsDrive"], at, True, True) else None)


was_there, was_set = crater(base[CRATER])
there, sets = crater(now[CRATER])
steps = orders[FIRE]
last = steps.index("EnterTemple")
for k, at in enumerate(steps):
    expect(there(at, False), "the Bolero's lesson is gone, never had, with the Fire quest at %s" % at)
    expect(not there(at, True), "the Bolero's lesson can be had again with the Fire quest at %s" % at)
    expect(sets(at) == ("EnterTemple" if k < last else None), "the lesson's end asks for %s with the Fire quest at %s" % (sets(at), at))
    if k < last:   # (the original order)
        expect([there(at, p) for p in (False, True)] == [was_there(at, p) for p in (False, True)] and sets(at) == was_set(at),
               "the lesson differs from the game's own with the Fire quest at %s" % at)
expect(not A.wired(A.graph(now[CRATER])), "the crater's logic: %s" % A.wired(A.graph(now[CRATER])))
still = lambda raw: [(n["kind"], n["out"], {k: (v["type"], v["value"]) for k, v in n["in"].items()}) for n in A.graph(raw)]
expect(len(now[CRATER]) == len(base[CRATER]) and still(now[CRATER]) == still(base[CRATER]), "the crater's logic: more than its wires differ")


# ---- the requests

def chart(raw):
    f = ev.EventFlow()
    f.read(raw)
    return f.flowchart


def links(data):
    return ([getattr(data, k) for k in ("nxt", "join") if hasattr(data, k)] + list(getattr(data, "forks", []))
            + [data.cases[k] for k in sorted(getattr(data, "cases", {}))])


def does(event):
    d = event.data
    op = getattr(d, "actor_action", None) or getattr(d, "actor_query", None)
    actor = getattr(d, "actor", None)
    return (type(d).__name__, op.v.v if op else None, (actor.v.identifier.name, actor.v.identifier.sub_name) if actor else None,
            dict(d.params.data) if getattr(d, "params", None) else None, sorted(getattr(d, "cases", {})))


def follow(event, quest, at, ours):
    """the first event of the game's own from `event` on, our questions answered with `quest` at the step `at`"""
    for _ in range(9):
        if event is None or event.name not in ours:
            return event and event.name
        flag = event.data.params.data["GameDataName"]
        assert event.data.actor_query.v.v == "EventQueryIsGameDataBoolExp", event.name
        of, step = flag[:-len("_Exp")].split("_IsAfter_")
        assert of == quest and R.struct.pack(">I", R.flag_hash(flag)) in flags, flag
        arm = event.data.cases.get(0 if orders[quest].index(at) > orders[quest].index(step) else 1)
        event = arm.v if arm else None
    raise AssertionError("our questions go round")


def leads(event, arm):
    """where the event leads: its next, or its answer `arm`"""
    return (event.data.cases[arm[0]] if arm else event.data.nxt).v


for name, requests in FLOWS.items():
    old, new = chart(base[paths[name]]), chart(now[paths[name]])
    olds, news = {e.name: e for e in old.events}, {e.name: e for e in new.events}
    ours = {}   # ({our question: its quest})
    for e in new.events:
        if e.name not in olds:
            ours[e.name] = e.data.params.data["GameDataName"].split("_IsAfter_")[0]
    for request, (quest, step, before, *arm) in requests.items():
        data = news[request].data
        assert (data.actor_action.v.v, data.params.data["ChallengeName"], data.params.data["StepName"]) == (PROGRESS, quest, step), request
        then = olds[request].data.nxt.v and olds[request].data.nxt.v.name
        for k, at in enumerate(orders[quest]):
            got = follow(leads(news[before], arm), quest, at, ours)
            past = k > orders[quest].index(step)
            expect(got == (then if past else request), "%s: with %s at %s, %s %s" % (
                name, quest, at, request, "puts it back to %s" % step if past else "is not made (%s)" % got))
    # (all else as the game's own: each event, each link, ours apart)
    expect(set(olds) <= set(news), "%s: an event of the game's is gone" % name)
    for e in old.events:
        a, b = [x.v and x.v.name for x in links(e.data)], [x.v and x.v.name for x in links(news[e.name].data)]
        b = [follow(news[x], ours[x], orders[ours[x]][0], ours) if x in ours else x for x in b]
        expect(does(e) == does(news[e.name]) and a == b, "%s: %s differs from the game's own" % (name, e.name))
    expect([(p.name, p.main_event.v.name) for p in old.entry_points] == [(p.name, p.main_event.v.name) for p in new.entry_points],
           "%s: its entries differ" % name)
# (what the game is served: the prepared patch on the game's own file)
for name, rel in paths.items():
    served = lspatch.apply(game(rel), Path(maker.MOD, "romfs", rel + ".lspatch").read_bytes())
    same, why = T.equivalent(T.model(T.read(ev, served)), T.model(T.read(ev, now[rel])))
    expect(same, "%s: the prepared patch in mod/romfs is not the flow made here: %s" % (name, why))
for rel in base:
    patch = lspatch.make(base[rel], now[rel])
    assert lspatch.apply(base[rel], patch) == now[rel]
# ---- the last Sages' quest (bug 975): the Prelude's scene asks for Step01_01 by the game's "roll back" action. After both
#      last Sages' scenes the quest is at Step02, where Zelda waits for Link: put back, she never calls him, and the
#      bridge to Ganon's Castle never comes. A child who wins the last temple and grows up meets that scene before her.
#      The first pull of the Master Sword (the Door of Time Closed) asks for Step01, and for the Forest quest's Step01.
SAGES, LAST = "%s/AllSage.bfevfl.zs" % R.SCENE_FLOWS, "AllSage"
SPIRIT, SHADOW = "HavePlayedEvent.Dm_Awake_Spirit", "HavePlayedEvent.Dm_Awake_Shadow"
WON, PRELUDE = "SageRoom_AllSage_LastSage", "Market_Adult_Field_GetLightPrelude"   # (the flow's entries: the last Sage's scene, the Prelude's)
PULL = "Market_Adult_AllSage_Start"   # (and the first pull's)
BACK, AFTER = "Event34", "Event75"   # (the step set back, and the quest's text shown after it)
FIRST, FOREST = "Event18", ("Event19", "SageOfForest", "Step01")   # (the first pull's two steps)
R.flag_defaults(flags, {SPIRIT: True, SHADOW: True})   # (both are truth values the flag list has)
order, woods = (lists[R.flag_hash("Step_" + quest)] for quest in (LAST, FOREST[1]))


def sages(cut):
    """(the flow with every other fix of it, the flow as the fixes make it) under the settings `cut`"""
    was = made = game(SAGES)
    for name, inputs, change in maker.qol().merge(maker.fixes(R, [], [], cut), maker.qol().entries(R, cut)):
        if SAGES in inputs:
            rest = {p: game(p) for p in inputs if p != SAGES}
            made = change({**rest, SAGES: made})[SAGES]
            if name != "quest_steps":
                was = change({**rest, SAGES: was})[SAGES]
    return was, made


def play(fc, entry, at, seen, forest="Ready"):
    """(the events played from the flow's `entry`, ours left out; the quest's step after them), the quest at the step
    `at` before, the flags `seen` set, the Forest quest at `forest` (its step after them: `play.forest`). A step asked
    for is taken, an earlier one too, but by a quest not begun or done"""
    steps = {LAST: at, FOREST[1]: forest}
    event = next(p.main_event.v for p in fc.entry_points if p.name == entry)
    names = []
    while event is not None:
        d = event.data
        if not event.name.startswith("WW"):
            names.append(event.name)
        assert len(names) < 99, "the flow goes round"
        said = d.params.data if getattr(d, "params", None) else {}
        if isinstance(d, ev.SwitchEvent):
            flag = said["GameDataName"]
            if d.actor_query.v.v == "EventQueryIsGameDataBoolExp":   # (a step of the Forest quest asked)
                of, step = flag[:-len("_Exp")].split("_IsAfter_")
                assert of == FOREST[1] and R.struct.pack(">I", R.flag_hash(flag)) in flags, flag
                yes = woods.index(steps[of]) > woods.index(step)
            else:
                assert (d.actor.v.identifier.name, d.actor_query.v.v, said["Index"]) == ("GameDataActor", "EventQueryIsGameDataBool", -1), event.name
                yes = flag in seen
            arm = d.cases.get(0 if yes else 1)
            event = arm.v if arm else None
            continue
        assert isinstance(d, ev.ActionEvent), event.name
        quest = said.get("ChallengeName")
        if quest in steps and steps[quest] not in ("NotReady", "Complete"):
            steps[quest] = {PROGRESS: said.get("StepName"), "EventExecuteRollbackChallengeStep": said.get("ChallengeStep")}.get(d.actor_action.v.v) or steps[quest]
        event = d.nxt.v
    play.forest = steps[FOREST[1]]
    return names, steps[LAST]


for skip in (1, 0):
    here = "Skip cutscenes %s: " % ("On" if skip else "Off")
    was, made = sages(dict(cut, rando_skip_cutscenes=skip))
    old, new = T.read(ev, was).flowchart, T.read(ev, made).flowchart
    expect(play(new, WON, "Step01_02", {SPIRIT, SHADOW})[1] == "Step02", here + "the last Sage's scene does not bring Step02")
    got = play(new, PRELUDE, "Step02", {SPIRIT, SHADOW})[1]
    expect(got == "Step02", here + "the last temple won as a child, then the Prelude's scene: the quest falls from Step02 to %s" % got)
    for seen in (set(), {SPIRIT}, {SHADOW}, {SPIRIT, SHADOW}):
        for at in order:
            names, then = play(old, PRELUDE, at, seen)   # (the ordinary order: all as the game's own)
            assert names[-2:] == [BACK, AFTER], names
            if len(seen) == 2:   # (the one step passed over, nothing else)
                names, then = [n for n in names if n != BACK], at
            expect(play(new, PRELUDE, at, seen) == (names, then), here + "the Prelude's scene with %s at %s and %d of the two scenes seen "
                   "plays %s" % (LAST, at, len(seen), play(new, PRELUDE, at, seen)))
    # (the first pull, by a child who won both temples before it, and before he won them)
    got = play(new, PULL, "Step02", {SPIRIT, SHADOW})[1]
    expect(got == "Step02", here + "both last temples won, then the first pull: the quest falls from Step02 to %s" % got)
    got = play(new, PRELUDE, got, {SPIRIT, SHADOW})[1]
    expect(got == "Step02", here + "both last temples won, the first pull, then the Prelude's scene: the quest falls to %s" % got)
    at = play(new, PULL, "Ready", set())[1]
    expect(at == "Step01", here + "the first pull before any temple does not begin the quest (%s)" % at)
    at = play(new, WON, play(new, PRELUDE, at, set())[1], {SPIRIT, SHADOW})[1]
    expect(at == "Step02", here + "the first pull, the Prelude, then the last temple: the quest is at %s" % at)
    for seen in (set(), {SPIRIT}, {SHADOW}, {SPIRIT, SHADOW}):
        for at in order:
            for forest in woods:
                names, then = play(old, PULL, at, seen, forest)
                trees = play.forest
                assert names[-2:] == [FIRST, FOREST[0]], names
                if len(seen) == 2:
                    names, then = [n for n in names if n != FIRST], at
                if woods.index(forest) > woods.index(FOREST[2]):
                    names, trees = [n for n in names if n != FOREST[0]], forest
                got = play(new, PULL, at, seen, forest)
                expect((*got, play.forest) == (names, then, trees), here + "the first pull with %s at %s, %s at %s and %d of the two "
                       "scenes seen plays %s, the Forest quest then at %s" % (LAST, at, FOREST[1], forest, len(seen), got, play.forest))
    # (all else as it was: each event, each link, the questions apart)
    olds, news = {e.name: e for e in old.events}, {e.name: e for e in new.events}
    ours = set(news) - set(olds)
    expect(set(olds) <= set(news) and all(n.startswith("WWStep") for n in ours), here + "other events than ours differ")

    def plain(name):   # (where the questions lead while a scene is not seen)
        while name in ours:
            name = news[name].data.cases[1].v.name
        return name
    for e in old.events:
        a, b = ([x.v and x.v.name for x in links(of[e.name].data) if x] for of in (olds, news))
        expect(does(e) == does(news[e.name]) and a == [plain(x) for x in b], here + "%s differs from the game's own" % e.name)
    expect([(p.name, p.main_event.v.name) for p in old.entry_points] == [(p.name, p.main_event.v.name) for p in new.entry_points],
           here + "the entries differ")
    if skip == cut["rando_skip_cutscenes"]:   # (what the game is served: these settings are the prepared files')
        served = lspatch.apply(game(SAGES), Path(maker.MOD, "romfs", SAGES + ".lspatch").read_bytes())
        same, why = T.equivalent(T.model(T.read(ev, served)), T.model(T.read(ev, made)))
        expect(same, "%s: the prepared patch in mod/romfs is not the flow made here: %s" % (LAST, why))

print("\n".join("WRONG " + w for w in wrong))
if wrong:
    sys.exit("%d wrong" % len(wrong))
print("quest steps: the Bolero's lesson at %d steps of %s, %d requests at every step of their quests, the last Sages' quest after the Prelude: PASS" % (
    len(steps), FIRE, sum(map(len, FLOWS.values()))))
