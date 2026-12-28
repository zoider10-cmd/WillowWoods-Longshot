"""make_fixes' patches through the strict writer (strict_patch.py): every patch that can be made strict is, with the
SAME result as today's writer (lspatch.make) makes, byte for byte; the rest are listed with the reason and keep
today's patch, unchanged, so nothing the game reads changes here (a patch that is not strict still fails the release
gate's patch rules, as it does today: that is the open work, not hidden).

A patch is made strict when its result is an edit of the game's file, not a rewrite of it:
- the result is not shorter than the game's file;
- the bytes that differ inside the game's length are few (at most REWRITE_SHARE of it): each run of them (runs fewer
  than GAP equal bytes apart joined) is a named changed field, its old and new bytes in the ledger;
- what the result adds past the game's length is one appended structure (for an event flow, the data and then its
  new relocation table, the old table kept in place: the scanner's relocation rule); never a structure as big as
  WHOLE_SHARE of the game's file (a whole flow appended again is a rewrite in disguise, and refused).
A rewrite (an event flow re-serialized whole, every structure moved; a pack or table written anew) cannot be made
strict with the same bytes: only writing the fix itself append-only (strict_patch.FlowAppend) can, and that makes
other bytes, so it needs a game run. Those are listed, never re-expressed here (evfl_rebase_append is not used).

    plan(rel, original, result, owners) -> (changed, appended) or raises NotStrict(reason)
    write_all(items, romfs, log, evfl=None, names=None) -> ({rel: (patch, ledger, report)}, {rel: (patch, reason)},
                                                            {rel: result})
        items: [(rel, original, result, owners)]; romfs: the game's romfs (decoded and scanned whole, read only);
        names: {rel: the names reviewed for that patch's stored bytes} (scan_shipped.read_patch_names, owner 12-20, names)

A story flow the fix rewrites whole and that tools/flow_append.py's READY lists (each proven one by one: its result
reads back exactly as the fix, Longshot 4.2's own reader takes it, its stored bytes are in no game file) is written
append-only instead (`flow_append.build`, given the evfl library): the game's flow kept byte for byte, the fix's
structures after it. That result has other bytes than today's (the same flow, its structures in other places), so
it is returned in the third dict: what the game is served for that file now, and what a game run must check.
A pack tools/sarc_append.py's READY lists (owner 12-20, moved ranges) is written the same way: the game's bytes moved, never stored, each
move a named moved range of the ledger, the fix's members the same.
"""
import struct

import lspatch
import strict_patch as SP

GAP = 8              # equal bytes between two changed runs that still make one field (copied in place either way)
REWRITE_SHARE = 0.10  # past this share of the game's bytes changed, the result is a rewrite, not an edit
WHOLE_SHARE = 0.25   # an appended structure this big against the game's file is a whole file appended again


class NotStrict(ValueError):
    pass


def _diff_runs(a, b, n):
    """[(start, end)] of the runs of differing bytes in a[:n] and b[:n], runs fewer than GAP equal bytes apart joined"""
    out = []
    step = 4096
    for s in range(0, n, step):
        e = min(n, s + step)
        if a[s:e] == b[s:e]:
            continue
        for i in range(s, e):
            if a[i] != b[i]:
                if out and i - out[-1][1] < GAP:
                    out[-1][1] = i + 1
                else:
                    out.append([i, i + 1])
    return [(s, e) for s, e in out]


def plan(rel, original, result, owners):
    """(changed, appended) naming every byte the result changes or adds, or NotStrict with why it is a rewrite"""
    o, r = bytes(original), bytes(result)
    olen, rlen = len(o), len(r)
    who = "+".join(sorted(owners)) or "fix"
    if rlen < olen:
        raise NotStrict("the result is %d bytes shorter than the game's file: written anew, not edited" % (olen - rlen))
    runs = _diff_runs(o, r, olen)
    differ = sum(1 for s, e in runs for i in range(s, e) if o[i] != r[i])
    if differ > REWRITE_SHARE * olen:
        raise NotStrict("%d of the game's %d bytes differ in place (%.0f%%): written anew (its structures moved), "
                        "not edited" % (differ, olen, 100.0 * differ / max(1, olen)))
    changed = [{"name": "%s.field@0x%x" % (who, s), "offset": s, "size": e - s,
                "why": "bytes %s changes in the game's file" % who} for s, e in runs]
    appended = []
    if o[:8] == SP.EVFL:
        t0 = struct.unpack_from("<I", o, SP.HDR_RELT)[0]
        t1 = struct.unpack_from("<I", r, SP.HDR_RELT)[0]
        if rlen == olen:
            if t1 != t0:
                raise NotStrict("an event flow of the same length with its relocation table moved")
        else:
            if r[t0:olen] != o[t0:olen] or t1 < olen:
                raise NotStrict("an event flow re-serialized whole: its relocation table is not kept in place and "
                                "the new one is not appended (only an append-only rewrite of the fix, FlowAppend, "
                                "can make it strict, with other bytes)")
            if t1 > olen:
                appended.append({"name": "%s.appended" % who, "offset": olen, "size": t1 - olen, "align": 8,
                                 "why": "the structures %s adds to the flow" % who})
            appended.append({"name": "relocation_table", "offset": t1, "size": rlen - t1, "align": 8,
                             "why": "the new relocation table: the game's pointers and the added ones"})
    elif rlen > olen:
        appended.append({"name": "%s.appended" % who, "offset": olen, "size": rlen - olen, "align": 1,
                         "why": "the bytes %s adds after the game's file" % who})
    big = whole_structures({"appended": appended}, olen)
    if big:
        raise NotStrict("an appended structure as big as a whole file: %s" % ", ".join(big))
    return changed, appended


def whole_structures(ledger, olen):
    """names of the ledger's appended structures of WHOLE_SHARE or more of the game's file (and 1 KiB or more)"""
    return [a.get("name", "?") for a in ledger.get("appended", ())
            if int(a["size"]) >= 1024 and int(a["size"]) >= WHOLE_SHARE * olen]


def write_all(items, romfs, log=print, workers=2, evfl=None, names=None, source=None, listed=frozenset(), scan=True):
    """({rel: (patch, ledger, report)} strict, {rel: (patch, reason)} not strict: today's lspatch.make patch,
    {rel: result} the append-only flows' results). Every strict patch is checked to make exactly its result
    (strict_patch.apply, the 4.2 apply step, and lspatch.apply): `result`, or for an append-only flow its own result,
    checked to read back exactly as `result` (flow_append.same); its stored bytes checked against the whole game
    (strict_patch.write_checked), beside `source` (our shipped source) as the release gate judges it, with `listed`
    (the names list's names for our text). `scan` False: no look at the game (romfs unused): the bytes a pass that
    finds nothing leaves, and no `whole_game` in the reports; the release's scan is then the first to judge them."""
    jobs, rels, legacy, appended_flows = [], [], {}, {}
    for rel, original, result, owners in items:
        moved = []
        try:
            changed, appended = plan(rel, original, result, owners)
            SP.write(original, result, rel, changed, appended)   # (refusals per patch, before the whole-game pass)
        except NotStrict as e:
            made = append_only(rel, original, result, evfl, log)
            if made is None:
                legacy[rel] = (lspatch.make(original, result), str(e))
                continue
            result, changed, appended = made[:3]
            moved = made[3] if len(made) > 3 else []
            appended_flows[rel] = result
        except SP.Refused as e:
            legacy[rel] = (lspatch.make(original, result), "the strict writer refuses it: " + "; ".join(e.reasons))
            continue
        extra = {}
        if moved:
            extra["moved"] = moved
        if names and names.get(rel):
            extra["names"] = names[rel]
        jobs.append((bytes(original), bytes(result), rel, changed, appended, ()) + ((extra,) if extra else ()))
        rels.append(rel)
    log("strict: %d patches to write, %d kept as today's (not strict)" % (len(jobs), len(legacy)))
    strict = {}
    if jobs:
        if scan:
            outs = SP.write_checked(jobs, romfs, workers=workers, log=log, source=source, listed=listed)
        else:   # (as write_checked's first pass writes them, before it scans)
            outs = [SP.write(o, r, rel, ch, ap, corpus=[], avoid=[], **(more[0] if more else {}))
                    for o, r, rel, ch, ap, _, *more in jobs]
        for rel, (o, r, *_), (patch, ledger, report) in zip(rels, jobs, outs):
            if SP.apply(o, patch) != r or lspatch.apply(o, patch) != r:
                raise SystemExit("%s: the strict patch does not make today's result" % rel)
            big = whole_structures(ledger, len(o))
            if big:
                raise SystemExit("%s: a whole structure appended: %s" % (rel, ", ".join(big)))
            if rel in appended_flows:
                report["append_only"] = True
            strict[rel] = (patch, ledger, report)
    return strict, legacy, appended_flows


def append_only(rel, original, result, evfl, log):
    """(result, changed, appended) of the fix written append-only when the strict writer takes it: a story flow
    tools/flow_append.py's READY lists, or a BYML file tools/byml_append.py's READY lists (the game's bytes kept, slots
    changed in place, new containers after them); else None (today's patch is kept)"""
    if original[:2] == b"YB":
        return byml_only(rel, original, result, log)
    if original[:4] == b"SARC":
        return sarc_only(rel, original, result, log)
    if evfl is None or original[:8] != SP.EVFL:
        return None
    import flow_append as FA
    name = rel.split("/")[-1].split(".")[0]
    if name not in FA.READY and name not in FA.WHOLE_READY:
        return None
    try:
        if name in FA.WHOLE_READY:   # (a flow of the fix's own on the flow its alias copies: tools/epona_alias.py)
            made, changed, appended, _ = FA.build_whole(evfl, original, result)
        else:
            made, changed, appended, _ = FA.build(evfl, original, result)
        SP.write(original, made, rel, changed, appended)
    except (FA.NotAppendable, SP.Refused) as e:
        log("%s: not written append-only: %s" % (rel, "; ".join(e.reasons[:3])))
        return None
    if FA.same(evfl, made, result) or FA.unchanged_outside(original, made, changed):
        raise SystemExit("%s: the append-only flow is not the fix's" % rel)
    log("%s: written append-only (%d structures after the game's)" % (rel, len(appended)))
    return made, changed, appended


def sarc_only(rel, original, result, log):
    """(result, changed, appended, moved) of a pack tools/sarc_append.py's READY lists, its members added by moving the
    game's bytes (owner 12-20, moved ranges); None when it is not listed or cannot be (today's patch is kept)"""
    import sarc_append as SA
    if rel not in SA.READY:
        return None
    try:
        made, changed, appended, moved, report = SA.build(original, result)
        SP.write(original, made, rel, changed, appended, moved=moved)
    except (SA.NotAppendable, SP.Refused) as e:
        log("%s: not written with moved ranges: %s" % (rel, e))
        return None
    if SA.members(made) != SA.members(result):
        raise SystemExit("%s: the pack made does not hold the fix's members" % rel)
    big = whole_structures({"appended": appended}, len(original))
    if big:
        log("%s: not written with moved ranges: a whole structure appended: %s" % (rel, ", ".join(big)))
        return None
    log("%s: written with %d moved ranges (%d bytes moved by %d, none stored), %d fields, %d members added"
        % (rel, len(moved), report["moved"], report["shift"], len(changed), len(report["new"])))
    return made, changed, appended, moved


def byml_only(rel, original, result, log):
    """a BYML file of tools/byml_append.py's READY written append-only and through the strict writer's plan; None
    when it is not listed or cannot be (today's patch is kept)"""
    import byml_append as BA
    if rel not in BA.READY:
        return None
    try:
        made, report = BA.build(original, result)
        changed, appended = plan(rel, original, made, ["byml_append"])
        SP.write(original, made, rel, changed, appended)
    except (BA.NotAppendable, NotStrict, SP.Refused) as e:
        log("%s: not written append-only: %s" % (rel, e))
        return None
    if not BA.same(made, result):
        raise SystemExit("%s: the append-only BYML is not the fix's" % rel)
    log("%s: written append-only (%d slots changed in place, %d arrays permuted, %d containers after the game's)"
        % (rel, len(report["in_place"]), len(report["permuted"]), len(report["appended"])))
    return made, changed, appended
