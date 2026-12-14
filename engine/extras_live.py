# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Live updates for people who build this version themselves: the app files of this install taken straight from the
newest commit of a GitHub repository the user names, without downloading and unpacking a release.

  GET  /api/extras/live                       -> status()
  POST /api/extras/live {'action': 'setup', 'repo': 'owner/name', 'branch': 'main', 'token': '...'}
  POST /api/extras/live {'action': 'check'}   -> the newest commit of the branch, and whether this install has it
  POST /api/extras/live {'action': 'apply'}   -> downloads that commit's files and puts them in place
  POST /api/extras/live {'action': 'forget'}  -> removes the repository and the token from this computer

Off until the user sets it up: nothing here runs on its own, and no repository is built in. The token (a read-only
GitHub token, needed for a private repository) stays in the data folder (extras-live.json) and is sent to
api.github.com only; it is never logged and never returned to the page.

apply() replaces the files under engine/, ui/, vendor/ and docs/ with the commit's (files the commit doesn't have are
left alone). What changed decides what the page does next:
  'page'    only ui/ changed: the page reloads, nothing else stops;
  'modules' only Extras modules of the engine changed (engine/extras_*.py, except the ones a start needs): they are
            loaded again in place, so the Xbox connection and the open save stay;
  'restart' anything else in engine/ or vendor/: the app starts again (the page asks for that).
A source checkout (a .git folder) is never written to: use git there.
"""
import importlib
import io
import json
import os
import re
import sys
import tempfile
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

REPO_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}')
BRANCH_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._/-]{0,99}')
TOKEN_RE = re.compile(r'[A-Za-z0-9_]{20,255}')
SHA_RE = re.compile(r'[0-9a-f]{40}')
TREES = ('engine', 'ui', 'vendor', 'docs')
KEEP = ('ui/mm-hq/',)                       # made on this computer (engine/mmhq.py): never replaced
STARTUP = {'extras_live', 'extras_phone', 'extras_main'}     # loaded with the app itself: a change needs a restart
MAX_ZIP = 400 * 1024 * 1024
MAX_FILE = 64 * 1024 * 1024
API = 'https://api.github.com'
AGENT = 'extras-live'


class LiveError(Exception):
    def __init__(self, code, detail=''):
        super().__init__(code)
        self.code, self.detail = code, detail


def _file(app):
    return app.DATA / 'extras-live.json'


def _load(app):
    try:
        c = json.loads(_file(app).read_text('utf-8'))
        return c if isinstance(c, dict) else {}
    except (OSError, ValueError):
        return {}


def _store(app, c):
    f = _file(app)
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f.name + '.tmp')
    tmp.write_text(json.dumps(c), 'utf-8')
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    os.replace(tmp, f)


def writable(app):
    """Why this install can't be updated in place, or None."""
    root = Path(app.ROOT)
    if getattr(sys, 'frozen', False):
        return 'frozen'
    if (root / '.git').exists():
        return 'git'
    if not (root / 'engine' / 'main.py').is_file() or not (root / 'ui').is_dir():
        return 'layout'
    return None if os.access(root / 'engine', os.W_OK) and os.access(root / 'ui', os.W_OK) else 'readonly'


def status(app):
    c = _load(app)
    return {'configured': bool(c.get('repo')), 'repo': c.get('repo') or '', 'branch': c.get('branch') or 'main',
            'token': bool(c.get('token')), 'sha': c.get('sha') or '', 'at': c.get('at') or '',
            'latest': c.get('latest') or None, 'blocked': writable(app)}


def setup(app, repo, branch, token):
    repo, branch, token = str(repo or '').strip(), str(branch or 'main').strip(), str(token or '').strip()
    repo = re.sub(r'^https://github\.com/|\.git$|/$', '', repo)
    if not REPO_RE.fullmatch(repo) or not BRANCH_RE.fullmatch(branch) or '..' in branch:
        raise LiveError('live_bad_repo')
    c = _load(app)
    if token:
        if not TOKEN_RE.fullmatch(token):
            raise LiveError('live_bad_token')
    elif c.get('repo') == repo:
        token = c.get('token') or ''          # the repository as before, token left empty: the one kept
    if c.get('repo') != repo or c.get('branch') != branch:
        c.pop('sha', None)
        c.pop('latest', None)
    c.update(repo=repo, branch=branch, token=token)
    _store(app, c)
    return status(app)


def forget(app):
    try:
        _file(app).unlink()
    except OSError:
        pass
    return status(app)


def _get(c, path, accept, limit, opener=None):
    req = urllib.request.Request(API + path, headers={'Accept': accept, 'User-Agent': AGENT, 'X-GitHub-Api-Version': '2022-11-28'})
    if c.get('token'):
        req.add_unredirected_header('Authorization', 'Bearer ' + c['token'])    # to api.github.com only
    try:
        with (opener or urllib.request.urlopen)(req, timeout=60) as r:
            data = r.read(limit + 1)
    except urllib.error.HTTPError as e:
        raise LiveError({401: 'live_token_refused', 403: 'live_token_refused', 404: 'live_not_found'}.get(e.code, 'live_github'),
                        'HTTP %d' % e.code) from None
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise LiveError('live_offline', type(e).__name__) from None
    if len(data) > limit:
        raise LiveError('live_too_big')
    return data


def check(app, opener=None):
    c = _load(app)
    if not c.get('repo'):
        raise LiveError('live_not_set_up')
    try:
        got = json.loads(_get(c, '/repos/%s/commits/%s' % (c['repo'], c['branch']), 'application/vnd.github+json', 4 << 20, opener))
        sha = got['sha']
        info = got.get('commit') or {}
        latest = {'sha': sha, 'message': str(info.get('message') or '').split('\n')[0][:200],
                  'date': str((info.get('committer') or {}).get('date') or '')[:40]}
    except (ValueError, KeyError, TypeError, AttributeError):
        raise LiveError('live_github', 'unexpected answer') from None
    if not SHA_RE.fullmatch(str(sha)):
        raise LiveError('live_github', 'unexpected answer')
    c['latest'] = latest
    _store(app, c)
    return dict(status(app), new=sha != c.get('sha'))


def _members(z):
    """{relative path: ZipInfo} of the files under TREES in a GitHub zipball (one top folder), refusing anything odd."""
    out = {}
    for info in z.infolist():
        name = info.filename
        if info.is_dir():
            continue
        parts = name.split('/')
        if len(parts) < 3 or parts[1] not in TREES:
            continue
        rel = '/'.join(parts[1:])
        if name.startswith('/') or '\\' in name or any(p in ('', '.', '..') for p in parts) or ':' in rel \
                or (info.external_attr >> 16) & 0o170000 == 0o120000:      # no links
            raise LiveError('live_bad_archive', name[:120])
        if info.file_size > MAX_FILE:
            raise LiveError('live_too_big', rel[:120])
        if rel.startswith(KEEP) or '__pycache__' in parts:
            continue
        out[rel] = info
    return out


def kind_of(changed):
    """What the page does after these files changed: 'none', 'page', 'modules' or 'restart'."""
    if not changed:
        return 'none'
    code = [f for f in changed if not f.startswith(('ui/', 'docs/'))]
    if not code:
        return 'page'
    for f in code:
        m = re.fullmatch(r'engine/(extras_[a-z0-9_]+)\.py', f)
        if not m or m.group(1) in STARTUP:
            return 'restart'
    return 'modules'


def reload_modules(changed):
    """The changed Extras modules loaded again in place (the ones in use; the rest load fresh when first needed), the
    layer that names the others last."""
    names = [re.fullmatch(r'engine/(extras_[a-z0-9_]+)\.py', f).group(1) for f in changed if f.startswith('engine/')]
    importlib.invalidate_caches()
    done = []
    for n in sorted(names, key=lambda n: n == 'extras_layer'):
        if n in sys.modules:
            importlib.reload(sys.modules[n])
            done.append(n)
    if names and 'extras_layer' in sys.modules and 'extras_layer' not in names:
        importlib.reload(sys.modules['extras_layer'])      # it holds the others' functions by reference
        done.append('extras_layer')
    return done


def apply(app, opener=None):
    c = _load(app)
    if not c.get('repo'):
        raise LiveError('live_not_set_up')
    blocked = writable(app)
    if blocked:
        raise LiveError('live_blocked_' + blocked)
    latest = check(app, opener)['latest']
    c = _load(app)
    data = _get(c, '/repos/%s/zipball/%s' % (c['repo'], latest['sha']), 'application/vnd.github+json', MAX_ZIP, opener)
    root = Path(app.ROOT)
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
        files = _members(z)
        if 'engine/main.py' not in files or 'engine/app.py' not in files or 'ui/index.html' not in files:
            raise LiveError('live_bad_archive', 'not this app')
        fresh = {}
        for rel, info in files.items():
            new = z.read(info)
            dest = root.joinpath(*rel.split('/'))
            try:
                if dest.is_file() and dest.stat().st_size == len(new) and dest.read_bytes() == new:
                    continue
            except OSError:
                pass
            fresh[rel] = new
    except zipfile.BadZipFile:
        raise LiveError('live_bad_archive', 'not a zip') from None
    # every changed file is written next to its place first, then all are moved in: a full drive stops before any moved
    staged = []
    try:
        for rel, new in fresh.items():
            dest = root.joinpath(*rel.split('/'))
            dest.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(prefix='.live-', dir=str(dest.parent))
            with os.fdopen(fd, 'wb') as f:
                f.write(new)
            staged.append((tmp, dest))
        for tmp, dest in staged:
            os.replace(tmp, dest)
    except OSError as e:
        for tmp, _ in staged:
            try:
                os.unlink(tmp)
            except OSError:
                pass
        raise LiveError('live_write_failed', type(e).__name__) from None
    changed = sorted(fresh)
    kind = kind_of(changed)
    reloaded = []
    if kind == 'modules':
        try:
            reloaded = reload_modules(changed)
        except Exception as e:                  # a module that doesn't load: a restart shows its error in the window
            app.log('Live update: %s could not be loaded again (%s); restarting instead' % (', '.join(changed)[:200], type(e).__name__))
            kind = 'restart'
    c.update(sha=latest['sha'], at=latest.get('date') or '')
    _store(app, c)
    app.log('Live update: %s, %d file(s) changed (%s)' % (latest['sha'][:8], len(changed), kind))
    return dict(status(app), new=False, changed=changed[:200], count=len(changed), kind=kind, reloaded=reloaded)


def handle(app, body):
    action = body.get('action') if isinstance(body, dict) else None
    if action == 'setup':
        return setup(app, body.get('repo'), body.get('branch'), body.get('token'))
    if action == 'forget':
        return forget(app)
    if action == 'check':
        return check(app)
    if action == 'apply':
        return apply(app)
    raise LiveError('bad_request')
