# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Clock lab: a read-only hunt for what the save holds about the game clock and cheat use, so the "Pause time of day"
effect can be had without the cheat (a cheat turns saving off for the session; that lock is in the game, not the save).

Leads (2026-12-12), each one unproven until a real save shows it:
  * Clock speed. GTA V's SimpleVariables saved MillisecondsPerGameMinute and LastClockTick next to GameClockHour,
    moneyCheated, PlayerFlags and SpGameIdHigh, and GTA VI's SimpleVariables keeps those last names. The game still has
    GET_/SET_MILLISECONDS_PER_GAME_MINUTE. One game minute is 6 real seconds, so a saved 6000 is the tell.
  * A held clock. Update 1.003 "fixed an issue in Chapter 2 that resulted in the time of day not progressing": a state
    that froze the clock with no cheat and stayed with the save. ScriptTimeOfDayCheckpoint is the likely home.
  * Cheat use. The game checks a stat named cheatsactive (0x27aea10d) and a session flag (EizoVoid's PS5 patch turns
    both off in the game's code). Stats are saved, so the report says whether this save lists it.

read(b) lists every value of the clock sections, marks candidates, and says where the cheat marks stand. Nothing here
writes: the page turns a candidate into an ordinary Save data edit (savebrowse.apply), which checks the old value.
"""
import itertools

import jsonedit as je
import money
import savebrowse

SIMPLE, PERSIST, TOD, EFFECT, TIMERS, SPAWN = 0x765fb4e3, 0x5399d3f4, 0xded7dcd6, 0x1f85d07f, 0x82d20a80, 0xec2a7ce9
SECTIONS = [(SIMPLE, 'simple', 'Clock and basics (SimpleVariables)', 400),
            (TOD, 'tod', 'Time of day checkpoint (ScriptTimeOfDayCheckpoint)', 400),
            (PERSIST, 'persist', 'Clock copy (Persistence)', 250),
            (SPAWN, 'spawn', 'Last time and weather (ScriptInitialSpawn)', 120),
            (EFFECT, 'effect', 'Running effects (ScriptItemEffect)', 200),
            (TIMERS, 'timers', 'Timers (ScriptCachedTimer)', 120)]
HUNT = {SIMPLE, TOD, PERSIST, SPAWN}             # where a candidate may be
MAX_ARRAY = 16
CHEATS_ACTIVE = 0x27aea10d                       # joaat('cheatsactive'): the stat the game's cheat lock reads
RATES = {6000: 'one game minute is 6 real seconds, the normal speed', 2000: 'GTA V’s normal speed',
         1000: 'a round clock speed'}
ENV_CHEATS = ('Pause Time of Day', 'Move Time Forward', 'Cycle Weather')


def joaat(s):
    h = 0
    for c in s.encode():
        h = (h + c) & 0xffffffff
        h = (h + (h << 10)) & 0xffffffff
        h ^= h >> 6
    h = (h + (h << 3)) & 0xffffffff
    h ^= h >> 11
    return (h + (h << 15)) & 0xffffffff


def _guesses():
    """{hash: (name, kind)} for key names a clock speed ('rate'), a held clock ('hold') or a cheat mark ('cheat')
    might have, in the styles the save's known keys use (GameClockHour, moneyCheated, bRadioOn, m_x)."""
    rate = ['MillisecondsPerGameMinute', 'MsPerGameMinute', 'MilliSecondsPerGameMinute', 'MillisecondsPerMinute',
            'SecondsPerGameMinute', 'GameMinuteMs', 'GameMinuteLength', 'GameMinuteDuration', 'ClockRate', 'ClockSpeed',
            'ClockScale', 'ClockTimeScale', 'TimeScale', 'TimeRate', 'TimeSpeed', 'TimeOfDayRate', 'TimeOfDayScale',
            'TimeOfDaySpeed', 'DayLength', 'DayDuration', 'DayLengthMinutes', 'LastClockTick', 'ClockTick',
            'TimeMultiplier', 'ClockMultiplier', 'GameClockRate', 'GameClockSpeed', 'GameClockScale']
    hold = ['ClockPaused', 'IsClockPaused', 'ClockIsPaused', 'PauseClock', 'Paused', 'IsPaused', 'TimePaused',
            'IsTimePaused', 'TimeOfDayPaused', 'IsTimeOfDayPaused', 'PauseTimeOfDay', 'TimeOfDayLocked',
            'LockTimeOfDay', 'TimeLocked', 'ClockLocked', 'FreezeTime', 'TimeFrozen', 'ClockFrozen', 'FreezeClock',
            'TimeOfDayFrozen', 'FreezeTimeOfDay', 'HoldTimeOfDay', 'TimeOfDayHeld', 'OverrideTimeOfDay',
            'TimeOfDayOverride', 'TimeOverride', 'ClockOverride', 'IsActive', 'Active', 'Enabled', 'IsEnabled',
            'Locked', 'IsLocked', 'Frozen', 'Hold', 'Override', 'PausedByScript', 'ScriptPaused', 'ClockMode']
    cheat = ['HasCheated', 'Cheated', 'CheatsActive', 'CheatsUsed', 'CheatUsed', 'CheatActive', 'CheatsEnabled',
             'HasUsedCheats', 'UsedCheats', 'CheatsActivated', 'SavingDisabled', 'DisableSaving', 'SaveDisabled',
             'AutosaveDisabled', 'CheatSession', 'ActiveCheats', 'CheatFlags', 'CheatState', 'CheatStates']
    out = {}
    for kind, names in (('rate', rate), ('hold', hold), ('cheat', cheat)):
        for n, pre in itertools.product(names, ('', 'm_', 'b', 'm_b', 'i', 'f', 'u', 'n', 'Is', 'Game', 'Last', 'Saved')):
            for v in {pre + n, pre + n[0].lower() + n[1:], (pre + n).lower()}:
                out.setdefault(joaat(v), (v, kind))
    return out


GUESSES = _guesses()
WHY = {'rate': 'the name fits a clock speed', 'hold': 'the name fits a held clock', 'cheat': 'the name fits a cheat mark'}


def _key_hash(k):
    m = savebrowse._HEX.match(k) if isinstance(k, str) else None
    return int(m.group(1), 16) if m else None


def _lab(path):
    return ' / '.join(str(savebrowse.label(x)) if isinstance(x, str) else '[%d]' % x for x in path[1:]
                      if x not in ('$data', '$content')) or str(savebrowse.label(path[-1]))


def _walk(txt, path, out, budget):
    for k, raw in je.members(txt, path):
        if len(out) >= budget:
            return
        p = list(path) + [k]
        kind = savebrowse._kind(raw)
        if kind in ('object', 'array'):
            kids = je.members(raw)
            if kind == 'array' and len(kids) > MAX_ARRAY and all(savebrowse._kind(r) not in ('object', 'array') for _, r in kids):
                out.append({'path': p, 'label': _lab(p), 'kind': 'array', 'count': len(kids),
                            'first': [r.decode('utf-8', 'replace')[:40] for _, r in kids[:MAX_ARRAY]]})
                continue
            _walk(txt, p, out, budget)
        else:
            out.append({'path': p, 'label': _lab(p), 'kind': kind, 'raw': raw.decode('utf-8', 'replace')[:120]})


def _candidates(sec, leaves, clock_keys):
    """Leaves worth a test, best first: a guessed name, a value that reads like a clock speed, a true/false switch."""
    found = []
    for l in leaves:
        if l['kind'] not in ('int', 'float', 'bool'):
            continue
        keys = [x for x in l['path'] if isinstance(x, str)]
        last = keys[-1] if keys else None
        if last in clock_keys:
            continue
        guess = next((GUESSES[h] for h in map(_key_hash, reversed(keys)) if h in GUESSES), None)
        why = kind = None
        if guess:
            kind, why = guess[1], '%s (%s)' % (WHY[guess[1]], guess[0])
        elif l['kind'] in ('int', 'float'):
            try:
                v = float(l['raw'])
            except ValueError:
                continue
            if v in RATES and sec in (SIMPLE, PERSIST):
                kind, why = 'rate', 'holds %d: %s' % (v, RATES[v])
        elif sec in (SIMPLE, TOD):
            kind, why = 'hold', 'a true/false switch in a clock section'
        if kind:
            found.append({'section': '%08x' % sec, 'path': l['path'], 'label': l['label'], 'kind': l['kind'],
                          'raw': l['raw'], 'lead': kind, 'why': why, 'named': bool(guess)})
    return found


def _cheat_marks(b):
    """Where the save's own cheat marks stand; each part None when it can't be read."""
    out = {'moneyCheated': None, 'cheatsActiveStat': None, 'stats': [], 'unlocks': [], 'storyFlag': None}
    try:
        ents, secs, _, _, _ = money._load(b)
        simple = secs[money._sec(ents, SIMPLE)]
        out['moneyCheated'] = je.get(simple, ['$0x7a47cb05', '$0x%08x' % SIMPLE, '$0xa3808255']).decode('utf-8', 'replace')
    except Exception:
        pass
    try:
        import savedit
        ents, secs, _, _, _ = money._load(b)
        groups, tables = savedit.stat_rows(secs[money._sec(ents, money.SEC_STAT)])
        names = savedit.table_names(tables)
        out['cheatsActiveStat'] = CHEATS_ACTIVE in tables['base']
        want = {i: (n or '%08x' % tables['base'][i]) for i, n in enumerate(names['base'])
                if tables['base'][i] == CHEATS_ACTIVE or (n and ('cheat' in n or n in ('autosaved', 'manualsaved')))}
        for g, G in groups.items():
            for bi, qi, oi, v in zip(G['base'], G['qual'], G['owner'], G['value']):
                if bi in want:
                    out['stats'].append({'stat': 'cheatsactive' if tables['base'][bi] == CHEATS_ACTIVE else want[bi],
                                         'qualifier': names['qual'][qi] if qi < len(names['qual']) else None,
                                         'owner': names['owner'][oi] if oi < len(names['owner']) else None,
                                         'type': G['type'], 'value': v})
    except Exception:
        pass
    try:
        import challenges
        c = challenges.read_cheats(b)
        out['unlocks'] = [{'name': x['name'], 'unlocked': x['unlocked'], 'state': x['state']} for x in c['cheats']
                          if x['name'] in ENV_CHEATS]
        out['storyFlag'] = c.get('storyFlag')
    except Exception:
        pass
    return out


def read(b):
    ents, secs, _, _, _ = money._load(b)
    clock_keys = set()
    clock = None
    try:
        import world
        clock = world.read(b)['clock']
        clock_keys = set(world.K.values())
    except Exception:
        pass
    out, cands = [], []
    for h, sid, name, budget in SECTIONS:
        row = {'id': sid, 'section': '%08x' % h, 'name': name}
        try:
            txt = secs[money._sec(ents, h)]
        except Exception:
            out.append({**row, 'missing': True})
            continue
        leaves = []
        try:
            _walk(txt, (), leaves, budget)
        except Exception as e:                     # a layout this reader doesn't follow: say so, show nothing
            out.append({**row, 'problem': type(e).__name__})
            continue
        out.append({**row, 'size': len(txt), 'leaves': leaves, 'cut': len(leaves) >= budget})
        if h in HUNT:
            cands += _candidates(h, leaves, clock_keys)
    order = {'rate': 0, 'hold': 1, 'cheat': 2}
    cands.sort(key=lambda c: (order[c['lead']], not c['named']))
    return {'feature': 'extrasClock', 'clock': clock, 'candidates': cands[:60], 'cheatMarks': _cheat_marks(b),
            'sections': out}


# ---------------------------------------------------------------- cheat state bits (EXPERIMENTAL write)
# Each unlock id has a one-byte state of bit flags (weaponunlocks.py: 0, 1, 2, 5, 6, 9, 11, 13, 14, 15, 18, 30 are seen;
# a cheat is unlocked by 2). No save can ever show a cheat that is ON, because the game won't save while one is, so
# whether a higher bit means "on" has never been seen. This sets a cheat's whole state byte to find out.
def cheat_states(b):
    import challenges as ch
    import featurelib as fl
    found, lists = ch._unlock_lists(fl.Save(b))
    seen = {}
    for _, toks in lists.values():
        for t in toks:
            seen[t.decode()] = seen.get(t.decode(), 0) + 1
    return {'cheats': [{'name': name, 'id': fl.hexid(u), 'state': found[u][2]} for name, u, _, _ in ch.cheatdata.CHEATS],
            'storyFlag': found[ch.MARKER][2], 'statesSeen': dict(sorted(seen.items(), key=lambda kv: int(kv[0])))}


def apply(b, edit):
    """edit: {'experimental': True, 'cheatStates': {unlock id hex: state 0..255}} -> (bytes, log)."""
    import json
    import challenges as ch
    import featurelib as fl
    want = edit.get('cheatStates') if isinstance(edit, dict) else None
    if not isinstance(want, dict) or not want or edit.get('experimental') is not True or set(edit) - {'experimental', 'cheatStates'}:
        raise fl.FeatureError('bad_request')
    s = fl.Save(b)
    found, lists = ch._unlock_lists(s)
    names = {u: n for n, u, _, _ in ch.cheatdata.CHEATS}
    names[ch.MARKER] = 'Cheats before the ending'
    per, log = {}, []
    for k, v in want.items():
        try:
            u = int(str(k), 16)
        except ValueError:
            raise fl.FeatureError('bad_request')
        if u not in names or isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 255:
            raise fl.FeatureError('bad_request')
        n, pos, old = found[u]
        if old != v:
            per.setdefault(n, []).append((pos, old, v))
            log.append({'what': 'extras', 'label': 'Clock lab: state of ' + names[u], 'from': old, 'to': v})
    if not log:
        return b, []
    for n, edits in per.items():
        txt = s.secs[n]
        span, toks = lists[n]
        toks = list(toks)
        for pos, old, new in edits:
            if toks[pos] != b'%d' % old:
                raise fl.FeatureError('verify_failed')
            toks[pos] = b'%d' % new
        s.secs[n] = txt[:span[0]] + b','.join(toks) + txt[span[1]:]
        json.loads(s.secs[n])
    out = s.build()
    found2, _ = ch._unlock_lists(fl.Save(out))
    if any(found2[int(str(k), 16)][2] != v for k, v in want.items()):
        raise fl.FeatureError('verify_failed')
    return out, log


# ---------------------------------------------------------------- deep scan (read only): the whole save's shape
ROWS_PER_SECTION, ROW_FIELDS, SHAPES_PER_SECTION, SAMPLE = 400, 6, 500, 60


def _name(k):
    return str(savebrowse.label(k)) if isinstance(k, str) else str(k)


def _scalar(v):
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, float):
        return '%.6g' % v
    return str(v)[:SAMPLE]


def _flat(o):
    """A small record of plain values (a typed hash {"$data": x} counts as plain), as its values in key order."""
    if not isinstance(o, dict) or not 0 < len(o) <= ROW_FIELDS:
        return None
    row = []
    for v in o.values():
        if isinstance(v, dict) and set(v) <= {'$data', '$content'} and not isinstance(v.get('$data'), (dict, list)):
            v = v.get('$data')
        if isinstance(v, (dict, list)):
            return None
        row.append(_scalar(v))
    return row


def _shape(o, path, shapes, rows, budget):
    if isinstance(o, dict):
        if set(o) <= {'$data', '$content'} and '$data' in o:
            return _shape(o['$data'], path, shapes, rows, budget)
        for k, v in o.items():
            _shape(v, path + '/' + _name(k) if path else _name(k), shapes, rows, budget)
    elif isinstance(o, list):
        flat = [_flat(x) for x in o[:ROWS_PER_SECTION]]
        if o and all(r is not None for r in flat) and budget[0] > 0:
            take = flat[:budget[0]]
            budget[0] -= len(take)
            rows.append({'path': path, 'count': len(o), 'fields': [_name(k) for k in o[0]], 'rows': take})
        elif o and isinstance(o[0], (dict, list)):
            for x in o[:40]:
                _shape(x, path + '[]', shapes, rows, budget)
            s = shapes.setdefault(path + '[]', ['list', 0, ''])
            s[1] = max(s[1], len(o))
        else:
            shapes.setdefault(path, ['values', len(o), ','.join(_scalar(x) for x in o[:8])])
    else:
        s = shapes.setdefault(path, [type(o).__name__, 0, _scalar(o)])
        s[1] += 1


def deep(b):
    """Every section's keys (named where known), one sample each, and its small tables in full, so names can be hunted
    off the console. Sizes are capped; 'cut' says where."""
    import json
    import savekeys
    ents, secs, _, _, _ = money._load(b)
    out = []
    for e, txt in zip(ents, secs):
        row = {'section': '%08x' % e[0], 'name': savekeys.SECTION_NAMES.get(e[0]), 'bytes': len(txt)}
        try:
            doc = json.loads(txt)
        except ValueError:
            out.append({**row, 'problem': 'not_json'})
            continue
        shapes, rows, budget = {}, [], [ROWS_PER_SECTION]
        top = doc
        for _ in range(2):                            # step over the block wrapper and the section's own key
            if isinstance(top, dict) and len(top) == 1:
                top = next(iter(top.values()))
        _shape(top, '', shapes, rows, budget)
        keys = [[p, s[0], s[1], s[2]] for p, s in list(shapes.items())[:SHAPES_PER_SECTION]]
        out.append({**row, 'keys': keys, 'tables': rows, 'cut': len(shapes) > SHAPES_PER_SECTION or budget[0] <= 0})
    try:
        states = cheat_states(b)
    except Exception as ex:
        states = {'problem': type(ex).__name__}
    return {'feature': 'extrasDeep', 'sections': out, 'cheatStates': states}
