// Sorun Gider (Ayarlar → Sorun gider) için sunucu bilgisi: sürüm, sistem ve son sunucu uyarı/hataları.
// Rapor YouTube yorumuna ya da GitHub'a yapıştırılmak için: anahtarlar, hesap kimlikleri, e-postalar, kullanıcı adı ve
// ev klasörü yolu metinden çıkarılır. Yorumlarda kullanıcılar ekran görüntüsü atamıyor, hatayı da tarif edemiyordu.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EN_FAZLA = 20;

export interface SunucuOlayi { t: string; tur: 'uyari' | 'hata'; metin: string }
const olaylar: SunucuOlayi[] = [];

/** Paylaşılacak metinden gizli ve kişisel bilgiyi çıkarır */
export function temizleMetin(metin: string, ev = os.homedir(), ad = process.env.USER_NAME || ''): string {
  let s = String(metin);
  if (ev && ev.length > 3) s = s.split(ev).join('~');
  if (ad && ad.length > 2) s = s.split(ad).join('[ad]');
  return s
    // Başka bir bilgisayarın yolu da olabilir (C:\Users\Ayşe\…, /Users/ayse/…, /home/ayse/…)
    // Windows kullanıcı adında boşluk olabilir ("C:\Users\Ayşe Yılmaz\…"): bir sonraki ters bölüye kadar
    .replace(/([A-Za-z]:\\Users\\)[^\\\n'"`]+/gi, '$1~')
    .replace(/(\/Users\/|\/home\/)[^/\s'"`]+/g, '$1~')
    .replace(/((?:API_KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)[A-Z_]*\s*[=:]\s*)\S+/gi, '$1***')
    .replace(/\b(sk|gsk|xai|AIza|sk-ant|sk-or)[-_A-Za-z0-9]{12,}\b/g, '***')
    .replace(/\bBearer\s+\S+/gi, 'Bearer ***')
    .replace(/\borg[-_][A-Za-z0-9]{8,}\b/g, 'org_***') // Groq/OpenAI hesap kimliği
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '***@***');
}

const ekle = (tur: SunucuOlayi['tur'], args: unknown[]) => {
  try {
    const metin = args.map(a => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (/ExperimentalWarning|DeprecationWarning/.test(metin)) return; // Node'un kendi uyarıları: sorunla ilgisiz, raporu kirletir
    olaylar.push({ t: new Date().toISOString(), tur, metin: temizleMetin(metin).replace(/\s+/g, ' ').slice(0, 400) });
    if (olaylar.length > EN_FAZLA) olaylar.splice(0, olaylar.length - EN_FAZLA);
  } catch { /* kayıt hatası uygulamayı bozmaz */ }
};

let dinleniyor = false;
/** console.warn ve console.error'ı da kaydeder (çıktı aynen terminale gider) */
export function konsoluDinle() {
  if (dinleniyor) return;
  dinleniyor = true;
  const w = console.warn.bind(console), e = console.error.bind(console);
  console.warn = (...a: unknown[]) => { ekle('uyari', a); w(...a); };
  console.error = (...a: unknown[]) => { ekle('hata', a); e(...a); };
}

let surumOnbellek: { sha: string | null; kaynak: 'git' | 'zip' | null } | null = null;
/** Kurulu sürüm: git ile indirildiyse commit, ZIP ile indirildiyse güncelleme sihirbazının kaydı */
export function surum() {
  if (surumOnbellek) return surumOnbellek;
  try {
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: KOK, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim();
    if (sha) return (surumOnbellek = { sha, kaynak: 'git' });
  } catch { /* git yok ya da ZIP kurulumu */ }
  try {
    const z = JSON.parse(fs.readFileSync(path.join(KOK, '.guncelleme', 'surum.json'), 'utf8'));
    if (z?.sha) return (surumOnbellek = { sha: String(z.sha).slice(0, 7), kaynak: 'zip' });
  } catch { /* kayıt yok */ }
  return (surumOnbellek = { sha: null, kaynak: null });
}

export function taniBilgisi() {
  return {
    surum: surum(),
    sistem: { platform: process.platform, arch: process.arch, node: process.versions.node },
    olaylar: [...olaylar],
  };
}
