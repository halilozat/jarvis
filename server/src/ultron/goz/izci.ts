// Ultron'un Gözü · izci: hedef takibi için ek veriler.
//  - Uzay İstasyonu geçişleri (SGP4 + Güneş konumu + Dünya gölgesi): ne zaman, hangi yönden, ne kadar yüksek, çıplak gözle
//    görünür mü (gözlemci karanlıkta, istasyon güneşte).
//  - Askerî uçaklar (adsb.lol /v2/mil) ve keşif/gözetleme uçağı tanıma (ICAO tip koduna göre; tahmin yok).
//  - Evin üstündeki uçaklar (adsb.lol /v2/point): konum dışarı yuvarlanarak gider (yaklaşık 50 km'lik ızgara), süzme burada.
//  - Uçuş rotası (hexdb.io callsign-route) + havalimanı tablosu (OurAirports) + makullük denetimi: uçak, kalkış-varış
//    arasındaki büyük daireye yakın değilse rota "doğrulanamadı" sayılır (yanlış "İstanbul → Londra" demesin).
//  - Aktif uydu kataloğu (CelesTrak GROUP=active): sayı ve küre için örneklem; diske önbelleklenir (CelesTrak 2 saatten
//    sık indirilmemesini ister).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sat from 'satellite.js';
import { denizAdi, haversine, karadaMi, noktaAdi } from './cografya.js';

type F = typeof fetch;
const DEG = 180 / Math.PI;
const UA = { 'User-Agent': 'jarvis-ultron-goz/1.0 (kisisel ev asistani)' };
export const VERI_DIZIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'data', 'ultron');

async function iste(f: F, url: string, ms = 8000, init: RequestInit = {}): Promise<Response> {
  return f(url, { ...init, headers: { ...UA, ...(init.headers as Record<string, string> | undefined) }, signal: AbortSignal.timeout(ms) });
}

// ---------------------------------------------------------------- adsb.lol: kısa önbellek + 429'da geri çekilme
// adsb.lol ücretsiz ve gönüllü; sık sorguda 429 döner. Aynı adres TTL içinde tekrar sorulmaz; 429 gelince 30 sn beklenir,
// bu sürede (2 dk'dan taze ise) son cevap kullanılır.
const adsbOnbellek = new Map<string, { t: number; j: unknown }>();
let adsbBekle = 0;
export async function adsbIste(f: F, url: string, ttlMs: number): Promise<any> {
  const o = adsbOnbellek.get(url), simdi = Date.now();
  if (o && simdi - o.t < ttlMs) return o.j;
  const yedek = () => { if (o && simdi - o.t < 120_000) return o.j; throw new Error('adsb.lol yoğun (429)'); };
  if (simdi < adsbBekle) return yedek();
  const r = await iste(f, url);
  if (r.status === 429) { adsbBekle = simdi + 30_000; return yedek(); }
  if (!r.ok) throw new Error(`adsb.lol HTTP ${r.status}`);
  const j = await r.json();
  adsbOnbellek.set(url, { t: simdi, j });
  if (adsbOnbellek.size > 300) for (const [k, v] of adsbOnbellek) if (simdi - v.t > 120_000) adsbOnbellek.delete(k);
  return j;
}

// ---------------------------------------------------------------- Yön

const YONLER = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
/** Azimut (derece, kuzeyden saat yönünde) → Türkçe 8 yön */
export const yonAdi = (az: number) => YONLER[Math.round((((az % 360) + 360) % 360) / 45) % 8];

// ---------------------------------------------------------------- Uzay İstasyonu geçişleri

export interface Gozlemci { lat: number; lon: number; m?: number }
export interface Gecis {
  /** ufkun 10° üstüne çıkış, en yüksek an, 10° altına iniş (ms) */
  bas: number; tepe: number; bit: number;
  tepeAci: number; basAz: number; tepeAz: number; bitAz: number;
  /** Çıplak gözle görünür mü: gözlemci karanlıkta (Güneş −6° altında) ve istasyon güneş ışığında */
  gorunur: boolean;
  /** görünür bölümün başı ve sonu (gölgeye girince kaybolur) */
  gorBas: number | null; gorBit: number | null; gorBasAz: number | null; gorBitAz: number | null; gorTepeAci: number | null;
  /** Gökyüzü yolu, 10 sn'de bir: [azimut, yükseklik, görünür 0/1] */
  yol: [number, number, number][];
}

interface Bakis { el: number; az: number; gunesli: boolean; karanlik: boolean }
const AU_KM = 149_597_870.7;

/** Bir an için: istasyonun gözlemciden görünüşü (yükseklik, azimut), güneşte mi, gözlemci karanlıkta mı */
export function bakis(rec: sat.SatRec, g: Gozlemci, t: Date): Bakis | null {
  const pv = sat.propagate(rec, t);
  if (!pv || typeof pv.position === 'boolean' || !pv.position) return null;
  const gmst = sat.gstime(t);
  const gd = { latitude: g.lat / DEG, longitude: g.lon / DEG, height: (g.m ?? 0) / 1000 };
  const la = sat.ecfToLookAngles(gd, sat.eciToEcf(pv.position, gmst));
  const gun = sat.sunPos(sat.jday(t));
  const gunesEcf = sat.eciToEcf({ x: gun.rsun.x * AU_KM, y: gun.rsun.y * AU_KM, z: gun.rsun.z * AU_KM } as any, gmst);
  const gunesEl = sat.ecfToLookAngles(gd, gunesEcf).elevation * DEG;
  return { el: la.elevation * DEG, az: la.azimuth * DEG, gunesli: sat.shadowFraction(gun.rsun, pv.position) < 0.5, karanlik: gunesEl < -6 };
}

/**
 * Önümüzdeki `saat` saatteki geçişler (ufkun `esik` derece üstü). 20 sn adımla taranır; giriş/çıkış ikiye bölmeyle
 * ~1 sn'ye, tepe 5 sn adımla bulunur.
 */
export function gecisler(tle: { tle1: string; tle2: string }, g: Gozlemci, simdi = Date.now(), saat = 48, esik = 10): Gecis[] {
  const rec = sat.twoline2satrec(tle.tle1, tle.tle2);
  const el = (ms: number) => bakis(rec, g, new Date(ms))?.el ?? -90;
  const sinir = (a: number, b: number, yukari: boolean) => {
    for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if ((el(m) > esik) === yukari) b = m; else a = m; }
    return Math.round((a + b) / 2);
  };
  const out: Gecis[] = [];
  const son = simdi + saat * 3_600_000;
  let onceki = el(simdi), t = simdi;
  let acik: number | null = onceki > esik ? simdi : null;
  while (t < son) {
    const s = t + 20_000;
    const e = el(s);
    if (acik == null && onceki <= esik && e > esik) acik = sinir(t, s, true);
    if (acik != null && onceki > esik && e <= esik) {
      const bit = sinir(t, s, false);
      out.push(gecisAyrinti(rec, g, acik, bit));
      acik = null;
    }
    onceki = e; t = s;
  }
  return out;
}

function gecisAyrinti(rec: sat.SatRec, g: Gozlemci, bas: number, bit: number): Gecis {
  let tepe = bas, tepeAci = -90, tepeAz = 0;
  let gorBas: number | null = null, gorBit: number | null = null, gorBasAz: number | null = null, gorBitAz: number | null = null, gorTepeAci: number | null = null;
  let basAz = 0, bitAz = 0;
  const yol: [number, number, number][] = [];
  for (let t = bas; t <= bit; t += 5000) {
    const b = bakis(rec, g, new Date(t));
    if (!b) continue;
    if ((t - bas) % 10_000 === 0) yol.push([Math.round(b.az), Math.round(b.el * 10) / 10, b.gunesli && b.karanlik ? 1 : 0]);
    if (t === bas) basAz = b.az;
    bitAz = b.az;
    if (b.el > tepeAci) { tepeAci = b.el; tepe = t; tepeAz = b.az; }
    if (b.gunesli && b.karanlik) {
      if (gorBas == null) { gorBas = t; gorBasAz = b.az; }
      gorBit = t; gorBitAz = b.az;
      gorTepeAci = Math.max(gorTepeAci ?? -90, b.el);
    }
  }
  return { bas, tepe, bit, tepeAci: Math.round(tepeAci), basAz: Math.round(basAz), tepeAz: Math.round(tepeAz), bitAz: Math.round(bitAz), gorunur: gorBas != null && gorBit != null && gorBit - gorBas >= 30_000, gorBas, gorBit, gorBasAz: gorBasAz != null ? Math.round(gorBasAz) : null, gorBitAz: gorBitAz != null ? Math.round(gorBitAz) : null, gorTepeAci: gorTepeAci != null ? Math.round(gorTepeAci) : null, yol };
}

/** Sıradaki görünür geçiş (yoksa sıradaki herhangi bir geçiş, görünmez olarak işaretli) */
export function siradakiGecis(liste: Gecis[], simdi = Date.now()): { gecis: Gecis | null; gorunur: Gecis | null } {
  const ileri = liste.filter(x => x.bit > simdi);
  return { gecis: ileri[0] ?? null, gorunur: ileri.find(x => x.gorunur) ?? null };
}

const saatTR = (ms: number) => new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
const gunTR = (ms: number, simdi: number) => {
  const g = (x: number) => new Date(x).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  if (g(ms) === g(simdi)) return 'bugün';
  if (g(ms) === g(simdi + 86_400_000)) return 'yarın';
  return new Date(ms).toLocaleDateString('tr-TR', { weekday: 'long', timeZone: 'Europe/Istanbul' });
};

/** Anlatım ve kart için geçiş özeti (sayılar burada; LLM'e gidecek özet) */
export function gecisOzeti(gc: Gecis, simdi = Date.now()) {
  const gorunur = gc.gorunur && gc.gorBas != null && gc.gorBit != null;
  const bas = gorunur ? gc.gorBas! : gc.bas, bit = gorunur ? gc.gorBit! : gc.bit;
  const dk = Math.max(0, Math.round((bas - simdi) / 60_000));
  return {
    pass_visible: gorunur ? 'evet' : 'hayır',
    pass_day: gunTR(bas, simdi),
    pass_time: saatTR(bas),
    pass_in_min: dk,
    pass_from: yonAdi(gorunur ? gc.gorBasAz! : gc.basAz),
    pass_to: yonAdi(gorunur ? gc.gorBitAz! : gc.bitAz),
    pass_max_el: gorunur ? gc.gorTepeAci! : gc.tepeAci,
    pass_dur_min: Math.max(1, Math.round((bit - bas) / 60_000)),
  };
}

// ---------------------------------------------------------------- Uçaklar (adsb.lol)

export interface Hava {
  hex: string; cs: string; tip: string | null; tescil: string | null;
  lat: number; lon: number; irtifa: number | null; hiz: number | null; yon: number | null; t: number;
  askeri: boolean; kesif: string | null; tanim: string | null;
}

/** ICAO tip kodu → keşif/gözetleme uçağı. Yalnızca bu tipler "keşif" sayılır (çağrı koduna göre tahmin yok; tek istisna FORTE = RQ-4). */
export const KESIF: Record<string, string> = {
  R135: 'RC-135 keşif uçağı', RC35: 'RC-135 keşif uçağı', Q4: 'RQ-4 Global Hawk insansız keşif uçağı', Q9: 'MQ-9 Reaper insansız hava aracı',
  E3TF: 'E-3 AWACS erken uyarı uçağı', E3CF: 'E-3 AWACS erken uyarı uçağı', E737: 'E-7 Wedgetail erken uyarı uçağı', P8: 'P-8 Poseidon deniz karakol uçağı',
  E8: 'E-8 JSTARS gözetleme uçağı', U2: 'U-2 keşif uçağı', P3: 'P-3 Orion deniz karakol uçağı', ATL2: 'Atlantique 2 deniz karakol uçağı', E2: 'E-2 Hawkeye erken uyarı uçağı',
};
/** Sık görülen tipler → okunur ad */
export const TIP_ADI: Record<string, string> = {
  A20N: 'Airbus A320neo', A21N: 'Airbus A321neo', A320: 'Airbus A320', A321: 'Airbus A321', A319: 'Airbus A319', A318: 'Airbus A318',
  A332: 'Airbus A330-200', A333: 'Airbus A330-300', A339: 'Airbus A330neo', A359: 'Airbus A350', A35K: 'Airbus A350-1000', A388: 'Airbus A380',
  B737: 'Boeing 737-700', B738: 'Boeing 737-800', B739: 'Boeing 737-900', B38M: 'Boeing 737 MAX 8', B39M: 'Boeing 737 MAX 9', B3XM: 'Boeing 737 MAX 10',
  B752: 'Boeing 757', B763: 'Boeing 767', B772: 'Boeing 777-200', B77L: 'Boeing 777-200LR', B77W: 'Boeing 777-300ER', B788: 'Boeing 787-8', B789: 'Boeing 787-9', B78X: 'Boeing 787-10',
  B744: 'Boeing 747-400', B748: 'Boeing 747-8', E190: 'Embraer 190', E195: 'Embraer 195', E290: 'Embraer E190-E2', E295: 'Embraer E195-E2', AT76: 'ATR 72', AT75: 'ATR 72', DH8D: 'Dash 8 Q400', CRJ9: 'CRJ-900',
  C17: 'C-17 Globemaster nakliye uçağı', K35R: 'KC-135 tanker uçağı', KC46: 'KC-46 tanker uçağı', C130: 'C-130 Herkül', C30J: 'C-130J Herkül', A400: 'A400M Atlas', CN35: 'CN-235', C27J: 'C-27J Spartan',
  F16: 'F-16', EUFI: 'Eurofighter Typhoon', F35: 'F-35', B52: 'B-52 bombardıman uçağı', H60: 'Black Hawk helikopteri', GLF5: 'Gulfstream V', GLF6: 'Gulfstream G650', GLEX: 'Global Express', B350: 'King Air 350',
  ...KESIF,
};

/** adsb.lol / readsb biçimi → Hava. Yerdekiler ve konumsuzlar atlanır. */
export function adsbAyristir(j: any, simdi = Date.now()): Hava[] {
  if (!Array.isArray(j?.ac)) throw new Error('adsb.lol cevabı beklenen biçimde değil');
  const out: Hava[] = [];
  for (const a of j.ac) {
    if (typeof a.lat !== 'number' || typeof a.lon !== 'number' || a.alt_baro === 'ground') continue;
    const tip = typeof a.t === 'string' && a.t.trim() ? a.t.trim().toUpperCase() : null;
    const cs = String(a.flight ?? '').trim();
    const kesif = (tip && KESIF[tip]) || (/^FORTE\d/.test(cs) ? KESIF.Q4 : null);
    const askeri = !!(Number(a.dbFlags) & 1) || !!kesif;
    const irt = typeof a.alt_geom === 'number' ? a.alt_geom : typeof a.alt_baro === 'number' ? a.alt_baro : null;
    out.push({
      hex: String(a.hex ?? '').toLowerCase(), cs, tip, tescil: typeof a.r === 'string' ? a.r : null,
      lat: a.lat, lon: a.lon, irtifa: irt != null ? Math.round(irt * 0.3048) : null, hiz: typeof a.gs === 'number' ? Math.round(a.gs * 1.852) : null,
      yon: typeof a.track === 'number' ? a.track : typeof a.true_heading === 'number' ? a.true_heading : null,
      t: simdi - (Number(a.seen_pos ?? a.seen ?? 0) * 1000),
      askeri, kesif, tanim: tip ? TIP_ADI[tip] ?? null : kesif,
    });
  }
  return out;
}

/** Karadeniz ve kıyısı (kaba kutu); denizdeyse "Karadeniz", karadaysa en yakın yer */
export const KARADENIZ = { lamin: 40.5, lamax: 47, lomin: 27, lomax: 42 };
export const karadenizde = (lat: number, lon: number) => lat >= KARADENIZ.lamin && lat <= KARADENIZ.lamax && lon >= KARADENIZ.lomin && lon <= KARADENIZ.lomax;
export function bolgeAdi(lat: number, lon: number): string {
  if (!karadaMi(lat, lon)) return denizAdi(lat, lon);
  return noktaAdi(lat, lon).ad;
}

export const ADSB_MIL = 'https://api.adsb.lol/v2/mil';
export async function askeriGetir(f: F = fetch): Promise<Hava[]> {
  return adsbAyristir(await adsbIste(f, ADSB_MIL, 30_000));
}

/**
 * Evin çevresindeki uçaklar. Konum dışarıya 0,5°'lik ızgaraya yuvarlanarak gider (≈50 km); istek 120 deniz mili yarıçaplı,
 * asıl süzme (yarıçap km) burada yapılır. En yakından uzağa sıralı.
 */
export async function yakinUcaklar(g: Gozlemci, yaricapKm = 60, f: F = fetch): Promise<(Hava & { km: number })[]> {
  const la = Math.round(g.lat * 2) / 2, lo = Math.round(g.lon * 2) / 2;
  return adsbAyristir(await adsbIste(f, `https://api.adsb.lol/v2/point/${la}/${lo}/120`, 15_000)).map(h => ({ ...h, km: haversine(g.lat, g.lon, h.lat, h.lon) })).filter(h => h.km <= yaricapKm).sort((a, b) => a.km - b.km);
}

/** Tek bir uçağın son konumu (kilit takibi) */
export async function ucakGetir(hex: string, f: F = fetch): Promise<Hava | null> {
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
  return adsbAyristir(await adsbIste(f, `https://api.adsb.lol/v2/hex/${hex.toLowerCase()}`, 5000))[0] ?? null;
}

// ---------------------------------------------------------------- Uçak kimliği ve rota

export interface Kimlik { tip: string | null; tanim: string | null; isletici: string | null; tescil: string | null }
const kimlikOnbellek = new Map<string, { k: Kimlik | null; t: number }>();
/** hexdb.io: tescil, tip, işletici (24 saat önbellek) */
export async function kimlikGetir(hex: string, f: F = fetch): Promise<Kimlik | null> {
  const o = kimlikOnbellek.get(hex);
  if (o && Date.now() - o.t < 86_400_000) return o.k;
  let k: Kimlik | null = null;
  try {
    const r = await iste(f, `https://hexdb.io/api/v1/aircraft/${hex}`, 6000);
    if (r.ok) {
      const j: any = await r.json();
      const tip = typeof j.ICAOTypeCode === 'string' ? j.ICAOTypeCode.toUpperCase() : null;
      k = { tip, tanim: (tip && TIP_ADI[tip]) || [j.Manufacturer, j.Type].filter(Boolean).join(' ') || null, isletici: j.RegisteredOwners || null, tescil: j.Registration || null };
    }
  } catch { /* isteğe bağlı */ }
  kimlikOnbellek.set(hex, { k, t: Date.now() });
  return k;
}

export interface Havalimani { icao: string; ad: string; sehir: string; ulke: string; lat: number; lon: number }
/** OurAirports'taki İngilizce şehir adları → Türkçe yaygın adlar */
const SEHIR_TR: Record<string, string> = {
  Istanbul: 'İstanbul', Izmir: 'İzmir', London: 'Londra', Munich: 'Münih', Cologne: 'Köln', Vienna: 'Viyana', Moscow: 'Moskova', Rome: 'Roma', Athens: 'Atina',
  Brussels: 'Brüksel', Copenhagen: 'Kopenhag', Warsaw: 'Varşova', Prague: 'Prag', Lisbon: 'Lizbon', Geneva: 'Cenevre', Venice: 'Venedik', Milan: 'Milano',
  Naples: 'Napoli', Belgrade: 'Belgrad', Bucharest: 'Bükreş', Kyiv: 'Kiev', Kiev: 'Kiev', Tbilisi: 'Tiflis', Cairo: 'Kahire', Tehran: 'Tahran', Baghdad: 'Bağdat',
  Damascus: 'Şam', Beirut: 'Beyrut', Jeddah: 'Cidde', Medina: 'Medine', Riyadh: 'Riyad', 'Kuwait City': 'Kuveyt', Baku: 'Bakü', Tashkent: 'Taşkent', Almaty: 'Almatı',
  Bishkek: 'Bişkek', Ashgabat: 'Aşkabat', Beijing: 'Pekin', Seoul: 'Seul', Frankfurt: 'Frankfurt', 'Frankfurt am Main': 'Frankfurt', Zurich: 'Zürih', Stockholm: 'Stokholm',
  Helsinki: 'Helsinki', Oslo: 'Oslo', Dublin: 'Dublin', Edinburgh: 'Edinburgh', Amsterdam: 'Amsterdam', Hamburg: 'Hamburg', Berlin: 'Berlin', Dusseldorf: 'Düsseldorf',
  Stuttgart: 'Stuttgart', Nuremberg: 'Nürnberg', Hanover: 'Hannover', Sofia: 'Sofya', Skopje: 'Üsküp', Sarajevo: 'Saraybosna', Tirana: 'Tiran', Budapest: 'Budapeşte',
  Nicosia: 'Lefkoşa', Larnaca: 'Larnaka', Tel: 'Tel Aviv', Jerusalem: 'Kudüs', Algiers: 'Cezayir', Tunis: 'Tunus', Tripoli: 'Trablus', Casablanca: 'Kazablanka',
  'New York': 'New York', Washington: 'Washington', Chicago: 'Chicago', Tokyo: 'Tokyo', Singapore: 'Singapur', Bangkok: 'Bangkok', Delhi: 'Delhi', 'New Delhi': 'Yeni Delhi',
  Mumbai: 'Mumbai', Karachi: 'Karaçi', Lahore: 'Lahor', Islamabad: 'İslamabad', Kabul: 'Kabil', Erbil: 'Erbil', Odesa: 'Odessa', Odessa: 'Odessa', Kazan: 'Kazan',
  'Saint Petersburg': 'St. Petersburg', 'St Petersburg': 'St. Petersburg', Minsk: 'Minsk', Chisinau: 'Kişinev', Yerevan: 'Erivan',
};
/** "Pendik, Istanbul" → İstanbul; "Paris (Roissy-en-France, Val-d'Oise)" → Paris; bilinen adlar Türkçeleşir */
export function sehirAdi(ham: string): string {
  const yalin = ham.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const parca = yalin.split(/\s*[,/]\s*/).filter(Boolean);
  if (!parca.length) return ham.trim();
  for (let i = parca.length - 1; i >= 0; i--) if (SEHIR_TR[parca[i]]) return SEHIR_TR[parca[i]];
  return SEHIR_TR[parca[0]] ?? parca[0];
}
let havalimanlari: Map<string, Havalimani> | null = null;
let havalimaniYukleniyor: Promise<Map<string, Havalimani>> | null = null;
/** OurAirports (kamu malı) büyük/orta havalimanları; ilk ihtiyaçta indirilir, server/data/ultron'a önbelleklenir */
export async function havalimaniTablosu(f: F = fetch): Promise<Map<string, Havalimani>> {
  if (havalimanlari) return havalimanlari;
  if (havalimaniYukleniyor) return havalimaniYukleniyor;
  havalimaniYukleniyor = (async () => {
    const dosya = path.join(VERI_DIZIN, 'havalimanlari.json');
    let liste: Havalimani[] | null = null;
    try { liste = JSON.parse(fs.readFileSync(dosya, 'utf8')); } catch { /* yok */ }
    if (!liste) {
      const r = await iste(f, 'https://davidmegginson.github.io/ourairports-data/airports.csv', 30_000);
      if (!r.ok) throw new Error(`OurAirports HTTP ${r.status}`);
      liste = havalimaniAyristir(await r.text());
      fs.mkdirSync(VERI_DIZIN, { recursive: true });
      fs.writeFileSync(dosya, JSON.stringify(liste));
    }
    havalimanlari = new Map(liste.map(h => [h.icao, { ...h, sehir: sehirAdi(h.sehir) }]));
    return havalimanlari;
  })().finally(() => { havalimaniYukleniyor = null; });
  return havalimaniYukleniyor;
}

/** OurAirports airports.csv → büyük ve orta havalimanları (ICAO kodlu) */
export function havalimaniAyristir(csv: string): Havalimani[] {
  const satirlar = csv.split('\n');
  const bas = csvSatir(satirlar.shift() ?? '');
  const i = (a: string) => bas.indexOf(a);
  const [iId, iTip, iAd, iLat, iLon, iUlke, iSehir, iGps, iIcao] = ['ident', 'type', 'name', 'latitude_deg', 'longitude_deg', 'iso_country', 'municipality', 'gps_code', 'icao_code'].map(i);
  if (iTip < 0 || iLat < 0) throw new Error('OurAirports başlığı beklenen biçimde değil');
  const out: Havalimani[] = [];
  for (const s of satirlar) {
    if (!s.includes('large_airport') && !s.includes('medium_airport')) continue;
    const c = csvSatir(s);
    if (c[iTip] !== 'large_airport' && c[iTip] !== 'medium_airport') continue;
    const icao = (iIcao >= 0 && c[iIcao]) || c[iGps] || c[iId];
    if (!/^[A-Z]{4}$/.test(icao)) continue;
    const sehir = c[iSehir] || c[iAd];
    out.push({ icao, ad: c[iAd], sehir: sehirAdi(sehir), ulke: c[iUlke], lat: Number(c[iLat]), lon: Number(c[iLon]) });
  }
  return out;
}
function csvSatir(s: string): string[] {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else if (ch !== '\r') cur += ch;
  }
  out.push(cur);
  return out;
}

export interface Rota { kalkis: Havalimani; varis: Havalimani; makul: boolean; ilerleme: number; sapmaKm: number }
const rotaOnbellek = new Map<string, { r: [string, string] | null; t: number }>();
/** Çağrı kodu → [kalkış ICAO, varış ICAO] (hexdb.io; 30 dk önbellek) */
export async function rotaKodlari(cs: string, f: F = fetch): Promise<[string, string] | null> {
  const k = cs.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,8}$/.test(k)) return null;
  const o = rotaOnbellek.get(k);
  if (o && Date.now() - o.t < 1_800_000) return o.r;
  let r: [string, string] | null = null;
  try {
    const x = await iste(f, `https://hexdb.io/callsign-route?callsign=${k}`, 6000);
    const m = x.ok ? (await x.text()).trim().match(/^([A-Z]{4})-([A-Z]{4})$/) : null;
    if (m) r = [m[1], m[2]];
  } catch { /* isteğe bağlı */ }
  rotaOnbellek.set(k, { r, t: Date.now() });
  return r;
}

/**
 * Rota makul mü: uçağın büyük daireye uzaklığı (sapma) ve rota üzerindeki ilerlemesi. Rota veritabanları eski ya da yanlış
 * olabilir; uçak kalkış–varış koridorunda değilse rota gösterilmez.
 */
export function rotaDenetle(kalkis: Havalimani, varis: Havalimani, lat: number, lon: number): { makul: boolean; ilerleme: number; sapmaKm: number } {
  const R = 6371;
  const d13 = haversine(kalkis.lat, kalkis.lon, lat, lon) / R;
  const d12 = haversine(kalkis.lat, kalkis.lon, varis.lat, varis.lon) / R;
  const b = (la1: number, lo1: number, la2: number, lo2: number) => {
    const [p1, p2, dl] = [la1 / DEG, la2 / DEG, (lo2 - lo1) / DEG];
    return Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
  };
  const xt = Math.asin(Math.sin(d13) * Math.sin(b(kalkis.lat, kalkis.lon, lat, lon) - b(kalkis.lat, kalkis.lon, varis.lat, varis.lon)));
  const at = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(xt))));
  const sapmaKm = Math.abs(xt) * R;
  const ilerleme = d12 > 0 ? at / d12 : 0;
  const tolerans = Math.max(150, 0.2 * d12 * R);
  return { makul: sapmaKm <= tolerans && ilerleme >= -0.05 && ilerleme <= 1.05, ilerleme: Math.max(0, Math.min(1, ilerleme)), sapmaKm: Math.round(sapmaKm) };
}

export async function rotaBul(cs: string, lat: number, lon: number, f: F = fetch): Promise<Rota | null> {
  const k = await rotaKodlari(cs, f);
  if (!k) return null;
  const tablo = await havalimaniTablosu(f).catch(() => null);
  const a = tablo?.get(k[0]), b = tablo?.get(k[1]);
  if (!a || !b) return null;
  return { kalkis: a, varis: b, ...rotaDenetle(a, b, lat, lon) };
}

// ---------------------------------------------------------------- Aktif uydu kataloğu (CelesTrak)

export interface Katalog { toplam: number; starlink: number; zaman: string; ornek: [string, string, string][] }
let katalog: Katalog | null = null;
/** Tam liste (yalnızca sunucuda: ufuk üstü sayımı için) */
let tamKayit: sat.SatRec[] = [];
let katalogYukleniyor: Promise<Katalog> | null = null;
let katalogBekle = 0;
/** Aktif uydular: sayılar + küre için en fazla `enFazla` uyduluk deterministik örneklem. 6 saatte bir yenilenir (disk önbellekli). */
export async function aktifUydular(f: F = fetch, enFazla = 2500): Promise<Katalog> {
  const tazelik = 6 * 3_600_000;
  if (katalog && Date.now() - Date.parse(katalog.zaman) < tazelik) return katalog;
  if (katalogYukleniyor) return katalogYukleniyor;
  if (!katalog && Date.now() < katalogBekle) throw new Error('CelesTrak bekleniyor (2 saatte bir indirilebilir)');
  katalogYukleniyor = (async () => {
    const dosya = path.join(VERI_DIZIN, 'aktif-uydular.txt');
    let metin: string | null = null, zaman = new Date().toISOString();
    try { const st = fs.statSync(dosya); if (Date.now() - st.mtimeMs < tazelik) { metin = fs.readFileSync(dosya, 'utf8'); zaman = st.mtime.toISOString(); } } catch { /* yok */ }
    if (!metin) {
      try {
        const r = await iste(f, 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle', 30_000);
        if (!r.ok) throw new Error(`CelesTrak HTTP ${r.status}`);
        metin = await r.text();
        if (!/^1 /m.test(metin)) throw new Error(`CelesTrak: ${metin.trim().slice(0, 80)}`);
        fs.mkdirSync(VERI_DIZIN, { recursive: true });
        fs.writeFileSync(dosya, metin);
      } catch (e) {
        // CelesTrak aynı grubu 2 saatten sık indirene 403 verir: bekle. Eski dosya varsa onu kullan.
        katalogBekle = Date.now() + 2 * 3_600_000;
        try { metin = fs.readFileSync(dosya, 'utf8'); zaman = new Date().toISOString(); } catch { throw e; }
      }
    }
    const k = katalogAyristir(metin, enFazla);
    tamKayit = [];
    for (const [, a, b] of k.hepsi) { try { tamKayit.push(sat.twoline2satrec(a, b)); } catch { /* bozuk TLE */ } }
    katalog = { toplam: k.toplam, starlink: k.starlink, ornek: k.ornek, zaman };
    return katalog;
  })().finally(() => { katalogYukleniyor = null; });
  return katalogYukleniyor;
}

export function katalogAyristir(metin: string, enFazla = 2500): Omit<Katalog, 'zaman'> & { hepsi: [string, string, string][] } {
  const s = metin.split(/\r?\n/).map(x => x.trimEnd()).filter(Boolean);
  const hepsi: [string, string, string][] = [];
  for (let i = 0; i < s.length - 2; i++) if (s[i + 1].startsWith('1 ') && s[i + 2].startsWith('2 ')) { hepsi.push([s[i].trim(), s[i + 1], s[i + 2]]); i += 2; }
  const starlink = hepsi.filter(u => u[0].startsWith('STARLINK')).length;
  const adim = hepsi.length / enFazla;
  const ornek = hepsi.length > enFazla ? Array.from({ length: enFazla }, (_, i) => hepsi[Math.floor(i * adim)]) : hepsi;
  return { toplam: hepsi.length, starlink, ornek, hepsi };
}

/** Gözlemcinin ufkunun üstündeki (yükseklik > 0°) aktif uydu sayısı; tam katalog yüklü değilse null */
export function ufukUstu(g: Gozlemci, t = new Date()): number | null {
  if (!tamKayit.length) return null;
  const gmst = sat.gstime(t);
  const gd = { latitude: g.lat / DEG, longitude: g.lon / DEG, height: 0 };
  let n = 0;
  for (const rec of tamKayit) {
    const pv = sat.propagate(rec, t);
    if (!pv || typeof pv.position === 'boolean' || !pv.position) continue;
    if (sat.ecfToLookAngles(gd, sat.eciToEcf(pv.position, gmst)).elevation > 0) n++;
  }
  return n;
}

// ---------------------------------------------------------------- Hedef kartı

export interface HedefKarti {
  kod: string; sinif: 'SİVİL' | 'ASKERÎ' | 'KEŞİF'; baslik: string; alt: string | null;
  satirlar: [string, string][];
  rota: { kalkis: { sehir: string; icao: string; lat: number; lon: number }; varis: { sehir: string; icao: string; lat: number; lon: number }; ilerleme: number } | null;
}
const bicim = (x: number) => x.toLocaleString('tr-TR');
/** Kod adı: hex'ten kararlı iki hane ("HEDEF-07") */
export const kodAdi = (hex: string) => `HEDEF-${String(parseInt(hex.slice(-4), 16) % 100).padStart(2, '0')}`;

export function ucakKarti(h: Hava, k: Kimlik | null, r: Rota | null, ev: Gozlemci | null): HedefKarti {
  const tanim = h.kesif ?? k?.tanim ?? h.tanim ?? (h.tip ? h.tip : null);
  const sinif = h.kesif ? 'KEŞİF' : h.askeri ? 'ASKERÎ' : 'SİVİL';
  const satirlar: [string, string][] = [];
  if (tanim) satirlar.push(['TİP', tanim]);
  if (k?.isletici && !h.askeri) satirlar.push(['İŞLETİCİ', k.isletici]);
  if (h.tescil ?? k?.tescil) satirlar.push(['TESCİL', (h.tescil ?? k?.tescil)!]);
  if (r) satirlar.push(['ROTA', r.makul ? `${r.kalkis.sehir} → ${r.varis.sehir}` : 'doğrulanamadı']);
  if (h.askeri) satirlar.push(['BÖLGE', bolgeAdi(h.lat, h.lon)]);
  if (h.irtifa != null) satirlar.push(['İRTİFA', `${bicim(h.irtifa)} m`]);
  if (h.hiz != null) satirlar.push(['HIZ', `${bicim(h.hiz)} km/sa`]);
  if (h.yon != null) satirlar.push(['YÖN', `${Math.round(h.yon)}° ${yonAdi(h.yon)}`]);
  if (ev) satirlar.push(['UZAKLIK', `${bicim(Math.round(haversine(ev.lat, ev.lon, h.lat, h.lon)))} km`]);
  return {
    kod: kodAdi(h.hex), sinif, baslik: h.cs || h.tescil || h.hex.toUpperCase(), alt: tanim,
    satirlar,
    rota: r?.makul ? { kalkis: { sehir: r.kalkis.sehir, icao: r.kalkis.icao, lat: r.kalkis.lat, lon: r.kalkis.lon }, varis: { sehir: r.varis.sehir, icao: r.varis.icao, lat: r.varis.lat, lon: r.varis.lon }, ilerleme: r.ilerleme } : null,
  };
}
