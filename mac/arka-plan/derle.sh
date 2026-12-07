#!/bin/zsh
# Jarvis Arka Plan uygulamasını derler: ~/Applications/Jarvis Arka Plan.app
# Video: menüden "Video seç…" ya da ~/Library/Application Support/JarvisArkaPlan/jarvis-hud-1080.mp4
set -e
cd "$(dirname "$0")"
APP="$HOME/Applications/Jarvis Arka Plan.app"
mkdir -p "$APP/Contents/MacOS"
swiftc -O main.swift -o "$APP/Contents/MacOS/JarvisArkaPlan"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Jarvis Arka Plan</string>
  <key>CFBundleIdentifier</key><string>local.jarvis.arkaplan</string>
  <key>CFBundleExecutable</key><string>JarvisArkaPlan</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSUIElement</key><true/>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
PLIST
codesign --force --sign - "$APP" >/dev/null 2>&1 || true
echo "✓ $APP"
