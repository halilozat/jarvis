// ============================================================================================================
// MOCK · Kod Atölyesi (çekim animasyonu)
// Buradaki HER ŞEY sahtedir: kod gerçekte yazılmaz, testler gerçekte koşmaz. Gerçek editöre geçerken yalnızca bu
// dosya değiştirilecek (dosyalar → canlı yazılan kod, terminal → gerçek test çıktısı, süre → işin gerçek süresi).
// Bileşen (KodAtolyesi.tsx) içerik bilmez; her şeyi buradan okur.
// ============================================================================================================

export interface MockDosya {
  ad: string;
  /** Ekranda harf harf yazılan satırlar (15–25 satır gerçekçi TypeScript) */
  satirlar: string[];
  /** Yazım bitince "… +N satır" ile hızla geçilen kalan kısım */
  kalan: number;
}

export interface KodAtolyesiMock {
  /** MOCK: modül adı (üst çubuk ve dosya ağacı kökü) */
  modul: string;
  klasor: string;
  /** MOCK: toplam süre (ms). Son `terminalMs` terminal çıktısına ayrılır. */
  sureMs: number;
  terminalMs: number;
  /** Kapanış kararması (ms) */
  kapanisMs: number;
  /** "YENİ" rozetinin parlama süresi (ms) */
  rozetMs: number;
  /** Jarvis'in cümleleri (seçili sesle; açılışta önceden hazırlanır) */
  baslangicSozu: string;
  bitisSozu: string;
  /** MOCK: komut satırı ve test çıktısı */
  komut: string;
  terminal: string[];
  dosyalar: MockDosya[];
}

export const MOCK: KodAtolyesiMock = {
  modul: 'YALAN HABER DEDEKTÖRÜ',
  klasor: 'yalan-haber',
  sureMs: 14_000,
  terminalMs: 3_000,
  kapanisMs: 700,
  rozetMs: 4_000,
  baslangicSozu: 'Yalan haber dedektörünü kuruyorum efendim.',
  bitisSozu: 'Dedektör hazır efendim.',
  komut: '$ jarvis modul kur yalan-haber --test',
  terminal: [
    '› derleniyor… 5 dosya · 0 hata',
    '✓ iddia çıkarma (12 test)',
    '✓ kaynak eşleştirme (9 test)',
    '✓ doğrulama kuralları (18 test)',
    '✓ 30/30 test geçti',
    '● modül etkin: yalan-haber',
  ],
  dosyalar: [
    {
      ad: 'iddiaCikar.ts',
      kalan: 184,
      satirlar: [
        "import type { Tweet } from '../x/tipler';",
        '',
        '/** Bir tweetten doğrulanabilir iddiaları ayıklar */',
        'export interface Iddia {',
        '  metin: string;',
        "  tur: 'sayi' | 'alinti' | 'olay' | 'gorsel';",
        '  ozne?: string;',
        '  sayi?: number;',
        '}',
        '',
        'const SAYI = /(\\d+(?:[.,]\\d+)?)\\s*(bin|milyon|milyar|%)?/i;',
        "const ALINTI = /[\"“](.{12,}?)[\"”]\\s*(dedi|diyor|açıkladı)/i;",
        '',
        'export function iddiaCikar(t: Tweet): Iddia[] {',
        '  const cumleler = t.metin.split(/(?<=[.!?])\\s+/);',
        '  const out: Iddia[] = [];',
        '  for (const c of cumleler) {',
        "    if (ALINTI.test(c)) out.push({ metin: c, tur: 'alinti' });",
        "    else if (SAYI.test(c)) out.push({ metin: c, tur: 'sayi', sayi: sayiOku(c) });",
        "    else if (olayFiili(c)) out.push({ metin: c, tur: 'olay' });",
        '  }',
        "  if (t.gorsel) out.push({ metin: t.gorselNotu ?? '', tur: 'gorsel' });",
        '  return out.filter(i => i.metin.length > 15);',
        '}',
      ],
    },
    {
      ad: 'kaynaklar.ts',
      kalan: 96,
      satirlar: [
        '/** Doğrulama için güvenilir veri kaynakları */',
        'export interface Kaynak {',
        '  ad: string;',
        '  adres: string;',
        "  tur: 'dogrulama' | 'resmi' | 'arsiv';",
        '  guven: number;',
        '}',
        '',
        'export const KAYNAKLAR: Kaynak[] = [',
        "  { ad: 'Teyit', adres: 'teyit.org', tur: 'dogrulama', guven: 0.95 },",
        "  { ad: 'Malumatfuruş', adres: 'malumatfurus.org', tur: 'dogrulama', guven: 0.93 },",
        "  { ad: 'TÜİK', adres: 'data.tuik.gov.tr', tur: 'resmi', guven: 0.9 },",
        "  { ad: 'Resmî Gazete', adres: 'resmigazete.gov.tr', tur: 'resmi', guven: 0.97 },",
        "  { ad: 'İnternet Arşivi', adres: 'web.archive.org', tur: 'arsiv', guven: 0.85 },",
        '];',
        '',
        'export async function kaynakAra(iddia: string): Promise<Bulgu[]> {',
        '  const sorgu = anahtarKelimeler(iddia).join(" ");',
        '  const sonuc = await Promise.all(KAYNAKLAR.map(k => ara(k, sorgu)));',
        '  return sonuc.flat().sort((a, b) => b.benzerlik - a.benzerlik).slice(0, 5);',
        '}',
      ],
    },
    {
      ad: 'dogrula.ts',
      kalan: 212,
      satirlar: [
        "import { kaynakAra } from './kaynaklar';",
        "import type { Iddia } from './iddiaCikar';",
        '',
        "export type Etiket = 'VERİYLE ÇELİŞİYOR' | 'UYUMLU' | 'DOĞRULANAMADI';",
        '',
        'export interface Hukum { etiket: Etiket; guven: number; kanit: string[] }',
        '',
        'export async function dogrula(i: Iddia): Promise<Hukum> {',
        '  const bulgular = await kaynakAra(i.metin);',
        "  if (!bulgular.length) return { etiket: 'DOĞRULANAMADI', guven: 0, kanit: [] };",
        '',
        '  const celisen = bulgular.filter(b => b.yon === -1);',
        '  const destek = bulgular.filter(b => b.yon === 1);',
        '  const guven = agirlikliOrtalama(bulgular.map(b => b.kaynak.guven * b.benzerlik));',
        '',
        '  if (celisen.length > destek.length && guven > 0.7)',
        "    return { etiket: 'VERİYLE ÇELİŞİYOR', guven, kanit: celisen.map(b => b.url) };",
        '  if (destek.length && guven > 0.6)',
        "    return { etiket: 'UYUMLU', guven, kanit: destek.map(b => b.url) };",
        "  return { etiket: 'DOĞRULANAMADI', guven, kanit: [] };",
        '}',
      ],
    },
    {
      ad: 'damga.ts',
      kalan: 73,
      satirlar: [
        "import type { Etiket } from './dogrula';",
        '',
        'const RENK: Record<Etiket, string> = {',
        "  'VERİYLE ÇELİŞİYOR': '#ff3347',",
        "  'UYUMLU': '#2bd96b',",
        "  'DOĞRULANAMADI': '#ffa31a',",
        '};',
        '',
        '/** Tweetin üstüne döndürülmüş mühür basar */',
        'export function damgala(tweet: HTMLElement, etiket: Etiket, alt: string) {',
        "  const d = document.createElement('div');",
        "  d.className = 'jarvis-damga';",
        '  d.style.setProperty("--renk", RENK[etiket]);',
        '  d.innerHTML = `<b>${etiket}</b><small>${alt}</small>`;',
        "  d.animate([{ transform: 'scale(2.4) rotate(-14deg)', opacity: 0 },",
        "             { transform: 'scale(1) rotate(-14deg)', opacity: 1 }],",
        "            { duration: 320, easing: 'cubic-bezier(.2,1.6,.4,1)' });",
        '  tweet.append(d);',
        '}',
      ],
    },
    {
      ad: 'index.ts',
      kalan: 58,
      satirlar: [
        "import { iddiaCikar } from './iddiaCikar';",
        "import { dogrula } from './dogrula';",
        "import { damgala } from './damga';",
        '',
        'export const modul = {',
        "  ad: 'yalan-haber',",
        "  komutlar: [/yalan haber\\w* (bul|tara|avla)/i],",
        '  async calis(tweetler: Tweet[], ekran: Ekran) {',
        '    for (const t of tweetler) {',
        '      for (const iddia of iddiaCikar(t)) {',
        '        const h = await dogrula(iddia);',
        "        if (h.etiket !== 'UYUMLU') damgala(ekran.tweet(t.id), h.etiket, kaynakNotu(h));",
        "        jarvis.soyle(ozetle(iddia, h));",
        '      }',
        '    }',
        '  },',
        '};',
        '',
        'jarvis.modulEkle(modul);',
      ],
    },
  ],
};
