// Ultron'un Gözü · kamera katmanı: Windy Webcams API v3 (herkese açık, kayıtlı web kameraları; ücretsiz anahtar).
// Yalnızca manzara/şehir/yol kameraları; kişi arama ya da takip yok. Resim adresleri kısa ömürlüdür (ücretsiz katmanda
// ~10–15 dk), bu yüzden katman yalnızca konum ve adları saklar; resim ve oynatıcı her açılışta taze istenir.
// Kullanım şartı: her resim Windy'deki kamera sayfasına ya da zaman atlamalı oynatıcıya bağlanır ve köşede
// "Webcams provided by windy.com" atfı gösterilir. Anahtar: api.windy.com/keys → WINDY_WEBCAMS_API_KEY.

type F = typeof fetch;
export const WINDY_KOK = 'https://api.windy.com/webcams/api/v3/webcams';
export const windyAnahtari = () => process.env.WINDY_WEBCAMS_API_KEY?.trim() || '';

/** Katmandaki kamera (resimsiz; resim açılışta taze alınır) */
export interface KameraNokta { id: string; ad: string; lat: number; lon: number; sehir: string | null; ulke: string | null; t: number | null; kaynak?: 'windy' | 'youtube'; canli?: boolean; kanal?: string; konum?: 'video' | 'baslik' }
/** Açılan kamera: taze resim ve oynatıcı adresleriyle */
/** canliOynatici: canlı video (YouTube gömme ya da Windy canlı oynatıcı); oynatici: zaman atlamalı */
export interface KameraAyrinti extends KameraNokta { resim: string | null; kucuk: string | null; oynatici: string | null; canliOynatici: string | null; sayfa: string; km: number | null }

const sayi = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'string' && x.trim() && Number.isFinite(Number(x)) ? Number(x) : null);
const zaman = (x: unknown): number | null => { const t = typeof x === 'number' ? (x < 1e12 ? x * 1000 : x) : typeof x === 'string' ? Date.parse(x) : NaN; return Number.isFinite(t) ? t : null; };
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Windy v3 yanıtındaki tek kamerayı ayrıştır; konumu olmayan ya da etkin olmayan kamera atlanır */
export function kameraAyristir(w: any): KameraAyrinti | null {
  const lat = sayi(w?.location?.latitude), lon = sayi(w?.location?.longitude);
  const id = w?.webcamId ?? w?.id;
  if (lat == null || lon == null || id == null) return null;
  if (w?.status && String(w.status).toLowerCase() !== 'active') return null;
  const im = w?.images?.current ?? w?.images?.daylight ?? {};
  const p = w?.player ?? {};
  const oyn = (typeof p.day === 'string' && p.day) || (typeof p.day?.embed === 'string' && p.day.embed) || null;
  // Ücretsiz katmandaki "live" oynatıcı videoyu oynatmaz, yalnızca yayın sayfasına bağlanır (yeni sekme açar).
  // Yayın sayfası ise kamera sahibinin canlı oynatıcısını içerir ve gömülebilir; canlı video için o kullanılır.
  const canliOyn = (typeof p.live === 'string' && p.live) || (typeof p.live?.embed === 'string' && p.live.embed) ? `https://webcams.windy.com/webcams/stream/${encodeURIComponent(String(w.webcamId))}` : null;
  return {
    id: String(id), ad: String(w?.title ?? 'Kamera').trim(), lat, lon,
    sehir: w?.location?.city ?? null, ulke: w?.location?.country ?? null, t: zaman(w?.lastUpdatedOn ?? w?.lastUpdatedAt),
    resim: typeof im.preview === 'string' ? im.preview : typeof im.thumbnail === 'string' ? im.thumbnail : null,
    kucuk: typeof im.thumbnail === 'string' ? im.thumbnail : null,
    oynatici: oyn, canliOynatici: canliOyn, canli: !!canliOyn, kaynak: 'windy',
    sayfa: (typeof w?.urls?.detail === 'string' && w.urls.detail) || `https://www.windy.com/webcams/${encodeURIComponent(String(id))}`,
    km: null,
  };
}
export function kameralarAyristir(j: any): { toplam: number | null; kameralar: KameraAyrinti[] } {
  const l: any[] = Array.isArray(j?.webcams) ? j.webcams : [];
  return { toplam: sayi(j?.total), kameralar: l.map(kameraAyristir).filter((x): x is KameraAyrinti => !!x) };
}

async function windy(f: F, sorgu: Record<string, string | number>): Promise<any> {
  const anahtar = windyAnahtari();
  if (!anahtar) throw new Error('WINDY_WEBCAMS_API_KEY tanımlı değil');
  const q = new URLSearchParams(Object.entries(sorgu).map(([k, v]) => [k, String(v)]));
  const r = await f(`${WINDY_KOK}?${q}`, { headers: { 'x-windy-api-key': anahtar, accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (r.status === 401 || r.status === 403) throw new Error(`Windy anahtarı reddedildi (HTTP ${r.status})`);
  if (!r.ok) throw new Error(`Windy HTTP ${r.status}`);
  return r.json();
}
async function windyTek(f: F, id: string): Promise<any> {
  const anahtar = windyAnahtari();
  if (!anahtar) throw new Error('WINDY_WEBCAMS_API_KEY tanımlı değil');
  const r = await f(`${WINDY_KOK}/${encodeURIComponent(id)}?include=location,images,player,urls`, { headers: { 'x-windy-api-key': anahtar, accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Windy HTTP ${r.status}`);
  return r.json();
}

/** Katman: bir bölgedeki kameraların yeri (sayfa sayfa, en fazla `sayfa`×50). Kutu: kuzey, doğu, güney, batı. */
export async function bolgeKameralari(f: F, kutu: [number, number, number, number], sayfa = 4): Promise<{ toplam: number | null; kameralar: KameraNokta[] }> {
  const out = new Map<string, KameraNokta>();
  let toplam: number | null = null;
  for (let i = 0; i < sayfa; i++) {
    const j = await windy(f, { bbox: kutu.join(','), limit: 50, offset: i * 50, include: 'location,player' });
    const a = kameralarAyristir(j);
    toplam = a.toplam ?? toplam;
    for (const k of a.kameralar) out.set(k.id, { id: k.id, ad: k.ad, lat: k.lat, lon: k.lon, sehir: k.sehir, ulke: k.ulke, t: k.t, kaynak: 'windy', canli: k.canli });
    if (!Array.isArray(j?.webcams) || j.webcams.length < 50) break; // ham sayı: etkin olmayanlar ayıklansa da sonraki sayfa okunur
  }
  return { toplam, kameralar: [...out.values()] };
}

/** Bir noktaya en yakın etkin kamera (yarıçap en fazla 250 km), taze resim ve oynatıcıyla */
export async function enYakinKamera(f: F, lat: number, lon: number, yaricapKm = 250): Promise<KameraAyrinti | null> {
  const j = await windy(f, { nearby: `${lat.toFixed(4)},${lon.toFixed(4)},${Math.min(250, Math.max(1, Math.round(yaricapKm)))}`, limit: 25, include: 'location,images,player,urls' });
  const l = kameralarAyristir(j).kameralar.map(k => ({ ...k, km: Math.round(km({ lat, lon }, k) * 10) / 10 }));
  l.sort((a, b) => a.km! - b.km!);
  return l[0] ?? null;
}
/** Tek kamera (katmandaki noktaya tıklanınca), taze resimle */
export async function kameraGetir(f: F, id: string, yer?: { lat: number; lon: number } | null): Promise<KameraAyrinti | null> {
  const k = kameraAyristir(await windyTek(f, id));
  if (!k) return null;
  return { ...k, km: yer ? Math.round(km(yer, k) * 10) / 10 : null };
}

/** Uzaklık (km), dışarıdan kullanım için */
export const kmArasi = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.round(km(a, b) * 10) / 10;
