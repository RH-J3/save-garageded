# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Compare two saves (read only): every value that differs between save A and save B, section by section.

The way to find where the game keeps a state nobody has named yet (a standout car taken, sold or stored, a hideout
item, a world flag): make a save before doing the thing in the game and one after, download both, compare. The
changes the thing made are in the list, next to the usual noise (clock, position, play time, counters).

  compare(a, b) -> {'feature': 'extrasCompare', 'sections': [{section, name, changes, rows: [{path, a, b}], cut}],
                    'total', 'cut', 'onlyA', 'onlyB'}
Lists are compared item by item at the same index; a list that grew or shrank shows its length and every item past
the shorter one. Values are shown as text, capped in length; the rows per section and in all are capped too.
"""
import json

import money
import savebrowse
import savekeys

ROWS_PER_SECTION, ROWS_ALL, TEXT = 600, 6000, 120


def _name(k):
    return str(savebrowse.label(k)) if isinstance(k, str) else str(k)


def _txt(v):
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, float):
        return '%.6g' % v
    if isinstance(v, (dict, list)):
        s = json.dumps(v, separators=(',', ':'))
        return s if len(s) <= TEXT else s[:TEXT] + '…'
    s = str(v)
    return s if len(s) <= TEXT else s[:TEXT] + '…'


def _unwrap(o):
    while isinstance(o, dict) and set(o) <= {'$data', '$content'} and '$data' in o:
        o = o['$data']
    return o


def _walk(a, b, path, out):
    a, b = _unwrap(a), _unwrap(b)
    if isinstance(a, dict) and isinstance(b, dict):
        for k in list(a) + [k for k in b if k not in a]:
            p = path + '/' + _name(k) if path else _name(k)
            if k not in a:
                out.append((p, '(none)', _txt(b[k])))
            elif k not in b:
                out.append((p, _txt(a[k]), '(none)'))
            else:
                _walk(a[k], b[k], p, out)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            out.append((path + ' (items)', str(len(a)), str(len(b))))
        for i in range(max(len(a), len(b))):
            p = '%s[%d]' % (path, i)
            if i >= len(a):
                out.append((p, '(none)', _txt(b[i])))
            elif i >= len(b):
                out.append((p, _txt(a[i]), '(none)'))
            else:
                _walk(a[i], b[i], p, out)
    elif a != b:
        out.append((path, _txt(a), _txt(b)))


def _docs(b):
    ents, secs, _, _, _ = money._load(b)
    out = {}
    for e, txt in zip(ents, secs):
        try:
            doc = json.loads(txt)
        except ValueError:
            doc = {'(not json)': len(txt)}
        for _ in range(2):                            # step over the block wrapper and the section's own key
            if isinstance(doc, dict) and len(doc) == 1:
                doc = next(iter(doc.values()))
        out['%08x' % e[0]] = doc
    return out


def compare(a, b):
    A, B = _docs(a), _docs(b)
    sections, total, left = [], 0, ROWS_ALL
    for sec in list(A) + [s for s in B if s not in A]:
        if sec not in A or sec not in B:
            continue
        rows = []
        _walk(A[sec], B[sec], '', rows)
        if not rows:
            continue
        total += len(rows)
        take = rows[:min(ROWS_PER_SECTION, max(left, 0))]
        left -= len(take)
        sections.append({'section': sec, 'name': savekeys.SECTION_NAMES.get(int(sec, 16)), 'changes': len(rows),
                         'rows': [{'path': p, 'a': x, 'b': y} for p, x, y in take], 'cut': len(take) < len(rows)})
    sections.sort(key=lambda s: s['changes'])          # the few-change sections first: a flag hides there, not in the noise
    return {'feature': 'extrasCompare', 'sections': sections, 'total': total, 'cut': any(s['cut'] for s in sections),
            'onlyA': [s for s in A if s not in B], 'onlyB': [s for s in B if s not in A]}
