# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Save Vault timeline and "What changed" recap.

Save Garage 1.58.0 already keeps every Xbox download on the PC (xbox-cloud/downloads/<time>) and the cloud's state
before each send, and can put any of those saves back (Restore an older save: /api/xbox-cloud/backups and
/api/xbox-cloud/putback). This adds, read only:
  summary(b): the plain facts of one save (money by kind, a short list of headline stats, every labelled stat for the
    recap, number of cars).
  kept_save(app, backup_id, container): the decoded bytes of one story save of a kept backup (same checks as upstream:
    the backup's own index, safe_file, the user's keys).
  diff(a, b): what changed from summary a to summary b, in plain words, biggest money first.
Nothing here writes a save or the cloud. Putting a save back stays upstream's putback (a fresh cloud backup first).
"""
import money
import savedit

# headline stats, by the label the game gives them (gamelabels): shown on the timeline when the save has them
HEADLINE = ('Time played', 'Total play time', '100% completion', 'Missions passed', 'Story missions passed',
            'Vehicles stolen', 'Cars stolen', 'People killed', 'Kills', 'Times wanted', 'Distance traveled')
MONEY_NAME = {'bank': 'Bank (BuckMe)', 'savings': 'Family Savings', 'stash': 'Bed stash', 'cash': 'Cash'}
WHO = {0: 'Lucia', 1: 'Jason'}


def summary(b):
    out = {'money': {}, 'stats': {}, 'headline': {}, 'cars': None}
    try:
        for x in money.scan(b)['items']:
            k = x.get('kind')
            if k in MONEY_NAME:
                key = '%s (%s)' % (MONEY_NAME[k], WHO.get(x.get('inv'), 'inv %s' % x.get('inv')))
                out['money'][key] = out['money'].get(key, 0) + int(x.get('value') or 0)
    except Exception as e:
        out['moneyProblem'] = type(e).__name__
    try:
        t = savedit.stats_table(savedit.section(b, money.SEC_STAT))
        for G in t['groups']:
            if G['type'] not in ('int32', 'u32', 'int64', 'float'):
                continue
            for r, v in enumerate(G['value']):
                lab = t['labels'].get('%s:%d' % (G['key'], r))
                if lab and isinstance(v, (int, float)):
                    out['stats'][lab] = out['stats'].get(lab, 0) + v
        out['headline'] = {k: out['stats'][k] for k in HEADLINE if k in out['stats']}
    except Exception as e:
        out['statsProblem'] = type(e).__name__
    try:
        import garage
        g = garage.read(b)
        out['cars'] = len(g.get('vehicles') or [])
    except Exception:
        pass
    out['total'] = sum(out['money'].values())
    return out


def diff(a, b, top=40):
    """[{'kind': 'money'|'cars'|'stat', 'label', 'from', 'to', 'change'}] from summary a to summary b."""
    rows = []
    for k in sorted(set(a.get('money', {})) | set(b.get('money', {}))):
        x, y = a['money'].get(k, 0), b['money'].get(k, 0)
        if x != y:
            rows.append({'kind': 'money', 'label': k, 'from': x, 'to': y, 'change': y - x})
    if a.get('total') != b.get('total'):
        rows.insert(0, {'kind': 'money', 'label': 'All money', 'from': a.get('total'), 'to': b.get('total'),
                        'change': (b.get('total') or 0) - (a.get('total') or 0)})
    if a.get('cars') is not None and b.get('cars') is not None and a['cars'] != b['cars']:
        rows.append({'kind': 'cars', 'label': 'Cars kept', 'from': a['cars'], 'to': b['cars'], 'change': b['cars'] - a['cars']})
    st = []
    for k in set(a.get('stats', {})) | set(b.get('stats', {})):
        x, y = a['stats'].get(k, 0), b['stats'].get(k, 0)
        if x != y:
            st.append({'kind': 'stat', 'label': k, 'from': x, 'to': y, 'change': y - x})
    head = set(HEADLINE)
    st.sort(key=lambda r: (r['label'] not in head, -abs(r['change'])))
    return rows + st[:top]


def kept_save(app, backup_id, container):
    """The decoded JSAV of one story save in a kept Xbox backup (ids as /api/xbox-cloud/backups lists them)."""
    from xbox_cloud.common import read_json, safe_file
    from xbox_cloud.controller import KEPT_ID_RE
    c = app.xbox_cloud()
    if not (isinstance(backup_id, str) and KEPT_ID_RE.fullmatch(backup_id)):
        raise ValueError('xbox_no_such_backup')
    found = next((f for i, f, k in c.kept_folders() if i == backup_id), None)
    if found is None:
        raise ValueError('xbox_no_such_backup')
    b = read_json(found / 'backup.json')
    X = app.xboxsave
    for cont in b['containers']:
        if cont['container']['fileName'] != container:
            continue
        atoms = {a['name']: a for a in cont['atoms']}
        raw = safe_file(found, atoms[X.BLOB_DATA]['path']).read_bytes()
        keys = app.xbox_keys()
        if keys is None:
            raise ValueError('xbox_keys_missing')
        jsav, _ = X.decode(raw, keys)
        return jsav
    raise ValueError('xbox_no_such_slot')
