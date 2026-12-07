// Ekrandaki gönderilerin doğruluk kontrolü (X, Instagram, haber sitesi, WhatsApp Web… ne açıksa).
// Akış: Jarvis Ekran (Mac uygulaması) ekranın görüntüsünü verir → görüntü modeli gönderileri ve iddialarını ayırır →
// her iddia için kanıt toplanır (Teyit ve Malumatfuruş araması, son doğrulama yazıları, Google Haberler) → model kanıta
// bakarak hüküm önerir → HÜKMÜ BU DOSYADAKİ KURALLAR SÜZER (hukumSuz) → etiketler ekranın üstüne çizilir.
//
// Kurallar (yanlış damga vurmamak için):
//  - "yanlış" ya da "yanıltıcı": yalnızca bir doğrulama kuruluşu yazısı kanıt olarak kullanıldıysa
//  - "doğru": en az iki farklı haber kaynağı ya da bir doğrulama yazısı iddiayı destekliyorsa
//  - aksi hâlde "kanıt bulunamadı". Görüş, şaka, reklam ve kişisel paylaşım: "iddia yok" (etiketlenmez)
// Etiket gönderiye verilir, kişiye değil. Siyasi taraf tutulmaz; yorum yapılmaz.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import Parser from 'rss-parser';
import { CHAT_MODEL, MOCK, VISION_MODEL, routellm, type ChatResponse } from './routellm.js';
import { googleHaber } from './worldNews.js';
import { ilgiliDogrulamalar } from './verify.js';

export type Hukum = 'dogru' | 'yanlis' | 'yaniltici' | 'kanit-yok' | 'iddia-yok';
export type Kutu = [number, number, number, number]; // [y0, x0, y1, x1] 0..1
export interface Gonderi { id: string; yazar: string; metin: string; iddia: string | null; kutu: Kutu }
export interface Kanit { id: string; tur: 'dogrulama' | 'haber'; ad: string; baslik: string; url: string; tarih: string }
export interface Sonuc { gonderi: Gonderi; hukum: Hukum; ozet: string; kaynaklar: Kanit[] }

const EKRAN_ADRES = 'http://127.0.0.1:8799';
const ekranAnahtari = () => {
  try { return readFileSync(join(homedir(), 'Library', 'Application Support', 'JarvisEkran', 'anahtar'), 'utf8').trim(); } catch { return null; }
};
/** Jarvis Ekran'dan gelen isteği tanır (⌥⌘J kısayolu; Jarvis erişim anahtarını bilmez) */
export const ekranAnahtariGecerli = (v: unknown) => { const a = ekranAnahtari(); return !!a && typeof v === 'string' && v === a; };

const parser = new Parser({ timeout: 8000, headers: { 'User-Agent': 'Mozilla/5.0 (Jarvis veri okuyucu)' } });

/** Testte sahte veri verilir */
export const ekranDeps = {
  async yardimci(yol: string, govde?: object): Promise<any> {
    const a = ekranAnahtari();
    if (!a) throw new Error('Jarvis Ekran uygulaması kurulu değil (mac/ekran/derle.sh)');
    const r = await fetch(EKRAN_ADRES + yol, {
      method: govde ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-jarvis-ekran': a },
      body: govde ? JSON.stringify(govde) : undefined, signal: AbortSignal.timeout(20_000),
    }).catch(() => { throw new Error('Jarvis Ekran uygulaması açık değil'); });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.hata || `Jarvis Ekran HTTP ${r.status}`);
    return j;
  },
  async vision(b64: string, prompt: string, mime: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<string> {
    const r = await routellm<ChatResponse>('/chat/completions', { model: VISION_MODEL, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } }] }] });
    return String(r.choices?.[0]?.message?.content ?? '');
  },
  async chat(prompt: string): Promise<string> {
    if (MOCK) return '';
    const r = await routellm<ChatResponse>('/chat/completions', { model: CHAT_MODEL, messages: [{ role: 'user', content: prompt }] });
    return String(r.choices?.[0]?.message?.content ?? '');
  },
  /** Doğrulama kuruluşlarının sitelerinde arama (WordPress arama beslemesi) */
  async dogrulamaAra(q: string): Promise<Omit<Kanit, 'id'>[]> {
    const siteler = [{ ad: 'Teyit', url: 'https://teyit.org' }, { ad: 'Malumatfuruş', url: 'https://www.malumatfurus.org' }];
    const out: Omit<Kanit, 'id'>[] = [];
    await Promise.all(siteler.map(async s => {
      try {
        const f = await parser.parseURL(`${s.url}/?s=${encodeURIComponent(q)}&feed=rss2`);
        for (const it of (f.items ?? []).slice(0, 4)) if (it.title && it.link) out.push({ tur: 'dogrulama', ad: s.ad, baslik: it.title.trim(), url: it.link, tarih: (it.isoDate ?? it.pubDate ?? '').slice(0, 10) });
      } catch { /* site cevap vermedi */ }
    }));
    return out;
  },
  async sonDogrulamalar(q: string): Promise<Omit<Kanit, 'id'>[]> {
    return (await ilgiliDogrulamalar(q).catch(() => [])).map(d => ({ tur: 'dogrulama' as const, ...d }));
  },
  async haberler(q: string): Promise<Omit<Kanit, 'id'>[]> {
    return (await googleHaber(q, 'tr', 8).catch(() => [])).map(h => ({ tur: 'haber' as const, ad: h.kaynak, baslik: h.baslik, url: h.url, tarih: h.saat.slice(0, 10) }));
  },
};

// ---------------------------------------------------------------- 1) Gönderileri ayır

export const GONDERI_ISTEMI =
  'Bu bir bilgisayar ekranı görüntüsü (sosyal medya akışı, haber sitesi ya da mesajlaşma). Ekrandaki ayrı gönderileri, ' +
  'haberleri ya da mesajları bul. Yalnızca JSON dizi döndür, başka metin yazma:\n' +
  '[{"yazar": "hesap adı ya da site", "metin": "gönderinin metni (kısalt, en fazla 300 karakter)", ' +
  '"iddia": "gönderinin doğrulanabilir OLGU iddiası, tek cümle; görüş, şaka, reklam, soru ya da kişisel paylaşımsa null", ' +
  '"kutu": [y0, x0, y1, x1]}]\n' +
  '- kutu: gönderinin ekrandaki tamamı (metin ve görseli dahil), 0-1000 arası tam sayılar, sol üst köşe 0,0.\n' +
  '- Yalnızca ekranda tamamen ya da çoğunlukla görünen gönderiler; menüler, reklamlar ve "kimi takip etmeli" kutuları hariç. En fazla 8.\n' +
  '- İddiayı tarafsız yaz ("X oldu" biçiminde), gönderideki duygu ve yorumları alma. Metni olduğu gibi oku, uydurma.';

export function gonderileriAyikla(metin: string): Gonderi[] {
  const s = String(metin ?? '').replace(/```(?:json)?/gi, '');
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a < 0 || b <= a) return [];
  let arr: unknown;
  try { arr = JSON.parse(s.slice(a, b + 1)); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const out: Gonderi[] = [];
  for (const it of arr.slice(0, 8)) {
    if (!it || typeof it !== 'object') continue;
    const k = (it as any).kutu;
    if (!Array.isArray(k) || k.length !== 4 || !k.every(v => typeof v === 'number' && v >= 0 && v <= 1000)) continue;
    const kutu = k.map((v: number) => v / 1000) as Kutu;
    if (kutu[2] - kutu[0] < 0.02 || kutu[3] - kutu[1] < 0.05) continue;
    const yazi = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    const iddia = yazi((it as any).iddia, 240);
    out.push({ id: `g${out.length + 1}`, yazar: yazi((it as any).yazar, 80), metin: yazi((it as any).metin, 300), iddia: iddia && iddia.toLowerCase() !== 'null' ? iddia : null, kutu });
  }
  return out;
}

// ---------------------------------------------------------------- 2) Kanıt ve hüküm

/** Arama sorgusu: iddianın ilk anlamlı kelimeleri (bağlaçsız), en fazla 8 */
export function aramaSorgusu(iddia: string): string {
  const atla = new Set(['ve', 'ile', 'bir', 'bu', 'şu', 'da', 'de', 'ki', 'mi', 'mı', 'için', 'olarak', 'gibi', 'çok', 'daha', 'en', 'olan', 'oldu', 'olduğu']);
  return iddia.replace(/[“”"'’.,;:!?()]/g, ' ').split(/\s+/).filter(w => w && !atla.has(w.toLocaleLowerCase('tr'))).slice(0, 8).join(' ');
}

export async function kanitTopla(iddia: string): Promise<Kanit[]> {
  const q = aramaSorgusu(iddia);
  const [d1, d2, h] = await Promise.all([ekranDeps.dogrulamaAra(q), ekranDeps.sonDogrulamalar(iddia), ekranDeps.haberler(q)]);
  const goruldu = new Set<string>();
  const out: Kanit[] = [];
  for (const k of [...d1, ...d2, ...h]) {
    if (goruldu.has(k.url)) continue;
    goruldu.add(k.url);
    out.push({ ...k, id: `k${out.length + 1}` });
  }
  return out.slice(0, 14);
}

export const hukumIstemi = (iddia: string, kanitlar: Kanit[]) =>
  'Bir sosyal medya iddiasını yalnızca aşağıdaki kanıt başlıklarına bakarak değerlendir. Kendi bilgini kullanma; ' +
  'kanıt yoksa "kanit-yok" de. Yalnızca JSON döndür:\n' +
  '{"hukum": "dogru|yanlis|yaniltici|kanit-yok", "kullanilan": ["k1", ...], "ozet": "en fazla 2 kısa cümle, tarafsız, yorumsuz"}\n' +
  '- yanlis/yaniltici: yalnızca bir doğrulama kuruluşunun (tür: dogrulama) başlığı bu iddiayı açıkça yalanlıyor ya da bağlamından koparıldığını söylüyorsa.\n' +
  '- dogru: kanıt başlıkları iddiayı açıkça destekliyorsa.\n' +
  '- "kullanilan": hükmü dayandırdığın kanıtların kimlikleri. Konusu farklı kanıtları kullanma.\n' +
  `\nİDDİA: ${iddia}\n\nKANITLAR:\n` +
  kanitlar.map(k => `${k.id} · tür: ${k.tur} · ${k.ad} · ${k.tarih} · ${k.baslik}`).join('\n');

/** Modelin önerisini kurallarla süzer: dayanaksız "yanlış" ya da "doğru" damgası vurulmaz */
export function hukumSuz(ham: any, kanitlar: Kanit[]): { hukum: Hukum; ozet: string; kaynaklar: Kanit[] } {
  const oneri: Hukum = ['dogru', 'yanlis', 'yaniltici', 'kanit-yok'].includes(ham?.hukum) ? ham.hukum : 'kanit-yok';
  const kullanilan = (Array.isArray(ham?.kullanilan) ? ham.kullanilan : []).map(String);
  const kaynaklar = kanitlar.filter(k => kullanilan.includes(k.id)).slice(0, 3);
  const dogrulama = kaynaklar.some(k => k.tur === 'dogrulama');
  const farkliHaber = new Set(kaynaklar.filter(k => k.tur === 'haber').map(k => k.ad.toLocaleLowerCase('tr'))).size;
  const ozet = typeof ham?.ozet === 'string' ? ham.ozet.trim().slice(0, 260) : '';
  if ((oneri === 'yanlis' || oneri === 'yaniltici') && dogrulama) return { hukum: oneri, ozet, kaynaklar };
  if (oneri === 'dogru' && (dogrulama || farkliHaber >= 2)) return { hukum: 'dogru', ozet, kaynaklar };
  return { hukum: 'kanit-yok', ozet: oneri === 'kanit-yok' ? ozet : 'Bu iddiayı doğrulayan ya da yalanlayan yeterli kaynak bulunamadı.', kaynaklar: oneri === 'kanit-yok' ? kaynaklar : [] };
}

const jsonAl = (s: string) => { const a = s.indexOf('{'), b = s.lastIndexOf('}'); try { return a >= 0 && b > a ? JSON.parse(s.slice(a, b + 1)) : null; } catch { return null; } };

export async function iddiaDegerlendir(g: Gonderi): Promise<Sonuc> {
  if (!g.iddia) return { gonderi: g, hukum: 'iddia-yok', ozet: '', kaynaklar: [] };
  const kanitlar = await kanitTopla(g.iddia);
  if (!kanitlar.length) return { gonderi: g, hukum: 'kanit-yok', ozet: 'Bu konuda haber ya da doğrulama yazısı bulunamadı.', kaynaklar: [] };
  const ham = jsonAl(await ekranDeps.chat(hukumIstemi(g.iddia, kanitlar)).catch(() => ''));
  return { gonderi: g, ...hukumSuz(ham, kanitlar) };
}

// ---------------------------------------------------------------- 3) Etiketler ve özet

const ETIKET: Record<Exclude<Hukum, 'iddia-yok'>, string> = { dogru: '✓ KAYNAKLAR DOĞRULUYOR', yanlis: '✗ YANLIŞ', yaniltici: '⚠ YANILTICI', 'kanit-yok': '? KANIT BULUNAMADI' };
export function etiketler(sonuclar: Sonuc[]) {
  return sonuclar.filter(s => s.hukum !== 'iddia-yok').map(s => ({
    x: s.gonderi.kutu[1], y: s.gonderi.kutu[0], w: s.gonderi.kutu[3] - s.gonderi.kutu[1], h: s.gonderi.kutu[2] - s.gonderi.kutu[0],
    tur: s.hukum, baslik: ETIKET[s.hukum as Exclude<Hukum, 'iddia-yok'>],
    alt: s.kaynaklar.length ? s.kaynaklar.map(k => k.ad).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2).join(' · ') : '',
  }));
}

/** Jarvis'in söyleyeceği kısa özet */
export function sesliOzet(sonuclar: Sonuc[]): string {
  const say = (h: Hukum) => sonuclar.filter(s => s.hukum === h).length;
  const iddiali = sonuclar.filter(s => s.hukum !== 'iddia-yok').length;
  if (!sonuclar.length) return 'Ekranda incelenecek bir gönderi bulamadım efendim.';
  if (!iddiali) return `${sonuclar.length} gönderiye baktım efendim; doğrulanacak bir haber iddiası yok, hepsi görüş ya da kişisel paylaşım.`;
  const parca: string[] = [];
  if (say('yanlis')) parca.push(`${say('yanlis')} tanesi yanlış`);
  if (say('yaniltici')) parca.push(`${say('yaniltici')} tanesi yanıltıcı`);
  if (say('dogru')) parca.push(`${say('dogru')} tanesini kaynaklar doğruluyor`);
  if (say('kanit-yok')) parca.push(`${say('kanit-yok')} tanesi için kanıt bulamadım`);
  const ilk = sonuclar.find(s => s.hukum === 'yanlis' || s.hukum === 'yaniltici');
  const kaynak = ilk?.kaynaklar.find(k => k.tur === 'dogrulama');
  return `${iddiali} haber iddiasına baktım efendim: ${parca.join(', ')}.` + (ilk && kaynak ? ` ${kaynak.ad} bu iddiayı yalanlamış: ${ilk.gonderi.iddia}` : '');
}

// ---------------------------------------------------------------- Akış

export interface DogrulamaCevabi { sonuclar: Sonuc[]; ozet: string; ms: number }

/** Ekranı yakala → gönderiler → (paralel) hüküm → etiketler. bildir: ilerleme (Jarvis arayüzüne) */
export async function ekraniDogrula(o: { ekran?: 'ana' | 'fare' }, bildir: (durum: string) => void = () => {}): Promise<DogrulamaCevabi> {
  const t0 = Date.now();
  bildir('yakalaniyor');
  const y = await ekranDeps.yardimci('/yakala', { ekran: o.ekran ?? 'fare' });
  const ekranId = y.ekran?.id;
  const durum = (metin: string, e: object[] = []) => ekranDeps.yardimci('/etiketler', { ekranId, etiketler: e, durum: metin }).catch(() => {});
  await durum('JARVIS · EKRAN OKUNUYOR…');
  bildir('okunuyor');
  const gonderiler = gonderileriAyikla(await ekranDeps.vision(y.jpeg, GONDERI_ISTEMI));
  console.log(`[ekran] ${gonderiler.length} gönderi · ${gonderiler.filter(g => g.iddia).length} iddia · ${Date.now() - t0} ms`);
  const bekleyen = gonderiler.filter(g => g.iddia).map(g => ({ x: g.kutu[1], y: g.kutu[0], w: g.kutu[3] - g.kutu[1], h: g.kutu[2] - g.kutu[0], tur: 'bekliyor', baslik: '… KONTROL EDİLİYOR', alt: '' }));
  await durum(`JARVIS · ${bekleyen.length} İDDİA KONTROL EDİLİYOR`, bekleyen);
  bildir('kontrol');
  const sonuclar = await Promise.all(gonderiler.map(g => iddiaDegerlendir(g).catch(() => ({ gonderi: g, hukum: 'kanit-yok' as Hukum, ozet: 'Kontrol sırasında hata oluştu.', kaynaklar: [] }))));
  await ekranDeps.yardimci('/etiketler', { ekranId, etiketler: etiketler(sonuclar) }).catch(() => {});
  const ozet = sesliOzet(sonuclar);
  console.log(`[ekran] bitti · ${sonuclar.map(s => s.hukum).join(', ')} · ${Date.now() - t0} ms`);
  bildir('bitti');
  return { sonuclar, ozet, ms: Date.now() - t0 };
}
