# extras-tools

Tools for Vice Versa's own additions (run from the repo root).

| Tool | What it does |
| --- | --- |
| `package_vv.sh` | Builds the Windows, macOS and Linux packages with Save Garage's own `scripts/package_release.sh`, named Vice Versa. `.github/workflows/extras-release.yml` runs it on every push to main. |
| `gen_npcpics.py characters.json` | Builds `ui/extras-npcpics.json`: each NPC swap look's model hash mapped to its picture on GTA VI Explorer (six.mics.dev, `explorer/data/characters.json`). Pictures are loaded from that site when shown; none is bundled. |

Updating to a new Save Garage release: merge `upstream/main` (the official repository), check that the `EXTRAS` hooks in `engine/app.py`, `engine/savedit.py`, `engine/models3d.py`, `ui/app.js`, `ui/i18n.js` and `ui/index.html`
are still in place.

The page's source keeps Save Garage's own words. `brand()` in `ui/i18n.js` (EXTRAS) shows the name Vice Versa where the
page names the app, and leaves the credits, footer and notices (`data-vv-keep`) naming Save Garage and NotHGM.
