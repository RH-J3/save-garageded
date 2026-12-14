# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Tough lab (engine/extras_tough.py): health, max health, health bar and vest armour past Save Garage's limits."""
import json
import pathlib
import sys
import unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import synth  # noqa: F401  (adds engine/ to sys.path)
import featurelib as fl
import extras_tough as T
import growth
import player
import world
import test_growth


def save(vest=150.0):
    base = test_growth.save_bytes(cap=100)
    ents, secs, gaps, head, tail = __import__('money')._load(base)
    ped = ('{"%s":{"%s":{"%s":200.000000,"%s":100.000000,"$0x11111111":7}}}'
           % (fl.CODE, fl.key(world.PED), world.HEALTH, world.MAX_HEALTH)).encode()
    def part(a, m):
        return {world.ARMOUR: a, world.MAX_ARMOUR: m, '$0x8034969a': False}
    outfits = [{'$key': {'$data': '0x%08x' % player.OUTFIT_KEY[w]},
                world.ARMOUR_PARTS: [part(0, 0), part(vest, vest)] + [part(0, 0)] * 4, player.K_CACHED: vest > 0} for w in ('jason', 'lucia')]
    looks = json.dumps({fl.CODE: {fl.key(world.LOOKS): {world.OUTFITS: outfits}}}, separators=(',', ':')).encode()
    looks = looks.replace(b':0,', b':0.000000,').replace(b':150.0', b':150.000000').replace(b':0.0,', b':0.000000,')
    secs_list = [(e[0], s) for e, s in zip(ents, secs)] + [(world.PED, ped), (world.LOOKS, looks)]
    return synth.container(secs_list)


class Tough(unittest.TestCase):
    def test_read(self):
        r = T.read(save())
        self.assertEqual((r['health'], r['maxHealth']), (200.0, 100.0))
        self.assertEqual(r['capacity']['lucia']['value'], 100)
        self.assertEqual(r['vest']['jason'], {'armour': 150.0, 'max': 150.0})
        self.assertTrue(any(x['raw'] == '7' for x in r['ped']))

    def test_past_the_limits(self):
        b, log = T.apply(save(), {'experimental': True, 'health': 1000, 'maxHealth': 1000,
                                  'capacity': {'lucia': 150, 'jason': 150}, 'vest': {'lucia': 1000}})
        r = T.read(b)
        self.assertEqual((r['health'], r['maxHealth']), (1000.0, 1000.0))
        self.assertEqual(r['capacity']['jason']['copies'], [150] * 4)
        self.assertEqual(r['vest']['lucia'], {'armour': 1000.0, 'max': 1000.0})
        self.assertEqual(r['vest']['jason'], {'armour': 150.0, 'max': 150.0})
        self.assertEqual(growth.MAX, 100)                     # the upstream limit is back
        self.assertEqual(len(log), 5)

    def test_refusals(self):
        for e in ({'health': 1000}, {'experimental': True}, {'experimental': True, 'health': 0},
                  {'experimental': True, 'capacity': {'lucia': 5000}}, {'experimental': True, 'capacity': {'lucia': 1.5}},
                  {'experimental': True, 'other': 1, 'health': 5}):
            with self.assertRaises((T.ToughError, fl.FeatureError)):
                T.apply(save(), e)
        with self.assertRaises(T.ToughError):
            T.apply(save(vest=0.0), {'experimental': True, 'vest': {'lucia': 500}})

    def test_same_value_changes_nothing(self):
        s = save()
        self.assertEqual(T.apply(s, {'experimental': True, 'health': 200}), (s, []))


class GameWayAndZones(unittest.TestCase):
    def test_bar_game_way_leaves_stats(self):
        b, log = T.apply(save(), {'experimental': True, 'bar': {'lucia': 130}})
        r = T.read(b)
        self.assertEqual(r['capacity']['lucia']['copies'], [130, 130, 100, 100])
        self.assertEqual(r['attributes']['lucia'][0], 130)
        self.assertEqual(len(log), 1)

    def test_all_parts(self):
        b, log = T.apply(save(vest=0.0), {'experimental': True, 'allParts': {'jason': 5000}})
        r = T.read(b)
        self.assertEqual(r['parts']['jason'], [{'armour': 5000.0, 'max': 5000.0}] * 6)
        self.assertEqual(r['parts']['lucia'][0], {'armour': 0.0, 'max': 0.0})
        self.assertIn(b'true', b)
        self.assertEqual(T.apply(b, {'experimental': True, 'allParts': {'jason': 5000}}), (b, []))

    def test_one_way_at_a_time(self):
        with self.assertRaises(T.ToughError):
            T.apply(save(), {'experimental': True, 'bar': {'lucia': 130}, 'capacity': {'lucia': 130}})

    def test_effects_missing_is_none(self):
        self.assertIsNone(T.read(save())['effects'])


class WearTheVest(unittest.TestCase):
    def test_vest_put_on_then_raised(self):
        import test_vest_state as V
        b = V.save(V.character('lucia', armour=150.0, top=150.0, cached=True), V.character('jason'),
                   [V.vest_row('lucia')], [])
        self.assertEqual(V.vest_of(b, 'lucia')['state'], 'stored')
        self.assertEqual(T.read(b)['wear']['lucia'], {'state': 'stored', 'canWear': True})
        out, log = T.apply(b, {'experimental': True, 'wearVest': ['lucia'], 'vest': {'lucia': 300}})
        self.assertEqual(V.vest_of(out, 'lucia')['state'], 'worn')
        self.assertEqual(T.read(out)['vest']['lucia'], {'armour': 300.0, 'max': 300.0})
        with self.assertRaises(T.ToughError):
            T.apply(b, {'experimental': True, 'wearVest': 'lucia'})


class ThroughSaveEdit(unittest.TestCase):
    def test_patch_key(self):
        import savedit
        b, log = savedit.apply(save(), {'extras': {'tough': {'experimental': True, 'health': 1000, 'maxHealth': 1000}}})
        self.assertEqual(T.read(b)['health'], 1000.0)
        self.assertTrue(any('Tough lab' in x.get('label', '') for x in log))


if __name__ == '__main__':
    unittest.main()
