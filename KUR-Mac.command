#!/bin/bash
# Jarvis kolay kurulum (Mac): bu dosyaya çift tıkla. Gerekeni sırayla kurar, sorunları çözer ve Jarvis'i açar.
cd "$(dirname "$0")" && bash scripts/kurulum/node-hazirla.sh "$@"
KOD=$?
[ $KOD -ne 0 ] && { echo; read -r -p "  Pencereyi kapatmak için Enter'a bas. " _; }
exit $KOD
