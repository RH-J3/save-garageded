# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""Entry point of ViceVersa.exe: Save Garage in phone mode, with nothing to set up.

Does what scripts/extras_phone.bat does, then starts Save Garage as engine/main.py would:
  * finds this PC's home network address (a UDP socket's chosen source address; no packet is sent),
  * keeps one phone key in %LOCALAPPDATA%\\extras-phone-token.txt (delete it to shut the phone out),
  * listens on this PC and the home network's /24 only, token required (engine/extras_phone.py),
  * opens the Extras page in the browser. Closing this window stops Save Garage.
With --mod it runs a module, as main.py does (the packaged build's workers start that way).
"""
import os
import re
import runpy
import secrets
import socket
import sys
from pathlib import Path

import main as M          # puts engine, workers and vendor on sys.path

TOKEN_RE = re.compile(r'[A-Za-z0-9_-]{32,128}')


def lan_address():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(('192.0.2.1', 9))          # TEST-NET: only picks the route, sends nothing
            ip = s.getsockname()[0]
        finally:
            s.close()
    except OSError:
        return None
    import ipaddress
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return None
    return ip if a.is_private and not a.is_loopback and not a.is_link_local else None


def phone_token():
    f = Path(os.environ.get('LOCALAPPDATA') or Path.home()) / 'extras-phone-token.txt'
    try:
        t = f.read_text('ascii').strip()
        if TOKEN_RE.fullmatch(t):
            return t
    except (OSError, UnicodeDecodeError):
        pass
    t = secrets.token_hex(32)
    try:
        f.write_text(t, 'ascii')
    except OSError:
        pass
    return t


def setup(argv):
    lan = lan_address()
    os.environ['SAVEGARAGE_TOKEN'] = phone_token()
    os.environ['SAVEGARAGE_EXTRAS_PHONE'] = '1' if lan else '0'
    args = ['--open']
    if lan:
        os.environ['SAVEGARAGE_EXTRAS_LAN'] = lan
        net = '.'.join(lan.split('.')[:3]) + '.0/24'
        args += ['--host', '0.0.0.0', '--allow', '127.0.0.0/8,' + net]
    try:
        if os.name == 'nt':
            os.system('title Vice Versa - close this window to stop')
    except Exception:
        pass
    print('Vice Versa')
    print('  PC address: %s' % (lan or 'none found (phone mode off, this PC only)'))
    print('  If Windows asks about the firewall, allow PRIVATE networks only.')
    print('  Vice Versa opens in your browser. Close this window to stop.')
    return args + list(argv)


if __name__ == '__main__':
    M._fix_stdio()
    if len(sys.argv) >= 3 and sys.argv[1] == '--mod':
        mod = sys.argv[2]
        sys.argv = [mod] + sys.argv[3:]
        runpy.run_module(mod, run_name='__main__', alter_sys=True)
    else:
        M._options(setup(sys.argv[1:]))
        M.stack_dump_later()
        import bootstrap
        bootstrap.run(M.BASE)
        import app
        app.main()
