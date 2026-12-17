# Vice Versa extras - GNU GPL v3 (see LICENSE).
"""The 4x4s' full snorkel lists (engine/extras_snorkels.py): every model the game's shops sell snorkels to gets its
whole list in the Mod shop, each word with its shop item, stock and "no snorkel" kept, and the Mod shop's own check
(garage._check_mods) takes them without Experimental FORCE. The '20 Marshall gets none (no shop sells it one)."""
import pathlib
import sys
import unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import synth  # noqa: F401  (adds engine/ to sys.path)
import extras_snorkels as xs
import garage
import garagemods as gm

MARSHALL = 0x49863e9c
CARACARA = 0xf3a5f200


class Snorkels(unittest.TestCase):
    def test_every_shop_model_has_its_whole_list(self):
        for mh, want in xs.SHOP.items():
            sl = gm.slots(mh).get('snorkel')
            self.assertIsNotNone(sl, hex(mh))
            self.assertTrue(set(want) <= set(sl['options']), hex(mh))
            self.assertTrue(sl['nullable'], hex(mh))

    def test_every_snorkel_has_a_shop_item_and_a_name(self):
        for w in xs.EIGHT:
            self.assertTrue(gm.ITEM.get(w), '%08x' % w)
            self.assertTrue(gm.NAME.get(w), '%08x' % w)

    def test_stock_kept(self):
        # the Bison 1800's own configurations hold the Periscope and Capped Tall snorkels
        self.assertEqual(set(gm.slots(0x17b17bf8)['snorkel']['stock']), {xs.PERISCOPE, xs.CAPPED_TALL})

    def test_mod_shop_check_takes_them_without_force(self):
        for w in xs.EIGHT:
            out = garage._check_mods(CARACARA, [('snorkel', w)])
            self.assertEqual(out['snorkel'], (w, gm.ITEM[w]))
        self.assertEqual(garage._check_mods(CARACARA, [('snorkel', None)])['snorkel'][0], None)

    def test_marshall_has_no_snorkel_list(self):
        self.assertNotIn('snorkel', gm.slots(MARSHALL))
        self.assertNotIn(MARSHALL, xs.SHOP)


if __name__ == '__main__':
    unittest.main()
