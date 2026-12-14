# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""The second relationship store: ScriptTemperament (930cf081) > TemperamentRelationshipSaveData (e333f7bf) holds
relationshipJason (4dd72bd6), relationshipLucia (3ad16e12) and relationshipLevel (650b110b) (names: community hash
database, 'likely'). No tool edits it; the World tab's relationship is a different field (player.py $0xab1347a3).

read(b) finds every one of those keys anywhere in the section and gives its path and raw value. Nothing is written
here: the page syncs a value through the app's own Save data edit (savebrowse.apply, raw), which checks the old value
is still there and keeps the number's style. Experimental, untested on any console.
"""
import jsonedit as je
import money
import savebrowse

SEC = 0x930cf081
KEYS = {'$0x4dd72bd6': 'jason', '$0x3ad16e12': 'lucia', '$0x650b110b': 'level'}


def _find(txt, path, out):
    for k, raw in je.members(txt, path):
        p = list(path) + [k]
        kind = savebrowse._kind(raw)
        if kind in ('object', 'array'):
            _find(txt, p, out)
        elif k in KEYS and kind in ('int', 'float'):
            out.append({'what': KEYS[k], 'path': p, 'raw': raw.decode(), 'kind': kind,
                        'value': float(raw) if kind == 'float' else int(raw)})


def read(b):
    ents, secs, _, _, _ = money._load(b)
    try:
        txt = secs[money._sec(ents, SEC)]
    except Exception:
        return {'feature': 'extrasTemper', 'missing': True, 'fields': []}
    out = []
    try:
        _find(txt, (), out)
    except Exception:
        return {'feature': 'extrasTemper', 'problem': 'layout_changed', 'fields': []}
    return {'feature': 'extrasTemper', 'section': '%08x' % SEC, 'fields': out, 'risk': 'experimental'}
