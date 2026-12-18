@echo off
rem Jarvis'i guncelle (Windows): bu dosyaya cift tikla. Son surumu indirir, yalnizca degisen kod dosyalarini yazar,
rem ayarlara (server\.env) ve hafizaya (server\data) dokunmaz, sonra Jarvis'i baslatir.
chcp 65001 >nul
cd /d "%~dp0"
if not exist "%~dp0scripts\kurulum\node-hazirla.ps1" (
  echo.
  echo   Jarvis klasoru eksik. ZIP dosyasina sag tiklayip "Tumunu ayikla" deyin,
  echo   sonra acilan jarvis klasorunun icindeki bu dosyaya cift tiklayin.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\kurulum\node-hazirla.ps1" guncelle %*
if errorlevel 1 pause
