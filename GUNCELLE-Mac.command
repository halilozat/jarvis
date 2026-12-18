#!/bin/bash
# Jarvis'i güncelle (Mac): bu dosyaya çift tıkla. Son sürümü indirir, yalnızca değişen kod dosyalarını yazar,
# ayarlarına (server/.env) ve hafızana (server/data) dokunmaz, sonra Jarvis'i başlatır.
cd "$(dirname "$0")" && bash scripts/kurulum/node-hazirla.sh guncelle "$@"
KOD=$?
[ $KOD -ne 0 ] && { echo; read -r -p "  Pencereyi kapatmak için Enter'a bas. " _; }
exit $KOD
