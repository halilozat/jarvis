// Kod Atölyesi: taslağı denetle → tip denetimi → paketle → kum havuzunda çalıştır.
// Modül kodu ana sunucu sürecinde ÇALIŞMAZ; her çağrı kosucu.mjs ile ayrı, izinleri kısıtlı bir Node sürecinde koşar.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const BURASI = path.dirname(fileURLToPath(import.meta.url));
export const SUNUCU = path.resolve(BURASI, '..', '..');
export const KOSUCU = path.join(BURASI, 'kosucu.mjs');
export const TIP_KAYNAK = path.join(BURASI, 'tip.ts');
const TSC = path.join(SUNUCU, 'node_modules', '.bin', 'tsc');

export const DOSYA_ADI = /^[A-Za-z][A-Za-z0-9_-]{0,40}\.ts$/;
const YASAK: [RegExp, string][] = [
  [/\bprocess\b/, '`process` kullanılamaz'],
  [/\brequire\s*\(/, '`require` kullanılamaz'],
  [/\beval\s*\(/, '`eval` kullanılamaz'],
  [/\bnew\s+Function\b|\bFunction\s*\(/, '`Function` kurucusu kullanılamaz'],
  [/\bimport\s*\(/, 'dinamik `import()` kullanılamaz'],
  [/\bglobalThis\b/, '`globalThis` kullanılamaz'],
  [/\bWebAssembly\b/, '`WebAssembly` kullanılamaz'],
  [/child_process|node:/, 'Node modülleri kullanılamaz (yalnızca fetch ve arac.depo)'],
];

/** Statik denetim (saf): yalnızca göreli içe aktarma, yasak API yok. Hata listesi döner. */
export function denetle(dosyalar: Record<string, string>): string[] {
  const h: string[] = [];
  const adlar = Object.keys(dosyalar);
  if (!adlar.includes('index.ts')) h.push('index.ts yok');
  if (adlar.length > 8) h.push('en fazla 8 dosya olabilir');
  for (const [ad, kod] of Object.entries(dosyalar)) {
    if (!DOSYA_ADI.test(ad)) { h.push(`${ad}: dosya adı geçersiz (alt klasör yok, .ts uzantılı)`); continue; }
    if (ad === 'tip.ts') continue; // bizim dosyamız
    const satir = kod.split('\n').length;
    if (satir > 400) h.push(`${ad}: ${satir} satır (en fazla 400)`);
    // Yorumlar ve dizgiler yasak kelime aramasını yanıltmasın
    const temiz = kod.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ').replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
    for (const [re, mesaj] of YASAK) if (re.test(temiz)) h.push(`${ad}: ${mesaj}`);
    for (const m of kod.matchAll(/^\s*(?:import|export)\b[^'"\n]*\bfrom\s*['"]([^'"]+)['"]/gm)) {
      const yol = m[1];
      if (!/^\.\/[A-Za-z][A-Za-z0-9_-]*(\.js|\.ts)?$/.test(yol)) h.push(`${ad}: "${yol}" içe aktarılamaz (yalnızca aynı klasördeki dosyalar, ör. './tip')`);
    }
    if (/^\s*import\s+['"]/m.test(kod)) h.push(`${ad}: yan etkili içe aktarma yok`);
  }
  return h;
}

export function klasoruOku(klasor: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const ad of fs.readdirSync(klasor)) if (ad.endsWith('.ts')) out[ad] = fs.readFileSync(path.join(klasor, ad), 'utf8');
  return out;
}

const calistir = (komut: string, argv: string[], secenek: { cwd: string; timeout: number; env?: NodeJS.ProcessEnv }) =>
  new Promise<{ kod: number; cikti: string }>(ok => {
    execFile(komut, argv, { ...secenek, maxBuffer: 2_000_000 }, (e, stdout, stderr) =>
      ok({ kod: e ? (typeof e.code === 'number' ? e.code : 1) : 0, cikti: `${stdout}${stderr}`.trim() }));
  });

const TSCONFIG = {
  compilerOptions: {
    strict: true, noEmit: true, target: 'es2023', lib: ['es2023', 'dom'], module: 'esnext', moduleResolution: 'bundler',
    skipLibCheck: true, types: [], allowImportingTsExtensions: true,
  },
  include: ['*.ts'],
};

/** TypeScript tip denetimi (yalnızca derleyici; kod çalışmaz). Node tipleri yok: modül tarayıcı benzeri bir ortamdır. */
export async function tipDenetle(klasor: string): Promise<string[]> {
  fs.writeFileSync(path.join(klasor, 'tsconfig.json'), JSON.stringify(TSCONFIG, null, 2));
  const r = await calistir(TSC, ['-p', klasor, '--pretty', 'false'], { cwd: klasor, timeout: 60_000 });
  if (r.kod === 0) return [];
  const hatalar = r.cikti.split('\n').filter(s => /error TS\d+/.test(s)).slice(0, 12).map(s => s.replace(klasor + path.sep, ''));
  return hatalar.length ? hatalar : [r.cikti.slice(0, 400) || `tsc ${r.kod} koduyla kapandı`];
}

/** index.ts → modul.mjs (tek dosya, dış bağımlılık yok) */
export async function paketle(klasor: string): Promise<string | null> {
  try {
    await build({ entryPoints: [path.join(klasor, 'index.ts')], outfile: path.join(klasor, 'modul.mjs'), bundle: true, format: 'esm', platform: 'neutral',
      target: 'es2023', logLevel: 'silent', packages: 'external' });
    return null;
  } catch (e) {
    const err = e as { errors?: { text: string; location?: { file: string; line: number } }[] };
    return err.errors?.map(x => `${x.location ? `${path.basename(x.location.file)}:${x.location.line} ` : ''}${x.text}`).join('; ') || String(e);
  }
}

/** Kum havuzunda çalıştır: yalnızca klasörü okuyabilir, yalnızca depo.json'a yazabilir; ortam boş */
export async function kutudaCalistir<T>(klasor: string, kip: 'test' | 'calistir', metin = ''): Promise<T> {
  const depo = path.join(klasor, 'depo.json');
  const argv = ['--permission', `--allow-fs-read=${klasor}`, `--allow-fs-read=${KOSUCU}`, `--allow-fs-write=${depo}`,
    KOSUCU, kip, path.join(klasor, 'modul.mjs'), depo, metin];
  const r = await calistir(process.execPath, argv, { cwd: klasor, timeout: kip === 'test' ? 75_000 : 20_000, env: { PATH: '/usr/bin:/bin', TZ: 'Europe/Istanbul', LANG: 'tr_TR.UTF-8' } });
  const satir = r.cikti.split('\n').reverse().find(s => s.startsWith('{'));
  if (!satir) throw new Error(r.cikti.slice(0, 400) || `kum havuzu ${r.kod} koduyla kapandı`);
  return JSON.parse(satir) as T;
}

export interface TestSonucu {
  ok: boolean;
  bilgi?: { ad: string; baslik: string; aciklama: string; komutlar: { source: string; flags: string }[]; ornekler: string[] } | null;
  hatalar: string[];
  sonuclar: { metin: string; sade: string; eslesti: boolean; soz?: string; kart?: { baslik: string; satirlar: string[] }; hata?: string; ms: number }[];
}

/** Bütün aşamalar. `adim` her aşamanın başında çağrılır (ekrandaki terminal için). */
export async function testEt(klasor: string, adim: (s: string) => void = () => {}): Promise<TestSonucu> {
  fs.copyFileSync(TIP_KAYNAK, path.join(klasor, 'tip.ts'));
  adim('güvenlik denetimi');
  const d = denetle(klasoruOku(klasor));
  if (d.length) return { ok: false, hatalar: d.map(x => `denetim: ${x}`), sonuclar: [] };
  adim('tip denetimi (tsc --strict)');
  const t = await tipDenetle(klasor);
  if (t.length) return { ok: false, hatalar: t, sonuclar: [] };
  adim('paketleniyor');
  const p = await paketle(klasor);
  if (p) return { ok: false, hatalar: [`paketleme: ${p}`], sonuclar: [] };
  adim('örnek komutlar kum havuzunda çalıştırılıyor');
  return kutudaCalistir<TestSonucu>(klasor, 'test');
}
