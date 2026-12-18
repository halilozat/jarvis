// Sahne Modu · bölüm dosyaları, alıntı listesi ve ayarlar. Yeni bölüm = server/data/sahne/bolumler/<slug>.json
// (kod değişmez). Veri klasörü git'e girmez (repo herkese açık); ilk açılışta örnek bölüm ve örnek alıntı listesi
// server/config'ten kopyalanır.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Alinti } from './metin.js';
import { KIMLER, type Giris, type Kim, type Tepki } from './yonetmen.js';

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const VERI = () => process.env.SAHNE_DATA || path.join(KOK, 'data', 'sahne');
export const dizinler = () => ({
  bolumler: path.join(VERI(), 'bolumler'),
  hafiza: path.join(VERI(), 'hafiza'),
  kayitlar: path.join(VERI(), 'kayitlar'),
  alintilar: path.join(VERI(), 'alintilar.json'),
  ayar: path.join(VERI(), 'ayar.json'),
});

export interface Bolum {
  baslik: string;
  konu: string;
  katilimcilar: Kim[];
  sorular: string[];
  acilis_cumlesi?: string;
  sure_hedefi_dk: number;
  /** Açılıştan sonra ilk soru kendiliğinden sorulur (kullanıcının yazdığı konu) */
  otomatik_basla?: boolean;
}

/** Bölüm JSON'unu doğrula (eksik alanlar varsayılanla dolar; hatalıysa açıklamalı hata) */
export function bolumDogrula(j: any): Bolum {
  if (!j || typeof j !== 'object') throw new Error('bölüm dosyası bir JSON nesnesi olmalı');
  const baslik = String(j.baslik ?? '').trim();
  if (!baslik) throw new Error('"baslik" boş');
  const katilimcilar = (Array.isArray(j.katilimcilar) ? j.katilimcilar : KIMLER).map((x: unknown) => String(x).toLowerCase()).filter((x: string): x is Kim => (KIMLER as string[]).includes(x));
  if (!katilimcilar.length) throw new Error('"katilimcilar" en az bir karakter içermeli: jarvis, ultron, friday');
  const sorular = Array.isArray(j.sorular) ? j.sorular.map((s: unknown) => String(s).trim()).filter(Boolean) : [];
  const sure = Number(j.sure_hedefi_dk);
  return {
    baslik,
    konu: String(j.konu ?? baslik).trim(),
    katilimcilar: [...new Set(katilimcilar)] as Kim[],
    sorular,
    ...(typeof j.acilis_cumlesi === 'string' && j.acilis_cumlesi.trim() ? { acilis_cumlesi: j.acilis_cumlesi.trim() } : {}),
    sure_hedefi_dk: Number.isFinite(sure) && sure > 0 ? sure : 15,
    ...(j.otomatik_basla === true ? { otomatik_basla: true } : {}),
  };
}

const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', i̇: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
/** Başlıktan dosya adı: küçük harf, Türkçe harfler sadeleşir, boşluk ve işaretler tire olur */
export function slugYap(s: string): string {
  const t = s.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]|i̇/g, c => TR[c] ?? c).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
  return t || 'konu';
}

/** Kullanıcının seçim ekranında yazdığı konu: yeni bölüm dosyası (aynı ad varsa -2, -3…); slug döner */
export function ozelBolumYaz(o: { baslik: string; sorular?: string[]; katilimcilar?: string[] }): string {
  const baslik = String(o.baslik ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!baslik) throw new Error('konu boş');
  const sorular = [baslik, ...(o.sorular ?? []).map(x => String(x).replace(/\s+/g, ' ').trim().slice(0, 300))].filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 12);
  const bolum = bolumDogrula({
    baslik, konu: baslik, sorular,
    katilimcilar: o.katilimcilar?.length ? o.katilimcilar : KIMLER,
    acilis_cumlesi: 'Hoş geldiniz efendim. Bugün masadaki konu sizin sorunuz.',
    sure_hedefi_dk: 15, otomatik_basla: true,
  });
  const d = dizinler().bolumler;
  fs.mkdirSync(d, { recursive: true });
  const kok = slugYap(baslik);
  let slug = kok;
  for (let i = 2; fs.existsSync(path.join(d, `${slug}.json`)); i++) slug = `${kok.slice(0, 46)}-${i}`;
  fs.writeFileSync(path.join(d, `${slug}.json`), JSON.stringify(bolum, null, 2));
  return slug;
}

const slugGecerli = (s: string) => /^[a-z0-9][a-z0-9-]{0,80}$/.test(s);

/** İlk açılış: örnek bölüm ve örnek alıntı listesi */
export function ilkKurulum() {
  const d = dizinler();
  fs.mkdirSync(d.bolumler, { recursive: true });
  if (!fs.readdirSync(d.bolumler).some(f => f.endsWith('.json'))) fs.copyFileSync(path.join(KOK, 'config', 'sahne-ornek-bolum.json'), path.join(d.bolumler, 'ornek-yapay-zeka.json'));
  if (!fs.existsSync(d.alintilar)) fs.copyFileSync(path.join(KOK, 'config', 'sahne-alintilar.json'), d.alintilar);
}

export interface BolumOzetBilgi { slug: string; bolum?: Bolum; hata?: string }
export function bolumListesi(): BolumOzetBilgi[] {
  const d = dizinler().bolumler;
  let dosyalar: string[] = [];
  try { dosyalar = fs.readdirSync(d).filter(f => f.endsWith('.json')).sort(); } catch { return []; }
  return dosyalar.map(f => {
    const slug = f.replace(/\.json$/, '');
    if (!slugGecerli(slug)) return { slug, hata: 'dosya adı yalnızca küçük harf, rakam ve tire içermeli' };
    try { return { slug, bolum: bolumDogrula(JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))) }; }
    catch (e) { return { slug, hata: (e as Error).message }; }
  });
}
export function bolumOku(slug: string): Bolum {
  if (!slugGecerli(slug)) throw new Error('geçersiz bölüm adı');
  return bolumDogrula(JSON.parse(fs.readFileSync(path.join(dizinler().bolumler, `${slug}.json`), 'utf8')));
}

/** Kaynağı doğrulanmış alıntılar (söz, sahibi, kaynak ve url'si olanlar) */
export function alintilar(): Alinti[] {
  try {
    const j = JSON.parse(fs.readFileSync(dizinler().alintilar, 'utf8'));
    return (Array.isArray(j) ? j : []).filter((a: any) => a && typeof a['söz'] === 'string' && a.sahibi && a.kaynak && /^https?:\/\//.test(String(a.url ?? '')));
  } catch { return []; }
}

// ---------------------------------------------------------------- Ayarlar

export interface KarakterAyar { ad: string; renk: string; hitap: string; hiz: number; girisler: Giris[]; tepkiler: Tepki[]; yedek: string }
export interface Dogallik { espri: number; kesme: number; tepki: number; atif: number }
export interface SahneAyar {
  karakterler: Record<Kim, KarakterAyar>;
  rekabet: [Kim, Kim][];
  dogallik: Dogallik;
  sinirlar: { cumle: number; ardisik_karakter: number; kesme_dakika: number; tepki_dakika: number; espri_sahne: number; baglam_tur: number; ozet_aralik: number };
}

const sinirla = (x: unknown, a: number, b: number, v: number) => { const n = Number(x); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : v; };

/** config/sahne.json + kullanıcının arayüzden değiştirdiği doğallık ve hız ayarları ({{kullanici}} doldurulur) */
export function ayarOku(): SahneAyar {
  const a: SahneAyar = JSON.parse(fs.readFileSync(process.env.SAHNE_AYAR || path.join(KOK, 'config', 'sahne.json'), 'utf8'));
  let k: { dogallik?: Partial<Dogallik>; hiz?: Partial<Record<Kim, number>> } = {};
  try { k = JSON.parse(fs.readFileSync(dizinler().ayar, 'utf8')); } catch { /* varsayılan */ }
  const ad = kullaniciAdi();
  const doldur = (s: string) => s.replace(/\{\{kullanici\}\}/g, ad);
  for (const kim of KIMLER) {
    const c = a.karakterler[kim];
    c.hitap = doldur(c.hitap);
    c.girisler = c.girisler.map(g => ({ ...g, metin: doldur(g.metin) }));
    c.tepkiler = c.tepkiler.map(t => ({ ...t, metin: doldur(t.metin) }));
    c.yedek = doldur(c.yedek);
    c.hiz = sinirla(k.hiz?.[kim], 0.7, 1.2, c.hiz);
  }
  for (const x of ['espri', 'kesme', 'tepki', 'atif'] as const) a.dogallik[x] = sinirla(k.dogallik?.[x], 0, 1, a.dogallik[x]);
  return a;
}
export function ayarKaydet(p: { dogallik?: Partial<Dogallik>; hiz?: Partial<Record<Kim, number>> }) {
  let k: any = {};
  try { k = JSON.parse(fs.readFileSync(dizinler().ayar, 'utf8')); } catch { /* yok */ }
  const yeni = { dogallik: { ...k.dogallik, ...p.dogallik }, hiz: { ...k.hiz, ...p.hiz } };
  fs.mkdirSync(VERI(), { recursive: true });
  fs.writeFileSync(dizinler().ayar, JSON.stringify(yeni, null, 2));
  return ayarOku();
}

/** Ekranda ve konuşmalarda kullanıcının adı: .env USER_NAME (repoya kişisel ad girmez) */
export const kullaniciAdi = () => process.env.USER_NAME?.trim() || 'Sunucu';
