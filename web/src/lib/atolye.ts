// Kod Atölyesi (gerçek): komut tanıma, eklenen modüllerin eşleşmesi ve ekrandaki oynatıcı. Saf mantık (Node'da test edilir).
// Sunucu olayları (plan, dosya, test, onay…) sırayla oynatılır: dosya içeriği harf harf yazılır; sunucu önde gitse de
// ekran sırayı bozmaz, birikme olunca hızlanır.
import { fold } from './fold';

// ---------------------------------------------------------------- Komutlar

// "Jarvis kendine döviz kuru özelliği ekle", "kendine hava durumu modülü yaz", "şu özelliği ekle: …",
// "kendine yalan haberleri çürüten bir modül kodla", "yalan haber dedektörünü kur"
const KENDINE = /\bkendi(ne|ni|n icin)\b/;
const YETENEK = /\b(ozelli[kg]\w*|modul\w*|yetene[kg]\w*|beceri\w*|fonksiyon\w*|eklenti\w*|dedektor\w*|detektor\w*)\b/;
// Emir kipi (geçmiş zaman sorusu değil: "ekledin mi", "kodladın mı", "kurdun mu")
const YAP = /\b(ekle(?!n?d[iı]|di)\w*|kodla(?!d[iı]|n)\w*|yaz(?!d[iı]|il)\w*|kur(?!d[uü]|ul?d)\w*|gelistir(?!d|il)\w*|olustur(?!d|ul)\w*|insa et\w*|kazandir\w*|ogren\w*)\b/;

export function ozellikEkleKomutu(metin: string): boolean {
  const t = fold(metin);
  if (!t || !YAP.test(t)) return false;
  // "ekledin mi", "kurdun mu", "eklendi mi": geçmiş zaman sorusu, istek değil ("kurar mısın" istektir)
  if (/\b\w+(di|du|ti|tu)(n|niz|k)?\s+m[iu]\b/.test(t)) return false;
  // "kendine … ekle/kodla" (özellik sözcüğü olmasa da: "kendine döviz kuru söylemeyi öğren")
  if (KENDINE.test(t)) return YETENEK.test(t) || /\b(ekle|kodla|ogren|gelistir)\w*\b/.test(t);
  // "yeni bir özellik ekle: …", "yalan haber dedektörünü kur", "takvim modülü yaz"
  return YETENEK.test(t);
}

/** Onay bekleyen modül için cevap */
export function onayKarari(metin: string): 'onayla' | 'iptal' | null {
  const t = fold(metin).replace(/^jarvis\s+/, '');
  if (/\b(hayir|iptal\w*|vazgec\w*|istemiyorum|gerek yok|sil|durdur\w*|etme)\b/.test(t)) return 'iptal';
  if (/^(evet|onay\w*|etkinlestir\w*|ekle|yukle|tamam|olur|kabul\w*|aktif et|ac)\b/.test(t)) return 'onayla';
  return null;
}

/** Çalışırken durdurma */
export const atolyeDurdurKomutu = (metin: string) => /\b(iptal\w*|durdur\w*|vazgec\w*|dur)\b/.test(fold(metin));

export interface ModulBilgisi {
  ad: string;
  baslik: string;
  aciklama: string;
  komutlar: { source: string; flags: string }[];
  ornekler: string[];
  eklendi: string;
}

const derlenmis = new Map<string, RegExp | null>();
function kalip(k: { source: string; flags: string }): RegExp | null {
  const anahtar = `${k.flags}/${k.source}`;
  if (!derlenmis.has(anahtar)) { try { derlenmis.set(anahtar, new RegExp(k.source, k.flags.replace(/[gy]/g, ''))); } catch { derlenmis.set(anahtar, null); } }
  return derlenmis.get(anahtar)!;
}

/** Sözü yakalayan ilk modül (sonradan eklenen önce: güncel yetenek kazanır) */
export function modulEslestir(moduller: ModulBilgisi[], metin: string): ModulBilgisi | null {
  const t = fold(metin);
  if (!t) return null;
  for (const m of [...moduller].reverse()) if (m.komutlar.some(k => kalip(k)?.test(t))) return m;
  return null;
}

/** "döviz kuru modülünü kaldır / sil" */
export function modulKaldirKomutu(moduller: ModulBilgisi[], metin: string): ModulBilgisi | null {
  const t = fold(metin);
  if (!/\bmodul\w*\b.*\b(kaldir|sil|cikar)\w*\b/.test(t) || /\b(mi|mu)\b\s*$/.test(t)) return null;
  return moduller.find(m => t.includes(fold(m.baslik)) || t.includes(m.ad.replace(/-/g, ' '))) ?? null;
}

// ---------------------------------------------------------------- Oynatıcı

export interface AtolyeOlay { type: 'atolye'; id: string; konusan: string; sira: number; adim: string; [k: string]: unknown }
export type Asama = 'basladi' | 'planliyor' | 'yaziyor' | 'test' | 'onay' | 'etkin' | 'iptal' | 'hata' | 'vazgecti';
export interface TerminalSatiri { metin: string; tur: 'not' | 'ok' | 'hata' | 'komut' | 'soluk' }

export interface Oynatici {
  /** Kaç olay oynatıldı (olaylar dizisinde) */
  islenen: number;
  /** Arada beklenecek süre (ms) */
  bekle: number;
  istek: string;
  baslik: string;
  ad: string;
  dosyalar: string[];
  icerik: Record<string, string>;
  /** Dosyanın ekranda yazılmış harf sayısı */
  gorunen: Record<string, number>;
  aktif: string | null;
  terminal: TerminalSatiri[];
  asama: Asama;
  dusunuyor: boolean;
  ornekler: string[];
  guncelleme: boolean;
  testSayisi: number;
  hataSoylendi: boolean;
  planSoylendi: boolean;
  /** Bitti (etkin/iptal/hata/vazgeçti oynatıldı) */
  bitti: boolean;
}

export const yeniOynatici = (): Oynatici => ({
  islenen: 0, bekle: 0, istek: '', baslik: '', ad: '', dosyalar: [], icerik: {}, gorunen: {}, aktif: null, terminal: [],
  asama: 'basladi', dusunuyor: true, ornekler: [], guncelleme: false, testSayisi: 0, hataSoylendi: false, planSoylendi: false, bitti: false,
});

const ortakOnek = (a: string, b: string) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
const TEMEL_HIZ = 240; // harf/sn

export interface Adim { d: Oynatici; soz: string[]; harf: number }

function terminal(d: Oynatici, s: TerminalSatiri) { d.terminal = [...d.terminal.slice(-40), s]; }

/** Tek olayı uygular (anında); söylenecek cümleleri döndürür */
function uygula(d: Oynatici, o: AtolyeOlay, soz: string[]) {
  const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  switch (o.adim) {
    case 'basladi':
      d.istek = s('istek');
      d.asama = 'planliyor';
      terminal(d, { metin: `$ jarvis kendine-ekle "${d.istek}"`, tur: 'komut' });
      break;
    case 'dusunuyor': d.dusunuyor = true; break;
    case 'not': d.dusunuyor = false; terminal(d, { metin: `› ${s('metin')}`, tur: 'not' }); d.bekle = 250; break;
    case 'plan':
      d.baslik = s('baslik'); d.ad = s('ad');
      d.dosyalar = Array.isArray(o.dosyalar) ? (o.dosyalar as string[]) : d.dosyalar;
      if (d.asama === 'planliyor') d.asama = 'yaziyor';
      if (!d.planSoylendi && d.baslik) { d.planSoylendi = true; soz.push(`${d.baslik} modülünü yazıyorum efendim.`); }
      break;
    case 'dosya': {
      const yol = s('yol'), yeni = s('icerik');
      const eski = d.icerik[yol] ?? '';
      d.icerik = { ...d.icerik, [yol]: yeni };
      // Yeniden yazılan dosya: değişmeyen baş kısım hazır, değişiklikten itibaren yazılır
      d.gorunen = { ...d.gorunen, [yol]: Math.min(ortakOnek(eski, yeni), d.gorunen[yol] ?? 0) };
      if (!d.dosyalar.includes(yol)) d.dosyalar = [...d.dosyalar, yol];
      d.aktif = yol; d.dusunuyor = false;
      if (d.asama !== 'yaziyor') d.asama = 'yaziyor';
      break;
    }
    case 'test':
      if (o.durum === 'basladi') { d.asama = 'test'; d.testSayisi++; terminal(d, { metin: `$ jarvis modul test ${d.ad || ''}`.trim(), tur: 'komut' }); d.bekle = 200; }
      else if (o.durum === 'adim') { terminal(d, { metin: `  › ${s('metin')}`, tur: 'soluk' }); d.bekle = 260; }
      else {
        const satirlar = Array.isArray(o.satirlar) ? (o.satirlar as string[]) : [];
        for (const m of satirlar.slice(0, 10)) terminal(d, { metin: m, tur: m.startsWith('✗') ? 'hata' : 'ok' });
        d.bekle = 500;
        if (!o.basarili && !d.hataSoylendi) { d.hataSoylendi = true; soz.push('Bir hata buldum, düzeltiyorum efendim.'); }
      }
      break;
    case 'onay': {
      d.asama = 'onay'; d.dusunuyor = false;
      d.baslik = s('baslik') || d.baslik; d.ad = s('ad') || d.ad;
      d.ornekler = Array.isArray(o.ornekler) ? (o.ornekler as string[]) : [];
      d.guncelleme = !!o.guncelleme;
      terminal(d, { metin: `● ${d.ad} hazır · onay bekleniyor`, tur: 'ok' });
      soz.push(d.guncelleme
        ? `${d.baslik} modülünün yeni sürümü hazır efendim. Testler geçti. Eskisinin yerine geçsin mi?`
        : `${d.baslik} modülü hazır efendim. Testler geçti. Etkinleştireyim mi?`);
      break;
    }
    case 'etkin':
      d.asama = 'etkin'; d.bitti = true; d.dusunuyor = false;
      d.ornekler = Array.isArray(o.ornekler) ? (o.ornekler as string[]) : d.ornekler;
      terminal(d, { metin: `● modül etkin: ${d.ad}`, tur: 'ok' });
      soz.push(d.ornekler[0] ? `Etkinleştirdim efendim. Artık "${d.ornekler[0]}" diyebilirsiniz.` : 'Etkinleştirdim efendim.');
      break;
    case 'iptal':
      d.asama = 'iptal'; d.bitti = true; d.dusunuyor = false;
      terminal(d, { metin: '✗ iptal edildi, taslak atıldı', tur: 'hata' });
      if (o.neden !== 'zaman aşımı') soz.push('İptal ettim efendim.');
      break;
    case 'vazgecti':
      d.asama = 'vazgecti'; d.bitti = true; d.dusunuyor = false;
      terminal(d, { metin: `✗ ${s('metin')}`, tur: 'hata' });
      soz.push(`Bunu şu an ekleyemiyorum efendim. ${s('metin')}`);
      break;
    case 'hata':
      d.asama = 'hata'; d.bitti = true; d.dusunuyor = false;
      terminal(d, { metin: `✗ ${s('metin')}`, tur: 'hata' });
      soz.push('Bu özelliği yazamadım efendim, bir hata oluştu.');
      break;
  }
}

/** dt kadar ilerlet: önce aktif dosyanın yazımı, sonra sıradaki olaylar */
export function ilerle(onceki: Oynatici, olaylar: AtolyeOlay[], dt: number): Adim {
  const d: Oynatici = { ...onceki };
  const soz: string[] = [];
  let harf = 0;
  let butce = dt;
  for (let guvenlik = 0; guvenlik < 200 && butce > 0; guvenlik++) {
    if (d.bekle > 0) { const x = Math.min(d.bekle, butce); d.bekle -= x; butce -= x; continue; }
    const aktif = d.aktif;
    if (aktif && (d.gorunen[aktif] ?? 0) < d.icerik[aktif].length) {
      // Kuyrukta bekleyen dosya varsa hızlan (ekran sunucunun çok gerisinde kalmasın)
      const bekleyen = olaylar.slice(d.islenen).filter(o => o.adim === 'dosya').length;
      const hiz = TEMEL_HIZ * (1 + bekleyen) / 1000;
      const kalan = d.icerik[aktif].length - (d.gorunen[aktif] ?? 0);
      const n = Math.min(kalan, Math.max(1, Math.floor(butce * hiz)));
      d.gorunen = { ...d.gorunen, [aktif]: (d.gorunen[aktif] ?? 0) + n };
      harf += n;
      butce -= n / hiz;
      continue;
    }
    if (d.islenen >= olaylar.length) break;
    uygula(d, olaylar[d.islenen], soz);
    d.islenen++;
  }
  return { d, soz, harf };
}

const ASAMA_YAZI: Record<Asama, string> = {
  basladi: 'BAŞLIYOR', planliyor: 'PLANLANIYOR', yaziyor: 'KODLANIYOR', test: 'TEST EDİLİYOR', onay: 'ONAY BEKLİYOR',
  etkin: 'ETKİN', iptal: 'İPTAL EDİLDİ', hata: 'HATA', vazgecti: 'YAPILAMADI',
};
export const asamaYazisi = (a: Asama) => ASAMA_YAZI[a];

/** İlerleme yüzdesi (gösterim için) */
export function yuzde(d: Oynatici): number {
  if (d.asama === 'onay' || d.asama === 'etkin') return 100;
  if (d.asama === 'basladi' || d.asama === 'planliyor') return d.baslik ? 6 : 3;
  const n = Math.max(1, d.dosyalar.length);
  const yazim = d.dosyalar.reduce((t, f) => t + (d.icerik[f] ? (d.gorunen[f] ?? 0) / d.icerik[f].length : 0), 0) / n;
  const test = d.asama === 'test' ? 8 : 0;
  return Math.min(96, Math.round(6 + yazim * 74 + test + Math.min(8, (d.testSayisi - 1) * 4)));
}
