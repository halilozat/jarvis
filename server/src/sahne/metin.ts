// Sahne Modu · metin süzgeçleri (saf, test edilir): model çıktısındaki gizli etiketler, uydurma alıntıların
// yumuşatılması, hafızada olmayan geçmişe atfın yakalanması ve giriş sesiyle cevabın uyumu.
import { cumleler } from '../toplanti/oturum.js';
import { kat, type Giris } from './yonetmen.js';

export { cumleler };

// ---------------------------------------------------------------- Etiketler

/** Model çıktısı → seslendirilecek metin: [espri], [SIRA:…] etiketleri, markdown ve "Ad:" öneki temizlenir.
 *  [bölüm: N] etiketleri cümle bazında işlendiği için korunur. Akış sırasında yarım kalan etiket başı da atılır. */
export function hamTemizle(s: string): { metin: string; espri: boolean } {
  const espri = /\[\s*espr[iı]\s*\]/i.test(s);
  const metin = s
    .replace(/\[\s*espr[iı]\s*\]/gi, '')
    .replace(/\[\s*s[ıi]ra\s*:[^\]]*\]?/gi, '')
    .replace(/\[(?![^\]]*\])[^\]]{0,14}$/, '') // akışta yarım kalan "[bö"
    .replace(/[*_#`>]/g, '')
    .replace(/^\s*[-•]\s*/gm, '')
    .replace(/^\s*(Jarvis|Ultron|Friday)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { metin, espri };
}

/** Cümledeki [bölüm: N] etiketi: etiketsiz metin ve bölüm numarası */
export function bolumEtiketi(c: string): { metin: string; bolum: number | null } {
  let bolum: number | null = null;
  const metin = c.replace(/\[\s*b[öo]l[üu]m\s*:?\s*(\d+)\s*\]/gi, (_m, n) => { bolum = Number(n); return ''; }).replace(/\s+([.,!?…])/g, '$1').replace(/\s+/g, ' ').trim();
  return { metin, bolum };
}

// ---------------------------------------------------------------- Benzerlik

const DURAK = new Set(['ve', 'ile', 'ama', 'fakat', 'bir', 'bu', 'şu', 'o', 'da', 'de', 'mi', 'mı', 'mu', 'mü', 'için', 'gibi', 'çok', 'daha', 'en', 'ne', 'ki', 'ben', 'sen', 'biz', 'siz', 'onlar', 'bence', 'yani', 'şey', 'evet', 'hayır', 'olarak', 'kadar', 'sonra', 'önce', 'geçen', 'bölüm', 'bölümde', 'sefer', 'demiştin', 'demiştim', 'söylemiştin',
  'efendim', 'patron', 'insan', 'jarvis', 'ultron', 'friday', 'bunu', 'şunu', 'onun', 'şimdi', 'aslında', 'gerçekten', 'hatırlarsan', 'hatırlıyor', 'musun', 'daha']);
/** İçerik kelimeleri (5 harflik köke indirgenmiş): Türkçe eklerden bağımsız kaba eşleşme */
export function kokler(s: string): Set<string> {
  const out = new Set<string>();
  for (const w of s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)) {
    if (w.length < 4 || DURAK.has(w)) continue;
    out.add(kat(w).slice(0, 5));
  }
  return out;
}
export function ortak(a: Set<string>, b: Set<string>) { let n = 0; for (const x of a) if (b.has(x)) n++; return n; }
/** Kelime örtüşmesi 0..1 (küçük kümeye göre) */
export function benzerlik(a: string, b: string): number {
  const x = kokler(a), y = kokler(b);
  if (!x.size || !y.size) return sadeEsit(a, b) ? 1 : 0;
  return ortak(x, y) / Math.min(x.size, y.size);
}
const sadeEsit = (a: string, b: string) => kat(a).replace(/[^\p{L}\p{N}]+/gu, '') === kat(b).replace(/[^\p{L}\p{N}]+/gu, '');

// ---------------------------------------------------------------- Alıntılar

export interface Alinti { söz: string; sahibi: string; kaynak: string; url: string }

const TIRNAK = /["“”«»„]([^"“”«»„]{6,240})["“”«»„]/;
const ATIF = /(dedi[gğ]i gibi|s[öo]yledi[gğ]i gibi|demi[sş]ti?|der ki|derdi|diyor|s[öo]ylemi[sş]|s[öo]z[üu]yle|s[öo]z[üu]d[üu]r|yazm[ıi][sş]|buyurmu[sş]|\b[A-ZÇĞİÖŞÜ][\p{L}]+['’](n?[ıiuü]n|n?[ıiuü]n s[öo]z[üu])\b|\b[A-ZÇĞİÖŞÜ][\p{L}]+\s*:\s*["“«])/u;

/**
 * Bir kişiye atfedilen tırnaklı söz alıntı listesinde yoksa yumuşatılır: tırnak ve isim kalkar, fikir "bir düşünürün
 * dediği gibi" diye kendi cümlesiyle aktarılır. Listedeki söz (ya da atıfsız tırnak) olduğu gibi kalır.
 */
export function alintiYumusat(cumle: string, liste: Alinti[]): string {
  const m = TIRNAK.exec(cumle);
  // Atıf fiili olan ve en az üç kelimelik tırnak bir alıntıdır ("akıllı" gibi tek kelimelik vurgu değil)
  if (!m || !ATIF.test(cumle) || m[1].trim().split(/\s+/).length < 3) return cumle;
  const soz = m[1].trim();
  if (liste.some(a => benzerlik(a.söz, soz) >= 0.8 && kokler(soz).size <= kokler(a.söz).size + 2)) return cumle;
  const ic = soz.replace(/[.!?…]+$/, '');
  const son = /[?]$/.test(cumle.trim()) ? '?' : '.';
  return `Bir düşünürün dediği gibi, ${ic.charAt(0).toLocaleLowerCase('tr')}${ic.slice(1)}${son}`;
}

// ---------------------------------------------------------------- Geçmişe atıf

/** Önceki bölümlere/konuşmalara atıf kalıpları ("az önce", "biraz önce" bu sahneye aittir, sayılmaz) */
const GECMIS = /\b(gecen (bolum|sefer|hafta|konusma|program)|onceki bolum|bir onceki (bolum|sefer)|daha once (konusmustuk|demistin|demistim|soylemistin|soylemistim|tartismistik)|hatirlarsan|hatirliyor musun|gecen sefer|o zaman (demistin|soylemistin)|gecenlerde (konusmustuk|demistin))/;

export interface GecmisBaglam {
  /** Kalıcı hafızadaki bölümler: numara ve hafızadaki metinleri */
  bolumler: { no: number; metin: string }[];
  /** Bu sahnede şimdiye kadar söylenenler (sahne içi atıf geçerlidir) */
  sahne: string[];
}
export type GecmisSonuc = { durum: 'yok' } | { durum: 'tamam'; bolum: number | null } | { durum: 'uydurma'; neden: string };

/**
 * Cümle geçmişe atıf yapıyor mu ve bu atıf hafızada gerçekten var mı?
 * - [bölüm: N] etiketi: N hafızada varsa geçerli, yoksa uydurma.
 * - Etiketsiz "geçen bölümde…" gibi kalıplar: içerik kelimeleri hafızadaki bir bölümle (ya da bu sahneyle) en az iki
 *   kökte örtüşüyorsa geçerli (en iyi eşleşen bölüm etiketlenir), örtüşmüyorsa uydurma.
 */
export function gecmisDogrula(cumle: string, etiket: number | null, b: GecmisBaglam): GecmisSonuc {
  const kalip = GECMIS.test(kat(cumle));
  if (etiket !== null) {
    if (b.bolumler.some(x => x.no === etiket)) return { durum: 'tamam', bolum: etiket };
    return { durum: 'uydurma', neden: `hafızada bölüm ${etiket} yok` };
  }
  if (!kalip) return { durum: 'yok' };
  const k = kokler(cumle);
  let en: { no: number; skor: number } | null = null;
  for (const x of b.bolumler) {
    const s = ortak(k, kokler(x.metin));
    if (s >= 2 && (!en || s > en.skor)) en = { no: x.no, skor: s };
  }
  if (en) return { durum: 'tamam', bolum: en.no };
  // "Daha önce / hatırlarsan" bu sahneye de dönebilir; "geçen bölüm / önceki bölüm" yalnızca kalıcı hafızaya
  if (!/b[oö]l[uü]m/.test(kat(cumle)) && b.sahne.some(s => ortak(k, kokler(s)) >= 2)) return { durum: 'tamam', bolum: null };
  return { durum: 'uydurma', neden: b.bolumler.length ? 'hafızadaki hiçbir bölümle eşleşmiyor' : 'hafızada önceki bölüm yok' };
}

/** Yeniden üretim başarısız olursa son çare: geçmişe atıf kalıbını cümleden çıkar */
export function atifSoy(cumle: string): string {
  const s = cumle
    .replace(/\b(geçen|önceki|bir önceki) (bölüm|sefer|hafta|konuşma)(de|da|ki|ü|u)?\s*,?\s*/giu, '')
    .replace(/\b(hatırlarsan|hatırlıyor musun)\s*,?\s*/giu, '')
    .replace(/\s+/g, ' ').trim();
  return s ? s.charAt(0).toLocaleUpperCase('tr') + s.slice(1) : s;
}

// ---------------------------------------------------------------- Giriş sesi ile cevap

const KATILMA = /^(hakl[ıi]s[ıi]n(?:[ıi]z)?|kat[ıi]l[ıi]yorum|kesinlikle|aynen|evet|do[gğ]ru(?: s[öo]yl[üu]yorsun)?|tamamen hakl[ıi])\b[\s,.!…-]*/i;

/**
 * Giriş sesi (ör. "Efendim, aslında…") çaldıktan sonra cevabın ilk cümlesi: girişi tekrar etmesin, girişle çelişmesin.
 * - Cevap girişin kelimeleriyle başlıyorsa o kısım atılır.
 * - İtiraz girişinden sonra cevap "Haklısın…" gibi katılmayla başlıyorsa bu açılış atılır.
 * Dönüş: düzeltilmiş ilk cümle (boş kalırsa '').
 */
export function girisUyumla(giris: Giris | null, ilk: string): string {
  if (!giris) return ilk;
  let s = ilk.trim();
  const g = kat(giris.metin).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  // Cevabın başındaki kelimeler girişin kelimeleriyle aynıysa (sıra korunarak) atılır
  const kelimeler = s.split(/\s+/);
  let i = 0;
  while (i < kelimeler.length && i < g.length && kat(kelimeler[i]).replace(/[^\p{L}\p{N}]/gu, '') === g[i]) i++;
  if (i > 0 && i >= Math.min(g.length, 2)) s = kelimeler.slice(i).join(' ').replace(/^[\s,.…:;-]+/, '');
  if (giris.tur === 'itiraz') s = s.replace(KATILMA, '');
  s = s.trim();
  return s ? s.charAt(0).toLocaleUpperCase('tr') + s.slice(1) : '';
}

// ---------------------------------------------------------------- Hitap

const kacir = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const buyukBas = (s: string) => s.replace(/^(\s*["“«]?)(\p{Ll})/u, (_m, a: string, b: string) => a + b.toLocaleUpperCase('tr'));

/**
 * Sunucuya hitap, karakterin kuralına göre düzeltilir (model sohbet geçmişindeki başka karakterin hitabını taklit edebiliyor):
 * - Jarvis "efendim" der, adıyla seslenmez: "Deniz Bey/Efendi" ve seslenme olarak "Deniz," / ", Deniz." → efendim.
 * - Ultron ve Friday "efendim" demez (o Jarvis'in uşaklığı): "Deniz efendim" → "Deniz"; seslenme "efendim" → kendi hitabı.
 *   Tırnak içindeki ya da cümle içindeki "efendim" (ör. "yine efendim modundasın") seslenme değildir, kalır.
 */
export function hitapDuzelt(kim: 'jarvis' | 'ultron' | 'friday', cumle: string, kullanici: string, hitap: string): string {
  let t = cumle;
  const adlar = [...new Set([kullanici.trim(), kullanici.trim().split(/\s+/)[0]].filter(x => x && x !== 'Sunucu'))].map(kacir);
  const ad = adlar.length ? `(?:${adlar.join('|')})` : null;
  const sol = '(?<![\\p{L}\\p{N}])';
  const sag = '(?![\\p{L}\\p{N}])';
  if (kim === 'jarvis') {
    if (!ad) return t;
    t = t.replace(new RegExp(`${sol}${ad}\\s+(?:bey|efendi|efendim|hanım)${sag}`, 'giu'), 'efendim');
    t = t.replace(new RegExp(`^(\\s*)${ad}(?=\\s*[,!—–])`, 'u'), '$1Efendim');
    t = t.replace(new RegExp(`,\\s*${ad}(?=\\s*(?:[.!?…;:,]|$))`, 'gu'), ', efendim');
    return buyukBas(t);
  }
  const yeni = (hitap || '').trim();
  if (ad) t = t.replace(new RegExp(`${sol}(${ad})\\s+efendim${sag}`, 'giu'), '$1');
  t = t.replace(/^(\s*)efendim\s*[,!]\s*/iu, '$1');
  t = t.replace(/,\s*efendim(?=\s*(?:[.!?…;:,]|$))/giu, yeni ? `, ${yeni}` : '');
  t = t.replace(/(?<=\p{L})\s+efendim(?=\s*(?:[.!?…]|$))/giu, yeni ? `, ${yeni}` : '');
  return buyukBas(t.replace(/\s{2,}/g, ' '));
}
