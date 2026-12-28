"""Prevent story regressions without granting items or setting movie flags."""
import copy
import io

DOOR = "DoorOfTime"
FIRE = "Get_StoneOfFire"
EXIT = "Dm_SY_BancChange_EscapeDungeon"
ARRIVE = "Dm_SY_BancChangeArrive"
FIRE_STEPS = ("BossBattle", "EscapeDungeon", "GoronCityIn", "KakarikoVillageLetter",
              "GoronCityDarniaroomNpcTalk01", "GoronCityDarniaroomOpen", "KokiriForestNPCTalk",
              "GoronCityDarniaTalk", "KokiriForestFire", "SariaMelodyPlay", "DeathMtTrailIn",
              "DeathMtTrailNpc", "DarniaRoomKokiriTalk")
ORDER = {
    FIRE: {(FIRE, step): step for step in FIRE_STEPS},
    ARRIVE: {(FIRE, "SariaMelodyGet"): "SariaMelodyGet"},
    EXIT: {("Goto_HyruleCastle", "Step01"): "Step01", ("AllSage", "Step01_00"): "Step01_00",
           ("SageOfForest", "Complete"): None, ("SageOfWater", "Complete"): None,
           ("SageOfSpirit", "Complete"): None, ("Get_StoneOfForest", "Complete"): None},
    # (the Market's first scene: a child who woke Talon first comes to it late, bug 996)
    "Goto_HyruleCastle": {("Goto_HyruleCastle", "Step02_01"): "Step02_01", (DOOR, "Step01"): "Ready"},
    DOOR: {(DOOR, "Step02"): "Step01", (FIRE, "KakarikoVillageNpc"): "KakarikoVillageNpc",
           (DOOR, "Step2_1"): "Step2_1", (DOOR, "Step2_2"): "Step2_2", (DOOR, "Step03"): "Step03"},
}
ARRIVAL = {"DefaultBootEvent": "DefaultBootEvent", "Dm_SY_BancChangeArrive": "EntryPoint0"}
PROGRESS = "EventExecuteProgressChallengeStep"


def entry(R):
    paths = {name: f"{R.SCENE_FLOWS}/{name}.bfevfl.zs" for name in (*ORDER, *ARRIVAL)}
    return ("door_story", list(paths.values()),
            lambda fs: {p: patch(R.evfl_module(), name, fs[p]) for name, p in paths.items()})


def patch(ev, name, raw):
    flow = ev.EventFlow()
    flow.read(raw)
    fc = flow.flowchart
    if not fc or fc.name != name or any(e.name.startswith("WWDoor") for e in fc.events):
        raise ValueError(f"unexpected or already patched story flow {name}")

    def node(data, kind, operation, **params):
        actor = next((a for a in fc.actors if a.identifier.name == kind and not a.identifier.sub_name), None)
        if actor is None:
            actor = ev.Actor()
            actor.identifier = ev.ActorIdentifier(kind)
            actor.params = copy.deepcopy(fc.actors[0].params)
            actor.params.data["EventMemberCreateMethod"] = 0
            actor.concurrent_clips = fc.actors[0].concurrent_clips
            fc.actors.append(actor)
        action = isinstance(data, ev.ActionEvent)
        ops = actor.actions if action else actor.queries
        op = next((h for h in ops if h.v == operation), None)
        if op is None:
            op = ev.common.StringHolder(operation)
            ops.append(op)
        event = ev.Event()
        event.name = f"WWDoor{len(fc.events)}"
        event.data = data
        data.actor.v = actor
        (data.actor_action if action else data.actor_query).v = op
        data.params = ev.Container()
        data.params.data.update(params)
        fc.events.append(event)
        return event

    def ask(flag, yes, no):
        exp = flag.endswith("_Exp")
        event = node(ev.SwitchEvent(), "GameDataActor", "EventQueryIsGameDataBool" + ("Exp" if exp else ""),
                     GameDataName=flag, **({} if exp else {"Index": -1}))
        for arm, dest in enumerate((yes, no)):
            if dest is not None:
                event.data.cases[arm] = ev.util.RequiredIndex()
                event.data.cases[arm].v = dest
        return event

    def advance(quest, target, resume):
        event = node(ev.ActionEvent(), "ChallengeSystemActor", PROGRESS, ChallengeName=quest,
                     StepName=target, IsWaitEnd=True, IsIgnoreCompletedChallenge=True,
                     IsIgnoreChallengeProgressUI=True)
        event.data.nxt.v = resume
        return event

    def after_lesson(proceed, resume):
        # Before meeting Zelda or while awaiting Impa, neither a stone
        # exit nor arrival recovery may retire the lesson. Later story
        # progress is sufficient even if an older save lacks its flag.
        lesson = ask("HavePlayedEvent.Dm_MelodyGet_Zelda", proceed, resume)
        return ask("DoorOfTime_IsAfter_Step01_Exp", proceed, lesson)

    def protect(request, flag, stone_step=None):
        # Recompute incoming edges so adjacent requests cannot bypass a guard.
        edges = [p.main_event for p in fc.entry_points]
        for e in fc.events:
            d = e.data
            edges.extend(getattr(d, k) for k in ("nxt", "join") if hasattr(d, k))
            edges.extend(getattr(d, "forks", []))
            edges.extend(getattr(d, "cases", {}).values())
        incoming = [link for link in edges if link.v is request]
        if not incoming:
            raise ValueError(f"{name}: unreachable request {request.name}")
        guard = ask(flag, request.data.nxt.v, request)
        if stone_step == "Step03":
            # Closing the bridge would put Impa out of reach. Leave both
            # the bridge and count alone until her lesson can be completed.
            bridge = request.data.nxt.v
            if not bridge or bridge.name != "Event77" or bridge.data.params.data.get("GameDataName") != "IsHyruleFieldBridgeClose":
                raise ValueError("unexpected bridge setter after stone request")
            reset = bridge.data.nxt.v
            if not reset or reset.name != "Event4" or reset.data.params.data.get("GameDataName") != "DoorOfTime_GetStoneCount":
                raise ValueError("unexpected stone count reset")
            # A late exit must also bypass the now-obsolete bridge write.
            if reset.data.nxt.v is not None:
                raise ValueError("unexpected event after stone reset")
            del guard.data.cases[0]
            guard = after_lesson(guard, reset.data.nxt.v)
        elif stone_step in ("Step2_1", "Step2_2"):
            # Keep the first stone counted without retiring Impa's talk.
            guard = after_lesson(guard, request.data.nxt.v)
        for link in incoming:
            link.v = guard

    for (quest, target), limit in ORDER.get(name, {}).items():
        matches = [e for e in fc.events if isinstance(e.data, ev.ActionEvent)
                   and e.data.actor_action.v.v == PROGRESS and e.data.params
                   and e.data.params.data.get("ChallengeName") == quest
                   and e.data.params.data.get("StepName") == target]
        if len(matches) != (2 if name == ARRIVE else 1):
            raise ValueError(f"{name}: unexpected request count for {quest} {target}")
        flag = f"{quest}_IsAfter_{limit}_Exp" if limit else f"{quest}_IsCompleted_Exp"
        for request in matches:
            protect(request, flag, target if quest == DOOR else None)

    if name == EXIT:
        # These counts precede completion. Fire and Shadow already test
        # completion before entering their own count paths. Spirit completes
        # before counting, so testing completion there loses the first count.
        for event_name, sage in (("Event251", "Forest"), ("Event252", "Water")):
            counter, = [e for e in fc.events if e.name == event_name]
            if (not isinstance(counter.data, ev.ActionEvent)
                    or counter.data.actor_action.v.v != "EventTriggerAddOrSubGameDataInt"
                    or counter.data.params.data.get("GameDataName") != "AllSage_AwakeSageCount"):
                raise ValueError(f"unexpected counter at {event_name}")
            protect(counter, f"SageOf{sage}_IsCompleted_Exp")

    if name in ARRIVAL:
        start, = [p.main_event for p in fc.entry_points if p.name == ARRIVAL[name]]
        resume = start.v
        if not resume:
            raise ValueError(f"{name}: empty arrival flow")

        def repair(previous, target):
            return ask(f"{DOOR}_IsAfter_{previous}_Exp", resume, advance(DOOR, target, resume))

        # Choose the furthest confirmed milestone. Never write a seen flag.
        stones = ask("Get_StoneOfWater_IsCompleted_Exp", after_lesson(repair("Step2_2", "Step03"), resume), resume)
        fire_done = FIRE + "_IsCompleted_Exp"
        ruby = "HavePlayedEvent.Dm_DeathMtTrail_0025"
        won = "HavePlayedEvent.Get_StoneOfFire_Complete"
        both = ask(fire_done, stones, ask(ruby, stones, ask(won, stones, resume)))
        escape = ask("HavePlayedEvent.Dm_HrlField_0060", repair("Step03", "Step04"), both)
        moat = ask("HavePlayedEvent.Dm_MelodyGet_Time", repair("Step04", "Step05"), escape)
        # Open and By song can set the door flag without the story altar.
        altar = ask("HavePlayedEvent.Dm_TimeTemple_0010",
                    ask("HavePlayedEvent.Dm_TimeTemple_0040", moat, repair("Step05", "Step06")), moat)
        door = ask("Market_Child_TimeTempleDoor_Opened", altar, moat)
        restore = advance(FIRE, "Complete", door)
        recover = ask(fire_done, door, ask(ruby, restore, ask(won, restore, door)))
        # The old Deku exit could rewind the castle quest after the owl.
        # Recover only that step, never a fresh quest or a later visit.
        # Once Talon has left, his scene cannot repeat the Step04 request.
        castle = ask("HavePlayedEvent.Dm_HrlCastle_0020",
                     advance("Goto_HyruleCastle", "Step04", recover),
                     advance("Goto_HyruleCastle", "Step02", recover))
        forest = ask("Get_StoneOfForest_IsCompleted_Exp", castle, recover)
        owl = ask("HavePlayedEvent.Dm_HrlField_0010", forest, recover)
        # The Market's first scene could put the quest back after Talon had left (bug 996).
        fallen = ask("Goto_HyruleCastle_IsAfter_Step03_02_Exp", recover,
                     ask("HavePlayedEvent.Dm_HrlCastle_0020", advance("Goto_HyruleCastle", "Step04", recover), recover))
        before_owl = ask("Goto_HyruleCastle_IsAfter_Step01_Exp", fallen, owl)
        start.v = ask("Goto_HyruleCastle_IsAfter_Ready_Exp", before_owl, recover)

    result = io.BytesIO()
    flow.write(result)
    return result.getvalue()
