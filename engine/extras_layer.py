# Extras layer of this unofficial version (not in official Save Garage). GNU GPL v3, as the rest of Save Garage.
"""One door for the Extras modules, so upstream files only carry three small EXTRAS hooks:
  POST /api/patch {'extras': {'cooldowns': {...}}}        -> apply(b, edits)  (savedit step 'extras')
  GET  /api/extras/read?file=&what=clock|deep|cooldowns|scout|temper|tough|summary|standouts
  GET  /api/extras/vault                                   -> upstream's backup list
  GET  /api/extras/vault/summary?backup=&container=        -> summary of one kept save
"""

# pictures the page may load from elsewhere (models3d.page_csp): NPC swap pictures from GTA VI Explorer (ui/extras-main.js)
IMG_ORIGINS = ('https://six.mics.dev',)

import extras_clock
import extras_cooldowns
import extras_scout
import extras_spec
import extras_standouts
import extras_temper
import extras_tough
import extras_vault

READERS = {'clock': extras_clock.read, 'deep': extras_clock.deep, 'cooldowns': extras_cooldowns.read, 'scout': extras_scout.read, 'temper': extras_temper.read, 'tough': extras_tough.read,
           'summary': extras_vault.summary, 'standouts': extras_standouts.read}
WRITERS = {'cooldowns': extras_cooldowns.apply, 'clock': extras_clock.apply, 'tough': extras_tough.apply, 'spec': extras_spec.apply, 'standouts': extras_standouts.apply}


class LayerError(Exception):
    pass


def read(what, b):
    fn = READERS.get(what)
    if fn is None:
        raise LayerError('bad_request')
    return fn(b)


def apply(b, edits):
    if not isinstance(edits, dict) or set(edits) - set(WRITERS):
        raise LayerError('bad_request')
    log = []
    for k in WRITERS:                     # a fixed order
        if edits.get(k):
            b, l = WRITERS[k](b, edits[k])
            log += l
    return b, log
