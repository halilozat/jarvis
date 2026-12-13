// Ultron Paketi · sunucu çağrıları (server/src/ultron).
import { headers, token } from '../lib/api';
import type { Satir, ZamanDosyasi } from './zaman';
import type { SahneAyari } from './sahne';

const al = async <T,>(yol: string): Promise<T> => {
  const r = await fetch(yol, { headers: headers() });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
  return r.json();
};
const gonder = async <T,>(yol: string, govde: object): Promise<T> => {
  const r = await fetch(yol, { method: 'POST', headers: headers(), body: JSON.stringify(govde) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};
/** Ses/medya adresine erişim belirteci (audio fetch'i başlık taşıyamazsa) */
export const belirtecli = (yol: string) => (token ? `${yol}${yol.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}` : yol);

export interface UltronDurum {
  savas: boolean; goz: boolean; final: 'A' | 'B'; parola: string; canli: boolean; oran: string;
  ses: { ultron: boolean; ultronAd: string; jarvis: boolean }; ev: string | null; anahtar: { opensky: boolean; firms: boolean };
}
export interface Ayar extends SahneAyari { kalite: { hedefFps: number; dusurEsik: number; kayitFps: number }; goz: any }
export const ultronDurum = () => al<UltronDurum>('/api/ultron/durum');
export const sahneAl = () => al<{ satirlar: Satir[]; zaman: ZamanDosyasi; ayar: Ayar }>('/api/ultron/sahne');

/** Ses dosyasını indir ve çöz (başlıkla; belirteç adreste görünmez) */
export async function sesCoz(ctx: BaseAudioContext, yol: string): Promise<AudioBuffer | null> {
  const r = await fetch(yol, { headers: headers() });
  if (r.status !== 200) return null;
  return ctx.decodeAudioData(await r.arrayBuffer());
}

// ---------------------------------------------------------------- Ultron'un Gözü

export type KatmanAd = 'deprem_dunya' | 'deprem_tr' | 'ucus' | 'yangin' | 'uydu' | 'haber' | 'siber' | 'hava' | 'askeri' | 'kamera';
export interface KatmanVeri { ad: KatmanAd; kaynak: string; updatedAt: string | null; durum: 'ok' | 'eski' | 'yok'; hata?: string; items: any[]; summary: Record<string, number | string | null> }
export interface GozVeri { zaman: string; ev: { ad: string; lat: number; lon: number } | null; katmanlar: Partial<Record<KatmanAd, KatmanVeri>> }
/** Kilitlenebilir uçak hedefi (sunucu: izci.ts ucakKarti) */
export interface HedefKarti {
  kod: string; sinif: 'SİVİL' | 'ASKERÎ' | 'KEŞİF'; baslik: string; alt: string | null; satirlar: [string, string][];
  rota: { kalkis: { sehir: string; icao: string; lat: number; lon: number }; varis: { sehir: string; icao: string; lat: number; lon: number }; ilerleme: number } | null;
}
export interface UcakHedefi { tur: 'ucak'; hex: string; lat: number; lon: number; irtifa: number | null; hiz: number | null; yon: number | null; t: number; kart: HedefKarti; soz: string; kaynak?: string[] }
export interface Gecis { bas: number; tepe: number; bit: number; tepeAci: number; basAz: number; tepeAz: number; bitAz: number; gorunur: boolean; gorBas: number | null; gorBit: number | null; gorBasAz: number | null; gorBitAz: number | null; gorTepeAci: number | null; yol: [number, number, number][] }
export interface DepremAlarmi { lat: number; lon: number; mag: number; yer: string; t: number; km: number | null; derinlik: number }
export interface NobetDurumu { karadeniz: { bitis: number } | null; iss: { gorBas: number | null; gorBit: number | null } | null }
export interface SorCevap {
  niyet: { tip: 'ac' | 'kapat' | 'konu' | 'katman' | 'bilinmiyor' | 'nobet' | 'filtre' | 'kilit'; konu?: string; islem?: string; katman?: string; mod?: 'normal' | 'termal' | 'gece'; hedef?: 'karadeniz' | 'iss' };
  metin?: string; kaynak?: 'llm' | 'sablon'; ozet?: Record<string, unknown>; odak?: { lat: number; lon: number; zoom: number } | null; katman?: string;
  hedef?: UcakHedefi; gecis?: Gecis; alarm?: DepremAlarmi; kilit?: 'iss'; nobet?: NobetDurumu;
  yakinlar?: { hex: string; cs: string; lat: number; lon: number; yon: number | null; irtifa: number | null }[];
}
export interface UyduKatalogu { toplam: number; starlink: number; zaman: string; ornek: [string, string, string][] }
export const gozUydular = () => al<UyduKatalogu>('/api/ultron/goz/uydular');
export const gozUcak = (hex: string, konum?: { lat: number; lon: number } | null) => al<{ hedef: UcakHedefi | null }>(`/api/ultron/goz/ucak/${hex}${konum ? `?lat=${konum.lat}&lon=${konum.lon}` : ''}`);
export const gozNobet = () => al<NobetDurumu>('/api/ultron/goz/nobet');
export const gozAyar = () => al<{ ajanUrl: string | null; kamera: boolean }>('/api/ultron/goz/ayar');
/** Windy Webcams kamerası (resim adresleri kısa ömürlü; her açılışta taze istenir) */
export interface Kamera {
  id: string; ad: string; lat: number; lon: number; sehir: string | null; ulke: string | null; t: number | null;
  resim: string | null; kucuk: string | null; oynatici: string | null; canliOynatici: string | null; sayfa: string; km: number | null;
  kaynak?: 'windy' | 'youtube'; canli?: boolean; kanal?: string; konum?: 'video' | 'baslik';
}
export interface KameraCevap { kamera: Kamera | null; sebep: 'anahtar' | 'yok' | 'hata' | null; hata?: string }
export const gozKameraDuvar = () => al<{ kameralar: Kamera[]; sebep: 'anahtar' | 'yok' | 'hata' | null; hata?: string }>('/api/ultron/goz/kamera/duvar');
export const gozKameraYakin = (lat: number, lon: number) => al<KameraCevap>(`/api/ultron/goz/kamera/yakin?lat=${lat}&lon=${lon}`);
export const gozKameraId = (id: string, yer?: { lat: number; lon: number } | null) => al<KameraCevap>(`/api/ultron/goz/kamera/${encodeURIComponent(id)}${yer ? `?lat=${yer.lat}&lon=${yer.lon}` : ''}`);
export const gozYer = (ad: string) => al<{ yer: { ad: string; lat: number; lon: number } | null }>(`/api/ultron/goz/yer?ad=${encodeURIComponent(ad)}`);
export interface NobetOlayi { type: 'ultron-nobet'; tur: 'askeri' | 'iss' | 'iss-simdi' | 'bitti'; konusan: string | null; metin: string; jarvis: string; hedef?: { hex: string; cs: string; lat: number; lon: number; irtifa: number | null; hiz: number | null; yon: number | null; t: number; kesif: boolean; tanim: string | null } }
export const gozKatmanlar = (snapshot?: string | null) => al<GozVeri>(`/api/ultron/goz/katmanlar${snapshot ? `?snapshot=${encodeURIComponent(snapshot)}` : ''}`);
export const gozSor = (metin: string, o: { konum?: { lat: number; lon: number } | null; snapshot?: string | null; sablon?: boolean; kaynak?: string; selam?: boolean } = {}) =>
  gonder<SorCevap>('/api/ultron/goz/sor', { metin, ...(o.selam ? { selam: true } : {}), ...(o.konum ? { konum: o.konum } : {}), ...(o.snapshot ? { snapshot: o.snapshot } : {}), ...(o.sablon ? { sablon: true } : {}), ...(o.kaynak ? { kaynak: o.kaynak } : {}) });
/** Ajan sahada: depremi araştırır (artçılar, bölgenin geçmişi, basın); rapor kalıp cümlelerle, sayılar koddan */
export interface AjanRaporu { rapor: string; ozet: string; kaynaklar: { ad: string; url: string }[] }
export const gozArastir = (deprem: { yer: string; lat: number; lon: number; mag: number; t: number; derinlik: number }) => gonder<AjanRaporu>('/api/ultron/goz/arastir', { deprem });
export const konusYolu = (metin: string) => `/api/ultron/konus?metin=${encodeURIComponent(metin)}`;

// ---------------------------------------------------------------- Kayıt

export const kayitBasla = (mod: 'war' | 'eye' | 'full', oran: string, snapshot?: string | null) => gonder<{ ad: string; snapshot: string | null }>('/api/ultron/kayit/basla', { mod, oran, ...(snapshot ? { snapshot } : {}) });
export async function kayitKare(ad: string, no: number, png: Blob) {
  const r = await fetch(`/api/ultron/kayit/kare/${ad}/${no}`, { method: 'POST', headers: { 'Content-Type': 'image/png', ...(token ? { 'x-jarvis-token': token } : {}) }, body: png });
  if (!r.ok) throw new Error(`kare ${no}: HTTP ${r.status}`);
}
export async function kayitSes(ad: string, dosya: string, w: Blob) {
  const r = await fetch(`/api/ultron/kayit/ses/${ad}/${dosya}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', ...(token ? { 'x-jarvis-token': token } : {}) }, body: w });
  if (!r.ok) throw new Error(`${dosya}: HTTP ${r.status}`);
}
export const kayitBitir = (ad: string, bilgi: object) => gonder<{ ok: boolean; klasor: string; mp4: string | null }>(`/api/ultron/kayit/bitir/${ad}`, bilgi);
