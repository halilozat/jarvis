# Jarvis · Windows başlangıcı: uygun Node.js'i bulur; yoksa (ya da eskiyse) resmi nodejs.org paketini Jarvis
# klasörüne (.node) indirir, SHA-256 ile doğrular ve açar. Yönetici izni gerekmez, sisteme dokunmaz.
# Sonra kurulum sihirbazını (scripts\kurulum.mjs) çalıştırır; ilk argüman "guncelle" ise güncelleme sihirbazını (scripts\guncelle.mjs).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

$Kok = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $Kok
$Ozel = Join-Path $Kok '.node'
$Betik = 'kurulum.mjs'
if ($args.Count -gt 0 -and $args[0] -eq 'guncelle') { $Betik = 'guncelle.mjs'; $args = @($args | Select-Object -Skip 1) }

function Uygun($exe) {
  if (-not $exe -or -not (Test-Path $exe)) { return $false }
  # Windows PowerShell 5.1 programa giden argümandaki çift tırnakları siler ve 'Stop' modunda programın hata
  # çıktısını betiği durduran hataya çevirir: denetim tırnaksız yazılır, hata çıktısı yutulur, sonuç çıkış koduyla okunur.
  $onceki = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $exe -e 'const[a,b]=process.versions.node.split(/[.]/).map(Number);process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>22?0:1)' 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
  } catch { return $false }
  finally { $ErrorActionPreference = $onceki }
}

$Node = $null
$OzelExe = Join-Path $Ozel 'node.exe'
if (Uygun $OzelExe) { $Node = $OzelExe }
else {
  $sistem = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (Uygun $sistem) { $Node = $sistem }
}

if (-not $Node) {
  Write-Host ''
  if ($sistem) { Write-Host "  ! Bilgisayardaki Node.js $(& $sistem -v) Jarvis için eski (en az 20.19 ya da 22.12 gerekiyor)." -ForegroundColor Yellow }
  else { Write-Host '  ! Node.js bulunamadı (Jarvis''i çalıştıran program).' -ForegroundColor Yellow }
  Write-Host '    Jarvis klasörüne özel bir Node.js kurabilirim: resmi nodejs.org paketi, ~30 MB, yönetici izni gerekmez,'
  Write-Host '    bilgisayarındaki başka hiçbir şeyi değiştirmez (silmek için jarvis\.node klasörünü silmen yeter).'
  $cevap = 'e'
  if ($args -notcontains '--evet') { $cevap = Read-Host '  ? Kurayım mı? [E/h]' }
  if ($cevap -match '^[hHnN]') { Write-Host '  Node.js''i https://nodejs.org adresinden (LTS) kurup bu dosyayı yeniden aç.'; exit 1 }

  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  $url = 'https://nodejs.org/dist/latest-v22.x'
  try {
    Write-Host '  … sürüm listesi alınıyor'
    $liste = (Invoke-WebRequest -UseBasicParsing "$url/SHASUMS256.txt").Content
    $satir = ($liste -split "`n") | Where-Object { $_ -match " node-v22[0-9.]*-win-$arch\.zip$" } | Select-Object -First 1
    if (-not $satir) { throw 'liste boş' }
    $ozet, $dosya = $satir.Trim() -split '\s+'
    $gecici = Join-Path ([IO.Path]::GetTempPath()) ("jarvis-node-" + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $gecici | Out-Null
    $zip = Join-Path $gecici $dosya
    Write-Host "  … $dosya indiriliyor"
    Invoke-WebRequest -UseBasicParsing "$url/$dosya" -OutFile $zip
    $gelen = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
    if ($gelen -ne $ozet.ToLower()) { throw 'İndirilen dosya doğrulanamadı (SHA-256 uyuşmuyor)' }
    Write-Host '  … açılıyor'
    Expand-Archive -Path $zip -DestinationPath $gecici -Force
    if (Test-Path $Ozel) { Remove-Item -Recurse -Force $Ozel }
    Move-Item (Join-Path $gecici ($dosya -replace '\.zip$', '')) $Ozel
    Remove-Item -Recurse -Force $gecici -ErrorAction SilentlyContinue
  } catch {
    Write-Host "  ✗ Node.js indirilemedi: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host '    İnternet bağlantını kontrol edip yeniden dene ya da Node.js''i https://nodejs.org adresinden (LTS) kur.'
    exit 1
  }
  if (-not (Uygun $OzelExe)) { Write-Host '  ✗ Node.js kurulamadı.' -ForegroundColor Red; exit 1 }
  $Node = $OzelExe
  Write-Host "  ✓ Node.js $(& $Node -v) Jarvis klasörüne kuruldu" -ForegroundColor Green
}

$env:Path = (Split-Path $Node) + ';' + $env:Path
& $Node (Join-Path $Kok "scripts\$Betik") @args
exit $LASTEXITCODE
