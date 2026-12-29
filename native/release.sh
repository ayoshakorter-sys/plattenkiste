#!/bin/zsh
# Veröffentlicht die Version aus version.json: Prüfsummen, Tag, Plattenkiste.dmg, danach main. Vorher alles committen.
set -e
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo "Erst alles committen."; exit 1; }
git fetch -q origin; git rebase -q origin/main
V="v$(plutil -extract version raw version.json)"
[ -z "$(git ls-remote --tags origin "refs/tags/$V")" ] || { echo "$V gibt es schon, erst version.json hochzählen."; exit 1; }
node tools/check-sw.mjs; node tools/build-dateien.mjs
git add dateien.json; git diff --cached --quiet || git commit -q --amend --no-edit
T="$(mktemp -d)"; zsh native/dmg.sh "$T"
# Der Tag muss vor main da sein: sobald version.json online ist, laden die Mac-Apps von dort
git push -q origin "HEAD:refs/tags/$V"
gh release create "$V" "$T/Plattenkiste.dmg" --verify-tag --title "Plattenkiste ${V#v}" --notes "Mac-App für Apple-Chips und Intel, ab macOS 14. So geht die Einrichtung: https://ayoshakorter-sys.github.io/plattenkiste/anleitung.html"
git push -q origin HEAD:main || { git fetch -q origin; echo "main hat sich inzwischen geändert: git merge origin/main, dann git push origin HEAD:main"; exit 1; }
rm -rf "$T"; echo "$V ist veröffentlicht"
