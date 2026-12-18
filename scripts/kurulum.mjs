#!/usr/bin/env node
// Jarvis kolay kurulum sihirbazı. İlk indirmede KUR-Mac.command / KUR-Windows.bat bunu çalıştırır (Node.js yoksa önce
// Jarvis klasörüne özel bir Node.js kurar). Adım adım: ortam kontrolü → paketler → ayar dosyası → portlar → başlatma.
// Her adımda ne yapacağını sorar ("E" ile devam), bilinen hataları kendisi düzeltip yeniden dener ve her şeyi
// kurulum-gunlugu.txt dosyasına yazar (ev klasörü ve anahtarlar gizlenir: sorun olursa bu dosya gönderilebilir).
//   node scripts/kurulum.mjs            sihirbaz
//   node scripts/kurulum.mjs --evet     her soruya evet (soru sormadan kur)
//   node scripts/kurulum.mjs --baslat   hızlı kontrol + başlat (BASLAT-Mac.command / BASLAT-Windows.bat)
//   node scripts/kurulum.mjs --kontrol  yalnızca kontrol et, bir şey değiştirme
//   node scripts/kurulum.mjs --yalniz-kur  kur ama başlatma (npm run setup)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { adresBul, envAyarla, envOku, nodeUygun, teshis, temizle } from './kurulum/teshis.mjs';
import { yeniSurumVar } from './kurulum/surum.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARG = new Set(process.argv.slice(2));
const EVET = ARG.has('--evet') || !process.stdin.isTTY;
const BASLAT = ARG.has('--baslat');
const KONTROL = ARG.has('--kontrol');
const YALNIZ_KUR = ARG.has('--yalniz-kur'); // npm run setup: kur, başlatma
const GUNCELLEMEDEN = Boolean(process.env.JARVIS_GUNCELLEMEDEN); // güncelleme sihirbazı çağırdı: kısa başlık, kapanış onun
const WIN = process.platform === 'win32';
const GUNLUK = path.join(KOK, 'kurulum-gunlugu.txt');
const EV = os.homedir();
// BASLAT: GitHub'da yeni sürüm var mı (arka planda; internet yoksa sessizce geçer)
const surumKontrolu = BASLAT && !process.env.JARVIS_SURUM_KONTROLU_YOK ? yeniSurumVar(KOK).catch(() => null) : Promise.resolve(null);

// ---------------------------------------------------------------- Ekran ve günlük
const renk = process.stdout.isTTY && !process.env.NO_COLOR;
const r = (k, s) => (renk ? `\x1b[${k}m${s}\x1b[0m` : s);
const yesil = s => r('32', s), sari = s => r('33', s), kirmizi = s => r('31', s), mavi = s => r('36', s), kalin = s => r('1', s), soluk = s => r('2', s);

fs.writeFileSync(GUNLUK, `Jarvis kurulum günlüğü · ${new Date().toISOString()}\n${process.platform} ${os.release()} ${process.arch} · Node ${process.version}\n\n`);
const gunluk = s => { try { fs.appendFileSync(GUNLUK, temizle(s, EV) + '\n'); } catch { /* yok say */ } };
const yaz = (s = '') => { console.log(s); gunluk(s.replace(/\x1b\[[0-9;]*m/g, '')); };
const tamam = s => yaz(`  ${yesil('✓')} ${s}`);
const uyari = s => yaz(`  ${sari('!')} ${s}`);
const hata = s => yaz(`  ${kirmizi('✗')} ${s}`);
const bilgi = s => yaz(`    ${soluk(s)}`);

let adimNo = 0;
const ADIMLAR = 5;
const adim = baslik => { adimNo++; yaz(''); yaz(kalin(mavi(`[${adimNo}/${ADIMLAR}] ${baslik}`))); };

const rl = process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
const sorRaw = soru => new Promise(res => rl ? rl.question(soru, res) : res(''));
async function sor(soru, varsayilan = true) {
  if (EVET) { yaz(`  ? ${soru} ${soluk(varsayilan ? '(evet)' : '(hayır)')}`); return varsayilan; }
  const c = (await sorRaw(`  ${sari('?')} ${soru} ${soluk(varsayilan ? '[E/h]' : '[e/H]')} `)).trim().toLocaleLowerCase('tr');
  gunluk(`  ? ${soru} → ${c || '(boş)'}`);
  if (!c) return varsayilan;
  return ['e', 'evet', 'y', 'yes'].includes(c);
}
async function metinSor(soru) {
  if (EVET) return '';
  const c = (await sorRaw(`  ${sari('?')} ${soru} `)).trim();
  gunluk(`  ? ${soru} → ${c ? '(yazıldı)' : '(boş)'}`);
  return c;
}

function bitir(kod, mesaj) {
  yaz('');
  if (kod) {
    hata(mesaj ?? 'Kurulum tamamlanamadı.');
    yaz(`    Sorunu çözemezsen ${kalin('kurulum-gunlugu.txt')} dosyasını gönder (kişisel klasör adların ve anahtarların gizlendi):`);
    yaz(`    ${GUNLUK.replace(EV, '~')}`);
  } else if (mesaj) tamam(mesaj);
  rl?.close();
  process.exit(kod);
}
process.on('SIGINT', () => bitir(130, 'Kurulum durduruldu (Ctrl+C).'));

// ---------------------------------------------------------------- Komut çalıştırma
/** npm/Node komutu: çıktı günlüğe; ekranda dönen gösterge ve geçen süre */
function calistir(komut, args, { cwd = KOK, etiket = '', sessiz = false } = {}) {
  return new Promise(res => {
    gunluk(`$ ${komut} ${args.join(' ')}  (${path.relative(KOK, cwd) || '.'})`);
    // Windows'ta npm.cmd yalnızca kabukla çalışır: boşluklu argümanlar tırnaklanır
    const kabuk = WIN && /\.cmd$/i.test(komut);
    const q = a => (/\s/.test(a) ? `"${a}"` : a);
    const p = spawn(kabuk ? q(komut) : komut, kabuk ? args.map(q) : args, { cwd, shell: kabuk, env: { ...process.env, npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false' } });
    let cikti = '';
    const t0 = Date.now();
    const kare = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    let i = 0;
    const tty = process.stdout.isTTY && !sessiz && etiket;
    const z = tty ? setInterval(() => process.stdout.write(`\r    ${mavi(kare[i++ % kare.length])} ${etiket} ${soluk(`${Math.round((Date.now() - t0) / 1000)} sn`)}   `), 120) : null;
    const al = d => { const s = d.toString(); cikti += s; gunluk(s.replace(/\s+$/, '')); };
    p.stdout.on('data', al); p.stderr.on('data', al);
    p.on('error', e => { cikti += `\n${e.message}`; });
    p.on('close', kod => { if (z) { clearInterval(z); process.stdout.write('\r\x1b[K'); } res({ kod: kod ?? 1, cikti, sn: Math.round((Date.now() - t0) / 1000) }); });
  });
}
// Bu sihirbazı çalıştıran Node'un kendi npm'i (PATH'te başka/eski bir Node olsa bile); alt süreçler de aynı Node'u bulsun
const NODE_DIZIN = path.dirname(process.execPath);
process.env.PATH = `${NODE_DIZIN}${path.delimiter}${process.env.PATH ?? ''}`;
const npm = fs.existsSync(path.join(NODE_DIZIN, WIN ? 'npm.cmd' : 'npm')) ? path.join(NODE_DIZIN, WIN ? 'npm.cmd' : 'npm') : (WIN ? 'npm.cmd' : 'npm');
const bekle = ms => new Promise(r => setTimeout(r, ms));

function sil(yol) {
  for (let i = 0; i < 4; i++) {
    try { fs.rmSync(yol, { recursive: true, force: true, maxRetries: 3, retryDelay: 400 }); return true; } catch { /* kilitli: tekrar */ }
  }
  return !fs.existsSync(yol);
}

/** npm'in kullandığı paket sunucusuna ulaşılıyor mu (npm_config_registry ayarlıysa o) */
async function registryErisim() {
  const kok = (process.env.npm_config_registry || 'https://registry.npmjs.org/').replace(/\/?$/, '/');
  return fetch(`${kok}-/ping`, { signal: AbortSignal.timeout(8000) }).then(r => r.status < 500, () => false);
}

// ---------------------------------------------------------------- 1) Ortam
async function ortam() {
  adim('Bilgisayar kontrol ediliyor');
  if (!nodeUygun(process.version)) {
    hata(`Node.js ${process.version} eski: Jarvis en az 20.19 ya da 22.12 ister.`);
    bitir(1, `Kurulumu ${WIN ? 'KUR-Windows.bat' : 'KUR-Mac.command'} ile başlat: uygun Node.js'i Jarvis klasörüne kendisi kurar.`);
  }
  tamam(`Node.js ${process.version}`);
  const n = await calistir(npm, ['-v'], { sessiz: true });
  if (n.kod) bitir(1, 'npm bulunamadı. Node.js kurulumu eksik görünüyor: KUR-Mac.command / KUR-Windows.bat ile yeniden başlat.');
  tamam(`npm ${n.cikti.trim()}`);

  let pj = null;
  try { pj = JSON.parse(fs.readFileSync(path.join(KOK, 'package.json'), 'utf8')); } catch { /* yok */ }
  if (pj?.name !== 'jarvis' || !fs.existsSync(path.join(KOK, 'server', 'package.json')) || !fs.existsSync(path.join(KOK, 'web', 'package.json')))
    bitir(1, 'Jarvis klasörü eksik görünüyor. ZIP dosyasını tamamen açıp kurulumu açılan klasörün içinden başlat.');
  tamam(`Jarvis klasörü: ${KOK.replace(EV, '~')}`);

  if (WIN && /onedrive/i.test(KOK)) uyari('Klasör OneDrive içinde: eşitleme paket kurulumunu bozabilir. Sorun olursa klasörü C:\\jarvis gibi bir yere taşı.');
  if (WIN && KOK.length > 90) uyari('Klasör yolu uzun: sorun olursa klasörü C:\\jarvis gibi kısa bir yere taşı.');

  try {
    const s = fs.statfsSync(KOK);
    const gb = (s.bavail * s.bsize) / 1e9;
    if (gb < 1.5) bitir(1, `Diskte ${gb.toFixed(1)} GB boş yer var; Jarvis'in paketleri için en az 1,5 GB gerekiyor.`);
    tamam(`Boş disk alanı: ${gb.toFixed(0)} GB`);
  } catch { /* eski Node: atla */ }

  if (!BASLAT || !paketlerHazir()) {
    const ag = await registryErisim();
    if (ag) tamam('İnternet ve paket sunucusu erişilebilir');
    else uyari('Paket sunucusuna (registry.npmjs.org) ulaşılamadı: internet bağlantını kontrol et. Yine de deneyeceğim.');
  }
}

// ---------------------------------------------------------------- 2) Paketler
const BOLUMLER = [
  { ad: 'server', baslik: 'sunucu paketleri', dogrula: ['-e', "import('esbuild').then(e=>e.transform('let a=1')).then(()=>import('express')).then(()=>import('tsx/esm/api'))"] },
  { ad: 'web', baslik: 'arayüz paketleri', dogrula: ['-e', "import('vite').then(()=>import('react'))"] },
];
const nm = b => path.join(KOK, b.ad, 'node_modules');
/** Kurulu mu: node_modules var, kilit dosyasıyla eşit ve paketler bu bilgisayarda yükleniyor */
function kurulumGuncel(b) {
  const ic = path.join(nm(b), '.package-lock.json');
  if (!fs.existsSync(ic)) return false;
  const kilit = path.join(KOK, b.ad, 'package-lock.json');
  return !fs.existsSync(kilit) || fs.statSync(ic).mtimeMs >= fs.statSync(kilit).mtimeMs - 1000;
}
const paketlerHazir = () => BOLUMLER.every(kurulumGuncel);
async function dogrula(b) { return (await calistir(process.execPath, b.dogrula, { cwd: path.join(KOK, b.ad), sessiz: true })).kod === 0; }

async function kur(b) {
  const kilitVar = fs.existsSync(path.join(KOK, b.ad, 'package-lock.json'));
  let ciMi = kilitVar;
  const ek = new Set();
  let agDenemesi = 0;
  for (let deneme = 1; deneme <= 5; deneme++) {
    const args = [ciMi ? 'ci' : 'install', '--no-audit', '--no-fund', '--loglevel=error', ...ek];
    const s = await calistir(npm, args, { cwd: path.join(KOK, b.ad), etiket: `${b.baslik} kuruluyor (ilk seferde birkaç dakika sürebilir)` });
    if (s.kod === 0) {
      if (await dogrula(b)) { tamam(`${b.baslik} kuruldu (${s.sn} sn)`); return true; }
      const t = teshis(s.cikti);
      uyari(`Paketler kuruldu ama yüklenemedi${t.kod !== 'bilinmiyor' ? `: ${t.aciklama}` : ''}. Temizleyip yeniden kuruyorum.`);
      sil(nm(b));
      continue;
    }
    const t = teshis(s.cikti);
    hata(`${b.baslik}: ${t.aciklama}`);
    if (t.dur) { bilgi(t.cozum ?? ''); return false; }
    if (t.kod === 'bilinmiyor') {
      bilgi('Son satırlar:');
      for (const l of s.cikti.trim().split('\n').slice(-12)) bilgi(temizle(l, EV));
      if (deneme >= 2) return false;
      bilgi('Yarım kalmış dosyaları temizleyip bir kez daha deniyorum.');
      sil(nm(b));
      continue;
    }
    switch (t.duzelt) {
      case 'legacy': bilgi('Uyumluluk modunda yeniden deniyorum (--legacy-peer-deps).'); ek.add('--legacy-peer-deps'); break;
      case 'install': bilgi('Kilit dosyası yerine güncel paket listesiyle kuruyorum (npm install).'); ciMi = false; break;
      case 'butunluk':
        bilgi('npm önbelleğini onarıp yeniden indiriyorum.');
        await calistir(npm, ['cache', 'verify'], { etiket: 'önbellek onarılıyor' });
        ek.add('--prefer-online');
        break;
      case 'cache': {
        const c = path.join(KOK, '.npm-cache');
        bilgi(`npm önbelleği için Jarvis klasöründe ayrı bir klasör kullanıyorum (${path.relative(KOK, c)}).`);
        ek.add(`--cache=${c}`);
        break;
      }
      case 'ag': {
        if (++agDenemesi > 3) { bilgi('İnternet bağlantını kontrol edip kurulumu yeniden başlat.'); return false; }
        // İnternet hiç yoksa npm'i uzun uzun bekletme: söyle, kısa aralıklarla yokla
        let var_ = await registryErisim();
        for (let i = 0; !var_ && i < 6; i++) {
          if (i === 0) uyari('Paket sunucusuna ulaşılamıyor: internet bağlantını kontrol et (Wi-Fi, VPN, güvenlik duvarı). Bağlantı gelince devam edeceğim…');
          await bekle(5000);
          var_ = await registryErisim();
        }
        if (!var_ && !await sor('Hâlâ bağlantı yok. Bir kez daha deneyeyim mi?', false)) return false;
        bilgi(`Yeniden deniyorum (${agDenemesi}/3).`);
        ek.add('--fetch-retries=4');
        break;
      }
      case 'temizle':
      default:
        bilgi(WIN ? 'Açık editörleri kapat; OneDrive eşitlemesini birkaç dakika duraklatman da yardımcı olur. Yarım kalan dosyaları silip yeniden deniyorum.' : 'Yarım kalan dosyaları silip yeniden deniyorum.');
        await bekle(2000);
        if (!sil(nm(b))) { hata(`${b.ad}/node_modules silinemedi (dosyalar kilitli).`); bilgi('Bilgisayarı yeniden başlatıp kurulumu tekrar çalıştır.'); return false; }
    }
  }
  return false;
}

async function paketler() {
  adim('Gerekli paketler');
  const eksik = [];
  for (const b of BOLUMLER) {
    if (kurulumGuncel(b) && await dogrula(b)) tamam(`${b.baslik} hazır`);
    else { eksik.push(b); uyari(`${b.baslik} ${fs.existsSync(nm(b)) ? 'eksik ya da bu bilgisayara uygun değil' : 'kurulu değil'}`); }
  }
  if (!eksik.length) return;
  if (KONTROL) { bilgi('(--kontrol: kurulum yapılmadı)'); return; }
  if (!await sor(`${eksik.map(b => b.baslik).join(' ve ')} kurulsun mu? (internetten ~${eksik.length * 200} MB indirilir)`)) bitir(1, 'Paketler kurulmadan Jarvis çalışamaz.');
  for (const b of eksik) if (!await kur(b)) bitir(1, `${b.baslik} kurulamadı.`);
}

// ---------------------------------------------------------------- 3) Ayar dosyası
async function ayarlar() {
  adim('Ayar dosyası (server/.env)');
  const env = path.join(KOK, 'server', '.env');
  const ornek = path.join(KOK, 'server', '.env.example');
  // Windows Not Defteri ".env.txt" kaydeder
  for (const yanlis of ['.env.txt', 'env', '.env.example.txt']) {
    const y = path.join(KOK, 'server', yanlis);
    if (!fs.existsSync(env) && fs.existsSync(y) && yanlis !== '.env.example.txt') {
      if (KONTROL) { uyari(`server/${yanlis} var: adı .env olmalı`); continue; }
      fs.renameSync(y, env);
      tamam(`server/${yanlis} → server/.env olarak düzeltildi (Not Defteri uzantı eklemiş)`);
    }
  }
  if (!fs.existsSync(env)) {
    if (KONTROL) { uyari('server/.env yok'); return; }
    fs.copyFileSync(ornek, env);
    tamam('server/.env oluşturuldu (örnek dosyadan)');
  } else tamam('server/.env var');
  let m = fs.readFileSync(env, 'utf8');
  if (m.charCodeAt(0) === 0xfeff) { m = m.slice(1); if (!KONTROL) fs.writeFileSync(env, m); bilgi('Dosyanın başındaki görünmez karakter (BOM) temizlendi.'); }
  const port = envOku(m, 'PORT');
  if (port && !/^\d{2,5}$/.test(port)) {
    uyari(`PORT değeri geçersiz ("${port}"): 8787 yapılıyor`);
    if (!KONTROL) { m = envAyarla(m, 'PORT', '8787'); fs.writeFileSync(env, m); }
  }
  if (!envOku(m, 'USER_NAME') && !KONTROL && !BASLAT) {
    const ad = await metinSor('Jarvis sana nasıl hitap etsin? (adını yaz ya da boş bırak)');
    if (ad) { m = envAyarla(m, 'USER_NAME', ad.replace(/[\r\n=]/g, '').slice(0, 40)); fs.writeFileSync(env, m); tamam('Adın kaydedildi'); }
  }
  bilgi('Yapay zekâ anahtarını (ücretsiz Gemini ya da Groq) Jarvis açılınca "Beyin" ekranından eklersin; buraya yazman gerekmez.');
  return { port: Number(envOku(m, 'PORT')) || 8787, token: envOku(m, 'ACCESS_TOKEN') };
}

// ---------------------------------------------------------------- 4) Portlar
const portDolu = port => new Promise(res => {
  const s = net.createConnection({ port, host: '127.0.0.1' });
  s.once('connect', () => { s.destroy(); res(true); });
  s.once('error', () => res(false));
  s.setTimeout(1500, () => { s.destroy(); res(false); });
});
async function jarvisAcikMi(port, token) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: token ? { 'x-jarvis-token': token } : {}, signal: AbortSignal.timeout(2500) });
    const j = await r.json().catch(() => null);
    return r.status === 401 || (j && 'sources' in j);
  } catch { return false; }
}
async function portlar(ayar) {
  adim('Portlar');
  if (await portDolu(ayar.port)) {
    if (await jarvisAcikMi(ayar.port, ayar.token)) {
      tamam(`Jarvis zaten çalışıyor (port ${ayar.port})`);
      if (await portDolu(5173)) { tarayiciAc('http://localhost:5173'); bitir(0, 'Tarayıcıda açtım: http://localhost:5173 (kapatmak için Jarvis\'in açık olduğu penceredeki Ctrl+C)'); }
      bitir(1, 'Jarvis sunucusu açık ama arayüz kapalı: önceki Jarvis penceresini kapatıp (Ctrl+C) yeniden başlat.');
    }
    uyari(`Port ${ayar.port} başka bir program tarafından kullanılıyor.`);
    if (KONTROL) return;
    let yeni = ayar.port + 1;
    while (await portDolu(yeni) && yeni < ayar.port + 20) yeni++;
    if (await sor(`Jarvis sunucusu ${yeni} numaralı portu kullansın mı?`)) {
      const env = path.join(KOK, 'server', '.env');
      fs.writeFileSync(env, envAyarla(fs.readFileSync(env, 'utf8'), 'PORT', String(yeni)));
      ayar.port = yeni;
      tamam(`Sunucu portu ${yeni} yapıldı`);
    } else bitir(1, `Port ${ayar.port}'ü kullanan programı kapatıp yeniden dene.`);
  } else tamam(`Sunucu portu ${ayar.port} boş`);
  if (await portDolu(5173)) uyari('Port 5173 dolu: arayüz bir sonraki boş portta açılır (adresi ben veririm).');
  else tamam('Arayüz portu 5173 boş');
}

// ---------------------------------------------------------------- 5) Başlatma
function tarayiciAc(url) {
  if (process.env.JARVIS_TARAYICI_ACMA) return;
  const [k, a] = WIN ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(k, a, { stdio: 'ignore', detached: true }).unref(); } catch { /* adres zaten yazıldı */ }
}

async function baslat(ayar, deneme = 1) {
  if (GUNCELLEMEDEN && YALNIZ_KUR) { rl?.close(); process.exit(0); }
  adim('Jarvis başlatılıyor');
  if (KONTROL) { bilgi('(--kontrol: başlatılmadı)'); return bitir(0, 'Kontrol bitti.'); }
  if (YALNIZ_KUR || (!BASLAT && !await sor('Jarvis şimdi başlatılsın mı?'))) {
    yaz('');
    yaz(`  Sonra başlatmak için: ${kalin(WIN ? 'BASLAT-Windows.bat' : 'BASLAT-Mac.command')} dosyasına çift tıkla (ya da bu klasörde ${kalin('npm run dev')}).`);
    return bitir(0, 'Kurulum tamamlandı.');
  }
  const p = spawn(process.execPath, [path.join(KOK, 'scripts', 'dev.mjs')], { cwd: KOK, env: { ...process.env, FORCE_COLOR: '0' } });
  let cikti = '';
  let hazir = false;
  const al = d => {
    const s = d.toString();
    cikti += s;
    if (cikti.length > 200_000) cikti = cikti.slice(-100_000);
    gunluk(s.replace(/\s+$/, ''));
    if (hazir) process.stdout.write(s);
  };
  p.stdout.on('data', al); p.stderr.on('data', al);
  const kapandi = new Promise(res => p.on('close', k => res(k ?? 1)));
  process.removeAllListeners('SIGINT');
  process.on('SIGINT', () => { p.kill('SIGINT'); setTimeout(() => process.exit(0), 800); });

  const t0 = Date.now();
  let adres = null;
  let durum = 'bekliyor';
  while (Date.now() - t0 < 120_000) {
    const k = await Promise.race([kapandi, bekle(1000).then(() => null)]);
    if (k !== null) { durum = 'kapandi'; break; }
    adres ??= adresBul(cikti);
    if (/EADDRINUSE|Error: listen/i.test(cikti)) { durum = 'hata'; break; }
    if (adres && await jarvisAcikMi(ayar.port, ayar.token)) { durum = 'hazir'; break; }
    if (process.stdout.isTTY) process.stdout.write(`\r    ${mavi('…')} sunucu ve arayüz açılıyor ${soluk(`${Math.round((Date.now() - t0) / 1000)} sn`)}   `);
  }
  if (process.stdout.isTTY) process.stdout.write('\r\x1b[K');

  if (durum === 'hazir') {
    hazir = true;
    const url = adres.replace(/\/$/, '');
    tamam(`Jarvis çalışıyor: ${kalin(url)}`);
    tarayiciAc(url);
    yaz('');
    yaz(`  ${yesil('Tarayıcıda açtım.')} Açılmadıysa Chrome'a ${kalin(url)} yaz.`);
    yaz(`  İlk açılışta "Beyin" ekranından ücretsiz bir yapay zekâ seç (Gemini ya da Groq) ya da anahtarsız demoyla dene.`);
    if (ayar.token) yaz(`  Erişim anahtarı isterse: server/.env dosyasındaki ACCESS_TOKEN değeri.`);
    if (await Promise.race([surumKontrolu, bekle(500).then(() => null)]) === true) yaz(`  ${sari('Yeni bir Jarvis sürümü var:')} güncellemek için Jarvis'i kapatıp ${kalin(WIN ? 'GUNCELLE-Windows.bat' : 'GUNCELLE-Mac.command')} dosyasına çift tıkla.`);
    yaz(`  ${soluk('Kapatmak için bu pencerede Ctrl+C. Bir dahaki sefere')} ${kalin(WIN ? 'BASLAT-Windows.bat' : 'BASLAT-Mac.command')} ${soluk('ile açarsın.')}`);
    yaz('');
    rl?.close();
    const k = await kapandi;
    process.exit(k);
  }

  p.kill('SIGINT');
  await Promise.race([kapandi, bekle(3000)]);
  const t = durum === 'bekliyor' ? { kod: 'zaman', aciklama: 'Jarvis 2 dakika içinde açılmadı.' } : teshis(cikti);
  hata(`Jarvis başlatılamadı: ${t.aciklama}`);
  for (const l of cikti.replace(/\x1b\[[0-9;]*m/g, '').trim().split('\n').slice(-10)) bilgi(temizle(l, EV));
  if (deneme >= 2 || t.dur) bitir(1, t.cozum ?? 'Jarvis başlatılamadı.');
  if (t.duzelt === 'port') { adimNo--; await portlar(ayar); adimNo--; return baslat(ayar, deneme + 1); }
  if (t.duzelt === 'yeniden_kur' || t.duzelt === 'temizle' || t.kod === 'platform') {
    if (!await sor('Paketleri temizleyip yeniden kurayım mı?')) bitir(1);
    for (const b of BOLUMLER) { sil(nm(b)); if (!await kur(b)) bitir(1, `${b.baslik} kurulamadı.`); }
    adimNo--;
    return baslat(ayar, deneme + 1);
  }
  if (await sor('Bir kez daha deneyeyim mi?')) { adimNo--; return baslat(ayar, deneme + 1); }
  bitir(1);
}

// ---------------------------------------------------------------- Akış
yaz('');
yaz(kalin(mavi(BASLAT ? '  J.A.R.V.I.S · başlatılıyor' : GUNCELLEMEDEN ? '  Güncelleme sonrası kontrol (yeni sürüm yeni paket istiyorsa kurulur)' : '  J.A.R.V.I.S · Kolay Kurulum')));
if (!BASLAT && !GUNCELLEMEDEN) yaz(soluk('  Her adımda ne yapacağımı söyleyip soracağım. Enter = evet.'));
await ortam();
await paketler();
const ayar = await ayarlar();
await portlar(ayar);
await baslat(ayar);
