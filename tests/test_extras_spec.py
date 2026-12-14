"""Extras spec test (engine/extras_spec.py): another model's base spec on a parked car's record, the model kept."""
import struct
import sys
import pathlib
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import synth  # noqa: E402,F401  (adds engine/ to sys.path)
from test_garage_trunks_add_157 import base_save  # noqa: E402
import featurelib as fl  # noqa: E402
import garage  # noqa: E402


def add(model, **kw):
    return dict(model=fl.hexid(garage.J(model)), spot='72254fb4:0', record='donor', **kw)


def apply(data, **choice):
    return garage.apply(data, dict(experimental=True, **choice))
import featurelib as fl  # noqa: E402
import garage  # noqa: E402
import savedit  # noqa: E402

XT, XL = 0x5255a737, 0xddc0337e


def record(data):
    v, = garage.read(data)['vehicles']
    recs = fl.payload(fl.Save(data).text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS]
    raws = [garage._record_raw(r) for r in recs]
    return v, [r for r in raws if r is not None and struct.unpack_from('<I', r, 20)[0] == XT]


class Spec(unittest.TestCase):
    def test_swap_and_back(self):
        b, _ = apply(base_save(), add=[add('sandkingxt')])
        v, (r0,) = record(b)
        self.assertEqual(struct.unpack_from('<I', r0, 16)[0], garage.J('sandkingxt_base_spec'))
        out, log = savedit.apply(b, {'extras': {'spec': {'experimental': True, 'cars': {v['key']: 'sandking_4dr'}}}})[:2]
        _, (r1,) = record(out)
        self.assertEqual(struct.unpack_from('<II', r1, 16), (garage.J('sandking_4dr_base_spec'), XT))
        self.assertEqual((r1[:16], r1[20:]), (r0[:16], r0[20:]))
        back = savedit.apply(out, {'extras': {'spec': {'experimental': True, 'cars': {v['key']: ''}}}})[0]
        self.assertEqual(record(back)[1], [r0])

    def test_refused(self):
        b, _ = apply(base_save(), add=[add('sandkingxt')])
        v, _ = record(b)
        for bad in ({'cars': {v['key']: 'sandking_4dr'}}, {'experimental': True, 'cars': {v['key']: 'nosuchmodel'}},
                    {'experimental': True, 'cars': {'00000001': 'sandking_4dr'}}):
            with self.assertRaises(Exception):
                savedit.apply(b, {'extras': {'spec': bad}})


if __name__ == '__main__':
    unittest.main()
