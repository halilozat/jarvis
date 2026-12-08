// Kod Atölyesi kum havuzu: Jarvis'in yazdığı modül AYRI bir Node sürecinde, izinleri kısıtlanmış olarak çalışır
//   node --permission --allow-fs-read=<modül klasörü> --allow-fs-write=<depo.json> kosucu.mjs <kip> <modul.mjs> <depo.json> [metin]
// Dosya sistemi yalnızca modülün klasörü (okuma) ve kendi deposu (yazma); alt süreç, worker, eklenti yok; ortam
// değişkenleri boş (anahtarlar görünmez). İnternet açıktır (fetch). Düz JS: tsx olmadan çalışır.
// Çıktı: stdout'a tek satır JSON.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const [, , kip, modulYolu, depoYolu, metinArg = ''] = process.argv;
const CALISMA_MS = 12_000;

/** web/src/lib/fold.ts ile aynı sadeleştirme (komutlar bu metne uygulanır) */
export function fold(s) {
  return s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c] ?? c)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const yaz = o => process.stdout.write(JSON.stringify(o) + '\n');

const arac = () => ({
  simdi: new Date(),
  depo: {
    oku() { try { return JSON.parse(fs.readFileSync(depoYolu, 'utf8')); } catch { return null; } },
    yaz(v) {
      const s = JSON.stringify(v ?? null);
      if (s.length > 200_000) throw new Error('depo en fazla 200 KB olabilir');
      fs.writeFileSync(depoYolu, s);
    },
  },
});

function zamanAsimi(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, ret) => { t = setTimeout(() => ret(new Error(`${ms / 1000} sn içinde bitmedi`)), ms); })]).finally(() => clearTimeout(t));
}

function yanitDenetle(y) {
  if (!y || typeof y !== 'object') return 'calistir bir nesne döndürmeli ({ soz, kart? })';
  if (typeof y.soz !== 'string' || !y.soz.trim()) return 'soz boş olmamalı';
  if (y.soz.length > 700) return `soz çok uzun (${y.soz.length} harf, en fazla 700)`;
  if (/[*#`_]{2,}|^\s*[-*] /m.test(y.soz)) return 'soz markdown içermemeli (sesli okunur)';
  if (y.kart !== undefined) {
    if (typeof y.kart?.baslik !== 'string' || !Array.isArray(y.kart?.satirlar)) return 'kart { baslik: string, satirlar: string[] } olmalı';
    if (y.kart.satirlar.length > 8) return 'kart en fazla 8 satır olmalı';
    if (y.kart.satirlar.some(s => typeof s !== 'string')) return 'kart satırları metin olmalı';
  }
  return null;
}

function bilgiDenetle(m) {
  const h = [];
  if (!m || typeof m !== 'object') return { hatalar: ['index.ts varsayılan olarak bir modül nesnesi dışa aktarmalı (export default)'] };
  if (typeof m.ad !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.ad)) h.push('ad kebab-case olmalı (ör. "doviz-kuru")');
  if (typeof m.baslik !== 'string' || !m.baslik.trim()) h.push('baslik boş olmamalı');
  if (!Array.isArray(m.komutlar) || !m.komutlar.length || !m.komutlar.every(r => r instanceof RegExp)) h.push('komutlar en az bir RegExp içeren dizi olmalı');
  if (!Array.isArray(m.ornekler) || m.ornekler.length < 1 || !m.ornekler.every(s => typeof s === 'string')) h.push('ornekler en az bir metin içeren dizi olmalı');
  if (typeof m.calistir !== 'function') h.push('calistir bir fonksiyon olmalı');
  // Çok genel kalıplar başka komutları ele geçirir
  if (Array.isArray(m.komutlar)) for (const r of m.komutlar) {
    if (!(r instanceof RegExp)) continue;
    for (const s of ['jarvis', 'nasilsin', 'merhaba', 'saat kac', 'bugun hava nasil', 'bir sarki cal', 'haberleri oku', 'bilgisayarimi kapat']) {
      if (r.test(s) && !(m.ornekler ?? []).some(o => fold(o) === s)) { h.push(`/${r.source}/ çok genel: "${s}" sözünü de yakalıyor`); break; }
    }
  }
  const bilgi = h.length ? null : {
    ad: m.ad, baslik: m.baslik, aciklama: String(m.aciklama ?? ''),
    komutlar: m.komutlar.map(r => ({ source: r.source, flags: r.flags.replace(/[gy]/g, '') })),
    ornekler: m.ornekler,
  };
  return { hatalar: h, bilgi };
}

async function yukle() {
  const mod = await import(pathToFileURL(modulYolu).href);
  return mod.default;
}

async function ana() {
  try {
    const m = await yukle();
    const { hatalar, bilgi } = bilgiDenetle(m);
    if (kip === 'calistir') {
      if (hatalar.length) { return yaz({ ok: false, hata: hatalar.join("; ") }); }
      const y = await zamanAsimi(Promise.resolve(m.calistir(metinArg, arac())), CALISMA_MS);
      const h = yanitDenetle(y);
      yaz(h ? { ok: false, hata: h } : { ok: true, yanit: { soz: y.soz.trim(), ...(y.kart ? { kart: { baslik: y.kart.baslik, satirlar: y.kart.satirlar } } : {}) } });
    } else {
      // test: biçim + her örnek komut eşleşmeli ve geçerli bir yanıt dönmeli
      if (hatalar.length) { return yaz({ ok: false, hatalar, sonuclar: [] }); }
      const sonuclar = [];
      for (const ornek of m.ornekler.slice(0, 5)) {
        const t0 = performance.now();
        const f = fold(ornek);
        const eslesti = m.komutlar.some(r => { r.lastIndex = 0; return r.test(f); });
        const s = { metin: ornek, sade: f, eslesti };
        if (!eslesti) s.hata = 'komutlardan hiçbiri bu örnekle eşleşmedi';
        else {
          try {
            const y = await zamanAsimi(Promise.resolve(m.calistir(ornek, arac())), CALISMA_MS);
            const h = yanitDenetle(y);
            if (h) s.hata = h; else { s.soz = y.soz; if (y.kart) s.kart = y.kart; }
          } catch (e) { s.hata = `çalışırken hata: ${e?.message ?? e}`; }
        }
        s.ms = Math.round(performance.now() - t0);
        sonuclar.push(s);
      }
      yaz({ ok: sonuclar.every(s => !s.hata), bilgi, hatalar: [], sonuclar });
    }
  } catch (e) {
    yaz({ ok: false, hatalar: [`yüklenemedi: ${e?.message ?? e}`], sonuclar: [] });
  }
}

// Testler fold'u içe aktarır: yalnızca doğrudan çalıştırılınca
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { await ana(); process.exit(0); }
