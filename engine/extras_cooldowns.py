# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Re-arm street encounters (every family, not only the Dumpster Lawyer) and end place cooldowns (gang operations,
robbery spots), in the Cooldowns section 749dffa7. EXPERIMENTAL: built on upstream encounters.py (1.58.0), whose
Dumpster Lawyer reset was tested on an Xbox (GitHub #193); the other families and CooldownGroups are untested anywhere.

WHAT IT WRITES ({'experimental': True, 'families': [hex] | 'all', 'timed': bool, 'groups': [hex] | 'all'})
  FamilyCooldowns: for each family picked, ExpireTimes 0xFFFFFFFF -> 0 (as upstream), and with 'timed' also running
    timers -> 0.
  CooldownGroups c7328abf {Names, ExpireTimes}: for each group picked (a place id: gang location or robbery spot joins
    it after a visit, gangs.py), its ExpireTimes -> 0 (from any value).
  Nothing is added, removed or moved; read back: the parsed section is the old one with exactly those values at 0, every
  other section byte for byte (heistprep._others_unchanged).
Names: encounter families from the community GTA 6 hash database (joaat of the script name, ahmed605), places from
robberies.LOCATIONS and the hash database's gang_operations.tsv. A name is display only.
"""
import json

import encounters as E
import featurelib as fl
import heistprep
import robberies

FEATURE = 'extrasCooldowns'
SEC = E.SEC
K_GROUPS = '$0xc7328abf'
K_GNAMES = '$0x98874c72'                 # CooldownGroups Names (not FamilyNames)
NEVER = E.NEVER
FAMILY_NAMES = {0x3a4319f1: 'Dumpster Lawyer', 0xdea69078: 'Nervous clerk', 0xab4596f9: 'Mistaken valet',
                0x6a20753b: 'Armored car robbery', 0x7e32d3bd: 'Vehicle influencer'}
PLACE_NAMES = {
    0x4162581a: "Bank (Druthers)",
    0x56cfd6e2: "Bank (Fleeca VCIA)",
    0x7fc09fac: "Backroom Weed Front",
    0xd8e66f3b: "Carter Mining Boathouse",
    0xc41c3def: "Chatfield Storage & Logistics",
    0xfb08eb6e: "Cigar Import Front",
    0xca5c31e9: "Exotic Animals Front",
    0xaac2bafb: "Gas Station Meth Front",
    0x4b3cabc3: "Industrial Weed Grow",
    0x5fe3c3ea: "Leonida Carrier Warehouse",
    0xc6168629: "Mill Station Radar Base",
    0x865ff13b: "Ocean Beach Lab",
    0x28173bc2: "Slator Towing Inc",
    0x4058221e: "Vespucci Mansion",
    0xe1be0096: "Walker Farm",
    0x06f093e8: "Biker Hideout",
    0x43cbea22: "Farm Fix Meth Lab",
    0x9571600d: "Hog Stars Garage",
    0x7bdf2ca6: "Irons Building Supply",
    0x2163727e: "Casa Guardia",
    0xae6567c4: "Saber Shipping Facility",
    0xf7cab3c1: "Saber Shipping Yard",
    0x2e7a0f25: "Fishing Shacks",
    0x0cd52291: "Kingfishers Stilt House",
    0x0043448f: "Manatee Motel",
    0x96c8a5c5: "Sunrise RV Park",
    0x56e1500e: "Brooks Boatworks",
    0x3953cce8: "June Warehouse",
    0xab25ee93: "Kingpin Bowling",
    0xd07a0139: "La Cascara Motel",
    0x4a01380e: "Stash House",
    0xdfbba237: "Palmer Fishing Warehouse",
    0x70e97b95: "Watson Bay Safehouse",
    0x8e304ce4: "M7 Compound",
    0x2c2805fa: "Weed Grow",
    0x4f0275f5: "Illegal Goods Store",
    0xcbc14f15: "Kamar Devon Community Center",
    0x889f3695: "Southside Trap House",
    0x8d415898: "Illegal Sneaker Trade",
    0x0199cf00: "JanJak's Garage",
    0x67370147: "La Perle Trap House",
    0x0c5eab74: "Parlor Apartments",
    0xae66d898: "Sound4Sound Studio",
}
PLACE_NAMES.update({x[0]: x[2] for x in robberies.LOCATIONS})


def _groups(t):
    """(ExpireTimes object start, names, expires) of CooldownGroups, or None when the section has none."""
    try:
        g, _ = fl.walk(t, fl.CODE, fl.key(SEC), K_GROUPS)
    except (fl.FeatureError, KeyError, ValueError, IndexError):
        return None
    _, names = E._ints(t, g, K_GNAMES)
    es, expires = E._ints(t, g, E.K_EXPIRE)
    if len(names) != len(expires):
        raise fl.FeatureError('layout_changed')
    return es, names, expires


def read(b):
    try:
        t = fl.Save(b).text(SEC)
        _, names, expires, var, cat, eng = E._table(t)
        grp = _groups(t)
    except (fl.money.SaveError, fl.FeatureError, ValueError, KeyError, IndexError):
        return {'feature': FEATURE, 'problem': 'layout_changed'}
    fams = {}
    for n, e in zip(names, expires):
        f = fams.setdefault(n, {'id': fl.hexid(n), 'name': FAMILY_NAMES.get(n), 'records': 0, 'never': 0, 'timed': 0, 'free': 0,
                                'tested': 'xbox' if n == E.DUMPSTER else None})
        f['records'] += 1
        f[E._state(e)] += 1
    for n, f in fams.items():
        e = eng.get(n)
        f['engagement'] = {'attract': e[0], 'engage': e[1], 'exhaust': e[2]} if e else None
    places = []
    if grp:
        for n, e in zip(grp[1], grp[2]):
            places.append({'id': fl.hexid(n), 'name': PLACE_NAMES.get(n), 'state': E._state(e), 'expires': e})
    order = sorted(fams.values(), key=lambda f: (f['name'] is None, -f['never'], f['id']))
    return {'feature': FEATURE, 'families': order, 'places': places, 'risk': 'experimental'}


def _pick(x, allowed):
    if x == 'all':
        return set(allowed)
    if not isinstance(x, list):
        raise fl.FeatureError('bad_request')
    out = set()
    for v in x:
        try:
            out.add(int(str(v), 16))
        except ValueError:
            raise fl.FeatureError('bad_request')
    return out & set(allowed)


def apply(b, choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'families', 'timed', 'groups'}:
        raise fl.FeatureError('bad_request')
    if choice.get('experimental') is not True:
        raise fl.FeatureError('experimental_off')
    s = fl.Save(b)
    before = s.text(SEC)
    es, names, expires, var, cat, eng = E._table(before)
    fams = _pick(choice.get('families') or [], names)
    timed = choice.get('timed') is True
    fchange = [i for i, n in enumerate(names) if n in fams and (expires[i] == NEVER or (timed and expires[i] != 0))]
    grp = _groups(before)
    gchange = []
    if grp and choice.get('groups'):
        gs = _pick(choice['groups'], grp[1])
        gchange = [i for i, n in enumerate(grp[1]) if n in gs and grp[2][i] != 0]
    if not fchange and not gchange:
        return b, []
    t = before
    for i in fchange:
        t = fl.typed_set(t, es, i, b'%d' % expires[i], b'0')
    if gchange:
        ges = _groups(t)[0]
        for i in gchange:
            t = fl.typed_set(t, ges, i, b'%d' % grp[2][i], b'0')
    d0, d1 = json.loads(before), json.loads(t)
    sec = d0[fl.CODE][fl.key(SEC)]
    for i in fchange:
        sec[E.K_FC][E.K_EXPIRE]['$data'][i] = 0
    for i in gchange:
        sec[K_GROUPS][E.K_EXPIRE]['$data'][i] = 0
    if d0 != d1:
        raise fl.FeatureError('verify_failed')
    s.set_text(SEC, t)
    out = s.build()
    heistprep._others_unchanged(b, out, SEC, t)
    log = []
    if fchange:
        log.append({'what': 'world', 'feature': FEATURE, 'label': 'Street encounters re-armed (experimental)', 'from': len(fchange), 'to': 0,
                    'families': sorted({fl.hexid(names[i]) for i in fchange}), 'experimental': True})
    if gchange:
        log.append({'what': 'world', 'feature': FEATURE, 'label': 'Place cooldowns ended (experimental)', 'from': len(gchange), 'to': 0,
                    'places': [fl.hexid(grp[1][i]) for i in gchange], 'experimental': True})
    return out, log
