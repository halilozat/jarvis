// Kurulum sihirbazı · hata teşhisi testleri: node scripts/kurulum/teshis.test.mjs
import { adresBul, envAyarla, envOku, nodeUygun, teshis, temizle } from './teshis.mjs';

let fail = 0, n = 0;
const ok = (ad, kosul, ayrinti = '') => { n++; if (!kosul) fail++; console.log(`${kosul ? '✓' : '✗'} ${ad}${ayrinti ? ` · ${ayrinti}` : ''}`); };
const k = s => teshis(s).kod;

// Gerçek npm/Jarvis hata çıktılarından örnekler
const ORNEKLER = [
  ['npm ERR! code ERESOLVE\nnpm ERR! ERESOLVE unable to resolve dependency tree', 'eresolve'],
  ['npm error code ETIMEDOUT\nnpm error network request to https://registry.npmjs.org/vite failed', 'ag'],
  ['npm ERR! code ENOTFOUND\nnpm ERR! syscall getaddrinfo', 'ag'],
  ['npm ERR! code ECONNRESET', 'ag'],
  ['npm ERR! code EINTEGRITY\nnpm ERR! sha512-abc integrity checksum failed', 'butunluk'],
  ['npm ERR! `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync.', 'kilit'],
  ['npm ERR! Your cache folder contains root-owned files, due to a bug in previous versions of npm', 'cache_izin'],
  ["npm ERR! Error: EACCES: permission denied, mkdir '/Users/x/.npm/_cacache'", 'cache_izin'],
  ["npm ERR! Error: EPERM: operation not permitted, unlink 'C:\\Users\\x\\jarvis\\web\\node_modules\\@rolldown\\binding.node'", 'kilitli_dosya'],
  ['npm ERR! code EBUSY resource busy or locked', 'kilitli_dosya'],
  ['npm ERR! code ENOSPC\nnpm ERR! nospc ENOSPC: no space left on device', 'disk'],
  ['npm ERR! code ENAMETOOLONG', 'uzun_yol'],
  ['npm ERR! code SELF_SIGNED_CERT_IN_CHAIN', 'sertifika'],
  ['npm ERR! code UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'sertifika'],
  ['Error: You installed esbuild for another platform than the one you\'re currently using.', 'platform'],
  ["Error: Cannot find module '@rolldown/binding-win32-x64-msvc'", 'platform'],
  ['Error: listen EADDRINUSE: address already in use :::8787', 'port'],
  ["Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'express' imported from", 'eksik_paket'],
  ["'tsx' is not recognized as an internal or external command", 'eksik_paket'],
  ['npm WARN EBADENGINE Unsupported engine { required: { node: \'^20.19.0 || >=22.12.0\' } }', 'node_eski'],
  ['npm error Exit handler never called!\nnpm error This is an error with npm itself.', 'npm_kesildi'],
  ['npm ERR! code E503\nnpm ERR! 503 Service Unavailable', 'npm_kesildi'],
  ['her şey yolunda gibi ama tuhaf bir şey oldu', 'bilinmiyor'],
];
const yanlis = ORNEKLER.filter(([s, b]) => k(s) !== b);
ok('bilinen kurulum hataları doğru tanınır', !yanlis.length, yanlis.map(([s, b]) => `"${s.slice(0, 50)}" → ${k(s)} (beklenen ${b})`).join(' | '));
ok('durdurulan hatalar çözüm açıklaması taşır', ['disk', 'uzun_yol', 'sertifika', 'node_eski'].every(x => { const t = teshis(ORNEKLER.find(o => o[1] === x)[0]); return t.dur && t.cozum; }));
ok('düzeltilebilir hatalar bir düzeltme önerir', ['eresolve', 'ag', 'npm_kesildi', 'butunluk', 'kilit', 'cache_izin', 'kilitli_dosya', 'platform', 'port'].every(x => !!teshis(ORNEKLER.find(o => o[1] === x)[0]).duzelt));

ok('Node sürümü: 22.12+ / 20.19+ / 23+ uygun, eskiler değil', nodeUygun('v22.12.0') && nodeUygun('v20.19.1') && nodeUygun('v24.1.0') && !nodeUygun('v22.11.0') && !nodeUygun('v20.18.0') && !nodeUygun('v18.20.4') && !nodeUygun('v21.7.0'));

const g = temizle('cd /Users/ayse/Desktop/jarvis\nAI_API_KEY=AIzaSyABCDEFGHIJKLMNOPQRSTUV\nACCESS_TOKEN: gizli123\nkey sk-abcdefghijklmnopqrstu', '/Users/ayse');
ok('günlük: ev klasörü ve anahtarlar gizlenir', g.includes('~/Desktop/jarvis') && !g.includes('ayse') && !g.includes('AIzaSy') && !g.includes('gizli123') && !g.includes('sk-abc'), g.replace(/\n/g, ' | '));

ok('Vite adresi bulunur (renk kodlu çıktıda da)', adresBul('\x1b[32m➜\x1b[39m  \x1b[1mLocal\x1b[22m:   \x1b[36mhttp://localhost:\x1b[1m5174\x1b[22m/\x1b[39m') === 'http://localhost:5174/' && adresBul('hazır değil') === null);

let e = 'PORT=8787\nUSER_NAME=\n# yorum USER_NAME=x\n';
e = envAyarla(e, 'USER_NAME', 'Ayşe');
e = envAyarla(e, 'PORT', '8788');
e = envAyarla(e, 'YENI', '1');
ok('.env: değer değiştirilir/eklenir, yorumlara dokunulmaz', e === 'PORT=8788\nUSER_NAME=Ayşe\n# yorum USER_NAME=x\nYENI=1\n' && envOku(e, 'USER_NAME') === 'Ayşe' && envOku('A="x y"', 'A') === 'x y', JSON.stringify(e));

// Windows başlangıç betiği: PowerShell 5.1 programa giden argümandaki çift tırnakları siler (node -e '…"…"…' bozulur),
// BOM'suz dosyada Türkçe harfler bozulur, .bat dosyaları CRLF ister
{
  const fs = await import('node:fs');
  const url = f => new URL(f, import.meta.url);
  const ps = fs.readFileSync(url('./node-hazirla.ps1'));
  const metin = ps.toString('utf8');
  const tirnakli = metin.split('\n').filter(l => /&\s*\$\w+\s+-e\s+'[^']*"/.test(l));
  ok('Windows: node -e denetiminde çift tırnak yok (PowerShell 5.1 siler)', tirnakli.length === 0, tirnakli.join(' | '));
  ok('Windows: node-hazirla.ps1 UTF-8 BOM ve CRLF', ps[0] === 0xef && ps[1] === 0xbb && ps[2] === 0xbf && !/[^\r]\n/.test(metin));
  const bat = ['KUR-Windows.bat', 'BASLAT-Windows.bat', 'GUNCELLE-Windows.bat'].map(f => fs.readFileSync(url(`../../${f}`), 'utf8'));
  ok('Windows: .bat dosyaları CRLF ve ASCII', bat.every(b => !/[^\r]\n/.test(b) && /^[\x00-\x7f]*$/.test(b)));
}

console.log(`\n${n - fail}/${n} geçti`);
process.exit(fail ? 1 : 0);
