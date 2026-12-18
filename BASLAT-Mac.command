#!/bin/bash
# Jarvis'i başlat (Mac): kısa bir kontrol yapar, eksik varsa tamamlar, Jarvis'i açar ve tarayıcıda gösterir.
cd "$(dirname "$0")" && bash scripts/kurulum/node-hazirla.sh --baslat "$@"
KOD=$?
[ $KOD -ne 0 ] && { echo; read -r -p "  Pencereyi kapatmak için Enter'a bas. " _; }
exit $KOD
