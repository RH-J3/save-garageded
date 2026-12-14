"""NPC swap pictures: each character look's model (engine charlooks.PRESETS 'model') matched by its 32-bit hash to a
six.mics.dev character (explorer/data/characters.json hashHex). ui/extras-npcpics.json maps the hash to that site's
thumbnail path; the page loads the picture from six.mics.dev when it is shown (no picture is bundled). Run from the
repo root:
    python extras-tools/gen_npcpics.py characters.json
"""
import json, sys
sys.path.insert(0, 'engine')
import charlooks

BASE = 'https://six.mics.dev/explorer/'

def joaat(s):
    h = 0
    for c in s.lower().encode():
        h = (h + c) & 0xffffffff; h = (h + (h << 10)) & 0xffffffff; h ^= h >> 6
    h = (h + (h << 3)) & 0xffffffff; h ^= h >> 11; h = (h + (h << 15)) & 0xffffffff
    return h

def mhash(m):
    return int(m, 16) if m.startswith('0x') else joaat(m)

M = json.load(open(sys.argv[1]))['models']
by = {}
for m in M:
    if not m.get('thumb'):
        continue
    h = int(m['hashHex'], 16)
    # prefer the first look of a model of many people (_0), and a whole character over a head
    rank = (0 if m['id'].endswith('_0') or m['id'].startswith('ped_') else 1, 0 if m['sub'] != 'Heads' else 1)
    if h not in by or rank < by[h][0]:
        by[h] = (rank, m['thumb'])
want = {}
for p in charlooks.PRESETS.values():
    if p.get('model'):
        h = mhash(p['model'])
        if h in by:
            want['%08x' % h] = by[h][1]
json.dump({'source': 'six.mics.dev GTA VI Explorer (thumbs_hq), loaded from that site', 'base': BASE, 'pics': dict(sorted(want.items()))},
          open('ui/extras-npcpics.json', 'w'), separators=(',', ':'))
print(len(want), 'pictures linked')
