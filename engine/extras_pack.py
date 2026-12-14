# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Test packs (Xbox cloud editor): several versions of ONE save, each with its own edits, put into other save slots of
the same download in one go, so one Send to Xbox and one start of the game cover many tests (the game reads the cloud's
saves only when it starts; the load menu then switches between the versions without leaving the game).

  POST /api/extras/pack {'slot': <the open save's file>, 'selectionId': ..., 'tests': [
        {'name': 'Body grade 3', 'container': <the cloud slot it goes into>, 'edits': {what /api/patch takes}}, ...]}
  -> {'job': id}; when the job is done every test is in its slot's editable file, as Save Garage's own "Open a save
     from this computer" puts a save into a slot (Controller.put): nothing is sent until Send to Xbox, which makes its
     own fresh backup first.

Each test is the open save as downloaded (never its saved edits) with that test's edits applied by savedit.apply, as
Save edits does it, packed under the open save's header moved to the target slot (platforms.retarget, as a placed save
is), with the title the load menu shows set to "T<n> <name>". A test with no edits is a plain copy (a control).
The save a test replaces is in the download's backup, and in the backup Send to Xbox makes, as with any placed save.
The Autosave is never a target (the game writes over it), and neither is the open save itself.
"""
import re
import struct

MAX_TESTS = 14
NAME_RE = re.compile(r'[A-Za-z0-9 .,+_()#/-]{1,40}')


def title_for(n, name):
    return ('T%d %s' % (n, name)).strip()[:60]


def plan(app, body):
    """The request checked: (slot, [(n, name, container, edits)]). Raises app.Fail."""
    F = app.Fail
    if not isinstance(body, dict) or not isinstance(body.get('tests'), list):
        raise F('bad_request')
    tests = body['tests']
    if not 1 <= len(tests) <= MAX_TESTS:
        raise F('bad_request', 'between 1 and %d tests' % MAX_TESTS)
    if not app.STATE.get('xboxCloudSession'):
        raise F('pack_xbox_editor_only')
    slot = app.slot_by_file(body.get('slot')) if isinstance(body.get('slot'), str) else None
    if not slot or not slot.get('xboxContainer'):
        raise F('bad_slot')
    out, seen = [], {slot['xboxContainer']}
    for n, t in enumerate(tests, 1):
        if not isinstance(t, dict) or not isinstance(t.get('name'), str) or not NAME_RE.fullmatch(t['name'].strip()):
            raise F('pack_bad_name', 'test %d' % n)
        container = t.get('container')
        if not isinstance(container, str) or container in seen:
            raise F('pack_bad_target', 'test %d: each test needs its own slot, and not the open save\'s' % n)
        seen.add(container)
        try:
            edits = app.patch_edits(t.get('edits') or {})
        except ValueError as e:
            raise F('bad_request', 'test %d: %s' % (n, e)) from None
        out.append((n, t['name'].strip(), container, edits))
    return slot, out


def build(app, slot, tests):
    """Runs in a job. Every test is made and checked before the first one is put into the download."""
    from xbox_cloud.common import ToolError, safe_file
    from xbox_cloud import errors
    X, P = app.xboxsave, app.platforms
    c = app.xbox_cloud()
    try:
        keys = app.xbox_keys()
        if keys is None:
            raise ToolError('xbox_keys_missing')
        if not c.batch or app.STATE.get('xboxCloudSession') != c.batch.name:
            raise ToolError('xbox_no_download')
        base = c.target_save(slot['xboxContainer'])
        head = safe_file(c.batch, base['original']).read_bytes()[:X.HDR]
        orig = app.slot_bytes(slot)
        made = []
        for n, name, container, edits in tests:
            save = c.target_save(container)
            if save['slot'] == X.AUTOSAVE_SLOT:
                raise app.Fail('pack_bad_target', 'test %d: the Autosave can\'t hold a test' % n)
            try:
                data, plog = app.savedit.apply(orig, edits)
            except app.money.SaveError as e:
                raise app.Fail('save_' + str(e), 'test %d (%s): %s' % (n, name, getattr(e, 'detail', '') or ''),
                               getattr(e, 'part', None), getattr(e, 'field', None)) from None
            data = app.money.repad(data) if plog else orig
            h = bytearray(P.retarget(head, save['slot']))
            title = title_for(n, name)
            h[X.OFF_TITLE:X.OFF_SLOT] = title.encode('utf-16-le').ljust(X.OFF_SLOT - X.OFF_TITLE, b'\0')
            struct.pack_into('<I', h, X.OFF_CHECKSUM, X.header_checksum(h))
            raw = X.encode(bytes(data), bytes(h), keys, X.XBOX)
            back, bh = X.decode(raw, keys)
            if bytes(back) != bytes(data) or bh.slot != save['slot'] or bh.title != title:
                raise ToolError('xbox_verify_failed')
            made.append((save, raw, title, len(plog)))
            app.log('Test pack: %s -> %s (%d edit step(s))' % (title, save['slot'], len(plog)))
        for save, raw, title, _ in made:
            c.put(save, raw, {'from': 'Test pack', 'slot': base['slot'], 'title': title})
    except ToolError as e:
        raise app.Fail(*errors.classify(e)) from None
    except X.XboxSaveError as e:
        raise app.Fail(e.code, e.detail) from None


def start(app, body):
    slot, tests = plan(app, body)
    return {'job': app.start_job('extras-pack', lambda: build(app, slot, tests))}
