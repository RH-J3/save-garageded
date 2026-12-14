# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Compare two saves (engine/extras_compare.py): changed values, added and removed keys, list growth, the few-change
sections first, and a save compared with itself has nothing."""
import pathlib
import sys
import unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import synth  # noqa: F401  (adds engine/ to sys.path)
import extras_compare


def save(a, b):
    return synth.container([(0x11111111, synth.code_section(0x11111111, a)), (0x22222222, synth.code_section(0x22222222, b))])


class Compare(unittest.TestCase):
    def test_same_save_has_nothing(self):
        s = save({'x': 1, 'l': [1, 2]}, {'y': True})
        r = extras_compare.compare(s, s)
        self.assertEqual((r['total'], r['sections']), (0, []))

    def test_changes_found(self):
        a = save({'x': 1, 'l': [{'k': 1}], 'gone': 5}, {'y': True, 'z': 1, 'w': 2})
        b = save({'x': 2, 'l': [{'k': 1}, {'k': 2}], 'new': 'v'}, {'y': False, 'z': 3, 'w': 4})
        r = extras_compare.compare(a, b)
        self.assertEqual(r['total'], 8)
        first, second = r['sections']                  # the section with fewer changes first
        self.assertEqual((first['section'], first['changes']), ('22222222', 3))
        rows = {x['path']: (x['a'], x['b']) for x in second['rows']}
        self.assertEqual(rows['x'], ('1', '2'))
        self.assertEqual(rows['l (items)'], ('1', '2'))
        self.assertEqual(rows['l[1]'], ('(none)', '{"k":2}'))
        self.assertEqual(rows['gone'], ('5', '(none)'))
        self.assertEqual(rows['new'], ('(none)', 'v'))
        self.assertEqual({x['path']: (x['a'], x['b']) for x in first['rows']}['y'], ('true', 'false'))


if __name__ == '__main__':
    unittest.main()
