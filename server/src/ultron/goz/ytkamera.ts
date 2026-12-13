// Ultron'un Gözü · YouTube canlı kamera yayınları (Türkiye). Resmî YouTube Data API v3 (YOUTUBE_API_KEY) ile aranır,
// yalnızca gömülebilir ve şu an canlı olan yayınlar alınır. TV kanalı, dizi ve film yayınları elenir.
// Konum: yayın kendi konumunu (recordingDetails) veriyorsa o; yoksa başlıktaki yer adı Open-Meteo'da yalnızca Türkiye içinde aranır
// ve "başlıktan tahmini" diye işaretlenir. Bulunamayan yayın küreye konmaz (uydurma konum yok).
// Kota: arama 100, video ayrıntısı 1 birim. Kamera katmanı 12 saatte bir yenilenir (10 arama → günde ~2.000 birim).

type F = typeof fetch;
export const ytAnahtari = () => process.env.YOUTUBE_API_KEY?.trim() || '';
export const SORGULAR = ['canlı kamera', 'şehir kamerası canlı', 'yayla canlı yayın', 'live cam turkey', 'istanbul canlı kamera', 'boğaz canlı kamera', 'antalya canlı kamera', 'kapadokya canlı kamera', 'karadeniz canlı kamera', 'ege sahil canlı kamera'];

export interface YtKamera { id: string; vid: string; ad: string; kanal: string; lat: number; lon: number; yer: string; konum: 'video' | 'baslik' }

/** 81 il (küçük harf) */
export const ILLER = ["adana", "adıyaman", "afyonkarahisar", "ağrı", "aksaray", "amasya", "ankara", "antalya", "ardahan", "artvin", "aydın", "balıkesir", "bartın", "batman", "bayburt", "bilecik", "bingöl", "bitlis", "bolu", "burdur", "bursa", "çanakkale", "çankırı", "çorum", "denizli", "diyarbakır", "düzce", "edirne", "elazığ", "erzincan", "erzurum", "eskişehir", "gaziantep", "giresun", "gümüşhane", "hakkari", "hatay", "ığdır", "ısparta", "isparta", "istanbul", "izmir", "kahramanmaraş", "karabük", "karaman", "kars", "kastamonu", "kayseri", "kırıkkale", "kırklareli", "kırşehir", "kilis", "kocaeli", "izmit", "konya", "kütahya", "malatya", "manisa", "mardin", "mersin", "muğla", "bodrum", "muş", "nevşehir", "niğde", "ordu", "osmaniye", "rize", "sakarya", "samsun", "siirt", "sinop", "sivas", "şanlıurfa", "urfa", "şırnak", "tekirdağ", "tokat", "trabzon", "tunceli", "uşak", "van", "yalova", "yozgat", "zonguldak"];
const sadele = (x: string) => x.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

const ENTITE: Record<string, string> = { '&amp;': '&', '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>' };
export const temizle = (s: string) => s.replace(/&(amp|#39|quot|lt|gt);/g, m => ENTITE[m]).replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Kamera yayını mı? Kamera/yer sözcüğü şart; TV, dizi, film, müzik ve dünya derlemeleri elenir. */
export function kameraYayini(baslik: string, kanal: string): boolean {
  const h = `${baslik} ${kanal}`, t = `${h.toLocaleLowerCase('tr')} ${h.toLowerCase()}`; // "Istanbul" iki biçimde de yakalansın
  if (/(?<!\p{L})tv(?!\p{L})/u.test(baslik.toLocaleLowerCase('tr'))) return false; // kanal adındaki "TV" (ör. havalimanı yayını) elemez
  if (/(?<!\p{L})(haber|news|dizi|bölüm|bölümler|sezon|film|sinema|radyo|müzik|music|lofi|jazz|world|around|osint|middle east|ukraine|israel|iran|baku|bakı|azerbaycan|philippines|thailand|bangkok|tokyo|venice|london|dublin|maç|oyun|gaming|ezan|kuran|sohbet|vaaz)(?!\p{L})/u.test(t)) return false;
  if (/canlı izle\s*$/.test(t) && !/kamera|cam|meydan|yayla|sahil|liman|köy|şehir/.test(t)) return false;
  if (!/(canlı|yayın|kamera|köy|meydan|yayla|mahalle|belediye|sahil|şehir|çarşı|türkiye|turkey|istanbul)/u.test(t)) return false; // Türkçe yayın işareti
  return /(kamera|camera|(?<!\p{L})cam(?!\p{L})|webcam|livecam|airport|havaliman|yayla|meydan|sahil|plaj|liman|iskele|köy|kalesi|şehir|çarşı|boğaz|marina|kayak)/u.test(t);
}

const DURAK = new Set(['canlı', 'canli', 'yayın', 'yayin', 'yayını', 'kamera', 'kamerası', 'kameralar', 'camera', 'cam', 'webcam', 'live', 'livecam', 'stream', 'izle', 'hd', '4k', 'full', 'şehir', 'hareketli', 'merkez', 'merkezi', '7/24', '24/7', 'the', 'and', 've', 'ile', 'from', 'in', 'of', 'turkey', 'türkiye', 'turkiye', 'yeni', 'kesintisiz', 'anlık', 'görüntü', 'görüntüleri']);
/** Başlıktan yer adı adayları: her bölüm için tam ad, ilk iki sözcük ve ilk sözcük (en özel olandan genele) */
export function yerAdaylari(baslik: string, en = 6): string[] {
  const out: string[] = [];
  for (const parca of temizle(baslik).split(/[|·•—–:\-,()#\[\]/]+/)) {
    const s = parca.split(/\s+/).filter(w => w && !DURAK.has(w.toLocaleLowerCase('tr')) && !/^\d+$/.test(w) && w.length > 1);
    if (!s.length) continue;
    for (const a of [s.slice(0, 3).join(' '), s.slice(0, 2).join(' '), s[0]]) if (a.length >= 3 && !out.includes(a)) out.push(a);
  }
  return out.slice(0, en);
}

const geoOnbellek = new Map<string, { ad: string; lat: number; lon: number; il: string }[]>();
/** Yer adı → Türkiye içindeki eşleşmeler (Open-Meteo geocoding; yalnızca yer adı gider). Ad, aranan adla başlamalı. */
export async function trYerler(f: F, ad: string): Promise<{ ad: string; lat: number; lon: number; il: string }[]> {
  const k = sadele(ad);
  if (geoOnbellek.has(k)) return geoOnbellek.get(k)!;
  try {
    const r = await f(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(ad)}&count=10&language=tr&countryCode=TR`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return []; // geçici hata önbelleğe yazılmaz
    const l = ((await r.json()) as { results?: { name: string; latitude: number; longitude: number; admin1?: string }[] }).results ?? [];
    const ilk = sadele(ad.split(/\s+/)[0]);
    const s = l.filter(x => sadele(x.name).startsWith(ilk) || ilk.startsWith(sadele(x.name)))
      .map(x => ({ ad: x.admin1 && x.admin1 !== x.name ? `${x.name}, ${x.admin1}` : x.name, lat: x.latitude, lon: x.longitude, il: sadele(x.admin1 ?? '') }));
    geoOnbellek.set(k, s);
    return s;
  } catch { return []; }
}
/** Başlıkta ya da kanal adında geçen iller (eşleşme seçmek için) */
// "Osmaniye köyü" gibi köy/mahalle adları il sayılmaz
export const gecenIller = (metin: string) => { const t = ` ${sadele(metin).replace(/[^a-z0-9]+/g, ' ').replace(/\b[a-z]+ (koyu|koy|mahallesi|mah|yaylasi)\b/g, ' ')} `; return ILLER.map(sadele).filter(i => t.includes(` ${i} `)); };

const trIcinde = (lat: number, lon: number) => lat > 35.7 && lat < 42.2 && lon > 25.6 && lon < 44.9;
async function yt(f: F, yol: string, q: Record<string, string>) {
  const u = new URLSearchParams({ ...q, key: ytAnahtari() });
  const r = await f(`https://www.googleapis.com/youtube/v3/${yol}?${u}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`YouTube HTTP ${r.status}`);
  return r.json() as Promise<any>;
}
/** videos.list: gömülebilir ve şu an canlı olanlar (ayrıntı: konum, başlık, kanal) */
export async function canliAyrinti(f: F, idler: string[]): Promise<Map<string, any>> {
  const out = new Map<string, any>();
  for (let i = 0; i < idler.length; i += 50) {
    const j = await yt(f, 'videos', { part: 'snippet,status,recordingDetails', id: idler.slice(i, i + 50).join(','), maxResults: '50' });
    for (const v of j.items ?? []) if (v.status?.embeddable !== false && v.snippet?.liveBroadcastContent === 'live') out.set(v.id, v);
  }
  return out;
}

/** Türkiye'deki canlı kamera yayınları */
export async function ytKameralar(f: F): Promise<YtKamera[]> {
  if (!ytAnahtari()) throw new Error('YOUTUBE_API_KEY tanımlı değil');
  const aday = new Map<string, { baslik: string; kanal: string }>();
  for (const q of SORGULAR) {
    const j = await yt(f, 'search', { part: 'snippet', type: 'video', eventType: 'live', maxResults: '50', regionCode: 'TR', relevanceLanguage: 'tr', q });
    for (const it of j.items ?? []) {
      const b = temizle(it.snippet?.title ?? ''), k = temizle(it.snippet?.channelTitle ?? '');
      if (it.id?.videoId && kameraYayini(b, k)) aday.set(it.id.videoId, { baslik: b, kanal: k });
    }
  }
  const ayr = await canliAyrinti(f, [...aday.keys()]);
  type Yer = { ad: string; lat: number; lon: number; il: string };
  let geo = 0;
  /** Başlıktaki adaylardan yer: önce istenen ildeki eşleşme, yoksa (il istenmiyorsa) ilk eşleşme */
  const bul = async (baslik: string, il: string[], gevsek: boolean): Promise<Yer | null> => {
    let ilk: Yer | null = null;
    for (const y of yerAdaylari(baslik)) {
      if (geo++ > 200) break;
      const l = await trYerler(f, y);
      const m = il.length ? l.find(x => il.includes(x.il)) : l[0];
      if (m) return m;
      ilk ??= l[0] ?? null;
    }
    return gevsek ? ilk : null;
  };
  const ilMerkezi = async (il: string): Promise<Yer | null> => (await trYerler(f, il)).find(x => x.il === il || sadele(x.ad).startsWith(il)) ?? null;
  const kanalAnahtari = (k: string) => sadele(k).split(/\s+/).slice(0, 2).join(' ');
  const ham: { vid: string; a: { baslik: string; kanal: string }; yer: Yer; konum: 'video' | 'baslik'; ilAcik: boolean }[] = [];
  for (const [vid, a] of aday) {
    const v = ayr.get(vid);
    if (!v) continue;
    const loc = v.recordingDetails?.location;
    if (typeof loc?.latitude === 'number' && typeof loc?.longitude === 'number' && trIcinde(loc.latitude, loc.longitude)) {
      ham.push({ vid, a, yer: { ad: v.recordingDetails?.locationDescription ?? '', lat: loc.latitude, lon: loc.longitude, il: '' }, konum: 'video', ilAcik: true });
      continue;
    }
    const il = gecenIller(`${a.baslik} ${a.kanal}`);
    // İl yazıyorsa: o ildeki yer, bulunamazsa il merkezi. Yazmıyorsa: ilk eşleşme.
    const yer = (await bul(a.baslik, il, !il.length)) ?? (il.length ? await ilMerkezi(il[0]) : null);
    if (yer) ham.push({ vid, a, yer, konum: 'baslik', ilAcik: il.length > 0 });
  }
  // Aynı kanalın kameraları çoğunlukla aynı ildedir: ili yazmayan yayını, kanalın baskın ilinde yeniden ara
  const kanalIl = new Map<string, Map<string, number>>();
  for (const h of ham) if (h.yer.il) { const k = kanalAnahtari(h.a.kanal); const m = kanalIl.get(k) ?? new Map(); m.set(h.yer.il, (m.get(h.yer.il) ?? 0) + 1); kanalIl.set(k, m); }
  for (const h of ham) {
    if (h.konum !== 'baslik' || h.ilAcik) continue;
    const m = kanalIl.get(kanalAnahtari(h.a.kanal));
    if (!m) continue;
    const [baskin, n] = [...m.entries()].sort((x, y) => y[1] - x[1])[0];
    const toplam = [...m.values()].reduce((x, y) => x + y, 0);
    if (baskin === h.yer.il || n < 2 || n * 2 <= toplam) continue;
    const yeni = (await bul(h.a.baslik, [baskin], false)) ?? (await ilMerkezi(baskin));
    if (yeni) h.yer = yeni;
  }
  const out: YtKamera[] = ham.map(h => ({ id: 'yt-' + h.vid, vid: h.vid, ad: h.a.baslik, kanal: h.a.kanal, lat: h.yer.lat, lon: h.yer.lon, yer: h.yer.ad, konum: h.konum }));
  return out;
}
/** Tek yayın hâlâ canlı mı (1 birim) */
export async function ytHalaCanli(f: F, vid: string): Promise<boolean> {
  if (!ytAnahtari()) return false;
  return (await canliAyrinti(f, [vid]).catch(() => new Map())).has(vid);
}
export const ytGom = (vid: string) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1`;
export const ytKucuk = (vid: string) => `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault_live.jpg`;
export const ytSayfa = (vid: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`;
