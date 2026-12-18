#!/bin/bash
# Jarvis · Mac/Linux başlangıcı: uygun Node.js'i bulur; yoksa (ya da eskiyse) resmi nodejs.org paketini Jarvis
# klasörüne (.node) indirir, SHA-256 ile doğrular ve kurar. Yönetici şifresi gerekmez, sisteme dokunmaz.
# Sonra kurulum sihirbazını (scripts/kurulum.mjs) çalıştırır. Kullanım: node-hazirla.sh [--baslat|--evet|--kontrol]
# İlk argüman "guncelle" ise güncelleme sihirbazını (scripts/guncelle.mjs) çalıştırır.
set -u
KOK="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$KOK" || exit 1
OZEL="$KOK/.node"
BETIK=kurulum.mjs
if [ "${1:-}" = "guncelle" ]; then BETIK=guncelle.mjs; shift; fi

uygun() { "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>22?0:1)' 2>/dev/null; }

NODE=""
if [ -x "$OZEL/bin/node" ] && uygun "$OZEL/bin/node"; then NODE="$OZEL/bin/node"
elif command -v node >/dev/null 2>&1 && uygun "$(command -v node)"; then NODE="$(command -v node)"
fi

if [ -z "$NODE" ]; then
  echo
  if command -v node >/dev/null 2>&1; then echo "  ! Bilgisayardaki Node.js $(node -v) Jarvis için eski (en az 20.19 ya da 22.12 gerekiyor)."
  else echo "  ! Node.js bulunamadı (Jarvis'i çalıştıran program)."; fi
  echo "    Jarvis klasörüne özel bir Node.js kurabilirim: resmi nodejs.org paketi, ~50 MB, yönetici şifresi gerekmez,"
  echo "    bilgisayarındaki başka hiçbir şeyi değiştirmez (silmek için jarvis/.node klasörünü silmen yeter)."
  CEVAP="e"
  if [ -t 0 ] && [[ " $* " != *" --evet "* ]]; then read -r -p "  ? Kurayım mı? [E/h] " CEVAP; fi
  case "${CEVAP:-e}" in [hHnN]*) echo "  Node.js'i https://nodejs.org adresinden (LTS) kurup bu dosyayı yeniden aç."; exit 1;; esac

  case "$(uname -s)" in Darwin) OS=darwin;; Linux) OS=linux;; *) echo "  ✗ Bu işletim sistemi desteklenmiyor."; exit 1;; esac
  case "$(uname -m)" in arm64|aarch64) ARCH=arm64;; x86_64|amd64) ARCH=x64;; *) echo "  ✗ İşlemci türü desteklenmiyor: $(uname -m)"; exit 1;; esac
  URL="https://nodejs.org/dist/latest-v22.x"
  echo "  … sürüm listesi alınıyor"
  SATIR="$(curl -fsSL --retry 3 "$URL/SHASUMS256.txt" | grep " node-v22[0-9.]*-$OS-$ARCH.tar.gz$" | head -1)"
  if [ -z "$SATIR" ]; then echo "  ✗ nodejs.org'a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene."; exit 1; fi
  OZET="${SATIR%% *}"; DOSYA="${SATIR##* }"
  GECICI="$(mktemp -d)"
  echo "  … $DOSYA indiriliyor"
  if ! curl -fL --retry 3 --progress-bar -o "$GECICI/$DOSYA" "$URL/$DOSYA"; then echo "  ✗ İndirme başarısız. İnternet bağlantını kontrol edip yeniden dene."; rm -rf "$GECICI"; exit 1; fi
  GELEN="$(shasum -a 256 "$GECICI/$DOSYA" 2>/dev/null || sha256sum "$GECICI/$DOSYA")"
  if [ "${GELEN%% *}" != "$OZET" ]; then echo "  ✗ İndirilen dosya doğrulanamadı (SHA-256 uyuşmuyor). Yeniden dene."; rm -rf "$GECICI"; exit 1; fi
  rm -rf "$OZEL" && mkdir -p "$OZEL" && tar -xzf "$GECICI/$DOSYA" -C "$OZEL" --strip-components=1
  rm -rf "$GECICI"
  NODE="$OZEL/bin/node"
  if ! uygun "$NODE"; then echo "  ✗ Node.js kurulamadı."; exit 1; fi
  echo "  ✓ Node.js $("$NODE" -v) Jarvis klasörüne kuruldu"
fi

export PATH="$(dirname "$NODE"):$PATH"
exec "$NODE" "$KOK/scripts/$BETIK" "$@"
