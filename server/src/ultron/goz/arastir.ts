// Ultron'un Gözü · "bu depremle ilgili her şeyi araştır": ajan sahaya gider, raporla döner. Hepsi anahtarsız kaynaklar:
//   - artçılar: Ultron'un Türkiye deprem katmanı (AFAD / Kandilli), depremden sonra 60 km içinde
//   - bölgenin geçmişi: USGS FDSN kataloğu (kamu malı), 1900'den beri 150 km içinde M ≥ 5
//   - basın: Google News Türkçe (başlık düzeyinde), depremden sonra yayımlananlar
// Rapor kalıp cümlelerle kurulur (model yazmaz): her sayı koddan gelir, uydurma olmaz.
import type { Deprem } from './katmanlar.js';
import { haversine } from './cografya.js';

export interface ArastirDeprem { yer: string; lat: number; lon: number; mag: number; t: number; derinlik: number }
export interface Tarihi { yil: number; mag: number; yer: string }
export interface Haber { baslik: string; kaynak: string; url: string; saat: string }
export interface Bulgular { artci: { sayi: number; enBuyuk: number | null }; tarihi: { sayi: number | null; enBuyukler: Tarihi[] }; haberler: Haber[] }
export interface Rapor { rapor: string; ozet: string; kaynaklar: { ad: string; url: string }[] }

const ARTCI_KM = 60, TARIH_KM = 150;
const sayi = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
// Kandilli adları ASCII büyük harfle gelir ("BALIKESIR"): Türkçe küçültme "balıkesır" yapardı; o durumda düz küçültülür
const buyukHarf = (s: string) => (/\p{Ll}/u.test(s) ? s.toLocaleLowerCase('tr') : s.toLowerCase()).replace(/(^|[\s(-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('tr'));

/** Aramada kullanılacak yer adı: "SINDIRGI (BALIKESIR)" → "Balıkesir Sındırgı"; parantez yoksa ilk kelime */
export function aramaYeri(yer: string): string {
  const m = yer.match(/^\s*([^()]+?)\s*\(([^)]+)\)/);
  if (m) return buyukHarf(`${m[2].trim()} ${m[1].trim().split(/[\s-]+/)[0]}`);
  return buyukHarf(yer.split(/[,\s]+/).filter(w => w.length > 2)[0] ?? yer);
}

/** Depremden sonra bölgede olan sarsıntılar (aynı deprem hariç) */
export function artcilar(d: ArastirDeprem, liste: Deprem[]): Bulgular['artci'] {
  const aday = liste.filter(x => x.t > d.t + 30_000 && haversine(d.lat, d.lon, x.lat, x.lon) <= ARTCI_KM);
  // Türkiye ve dünya listeleri birlikte gelir: 60 sn ve 20 km içindeki iki kayıt aynı sarsıntıdır
  const a: Deprem[] = [];
  for (const x of aday) if (!a.some(y => Math.abs(y.t - x.t) < 60_000 && haversine(x.lat, x.lon, y.lat, y.lon) < 20)) a.push(x);
  return { sayi: a.length, enBuyuk: a.length ? Math.max(...a.map(x => x.mag)) : null };
}

const USGS = 'https://earthquake.usgs.gov/fdsnws/event/1';
async function tarihi(d: ArastirDeprem): Promise<Bulgular['tarihi']> {
  const q = `latitude=${d.lat.toFixed(3)}&longitude=${d.lon.toFixed(3)}&maxradiuskm=${TARIH_KM}&minmagnitude=5&starttime=1900-01-01`;
  const [say, liste] = await Promise.all([
    fetch(`${USGS}/count?format=geojson&${q}`, { signal: AbortSignal.timeout(9000) }).then(r => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`${USGS}/query?format=geojson&${q}&orderby=magnitude&limit=3`, { signal: AbortSignal.timeout(9000) }).then(r => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const enBuyukler: Tarihi[] = ((liste?.features as any[]) ?? []).map(f => ({ yil: new Date(f.properties.time).getUTCFullYear(), mag: Math.round(f.properties.mag * 10) / 10, yer: String(f.properties.place ?? '') }));
  return { sayi: typeof say?.count === 'number' ? say.count : null, enBuyukler };
}

/** Depremden (yarım saat öncesinden) sonra çıkan haberler; aynı başlık bir kez */
export function haberSec(d: ArastirDeprem, liste: Haber[], n = 4): Haber[] {
  const goruldu = new Set<string>();
  return liste
    .filter(h => { const t = Date.parse(h.saat); return Number.isFinite(t) && t >= d.t - 30 * 60_000; })
    .filter(h => { const k = h.baslik.toLocaleLowerCase('tr').slice(0, 50); if (goruldu.has(k)) return false; goruldu.add(k); return true; })
    .slice(0, n);
}

/** Bulgulardan rapor (kart) ve Ultron'un söyleyeceği kısa özet */
export function raporYaz(d: ArastirDeprem, b: Bulgular, simdi = Date.now()): Rapor {
  const dk = Math.max(0, Math.round((simdi - d.t) / 60_000));
  const sure = dk < 60 ? `${dk} dakika` : `${Math.round(dk / 60)} saat`;
  const satir: string[] = [];
  satir.push(`${d.yer} · M${sayi(d.mag)} · derinlik ${sayi(d.derinlik)} km · ${sure} önce.`);
  satir.push(b.artci.sayi ? `Artçı: ${b.artci.sayi} sarsıntı (${ARTCI_KM} km içinde), en büyüğü M${sayi(b.artci.enBuyuk!)}.` : `Artçı: ${ARTCI_KM} km içinde henüz kayıtlı sarsıntı yok.`);
  if (b.tarihi.sayi != null) {
    const eb = b.tarihi.enBuyukler.map(x => `${x.yil} M${sayi(x.mag)}`).join(', ');
    satir.push(b.tarihi.sayi ? `Bölgenin geçmişi: 1900'den beri ${TARIH_KM} km içinde M5 üstü ${b.tarihi.sayi} deprem${eb ? `; en büyükleri ${eb}` : ''}.` : `Bölgenin geçmişi: 1900'den beri ${TARIH_KM} km içinde M5 üstü deprem kaydı yok.`);
  } else satir.push('Bölgenin geçmişi: USGS kataloğu şu an cevap vermiyor.');
  if (b.haberler.length) satir.push(`Basın: ${b.haberler.map(h => `${h.kaynak}: "${h.baslik}"`).join(' · ')}`);
  else satir.push('Basın: depremden sonra çıkan haber henüz yok.');
  satir.push('Hasar ve can kaybı için resmî açıklama AFAD\'dan izlenmeli; doğrulanmamış iddialar rapora alınmadı.');

  const soz: string[] = ['Ajanlarım döndü.'];
  soz.push(b.artci.sayi ? `Depremden sonra bölgede ${b.artci.sayi} artçı oldu${b.artci.enBuyuk != null ? `, en büyüğü ${sayi(b.artci.enBuyuk)}` : ''}.` : 'Henüz artçı yok.');
  if (b.tarihi.sayi) soz.push(`Bu bölge 1900'den beri ${b.tarihi.sayi} kez beşin üstünde sallandı${b.tarihi.enBuyukler[0] ? `; en büyüğü ${b.tarihi.enBuyukler[0].yil} yılında, ${sayi(b.tarihi.enBuyukler[0].mag)}` : ''}.`);
  soz.push(b.haberler.length ? `Basında ${b.haberler.length} haber var.` : 'Basın henüz yazmadı.');

  const kaynaklar = [
    { ad: 'AFAD', url: 'https://deprem.afad.gov.tr/last-earthquakes' },
    { ad: 'Kandilli Rasathanesi', url: 'http://www.koeri.boun.edu.tr/scripts/lst0.asp' },
    { ad: 'USGS', url: 'https://earthquake.usgs.gov/earthquakes/search/' },
    ...b.haberler.map(h => ({ ad: h.kaynak, url: h.url })),
  ];
  return { rapor: satir.join('\n'), ozet: soz.join(' '), kaynaklar };
}

/** Sahaya git: kaynaklar paralel sorulur; biri çökerse rapor eksik ama dürüst kalır */
export async function depremArastir(d: ArastirDeprem, trDepremler: Deprem[], haberAra: (q: string) => Promise<Haber[]>): Promise<Rapor> {
  const [t, h] = await Promise.all([
    tarihi(d).catch(() => ({ sayi: null, enBuyukler: [] })),
    haberAra(`${aramaYeri(d.yer)} deprem`).catch(() => [] as Haber[]),
  ]);
  return raporYaz(d, { artci: artcilar(d, trDepremler), tarihi: t, haberler: haberSec(d, h) });
}
