# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Tough lab (EXPERIMENTAL): health, health bar and vest armour past Save Garage's limits, to make Jason and Lucia hard
to kill. True god mode is in the game's code, not the save; this only tests how far the saved values can go.

What the save holds (the same fields Save Garage's World tab edits, with its limits lifted here):
  * PlayerPed e528fe31: fHealth $0x0834e1d0 and fMaxHealth $0x4802abf7, for the character the save was made as. The
    game writes fHealth up to 250 with fMaxHealth 100 ("overpowered" health); Save Garage keeps 1..250 and 100.
  * PlayerCharacter 22a87829 attribute slots 0 and 30 plus the stats rows points/rank healthmax: the health bar
    (capacity), four copies per character, via growth.py. Save Garage keeps 0..100; one real save held Lucia at 110.
  * PlayerAppearance 9653b39d: the vest part (ArmourParts[1]) fArmour/fMaxArmour per character. The game's vest is
    150/150; Save Garage fills up to fMaxArmour.

Nothing here is proven on a console. The game may clamp a value on load, or reset it after the first hit. The page
asks for one step at a time on a spare manual save.

read(b) -> current values plus every number in PlayerPed (so a new lead shows up in the report).
apply(b, {'experimental': True, 'health': v, 'maxHealth': v, 'capacity': {who: v}, 'vest': {who: v}}) -> (bytes, log).
"""
import re
import json
import threading

import featurelib as fl
import growth
import jsonedit as je
import money
import player
import world

PED, LOOKS, EFFECT = world.PED, world.LOOKS, 0x1f85d07f
CACHED = player.K_CACHED
HEALTH_LIMIT = 100000.0          # far above anything the game writes; the lab's steps stay well under it
MAXHEALTH_LIMIT = 100000.0
EDGE_LOW, EDGE_HIGH = -1000000.0, 1e39   # what the lab's edge steps may write (the page's normal steps stay within the limits)
CAPACITY_LIMIT = 1000            # growth.py's MAX is 100; a real save held 110
VEST_LIMIT = 100000.0
WHO = ('lucia', 'jason')
LOOK_KEY = {h: w for w, h in player.OUTFIT_KEY.items()}
HEALTH_COMPONENT = '$0x2b1468f0'    # bHasHealthComponent
KEYS = {'experimental', 'health', 'maxHealth', 'capacity', 'bar', 'vest', 'allParts', 'wearVest', 'attrs', 'partFlag', 'healthComponent', 'simple'}
SIMPLE_KEYS = {'PlayerFlags': '$0xe8471315', 'unknown_ab38329c': '$0xab38329c'}
_GROWTH_LOCK = threading.Lock()
# the game's attribute stat names (AS_...) and a few more, lowercase as stat names are, looked for in a save's name tables
STAT_GUESSES = ('HealthRegen', 'HealthReserves', 'HealthRechargePercentageMax', 'HealthMax', 'DamageTaken', 'DamageDealt',
                'WellFed', 'WellRested', 'IsOverfed', 'EnvironmentalResistance', 'StaminaRegen', 'StaminaReserves',
                'StaminaRechargePercentageMax', 'SpecialAbilityReserves', 'SpecialAbilityRechargePercentageMax',
                'MeleeStaminaRegen', 'MeleeStaminaReserves', 'Brawniness', 'Stealth', 'Health', 'Armour', 'Armor',
                'Fortified', 'Invincible', 'Adrenaline', 'Zombix', 'HealthRegeneration', 'DamageResistance',
                'DamageReceived', 'SelfDamageReceived', 'NoDamageReceived', 'Overpowered', 'IsOverpowered', 'Buffed')


class ToughError(fl.FeatureError):
    pass


def _code(h):
    return world._code(h)


def _num(raw):
    return world._num(raw)


def _ped_leaves(t):
    out = []
    for k, raw in je.members(t, _code(PED)):
        raw = raw.strip()
        kind = 'bool' if raw in (b'true', b'false') else 'float' if b'.' in raw and raw[:1] in b'-0123456789' else \
            'int' if raw[:1] in b'-0123456789' else None
        if kind:
            out.append({'key': k, 'name': _name(k), 'kind': kind, 'raw': raw.decode('ascii', 'replace')[:40]})
    return out


def _name(k):
    try:
        import savebrowse
        return savebrowse.label(k)
    except Exception:
        return k


def _vest_parts(t):
    """{who: (path to the vest part, armour, max)}; entries are matched by their $key (player_lucia / player_jason)."""
    out = {}
    for c, raw in je.members(t, _code(LOOKS) + [world.OUTFITS]):
        try:
            who = LOOK_KEY.get(player._parsed_hash(json.loads(raw).get('$key')))
        except (ValueError, AttributeError):
            who = None
        if who is None:
            continue
        parts = je.members(t, _code(LOOKS) + [world.OUTFITS, c, world.ARMOUR_PARTS])
        if len(parts) > player.VEST_PART:
            base = _code(LOOKS) + [world.OUTFITS, c, world.ARMOUR_PARTS, parts[player.VEST_PART][0]]
            out[who] = (base, _num(je.get(t, base + [world.ARMOUR])), _num(je.get(t, base + [world.MAX_ARMOUR])))
    return out


def _all_parts(t):
    """{who: (entry path, [(part path, armour, max)])} for all six armour parts of each character."""
    out = {}
    for c, raw in je.members(t, _code(LOOKS) + [world.OUTFITS]):
        try:
            who = LOOK_KEY.get(player._parsed_hash(json.loads(raw).get('$key')))
        except (ValueError, AttributeError):
            who = None
        if who is None:
            continue
        entry = _code(LOOKS) + [world.OUTFITS, c]
        parts = []
        for p, _ in je.members(t, entry + [world.ARMOUR_PARTS]):
            base = entry + [world.ARMOUR_PARTS, p]
            parts.append((base, _num(je.get(t, base + [world.ARMOUR])), _num(je.get(t, base + [world.MAX_ARMOUR]))))
        out[who] = (entry, parts)
    return out


def _effects(secs, ents):
    """ScriptItemEffect as the game wrote it (short), so a running Adrenaline or food buff shows up in the report."""
    try:
        t = secs[money._sec(ents, EFFECT)]
    except Exception:
        return None
    try:
        n = len(je.members(t, ['$0x24d043f2', '$0x%08x' % EFFECT, '$0x45a134ec', '$0xaf2dd1c2']))
    except Exception:
        n = None
    return {'count': n, 'raw': t.decode('utf-8', 'replace')[:2000]}


def read(b):
    ents, secs, _, _, _ = money._load(b)
    try:
        ped = secs[money._sec(ents, PED)]
        hp = (_num(je.get(ped, _code(PED) + [world.HEALTH])), _num(je.get(ped, _code(PED) + [world.MAX_HEALTH])))
    except money.SaveError:
        ped, hp = None, (None, None)
    out = {'health': hp[0], 'maxHealth': hp[1],
           'limits': {'health': HEALTH_LIMIT, 'maxHealth': MAXHEALTH_LIMIT, 'capacity': CAPACITY_LIMIT, 'vest': VEST_LIMIT},
           'ped': _ped_leaves(ped) if ped else [], 'capacity': {}, 'vest': {}, 'problems': []}
    try:
        with _GROWTH_LOCK:
            old, growth.MAX = growth.MAX, CAPACITY_LIMIT
            try:
                _, chars, st = growth._inspect(b)
            finally:
                growth.MAX = old
        for who in WHO:
            c = chars[who]['capacities']['healthmax']
            out['capacity'][who] = {'value': c['value'], 'copies': [c['value'], c['mirror'], c['points'], c['rank']]}
    except (fl.FeatureError, money.SaveError) as e:
        out['problems'].append('health bar: ' + str(e))
    try:
        for who, (_, a, m) in _vest_parts(secs[money._sec(ents, LOOKS)]).items():
            out['vest'][who] = {'armour': a, 'max': m}
    except Exception as e:                                  # a layout this lab doesn't know: reported, not guessed at
        out['problems'].append('vest: %s' % type(e).__name__)
    try:
        lt = secs[money._sec(ents, LOOKS)]
        out['parts'] = {w: [{'armour': a, 'max': m, 'flag': je.get(lt, base + [player.K_PART_FLAG]).strip() == b'true'}
                            for base, a, m in ps] for w, (_, ps) in _all_parts(lt).items()}
    except Exception as e:
        out['problems'].append('armour parts: %s' % type(e).__name__)
    try:
        out['attributes'] = {w: c['values'] for w, c in _attributes(b)[2].items()}
    except Exception as e:
        out['problems'].append('attributes: %s' % type(e).__name__)
    out['effects'] = _effects(secs, ents)
    # every points / rank / buffs / overpowers stat row (the capacities are points and rank rows named after the game's
    # attribute stats, so a row for another of those stats would be a new thing to edit), and which of the game's other
    # attribute stat names the save's name tables hold at all
    try:
        import savedit
        st = fl.Stats(fl.Save(b).text(fl.STATS))
        names = savedit.table_names(st.tables)
        # buffs and overpowers are names given to two hashes nobody has un-hashed (statnames.INFERRED_BASE), so they go
        # in by number; the rest are real names
        want = {fl.h('points'), fl.h('rank'), 0x53f5b035, 0xdef0d42f, fl.h('damagereceived'), fl.h('selfdamagereceived')}
        want_q = {fl.h('nodamagereceived')}
        rows = []
        for (base, qual, owner), (g, r) in st.where.items():
            if base in want or qual in want_q:
                G = st.groups[g]
                rows.append({'base': names['base'][G['base'][r]] or '?', 'baseHash': '%08x' % base,
                             'qual': names['qual'][G['qual'][r]] or ('?' if qual else ''), 'qualHash': '%08x' % qual,
                             'owner': names['owner'][G['owner'][r]] or '%08x' % owner, 'value': G['value'][r]})
        out['statRows'] = sorted(rows, key=lambda x: (x['base'], x['baseHash'], x['qual'], x['qualHash'], x['owner']))
        have = set(st.tables['qual']) | set(st.tables['base'])
        out['statNames'] = sorted({n for g in STAT_GUESSES for n in (g, g.lower()) if fl.joaat(n) in have})
        out['statTables'] = {'bases': len(st.tables['base']), 'qualifiers': len(st.tables['qual'])}
    except Exception as e:
        out['problems'].append('stat rows: %s' % type(e).__name__)
    # the two sections as the game wrote them (cut short), so a value nobody has named yet shows up when two reports
    # are compared (a save made with a food buff or Adrenaline running against one without)
    out['raw'] = {}
    try:
        out['raw']['ped'] = ped.decode('utf-8', 'replace')[:200000] if ped else None
    except Exception:
        pass
    try:
        out['raw']['character'] = fl.Save(b).text(growth.SEC).decode('utf-8', 'replace')[:200000]
    except Exception as e:
        out['problems'].append('character raw: %s' % type(e).__name__)
    try:
        out['wear'] = {c['key']: {'state': c['vest']['state'], 'canWear': bool(c['vest'].get('canWear'))}
                       for c in player.read(b)['characters'] if c.get('vest')}
    except Exception as e:
        out['wear'] = {}
        out['problems'].append('vest state: %s' % type(e).__name__)
    return out


def _attributes(b):
    """{who: {'values': [37 ints], 'spans': [...]}} from PlayerCharacter, read the way growth.py reads it."""
    s = fl.Save(b)
    t = s.text(growth.SEC)
    start, _ = fl.walk(t, *growth.PATH)
    out = {}
    for es, _ in fl.elements(t, start):
        name = growth._hash(t, *fl.member(t, es, growth.K_NAME))
        who = next((w for w in WHO if fl.h(w) == name), None)
        if who is None:
            continue
        attrs_s, _ = fl.member(t, es, growth.K_ATTRS)
        data, tokens = fl.typed_values(t, attrs_s)
        values, spans, at = [], [], data[0]
        for tok in tokens:
            values.append(int(tok))
            spans.append((at, at + len(tok)))
            at += len(tok) + 1
        out[who] = {'values': values, 'spans': spans}
    return s, t, out


def _bar_game_way(b, want):
    """The health bar as the game itself raises it past 100 (UFO, Satan, Experimental Drug): attribute slots 0 and 30
    only, the stats rows left as they are (the real save with Lucia at 110 had 110/110 there and 100/100 in the stats)."""
    s, t, chars = _attributes(b)
    edits, log = [], []
    for who, v in want.items():
        c = chars.get(who)
        if c is None or len(c['values']) < 31:
            raise ToughError('growth_layout')
        for i in (0, 30):
            if c['values'][i] != v:
                edits.append((c['spans'][i], v))
        if c['values'][0] != v or c['values'][30] != v:
            log.append({'what': 'extras', 'label': 'Tough lab: health bar, game way (%s)' % who.title(), 'from': c['values'][0], 'to': v})
    if not edits:
        return b, []
    for (vs, ve), v in sorted(edits, reverse=True):
        t = fl.splice(t, vs, ve, b'%d' % v)
    json.loads(t)
    s.set_text(growth.SEC, t)
    out = s.build()
    after = _attributes(out)[2]
    if any(after[w]['values'][0] != v or after[w]['values'][30] != v for w, v in want.items()):
        raise ToughError('verify_failed')
    return out, log


def _attrs_raw(b, want):
    """Any of the 37 attribute slots written as given: {who: {slot: value}}. For hunting what an unnamed slot is (slot
    23 rose from 9 to 30 in a save made with Adrenaline running); slots 0-3 and 30-33 are the capacities' own."""
    s, t, chars = _attributes(b)
    edits, log = [], []
    for who, slots in want.items():
        c = chars.get(who)
        if c is None:
            raise ToughError('growth_layout')
        for i, v in slots.items():
            if i >= len(c['values']):
                raise ToughError('growth_layout')
            if c['values'][i] != v:
                edits.append((c['spans'][i], v))
                log.append({'what': 'extras', 'label': 'Tough lab: attribute slot %d (%s)' % (i, who.title()), 'from': c['values'][i], 'to': v})
    if not edits:
        return b, []
    for (vs, ve), v in sorted(edits, reverse=True):
        t = fl.splice(t, vs, ve, b'%d' % v)
    json.loads(t)
    s.set_text(growth.SEC, t)
    out = s.build()
    after = _attributes(out)[2]
    if any(after[w]['values'][i] != v for w, slots in want.items() for i, v in slots.items()):
        raise ToughError('verify_failed')
    return out, log


def _slots(d):
    if not isinstance(d, dict) or not d or set(d) - set(WHO):
        raise ToughError('bad_request')
    out = {}
    for who, slots in d.items():
        if not isinstance(slots, dict) or not slots:
            raise ToughError('bad_request')
        out[who] = {}
        for k, v in slots.items():
            if not (isinstance(k, str) and k.isdigit()) or isinstance(v, bool) or type(v) is not int:
                raise ToughError('bad_request')
            i = int(k)
            if not (4 <= i <= 29 or 34 <= i <= 36) or not 0 <= v <= CAPACITY_LIMIT:
                raise ToughError('out_of_range')
            out[who][i] = v
    return out


def _f(v, lo, hi):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ToughError('bad_request')
    v = float(v)
    if not lo <= v <= hi:
        raise ToughError('out_of_range')
    return v


def _per_char(d, lo, hi, whole):
    if not isinstance(d, dict) or not d or set(d) - set(WHO):
        raise ToughError('bad_request')
    out = {}
    for who, v in d.items():
        if whole and (isinstance(v, bool) or type(v) is not int):
            raise ToughError('bad_request')
        out[who] = int(v) if whole else _f(v, lo, hi)
        if whole and not lo <= v <= hi:
            raise ToughError('out_of_range')
    return out


def apply(b, edit):
    if not isinstance(edit, dict) or edit.get('experimental') is not True or set(edit) - KEYS or len(edit) < 2:
        raise ToughError('bad_request')
    log = []
    # edge tests: 0, below 0, and a number too big for the game's float (1e39), to see what the game does with them
    health = _f(edit['health'], EDGE_LOW, EDGE_HIGH) if edit.get('health') is not None else None
    mx = _f(edit['maxHealth'], EDGE_LOW, EDGE_HIGH) if edit.get('maxHealth') is not None else None
    cap = _per_char(edit['capacity'], 0, CAPACITY_LIMIT, True) if edit.get('capacity') else None
    vest = _per_char(edit['vest'], 0.0, VEST_LIMIT, False) if edit.get('vest') else None
    bar = _per_char(edit['bar'], 0, CAPACITY_LIMIT, True) if edit.get('bar') else None
    allp = _per_char(edit['allParts'], 0.0, VEST_LIMIT, False) if edit.get('allParts') else None
    if bar and cap:
        raise ToughError('bad_request')                    # one way of writing the bar at a time
    if allp and vest:
        raise ToughError('bad_request')
    wear = edit.get('wearVest')
    if wear is not None and (not isinstance(wear, list) or not wear or set(wear) - set(WHO)):
        raise ToughError('bad_request')
    if wear:
        # The game takes the vest off in most of its own saves (worn in 3 of 30 character states, player.py), so a
        # reload comes back without it. Save Garage's 'wear the vest' writes the two marks of a worn vest. Run first, so
        # the armour values below go on top of the 150 it gives a bare vest.
        b, l = player.apply(b, {w: {'wearVest': True} for w in wear})
        log += [dict(x, what='extras', label='Tough lab: ' + x['label']) for x in l]
    if bar:
        b, l = _bar_game_way(b, bar)
        log += l
    if edit.get('attrs'):
        b, l = _attrs_raw(b, _slots(edit['attrs']))
        log += l

    if cap:                                                 # growth.py writes all four copies and checks them after
        with _GROWTH_LOCK:
            old, growth.MAX = growth.MAX, CAPACITY_LIMIT
            try:
                b, l = growth.apply(b, {w: {'healthmax': v} for w, v in cap.items()})
            finally:
                growth.MAX = old
        log += [dict(x, what='extras', label='Tough lab: ' + x['label']) for x in l]

    flag = edit.get('partFlag')
    if flag is not None:
        if not isinstance(flag, dict) or not flag or set(flag) - set(WHO) or any(
                not isinstance(v, list) or not v or any(type(i) is not int or not 0 <= i <= 5 for i in v) for v in flag.values()):
            raise ToughError('bad_request')
    comp = edit.get('healthComponent')
    if comp is not None and not isinstance(comp, bool):
        raise ToughError('bad_request')
    if health is not None or mx is not None or vest or allp or flag or comp is not None:
        ents, secs, gaps, head, tail = money._load(b)
        changed = False
        if health is not None or mx is not None:
            i = money._sec(ents, PED)
            for key, v, lab in ((world.HEALTH, health, 'health'), (world.MAX_HEALTH, mx, 'max health')):
                if v is None:
                    continue
                now = _num(je.get(secs[i], _code(PED) + [key]))
                if float(now) != v:
                    secs[i] = je.put(secs[i], _code(PED) + [key], je.fmt_float(v))
                    log.append({'what': 'extras', 'label': 'Tough lab: ' + lab, 'from': now, 'to': v})
                    changed = True
        if comp is not None:
            # PlayerPed $0x2b1468f0 = bHasHealthComponent (name recovered by hash search; true in every save seen)
            i = money._sec(ents, PED)
            now = je.get(secs[i], _code(PED) + [HEALTH_COMPONENT]).strip()
            if now not in (b'true', b'false'):
                raise ToughError('layout_changed')
            if (now == b'true') != comp:
                secs[i] = je.put(secs[i], _code(PED) + [HEALTH_COMPONENT], b'true' if comp else b'false')
                log.append({'what': 'extras', 'label': 'Tough lab: has a health component', 'from': now == b'true', 'to': comp})
                changed = True
        if vest:
            i = money._sec(ents, LOOKS)
            t = secs[i]
            parts = _vest_parts(t)
            for who, v in vest.items():
                if who not in parts:
                    raise ToughError('no_vest_part')
                base, a, m = parts[who]
                if m <= 0:
                    raise ToughError('no_vest')              # get the vest in the game (or World tab) first
                if (a, m) != (v, v):
                    t = je.put(t, base + [world.MAX_ARMOUR], je.fmt_float(v))
                    t = je.put(t, base + [world.ARMOUR], je.fmt_float(v))
                    log.append({'what': 'extras', 'label': 'Tough lab: vest armour (%s)' % who.title(), 'from': a, 'to': v})
                    changed = True
            secs[i] = t
        if allp:
            i = money._sec(ents, LOOKS)
            t = secs[i]
            every = _all_parts(t)
            for who, v in allp.items():
                if who not in every:
                    raise ToughError('no_vest_part')
                entry, parts = every[who]
                before, moved = sum(a for _, a, _ in parts), False
                for base, a, m in parts:
                    if (a, m) != (v, v):
                        t = je.put(t, base + [world.MAX_ARMOUR], je.fmt_float(v))
                        t = je.put(t, base + [world.ARMOUR], je.fmt_float(v))
                        changed = moved = True
                if je.get(t, entry + [CACHED]).strip() != b'true':
                    t = je.put(t, entry + [CACHED], b'true')
                    changed = moved = True
                if moved:
                        log.append({'what': 'extras', 'label': 'Tough lab: armour on all %d body parts (%s)' % (len(parts), who.title()),
                                'from': before, 'to': v * len(parts)})
            secs[i] = t
        if flag:
            # the third value of an armour part ($0x8034969a): false in every game-written save, purpose unknown
            i = money._sec(ents, LOOKS)
            t = secs[i]
            every = _all_parts(t)
            for who, idx in flag.items():
                if who not in every:
                    raise ToughError('no_vest_part')
                parts = every[who][1]
                done = []
                for n in sorted(set(idx)):
                    if n >= len(parts):
                        raise ToughError('no_vest_part')
                    base = parts[n][0]
                    if je.get(t, base + [player.K_PART_FLAG]).strip() != b'true':
                        t = je.put(t, base + [player.K_PART_FLAG], b'true')
                        done.append(n)
                if done:
                    changed = True
                    log.append({'what': 'extras', 'label': 'Tough lab: unknown switch on armour part %s (%s)' % (', '.join(map(str, done)), who.title()), 'from': False, 'to': True})
            secs[i] = t
        if changed:
            b = money._rebuild(head, ents, secs, gaps, tail, len(b))
        after = read(b)                                     # verify: the values read back as written
        if health is not None and float(after['health']) != float('%.6f' % health):
            raise ToughError('verify_failed')
        if mx is not None and float(after['maxHealth']) != float('%.6f' % mx):
            raise ToughError('verify_failed')
        for who, v in (vest or {}).items():
            if (after['vest'].get(who) or {}).get('max') != float('%.6f' % v):
                raise ToughError('verify_failed')
        for who, v in (allp or {}).items():
            if any(x['max'] != float('%.6f' % v) for x in after['parts'].get(who) or [None]):
                raise ToughError('verify_failed')
    simple = edit.get('simple')
    if simple is not None:
        # SimpleVariables whole numbers the game keeps at 0 and nobody has changed: PlayerFlags (in older games of the
        # series the saved player switches: never tired, fast reload, fireproof; unproven here) and an unnamed one.
        if not isinstance(simple, dict) or not simple or set(simple) - set(SIMPLE_KEYS):
            raise ToughError('bad_request')
        ents, secs, gaps, head, tail = money._load(b)
        i = money._sec(ents, world.SIMPLE)
        changed = False
        for name, v in simple.items():
            if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 0x7fffffff:
                raise ToughError('out_of_range')
            path = _code(world.SIMPLE) + [SIMPLE_KEYS[name]]
            now = je.get(secs[i], path).strip()
            if not re.fullmatch(rb'-?[0-9]+', now):
                raise ToughError('layout_changed')
            if int(now) != v:
                secs[i] = je.put(secs[i], path, je.fmt_int(v))
                log.append({'what': 'extras', 'label': 'Tough lab: SimpleVariables ' + name, 'from': int(now), 'to': v})
                changed = True
        if changed:
            b = money._rebuild(head, ents, secs, gaps, tail, len(b))
            ents, secs, gaps, head, tail = money._load(b)
            for name, v in simple.items():
                if int(je.get(secs[money._sec(ents, world.SIMPLE)], _code(world.SIMPLE) + [SIMPLE_KEYS[name]])) != v:
                    raise ToughError('verify_failed')
    return b, log
