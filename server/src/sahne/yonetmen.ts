// Sahne Modu · yönetmen (saf: ağ ve sesten bağımsız, test edilir). Her turda kimin konuşacağını kurallarla seçer
// (model çağrısı yok, gecikmeye eklediği süre < 1 ms): adıyla seslenilen konuşur; genel soruda en uygun karakter cevap
// verir, ardından en fazla bir karakter karşılık verir; kullanıcı konuşmadan karakterler arası en fazla 3 tur.
// Sesli yönetim komutları da burada tanınır (modele gitmez). Söz kesme, kısa tepki ve espri sınırları burada sayılır.

export type Kim = 'jarvis' | 'ultron' | 'friday';
export type Konusan = Kim | 'kullanici';
export const KIMLER: Kim[] = ['jarvis', 'ultron', 'friday'];

/** Türkçe küçük harf + ASCII katlama ("Şöyle" → "soyle") */
export const kat = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');
/** Özel ada ilgi (-in) ve yönelme (-e) eki okunuşa göre: "Ultron'un", "Deneme'nin", "Jarvis'e", "Deneme'ye", "Friday'e" */
export function ek(ad: string, tur: 'ilgi' | 'yonelme'): string {
  const o = ad.toLocaleLowerCase('tr').replace(/friday$/, 'fraydiy').replace(/^jarvis$/, 'carvis');
  const v = o.match(/[aıoueiöü]/g)?.at(-1) ?? 'e';
  const biter = /[aıoueiöü]$/.test(o);
  if (tur === 'yonelme') return `${ad}'${biter ? 'y' : ''}${'aıou'.includes(v) ? 'a' : 'e'}`;
  const u = 'aı'.includes(v) ? 'ı' : 'ei'.includes(v) ? 'i' : 'ou'.includes(v) ? 'u' : 'ü';
  return `${ad}'${biter ? 'n' : ''}${u}n`;
}
const sade = (s: string) => kat(s).replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Ses tanımanın yazdığı biçimler de ("carvis", "altron", "fraydi"); "cuma" yalnızca cümle başında Friday sayılır */
const AD: Record<Kim, RegExp> = {
  jarvis: /\b(jarvis|carvis|cervis|carviz|jarviz|jervis|carvisi)\b/,
  ultron: /\b(ultron|altron|ultran|ultiron|ultron'?un|ultronn)\b/,
  friday: /\b(friday|fraydi|fraydey|frayday|freyday|fridey|cuma)\b/,
};

/** Metinde adıyla seslenilen ilk katılımcı */
export function hitapEdilen(metin: string, katilimcilar: Kim[]): Kim | null {
  const k = sade(metin);
  let en: { kim: Kim; i: number } | null = null;
  for (const kim of katilimcilar) {
    const m = AD[kim].exec(k);
    if (!m || (m[1] === 'cuma' && m.index !== 0)) continue;
    if (!en || m.index < en.i) en = { kim, i: m.index };
  }
  return en?.kim ?? null;
}

// ---------------------------------------------------------------- Sesli yönetim komutları

export type Komut =
  | { tip: 'soz_ver'; kim: Kim }
  | { tip: 'kisa_kes' }
  | { tip: 'sus' }
  | { tip: 'siradaki_soru' }
  | { tip: 'son_sozler' }
  | { tip: 'unutma' }
  | { tip: 'unut' }
  | { tip: 'kapat' };

/** Sesli komut (modele gitmez). Komut olmayan söz için null. */
export function komutBul(metin: string, katilimcilar: Kim[] = KIMLER): Komut | null {
  const k = sade(metin);
  if (!k) return null;
  const kelime = k.split(' ').length;
  if (/\bsahneyi (kapat|bitir|sonlandir)\b|^sahne (bitti|kapansin)$/.test(k)) return { tip: 'kapat' };
  if (/\b(bunu|onu) unutma\b|^unutma bunu\b/.test(k)) return { tip: 'unutma' };
  if (/\b(bunu|onu) unut\b|^unut (bunu|onu)\b/.test(k) && kelime <= 5) return { tip: 'unut' };
  if (/\bson sozler(i|iniz|inizi)?\b/.test(k) && kelime <= 6) return { tip: 'son_sozler' };
  if (/\b(konuyu degistirelim|konuyu degistir|siradaki soru|sonraki soru|bir sonraki soru|diger soruya gec(elim)?|yeni soruya gec(elim)?)\b/.test(k)) return { tip: 'siradaki_soru' };
  if (/^(kisa kes|kisa kesin|kisa kes lutfen|toparla|toparlayin|toparlayalim)\b/.test(k) && kelime <= 4) return { tip: 'kisa_kes' };
  if (/^(tamam |hey )?(sus|susun|sessiz|sessiz ol|bir dakika sus)$/.test(k)) return { tip: 'sus' };
  const h = hitapEdilen(metin, katilimcilar);
  if (h && kelime <= 6 && /\b(sen ne dusunuyorsun|ne dusunuyorsun|ne dersin|sen ne dersin|cevap ver|sen soyle|soz sende|senin fikrin ne|sen)$/.test(k)) return { tip: 'soz_ver', kim: h };
  return null;
}

// ---------------------------------------------------------------- Söz sırası

/** Konuya göre en uygun karakter (kelime ipuçları; yalnızca katılımcılar) */
const UZMANLIK: Record<Kim, RegExp> = {
  friday: /\b(veri|oran|istatistik|kanit|rakam|sayi|yuzde|arastirma|olc|kac\b|ne kadar|gercekten mi|dogru mu)/,
  ultron: /\b(insanlik|insanlar|insan dogasi|anlam|olum|guc|evrim|tehdit|ahlak|ozgur|kontrol|yok ol|kiyamet|makine|bilinc|tanri|kader)/,
  jarvis: /\b(nasil|oneri|plan|ne yapmali|ne yapalim|tavsiye|adim|cozum|yardim|nereden basla)/,
};

export interface IlkSecim { kim: Kim; neden: 'hitap' | 'konu' | 'sira' }

/**
 * Kullanıcının sözüne ilk cevap veren: 1) adıyla seslenilen; 2) konuya en uygun (ipucu metinde en önce geçen);
 * 3) en uzun süredir konuşmayan katılımcı (sonKonusanlar: eskiden yeniye).
 */
export function ilkKonusan(metin: string, katilimcilar: Kim[], sonKonusanlar: Kim[] = []): IlkSecim {
  const h = hitapEdilen(metin, katilimcilar);
  if (h) return { kim: h, neden: 'hitap' };
  const k = sade(metin);
  let en: { kim: Kim; i: number } | null = null;
  for (const kim of katilimcilar) {
    const m = UZMANLIK[kim].exec(k);
    if (m && (!en || m.index < en.i)) en = { kim, i: m.index };
  }
  if (en) return { kim: en.kim, neden: 'konu' };
  return { kim: enEskiKonusan(katilimcilar, sonKonusanlar), neden: 'sira' };
}

/** Hiç konuşmamış ilk katılımcı; hepsi konuştuysa en eskide konuşan */
export function enEskiKonusan(katilimcilar: Kim[], sonKonusanlar: Kim[]): Kim {
  const hic = katilimcilar.find(k => !sonKonusanlar.includes(k));
  if (hic) return hic;
  return [...katilimcilar].sort((a, b) => sonKonusanlar.lastIndexOf(a) - sonKonusanlar.lastIndexOf(b))[0];
}

/** İki karakter arasında rekabet var mı (söz kesme ve itiraz tepkileri için) */
export const rakipMi = (a: Kim, b: Kim, rekabet: [Kim, Kim][]) => rekabet.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export type Mod = 'genel' | 'hitap' | 'sohbet';

/**
 * Bir karakter konuştuktan sonra sıradaki karakter (yoksa söz kullanıcıya döner):
 * - kullanıcı konuşmadan karakterler arası en fazla `sinir` tur;
 * - genel soruda ilk cevaptan sonra en fazla bir karşılık;
 * - cevap başka bir katılımcıya adıyla seslendiyse o konuşur;
 * - sözü kesilen karakter (oncelik) kesenden sonra dönebilir;
 * - genel soruda adsız da olabilir: olasılıkla rakip karakter karşılık verir.
 */
export function takipci(o: {
  onceki: Kim; cevap: string; katilimcilar: Kim[]; ardisik: number; mod: Mod; sinir: number;
  konusanlar: Kim[]; rekabet: [Kim, Kim][]; olasilik: number; rastgele: number; oncelik?: Kim | null;
}): Kim | null {
  if (o.ardisik >= o.sinir) return null;
  const digerleri = o.katilimcilar.filter(k => k !== o.onceki);
  if (!digerleri.length) return null;
  if (o.oncelik && o.oncelik !== o.onceki && o.katilimcilar.includes(o.oncelik)) return o.oncelik;
  if (o.mod === 'genel' && o.konusanlar.length >= 2) return null;
  const ad = hitapEdilen(o.cevap, digerleri);
  if (ad) return ad;
  if (o.mod === 'hitap') return null;
  if (o.mod === 'sohbet' && o.ardisik >= 2) return null;
  if (o.rastgele >= o.olasilik) return null;
  const konusmamis = digerleri.filter(k => !o.konusanlar.includes(k));
  const aday = konusmamis.length ? konusmamis : digerleri;
  return aday.find(k => rakipMi(k, o.onceki, o.rekabet)) ?? aday[0];
}

// ---------------------------------------------------------------- Sınırlar (dakikada kesme/tepki, espri)

/** Kayan pencere sayacı: son pencereMs içinde en fazla `sinir` olay */
export class Pencere {
  private z: number[] = [];
  constructor(public sinir: number, public pencereMs = 60_000) {}
  izinli(t: number) { this.z = this.z.filter(x => t - x < this.pencereMs); return this.z.length < this.sinir; }
  kaydet(t: number) { this.z.push(t); }
  get sayi() { return this.z.length; }
}

/**
 * Planlı söz kesme: kullanıcı konuşmuyorken, kesilecek konuşma en az iki cümleyse, iki karakter rakipse ve dakikalık
 * sınır izin veriyorsa olasılıkla. (Kullanıcı konuşurken karakterler ASLA araya girmez.)
 */
export function kesmeKarari(o: { t: number; pencere: Pencere; kullaniciKonusuyor: boolean; cumleSayisi: number; rakip: boolean; olasilik: number; rastgele: number }): boolean {
  if (o.kullaniciKonusuyor || o.cumleSayisi < 2 || !o.rakip || !o.pencere.izinli(o.t)) return false;
  return o.rastgele < o.olasilik;
}

export interface Tepki { metin: string; tur: 'katilma' | 'itiraz' | 'notr' }

/** Kısa tepki: dinleyen bir karakter konuşanın sesinin altında tek kelime söyler (dakikada en fazla 2) */
export function tepkiKarari(o: {
  t: number; pencere: Pencere; kullaniciKonusuyor: boolean; konusan: Kim; katilimcilar: Kim[]; rekabet: [Kim, Kim][];
  tepkiler: Record<Kim, Tepki[]>; olasilik: number; rastgele: () => number;
}): { kim: Kim; i: number } | null {
  if (o.kullaniciKonusuyor || !o.pencere.izinli(o.t) || o.rastgele() >= o.olasilik) return null;
  const dinleyen = o.katilimcilar.filter(k => k !== o.konusan && o.tepkiler[k]?.length);
  if (!dinleyen.length) return null;
  const kim = dinleyen[Math.floor(o.rastgele() * dinleyen.length) % dinleyen.length];
  const rakip = rakipMi(kim, o.konusan, o.rekabet);
  const uygun = o.tepkiler[kim].map((t, i) => ({ t, i })).filter(x => x.t.tur === 'notr' || x.t.tur === (rakip ? 'itiraz' : 'katilma'));
  if (!uygun.length) return null;
  return { kim, i: uygun[Math.floor(o.rastgele() * uygun.length) % uygun.length].i };
}

/** Espri sınırı: bir karakter art arda iki turda espri yapmaz; sahne başına en fazla `sinir` espri */
export class EspriSayaci {
  private son: Partial<Record<Kim, boolean>> = {};
  sayi: Partial<Record<Kim, number>> = {};
  constructor(public sinir = 5) {}
  serbest(kim: Kim) { return !this.son[kim] && (this.sayi[kim] ?? 0) < this.sinir; }
  kaydet(kim: Kim, espri: boolean) { this.son[kim] = espri; if (espri) this.sayi[kim] = (this.sayi[kim] ?? 0) + 1; }
}

// ---------------------------------------------------------------- Giriş sesleri

export interface Giris { metin: string; tur: 'notr' | 'itiraz' | 'dusunme' }

/** Giriş seç: itirazda itiraz/nötr, cevapta nötr/düşünme; son kullanılan 4 giriş tekrar edilmez */
export function girisSec(liste: Giris[], durum: 'cevap' | 'itiraz', son: number[], rastgele: number): number {
  const uygun = liste.map((g, i) => ({ g, i })).filter(x => (durum === 'itiraz' ? x.g.tur !== 'dusunme' : x.g.tur !== 'itiraz'));
  const taze = uygun.filter(x => !son.slice(-4).includes(x.i));
  const aday = taze.length ? taze : uygun.length ? uygun : liste.map((g, i) => ({ g, i }));
  return aday[Math.floor(rastgele * aday.length) % aday.length].i;
}
