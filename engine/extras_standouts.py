# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Standout spawns: get standout cars back in the world, and park a car "just parked" (not owned). EXPERIMENTAL, and
none of it is tested on a console yet. Save Garage 1.62.0 has neither (its standouts always go in as owned cars, and
it has not found where the game marks a standout as taken).

WHAT THE SAVE HOLDS (from upstream's notes, gangs.py and garage.py RED TAG)
  * A gang hideout's unique items are four stat slots per location (owner = the location, qualifiers gangs.SLOTS):
    0e3a164e = the item was taken, 6112a557 = what it is ('Custom vehicle', 'Unique Truck', 'Unique Variant', a watch,
    a safe). A hideout standout is a slot of the vehicle kinds. Upstream's notes: "the staging point's custom vehicle is
    'taken' while its Task (Progress 1) is unresolved", so the taken flag is set when the car is driven off.
  * A car the game parks in a garage without owning it carries VehicleBitSets 0x2000 alone; an owned, parked car
    carries 0x20 (32). Every car Save Garage adds gets 32. A player confirmed (Dec 2026) a car parked unregistered
    stays in the garage after a save and load, and is gone for good if wrecked while out.
  * Where the game keeps a sold or stored WORLD standout (a fixed street spawn, not a hideout) is not known. Compare two
    saves (extras_compare.py, one from before taking a standout, one after) is the way to find it.

WHAT IT WRITES ({'experimental': True, 'hideout': [{'owner': hex, 'slot': hex}], 'justParked': [record id hex],
  'owned': [record id hex]})
  hideout: the slot's taken flag (0e3a164e) true -> false, only for a vehicle slot that is taken. Nothing else: the
    item kind, the counters (uniqueitemsfound), the cleared state, Enterprises and the map stay. TEST: does the hideout
    put its car back when it restocks?
  justParked: VehicleBitSets of a car parked in a garage spot 32 -> 0x2000 (garage._write_untag's in-place write and
    read-back). owned: 0x2000 -> 32, the undo. TEST: does the car stay, come out, and can it be sold again?
Every other section stays byte for byte.
"""
import featurelib as fl
import garage
import gangs
import money
import savebrowse
import standout

FEATURE = 'extrasStandouts'
OWNED_BITS = garage.PARKED_BITS           # 32: an owned car parked in a garage spot
JUST_PARKED = 0x2000                      # a car the game parked without owning it
VEHICLE_ITEMS = {0x06986915: 'Custom vehicle', 0xf9b9ccb4: 'Custom vehicle', 0x214f74f7: 'Unique Truck',
                 0xe5b9646b: 'Unique Variant', 0x883fe265: 'Unique Variant'}
VEHICLE_LABELS = set(VEHICLE_ITEMS.values())
M32 = 0xffffffff


class StandoutError(fl.FeatureError):
    pass


def _name(preset):
    k = standout.BY_PRESET.get(preset & M32)
    return (standout.ALL.get(k) or {}).get('name') if k else None


def _model_label(item):
    mh = next((m['hash'] for m in garage.MODELS.values() if m['item'] == item), None)
    return garage.model_label(mh) if mh is not None else fl.hexid(item)


# ---------------------------------------------------------------- read
def _hideout(b):
    try:
        locs = gangs.read(b)['locations']
    except Exception as e:                        # a layout gangs.py doesn't follow: say so
        return {'problem': type(e).__name__, 'cars': []}
    cars = []
    for x in locs:
        for sl in x['items']:
            if sl['item'] in VEHICLE_LABELS:
                cars.append({'owner': x['id'], 'slot': sl['slot'], 'place': x['label'] or x['operation'] or x['owner'],
                             'gang': x['gang'], 'item': sl['item'], 'taken': sl['taken'], 'cleared': x['cleared'],
                             'recovering': bool((x['enterprise'] or {}).get('recovering'))})
    return {'problem': None, 'cars': cars}


def _parked(v, r):
    par = v['by_guid'].get(r['parent_guid'])
    return par is not None and par['slot'] == garage.S_GARAGE and r['slot'] in garage.SPOT_INDEX


def _cars(b):
    s = fl.Save(b)
    v = garage._view(s.text(money.SEC_INV))
    out = []
    for r in v['vehicles']:
        c = r['cols']
        bits, preset, key = c[garage.V_BITS] & M32, c[garage.V_PRESET] & M32, c[garage.V_KEY] & M32
        name = _name(preset)
        parked = _parked(v, r)
        if not (name or bits & JUST_PARKED):
            continue
        out.append({'guid': '%016x' % (r['guid'] & garage.M64), 'key': fl.hexid(key) if key else None,
                    'standout': name, 'model': _model_label(r['item']), 'parked': parked,
                    'spot': garage.SPOT_INDEX[r['slot']] + 1 if parked else None, 'bits': bits,
                    'owner': garage.OWNER_LABEL.get(c[garage.V_OWNER] & M32, fl.hexid(c[garage.V_OWNER])),
                    'justParked': bool(bits & JUST_PARKED) and not bits & OWNED_BITS,
                    'canJustPark': parked and bool(key) and bits == OWNED_BITS,
                    # every column, so a car the game itself parked unowned shows its whole shape in the report
                    'cols': {savebrowse.label(k): c[k] for k in garage.VEH_COLUMNS[6:]}})
    out.sort(key=lambda x: (not x['justParked'], x['standout'] is None, x['standout'] or x['model']))
    return out


def read(b):
    out = {'feature': FEATURE, 'experimental': True, 'hideout': _hideout(b)}
    try:
        out['cars'], out['carsProblem'] = _cars(b), None
    except Exception as e:
        out['cars'], out['carsProblem'] = [], str(e) if isinstance(e, fl.FeatureError) else type(e).__name__
    return out


# ---------------------------------------------------------------- write
def _keys(xs):
    out = []
    for x in xs or []:
        try:
            out.append(int(str(x), 16) & M32)
        except ValueError:
            raise StandoutError('bad_request')
    return out


def apply(b, edits):
    if not isinstance(edits, dict) or set(edits) - {'experimental', 'hideout', 'justParked', 'owned'}:
        raise StandoutError('bad_request')
    if edits.get('experimental') is not True:
        raise StandoutError('experimental_only')
    s, log = fl.Save(b), []
    hide = edits.get('hideout') or []
    if hide:
        st = fl.Stats(s.text(fl.STATS))
        for h in hide:
            if not isinstance(h, dict):
                raise StandoutError('bad_request')
            o, q = _keys([h.get('owner')])[0], _keys([h.get('slot')])[0]
            if q not in gangs.SLOTS:
                raise StandoutError('bad_request')
            item = st.value(gangs.B_SLOT_ITEM, q, o)
            if item is None or (item & M32) not in VEHICLE_ITEMS:
                raise StandoutError('not_a_vehicle_slot')
            if not st.value(gangs.B_SLOT_TAKEN, q, o):
                continue                                  # not taken: nothing to do (a second apply changes nothing)
            lab = 'Hideout car put back: %s (%s)' % (VEHICLE_ITEMS[item & M32], fl.hexid(o))
            if not st.set(gangs.B_SLOT_TAKEN, q, False, lab, o):
                raise StandoutError('layout_changed')
            log.append({'what': FEATURE, 'step': 'hideout', 'owner': fl.hexid(o), 'slot': fl.hexid(q), 'from': True,
                        'to': False, 'experimental': True, 'tested': False, 'label': lab})
        txt, _ = st.apply()
        s.set_text(fl.STATS, txt)
    park, own = _keys(edits.get('justParked')), _keys(edits.get('owned'))
    if set(park) & set(own):
        raise StandoutError('bad_request')
    if park or own:
        t = s.text(money.SEC_INV)
        v = garage._view(t)
        plan = []
        for key, want, frm in [(k, JUST_PARKED, OWNED_BITS) for k in park] + [(k, OWNED_BITS, JUST_PARKED) for k in own]:
            hits = [r for r in v['vehicles'] if r['cols'][garage.V_KEY] & M32 == key]
            if len(hits) != 1:
                raise StandoutError('stale_item' if not hits else 'record_shared')
            r = hits[0]
            bits = r['cols'][garage.V_BITS] & M32
            if bits == want:
                continue
            if bits != frm or not _parked(v, r):
                raise StandoutError('not_parked_owned' if want == JUST_PARKED else 'not_just_parked')
            plan.append((r, r['cols'][garage.V_BITS], want))
            nm = _name(r['cols'][garage.V_PRESET]) or _model_label(r['item'])
            log.append({'what': FEATURE, 'step': 'justParked' if want == JUST_PARKED else 'owned', 'key': fl.hexid(key),
                        'from': bits, 'to': want, 'experimental': True, 'tested': False,
                        'label': ('Just parked, not owned (experimental): ' if want == JUST_PARKED else 'Owned again: ') + nm})
        if plan:
            t, _ = garage._write_untag(t, v, plan)
            s.set_text(money.SEC_INV, t)
    if not log:
        return b, []
    out = s.build()
    _others_unchanged(b, out, ({fl.STATS} if hide else set()) | ({money.SEC_INV} if park or own else set()))
    return out, log


def _others_unchanged(a, b, allowed):
    ea, sa, _, _, _ = money._load(a)
    eb, sb, _, _, _ = money._load(b)
    if [e[0] for e in ea] != [e[0] for e in eb]:
        raise StandoutError('verify_failed')
    for e, x, y in zip(ea, sa, sb):
        if e[0] not in allowed and x != y:
            raise StandoutError('verify_failed')
