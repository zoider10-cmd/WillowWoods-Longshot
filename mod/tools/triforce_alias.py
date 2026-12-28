"""Triforce Hunt's ending: the flow of our own event WillowTriforceWin, served as an alias of the
game's Defeat_Ganon flow and a patch of that flow's ORIGINAL bytes, made on the player's PC as Epona's own event is
(tools/epona_alias.py). Nothing of the game is stored: the patch is written whole on Defeat_Ganon's bytes
(tools/flow_append.py build_whole, WHOLE_READY), every text and value pointing into the player's own copy; the only text
it adds is our event's name.

The event is Willow Woods' (rando_seed.py at ef7532a2, triforce_win_flow, worked on 12-03 and in the first port on
12-06): what follows Ganon's fall in the game's own flow, four of its steps, each the game's own with its settings: the
staff roll's table loaded, the ending (Dm_Ending_0000), the credits (Dm_StaffCredit_0000), and the map change to the
credits' second half. src/content.ts declares the alias whenever fixes.json says triforceAlias (one prepared set serves
every seed: the file is inert until something asks for the event), and the rows and the arrival's check that ask for it
on a Triforce Hunt seed only (src/triforce.ts).

    item(R, ganon) -> (TARGET, ganon, own flow, ["triforce_win"])   for make_fixes.py's strict writer

Nothing here reads the game: the caller passes the bytes.
"""

SOURCE = "Event/EventFlow/Defeat_Ganon.bfevfl.zs"
EVENT = "WillowTriforceWin"
TARGET = "Event/EventFlow/%s.bfevfl.zs" % EVENT
FIX = "triforce_win"
# (the four steps, in order: the action of each, the scene the two transitions play)
STEPS = ("EventTriggerRequestLoadStaffRollTable", "EventTransition", "EventTransition", "EventReserveBancChange")
SCENES = ("Dm_Ending_0000", "Dm_StaffCredit_0000")


def check_source(R):
    """the frozen seed maker names the same files and event as src/content.ts and this file (ValueError if not)"""
    for name, mine, theirs in (("the base flow", SOURCE, getattr(R, "GANON_FLOW", None)),
                               ("the event's flow", TARGET, getattr(R, "TRIFORCE_WIN_FLOW", None)),
                               ("the event", EVENT, getattr(R, "TRIFORCE_WIN_EVENT", None)),
                               ("the scenes", SCENES, tuple(getattr(R, "TRIFORCE_WIN_SCENES", ()) or ()))):
        if mine != theirs:
            raise ValueError("Triforce Hunt: %s is %r in the seed maker, %r here" % (name, theirs, mine))


def check_flow(evfl, own):
    """[] when `own` (bytes) is exactly the ending event: one flowchart named EVENT, one entry point of that name on
    the first of four steps that are STEPS in that order, the transitions playing SCENES, the last step ending it, and
    no actor the steps do not use; else what is wrong. Strict: anything else is refused."""
    flow = evfl.EventFlow()
    try:
        flow.read(own)
    except Exception as e:   # (the library's own errors are of many kinds)
        return ["not a flow the library reads: %s" % e]
    f = flow.flowchart
    out = []
    if f is None or f.name != EVENT or flow.name != EVENT:
        return ["the flowchart is not %s" % EVENT]
    if [p.name for p in f.entry_points] != [EVENT]:
        out.append("entry points %s, not [%s]" % ([p.name for p in f.entry_points], EVENT))
    if len(f.events) != len(STEPS):
        return out + ["%d events, not %d" % (len(f.events), len(STEPS))]
    first = f.entry_points[0].main_event.v if f.entry_points else None
    if first is not f.events[0]:
        out.append("the entry point does not start at the first step")
    if f.entry_points and (f.entry_points[0].variable_defs or f.entry_points[0]._sub_flow_event_indices):
        out.append("the entry point has variables or subflows")
    scenes = []
    for k, (e, want) in enumerate(zip(f.events, STEPS)):
        d = e.data
        if not isinstance(d, evfl.ActionEvent) or d.actor_action.v is None or d.actor_action.v.v != want:
            out.append("step %d is not %s" % (k + 1, want))
            continue
        nxt = d.nxt.v if d.nxt is not None else None
        if k + 1 < len(STEPS) and nxt is not f.events[k + 1]:
            out.append("step %d does not go on to step %d" % (k + 1, k + 2))
        if k + 1 == len(STEPS) and nxt is not None:
            out.append("the last step goes on")
        if want == "EventTransition":
            scenes.append(d.params.data.get("EventName") if d.params is not None else None)
    if tuple(scenes) != SCENES:
        out.append("the transitions play %s, not %s" % (scenes, list(SCENES)))
    used = {id(e.data.actor.v) for e in f.events if isinstance(e.data, evfl.ActionEvent)}
    if any(id(a) not in used for a in f.actors):
        out.append("an actor no step uses")
    return out


def item(R, ganon):
    """(TARGET, the game's Defeat_Ganon, the event's flow, owners): the event made by the frozen seed maker's own
    triforce_win_flow from the game's ORIGINAL flow (never a fixed copy: the alias serves the original), then checked
    (check_flow). ValueError when either says no."""
    check_source(R)
    own = R.triforce_win_flow(ganon)
    bad = check_flow(R.evfl_module(), own)
    if bad:
        raise ValueError("Triforce Hunt's ending: " + "; ".join(bad))
    return (TARGET, ganon, own, [FIX])
