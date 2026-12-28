"""Shuffled songs, doors and bosses play the story out of its order: a lesson must not go away before it was had, and a
quest part-way must not be put back to an earlier step. For make_fixes.py (through qol_fixes.entries()), every seed.

- lesson_first: the Bolero of Fire's area in the crater waited for two things: its scene not seen, and the Fire quest
  before EnterTemple. The Fire Temple's first room sets a later step, so the lesson was gone for good. The area now
  waits for its scene alone; the question about the quest stands before the step the lesson's end sets instead. The same
  nodes, five wires of them led elsewhere: with the quest before EnterTemple, all answers are the game's own.
- only_forward: a request to set a quest's step asks first whether the quest is past that step (as door_story.py's do);
  past it, the flow goes on to what comes after the request. The game itself leaves a finished quest alone.
- asked_first: the Prelude of Light's scene sets the last Sages' quest back to Step01_01 with no question, and the first
  pull of the Master Sword (the Door of Time Closed) to Step01. Both ask first whether both last Sages' scenes were seen,
  as the last Sage's scene itself does; both seen, the quest stays (bug 975). The pull's step of the Forest quest asks as
  only_forward's do.
"""
import io
import struct

import ainb_read as A

CRATER = "Logic/DeathMountainCrater_Adult_Prefab_e63c.logic.module.ainb"
SCENE, STEP = "HavePlayedEvent.Dm_MelodyGet_Fire", "EnterTemple"
# {flow: {the event that sets a step with no question before it: (the quest, the step)}}
FORWARD = {
    "SageOfWater": {"Event280": ("SageOfWater", "Step05"), "Event282": ("SageOfWater", "Step04")},           # (the Ice Cavern's chest)
    "MiniGame_DampeRace": {"Event97": ("SageOfForest", "Step02"), "Event132": ("SageOfForest", "Step03")},   # (Dampe's race)
    # (the Nocturne's scene; with the boss beaten and his warp not ridden, a step back makes him read as unbeaten)
    "Dm_SY_BancChangeArrive": {"Event49": ("SageOfShadow", "GoToDungeon"), "Event176": ("SageOfShadow", "GotGlassTruth")},
    # (bug 820, Ruto's Letter shown to King Zora once she was met, Jabu-Jabu being behind another door: put back from Step10
    #  to Step07 the quest has no part for her, so she is never lifted and the belly never done. The letter's scene and the
    #  bottle it leaves come before the request, and stay. The steps before Step07 are the seed maker's ZORA_ORDER's)
    "Get_StoneOfWater": {"Event65": ("Get_StoneOfWater", "Step07")},
}
# (bug 975: a child who wins the last temple and then grows up meets the Prelude's scene before Zelda. Put back from Step02
#  the quest has no part for her: she never calls Link, and the bridge to Ganon's Castle never comes)
SAGES, SAGES_BACK = "AllSage", {"Event34": ("AllSage", "Step01_01"), "Event18": ("AllSage", "Step01")}
SAGES_FORWARD = {"Event19": ("SageOfForest", "Step01")}
SAGES_SEEN = ("HavePlayedEvent.Dm_Awake_Spirit", "HavePlayedEvent.Dm_Awake_Shadow")
# (the two actions that set a quest's step: the same act in the game's program; and the param each names the step by)
SETS = {"EventExecuteProgressChallengeStep": "StepName", "EventExecuteRollbackChallengeStep": "ChallengeStep"}
ASK, ASK_FLAG = "EventQueryIsGameDataBoolExp", "EventQueryIsGameDataBool"


def entry(R):
    paths = {name: "%s/%s.bfevfl.zs" % (R.SCENE_FLOWS, name) for name in FORWARD}
    sages = "%s/%s.bfevfl.zs" % (R.SCENE_FLOWS, SAGES)

    def change(fs):
        out = {p: only_forward(R.evfl_module(), name, fs[p], FORWARD[name]) for name, p in paths.items()}
        out[CRATER] = lesson_first(fs[CRATER], SCENE, STEP)
        out[sages] = asked_first(R.evfl_module(), SAGES, fs[sages], SAGES_FORWARD, SAGES_BACK, SAGES_SEEN)
        return out
    return ("quest_steps", [CRATER, *paths.values(), sages], change)


def lesson_first(data, scene, step):
    """the logic file of a lesson's area with the area waiting for `scene` alone, and the quest's step `step` set at the
    scene's end only when the quest is before it"""
    nodes = A.graph(data)

    def one(kind):
        at = [i for i, n in enumerate(nodes) if n["kind"] == kind]
        if len(at) != 1:
            raise ValueError("the lesson's logic: %d of %s" % (len(at), kind))
        return at[0]
    area, ask, both, sets, order = (one(k) for k in ("ActorLogicAreaActor", "ActorLogicEventRequestActor", "OperateAND",
                                                     "TriggerChallengeSetStep", "HoldChallengeCurrentStepCheckOrder"))
    seen, unseen = one("HoldGameDataGetBoolSimple"), one("InvBool.module")
    takes = lambda i, name: nodes[i]["in"][name]["from"]
    said = lambda i, name: nodes[i]["in"][name]["value"]
    if (A.wired(nodes) or said(seen, "GameDataNameBool") != scene or takes(unseen, "BoolMulti") != [(seen, "Bool")]
            or takes(both, "BoolMulti") != [(unseen, "InvBool"), (order, "IsBefore")] or takes(area, "Logic_Create") != [(both, "True")]
            or takes(sets, "IsDrive") != [(ask, "EventFinish")] or said(order, "ChallengeStepName") != step
            or any(said(sets, a) != said(order, b) for a, b in (("ChallengeName",) * 2, ("StepName", "ChallengeStepName")))):
        raise ValueError("the lesson's logic is not the game's own")
    places, out = A.Places(data), bytearray(data)
    answer = lambda i, name: next(k for (t, k), n in nodes[i]["out"].items() if n == name and A.KINDS[t] == "bool")

    def lead(i, name, was, now, value):
        """node i's input `name`, led by node `was`, led by node `now`'s answer `value`: the input (of a gate of many
        inputs, its place among them), the link and the place in the list of the nodes run before"""
        at = places.takes(i, name, was)
        struct.pack_into("<HH", out, at, now, answer(now, value))
        link, = [x for x in places.links(i) if places.u32(x) == was and places.text(places.u32(x + 4)) == name]
        struct.pack_into("<I", out, link, now)
        first, count = places.ran_first(i)
        before, = [x for x in range(places.first + 4 * first, places.first + 4 * (first + count), 4)
                   if struct.unpack_from("<H", data, x)[0] == was]
        struct.pack_into("<H", out, before, now)
    lead(area, "Logic_Create", both, unseen, "InvBool")
    lead(both, "BoolMulti", unseen, ask, "EventFinish")
    lead(sets, "IsDrive", ask, both, "True")
    if A.wired(A.graph(bytes(out))):
        raise ValueError("the lesson's logic: its new wires do not agree")
    return bytes(out)


def opened(ev, name, raw, query):
    """(the flow, its actor of the game's flags, that actor's question `query`); ValueError: not the flow known"""
    flow = ev.EventFlow()
    flow.read(raw)
    fc = flow.flowchart
    if not fc or fc.name != name or any(e.name.startswith("WWStep") for e in fc.events):
        raise ValueError("unexpected or already patched flow %s" % name)
    actor, = [a for a in fc.actors if a.identifier.name == "GameDataActor" and not a.identifier.sub_name]
    ask, = [q for q in actor.queries if q.v == query]
    return flow, actor, ask


def request_of(ev, fc, event, quest, step):
    """(the event `event`, which sets `quest` to `step`; every link that leads to it)"""
    request = next((e for e in fc.events if e.name == event), None)
    d = request.data if request else None
    if (not isinstance(d, ev.ActionEvent) or d.actor_action.v.v not in SETS
            or (d.params.data.get("ChallengeName"), d.params.data.get(SETS[d.actor_action.v.v])) != (quest, step)):
        raise ValueError("%s: %s does not set %s to %s" % (fc.name, event, quest, step))
    edges = [p.main_event for p in fc.entry_points]
    for e in fc.events:
        edges += [getattr(e.data, k) for k in ("nxt", "join") if hasattr(e.data, k)]
        edges += [*getattr(e.data, "forks", []), *getattr(e.data, "cases", {}).values()]
    incoming = [x for x in edges if x.v is request]
    if not incoming:
        raise ValueError("%s: nothing leads to %s" % (fc.name, event))
    return request, incoming


def question(ev, fc, actor, ask, params, yes, no):
    """a new event of the flow: the question `ask` with `params`, on to `yes` or to `no` (None: the flow ends there)"""
    guard = ev.Event()
    guard.name = "WWStep%d" % len(fc.events)
    guard.data = ev.SwitchEvent()
    guard.data.actor.v, guard.data.actor_query.v = actor, ask
    guard.data.params = ev.Container()
    guard.data.params.data.update(params)
    for arm, then in ((0, yes), (1, no)):
        if then is not None:
            guard.data.cases[arm] = ev.util.RequiredIndex()
            guard.data.cases[arm].v = then
    fc.events.append(guard)
    return guard


def written(flow):
    out = io.BytesIO()
    flow.write(out)
    return out.getvalue()


def forward_only(ev, fc, actor, requests):
    """each of `requests` ({event: (quest, step)}) made only while the quest is not past the step"""
    ask, = [q for q in actor.queries if q.v == ASK] if requests else [None]
    for event, (quest, step) in requests.items():
        request, incoming = request_of(ev, fc, event, quest, step)
        # (past the step: on; not: the request)
        guard = question(ev, fc, actor, ask, {"GameDataName": "%s_IsAfter_%s_Exp" % (quest, step)}, request.data.nxt.v, request)
        for x in incoming:
            x.v = guard


def only_forward(ev, name, raw, requests):
    """the flow with each of `requests` made only while the quest is not past the step"""
    flow, actor, _ = opened(ev, name, raw, ASK)
    forward_only(ev, flow.flowchart, actor, requests)
    return written(flow)


def asked_first(ev, name, raw, forward, unseen, flags):
    """the flow with each request of `forward` made only while its quest is not past the step (as only_forward's), and
    each of `unseen` ({event: (quest, step)}: one that would put a quest back) only while one of `flags` is not set; all
    set, the flow goes on to what comes after it"""
    flow, actor, ask = opened(ev, name, raw, ASK_FLAG)
    fc = flow.flowchart
    forward_only(ev, fc, actor, forward)
    for event, (quest, step) in unseen.items():
        request, incoming = request_of(ev, fc, event, quest, step)
        then = request.data.nxt.v
        for flag in reversed(flags):
            then = question(ev, fc, actor, ask, {"GameDataName": flag, "Index": -1}, then, request)
        for x in incoming:
            x.v = then
    return written(flow)
