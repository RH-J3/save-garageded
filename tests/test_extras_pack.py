"""EXTRAS: test packs (engine/extras_pack.py) on the synthetic cloud of test_xbox_cloud; never contacts Xbox."""
import sys
from pathlib import Path
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'engine'))
import app
import xboxsave as X
import extras_pack
import test_xbox_cloud as TC
from test_xbox_cloud import story_jsav
from test_xboxsave import KEYS, template


class Packs(unittest.TestCase):
    tearDown = TC.CloudRoundTrips.tearDown

    def setUp(self):
        TC.CloudRoundTrips.setUp(self)
        for slot in ('SARC0004', 'SARC0005'):
            raw = X.encode(story_jsav(77), template(X.XBOX, slot=slot, percent=10.0), KEYS)
            self.c.storage.add(slot + ',savedGame', {X.BLOB_DATA: raw, X.BLOB_HEADER: X.save_game_header(raw)})
        p = patch.object(app, 'xbox_cloud', lambda: self.c)
        p.start()
        self.patches.append(p)
        self.c.download()
        self.c.open_editor()
        self.slot = next(s for s in app.STATE['slots'] if s['inner'] == 'SARC0003')
        self.item = self.slot['items'][0]

    def body(self, tests):
        return {'slot': self.slot['file'], 'selectionId': app.STATE.get('selectionId'), 'tests': tests}

    def money(self, v):
        i = self.item
        return {'money': [{'inv': i['inv'], 'idx': i['idx'], 'value': i['value'], 'newValue': v}]}

    def cloud(self, slot):
        m, _ = self.c.storage.manifest(slot + ',savedGame')
        raw = self.c.storage.download(next(a for a in m['atoms'] if a['name'] == X.BLOB_DATA)['atom'])
        jsav, h = X.decode(raw, KEYS)
        return app.money.scan(jsav)['items'][0]['value'], h

    def test_pack_goes_into_other_slots_in_one_send(self):
        slot, tests = extras_pack.plan(app, self.body([
            {'name': 'Cash 20', 'container': 'SARC0004,savedGame', 'edits': self.money(20)},
            {'name': 'Control', 'container': 'SARC0005,savedGame', 'edits': {}}]))
        before = self.cloud('SARC0003')[0]
        extras_pack.build(app, slot, tests)
        self.assertEqual(self.c.public()['pending'], 2)
        self.c.upload()
        self.assertEqual(sorted(self.c.storage.writes), ['SARC0004,savedGame', 'SARC0005,savedGame'])
        v, h = self.cloud('SARC0004')
        self.assertEqual((v, h.title, h.slot), (20, 'T1 Cash 20', 'SARC0004'))
        v, h = self.cloud('SARC0005')
        self.assertEqual((v, h.title, h.slot), (before, 'T2 Control', 'SARC0005'))
        self.assertEqual(self.cloud('SARC0003')[0], before)             # the open save itself is not written
        self.assertAlmostEqual(h.percent, 53.46, places=2)              # the open save's header, moved to the slot

    def test_refusals(self):
        F = app.Fail
        for tests, code in [
                ([{'name': 'a', 'container': 'SARC0003,savedGame', 'edits': {}}], 'pack_bad_target'),      # the open save
                ([{'name': 'a', 'container': 'SARC0004,savedGame', 'edits': {}},
                  {'name': 'b', 'container': 'SARC0004,savedGame', 'edits': {}}], 'pack_bad_target'),      # one slot twice
                ([{'name': '<b>', 'container': 'SARC0004,savedGame', 'edits': {}}], 'pack_bad_name'),
                ([], 'bad_request')]:
            with self.assertRaises(F) as e:
                extras_pack.plan(app, self.body(tests))
            self.assertEqual(e.exception.code, code)
        slot, tests = extras_pack.plan(app, self.body([{'name': 'a', 'container': 'SARC0015,savedGame', 'edits': {}}]))
        with self.assertRaises(F) as e:
            extras_pack.build(app, slot, tests)
        self.assertEqual(e.exception.code, 'pack_bad_target')
        self.assertEqual(self.c.public()['pending'], 0)                 # nothing was put anywhere

    def test_a_bad_test_stops_the_pack_before_any_is_put(self):
        slot, tests = extras_pack.plan(app, self.body([
            {'name': 'ok', 'container': 'SARC0004,savedGame', 'edits': self.money(20)},
            {'name': 'gone', 'container': 'NOPE,savedGame', 'edits': {}}]))
        with self.assertRaises(app.Fail):
            extras_pack.build(app, slot, tests)
        self.assertEqual(self.c.public()['pending'], 0)


if __name__ == '__main__':
    unittest.main()
