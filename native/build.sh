#!/bin/zsh
# Baut Plattenkiste.app. Ziel als Argument, Standard: /Applications
set -e
cd "$(dirname "$0")/.."
DEST="${1:-/Applications}/Plattenkiste.app"
TMP="$(mktemp -d)"; APP="$TMP/Plattenkiste.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
swiftc -O -swift-version 5 native/main.swift -o "$APP/Contents/MacOS/Plattenkiste"
cp -R index.html style.css sw.js manifest.webmanifest js icons data lib "$APP/Contents/Resources/web/"
rm -rf "$APP/Contents/Resources/web/data/s" "$APP/Contents/Resources/web/data/logo" # Nummern-Verzeichnis kommt aus dem Netz
cp native/AppIcon.icns "$APP/Contents/Resources/"
cp native/icon-512.png "$APP/Contents/Resources/web/icons/icon-512.png"  # Mac: rotes Logo, iPhone: weißes
cat > "$APP/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.plattenkiste</string>
<key>CFBundleName</key><string>Plattenkiste</string>
<key>CFBundleExecutable</key><string>Plattenkiste</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>3.2</string>
<key>CFBundleVersion</key><string>33</string>
<key>CFBundleDevelopmentRegion</key><string>de</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.music</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppleMusicUsageDescription</key><string>Plattenkiste liest deine Alben, um sie auf Spotify zu finden.</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
P
codesign --force --sign - "$APP"
rm -rf "$DEST"
mv "$APP" "$DEST"
rmdir "$TMP"
echo "Fertig: $DEST"
