#!/bin/bash
# EXTRAS: builds Vice Versa's release files exactly as Save Garage builds its own, by running a copy of Save Garage's
# scripts/package_release.sh (Windows x64 zip, macOS zip, Linux tar.gz, SHA256SUMS.txt) with the name Vice Versa in its
# launchers, READMEs and file names. Data folders (SaveGarage) stay as they are, as the engine uses them. Save Garage's
# own script is not changed, so updates from Save Garage keep applying cleanly.
set -euo pipefail
cd "$(dirname "$0")/.."
GEN=scripts/package_vv_generated.sh
trap 'rm -f "$GEN"' EXIT
sed -e 's/Save Garage/Vice Versa/g' \
    -e 's#"\$OUT/SaveGarage-#"$OUT/ViceVersa-#g' \
    -e 's/sha256sum SaveGarage-/sha256sum ViceVersa-/' \
    -e 's#\$STAGE/\(win\|mac\)/SaveGarage#$STAGE/\1/ViceVersa#g' \
    -e 's#zip_dir "\$STAGE/\(win\|mac\)" SaveGarage#zip_dir "$STAGE/\1" ViceVersa#g' \
    scripts/package_release.sh > "$GEN"
bash "$GEN"
