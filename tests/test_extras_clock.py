"""Extras clock lab: the read-only clock report, its candidates, and a candidate turned into a Save data edit. Synthetic."""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import synth  # noqa: E402
import featurelib as fl  # noqa: E402
import money  # noqa: E402
import extras_clock as C  # noqa: E402
import extras_layer as L  # noqa: E402
import savebrowse  # noqa: E402

RATE = '$0x%08x' % C.joaat('MillisecondsPerGameMinute')


def save(simple=None, stats=None):
    simple = simple if simple is not None else {'$0xc8893d05': 9, '$0xfb8c5018': 30, '$0xae65d6cb': 0, '$0xdbcb068b': 4, '$0xbb64a995': 5,
                                                '$0x9ebbbabf': 2026, '$0xa3808255': 0, RATE: 6000, '$0x11111111': 6000,
                                                '$0x22222222': False, '$0x33333333': 77}
    return synth.container([(money.SEC_STAT, synth.stats_section(stats or [('int32', 'completionstate', 'x', fl.STORY, 1)])),
                            (C.SIMPLE, synth.code_section(C.SIMPLE, simple)),
                            (C.TOD, synth.code_section(C.TOD, {'$0x8926653a': [{'$0x44444444': True, '$0x55555555': 3}]}))])


class Clock(unittest.TestCase):
    def test_joaat(self):
        self.assertEqual(C.joaat('cheatsactive'), C.CHEATS_ACTIVE)
        self.assertEqual(C.joaat('GameClockHour'), 0xc8893d05)
        self.assertEqual(C.joaat('moneyCheated'), 0xa3808255)

    def test_report(self):
        r = L.read('clock', save())
        self.assertEqual(r['cheatMarks']['moneyCheated'], '0')
        self.assertIs(r['cheatMarks']['cheatsActiveStat'], False)
        got = {tuple(c['path'][-1:]): c for c in r['candidates']}
        self.assertEqual(got[(RATE,)]['lead'], 'rate')
        self.assertTrue(got[(RATE,)]['named'])
        self.assertEqual(got[('$0x11111111',)]['lead'], 'rate')          # an unnamed 6000
        self.assertEqual(got[('$0x22222222',)]['lead'], 'hold')          # a switch in SimpleVariables
        self.assertEqual(got[('$0x44444444',)]['lead'], 'hold')          # a switch in the checkpoint
        self.assertNotIn(('$0x33333333',), got)                          # an ordinary number
        self.assertNotIn(('$0xc8893d05',), got)                          # the clock itself is the World tab's
        self.assertEqual(r['candidates'][0]['path'][-1], RATE)           # a named lead comes first
        self.assertTrue(next(s for s in r['sections'] if s['id'] == 'persist')['missing'])

    def test_cheat_stat_seen(self):
        r = C.read(save(stats=[('bool', 'cheatsactive', 0, fl.STORY, False), ('int32', 'timescheated', 0, fl.STORY, 2)]))
        self.assertIs(r['cheatMarks']['cheatsActiveStat'], True)
        self.assertEqual({(x['stat'], x['value']) for x in r['cheatMarks']['stats']}, {('cheatsactive', False), ('timescheated', 2)})

    def test_candidate_as_raw_edit(self):
        b = save()
        c = C.read(b)['candidates'][0]
        out, log = savebrowse.apply(b, [{'section': c['section'], 'path': c['path'], 'value': c['raw'], 'newValue': 60000}])
        self.assertEqual(C.read(out)['candidates'][0]['raw'], '60000')
        with self.assertRaises(savebrowse.BrowseError):                  # a recipe made for another save is refused
            savebrowse.apply(b, [{'section': c['section'], 'path': c['path'], 'value': '5', 'newValue': 60000}])


class Deep(unittest.TestCase):
    def test_shape(self):
        d = L.read('deep', save())
        sec = next(x for x in d['sections'] if x['section'] == '%08x' % C.TOD)
        self.assertEqual(sec['name'], 'ScriptTimeOfDayCheckpoint')
        self.assertEqual(sec['tables'][0]['rows'], [['true', '3']])
        simple = next(x for x in d['sections'] if x['section'] == '%08x' % C.SIMPLE)
        self.assertIn(['GameClockHour', 'int', 1, '9'], simple['keys'])
        self.assertIn('problem', d['cheatStates'])                       # this synthetic save has no unlock lists


class States(unittest.TestCase):
    def test_set_state(self):
        import cheatdata
        ids = [c[1] for c in cheatdata.CHEATS] + [cheatdata.STORY_MARKER]
        half = len(ids) // 2
        lists = [(0x6df5d2cf, ids[:half]), (0x7f587594, ids[half:])]
        b = synth.container([(money.SEC_STAT, synth.stats_section([('int32', 'completionstate', 'x', fl.STORY, 1)]))] + [
            (h, synth.code_section(h, {'$0xc17a88eb': {'$content': 'int_array', '$data': [i if i < 2 ** 31 else i - 2 ** 32 for i in part]},
                                       '$0xd681b464': {'$content': 'char_array', '$data': [0] * len(part)}})) for h, part in lists])
        before = C.cheat_states(b)
        pid = next(c['id'] for c in before['cheats'] if c['name'] == 'Pause Time of Day')
        out, log = L.apply(b, {'clock': {'experimental': True, 'cheatStates': {pid: 255}}})
        after = {c['id']: c['state'] for c in C.cheat_states(out)['cheats']}
        self.assertEqual(after[pid], 255)
        self.assertEqual(sum(1 for c in before['cheats'] if after[c['id']] != c['state']), 1)
        self.assertEqual(L.apply(out, {'clock': {'experimental': True, 'cheatStates': {pid: 255}}})[1], [])
        import featurelib
        for bad in ({'cheatStates': {pid: 255}}, {'experimental': True, 'cheatStates': {pid: 256}}, {'experimental': True, 'cheatStates': {'00000001': 2}}):
            with self.assertRaises(featurelib.FeatureError):
                C.apply(b, bad)


if __name__ == '__main__':
    unittest.main()
