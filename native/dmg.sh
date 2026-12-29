#!/bin/zsh
# Baut Plattenkiste.dmg zum Weitergeben (Apple-Chips und Intel). Ziel als Argument, Standard: aktueller Ordner
# Hochladen: gh release create v3.3 Plattenkiste.dmg --title "Plattenkiste 3.3"
set -e
OUT="$(cd "${1:-.}" && pwd)/Plattenkiste.dmg"; T="$(mktemp -d)"
zsh "$(dirname "$0")/build.sh" "$T"
ln -s /Applications "$T/Programme"
hdiutil create -quiet -ov -volname Plattenkiste -srcfolder "$T" -format UDZO "$OUT"
rm -rf "$T"
echo "Fertig: $OUT"
