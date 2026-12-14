"""Extras phone mode (extras_phone.py): which requests from the iPhone are treated like the PC."""
import importlib
import ipaddress
import os
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'engine'))

NETS = [ipaddress.ip_network('127.0.0.0/8'), ipaddress.ip_network('192.168.1.0/24')]
PHONE, OUT, PC = ipaddress.ip_address('192.168.1.40'), ipaddress.ip_address('192.168.7.9'), ipaddress.ip_address('127.0.0.1')


def mod(on=True):
    os.environ['SAVEGARAGE_EXTRAS_PHONE'] = '1' if on else '0'
    os.environ['SAVEGARAGE_EXTRAS_LAN'] = '192.168.1.20'
    import extras_phone
    return importlib.reload(extras_phone)


class Phone(unittest.TestCase):
    def ok(self, m, path, method='GET', client=PHONE, token=True, has=True):
        return m.phone_ok(client, path, method, NETS, token, lambda: has)

    def test_allowed(self):
        m = mod()
        for p in ('/api/state', '/api/patch', '/extras-main.js', '/api/extras/read', '/api/xbox-cloud/download', '/api/xbox-cloud/upload',
                  '/api/xbox-cloud/editor', '/api/xbox-cloud/signin'):
            self.assertTrue(self.ok(m, p), p)

    def test_refused(self):
        m = mod()
        for p in ('/api/local-library', '/api/local-delete', '/api/xbox-cloud/app', '/api/xbox-cloud/putback', '/api/xbox-cloud/restore',
                  '/api/xbox-cloud/folder', '/api/xbox/status', '/api/update/install', '/api/quit', '/api/extras/phone', '/api/recover-slot'):
            self.assertFalse(self.ok(m, p), p)
        self.assertFalse(self.ok(m, '/api/outfit-art/x', 'POST'))

    def test_needs_everything(self):
        m = mod()
        self.assertFalse(self.ok(m, '/api/state', token=False))       # no SAVEGARAGE_TOKEN: never
        self.assertFalse(self.ok(m, '/api/state', has=False))         # no cookie
        self.assertFalse(self.ok(m, '/api/state', client=OUT))        # not the home network allowed
        self.assertFalse(self.ok(m, '/api/state', client=PC))         # the PC itself goes the normal way
        self.assertFalse(self.ok(mod(on=False), '/api/state'))        # phone mode off

    def test_link_and_hosts(self):
        m = mod()
        self.assertEqual(m.extra_hosts(), ['192.168.1.20'])
        self.assertEqual(m.link(7283, 'a' * 64)['url'], 'http://192.168.1.20:7283/?sg_token=%s&extras=1' % ('a' * 64))
        self.assertFalse(m.link(7283, '')['on'])
        self.assertEqual(mod(on=False).extra_hosts(), [])


if __name__ == '__main__':
    unittest.main()
