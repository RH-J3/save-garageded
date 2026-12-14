# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Phone mode: use the Extras page from an iPhone on the home Wi-Fi while the PC runs Save Garage.

Off unless SAVEGARAGE_EXTRAS_PHONE=1 (scripts/extras_phone.bat sets it). Then, and only with a session token
(SAVEGARAGE_TOKEN, required), a device on the allowed home network that carries the token cookie is treated like this
computer for the editor and for the Xbox steps that need no window on the PC: sign-in check, download, open in the
editor, send, list backups, leave. Never from the phone: the /api/local-* file routes, workers, the Xbox app window,
folder pickers, restore and put-back of old saves, the PS5 file routes, updates and quit.

Upstream, a device other than this computer can use the editor but is shut out while an Xbox download is open
(app.py _local_only, localEdit); this lifts that for the token-carrying phone only.
"""
import ipaddress
import os

ON = os.environ.get('SAVEGARAGE_EXTRAS_PHONE') == '1'
LAN = os.environ.get('SAVEGARAGE_EXTRAS_LAN', '').strip()
XBOX_OK = {'signin', 'confirm', 'download', 'editor', 'upload', 'backups', 'leave'}
NEVER_PREFIX = ('/api/local-', '/api/worker/', '/api/xbox/', '/api/update/', '/api/mymods/hq')
NEVER = {'/api/open-history', '/api/recover-slot', '/api/offline-backups', '/api/open-backup-slot', '/api/quit',
         '/api/firewall/disable', '/api/extras/phone', '/api/signout'}


def _lan():
    try:
        ip = ipaddress.ip_address(LAN)
    except ValueError:
        return None
    return LAN if ip.is_private and not ip.is_loopback else None


def extra_hosts():
    """The PC's home network address, as a Host the page may be asked for (app.py OK_HOSTS)."""
    h = _lan() if ON else None
    return [h] if h else []


def phone_ok(client, path, method, allow_nets, token_set, has_token):
    """Whether this request is the phone, to be treated like this computer. has_token: a function (the cookie check)."""
    if not (ON and token_set) or client.is_loopback or not client.is_private:
        return False
    if not any(client in n for n in allow_nets) or not has_token():
        return False
    if path.startswith(NEVER_PREFIX) or path in NEVER:
        return False
    if method == 'POST' and path.startswith('/api/outfit-art'):
        return False
    if path.startswith('/api/xbox-cloud/'):
        return path[len('/api/xbox-cloud/'):] in XBOX_OK
    return True


def link(port, token):
    h = _lan()
    if not (ON and token and h):
        return {'on': False, 'reason': 'off' if not ON else 'no_token' if not token else 'no_lan'}
    return {'on': True, 'url': 'http://%s:%d/?sg_token=%s&extras=1' % (h, port, token), 'host': h, 'port': port}
