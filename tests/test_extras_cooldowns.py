"""Extras layer: re-arm street encounters (all families) and end place cooldowns (extras_cooldowns.py). Synthetic only."""
import json
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import test_encounters_193 as T  # noqa: E402  (builders; puts engine on sys.path)
import featurelib as fl  # noqa: E402
import extras_cooldowns as C  # noqa: E402
import encounters as E  # noqa: E402


def groups_of(b):
    d = json.loads(fl.Save(b).text(C.SEC))[fl.CODE][fl.key(C.SEC)][C.K_GROUPS]
    return d[C.K_GNAMES]['$data'], d[E.K_EXPIRE]['$data']


def fc_of(b):
    d = json.loads(fl.Save(b).text(C.SEC))[fl.CODE][fl.key(C.SEC)][E.K_FC]
    return d[E.K_NAMES]['$data'], d[E.K_EXPIRE]['$data']


class Read(unittest.TestCase):
    def test_lists_every_family_and_place(self):
        r = C.read(T.save())
        self.assertNotIn('problem', r)
        ids = [f['id'] for f in r['families']]
        self.assertEqual(sorted(ids), sorted({fl.hexid(x[0]) for x in T.RECORDS}))
        d = next(f for f in r['families'] if f['id'] == '3a4319f1')
        self.assertEqual((d['name'], d['never'], d['tested']), ('Dumpster Lawyer', 6, 'xbox'))
        self.assertEqual(len(r['places']), 1)
        self.assertEqual(r['places'][0]['state'], 'timed')

    def test_garbage(self):
        self.assertEqual(C.read(b'nope')['problem'], 'layout_changed')


class Apply(unittest.TestCase):
    def test_needs_experimental(self):
        with self.assertRaises(fl.FeatureError):
            C.apply(T.save(), {'families': 'all'})

    def test_all_families_never_only(self):
        b = T.save()
        out, log = C.apply(b, {'experimental': True, 'families': 'all'})
        names, ex = fc_of(out)
        self.assertNotIn(C.NEVER, ex)
        self.assertIn(95214, ex)                       # a running timer is left alone without 'timed'
        self.assertEqual(log[0]['from'], 9)
        self.assertEqual(C.read(out)['families'][0]['never'], 0)

    def test_timed_too(self):
        out, _ = C.apply(T.save(), {'experimental': True, 'families': 'all', 'timed': True})
        self.assertEqual(set(fc_of(out)[1]), {0})

    def test_one_family(self):
        out, _ = C.apply(T.save(), {'experimental': True, 'families': ['dea69078']})
        names, ex = fc_of(out)
        for n, e in zip(names, ex):
            if n == T.CLERK:
                self.assertEqual(e, 0)
            elif n == T.DUMP:
                self.assertEqual(e, C.NEVER)

    def test_place_groups(self):
        out, log = C.apply(T.save(), {'experimental': True, 'groups': 'all'})
        self.assertEqual(groups_of(out)[1], [0])
        self.assertEqual(fc_of(out), fc_of(T.save()))
        self.assertEqual(log[0]['label'], 'Place cooldowns ended (experimental)')

    def test_nothing_to_do(self):
        b = T.save(records=[(T.DUMP, 0, 0, 1)])
        self.assertEqual(C.apply(b, {'experimental': True, 'families': 'all'}), (b, []))

    def test_bad_request(self):
        for bad in ({'experimental': True, 'families': ['zz']}, {'experimental': True, 'x': 1}, 'all'):
            with self.assertRaises(fl.FeatureError):
                C.apply(T.save(), bad)


if __name__ == '__main__':
    unittest.main()
