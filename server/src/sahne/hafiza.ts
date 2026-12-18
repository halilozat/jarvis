// Sahne Modu · hafıza.
// Sahne içi (SahneHafizasi): tam döküm sunucuda tutulur. Bağlama son 30 tur birebir girer; daha eskisi "şimdiye kadar"
// özetiyle (her ~10 turda güncellenir; henüz özetlenmemiş eski turlar kısa satırlarla) temsil edilir. Öne çıkanlar
// (espriler, iddialar, lakaplar, laf atmalar, kullanıcının net görüşleri, "bunu unutma" denenler) özetlenmez.
// Her özet cümlesi ve öne çıkan, türetildiği turları (kaynak) bilir: "bunu unut" turu ve ondan türetilenleri siler.
// Kalıcı (KaliciHafiza): bölüm özetleri ve karakter hafızası server/data/sahne/hafiza altında (git'e girmez).
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { benzerlik, cumleler, kokler, ortak } from './metin.js';
import { KIMLER, type Kim, type Konusan } from './yonetmen.js';

export interface Tur {
  id: number;
  kim: Konusan;
  metin: string;
  /** Sahne başından ms */
  t: number;
  kesildi?: boolean;
  unutuldu?: boolean;
  espri?: boolean;
  /** Önceki bir bölüme atıf (bölüm no) */
  atif?: number;
  /** Kısa tepki ("Hah.") */
  tepki?: boolean;
  /** Bu turu üreten konuşma (istemcideki kimlik) */
  konusma?: number;
}

export interface Oge { id: string; metin: string; kaynak: number[]; tur?: string; kim?: string; onemli?: boolean }

const yeniId = () => randomUUID().slice(0, 8);
const tekSatir = (s: string, n = 160) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

export class SahneHafizasi {
  turlar: Tur[] = [];
  /** "Şimdiye kadar" özeti (cümle cümle, kaynaklı) */
  ozet: Oge[] = [];
  /** Özetin kapsadığı son tur kimliği */
  ozetKadar = 0;
  oneCikanlar: Oge[] = [];
  private seq = 0;
  constructor(public baglamTur = 30, public ozetAralik = 10, private simdi: () => number = Date.now, private t0 = simdi()) {}

  ekle(kim: Konusan, metin: string, ek: Partial<Tur> = {}): Tur {
    const t: Tur = { id: ++this.seq, kim, metin: metin.trim(), t: this.simdi() - this.t0, ...ek };
    this.turlar.push(t);
    return t;
  }
  bul(id: number) { return this.turlar.find(t => t.id === id); }
  /** Unutulmamış turlar */
  get canli() { return this.turlar.filter(t => !t.unutuldu); }
  /** "Bunu unutma / unut" hedefi: son söylenen (tepkiler hariç) */
  sonSoylenen() { return [...this.canli].reverse().find(t => !t.tepki) ?? null; }
  /** Turu tamamen sil (araya girilince henüz seslendirilmemiş konuşmalar) */
  sil(id: number) { this.turlar = this.turlar.filter(t => t.id !== id); }

  /** Bağlamın birebir girmeyen eski kısmı */
  private eskiler() { const c = this.canli; return c.slice(0, Math.max(0, c.length - this.baglamTur)); }
  /** Özetlenmesi gereken eski turlar birikti mi */
  ozetGerekli() { return this.eskiler().filter(t => t.id > this.ozetKadar).length >= this.ozetAralik; }
  /** Özetlenecek turlar ve özetin kapsayacağı son tur */
  ozetlenecek() { const e = this.eskiler().filter(t => t.id > this.ozetKadar); return { turlar: e, kadar: e.at(-1)?.id ?? this.ozetKadar }; }
  ozetUygula(r: { ozet: Oge[]; oneCikanlar: Oge[] }, kadar: number) {
    const gecerli = new Set(this.canli.map(t => t.id));
    const temiz = (x: Oge[]) => x.filter(o => o.metin.trim() && o.kaynak.every(k => gecerli.has(k)));
    this.ozet.push(...temiz(r.ozet));
    for (const o of temiz(r.oneCikanlar)) this.oneCikar(o);
    this.ozetKadar = Math.max(this.ozetKadar, kadar);
  }
  oneCikar(o: Omit<Oge, 'id'> & { id?: string }) {
    if (this.oneCikanlar.some(x => benzerlik(x.metin, o.metin) >= 0.9)) return;
    this.oneCikanlar.push({ ...o, id: o.id ?? yeniId() });
  }

  /** "Bunu unut": tur ve ondan türetilen özet cümleleri, öne çıkanlar silinir. Dönüş: silinen türev sayısı */
  unut(id: number): number {
    const t = this.bul(id);
    if (!t) return 0;
    t.unutuldu = true;
    const n0 = this.ozet.length + this.oneCikanlar.length;
    this.ozet = this.ozet.filter(o => !o.kaynak.includes(id));
    this.oneCikanlar = this.oneCikanlar.filter(o => !o.kaynak.includes(id));
    return n0 - this.ozet.length - this.oneCikanlar.length;
  }

  /** Karakterin göreceği sahne bağlamı: öne çıkanlar + şimdiye kadar + son turlar */
  baglam(ad: (k: Konusan) => string): string {
    const c = this.canli;
    const son = c.slice(-this.baglamTur);
    const eski = c.slice(0, c.length - son.length);
    // Özetin kapsamadığı eski turlar kısa satırla (bilgi hiçbir zaman bağlamdan düşmez)
    const kapsanmayan = eski.filter(t => t.id > this.ozetKadar && !t.tepki).map(t => `- ${ad(t.kim)}: ${tekSatir(cumleler(t.metin)[0] ?? t.metin)}`);
    const parca: string[] = [];
    if (this.oneCikanlar.length) parca.push(`BU SAHNE · ÖNE ÇIKANLAR (geri dönebilirsin):\n${this.oneCikanlar.map(o => `- ${o.onemli ? '[ÖNEMLİ] ' : ''}${o.kim ? `${ad(o.kim as Konusan)}: ` : ''}${o.metin}`).join('\n')}`);
    if (this.ozet.length || kapsanmayan.length) parca.push(`BU SAHNE · ŞİMDİYE KADAR:\n${[...this.ozet.map(o => `- ${o.metin}`), ...kapsanmayan].join('\n')}`);
    parca.push(`BU SAHNE · SON KONUŞMALAR:\n${son.map(t => satir(t, ad)).join('\n') || '(henüz yok)'}`);
    return parca.join('\n\n');
  }

  /** Arşiv ve özet için numaralı döküm */
  dokum(ad: (k: Konusan) => string, turlar = this.canli) { return turlar.map(t => `[#${t.id}] ${satir(t, ad).replace(/^\[#\d+\]\s*/, '')}`).join('\n'); }
}

const satir = (t: Tur, ad: (k: Konusan) => string) => t.tepki ? `(${ad(t.kim)} kısa tepki: ${t.metin})` : `${ad(t.kim)}: ${t.metin}${t.kesildi ? ' (sözü kesildi)' : ''}`;

/** Deterministik özet (model yoksa ya da cevap bozuksa): her eski tur bir kısa cümle */
export function basitOzet(turlar: Tur[], ad: (k: Konusan) => string): { ozet: Oge[]; oneCikanlar: Oge[] } {
  return {
    ozet: turlar.filter(t => !t.tepki).map(t => ({ id: yeniId(), metin: `${ad(t.kim)}: ${tekSatir(cumleler(t.metin)[0] ?? t.metin, 140)}`, kaynak: [t.id] })),
    oneCikanlar: turlar.filter(t => t.espri).map(t => ({ id: yeniId(), tur: 'espri', kim: t.kim, metin: tekSatir(t.metin), kaynak: [t.id] })),
  };
}

/** Modelin özet JSON'u → öğeler (bozuksa null) */
export function ozetJson(ham: string): { ozet: Oge[]; oneCikanlar: Oge[] } | null {
  const j = jsonAyikla(ham);
  if (!j || !Array.isArray(j.ozet)) return null;
  const oge = (x: any): Oge | null => {
    const metin = String(x?.metin ?? '').trim();
    const kaynak = Array.isArray(x?.kaynak) ? x.kaynak.map(Number).filter(Number.isFinite) : [];
    return metin && kaynak.length ? { id: yeniId(), metin: tekSatir(metin, 220), kaynak, tur: x?.tur ? String(x.tur) : undefined, kim: x?.kim ? String(x.kim) : undefined } : null;
  };
  return { ozet: j.ozet.map(oge).filter(Boolean) as Oge[], oneCikanlar: (Array.isArray(j.one_cikanlar) ? j.one_cikanlar : []).map(oge).filter(Boolean) as Oge[] };
}

export function jsonAyikla(ham: string): any {
  const m = /\{[\s\S]*\}/.exec(ham);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

// ---------------------------------------------------------------- Kalıcı hafıza (bölümler arası)

export interface Tutum extends Oge { kim: Kim; soru: string; arguman: string }
export interface BolumOzeti {
  no: number;
  slug: string;
  baslik: string;
  tarih: string;
  konu: string;
  sorular: string[];
  tutumlar: Tutum[];
  kullanici: Oge[];
  cozulmeyen: Oge[];
  anlar: Oge[];
  sonraya: Oge[];
  onemli: Oge[];
}
export const OZET_ALANLARI = ['tutumlar', 'kullanici', 'cozulmeyen', 'anlar', 'sonraya', 'onemli'] as const;
export type OzetAlani = (typeof OZET_ALANLARI)[number];

export interface KOge { id: string; metin: string; bolum: number; sebep?: string }
export interface KarakterHafiza { gorusler: KOge[]; iliskiler: KOge[]; sakalar: KOge[]; degisimler: KOge[] }
export const KARAKTER_ALANLARI = ['gorusler', 'iliskiler', 'sakalar', 'degisimler'] as const;
export type KarakterAlani = (typeof KARAKTER_ALANLARI)[number];
const bosKarakter = (): KarakterHafiza => ({ gorusler: [], iliskiler: [], sakalar: [], degisimler: [] });

const okuJson = <T,>(f: string, yedek: T): T => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return yedek; } };

export class KaliciHafiza {
  constructor(public kok: string) {}
  private get bolumDizin() { return path.join(this.kok, 'bolumler'); }
  private get karakterDosya() { return path.join(this.kok, 'karakterler.json'); }
  private bolumDosya(no: number) { return path.join(this.bolumDizin, `${String(no).padStart(3, '0')}.json`); }

  bolumler(): BolumOzeti[] {
    try {
      return fs.readdirSync(this.bolumDizin).filter(f => /^\d+\.json$/.test(f)).map(f => okuJson<BolumOzeti | null>(path.join(this.bolumDizin, f), null)).filter(Boolean).sort((a, b) => a!.no - b!.no) as BolumOzeti[];
    } catch { return []; }
  }
  bolum(no: number) { return okuJson<BolumOzeti | null>(this.bolumDosya(no), null); }
  sonrakiNo() { return (this.bolumler().at(-1)?.no ?? 0) + 1; }
  bolumKaydet(b: BolumOzeti) { fs.mkdirSync(this.bolumDizin, { recursive: true }); fs.writeFileSync(this.bolumDosya(b.no), JSON.stringify(b, null, 2)); }
  bolumSil(no: number) {
    fs.rmSync(this.bolumDosya(no), { force: true });
    const k = this.karakterler();
    for (const kim of KIMLER) for (const a of KARAKTER_ALANLARI) k[kim][a] = k[kim][a].filter(x => x.bolum !== no);
    this.karakterKaydet(k);
  }

  karakterler(): Record<Kim, KarakterHafiza> {
    const k = okuJson<Partial<Record<Kim, Partial<KarakterHafiza>>>>(this.karakterDosya, {});
    return Object.fromEntries(KIMLER.map(kim => [kim, { ...bosKarakter(), ...(k[kim] ?? {}) }])) as Record<Kim, KarakterHafiza>;
  }
  karakterKaydet(k: Record<Kim, KarakterHafiza>) { fs.mkdirSync(this.kok, { recursive: true }); fs.writeFileSync(this.karakterDosya, JSON.stringify(k, null, 2)); }

  /** Bölüm özetinden karakter hafızasına (aynı ya da çok benzer madde tekrar eklenmez; alan başına en fazla 30) */
  karakterGuncelle(no: number, g: Partial<Record<Kim, Partial<Record<KarakterAlani, { metin: string; sebep?: string }[]>>>>) {
    const k = this.karakterler();
    for (const kim of KIMLER) {
      for (const a of KARAKTER_ALANLARI) {
        for (const x of g[kim]?.[a] ?? []) {
          const metin = String(x?.metin ?? '').trim();
          if (!metin || k[kim][a].some(y => benzerlik(y.metin, metin) >= 0.85)) continue;
          k[kim][a].push({ id: yeniId(), metin: tekSatir(metin, 220), bolum: no, ...(x.sebep ? { sebep: tekSatir(String(x.sebep), 160) } : {}) });
        }
        k[kim][a] = k[kim][a].slice(-30);
      }
    }
    this.karakterKaydet(k);
  }

  /** "Bunu unutma": açık bölümün önemli listesine hemen yazılır (bölüm henüz özetlenmemiş olsa da kaybolmaz) */
  onemliEkle(taslak: Omit<BolumOzeti, 'onemli' | OzetAlani> & Partial<BolumOzeti>, o: Oge) {
    const b = this.bolum(taslak.no) ?? bosOzet(taslak);
    if (!b.onemli.some(x => x.kaynak.join() === o.kaynak.join())) b.onemli.push(o);
    this.bolumKaydet(b);
  }
  /** "Bunu unut": o turdan türetilen kalıcı maddeler */
  turdanSil(no: number, turId: number) {
    const b = this.bolum(no);
    if (!b) return 0;
    let n = 0;
    for (const a of OZET_ALANLARI) { const once = b[a].length; (b as any)[a] = (b[a] as Oge[]).filter(x => !x.kaynak.includes(turId)); n += once - b[a].length; }
    this.bolumKaydet(b);
    return n;
  }

  /** Panel: madde sil. Bölüm maddesi silinince ondan türetilmiş (çok benzer) karakter hafızası satırları da gider. */
  ogeSil(yer: { bolum: number; alan: OzetAlani } | { kim: Kim; alan: KarakterAlani }, id: string): boolean {
    if ('bolum' in yer) {
      const b = this.bolum(yer.bolum);
      const x = b?.[yer.alan]?.find(o => o.id === id);
      if (!b || !x) return false;
      (b as any)[yer.alan] = (b[yer.alan] as Oge[]).filter(o => o.id !== id);
      this.bolumKaydet(b);
      const k = this.karakterler();
      for (const kim of KIMLER) for (const a of KARAKTER_ALANLARI) k[kim][a] = k[kim][a].filter(y => !(y.bolum === yer.bolum && benzerlik(y.metin, x.metin) >= 0.6));
      this.karakterKaydet(k);
      return true;
    }
    const k = this.karakterler();
    const once = k[yer.kim][yer.alan].length;
    k[yer.kim][yer.alan] = k[yer.kim][yer.alan].filter(y => y.id !== id);
    this.karakterKaydet(k);
    return k[yer.kim][yer.alan].length < once;
  }
  ogeDuzenle(yer: { bolum: number; alan: OzetAlani } | { kim: Kim; alan: KarakterAlani }, id: string, metin: string): boolean {
    const m = tekSatir(metin, 400);
    if (!m) return false;
    if ('bolum' in yer) {
      const b = this.bolum(yer.bolum);
      const x = b?.[yer.alan]?.find(o => o.id === id);
      if (!b || !x) return false;
      x.metin = m;
      this.bolumKaydet(b);
      return true;
    }
    const k = this.karakterler();
    const x = k[yer.kim][yer.alan].find(y => y.id === id);
    if (!x) return false;
    x.metin = m;
    this.karakterKaydet(k);
    return true;
  }

  /**
   * Yeni sahne başında bir kez hazırlanır (önbellek): karakter hafızası, son 3 bölümün özeti ve eski bölümlerin
   * aranabilir dizini. Tur başına arama (ilgili) yalnızca bellekteki dizinde kök örtüşmesi sayar (< 1 ms/100 madde).
   */
  hazirla(adlar: (k: Konusan) => string, haric?: number): HafizaBaglami {
    const tum = this.bolumler().filter(b => b.no !== haric);
    const son3 = tum.slice(-3);
    const eski = tum.slice(0, -3);
    const k = this.karakterler();
    const dizin = eski.flatMap(b => bolumMaddeleri(b, adlar).map(metin => ({ no: b.no, metin, kok: kokler(metin) })));
    return {
      bolumler: tum.map(b => ({ no: b.no, metin: bolumMaddeleri(b, adlar).join(' ') + ` ${b.baslik} ${b.konu}` })),
      sonBolumler: son3.map(b => bolumMetni(b, adlar)).join('\n\n'),
      karakter: Object.fromEntries(KIMLER.map(kim => [kim, karakterMetni(kim, k, adlar)])) as Record<Kim, string>,
      ilgili(metin: string, n = 3) {
        if (!dizin.length) return [];
        const q = kokler(metin);
        return dizin.map(d => ({ d, s: ortak(q, d.kok) })).filter(x => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, n).map(x => `Bölüm ${x.d.no}: ${x.d.metin}`);
      },
    };
  }
}

export interface HafizaBaglami {
  bolumler: { no: number; metin: string }[];
  sonBolumler: string;
  karakter: Record<Kim, string>;
  ilgili(metin: string, n?: number): string[];
}

export const bosOzet = (b: Pick<BolumOzeti, 'no' | 'slug' | 'baslik' | 'tarih' | 'konu' | 'sorular'>): BolumOzeti => ({ ...b, tutumlar: [], kullanici: [], cozulmeyen: [], anlar: [], sonraya: [], onemli: [] });

function bolumMaddeleri(b: BolumOzeti, ad: (k: Konusan) => string): string[] {
  return [
    ...b.tutumlar.map(t => `${ad(t.kim)} ("${t.soru}"): ${t.metin}${t.arguman ? ` — ${t.arguman}` : ''}`),
    ...b.kullanici.map(o => `${ad('kullanici')}: ${o.metin}`),
    ...b.cozulmeyen.map(o => `Çözülmeyen: ${o.metin}`),
    ...b.anlar.map(o => `An: ${o.metin}`),
    ...b.sonraya.map(o => `Sonraya: ${o.metin}`),
    ...b.onemli.map(o => `Önemli: ${o.metin}`),
  ];
}
function bolumMetni(b: BolumOzeti, ad: (k: Konusan) => string) {
  return `Bölüm ${b.no} · "${b.baslik}" (${b.tarih}) · konu: ${b.konu}\n${bolumMaddeleri(b, ad).map(s => `- ${s}`).join('\n')}`;
}
function karakterMetni(kim: Kim, k: Record<Kim, KarakterHafiza>, ad: (k: Konusan) => string) {
  const h = k[kim];
  const l = (x: KOge[]) => x.map(y => `${y.metin} (bölüm ${y.bolum}${y.sebep ? `; sebep: ${y.sebep}` : ''})`).join(' | ') || '—';
  const digerleri = KIMLER.filter(x => x !== kim).map(x => `${ad(x)}: ${k[x].gorusler.slice(-3).map(y => y.metin).join(' | ') || '—'}`).join('\n');
  return `KARAKTER HAFIZAN (${ad(kim)}):\nGörüşlerin: ${l(h.gorusler)}\nİlişkilerin: ${l(h.iliskiler)}\nSüregelen şakalar: ${l(h.sakalar)}\nFikir değişikliklerin: ${l(h.degisimler)}\nDİĞERLERİNİN GÖRÜŞLERİ:\n${digerleri}`;
}

/** Modelin bölüm özeti JSON'u → BolumOzeti alanları ve karakter güncellemesi (bozuksa null) */
export function bolumOzetiJson(ham: string): { alanlar: Pick<BolumOzeti, OzetAlani>; karakterler: Partial<Record<Kim, Partial<Record<KarakterAlani, { metin: string; sebep?: string }[]>>>> } | null {
  const j = jsonAyikla(ham);
  if (!j || typeof j !== 'object') return null;
  const kaynak = (x: any) => (Array.isArray(x?.kaynak) ? x.kaynak.map(Number).filter(Number.isFinite) : []);
  const oge = (x: any): Oge | null => { const metin = String(x?.metin ?? '').trim(); return metin ? { id: yeniId(), metin: tekSatir(metin, 260), kaynak: kaynak(x) } : null; };
  const liste = (x: any) => (Array.isArray(x) ? (x.map(oge).filter(Boolean) as Oge[]) : []);
  const tutumlar = (Array.isArray(j.tutumlar) ? j.tutumlar : []).map((x: any): Tutum | null => {
    const kim = String(x?.kim ?? '').toLowerCase() as Kim;
    const metin = String(x?.tutum ?? x?.metin ?? '').trim();
    return KIMLER.includes(kim) && metin ? { id: yeniId(), kim, soru: tekSatir(String(x?.soru ?? ''), 160), metin: tekSatir(metin, 220), arguman: tekSatir(String(x?.arguman ?? ''), 220), kaynak: kaynak(x) } : null;
  }).filter(Boolean) as Tutum[];
  const karakterler: any = {};
  for (const kim of KIMLER) {
    const g = j.karakterler?.[kim];
    if (!g) continue;
    karakterler[kim] = {};
    for (const a of KARAKTER_ALANLARI) karakterler[kim][a] = (Array.isArray(g[a]) ? g[a] : []).map((x: any) => (typeof x === 'string' ? { metin: x } : { metin: String(x?.metin ?? ''), sebep: x?.sebep ? String(x.sebep) : undefined }));
  }
  return { alanlar: { tutumlar, kullanici: liste(j.kullanici), cozulmeyen: liste(j.cozulmeyen), anlar: liste(j.anlar), sonraya: liste(j.sonraya), onemli: [] }, karakterler };
}

/** Model yoksa: dökümden deterministik bölüm özeti */
export function basitBolumOzeti(m: SahneHafizasi, sorular: string[]): ReturnType<typeof bolumOzetiJson> & {} {
  const c = m.canli.filter(t => !t.tepki);
  const tutumlar: Tutum[] = [];
  for (const kim of KIMLER) {
    const t = c.filter(x => x.kim === kim).sort((a, b) => b.metin.length - a.metin.length)[0];
    if (t) tutumlar.push({ id: yeniId(), kim, soru: sorular[0] ?? '', metin: tekSatir(cumleler(t.metin)[0] ?? t.metin, 200), arguman: tekSatir(cumleler(t.metin)[1] ?? '', 200), kaynak: [t.id] });
  }
  const kullanici = c.filter(t => t.kim === 'kullanici' && t.metin.split(/\s+/).length >= 5 && !/\?\s*$/.test(t.metin)).slice(0, 4).map(t => ({ id: yeniId(), metin: tekSatir(t.metin, 200), kaynak: [t.id] }));
  const anlar = [...m.oneCikanlar.filter(o => o.tur !== 'onemli').map(o => ({ id: yeniId(), metin: o.metin, kaynak: o.kaynak }))];
  const sonraya = c.filter(t => /başka bir bölüm|sonraki bölüm|başka zaman konuş|ayrıca konuşalım/i.test(t.metin)).map(t => ({ id: yeniId(), metin: tekSatir(t.metin, 200), kaynak: [t.id] }));
  const karakterler: any = {};
  for (const t of tutumlar) karakterler[t.kim] = { gorusler: [{ metin: t.metin }] };
  return { alanlar: { tutumlar, kullanici, cozulmeyen: [], anlar, sonraya, onemli: [] }, karakterler };
}
