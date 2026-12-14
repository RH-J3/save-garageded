"""EXTRAS: live updates (engine/extras_live.py) against a pretend GitHub; never goes online."""
import io
import json
import sys
import tempfile
import types
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'engine'))
import extras_live as L

TOKEN = 'github_pat_' + 'a' * 30


class Answer:
    def __init__(self, data): self.data = data
    def read(self, n): return self.data[:n]
    def __enter__(self): return self
    def __exit__(self, *a): pass


class Live(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name) / 'app'
        self.files = {'engine/main.py': b'm', 'engine/app.py': b'a', 'engine/extras_tough.py': b'X = 1\n', 'ui/index.html': b'<p>', 'ui/x.js': b'1'}
        for rel, data in self.files.items():
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_bytes(data)
        self.logs, self.sha, self.seen = [], 'a' * 40, []
        self.app = types.SimpleNamespace(ROOT=root, DATA=Path(self.tmp.name) / 'data', log=self.logs.append)

    def tearDown(self):
        self.tmp.cleanup()

    def opener(self, req, timeout=0):
        self.seen.append((req.full_url, req.unredirected_hdrs.get('Authorization'), req.headers.get('Authorization')))
        if '/commits/' in req.full_url:
            return Answer(json.dumps({'sha': self.sha, 'commit': {'message': 'One\ntwo', 'committer': {'date': '2026-12-13T00:00:00Z'}}}).encode())
        b = io.BytesIO()
        with zipfile.ZipFile(b, 'w') as z:
            for rel, data in self.files.items():
                z.writestr('o-r-1234/' + rel, data)
        return Answer(b.getvalue())

    def test_setup_keeps_the_token_out_of_the_answer(self):
        s = L.setup(self.app, 'https://github.com/owner/name.git', 'main', TOKEN)
        self.assertEqual((s['repo'], s['token'], s['configured']), ('owner/name', True, True))
        self.assertNotIn(TOKEN, json.dumps(s))
        self.assertEqual(L.setup(self.app, 'owner/name', 'main', '')['token'], True)        # empty: the one kept
        for repo, token in (('nope', TOKEN), ('owner/name', 'short'), ('owner/../x', TOKEN)):
            with self.assertRaises(L.LiveError):
                L.setup(self.app, repo, 'main', token)
        self.assertFalse(L.forget(self.app)['configured'])

    def test_apply_says_what_the_page_does_next(self):
        L.setup(self.app, 'owner/name', 'main', TOKEN)
        self.assertEqual(L.apply(self.app, self.opener)['kind'], 'none')
        self.files['ui/x.js'] = b'2'; self.sha = 'b' * 40
        self.assertTrue(L.check(self.app, self.opener)['new'])
        r = L.apply(self.app, self.opener)
        self.assertEqual((r['kind'], r['changed'], r['sha'], r['new']), ('page', ['ui/x.js'], 'b' * 40, False))
        self.assertEqual((self.app.ROOT / 'ui' / 'x.js').read_bytes(), b'2')
        self.files['engine/app.py'] = b'b'; self.sha = 'c' * 40
        self.assertEqual(L.apply(self.app, self.opener)['kind'], 'restart')
        # the token goes to api.github.com only, in a header a redirect doesn't carry on
        self.assertTrue(all(u.startswith('https://api.github.com/') and t == 'Bearer ' + TOKEN and h is None for u, t, h in self.seen))
        self.assertFalse(any(TOKEN in x for x in self.logs))

    def test_kinds(self):
        K = L.kind_of
        self.assertEqual(K([]), 'none')
        self.assertEqual(K(['ui/a.js', 'docs/x.md']), 'page')
        self.assertEqual(K(['ui/a.js', 'engine/extras_tough.py']), 'modules')
        self.assertEqual(K(['engine/extras_live.py']), 'restart')
        self.assertEqual(K(['engine/extras_tough.py', 'engine/savedit.py']), 'restart')
        self.assertEqual(K(['vendor/x.py']), 'restart')

    def test_refusals(self):
        L.setup(self.app, 'owner/name', 'main', TOKEN)
        self.files['engine/../../evil.py'] = b'x'
        with self.assertRaises(L.LiveError) as e:
            L.apply(self.app, self.opener)
        self.assertEqual(e.exception.code, 'live_bad_archive')
        self.assertFalse((Path(self.tmp.name) / 'evil.py').exists())
        del self.files['engine/../../evil.py']
        (self.app.ROOT / '.git').mkdir()
        with self.assertRaises(L.LiveError) as e:
            L.apply(self.app, self.opener)
        self.assertEqual(e.exception.code, 'live_blocked_git')


if __name__ == '__main__':
    unittest.main()
