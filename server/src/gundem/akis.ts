// Gündem Dedektifi · akış: X gündemi → siyasi olmayan ilk N başlık → her başlıkta öne çıkan tweetler → doğrulama kartı.
// İlerleme ve kartlar olay olarak yayınlanır (Jarvis arayüzü kartları gösterir, "konusan" cihaz sesli özeti söyler).
import { readFileSync } from 'node:fs';
import { GundemTarayici, type Baslik, type GundemAyar, type GundemSurucu, type Tweet } from './tarayici.js';
import { MevcutChrome } from './mevcutChrome.js';
import { basligiDogrula, basliklariGoruntudenOku, basliklariSec, claudeVar, kartSuz, sonOzet, tweetleriGoruntudenOku, type Kart } from './dogrula.js';
import { adaylariSec, ANLATIM, gecmiseEkle, gecmiseGoreSirala, gecmisOku, damgaCumlesi, etiketHukmu, finalCumlesi, goruntulenme, HUKUM_DAMGA, hukumCumlesi, kacGunOnce, konusmaSuresi, metindenHukum, sayiYaz, siradakiCumlesi, sonCurutmeler, taramaCumlesi, taramaSonucuCumlesi, tweetleriEsle, type Aday, type ViralHukum } from './viral.js';
import { bekle, rastgeleBekleme } from './tarayici.js';

export const gundemAyar = (): GundemAyar => JSON.parse(readFileSync(new URL('./ayarlar.json', import.meta.url), 'utf8'));

export type GundemOlay =
  | { type: 'gundem'; adim: 'basladi' | 'giris-gerekli' | 'gundem' | 'secildi' | 'okunuyor' | 'kontrol' | 'kart' | 'bitti' | 'hata' | 'bekliyor' | 'anlatim'; metin?: string; onyukle?: string[]; kart?: Kart; basliklar?: string[]; ozet?: string; konusan: string; yol?: 'claude' | 'jarvis'; mod?: 'gundem' | 'viral' };

let calisiyor: { iptal: boolean } | null = null;
/** Tarayıcı çalıştırmalar arasında açık kalır (girişten sonra ve çekimde son sayfa görünsün); kapandıysa yeniden açılır */
let acik: { tur: string; s: GundemSurucu } | null = null;
async function tarayiciAl(ayar: GundemAyar): Promise<GundemSurucu> {
  const tur = ayar.tarayici ?? 'mevcut';
  if (acik?.tur === tur && (await acik.s.canli().catch(() => false))) {
    try { await acik.s.oneGetir(); return acik.s; } catch { /* pencere kapanmış */ }
  }
  await acik?.s.kapat().catch(() => {});
  acik = null;
  const t: GundemSurucu = tur === 'ayri' ? new GundemTarayici(ayar, log) : new MevcutChrome(ayar, log);
  await t.ac();
  acik = { tur, s: t };
  return t;
}
export const gundemCalisiyor = () => !!calisiyor;
export function gundemDurdur() { if (calisiyor) { calisiyor.iptal = true; } }

const log = (s: string) => console.log(`[gündem] ${s}`);

export async function gundemDedektifi(konusan: string, yayinla: (o: GundemOlay) => void): Promise<void> {
  if (calisiyor) throw new Error('Gündem Dedektifi zaten çalışıyor');
  const ayar = gundemAyar();
  calisiyor = { iptal: false };
  const olay = (o: Omit<Extract<GundemOlay, { type: 'gundem' }>, 'type' | 'konusan'>) => yayinla({ type: 'gundem', konusan, ...o });
  const kartlar: Kart[] = [];
  const iptal = () => calisiyor?.iptal;
  let t!: GundemSurucu;
  try {
    olay({ adim: 'basladi', metin: 'X açılıyor…', yol: claudeVar() ? 'claude' : 'jarvis' });
    t = await tarayiciAl(ayar);
    await t.gundemeGit();
    if (!(await t.oturumVar())) {
      log('oturum kapalı: giriş sayfası açık bırakıldı');
      await t.git('https://x.com/i/flow/login').catch(() => {});
      olay({ adim: 'giris-gerekli', metin: "Önce X'e giriş yapman lazım efendim. Giriş sayfasını açık bıraktım." });
      return; // tarayıcı açık kalır; kullanıcı giriş yapar
    }
    // Hız sınırı / hata sayfası: 30 sn bekle, bir kez yeniden dene
    if (await t.hataSayfasi()) {
      olay({ adim: 'bekliyor', metin: 'X bir hata verdi, 30 saniye bekliyorum…' });
      await new Promise(r => setTimeout(r, 30_000));
      await t.gundemeGit();
      if (await t.hataSayfasi()) throw new Error('X şu an cevap vermiyor (hız sınırı ya da hata sayfası)');
    }
    olay({ adim: 'gundem', metin: 'Gündem okunuyor…' });
    let liste = await t.basliklariOku(15);
    let goruntudenOkundu = false;
    if (!liste.length) {
      log('gündem seçicisi bulunamadı: ekran görüntüsüyle okunuyor');
      liste = await basliklariGoruntudenOku(await t.ekranGoruntusu());
      goruntudenOkundu = true;
    }
    if (!liste.length) throw new Error('Gündem başlıkları okunamadı');
    log(`${liste.length} başlık: ${liste.map(b => b.baslik).join(' · ')}`);
    const secilen = await basliklariSec(liste, ayar.kontrol_edilecek_baslik_sayisi, ayar.siyasi_filtre, log);
    if (!secilen.length) throw new Error('Kontrol edilecek uygun (siyasi olmayan) başlık seçilemedi');
    olay({ adim: 'secildi', basliklar: secilen.map(b => b.baslik), metin: `${secilen.length} başlık seçildi` });

    for (const b of secilen) {
      if (iptal()) break;
      olay({ adim: 'okunuyor', metin: `Okunuyor: ${b.baslik}` });
      let tweetler: Tweet[] = [];
      try {
        if (goruntudenOkundu) await t.git(`https://x.com/search?q=${encodeURIComponent(b.baslik)}&src=trend_click`);
        else { await t.gundemeGit(); await t.basligiAc((await yenidenBul(t, b)) ?? b); }
        if (await t.hataSayfasi()) {
          olay({ adim: 'bekliyor', metin: 'X bir hata verdi, 30 saniye bekliyorum…' });
          await new Promise(r => setTimeout(r, 30_000));
          await t.yenile();
          if (await t.hataSayfasi()) throw new Error('X şu an cevap vermiyor');
        }
        tweetler = await t.tweetleriOku(ayar.baslik_basina_tweet);
        if (!tweetler.length) tweetler = await tweetleriGoruntudenOku(await t.ekranGoruntusu(), ayar.baslik_basina_tweet);
      } catch (e) {
        log(`"${b.baslik}" okunamadı: ${(e as Error).message}`);
        if (/cevap vermiyor/.test((e as Error).message)) { olay({ adim: 'hata', metin: `X cevap vermiyor; şimdiye kadar bulduklarımı gösteriyorum.` }); break; }
      }
      if (iptal()) break;
      olay({ adim: 'kontrol', metin: `Kontrol ediliyor: ${b.baslik}` });
      const kart = await basligiDogrula(b, tweetler).catch(e => { log(`doğrulama hatası: ${(e as Error).message}`); return null; });
      if (kart) { kartlar.push(kart); olay({ adim: 'kart', kart }); log(`${b.baslik} → ${kart.sonuc} (${kart.guven})`); }
    }
    olay({ adim: 'bitti', ozet: sonOzet(kartlar) });
  } catch (e) {
    const m = (e as Error).message;
    log(`hata: ${m}`);
    olay({ adim: 'hata', metin: m, ozet: kartlar.length ? sonOzet(kartlar) : undefined });
  } finally {
    calisiyor = null; // tarayıcı açık kalır; sonraki çalıştırma aynı pencereyi kullanır
  }
}

/** Gündem sayfası yenilenince sıra değişmiş olabilir: aynı başlığı adıyla bul */
async function yenidenBul(t: GundemSurucu, b: Baslik): Promise<Baslik | null> {
  const liste = await t.basliklariOku(20);
  return liste.find(x => x.baslik === b.baslik) ?? null;
}


// =============================================================== Yalan Avcısı (viral yalanlar)
/** X'te arama sonuçlarından tweet okuma (vurgulayarak): metin, görsel, kimlik, görüntülenme */
interface AramaTweeti { id: string | null; metin: string; foto: string | null; etkilesim: string | null }
async function aramaTweetiOku(t: GundemSurucu, i: number): Promise<AramaTweeti | null> {
  return t.js<AramaTweeti | null>(`
    const a = document.querySelectorAll('article[data-testid="tweet"]')[${i}];
    if (!a) return null;
    J.vurgula(a);
    const m = a.querySelector('[data-testid="tweetText"]');
    const img = a.querySelector('[data-testid="tweetPhoto"] img');
    const zaman = a.querySelector('a[href*="/status/"] time');
    const href = zaman && zaman.parentElement ? zaman.parentElement.getAttribute('href') : null;
    const grup = a.querySelector('[role="group"][aria-label]');
    return { id: href ? href.split('/status/')[1].split(/[/?]/)[0] : null, metin: m ? m.innerText.trim() : '', foto: img ? img.src : null,
      etkilesim: grup ? grup.getAttribute('aria-label') : null };`).catch(() => null);
}

/** Doğrulama yazısını aç, hükmü oku (Teyit: sayfadaki etiket · diğerleri: yazının sonucu) ve etiketi vurgula */
async function hukumOku(t: GundemSurucu, a: Aday): Promise<ViralHukum> {
  await t.git(a.url);
  if (/teyit\.org/.test(a.url)) {
    const etiket = await t.js<string | null>(`
      const el = [...document.querySelectorAll('span, div, strong')].find(e => e.children.length === 0 && /^(yanlış|yanıltıcı|doğru|karma|belirsiz|kanıtsız|kısmen doğru|bağlam dışı)$/i.test((e.textContent || '').trim()));
      if (!el) return null; J.vurgula(el.parentElement || el); return el.textContent.trim();`).catch(() => null);
    return etiketHukmu(etiket);
  }
  const metin = await t.js<string>(`
    const m = document.querySelector('article') || document.querySelector('main') || document.body;
    const h = document.querySelector('h1'); if (h) J.vurgula(h);
    return (m.innerText || '').slice(0, 7000);`).catch(() => '');
  return metin ? metindenHukum(a.baslik, metin) : 'belirsiz';
}

/** Arama sonuçlarındaki ilk n tweet, vurgulamadan tek seferde (tarama aşaması) */
async function aramaSonuclari(t: GundemSurucu, n: number): Promise<AramaTweeti[]> {
  return (await t.js<AramaTweeti[]>(`
    const ilk = document.querySelector('article[data-testid="tweet"]'); if (ilk) J.vurgula(ilk);
    return [...document.querySelectorAll('article[data-testid="tweet"]')].slice(0, ${n}).map(a => {
      const m = a.querySelector('[data-testid="tweetText"]');
      const zaman = a.querySelector('a[href*="/status/"] time');
      const href = zaman && zaman.parentElement ? zaman.parentElement.getAttribute('href') : null;
      const grup = a.querySelector('[role="group"][aria-label]');
      return { id: href ? href.split('/status/')[1].split(/[/?]/)[0] : null, metin: m ? m.innerText.trim() : '', foto: null, etkilesim: grup ? grup.getAttribute('aria-label') : null };
    });`).catch(() => [])) ?? [];
}

const aramaAdresi = (a: Aday) => `https://x.com/search?q=${encodeURIComponent(a.arama)}&src=typed_query&f=top`;
async function tweetBekle(t: GundemSurucu, ms: number) {
  for (let i = 0; i < ms / 500 && !(await t.js<boolean>(`return !!document.querySelector('article[data-testid="tweet"]');`).catch(() => false)); i++) await bekle(500);
}

export async function viralAvi(konusan: string, yayinla: (o: GundemOlay) => void): Promise<void> {
  if (calisiyor) throw new Error('Gündem Dedektifi zaten çalışıyor');
  const ayar = gundemAyar();
  calisiyor = { iptal: false };
  const olay = (o: Omit<Extract<GundemOlay, { type: 'gundem' }>, 'type' | 'konusan'>) => yayinla({ type: 'gundem', konusan, mod: 'viral', ...o });
  const iptal = () => calisiyor?.iptal;
  const hedef = Math.max(1, Math.min(4, ayar.kontrol_edilecek_baslik_sayisi - 1)); // 3 yalan
  const kartlar: Kart[] = [];
  let toplamGor = 0;
  /** Anlatım: komutu veren cihaz söyler. beklesin: cümle bitene kadar akış durur (kilit anlar) */
  const soyle = async (metin: string, beklesin = false) => {
    olay({ adim: 'anlatim', metin });
    if (beklesin) await bekle(konusmaSuresi(metin));
  };
  try {
    olay({ adim: 'basladi', metin: 'Son çürütülen iddialar alınıyor…', onyukle: Object.values(ANLATIM) });
    await soyle(ANLATIM.basla);
    const liste = await sonCurutmeler(45);
    if (!liste.length) throw new Error('Doğrulama kuruluşlarına ulaşılamadı');
    const gecmis = gecmisOku();
    const adaylar = await adaylariSec(gecmiseGoreSirala(liste, gecmis, hedef + 6).slice(0, 40), hedef + 5, ayar.siyasi_filtre);
    if (adaylar.length < hedef + 2) {
      // Yeni iddialar yetmedi: daha önce boş çıkan/gösterilenler de havuza girer (hükmü doğru çıkanlar asla)
      const secilen = new Set(adaylar.map(a => a.url));
      const ek = gecmiseGoreSirala(liste, gecmis, Infinity).filter(c => !secilen.has(c.url)).slice(0, 40);
      adaylar.push(...(await adaylariSec(ek, hedef + 5 - adaylar.length, ayar.siyasi_filtre)).filter(a => !secilen.has(a.url)));
    }
    log(`yalan avı: ${liste.length} çürütme · ${adaylar.length} aday: ${adaylar.map(a => a.kisa).join(' · ')}`);
    if (!adaylar.length) throw new Error('Aranacak uygun (siyasi olmayan) iddia seçilemedi');

    const t = await tarayiciAl(ayar);
    await t.gundemeGit();
    if (!(await t.oturumVar())) {
      await t.git('https://x.com/i/flow/login').catch(() => {});
      olay({ adim: 'giris-gerekli', metin: "Önce X'e giriş yapman lazım efendim. Giriş sayfasını açık bıraktım." });
      return;
    }

    // ---- 1) Hızlı tarama: her adayın arama sonucu tek seferde okunur, eşleştirme arka planda sürer
    await soyle(taramaCumlesi(adaylar.length));
    type Tarama = { a: Aday; tweetler: AramaTweeti[]; yayanlar: AramaTweeti[] };
    const sonuclar: Promise<Tarama>[] = [];
    let bulunan = 0;
    for (const [i, a] of adaylar.entries()) {
      if (iptal() || bulunan >= hedef) break;
      olay({ adim: 'okunuyor', metin: `Taranıyor (${i + 1}/${adaylar.length}): ${a.kisa}` });
      await t.git(aramaAdresi(a));
      if (await t.hataSayfasi()) {
        olay({ adim: 'bekliyor', metin: 'X bir hata verdi, 30 saniye bekliyorum…' });
        await bekle(30_000);
        await t.yenile();
        if (await t.hataSayfasi()) throw new Error('X şu an cevap vermiyor');
      }
      await tweetBekle(t, 6000);
      const tweetler = (await aramaSonuclari(t, 5)).filter(x => x.metin);
      const p = (tweetler.length ? tweetleriEsle(a.iddia, tweetler) : Promise.resolve([] as string[])).then(durum => {
        const yayanlar = tweetler.filter((_, k) => durum[k] === 'yayiyor').slice(0, 2);
        log(`tarama "${a.kisa}": ${tweetler.length} tweet · ${yayanlar.length} yayıyor`);
        if (yayanlar.length) bulunan++; else gecmiseEkle({ url: a.url, sonuc: 'bos' });
        return { a, tweetler, yayanlar };
      });
      sonuclar.push(p);
    }
    const bulunanlar = (await Promise.all(sonuclar)).filter(x => x.yayanlar.length).slice(0, hedef);
    if (!bulunanlar.length || iptal()) { olay({ adim: 'bitti', ozet: finalCumlesi(0, 0) }); return; }
    olay({ adim: 'secildi', basliklar: bulunanlar.map(x => x.a.kisa), metin: `${bulunanlar.length} iddia hâlâ yayılıyor` });

    // ---- 2) Gösteri: yalnızca hâlâ yayılanlar · doğrulama yazısı → X → "Buldum" → damga
    let ilk = true;
    for (const { a, yayanlar: taranan } of bulunanlar) {
      if (iptal()) break;
      await soyle(ilk ? taramaSonucuCumlesi(bulunanlar.length, a.kisa) : siradakiCumlesi(a.kisa));
      ilk = false;
      olay({ adim: 'okunuyor', metin: `${a.kaynak} analizi: ${a.kisa}` });
      const hukum = await hukumOku(t, a);
      log(`"${a.kisa}" · ${a.kaynak} hükmü: ${hukum}`);
      if (hukum !== 'yanlis' && hukum !== 'yaniltici') { gecmiseEkle({ url: a.url, sonuc: 'dogru' }); await soyle(ANLATIM.dogru, true); continue; }
      await soyle(hukumCumlesi(a.kaynak, a.tarih, hukum), true); // yazı ekranda dururken söylenir
      if (iptal()) break;

      await soyle(ANLATIM.ara);
      olay({ adim: 'okunuyor', metin: `X'te: ${a.kisa}` });
      await t.git(aramaAdresi(a));
      await tweetBekle(t, 8000);
      // Tweetler tek tek okunur (vurgulanarak); yayan tweete gelince durulur
      const yayanIdler = new Set(taranan.map(y => y.id).filter(Boolean) as string[]);
      let ilkYayan: AramaTweeti | null = null;
      for (let i = 0; i < 5 && !iptal(); i++) {
        const tw = await aramaTweetiOku(t, i);
        if (!tw) break;
        if (tw.id && yayanIdler.has(tw.id)) { ilkYayan = tw; break; }
        await bekle(rastgeleBekleme([700, 1200]));
      }
      ilkYayan ??= taranan[0];
      if (ilkYayan.id) await t.js(`const a = J.tweetBul(${JSON.stringify(ilkYayan.id)}); if (a) J.vurgula(a); return !!a;`).catch(() => false);
      await soyle(taranan.length > 1 ? ANLATIM.buldumCok : ANLATIM.buldum, true);
      const alt = `${a.kaynak} · ${kacGunOnce(a.tarih)} çürüttü`;
      const damgala = (id: string) => t.js(`const a = J.tweetBul(${JSON.stringify(id)}); if (a) { J.vurgula(a); J.damga(a, ${JSON.stringify(hukum)}, ${JSON.stringify(HUKUM_DAMGA[hukum])}, ${JSON.stringify(alt)}); } return !!a;`).catch(() => false);
      const gor = taranan.map(y => goruntulenme(y.etkilesim) ?? 0).reduce((x, y) => x + y, 0);
      toplamGor += gor;
      if (ilkYayan.id) await damgala(ilkYayan.id);
      const sesli = damgaCumlesi(hukum, gor);
      const kart = kartSuz({
        baslik: a.kisa, iddia: a.iddia, sonuc: hukum, guven: 95,
        aciklama: `${a.kaynak} bu iddiayı ${kacGunOnce(a.tarih)} ${hukum === 'yanlis' ? 'yanlışladı' : 'yanıltıcı buldu'}. X'te hâlâ yayan ${taranan.length} tweet buldum${gor ? `; toplam ${sayiYaz(gor)} görüntülenme` : ''}.`,
        gorsel_notu: null,
        kaynaklar: [{ ad: `${a.kaynak}: ${a.baslik.slice(0, 80)}`, url: a.url }],
        sesli_ozet: sesli,
      }, a.kisa, new Set([a.url]));
      kartlar.push(kart);
      gecmiseEkle({ url: a.url, sonuc: 'kart' });
      olay({ adim: 'kart', kart });
      await bekle(konusmaSuresi(sesli));
      for (const y of taranan) if (y.id && y.id !== ilkYayan.id) { await damgala(y.id); await bekle(1200); }
      await bekle(1500); // damga ekranda kalsın
    }
    olay({ adim: 'bitti', ozet: finalCumlesi(kartlar.length, toplamGor) });
  } catch (e) {
    const m = (e as Error).message;
    log(`yalan avı hatası: ${m}`);
    olay({ adim: 'hata', metin: m, ozet: kartlar.length ? `${kartlar.length} yalan buldum efendim.` : undefined });
  } finally {
    calisiyor = null;
  }
}
