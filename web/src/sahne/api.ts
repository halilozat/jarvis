// Sahne Modu · sunucu çağrıları ve olay kanalı (server/src/sahne).
import { clientId, headers, token } from '../lib/api';

export type Kim = 'jarvis' | 'ultron' | 'friday';
export const KIMLER: Kim[] = ['jarvis', 'ultron', 'friday'];
export interface SOlay { olay: string; sahne?: string; origin?: string; [k: string]: any }
export interface Bolum { baslik: string; konu: string; katilimcilar: Kim[]; sorular: string[]; acilis_cumlesi?: string; sure_hedefi_dk: number }
export interface BolumKaydi { slug: string; bolum?: Bolum; hata?: string }
export interface Dogallik { espri: number; kesme: number; tepki: number; atif: number }
export interface KarakterAyar { ad: string; renk: string; hiz: number; girisler: { metin: string }[]; tepkiler: { metin: string }[] }
export interface SahneAyar { karakterler: Record<Kim, KarakterAyar>; dogallik: Dogallik }
export interface Durum {
  aktif: { id: string; slug: string; bolumNo: number; soruNo: number } | null;
  bolumler: BolumKaydi[]; ayar: SahneAyar; kullanici: string; demo: boolean;
  sesler: Record<Kim, { model: string; voice: string; speed: number } | null>; kayit: string | null; vadMs: number;
}
export interface Oge { id: string; metin: string; kaynak?: number[]; kim?: string; soru?: string; tutum?: string; arguman?: string; bolum?: number; sebep?: string }
export interface BolumOzeti { no: number; slug: string; baslik: string; tarih: string; konu: string; sorular: string[]; tutumlar: Oge[]; kullanici: Oge[]; cozulmeyen: Oge[]; anlar: Oge[]; sonraya: Oge[]; onemli: Oge[] }
export type KarakterHafiza = Record<'gorusler' | 'iliskiler' | 'sakalar' | 'degisimler', Oge[]>;
export interface Hafiza { bolumler: BolumOzeti[]; karakterler: Record<Kim, KarakterHafiza> }

const istek = async <T,>(yol: string, yontem: string, govde?: object): Promise<T> => {
  const r = await fetch(yol, { method: yontem, headers: headers(), body: govde ? JSON.stringify(govde) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.hata || `HTTP ${r.status}`);
  return j;
};
const post = <T,>(yol: string, govde: object = {}) => istek<T>(yol, 'POST', govde);

export const sahneDurum = () => istek<Durum>('/api/sahne/durum', 'GET');
export const ozelBolum = (baslik: string, sorular: string[] = []) => post<{ slug: string }>('/api/sahne/bolum', { baslik, sorular });
export const sahneBaslat = (slug: string) => post<{ id: string; bolumNo: number }>('/api/sahne/baslat', { slug, origin: clientId });
export const sahneAra = (metin: string) => post('/api/sahne/ara', { metin }).catch(() => {});
export const sahneSoz = (metin: string) => post('/api/sahne/soz', { metin });
export const sahneSozVer = (kim: Kim) => post('/api/sahne/soz-ver', { kim });
export const sahneKomut = (tip: 'kisa_kes' | 'sus' | 'siradaki_soru' | 'son_sozler' | 'unutma' | 'unut' | 'kapat') => post('/api/sahne/komut', { tip });
export const sahneKes = (son: { id: number; sira: number } | null) => post('/api/sahne/kes', son ?? {}).catch(() => {});
export const sahneKesildi = (id: number, sira: number) => post('/api/sahne/kesildi', { id, sira }).catch(() => {});
export const sahneBitir = () => post<{ ozet: BolumOzeti | null }>('/api/sahne/bitir');
export const ayarKaydet = (p: { dogallik?: Partial<Dogallik>; hiz?: Partial<Record<Kim, number>> }) => post<SahneAyar>('/api/sahne/ayar', p);
export const hafizaGetir = () => istek<Hafiza>('/api/sahne/hafiza', 'GET');
export type Yer = { bolum: number; alan: string } | { kim: Kim; alan: string };
export const hafizaDuzenle = (yer: Yer, id: string, metin: string) => istek('/api/sahne/hafiza/oge', 'PATCH', { ...yer, id, metin });
export const hafizaSil = (yer: Yer, id: string) => istek('/api/sahne/hafiza/oge', 'DELETE', { ...yer, id });
export const bolumSil = (no: number) => istek(`/api/sahne/hafiza/bolum/${no}`, 'DELETE');
export const kayitBaslat = (slug: string) => post<{ klasor: string }>('/api/sahne/kayit/baslat', { slug });
export const kayitBitir = (d: { klasor: string; sr: number; olaylar: object[]; isaretler: object[] }) => post<{ klasor: string; dosyalar: string[] }>('/api/sahne/kayit/bitir', d);
export async function kayitParca(klasor: string, ad: string, veri: Blob | ArrayBuffer) {
  const r = await fetch(`/api/sahne/kayit/parca?klasor=${encodeURIComponent(klasor)}&ad=${encodeURIComponent(ad)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream', ...(token ? { 'x-jarvis-token': token } : {}) }, body: veri,
  });
  if (!r.ok) throw new Error(`kayıt parçası: HTTP ${r.status}`);
}
export const sesUrl = (kim: Kim, metin: string, kalici = false) => `/api/sahne/ses?kim=${kim}&metin=${encodeURIComponent(metin)}${kalici ? '&kalici=1' : ''}`;

/** Teşhis: panel olayları sunucu konsoluna ([sahne-panel]) */
let tampon: string[] = [];
let zaman: ReturnType<typeof setTimeout> | null = null;
const t0 = performance.now();
export function iz(...a: unknown[]) {
  const satir = a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.info('[sahne]', satir);
  tampon.push(`${((performance.now() - t0) / 1000).toFixed(1)}s ${satir}`);
  zaman ??= setTimeout(() => { const satirlar = tampon; tampon = []; zaman = null; void post('/api/sahne/iz', { satirlar }).catch(() => {}); }, 1000);
}

/** Olay kanalı: App SSE'den gelen 'sahne' olaylarını buraya yazar; panel (tembel yüklenir) bağlanınca birikmişleri alır */
type Dinleyici = (o: SOlay) => void;
let dinleyici: Dinleyici | null = null;
let birikmis: SOlay[] = [];
export function sahneOlayi(o: SOlay) {
  if (o.olay === 'acildi') birikmis = [];
  if (dinleyici) dinleyici(o); else birikmis.push(o);
}
export function sahneDinle(d: Dinleyici | null) {
  dinleyici = d;
  if (d) { const b = birikmis; birikmis = []; b.forEach(d); }
}
