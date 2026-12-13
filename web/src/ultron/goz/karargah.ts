// Ultron Karargâhı · arayüzün saf mantığı (DOM yok, test edilebilir): lensler, sayaçlar, olay akışı, dikey odak kuralı,
// dosya kartları, analist komutları, sayı doğrulama ve kaynak listesi. Ekrandaki her sayı bir katmanın özetinden gelir;
// karşılığı olmayan (bağlı olmayan) katman için sayı uydurulmaz, "BAĞLI DEĞİL" yazılır.
import type { GozVeri, KatmanAd, UcakHedefi } from '../api';
import type { Filtre, GorselKatman } from './kure';

// ---------------------------------------------------------------- Lensler

export type Lens = 'dunya' | 'hava' | 'deniz' | 'afet' | 'kamera';
/** bakis: null = serbest dönüş (bütün dünya); zoom: kürede 1 + 3/zoom kamera uzaklığı */
export interface LensTanim { id: Lens; ad: string; katmanlar: string[]; bakis: { lat: number; lon: number; zoom: number } | null }
export const LENSLER: LensTanim[] = [
  { id: 'dunya', ad: 'DÜNYA', katmanlar: ['deprem', 'ucus', 'askeri', 'yangin', 'uydu', 'haber', 'siber', 'hava', 'kamera'], bakis: null },
  { id: 'hava', ad: 'HAVA', katmanlar: ['ucus', 'askeri', 'uydu'], bakis: { lat: 44, lon: 24, zoom: 1.5 } },
  { id: 'deniz', ad: 'DENİZ', katmanlar: ['gemi', 'askeri'], bakis: { lat: 42.5, lon: 33, zoom: 2.3 } },
  { id: 'afet', ad: 'AFET', katmanlar: ['deprem', 'yangin', 'hava'], bakis: { lat: 30, lon: 35, zoom: 1.15 } },
  { id: 'kamera', ad: 'KAMERALAR', katmanlar: ['kamera', 'deprem', 'yangin'], bakis: { lat: 39.5, lon: 33, zoom: 1.6 } },
];
// Kürenin çizebildiği katmanlar (kure.ts GORSEL_KATMANLAR ile aynı; burada three.js yüklenmesin diye ayrı)
const GORSEL = new Set<string>(['deprem', 'ucus', 'askeri', 'yangin', 'uydu', 'haber', 'siber', 'hava', 'kamera'] satisfies GorselKatman[]);
/** Lens → açılacak görsel katmanlar; projede karşılığı olmayan (ör. gemi) katmanlar `eksik`te döner */
export function lensKatmanlari(l: Lens): { acik: GorselKatman[]; eksik: string[] } {
  const t = LENSLER.find(x => x.id === l)!;
  return { acik: t.katmanlar.filter(k => GORSEL.has(k)) as GorselKatman[], eksik: t.katmanlar.filter(k => !GORSEL.has(k)) };
}

// ---------------------------------------------------------------- Sayaçlar

/** Üst şerit sayaçları. veri/anahtar null: projede bu veri katmanı yok (sayı gösterilmez). */
export interface Sayac { id: string; ad: string; veri: KatmanAd | null; anahtar: string | null }
export const SAYACLAR: Sayac[] = [
  { id: 'ucak', ad: 'UÇAK', veri: 'ucus', anahtar: 'flights_now' },
  { id: 'gemi', ad: 'GEMİ', veri: null, anahtar: null },
  { id: 'uydu', ad: 'UYDU', veri: 'uydu', anahtar: 'uydu_sayisi' },
  { id: 'deprem', ad: 'DEPREM 24S', veri: 'deprem_dunya', anahtar: 'quakes_24h' },
  { id: 'yangin', ad: 'YANGIN', veri: 'yangin', anahtar: 'fires_24h' },
  { id: 'kamera', ad: 'KAMERA', veri: 'kamera', anahtar: 'kamera_sayisi' },
];
export type SayacDurum = 'ok' | 'eski' | 'yok' | 'bagli-degil' | 'yukleniyor';
export interface SayacDegeri { deger: number | null; kaynak: string | null; zaman: string | null; durum: SayacDurum }
/** Sayacın değeri: yalnızca katman özetindeki sayı. Kaynağı ve zamanı olmayan değer gösterilmez. */
export function sayacDegeri(s: Sayac, v: GozVeri | null): SayacDegeri {
  if (!s.veri || !s.anahtar) return { deger: null, kaynak: null, zaman: null, durum: 'bagli-degil' };
  const k = v?.katmanlar[s.veri];
  if (!k) return { deger: null, kaynak: null, zaman: null, durum: 'yukleniyor' };
  if (k.durum === 'yok') return { deger: null, kaynak: k.kaynak, zaman: null, durum: 'yok' };
  const d = k.summary[s.anahtar];
  if (typeof d !== 'number' || !k.updatedAt) return { deger: null, kaynak: k.kaynak, zaman: k.updatedAt, durum: 'yok' };
  return { deger: d, kaynak: k.kaynak, zaman: k.updatedAt, durum: k.durum };
}
/** Dikey modda en fazla 4 büyük sayaç: lense göre öncelik, bağlı olmayanlar atlanır */
export function dikeySayaclar(l: Lens): Sayac[] {
  const sira: Record<Lens, string[]> = {
    dunya: ['ucak', 'uydu', 'deprem', 'yangin'], hava: ['ucak', 'uydu', 'deprem', 'yangin'], deniz: ['gemi', 'ucak', 'deprem', 'uydu'],
    afet: ['deprem', 'yangin', 'ucak', 'uydu'], kamera: ['kamera', 'deprem', 'yangin', 'ucak'],
  };
  return sira[l].map(id => SAYACLAR.find(s => s.id === id)!).filter(s => s.veri).slice(0, 4);
}

// ---------------------------------------------------------------- Olay akışı

export interface Olay { id: string; t: number; tur: 'Deprem' | 'Son dakika'; metin: string; kaynak: string; lat: number | null; lon: number | null; deprem?: DepremKaydi }
export interface DepremKaydi { id: string; lat: number; lon: number; mag: number; yer: string; t: number; derinlik: number; tr?: boolean }
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
};
export const ondalik = (x: number) => x.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/**
 * Saatli olay akışı (en yeni üstte): son 24 saatin M ≥ 4,5 depremleri (dünya) ve M ≥ 3 depremleri (Türkiye),
 * son dakika manşetleri. Aynı deprem iki kaynakta varsa (90 sn ve 60 km içinde) Türkiye kaynağı kalır.
 */
export function olayAkisi(v: GozVeri | null, simdi: number, en = 8): Olay[] {
  if (!v) return [];
  const k = v.katmanlar, out: Olay[] = [];
  const tr = (k.deprem_tr?.durum !== 'yok' ? (k.deprem_tr?.items ?? []) : []) as DepremKaydi[];
  const dn = (k.deprem_dunya?.durum !== 'yok' ? (k.deprem_dunya?.items ?? []) : []) as DepremKaydi[];
  for (const d of tr) if (d.mag >= 3 && simdi - d.t <= 86_400_000) out.push({ id: 'd-' + d.id, t: d.t, tur: 'Deprem', metin: `M ${ondalik(d.mag)} · ${d.yer}`, kaynak: k.deprem_tr!.kaynak, lat: d.lat, lon: d.lon, deprem: { ...d, tr: true } });
  for (const d of dn) {
    if (d.mag < 4.5 || simdi - d.t > 86_400_000) continue;
    if (tr.some(x => Math.abs(x.t - d.t) < 90_000 && km(x, d) < 60)) continue;
    out.push({ id: 'd-' + d.id, t: d.t, tur: 'Deprem', metin: `M ${ondalik(d.mag)} · ${d.yer}`, kaynak: k.deprem_dunya!.kaynak, lat: d.lat, lon: d.lon, deprem: d });
  }
  const hb = (k.haber?.durum !== 'yok' ? (k.haber?.items ?? []) : []) as { baslik: string; kaynak: string; zaman: string; yer: string | null; lat: number | null; lon: number | null; sonDakika: boolean }[];
  for (const h of hb) {
    const t = Date.parse(h.zaman);
    if (!h.sonDakika || !Number.isFinite(t)) continue;
    out.push({ id: 'h-' + t + h.baslik.slice(0, 24), t, tur: 'Son dakika', metin: h.baslik, kaynak: h.kaynak, lat: h.lat, lon: h.lon });
  }
  return out.sort((a, b) => b.t - a.t).slice(0, en);
}
/** Alt bant: son manşetler (kaynaklı), en yeni önce */
export function bantBasliklari(v: GozVeri | null, en = 14): { metin: string; kaynak: string }[] {
  const hb = (v?.katmanlar.haber?.durum !== 'yok' ? (v?.katmanlar.haber?.items ?? []) : []) as { baslik: string; kaynak: string; zaman: string }[];
  return [...hb].sort((a, b) => Date.parse(b.zaman) - Date.parse(a.zaman)).slice(0, en).map(h => ({ metin: h.baslik, kaynak: h.kaynak }));
}

// ---------------------------------------------------------------- Dikey mod: tek odak

export type DikeyOdak = 'alarm' | 'dosya' | 'gecis' | 'ajan' | 'olaylar';
/** Dikeyde altta aynı anda yalnızca bir şey: alarm > dosya kartı > geçiş kartı > ajan kartı > son 3 olay */
export function dikeyOdak(d: { alarm: boolean; dosya: boolean; gecis: boolean; ajan: boolean }): DikeyOdak {
  return d.alarm ? 'alarm' : d.dosya ? 'dosya' : d.gecis ? 'gecis' : d.ajan ? 'ajan' : 'olaylar';
}

// ---------------------------------------------------------------- Dosya kartları

export interface Dosya { id: string; tur: 'ucak' | 'deprem' | 'yangin' | 'uydu'; sinif: string; vurgu: 'kizil' | 'soluk'; baslik: string; alanlar: [string, string][]; kaynak: string; zaman: number }
const saatSn = (t: number) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const koordinat = (lat: number, lon: number) => `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'K' : 'G'} · ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'D' : 'B'}`;
/** Kaynağı ya da zamanı olmayan kart gösterilmez; boş alanlar atılır */
export function dosyaGecerli(d: Dosya | null): d is Dosya {
  return !!d && !!d.kaynak.trim() && Number.isFinite(d.zaman) && d.zaman > 0;
}
export function dosyaAlanlari(d: Dosya): [string, string][] { return d.alanlar.filter(([, v]) => v != null && String(v).trim() !== '' && v !== '—'); }

export function ucakDosyasi(h: UcakHedefi): Dosya {
  const k = h.kart, r = k.rota;
  const alanlar: [string, string][] = k.satirlar.filter(([e]) => !(r && e === 'ROTA'));
  if (r) alanlar.splice(1, 0, ['KALKIŞ', `${r.kalkis.sehir} · ${r.kalkis.icao}`], ['VARIŞ', `${r.varis.sehir} · ${r.varis.icao}`]);
  return {
    id: 'u-' + h.hex, tur: 'ucak', sinif: k.sinif, vurgu: k.sinif === 'SİVİL' ? 'soluk' : 'kizil',
    baslik: `${k.baslik}${r ? ` · ${r.kalkis.sehir.toLocaleUpperCase('tr')} → ${r.varis.sehir.toLocaleUpperCase('tr')}` : ''}`,
    alanlar, kaynak: (h.kaynak?.length ? h.kaynak : ['adsb.lol']).join(' · '), zaman: h.t,
  };
}
export function depremDosyasi(d: DepremKaydi, kaynak: string, simdi: number, ev: { lat: number; lon: number } | null): Dosya {
  const dk = Math.max(0, Math.round((simdi - d.t) / 60_000));
  return {
    id: 'd-' + d.id, tur: 'deprem', sinif: 'DEPREM', vurgu: 'kizil', baslik: `M ${ondalik(d.mag)} · ${d.yer.toLocaleUpperCase('tr')}`,
    alanlar: [
      ['BÜYÜKLÜK', ondalik(d.mag)], ['DERİNLİK', `${ondalik(d.derinlik)} km`], ['ZAMAN', `${saatSn(d.t)} · ${dk < 60 ? `${dk} dk önce` : `${Math.round(dk / 60)} sa önce`}`],
      ['KONUM', koordinat(d.lat, d.lon)], ...(ev ? [['UZAKLIK', `${Math.round(km(ev, d)).toLocaleString('tr-TR')} km`] as [string, string]] : []),
    ],
    kaynak, zaman: d.t,
  };
}
export function yanginDosyasi(f: { lat: number; lon: number; frp: number }, guncelleme: string | null, ev: { lat: number; lon: number } | null): Dosya {
  return {
    id: `y-${f.lat.toFixed(3)},${f.lon.toFixed(3)}`, tur: 'yangin', sinif: 'YANGIN', vurgu: 'kizil', baslik: 'AKTİF YANGIN NOKTASI',
    alanlar: [
      ['KONUM', koordinat(f.lat, f.lon)], ['IŞINIM GÜCÜ', f.frp > 0 ? `${ondalik(f.frp)} MW` : ''], ['TESPİT', 'son 24 saat · VIIRS uydusu'],
      ...(ev ? [['UZAKLIK', `${Math.round(km(ev, f)).toLocaleString('tr-TR')} km`] as [string, string]] : []),
    ],
    kaynak: 'NASA FIRMS', zaman: guncelleme ? Date.parse(guncelleme) : NaN,
  };
}
export function uyduDosyasi(ad: string, t: { lat: number; lon: number; km?: number; hiz?: number }, an: number, ev: { lat: number; lon: number } | null): Dosya {
  const iss = ad.startsWith('ISS');
  return {
    id: 's-' + ad, tur: 'uydu', sinif: iss ? 'YÖRÜNGE · İNSANLI' : 'YÖRÜNGE', vurgu: 'soluk', baslik: iss ? 'ULUSLARARASI UZAY İSTASYONU' : ad.toLocaleUpperCase('tr'),
    alanlar: [
      ['İRTİFA', t.km != null ? `${Math.round(t.km).toLocaleString('tr-TR')} km` : ''], ['HIZ', t.hiz != null ? `${(Math.round(t.hiz / 10) * 10).toLocaleString('tr-TR')} km/sa` : ''],
      ['KONUM', koordinat(t.lat, t.lon)], ...(ev ? [['UZAKLIK', `${Math.round(km(ev, t)).toLocaleString('tr-TR')} km`] as [string, string]] : []),
    ],
    kaynak: 'CelesTrak TLE · SGP4', zaman: an,
  };
}

// ---------------------------------------------------------------- Sayı doğrulama (Ultron'un cümleleri)

/** Metindeki sayılar ("15.769" binlik, "5,1" ondalık, "07:04" iki ayrı sayı) */
export function sayilar(metin: string): number[] {
  return [...metin.matchAll(/\d+(?:[.,]\d+)*/g)].map(m => (/^\d{1,3}(\.\d{3})+$/.test(m[0]) ? Number(m[0].replace(/\./g, '')) : Number(m[0].replace(',', '.'))));
}
/** Cümledeki her sayı izinli değerlerden mi (ekrandaki veriden)? */
export function sayilarVeride(metin: string, izinli: (number | null | undefined)[]): boolean {
  const s = new Set<number>([24]); // "son 24 saat" gibi sabit ifade
  for (const v of izinli) if (typeof v === 'number' && Number.isFinite(v)) { s.add(v); s.add(Math.round(v)); s.add(Math.round(v * 10) / 10); }
  return sayilar(metin).every(x => s.has(x));
}
/** Doğrulanamayan sayı içeren cümleleri atar; hiçbir şey kalmazsa yedek cümle */
export function guvenliCumle(metin: string, izinli: (number | null | undefined)[], yedek: string): string {
  const parca = metin.split(/(?<=[.!?])\s+/).filter(c => sayilarVeride(c, izinli));
  return parca.length ? parca.join(' ') : yedek;
}

// ---------------------------------------------------------------- Analist komutları (arayüz; mevcut sunucu komutlarına dokunmaz)

export interface Yer { ad: string; anahtar: string[]; lat: number; lon: number; zoom: number }
export const YERLER: Yer[] = [
  { ad: 'İstanbul Boğazı', anahtar: ['istanbul boğazı', 'boğaziçi', 'boğaz'], lat: 41.12, lon: 29.07, zoom: 4.5 },
  { ad: 'Çanakkale Boğazı', anahtar: ['çanakkale boğazı'], lat: 40.2, lon: 26.4, zoom: 6 },
  { ad: 'Marmara', anahtar: ['marmara'], lat: 40.7, lon: 28.2, zoom: 4.5 },
  { ad: 'Karadeniz', anahtar: ['karadeniz'], lat: 43.2, lon: 34, zoom: 2.4 },
  { ad: 'Ege', anahtar: ['ege'], lat: 38.6, lon: 25.3, zoom: 3.2 },
  { ad: 'Akdeniz', anahtar: ['akdeniz'], lat: 35, lon: 18, zoom: 1.7 },
  { ad: 'Türkiye', anahtar: ['türkiye', 'anadolu'], lat: 39, lon: 35, zoom: 2 },
  { ad: 'Avrupa', anahtar: ['avrupa'], lat: 50, lon: 12, zoom: 1.4 },
  { ad: 'Orta Doğu', anahtar: ['orta doğu', 'ortadoğu'], lat: 30, lon: 42, zoom: 1.6 },
  { ad: 'Kafkasya', anahtar: ['kafkasya', 'kafkaslar'], lat: 42, lon: 44, zoom: 2.6 },
];
export type AnalistKomutu =
  | { tip: 'lens'; lens: Lens }
  | { tip: 'don'; yer: Yer | null; ad: string; dal?: boolean }
  | { tip: 'goruntu'; acik: boolean }
  | { tip: 'duvar'; acik: boolean }
  | { tip: 'kokpit'; acik: boolean }
  | { tip: 'sinyal' }
  | { tip: 'muzik'; acik: boolean }
  | { tip: 'dunya' }
  | { tip: 'depremler24' }
  | { tip: 'filtre'; mod: Filtre }
  | { tip: 'kamera' }
  | { tip: 'ajan'; gorev: string }
  /** Ekrandaki son olayı (deprem) ajanlara araştırt: görev olayın bilgileriyle kurulur */
  | { tip: 'arastir' }
  | { tip: 'palet' }
  | { tip: 'kaynaklar' }
  | { tip: 'dikey'; acik: boolean };
const sade = (s: string) => s.toLocaleLowerCase('tr').replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}' :]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^ultron\s+/, '')
  // Türkçe küçültmede büyük "I" → "ı" olur: "Istanbul" yazımı / ses tanıması "ıstanbul" vermesin
  .replace(/(^| )ıstanbul/g, '$1istanbul').replace(/(^| )ızmir/g, '$1izmir');
const LENS_AD: [RegExp, Lens][] = [[/^d[üu]nya/, 'dunya'], [/^hava/, 'hava'], [/^deniz/, 'deniz'], [/^afet/, 'afet'], [/^kamera/, 'kamera']];
/** Arayüzün kendi komutları. Eşleşmezse null: söz sunucuya (mevcut Ultron komutlarına) gider. */
export function analistKomutu(metin: string): AnalistKomutu | null {
  const ham = metin.trim();
  const t = sade(metin);
  const ajan = ham.match(/ajan[ıi]?\s+(?:sahaya\s+)?g[öo]nder\s*[:,-]?\s*(.+)$/i) ?? ham.match(/ajan\s+sahaya\s*[:,-]\s*(.+)$/i);
  if (ajan && ajan[1].trim().length > 2) return { tip: 'ajan', gorev: ajan[1].trim() };
  if (/\b(bu|o|son) (deprem|olay)\S*.{0,30}ara[şs]t[ıi]r|her [şs]eyi ara[şs]t[ıi]r|ajanlar[ıi]m[ıi]? ((sahaya|b[öo]lgeye) )?g[öo]nder|ajan[ıi] sahaya g[öo]nder$/.test(t)) return { tip: 'arastir' };
  if (/komut paleti/.test(t)) return { tip: 'palet' };
  if (/^kaynaklar|kaynaklar[ıi] g[öo]ster|veri kaynaklar/.test(t)) return { tip: 'kaynaklar' };
  if (/dikey (mod|g[öo]r[üu]n[üu]m)/.test(t)) return { tip: 'dikey', acik: true };
  if (/yatay (mod|g[öo]r[üu]n[üu]m)/.test(t)) return { tip: 'dikey', acik: false };
  if (/\bcrt\b|c r t|t[üu]pl[üu] ekran|eski ekran/.test(t)) return { tip: 'filtre', mod: 'crt' };
  if (/kamera duvar|g[öo]zlerini a[çc]|g[öo]z a[ğg][ıi]n[ıi]? a[çc]|(b[üu]t[üu]n|t[üu]m) kameralar[ıi]? (a[çc]|tara|g[öo]ster)|kameralar[ıi] tara/.test(t)) return { tip: 'duvar', acik: true };
  if (/(duvar[ıi]|kameralar[ıi]|g[öo]zleri) kapat/.test(t)) return { tip: 'duvar', acik: false };
  if (/kokpit|pilot g[öo]z|u[çc]a[ğg][ıi]n g[öo]z[üu]nden/.test(t)) return { tip: 'kokpit', acik: !/kapat|[çc][ıi]k/.test(t) };
  if (/uydu g[öo]r[üu]nt[üu]s[üu]n[üu]? (a[çc]|kapat)|hologram (g[öo]r[üu]n[üu]m|modu)|ger[çc]ek g[öo]r[üu]nt[üu]/.test(t)) return { tip: 'goruntu', acik: !/kapat|hologram/.test(t) };
  if (/(m[üu]zi[ğk]i|arka ?plan m[üu]zi[ğk]i(ni)?)\s*(kapat|durdur|kes|sustur)/.test(t)) return { tip: 'muzik', acik: false };
  if (/(m[üu]zi[ğk]i)\s*(a[çc]|ba[şs]lat)|m[üu]zik a[çc]/.test(t)) return { tip: 'muzik', acik: true };
  if (/sinyal (tara|ara|yakala)|askeri? ?u[çc]aklar[ıi] tara|asker[iîı] u[çc]aklar[ıi] tara|ke[şs]if u[çc]a[ğg][ıi] (var m[ıi]|ara|tara)|asker[iîı]? u[çc](u[şs]u?|a[ğg][ıi]|a[kğ]) (bul|ara|yakala)/.test(t)) return { tip: 'sinyal' };
  if (/en yak[ıi]n kamera|kameray[ıi] a[çc]/.test(t)) return { tip: 'kamera' };
  if (/son (24|yirmi ?d[öo]rt) saat.*deprem|deprem.*son (24|yirmi ?d[öo]rt) saat/.test(t)) return { tip: 'depremler24' };
  const lens = t.match(/^(?:lens\s+)?(\S+)\s+lens(?:i|ine|ini)?\b|^lens(?:i)?\s+(\S+)/);
  if (lens) { const w = lens[1] ?? lens[2]; const l = LENS_AD.find(([r]) => r.test(w)); if (l) return { tip: 'lens', lens: l[1] }; }
  const don = t.match(/^(.+?)\s+(d[öo]n|odaklan|yakla[şs]|git|[çc]evir|in|dal|al[çc]al)(\s|$)/);
  if (don) {
    const dal = /^(in|dal|al[çc]al|yakla)/.test(don[2]);
    const hedef = don[1].replace(/^(k[üu]reyi|haritay[ıi]|kameray[ıi])\s+/, '').trim();
    if (/^d[üu]nya/.test(hedef)) return { tip: 'dunya' };
    const yer = YERLER.find(y => y.anahtar.some(a => hedef === a || hedef.startsWith(a + "'") || hedef.startsWith(a)));
    if (yer) return { tip: 'don', yer, ad: yer.ad, dal };
    const ad = hedef.includes("'") ? hedef.split("'")[0] : hedef.replace(/(y[ae]|n[ae]|[ae])$/, '');
    if (ad.length >= 3 && !/\s/.test(ad)) return { tip: 'don', yer: null, ad, dal };
  }
  return null;
}

// ---------------------------------------------------------------- Kaynaklar ve atıflar

export const KAYNAKLAR: { katman: string; kaynak: string; lisans: string; url: string }[] = [
  { katman: 'Depremler · dünya', kaynak: 'USGS Earthquake Hazards Program', lisans: 'Kamu malı (ABD federal verisi)', url: 'https://earthquake.usgs.gov' },
  { katman: 'Depremler · Türkiye', kaynak: 'AFAD / Kandilli Rasathanesi', lisans: 'Kamuya açık veri; kaynak gösterilerek', url: 'https://deprem.afad.gov.tr' },
  { katman: 'Uçuşlar', kaynak: 'OpenSky Network', lisans: 'Ticari olmayan kullanım; OpenSky kullanım şartları', url: 'https://opensky-network.org' },
  { katman: 'Askerî uçuşlar · hedef konumu', kaynak: 'adsb.lol', lisans: 'ODbL 1.0', url: 'https://adsb.lol' },
  { katman: 'Uçak kimliği · rota', kaynak: 'hexdb.io', lisans: 'Ücretsiz API; kullanım şartlarına tabi', url: 'https://hexdb.io' },
  { katman: 'Havalimanları', kaynak: 'OurAirports', lisans: 'Kamu malı', url: 'https://ourairports.com/data/' },
  { katman: 'Yangınlar', kaynak: 'NASA FIRMS (VIIRS)', lisans: 'NASA açık veri politikası', url: 'https://firms.modaps.eosdis.nasa.gov' },
  { katman: 'Uydular', kaynak: 'CelesTrak TLE · satellite.js (SGP4)', lisans: 'CelesTrak: ücretsiz · satellite.js: MIT', url: 'https://celestrak.org' },
  { katman: 'Hava · yer arama', kaynak: 'Open-Meteo', lisans: 'CC BY 4.0', url: 'https://open-meteo.com' },
  { katman: 'Siber', kaynak: 'USOM · URLhaus · Bekçi', lisans: 'USOM: kamuya açık · URLhaus: CC0', url: 'https://www.usom.gov.tr' },
  { katman: 'Son dakika', kaynak: "Haber modundaki RSS kaynakları", lisans: 'Başlıklar ilgili yayıncılara aittir', url: '' },
  { katman: 'Web kameraları', kaynak: 'Windy Webcams API (webcams provided by windy.com)', lisans: 'Windy kullanım şartları; görüntü kamera sayfasına bağlanır', url: 'https://www.windy.com/webcams' },
  { katman: 'Uydu görüntüsü', kaynak: 'NASA GIBS · Blue Marble (temel küre), Landsat WELD 2000 yıllık mozaik (30 m, yakın plan)', lisans: 'NASA/USGS verisi; kullanım serbest, kaynak belirtilir', url: 'https://earthdata.nasa.gov/gibs' },
  { katman: 'Canlı kamera yayınları', kaynak: 'YouTube Data API v3 · resmî gömme oynatıcı (youtube-nocookie)', lisans: 'YouTube Hizmet Şartları; yayınlar kanal sahiplerine aittir', url: 'https://developers.google.com/youtube/v3' },
  { katman: 'Tarama · uydu görüntüsü', kaynak: 'NASA GIBS (VIIRS NOAA-20, Blue Marble)', lisans: 'NASA açık veri politikası', url: 'https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api' },
  { katman: 'Harita · ayrıntı', kaynak: 'Natural Earth (world-atlas 110m / 50m)', lisans: 'Kamu malı', url: 'https://www.naturalearthdata.com' },
];
export const ATIFLAR: { ad: string; not: string; url: string }[] = [
  { ad: "God's Eye View · bilawalsidhu/gods-eye-view (MIT)", not: 'Canlı katmanlar ve görünüm filtreleri fikri için ilham. Kod Jarvis için sıfırdan yazıldı.', url: 'https://github.com/bilawalsidhu/gods-eye-view' },
  { ad: 'World Monitor · worldmonitor.app (AGPL-3.0)', not: 'Karargâh düzeni fikri için ilham. Hiçbir kod, stil, ikon ya da görsel kullanılmadı.', url: 'https://www.worldmonitor.app/' },
];
