#!/bin/zsh
# Jarvis Ekran uygulamasını derler: ~/Applications/Jarvis Ekran.app
set -e
cd "$(dirname "$0")"
APP="$HOME/Applications/Jarvis Ekran.app"
mkdir -p "$APP/Contents/MacOS"
swiftc -O main.swift -o "$APP/Contents/MacOS/JarvisEkran"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Jarvis Ekran</string>
  <key>CFBundleIdentifier</key><string>local.jarvis.ekran</string>
  <key>CFBundleExecutable</key><string>JarvisEkran</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSUIElement</key><true/>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSScreenCaptureUsageDescription</key><string>Jarvis, istediğinizde ekrandaki gönderileri okuyup doğruluğunu kontrol eder.</string>
</dict></plist>
PLIST
codesign --force --sign - "$APP" >/dev/null 2>&1 || true
echo "✓ $APP"
