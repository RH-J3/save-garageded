"""Extras: Standout spawns (engine/extras_standouts.py, experimental, not tested on a console). A hideout car's
taken flag goes back to false and nothing else changes; a parked owned car goes 32 -> 0x2000 ("just parked") and back;
the finder lists what changed between two saves, the standout ones first. Synthetic saves only."""
import pathlib
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import synth  # noqa: F401  (puts engine/ on the path)
import featurelib as fl
import garage
import gangs as G
import hideoutwatches as HW
import money
import extras_layer
import extras_standouts as RS
import test_gang_clear as tg
import test_garage_unown_158 as tu

CUSTOM = 0x06986915
EXP = {'experimental': True}


def hideout_save():
    """test_gang_clear's save with the cleared Kolt work van garage's slot 0 holding a taken custom vehicle."""
    b, owned = tg.build()
    s = fl.Save(b)
    st = fl.Stats(s.text(fl.STATS))
    o = tg.o(tg.CLEARED)
    assert st.set(G.B_SLOT_ITEM, G.SLOTS[0], CUSTOM, 'item', o) and st.set(G.B_SLOT_TAKEN, G.SLOTS[0], True, 'taken', o)
    s.set_text(fl.STATS, st.apply()[0])
    return s.build(), o, owned


def owned_patch(owned):
    return mock.patch.object(HW, '_owned', return_value=(owned, {'lucia': set(), 'jason': set()}))


def sections(b):
    ents, secs, _, _, _ = money._load(b)
    return {e[0]: x for e, x in zip(ents, secs)}


class Hideout(unittest.TestCase):
    def setUp(self):
        self.b, self.o, owned = hideout_save()
        p = owned_patch(owned)
        p.start()
        self.addCleanup(p.stop)

    def test_read_lists_the_car(self):
        cars = RS.read(self.b)['hideout']['cars']
        me = [c for c in cars if c['owner'] == fl.hexid(self.o)]
        self.assertEqual(len(me), 1)
        self.assertTrue(me[0]['taken'])
        self.assertEqual(me[0]['item'], 'Custom vehicle')

    def test_reset_flips_only_the_taken_flag(self):
        edit = dict(EXP, hideout=[{'owner': fl.hexid(self.o), 'slot': fl.hexid(G.SLOTS[0])}])
        out, log = RS.apply(self.b, edit)
        self.assertEqual([x['step'] for x in log], ['hideout'])
        st = fl.Stats(fl.Save(out).text(fl.STATS))
        self.assertFalse(st.value(G.B_SLOT_TAKEN, G.SLOTS[0], self.o))
        self.assertEqual(st.value(G.B_SLOT_ITEM, G.SLOTS[0], self.o) & 0xffffffff, CUSTOM)
        self.assertEqual(st.value('uniqueitemsfound', 0, self.o), 1)          # the counters stay
        a, z = sections(self.b), sections(out)
        self.assertEqual([h for h in a if a[h] != z[h]], [fl.STATS])
        self.assertEqual(RS.apply(out, edit), (out, []))                       # again: nothing to do
        out2, _ = extras_layer.apply(self.b, {'standouts': edit})                # through the layer's one door
        self.assertEqual(out2, out)

    def test_refusals(self):
        safe = dict(EXP, hideout=[{'owner': fl.hexid(tg.o(tg.FOUND)), 'slot': fl.hexid(G.SLOTS[1])}])
        with self.assertRaises(fl.FeatureError) as e:
            RS.apply(self.b, safe)                                             # a safe, not a car
        self.assertEqual(str(e.exception), 'not_a_vehicle_slot')
        with self.assertRaises(fl.FeatureError) as e:
            RS.apply(self.b, {'hideout': safe['hideout']})
        self.assertEqual(str(e.exception), 'experimental_only')


def car_save(bits=32):
    """One car parked in a Real Estate garage, VehicleBitSets = bits."""
    pid = tu.REAL_ESTATE[0]
    model = next(m['name'] for m in garage.MODELS.values() if m.get('name'))
    b = tu.make_save(props=[(pid, 100)], cars=[(model, pid, 0, 0x1234abcd, pid)])
    if bits != 32:
        s = fl.Save(b)
        t = s.text(money.SEC_INV)
        v = garage._view(t)
        t, _ = garage._write_untag(t, v, [(v['vehicles'][0], 32, bits)])
        s.set_text(money.SEC_INV, t)
        b = s.build()
    return b


class JustParked(unittest.TestCase):
    def bits(self, b):
        return garage._view(fl.Save(b).text(money.SEC_INV))['vehicles'][0]['cols'][garage.V_BITS]

    def test_there_and_back(self):
        b = car_save()
        cars = RS.read(b)['cars']
        self.assertEqual(cars, [])                                             # a plain car, not a standout: not listed
        out, log = RS.apply(b, dict(EXP, justParked=['1234abcd']))
        self.assertEqual(self.bits(out), RS.JUST_PARKED)
        self.assertEqual(log[0]['step'], 'justParked')
        a, z = sections(b), sections(out)
        self.assertEqual([h for h in a if a[h] != z[h]], [money.SEC_INV])
        listed = RS.read(out)['cars']
        self.assertTrue(listed and listed[0]['justParked'])                   # a just-parked car is listed
        back, log2 = RS.apply(out, dict(EXP, owned=['1234abcd']))
        self.assertEqual(sections(back), sections(b))
        self.assertEqual(log2[0]['step'], 'owned')

    def test_refusals(self):
        b = car_save(bits=32 | 0x400)                                          # out of the garage / at a shop
        with self.assertRaises(fl.FeatureError) as e:
            RS.apply(b, dict(EXP, justParked=['1234abcd']))
        self.assertEqual(str(e.exception), 'not_parked_owned')
        with self.assertRaises(fl.FeatureError) as e:
            RS.apply(car_save(), dict(EXP, justParked=['deadbeef']))
        self.assertEqual(str(e.exception), 'stale_item')


if __name__ == '__main__':
    unittest.main()
