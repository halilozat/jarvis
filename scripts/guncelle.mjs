#!/usr/bin/env node
// Jarvis güncelleme sihirbazı. GUNCELLE-Mac.command / GUNCELLE-Windows.bat bunu çalıştırır.
//  · git ile indirildiyse: git pull (yerel değişiklikler korunur; çakışırsa hiçbir şey değişmez).
//  · ZIP ile indirildiyse: GitHub'dan son sürümün ZIP'ini indirir, yalnızca değişen kod dosyalarını yazar.
// Hiç dokunmadıkları: server/.env (anahtarlar, ad), server/data (hafıza, kayıtlar), .node, node_modules ve repoda
// olmayan her şey. Değişen dosyaların eski hali .guncelleme/yedek'e alınır; dosyalar yazılırken ya da paketler
// kurulurken bir sorun çıkarsa eski sürüme geri dönülür. Sonra değişen paketler kurulur ve Jarvis başlatılır.
//   node scripts/guncelle.mjs             sorarak güncelle, sonra başlat
//   node scripts/guncelle.mjs --evet      soru sormadan
//   node scripts/guncelle.mjs --kontrol   yalnızca yeni sürüm var mı bak
//   node scripts/guncelle.mjs --baslatma  güncelle ama Jarvis'i başlatma
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { envOku, temizle } from './kurulum/teshis.mjs';
import { DAL, KAYIT, git, gitKurulumu, kaynak, sonSurum, zipSurumu } from './kurulum/surum.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARG = new Set(process.argv.slice(2));
const EVET = ARG.has('--evet') || !process.stdin.isTTY;
const KONTROL = ARG.has('--kontrol');
const BASLATMA = ARG.has('--baslatma');
const WIN = process.platform === 'win32';
const GUNLUK = path.join(KOK, 'guncelleme-gunlugu.txt');
const EV = os.homedir();
const KAYIT_DIZIN = path.join(KOK, KAYIT);
const BASLAT_DOSYASI = WIN ? 'BASLAT-Windows.bat' : 'BASLAT-Mac.command';

// ---------------------------------------------------------------- Ekran ve günlük
const renk = process.stdout.isTTY && !process.env.NO_COLOR;
const r = (k, s) => (renk ? `\x1b[${k}m${s}\x1b[0m` : s);
const yesil = s => r('32', s), sari = s => r('33', s), kirmizi = s => r('31', s), mavi = s => r('36', s), kalin = s => r('1', s), soluk = s => r('2', s);

fs.writeFileSync(GUNLUK, `Jarvis güncelleme günlüğü · ${new Date().toISOString()}\n${process.platform} ${os.release()} ${process.arch} · Node ${process.version}\n\n`);
const gunluk = s => { try { fs.appendFileSync(GUNLUK, temizle(s, EV) + '\n'); } catch { /* yok say */ } };
const yaz = (s = '') => { console.log(s); gunluk(s.replace(/\x1b\[[0-9;]*m/g, '')); };
const tamam = s => yaz(`  ${yesil('✓')} ${s}`);
const uyari = s => yaz(`  ${sari('!')} ${s}`);
const hata = s => yaz(`  ${kirmizi('✗')} ${s}`);
const bilgi = s => yaz(`    ${soluk(s)}`);

const rl = process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
async function sor(soru, varsayilan = true) {
  if (EVET) { yaz(`  ? ${soru} ${soluk(varsayilan ? '(evet)' : '(hayır)')}`); return varsayilan; }
  const c = (await new Promise(res => rl.question(`  ${sari('?')} ${soru} ${soluk(varsayilan ? '[E/h]' : '[e/H]')} `, res))).trim().toLocaleLowerCase('tr');
  gunluk(`  ? ${soru} → ${c || '(boş)'}`);
  return c ? ['e', 'evet', 'y', 'yes'].includes(c) : varsayilan;
}

function bitir(kod, mesaj) {
  yaz('');
  if (kod) {
    hata(mesaj ?? 'Güncelleme tamamlanamadı.');
    yaz(`    Sorunu çözemezsen ${kalin('guncelleme-gunlugu.txt')} dosyasını gönder (kişisel klasör adların ve anahtarların gizlendi).`);
  } else if (mesaj) tamam(mesaj);
  rl?.close();
  process.exit(kod);
}

/** kurulum.mjs'yi aynı pencerede çalıştırır; çıkış kodunu döndürür */
function kurulum(args) {
  rl?.pause();
  return new Promise(res => {
    const p = spawn(process.execPath, [path.join(KOK, 'scripts', 'kurulum.mjs'), ...args], { cwd: KOK, stdio: 'inherit', env: { ...process.env, JARVIS_GUNCELLEMEDEN: args.includes('--baslat') ? '' : '1' } });
    p.on('close', k => { rl?.resume(); res(k ?? 1); });
    p.on('error', () => res(1));
  });
}

// ---------------------------------------------------------------- Jarvis açık mı
const portDolu = port => new Promise(res => {
  const s = net.createConnection({ port, host: '127.0.0.1' });
  s.once('connect', () => { s.destroy(); res(true); });
  s.once('error', () => res(false));
  s.setTimeout(1500, () => { s.destroy(); res(false); });
});
async function jarvisAcikMi() {
  let env = '';
  try { env = fs.readFileSync(path.join(KOK, 'server', '.env'), 'utf8'); } catch { /* henüz kurulmamış */ }
  const port = Number(envOku(env, 'PORT')) || 8787;
  if (!await portDolu(port)) return false;
  try {
    const token = envOku(env, 'ACCESS_TOKEN');
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: token ? { 'x-jarvis-token': token } : {}, signal: AbortSignal.timeout(2500) });
    const j = await r.json().catch(() => null);
    return r.status === 401 || Boolean(j && 'sources' in j);
  } catch { return false; }
}

// ---------------------------------------------------------------- git ile indirilmiş klasör
async function gitGuncelle() {
  bilgi('Bu klasör git ile indirilmiş: güncelleme git pull ile yapılacak.');
  let ust;
  try { ust = git(KOK, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']); } catch {
    bitir(1, `Şu anki dal (${git(KOK, ['rev-parse', '--abbrev-ref', 'HEAD'])}) GitHub'daki bir dala bağlı değil. "git checkout ${DAL}" ile ana dala geçip yeniden dene.`);
  }
  yaz(`  ${mavi('…')} GitHub'a bakılıyor`);
  try { git(KOK, ['fetch', '--quiet']); } catch (e) { bitir(1, `GitHub'a ulaşılamadı: ${(e.stderr || e.message).toString().trim().split('\n').pop()}`); }
  const eski = git(KOK, ['rev-parse', 'HEAD']);
  const gelen = git(KOK, ['rev-list', '--count', `HEAD..${ust}`]);
  if (gelen === '0') return { degisti: false };
  tamam(`${gelen} yeni değişiklik var`);
  for (const l of git(KOK, ['log', '--format=%s', '-n', '5', `HEAD..${ust}`]).split('\n').filter(Boolean)) bilgi(`· ${l}`);
  if (KONTROL) bitir(0, `Yeni sürüm var: güncellemek için ${WIN ? 'GUNCELLE-Windows.bat' : 'GUNCELLE-Mac.command'} dosyasına çift tıkla.`);
  const kirli = git(KOK, ['status', '--porcelain', '--untracked-files=no']).split('\n').filter(Boolean);
  if (kirli.length) {
    uyari(`${kirli.length} dosyada kendi değişikliğin var; korunacak (güncellemeyle çakışırsa hiçbir şey değişmez):`);
    for (const l of kirli.slice(0, 6)) bilgi(l.replace(/^\s*\S{1,2}\s+/, ''));
  }
  if (!await sor('Güncelleyeyim mi?')) bitir(0, 'Güncelleme yapılmadı.');
  try { git(KOK, ['pull', '--ff-only', '--quiet']); } catch (e) {
    for (const l of (e.stderr || '').toString().trim().split('\n').slice(-6)) bilgi(temizle(l, EV));
    bitir(1, kirli.length
      ? 'Değiştirdiğin dosyalar güncellemeyle çakışıyor; hiçbir şey değişmedi. Değişikliklerini kaydedip (git stash) yeniden dene.'
      : 'git pull yapılamadı; hiçbir şey değişmedi. Bu klasörde GitHub\'da olmayan commit\'ler olabilir.');
  }
  tamam(`Kod güncellendi (${eski.slice(0, 7)} → ${git(KOK, ['rev-parse', '--short', 'HEAD'])})`);
  return {
    degisti: true,
    geriAl: () => { git(KOK, ['reset', '--keep', eski]); tamam(`Kod eski sürüme döndürüldü (${eski.slice(0, 7)})`); },
  };
}

// ---------------------------------------------------------------- ZIP ile indirilmiş klasör
/** Güncellemenin asla dokunmadığı yollar (repoda olmasalar da emin olmak için) */
const KORUNAN = [/^\.git\//, /^\.node\//, /^\.npm-cache\//, /(^|\/)node_modules\//, /^server\/data\//, /(^|\/)\.env$/, new RegExp(`^${KAYIT.replace('.', '\\.')}/`), /-gunlugu\.txt$/];
const korunan = f => KORUNAN.some(re => re.test(f));

function dosyalariListele(kok, alt = '') {
  const out = [];
  for (const d of fs.readdirSync(path.join(kok, alt), { withFileTypes: true })) {
    const f = alt ? `${alt}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...dosyalariListele(kok, f));
    else if (d.isFile()) out.push(f);
  }
  return out;
}
const ayni = (a, b) => {
  try {
    const sa = fs.statSync(a), sb = fs.statSync(b);
    return sa.size === sb.size && fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch { return false; }
};
const sil = p => fs.rmSync(p, { recursive: true, force: true });

function zipAc(zip, hedef) {
  const tar = WIN && process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  let s = spawnSync(fs.existsSync(tar) || !WIN ? tar : 'tar', ['-xf', zip, '-C', hedef], { encoding: 'utf8' });
  if (s.status !== 0 && WIN) {
    s = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${hedef.replace(/'/g, "''")}' -Force`], { encoding: 'utf8' });
  }
  if (s.status !== 0) throw new Error(`ZIP açılamadı: ${(s.stderr || s.error?.message || '').trim().split('\n').pop()}`);
}

async function zipGuncelle() {
  const k = kaynak(KOK);
  if (!k) bitir(1, 'package.json içinde GitHub adresi (repository) yok; güncelleme kaynağı bilinmiyor.');
  bilgi(`Bu klasör ZIP ile indirilmiş: son sürüm github.com/${k.sahip}/${k.depo} adresinden alınacak.`);
  const onceki = zipSurumu(KOK);
  yaz(`  ${mavi('…')} GitHub'a bakılıyor`);
  let son;
  try { son = process.env.JARVIS_GUNCELLEME_SHA || await sonSurum(k); } catch (e) {
    bitir(1, `GitHub'a ulaşılamadı (${e.message}). İnternet bağlantını kontrol edip yeniden dene.`);
  }
  if (onceki?.sha === son) return { degisti: false };
  if (KONTROL) {
    if (onceki) bitir(0, `Yeni sürüm var: güncellemek için ${WIN ? 'GUNCELLE-Windows.bat' : 'GUNCELLE-Mac.command'} dosyasına çift tıkla.`);
    bitir(0, 'Bu klasör henüz hiç güncellenmediği için sürümü bilinmiyor; güncelleme sihirbazı değişen dosyaları bulup yalnızca onları yazar.');
  }

  fs.mkdirSync(KAYIT_DIZIN, { recursive: true });
  const zip = path.join(KAYIT_DIZIN, 'indirilen.zip');
  const acik = path.join(KAYIT_DIZIN, 'yeni');
  sil(acik); fs.mkdirSync(acik);
  try {
    if (process.env.JARVIS_GUNCELLEME_ZIP) fs.copyFileSync(process.env.JARVIS_GUNCELLEME_ZIP, zip); // deneme: yerel ZIP
    else {
      yaz(`  ${mavi('…')} son sürüm indiriliyor`);
      const r = await fetch(`https://codeload.github.com/${k.sahip}/${k.depo}/zip/${son}`, { headers: { 'user-agent': 'jarvis-guncelleme' }, signal: AbortSignal.timeout(300_000) });
      if (!r.ok) throw new Error(`indirme başarısız (GitHub yanıtı ${r.status})`);
      fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    }
    tamam(`Son sürüm indirildi (${(fs.statSync(zip).size / 1e6).toFixed(1)} MB)`);
    zipAc(zip, acik);
  } catch (e) { sil(acik); sil(zip); bitir(1, `${e.message}. Hiçbir dosya değişmedi; internet bağlantını kontrol edip yeniden dene.`); }

  const ic = fs.readdirSync(acik, { withFileTypes: true }).filter(d => d.isDirectory());
  const yeniKok = ic.length === 1 ? path.join(acik, ic[0].name) : acik;
  for (const g of ['package.json', 'scripts/kurulum.mjs', 'server/package.json', 'web/package.json']) {
    if (!fs.existsSync(path.join(yeniKok, g))) { sil(acik); sil(zip); bitir(1, `İndirilen paket eksik (${g} yok). Hiçbir dosya değişmedi.`); }
  }

  const yeniler = dosyalariListele(yeniKok).filter(f => !korunan(f));
  const kume = new Set(yeniler);
  const yaz_ = [], olustur = [];
  for (const f of yeniler) {
    const yerel = path.join(KOK, f);
    if (!fs.existsSync(yerel)) olustur.push(f);
    else if (!ayni(path.join(yeniKok, f), yerel)) yaz_.push(f);
  }
  // Silinecekler: yalnızca bir önceki güncellemenin yazdığı ve yeni sürümde artık olmayan dosyalar (ilk seferde hiçbiri)
  const silinecek = (onceki?.dosyalar ?? []).filter(f => !kume.has(f) && !korunan(f) && fs.existsSync(path.join(KOK, f)));

  if (!yaz_.length && !olustur.length && !silinecek.length) {
    fs.writeFileSync(path.join(KAYIT_DIZIN, 'surum.json'), JSON.stringify({ sha: son, tarih: new Date().toISOString(), dosyalar: yeniler }, null, 1));
    sil(acik); sil(zip);
    return { degisti: false };
  }
  tamam(`${yaz_.length} dosya güncellenecek, ${olustur.length} yeni dosya eklenecek${silinecek.length ? `, ${silinecek.length} eski dosya silinecek` : ''}`);
  const ayarlar = yaz_.filter(f => /^server\/(config|prompts)\//.test(f));
  if (ayarlar.length) {
    uyari('Şu ayar dosyaları da güncellenecek. Bunları kendin değiştirdiysen eski halleri yedekte kalır:');
    for (const f of ayarlar.slice(0, 6)) bilgi(f);
    bilgi(`(yedek: ${KAYIT}/yedek)`);
  }
  bilgi('server/.env (anahtarların, adın) ve server/data (hafıza, kayıtlar) olduğu gibi kalır.');
  if (!await sor('Güncelleyeyim mi?')) { sil(acik); sil(zip); bitir(0, 'Güncelleme yapılmadı.'); }

  // Yedek: üzerine yazılacak ve silinecek dosyaların şimdiki hali
  const yedek = path.join(KAYIT_DIZIN, 'yedek');
  sil(yedek);
  for (const f of [...yaz_, ...silinecek]) {
    fs.mkdirSync(path.dirname(path.join(yedek, f)), { recursive: true });
    fs.copyFileSync(path.join(KOK, f), path.join(yedek, f));
  }
  fs.writeFileSync(path.join(yedek, '.liste.json'), JSON.stringify({ yazilan: yaz_, olusturulan: olustur, silinen: silinecek, onceki: onceki ?? null }));

  const geriAl = () => {
    let sorun = 0;
    for (const f of [...yaz_, ...silinecek]) {
      try { fs.mkdirSync(path.dirname(path.join(KOK, f)), { recursive: true }); fs.copyFileSync(path.join(yedek, f), path.join(KOK, f)); } catch { sorun++; }
    }
    for (const f of olustur) { try { fs.rmSync(path.join(KOK, f), { force: true }); } catch { sorun++; } }
    if (onceki) fs.writeFileSync(path.join(KAYIT_DIZIN, 'surum.json'), JSON.stringify(onceki, null, 1));
    else sil(path.join(KAYIT_DIZIN, 'surum.json'));
    if (sorun) hata(`${sorun} dosya geri alınamadı; eski halleri ${KAYIT}/yedek klasöründe.`);
    else tamam('Dosyalar eski sürüme döndürüldü');
  };

  try {
    let i = 0;
    for (const f of [...yaz_, ...olustur]) {
      if (process.env.JARVIS_GUNCELLEME_DENEME_HATA && ++i > (yaz_.length + olustur.length) / 2) throw new Error('deneme hatası');
      const kaynakDosya = path.join(yeniKok, f), hedef = path.join(KOK, f);
      fs.mkdirSync(path.dirname(hedef), { recursive: true });
      fs.copyFileSync(kaynakDosya, hedef);
      try { fs.chmodSync(hedef, fs.statSync(kaynakDosya).mode & 0o777); } catch { /* Windows */ }
    }
    for (const f of silinecek) fs.rmSync(path.join(KOK, f), { force: true });
  } catch (e) {
    hata(`Dosyalar yazılırken sorun çıktı: ${e.message}`);
    geriAl();
    sil(acik); sil(zip);
    bitir(1, WIN ? 'Güncelleme yapılamadı. Jarvis klasörü OneDrive içindeyse ya da bir dosya açıksa kapatıp yeniden dene.' : 'Güncelleme yapılamadı; eski sürüm yerinde.');
  }
  fs.writeFileSync(path.join(KAYIT_DIZIN, 'surum.json'), JSON.stringify({ sha: son, tarih: new Date().toISOString(), dosyalar: yeniler }, null, 1));
  sil(acik); sil(zip);
  tamam(`Kod güncellendi (${onceki ? `${onceki.sha.slice(0, 7)} → ` : ''}${son.slice(0, 7)})`);
  return { degisti: true, geriAl };
}

// ---------------------------------------------------------------- Akış
yaz('');
yaz(kalin(mavi('  J.A.R.V.I.S · Güncelleme')));
if (await jarvisAcikMi()) bitir(1, 'Jarvis şu an açık. Önce Jarvis\'in açık olduğu pencerede Ctrl+C ile kapat, sonra yeniden dene.');

const sonuc = gitKurulumu(KOK) ? await gitGuncelle() : await zipGuncelle();
if (!sonuc.degisti) {
  if (KONTROL) bitir(0, 'Jarvis güncel.');
  tamam('Jarvis zaten güncel');
} else {
  const k = await kurulum(['--evet', '--yalniz-kur']);
  if (k !== 0) {
    yaz('');
    hata('Yeni sürümün paketleri kurulamadı; eski sürüme dönülüyor.');
    sonuc.geriAl();
    const k2 = await kurulum(['--evet', '--yalniz-kur']);
    bitir(1, k2 === 0
      ? 'Güncelleme geri alındı; Jarvis eski sürümüyle çalışmaya hazır. Sorun internetteyse biraz sonra yeniden dene.'
      : `Güncelleme geri alındı ama paketler de kurulamadı. İnternet bağlantısı gelince ${WIN ? 'KUR-Windows.bat' : 'KUR-Mac.command'} dosyasını çalıştır.`);
  }
  yaz('');
  tamam(kalin('Güncelleme tamamlandı'));
}
if (BASLATMA || !await sor('Jarvis şimdi başlatılsın mı?')) bitir(0, `Başlatmak için ${BASLAT_DOSYASI} dosyasına çift tıkla.`);
rl?.close();
const k = await kurulum(['--baslat']);
process.exit(k);
