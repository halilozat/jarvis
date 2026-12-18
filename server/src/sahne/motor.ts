// Sahne Modu · motor. Kullanıcının sözü → yönetmen kimin konuşacağını seçer → giriş sesi hemen çalar → model akışı
// cümle cümle (süzgeçlerden geçerek) yayınlanır, istemci seslendirir. Bir karakter konuşurken sıradaki konuşmacının
// cevabı paralel üretilir (istemci sırayla çalar). Araya girilince üretim iptal olur, döküm seslendirilen kısma iner.
// Model ve ses dışarıdan verilir (SahneBag): testlerde sahte cevaplarla oynatılır.
import type { ChatMessage } from '../routellm.js';
import { ayarOku, kullaniciAdi, type Bolum, type SahneAyar } from './bolum.js';
import {
  basitBolumOzeti, basitOzet, bolumOzetiJson, KaliciHafiza, ozetJson, SahneHafizasi,
  type BolumOzeti, type HafizaBaglami, type KarakterAlani, type Oge, type Tur,
} from './hafiza.js';
import { alintiYumusat, atifSoy, benzerlik, bolumEtiketi, cumleler, gecmisDogrula, girisUyumla, hamTemizle, hitapDuzelt, type Alinti } from './metin.js';
import {
  EspriSayaci, girisSec, ilkKonusan, kesmeKarari, komutBul, Pencere, rakipMi, takipci, tepkiKarari,
  ek, type Giris, type Kim, type Komut, type Konusan, type Mod,
} from './yonetmen.js';

export type Olay = Record<string, unknown> & { olay: string };
export type Rol = Kim | 'ozet' | 'arsiv' | 'duzelt';
export type ModelCagri = (rol: Rol, mesajlar: ChatMessage[], o: { maxTokens: number; sicaklik: number }, onDelta?: (full: string) => void, signal?: AbortSignal) => Promise<string>;

export interface SahneBag {
  model: ModelCagri;
  yay(o: Olay): void;
  hafiza: KaliciHafiza;
  alintilar(): Alinti[];
  prompt(ad: string): string;
  ayar?: () => SahneAyar;
  /** Kullanıcının profili (Jarvis'in "Hakkımda"sı): salt okunur */
  profil?: () => string;
  rastgele?: () => number;
  simdi?: () => number;
  /** Cümle yayınlandı: sunucu sesini önceden üretmeye başlar */
  cumleHazir?(kim: Kim, metin: string): void;
  /** Bölüm kapandı (kayıt klasörüne ozet.md) */
  kapandi?(b: BolumOzeti | null): void;
  log?(...a: unknown[]): void;
}

/** Tek bir model çağrısı: metin akışla birikir; tüketici değişiklikleri bekler (taslak olarak da başlatılabilir) */
export class Uretim {
  full = '';
  bitti = false;
  hata: unknown = null;
  surum = 0;
  readonly ac = new AbortController();
  private bekleyen: (() => void)[] = [];
  constructor(calis: (onDelta: (f: string) => void, signal: AbortSignal) => Promise<string>, zamanAsimi = 25_000) {
    const z = setTimeout(() => this.ac.abort(), zamanAsimi);
    calis(f => { this.full = f; this.surum++; this.uyan(); }, this.ac.signal)
      .then(f => { if (typeof f === 'string' && f) this.full = f; }, e => { this.hata = e; })
      .finally(() => { clearTimeout(z); this.bitti = true; this.surum++; this.uyan(); });
  }
  private uyan() { const b = this.bekleyen; this.bekleyen = []; b.forEach(f => f()); }
  /** Görülen sürümden yeni bir şey varsa hemen, yoksa ilk değişiklikte döner */
  degisim(gorulen: number): Promise<void> { return this.bitti || this.surum > gorulen ? Promise.resolve() : new Promise(r => this.bekleyen.push(r)); }
  iptal() { this.ac.abort(); }
}

interface Konusma { kim: Kim; cumleler: string[]; atif?: number; tur?: Tur }
export interface KonusmaSonuc { id: number; kim: Kim; metin: string; cumleSayisi: number; tur: Tur }
interface KonusSecenek {
  mod?: Mod;
  /** Çalınan giriş sesinin sırası (girisler listesinde) */
  giris?: number | null;
  /** Önceden başlamış üretim (taslak) */
  uretim?: Uretim | null;
  /** Bu konuşma birinin sözünü kesiyor */
  kesilen?: KonusmaSonuc | null;
  onceki?: Kim;
  sonTur?: boolean;
  /** Model çağrılmadan söylenecek metin (açılış cümlesi, sınır uyarısı) */
  hazir?: string;
  talimat?: string;
  cumleSiniri?: number;
  /** Kullanıcının henüz bitmemiş sözü (tahmini hazırlık) */
  taslak?: string;
}

/** Genel soruda ilk cevaptan sonra adsız karşılık olasılığı */
const TAKIP = 0.6;

export class Sahne {
  readonly id = `s-${Date.now().toString(36)}`;
  readonly m: SahneHafizasi;
  a: SahneAyar;
  kapali = false;
  soruNo = -1;
  readonly bolumNo: number;
  readonly t0: number;
  private kullaniciSon = 0;
  private seq = 0;
  private nesil = 0;
  private is: Promise<void> = Promise.resolve();
  private aktif: Uretim | null = null;
  private konusmalar = new Map<number, Konusma>();
  private kesmeP: Pencere;
  private tepkiP: Pencere;
  private espri: EspriSayaci;
  private sonGiris: Partial<Record<Kim, number[]>> = {};
  private hb!: HafizaBaglami;
  private sabit: Partial<Record<Kim, string>> = {};
  private taslak: { metin: string; kim: Kim; giris: number; uretim: Uretim } | null = null;
  private taslakZaman: ReturnType<typeof setTimeout> | null = null;
  /** Arka planda süren "şimdiye kadar" özeti (testler bekleyebilir) */
  ozetIsi: Promise<void> | null = null;
  private onemliler: Oge[] = [];
  private sonKonusanlar: Kim[] = [];
  private karakterGuncellemesi: Parameters<KaliciHafiza['karakterGuncelle']>[1] = {};
  private r: () => number;
  private simdi: () => number;
  /** Ölçüm: son turun gecikmeleri (sunucu tarafı) */
  olcum: { ilkCumleMs?: number } = {};
  sonuc: BolumOzeti | null = null;

  constructor(readonly slug: string, readonly bolum: Bolum, private bag: SahneBag) {
    this.a = (bag.ayar ?? ayarOku)();
    this.r = bag.rastgele ?? Math.random;
    this.simdi = bag.simdi ?? Date.now;
    this.t0 = this.simdi();
    this.m = new SahneHafizasi(this.a.sinirlar.baglam_tur, this.a.sinirlar.ozet_aralik, this.simdi, this.t0);
    this.kesmeP = new Pencere(this.a.sinirlar.kesme_dakika);
    this.tepkiP = new Pencere(this.a.sinirlar.tepki_dakika);
    this.espri = new EspriSayaci(this.a.sinirlar.espri_sahne);
    this.bolumNo = bag.hafiza.sonrakiNo();
  }

  get katilimcilar(): Kim[] { return this.bolum.katilimcilar; }
  ad = (k: Konusan | string) => (k === 'kullanici' ? kullaniciAdi() : this.a.karakterler[k as Kim]?.ad ?? String(k));
  /** Kullanıcı konuşuyor mu (ara transkript son 2,5 sn içinde geldiyse) */
  get kullaniciKonusuyor() { return this.kullaniciSon > 0 && this.simdi() - this.kullaniciSon < 2500; }
  private yay(olay: string, d: Record<string, unknown> = {}) { this.bag.yay({ olay, ...d }); }
  private durum(d: string) { this.yay('durum', { durum: d }); }
  private log(...a: unknown[]) { (this.bag.log ?? console.log)('[sahne]', ...a); }

  /** Ayarlar (doğallık, hız) sahne sürerken değişebilir */
  ayarYenile() { this.a = (this.bag.ayar ?? ayarOku)(); }

  // ---------------------------------------------------------------- Başlangıç

  async baslat() {
    // Kalıcı hafıza bir kez hazırlanır (önbellek): karakter hafızası, son 3 bölüm, eski bölümlerin arama dizini
    this.hb = this.bag.hafiza.hazirla(k => this.ad(k), this.bolumNo);
    const al = this.bag.alintilar();
    const profil = this.bag.profil?.().trim();
    for (const kim of this.katilimcilar) {
      this.sabit[kim] = [
        this.hb.karakter[kim],
        this.hb.sonBolumler ? `KALICI HAFIZA · SON BÖLÜMLER (yalnızca bunlara atıf yapabilirsin):\n${this.hb.sonBolumler}` : 'KALICI HAFIZA: önceki bölüm yok. Geçmiş bölümlere atıf YAPMA.',
        profil ? `${this.ad('kullanici')} HAKKINDA (salt okunur): ${profil.slice(0, 1500)}` : '',
        al.length ? `ALINTI LİSTESİ (doğrudan alıntı YALNIZCA bunlardan):\n${al.map(x => `- "${x.söz}" — ${x.sahibi} (${x.kaynak})`).join('\n')}` : 'ALINTI LİSTESİ boş: tırnaklı alıntı yapma.',
      ].filter(Boolean).join('\n\n');
    }
    const k = this.a.karakterler;
    this.yay('acildi', {
      id: this.id, slug: this.slug, bolumNo: this.bolumNo, bolum: this.bolum, katilimcilar: this.katilimcilar, kullanici: this.ad('kullanici'),
      karakterler: Object.fromEntries(this.katilimcilar.map(x => [x, { ad: k[x].ad, renk: k[x].renk, hiz: k[x].hiz, girisler: k[x].girisler.map(g => g.metin), tepkiler: k[x].tepkiler.map(t => t.metin) }])),
      dogallik: this.a.dogallik, hafizaBolum: this.hb.bolumler.length,
    });
    this.durum('dinliyor');
    if (this.bolum.acilis_cumlesi) {
      const n = this.nesil;
      this.isEkle(async () => { await this.konus(this.katilimcilar[0], { hazir: this.bolum.acilis_cumlesi }); if (n === this.nesil) this.durum('dinliyor'); });
    }
    // Kullanıcının yazdığı konu: açılıştan sonra ilk soru kendiliğinden masaya gelir (tartışma onun sorusuyla başlar)
    if (this.bolum.otomatik_basla && this.bolum.sorular.length) {
      const n = this.nesil;
      this.isEkle(async () => { if (n === this.nesil && this.soruNo < 0) this.siradakiSoru(); });
    }
  }

  private isEkle(fn: () => Promise<void>) {
    this.is = this.is.then(fn).catch(e => { this.log('hata:', e instanceof Error ? e.message : e); this.yay('hata', { mesaj: String((e as Error)?.message || e) }); this.durum('dinliyor'); });
    return this.is;
  }
  /** İşler bitene kadar bekle (testler) */
  bekle() { return this.is; }

  // ---------------------------------------------------------------- Kullanıcı

  /** Ara transkript: kullanıcı konuşuyor. Kısa bir duraklamada cevap taslağı hazırlanmaya başlar. */
  ara(metin: string, gecikmeMs = 350) {
    if (this.kapali) return;
    this.kullaniciSon = this.simdi();
    if (this.taslakZaman) clearTimeout(this.taslakZaman);
    const t = metin.trim();
    if (t.split(/\s+/).length < 4 || komutBul(t, this.katilimcilar)) return;
    this.taslakZaman = setTimeout(() => this.taslakBaslat(t), gecikmeMs);
  }

  /** Tahmini hazırlık: sıradaki konuşmacı ve cevap taslağı (seslendirilmez; söz bitince benzerse kullanılır) */
  taslakBaslat(metin: string) {
    if (this.kapali) return;
    if (this.taslak && benzerlik(this.taslak.metin, metin) >= 0.95 && this.taslak.metin.length >= metin.length - 3) return;
    this.taslak?.uretim.iptal();
    const s = ilkKonusan(metin, this.katilimcilar, this.sonKonusanlar);
    const mod: Mod = s.neden === 'hitap' ? 'hitap' : 'genel';
    const giris = this.girisBelirle(s.kim, 'cevap', false);
    this.taslak = { metin, kim: s.kim, giris, uretim: this.uret(s.kim, this.mesajlar(s.kim, { mod, giris, taslak: metin })) };
  }

  /** Kullanıcının tamamlanmış sözü */
  soz(metin: string) {
    const t = metin.trim();
    if (!t || this.kapali) return;
    this.kullaniciSon = 0;
    if (this.taslakZaman) { clearTimeout(this.taslakZaman); this.taslakZaman = null; }
    const k = komutBul(t, this.katilimcilar);
    if (k) { this.komut(k, t); return; }
    this.kesUretim(false);
    // Duraklamayla bölünen söz: önceki satır kullanıcınınsa ve yeniyse birleşir
    const son = this.m.canli.at(-1);
    let tur: Tur;
    let birlesti = false;
    if (son?.kim === 'kullanici' && this.simdi() - this.t0 - son.t < 8000) { son.metin = `${son.metin} ${t}`; tur = son; birlesti = true; }
    else tur = this.m.ekle('kullanici', t);
    this.yay('kullanici', { id: tur.id, metin: tur.metin, birlesti });
    const s = ilkKonusan(tur.metin, this.katilimcilar, this.sonKonusanlar);
    this.cevapla(s.kim, s.neden === 'hitap' ? 'hitap' : 'genel', tur.metin);
  }

  /** Klavye 1/2/3: söz o karakterde (konuşmanın akışına göre devam eder) */
  sozVer(kim: Kim) {
    if (this.kapali || !this.katilimcilar.includes(kim)) return;
    this.kesUretim(false);
    this.cevapla(kim, 'hitap');
  }

  komut(k: Komut, ham = '') {
    if (this.kapali && k.tip !== 'kapat') return;
    this.yay('komut', { tip: k.tip, kim: 'kim' in k ? k.kim : null });
    switch (k.tip) {
      case 'sus': this.kesUretim(); this.yay('sus'); this.durum('dinliyor'); return;
      case 'kisa_kes': this.kesUretim(); this.yay('kisa_kes'); this.durum('dinliyor'); return;
      case 'siradaki_soru': this.kesUretim(); this.siradakiSoru(); return;
      case 'son_sozler': this.kesUretim(); this.sonSozler(); return;
      case 'unutma': this.unutma(); return;
      case 'unut': this.unut(); return;
      case 'kapat': void this.bitir(); return;
      case 'soz_ver': {
        this.kesUretim(false);
        const tur = this.m.ekle('kullanici', ham || `${this.ad(k.kim)}, sen ne düşünüyorsun?`);
        this.yay('kullanici', { id: tur.id, metin: tur.metin });
        this.cevapla(k.kim, 'hitap', tur.metin);
      }
    }
  }

  // ---------------------------------------------------------------- Söz sırası

  /** Bir karakter kullanıcıya cevap verir; yönetmen ardından en fazla birkaç kısa karşılık ekler */
  private cevapla(kim: Kim, mod: Mod, metin?: string) {
    const n = this.nesil;
    let giris: number;
    let uretim: Uretim | null = null;
    const tas = this.taslak;
    this.taslak = null;
    if (tas && metin && tas.kim === kim && !tas.uretim.hata && benzerlik(tas.metin, metin) >= 0.85) {
      giris = tas.giris;
      uretim = tas.uretim;
      (this.sonGiris[kim] ??= []).push(giris);
      this.log(`taslak kullanıldı (${kim})`);
    } else {
      tas?.uretim.iptal();
      giris = this.girisBelirle(kim, 'cevap', true);
    }
    // Giriş sesi hemen: istemci önceden seslendirilmiş girişi çalar, asıl cevap arkasından akar
    this.yay('giris', { kim, i: giris, metin: this.a.karakterler[kim].girisler[giris]?.metin ?? '' });
    this.durum('konusuyor');
    this.isEkle(async () => {
      if (n !== this.nesil) return;
      let s = await this.konus(kim, { mod, giris, uretim });
      const konusanlar: Kim[] = [kim];
      let onceki = kim, ardisik = 1, oncelik: Kim | null = null;
      const sinir = this.a.sinirlar.ardisik_karakter;
      while (s && n === this.nesil) {
        const b = takipci({ onceki, cevap: s.metin, katilimcilar: this.katilimcilar, ardisik, mod, sinir, konusanlar, rekabet: this.a.rekabet, olasilik: TAKIP, rastgele: this.r(), oncelik });
        if (!b) break;
        const kes = kesmeKarari({ t: this.simdi(), pencere: this.kesmeP, kullaniciKonusuyor: this.kullaniciKonusuyor, cumleSayisi: s.cumleSayisi, rakip: rakipMi(b, onceki, this.a.rekabet), olasilik: this.a.dogallik.kesme, rastgele: this.r() });
        if (kes) { this.kesmeP.kaydet(this.simdi()); this.planliKes(s); }
        const kesilen = kes ? s : null;
        s = await this.konus(b, { mod: 'sohbet', kesilen, onceki, sonTur: ardisik + 1 >= sinir });
        oncelik = kesilen ? kesilen.kim : null;
        konusanlar.push(b);
        onceki = b;
        ardisik++;
      }
      if (n === this.nesil) this.durum('dinliyor');
    });
  }

  private girisBelirle(kim: Kim, durum: 'cevap' | 'itiraz', kaydet: boolean) {
    const son = (this.sonGiris[kim] ??= []);
    const i = girisSec(this.a.karakterler[kim].girisler, durum, son, this.r());
    if (kaydet) { son.push(i); if (son.length > 8) son.shift(); }
    return i;
  }

  // ---------------------------------------------------------------- Konuşma

  private uret(kim: Kim, mesajlar: ChatMessage[]) {
    const sicaklik = kim === 'friday' ? 0.85 : kim === 'ultron' ? 0.75 : 0.65;
    return new Uretim((onDelta, signal) => this.bag.model(kim, mesajlar, { maxTokens: 260, sicaklik }, onDelta, signal));
  }

  private async konus(kim: Kim, o: KonusSecenek = {}): Promise<KonusmaSonuc | null> {
    const n = this.nesil;
    const id = ++this.seq;
    const k: Konusma = { kim, cumleler: [] };
    this.konusmalar.set(id, k);
    const giris: Giris | null = o.giris != null ? this.a.karakterler[kim].girisler[o.giris] ?? null : null;
    this.yay('konusma', { id, kim, kesilen: o.kesilen?.kim ?? null });
    const sinir = o.cumleSiniri ?? this.a.sinirlar.cumle;
    const t0 = this.simdi();
    let espri = false;
    const yayCumle = (metin: string, atif: number | null) => {
      if (o.kesilen && !k.cumleler.length) this.yay('kes_planli', { id: o.kesilen.id, kim: o.kesilen.kim, kesen: kim });
      const sira = k.cumleler.length;
      if (!sira) this.olcum.ilkCumleMs = this.simdi() - t0;
      k.cumleler.push(metin);
      if (atif) k.atif = atif;
      this.bag.cumleHazir?.(kim, metin);
      this.yay('cumle', { id, kim, sira, metin, atif });
      this.tepkiDene(kim, id, sira);
    };

    if (o.hazir !== undefined) for (const c of cumleler(o.hazir)) yayCumle(c, null);
    else {
      const u = o.uretim ?? this.uret(kim, this.mesajlar(kim, o));
      this.aktif = u;
      let islenen = 0, gorulen = -1;
      for (;;) {
        await u.degisim(gorulen);
        gorulen = u.surum;
        if (n !== this.nesil) { u.iptal(); return null; }
        const h = hamTemizle(u.full);
        espri ||= h.espri;
        const cs = cumleler(h.metin);
        const tamam = u.bitti ? cs.length : /[.!?…]["')”’]*\s*$/.test(h.metin) ? cs.length : cs.length - 1;
        while (islenen < tamam && k.cumleler.length < sinir) {
          const c = await this.cumleIsle(kim, cs[islenen++], k.cumleler.length ? null : giris);
          if (n !== this.nesil) { u.iptal(); return null; }
          if (c) yayCumle(c.metin, c.atif);
        }
        if (k.cumleler.length >= sinir) { u.iptal(); break; }
        if (u.bitti) break;
      }
      if (this.aktif === u) this.aktif = null;
      if (!k.cumleler.length) {
        // Model ya da ağ hata verdi: sahne durmaz, karakter tek cümlelik yedek repliğiyle geçer
        const e = u.hata as Error | null;
        this.log(`${kim}: cevap üretilemedi${e ? ` (${e.message ?? e})` : ' (boş cevap)'}; yedek replik`);
        if (e) this.yay('hata', { mesaj: `${this.ad(kim)}: ${String(e.message ?? e).slice(0, 120)}` });
        yayCumle(this.a.karakterler[kim].yedek, null);
      }
    }
    if (k.tur) return null; // bu arada araya girildi ve döküm kırpıldı
    const metin = k.cumleler.join(' ');
    const tur = this.m.ekle(kim, metin, { espri, atif: k.atif, konusma: id });
    k.tur = tur;
    this.espri.kaydet(kim, espri);
    if (espri) this.m.oneCikar({ tur: 'espri', kim, metin, kaynak: [tur.id] });
    this.sonKonusanlar.push(kim);
    this.yay('konusma_son', { id, kim });
    this.ozetDene();
    return { id, kim, metin, cumleSayisi: k.cumleler.length, tur };
  }

  /** Bir cümle seslendirilmeden önce: giriş uyumu, alıntı süzgeci, geçmişe atıf denetimi */
  private async cumleIsle(kim: Kim, ham: string, giris: Giris | null): Promise<{ metin: string; atif: number | null } | null> {
    let s = giris ? girisUyumla(giris, ham) : ham.trim();
    if (!s) return null;
    const e = bolumEtiketi(s);
    s = alintiYumusat(e.metin, this.bag.alintilar());
    if (!s) return null;
    s = hitapDuzelt(kim, s, this.ad('kullanici'), this.a.karakterler[kim].hitap);
    if (!s.trim()) return null;
    const g = gecmisDogrula(s, e.bolum, { bolumler: this.hb.bolumler, sahne: this.m.canli.map(t => t.metin) });
    if (g.durum === 'uydurma') {
      this.log(`${kim}: hafızada olmayan geçmişe atıf (${g.neden}) → yeniden üretiliyor: "${s.slice(0, 80)}"`);
      const y = await this.yenidenYaz(kim, s);
      return y ? { metin: y, atif: null } : null;
    }
    return { metin: s, atif: g.durum === 'tamam' ? g.bolum : null };
  }

  /** Uydurma geçmiş atfı: cümle atıfsız yeniden üretilir; olmazsa atıf kalıbı çıkarılır; o da olmazsa cümle atlanır */
  private async yenidenYaz(kim: Kim, s: string): Promise<string | null> {
    const temiz = (x: string) => {
      const c = bolumEtiketi(cumleler(hamTemizle(x).metin)[0] ?? '');
      return c.bolum === null && c.metin && gecmisDogrula(c.metin, null, { bolumler: [], sahne: [] }).durum === 'yok' ? c.metin : null;
    };
    const r = await this.bag.model('duzelt', [
      { role: 'system', content: `Sen ${this.ad(kim)}'sın. Verilen cümleyi geçmiş bölümlere ya da önceki konuşmalara HİÇ atıf yapmadan, aynı fikri ve aynı üslubu koruyarak TEK cümle olarak yeniden yaz. Yalnızca cümleyi yaz.` },
      { role: 'user', content: s },
    ], { maxTokens: 90, sicaklik: 0.3 }).catch(() => '');
    return temiz(r) ?? temiz(atifSoy(s));
  }

  /** Kısa tepki: dinleyen bir karakter konuşanın altında tek kelime (dakikada en fazla 2; kullanıcı konuşurken asla) */
  private tepkiDene(kim: Kim, id: number, sira: number) {
    const k = this.a.karakterler;
    const t = tepkiKarari({
      t: this.simdi(), pencere: this.tepkiP, kullaniciKonusuyor: this.kullaniciKonusuyor, konusan: kim, katilimcilar: this.katilimcilar,
      rekabet: this.a.rekabet, tepkiler: Object.fromEntries(this.katilimcilar.map(x => [x, k[x].tepkiler])) as any,
      olasilik: this.a.dogallik.tepki * 0.5, rastgele: this.r,
    });
    if (!t) return;
    this.tepkiP.kaydet(this.simdi());
    const metin = k[t.kim].tepkiler[t.i].metin;
    this.m.ekle(t.kim, metin, { tepki: true });
    this.yay('tepki', { kim: t.kim, i: t.i, metin, hedef: { id, sira } });
  }

  /** Planlı söz kesme: kesilenin dökümü ilk cümlesine iner (istemci gerçekte çalınanı sonra bildirir) */
  private planliKes(s: KonusmaSonuc) {
    const k = this.konusmalar.get(s.id);
    if (!k?.tur || k.cumleler.length < 2) return;
    k.tur.metin = k.cumleler[0];
    k.tur.kesildi = true;
    this.log(`planlı söz kesme: ${s.kim} ilk cümlesinden sonra kesilecek`);
  }

  // ---------------------------------------------------------------- Model mesajları

  private mesajlar(kim: Kim, o: KonusSecenek): ChatMessage[] {
    const c = this.a.karakterler[kim];
    const doldur = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_m, x) => ({
      kullanici: this.ad('kullanici'), hitap: c.hitap, katilimcilar: this.katilimcilar.map(this.ad).join(', '),
      cumle_siniri: String(o.cumleSiniri ?? this.a.sinirlar.cumle), tarih: new Date(this.simdi()).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }),
    } as Record<string, string>)[x] ?? '');
    const soru = this.soruNo >= 0 ? this.bolum.sorular[this.soruNo] : null;
    const sonKullanici = o.taslak ?? [...this.m.canli].reverse().find(t => t.kim === 'kullanici')?.metin ?? '';
    const ilgili = this.hb.ilgili(`${sonKullanici} ${soru ?? ''}`);
    const parca = [
      `BÖLÜM: "${this.bolum.baslik}" · Konu: ${this.bolum.konu}${soru ? `\nŞU ANKİ SORU: ${soru}` : ''}`,
      this.sabit[kim] ?? '',
      ilgili.length ? `İLGİLİ ESKİ BÖLÜM PARÇALARI (kalıcı hafıza):\n${ilgili.map(x => `- ${x}`).join('\n')}` : '',
      this.m.baglam(this.ad),
      o.taslak ? `${this.ad('kullanici')} (şimdi): ${o.taslak}` : '',
      `GÖREV: ${this.talimat(kim, o)}`,
    ];
    return [
      { role: 'system', content: `${doldur(this.bag.prompt('sahne_ortak'))}\n\n${doldur(this.bag.prompt(`sahne_${kim}`))}` },
      { role: 'user', content: parca.filter(Boolean).join('\n\n') },
    ];
  }

  private talimat(kim: Kim, o: KonusSecenek): string {
    const ku = this.ad('kullanici');
    const t = [`Sıra sende (${this.ad(kim)}).`];
    if (o.talimat) t.push(o.talimat);
    else if (o.kesilen) t.push(`${ek(this.ad(o.kesilen.kim), 'ilgi')} sözünü KESİYORSUN: "${this.ad(o.kesilen.kim)}, dur…" gibi kısa bir kesme girişiyle başla ve güçlü itirazını söyle.`);
    else if (o.mod === 'sohbet' && o.onceki) t.push(`Az önce ${this.ad(o.onceki)} konuştu: ona karşılık ver (katıl, itiraz et ya da laf at). Söylediğini tekrar etme; 1-2 cümle yeter.`);
    else if (o.mod === 'hitap') t.push(`${ku} doğrudan sana seslendi: ona cevap ver.`);
    else t.push(`${ek(ku, 'ilgi')} son sözüne cevap ver.`);
    const sonum = [...this.m.canli].reverse().find(x => x.kim === kim && !x.tepki);
    if (sonum?.kesildi && !o.kesilen) t.push('Bir önceki konuşmanda sözün kesilmişti; istersen "Bitirmeme izin verirsen…" diye dönüp yarım kalan fikrini tamamla.');
    const g = o.giris != null ? this.a.karakterler[kim].girisler[o.giris] : null;
    if (g) t.push(`Cevabın şu girişle başladı ve ŞU AN seslendirildi: "${g.metin}". Bu girişi TEKRAR ETME; doğrudan devamını yaz ve girişin tonuyla çelişme.`);
    if (!this.espri.serbest(kim)) t.push('Bu turda espri YAPMA.');
    else t.push(this.r() < this.a.dogallik.espri ? 'Yerindeyse karakterine uygun kısa bir espri yapabilirsin (zorlama).' : 'Bu turda espri şart değil.');
    if (this.hb.bolumler.length && this.r() < this.a.dogallik.atif) t.push('Uygunsa önceki bölümlerden birine kısa ve doğal bir atıf yap (yalnızca kalıcı hafızadakiler; cümle sonuna [bölüm: N]).');
    else t.push('Bu turda önceki bölümlere atıf yapma.');
    if (o.sonTur) t.push(`Sözü sonunda ${ek(ku, 'yonelme')} bırak (kısa bir soruyla ya da ona dönerek).`);
    t.push(`En fazla ${o.cumleSiniri ?? this.a.sinirlar.cumle} cümle.`);
    return t.join(' ');
  }

  // ---------------------------------------------------------------- Araya girme

  /** Yalnızca üretimi durdurur (döküme dokunmaz). tumu: bekleyen taslak da iptal */
  kesUretim(tumu = true) {
    this.nesil++;
    this.aktif?.iptal();
    this.aktif = null;
    if (tumu) { this.taslak?.uretim.iptal(); this.taslak = null; }
    this.is = Promise.resolve();
  }

  /**
   * Kullanıcı araya girdi (barge-in) ya da "sus": üretim iptal; son = istemcide en son çalan cümle. Döküm oraya kadar
   * kırpılır ("sözü kesildi"); henüz çalınmamış sonraki konuşmalar dökümden silinir.
   */
  kes(son: { id: number; sira: number } | null) {
    this.kesUretim();
    if (!son) return;
    for (const [x, k] of [...this.konusmalar]) {
      if (x <= son.id) continue;
      if (k.tur) this.m.sil(k.tur.id);
      this.konusmalar.delete(x);
    }
    this.kirp(son.id, son.sira);
    this.yay('kesildi', { id: son.id, sira: son.sira });
  }
  /** Planlı kesmede istemci gerçekte nerede kestiğini bildirir */
  kesildi(id: number, sira: number) { this.kirp(id, sira); }

  private kirp(id: number, sira: number) {
    const k = this.konusmalar.get(id);
    if (!k) return;
    const kalan = k.cumleler.slice(0, sira + 1).join(' ');
    if (k.tur) {
      if (sira + 1 < k.cumleler.length) { k.tur.metin = kalan || '…'; k.tur.kesildi = true; }
      else if (k.tur.kesildi) { k.tur.metin = kalan; }
    } else if (kalan) {
      k.tur = this.m.ekle(k.kim, kalan, { kesildi: true, konusma: id });
      this.sonKonusanlar.push(k.kim);
    }
  }

  // ---------------------------------------------------------------- Bölüm akışı

  siradakiSoru() {
    const b = this.bolum;
    const n = this.nesil;
    if (this.soruNo + 1 >= b.sorular.length) {
      const kim = this.katilimcilar.includes('jarvis') ? 'jarvis' : this.katilimcilar[0];
      this.isEkle(async () => { await this.konus(kim, { hazir: `Listemizdeki sorular bitti ${this.a.karakterler[kim].hitap}. Dilerseniz son sözlere geçelim.` }); if (n === this.nesil) this.durum('dinliyor'); });
      return;
    }
    this.soruNo++;
    const soru = b.sorular[this.soruNo];
    this.yay('soru', { no: this.soruNo, metin: soru, toplam: b.sorular.length });
    this.m.ekle('kullanici', `Sıradaki soru: ${soru}`);
    const s = ilkKonusan(soru, this.katilimcilar, this.sonKonusanlar);
    this.cevapla(s.kim, 'genel', undefined);
  }

  sonSozler() {
    this.yay('son_sozler');
    const n = this.nesil;
    this.durum('konusuyor');
    this.isEkle(async () => {
      for (const kim of this.katilimcilar) {
        if (n !== this.nesil) return;
        await this.konus(kim, { talimat: 'Sahne kapanıyor: bu bölüme TEK cümlelik kapanış sözünü söyle; karakterine uygun, istersen esprili.', cumleSiniri: 1 });
      }
      if (n === this.nesil) this.durum('dinliyor');
    });
  }

  private ozetTaslagi() {
    return { no: this.bolumNo, slug: this.slug, baslik: this.bolum.baslik, tarih: new Date(this.t0).toISOString().slice(0, 10), konu: this.bolum.konu, sorular: this.bolum.sorular };
  }

  /** "Bunu unutma": son söylenen kalıcı hafızaya önemli olarak işaretlenir */
  unutma() {
    const t = this.m.sonSoylenen();
    if (!t) { this.yay('bilgi', { metin: 'Hafızaya alınacak bir şey yok.' }); return; }
    const o: Oge = { id: `o${t.id}-${this.simdi().toString(36)}`, metin: `${this.ad(t.kim)}: ${t.metin}`, kaynak: [t.id], tur: 'onemli', kim: t.kim, onemli: true };
    this.m.oneCikar(o);
    this.onemliler.push(o);
    this.bag.hafiza.onemliEkle(this.ozetTaslagi(), o);
    this.yay('bilgi', { metin: `📌 Hafızaya alındı: ${o.metin.slice(0, 90)}` });
  }

  /** "Bunu unut": son söylenen ve ondan türetilen özet/öne çıkan/kalıcı maddeler silinir */
  unut() {
    const t = this.m.sonSoylenen();
    if (!t) return;
    const n = this.m.unut(t.id) + this.bag.hafiza.turdanSil(this.bolumNo, t.id);
    this.onemliler = this.onemliler.filter(o => !o.kaynak.includes(t.id));
    this.yay('unutuldu', { tur: t.id, konusma: t.konusma ?? null });
    this.yay('bilgi', { metin: `🗑 Unutuldu${n ? ` (${n} türev de silindi)` : ''}` });
  }

  /** "Şimdiye kadar" özeti: eski turlar biriktikçe arka planda (sohbeti bekletmez) */
  private ozetDene() {
    if (this.ozetIsi || !this.m.ozetGerekli()) return;
    const { turlar, kadar } = this.m.ozetlenecek();
    const ad = this.ad;
    this.ozetIsi = this.bag.model('ozet', [
      { role: 'system', content: this.bag.prompt('sahne_ozet') },
      { role: 'user', content: this.m.dokum(ad, turlar) },
    ], { maxTokens: 700, sicaklik: 0.1 })
      .then(h => ozetJson(h), () => null)
      .then(r => { this.m.ozetUygula(r && r.ozet.length ? r : basitOzet(turlar, ad), kadar); })
      .finally(() => { this.ozetIsi = null; this.ozetDene(); });
  }

  // ---------------------------------------------------------------- Kapanış ve arşiv

  /** "Sahneyi kapat": bölüm özeti kalıcı hafızaya yazılır, karakter hafızası güncellenir */
  async bitir(): Promise<BolumOzeti | null> {
    if (this.kapali) return this.sonuc;
    this.kesUretim();
    this.kapali = true;
    this.durum('arsiv');
    await this.ozetIsi?.catch(() => {});
    let b: BolumOzeti | null = null;
    if (this.m.canli.filter(t => !t.tepki).length >= 2) {
      b = await this.bolumOzeti();
      this.bag.hafiza.bolumKaydet(b);
      this.bag.hafiza.karakterGuncelle(b.no, this.karakterGuncellemesi);
    }
    this.sonuc = b;
    this.yay('kapandi', { ozet: b });
    this.bag.kapandi?.(b);
    this.durum('kapandi');
    return b;
  }

  private async bolumOzeti(): Promise<BolumOzeti> {
    const b = this.bolum;
    const sistem = this.bag.prompt('sahne_bolum_ozeti').replace(/\{\{kullanici\}\}/g, this.ad('kullanici'));
    const girdi = `Bölüm: ${b.baslik}\nKonu: ${b.konu}\nSorular: ${b.sorular.join(' | ') || '—'}\n\n${this.m.dokum(this.ad)}`.slice(-40_000);
    let r: ReturnType<typeof bolumOzetiJson> = null;
    try { r = bolumOzetiJson(await this.bag.model('arsiv', [{ role: 'system', content: sistem }, { role: 'user', content: girdi }], { maxTokens: 1500, sicaklik: 0.2 })); } catch { r = null; }
    if (!r || (!r.alanlar.tutumlar.length && !r.alanlar.kullanici.length && !r.alanlar.anlar.length)) r = basitBolumOzeti(this.m, b.sorular);
    // Unutulan turlardan türetilmiş maddeler kalıcı hafızaya girmez
    const unutulan = new Set(this.m.turlar.filter(t => t.unutuldu).map(t => t.id));
    const temiz = <T extends Oge>(x: T[]) => x.filter(o => !o.kaynak.some(k => unutulan.has(k)));
    const mevcut = this.bag.hafiza.bolum(this.bolumNo);
    const onemli = [...(mevcut?.onemli ?? []), ...this.onemliler].filter((o, i, d) => d.findIndex(x => x.kaynak.join() === o.kaynak.join()) === i);
    const sorulan = this.soruNo >= 0 ? b.sorular.slice(0, this.soruNo + 1) : b.sorular;
    this.karakterGuncellemesi = r.karakterler as Partial<Record<Kim, Partial<Record<KarakterAlani, { metin: string; sebep?: string }[]>>>>;
    return {
      ...this.ozetTaslagi(), sorular: sorulan,
      tutumlar: temiz(r.alanlar.tutumlar), kullanici: temiz(r.alanlar.kullanici), cozulmeyen: temiz(r.alanlar.cozulmeyen),
      anlar: temiz(r.alanlar.anlar), sonraya: temiz(r.alanlar.sonraya), onemli: temiz(onemli),
    };
  }
}
