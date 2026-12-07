// Yalan Avcısı: doğrulama kuruluşlarının (Teyit, Malumatfuruş) son çürüttüğü iddiaları X'te arar; iddiayı hâlâ
// doğruymuş gibi yayan tweetleri bulur, tweetin üstüne damga basar ve sesli söyler.
// Hüküm modelin değil doğrulama kuruluşunundur: Teyit'te sayfadaki etiket, Malumatfuruş'ta yazının kendi sonucu.
// Model yalnızca (1) aday seçer, (2) hangi tweetin iddiayı yaydığını ayırır.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Parser from 'rss-parser';
import { DOGRULAMA_BESLEMELERI } from '../newsSources.js';
import { gundemDeps, jsonAl } from './dogrula.js';

export interface Curutme { kaynak: string; baslik: string; ozet: string; url: string; tarih: string }
export interface Aday extends Curutme { iddia: string; kisa: string; arama: string }
export type ViralHukum = 'yanlis' | 'yaniltici' | 'dogru' | 'belirsiz';
export type TweetDurum = 'yayiyor' | 'yalanliyor' | 'ilgisiz';

const parser = new Parser({ timeout: 8000, headers: { 'User-Agent': 'Mozilla/5.0 (Jarvis veri okuyucu)' } });

export const viralDeps = {
  /** Daha önce denenen iddialar (yerel, repoya girmez) */
  gecmisDosya: join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'yalan-avi-gecmis.json'),
  /** Son çürütmeler (RSS). Testte sahte veri verilir. */
  async beslemeler(): Promise<Curutme[]> {
    const out: Curutme[] = [];
    // WordPress beslemesi sayfa başına 10-20 yazı veriyor: havuz tükenmesin diye birkaç sayfa okunur
    const sayfalar = DOGRULAMA_BESLEMELERI.flatMap(b => [1, 2, 3, 4].map(n => ({ ...b, url: n === 1 ? b.url : `${b.url}${b.url.includes('?') ? '&' : '?'}paged=${n}` })));
    const gorulen = new Set<string>();
    await Promise.all(sayfalar.map(async b => {
      try {
        const f = await parser.parseURL(b.url);
        for (const it of f.items.slice(0, 30)) {
          if (!it.link || gorulen.has(it.link)) continue;
          gorulen.add(it.link);
          const baslik = (it.title ?? '').replace(/\s+/g, ' ').trim();
          if (baslik && it.link) out.push({ kaynak: b.ad, baslik, ozet: (it.contentSnippet ?? '').replace(/\s+/g, ' ').trim().slice(0, 300), url: it.link, tarih: (it.isoDate ?? it.pubDate ?? '').slice(0, 10) });
        }
      } catch { /* kaynak cevap vermedi */ }
    }));
    return out;
  },
};

/** Cinsellik, çıplaklık ve beden içerikli iddialar (çekimde yer almasın): kodda kesin elenir, model ayrıca eler */
export const CINSELLIK = /s[üu]tyen|i[çc] [çc]ama[şs][ıi]r|[çc][ıi]plak|cinsel|seks|porno|m[üu]stehcen|travesti|taciz|tecav[üu]z|erotik|striptiz|genelev|fuhu[şs]|te[şs]hir|mayo|bikini|g[öo][ğg][üu]s/i;

/** Son `gun` günün çürütmeleri; quiz/derleme yazıları ve cinsellik içerenler hariç, yeniden eskiye */
export async function sonCurutmeler(gun = 45, simdi = Date.now()): Promise<Curutme[]> {
  const sinir = new Date(simdi - gun * 86_400_000).toISOString().slice(0, 10);
  return (await viralDeps.beslemeler())
    .filter(c => !c.tarih || c.tarih >= sinir)
    .filter(c => !/quiz|haftanın|bülten|röportaj|yöntem|nasıl doğrula/i.test(c.baslik))
    .filter(c => !CINSELLIK.test(`${c.baslik} ${c.ozet}`))
    .sort((a, b) => b.tarih.localeCompare(a.tarih));
}

export const adayIstemi = (liste: Curutme[], n: number, siyasiFiltre: boolean) =>
  `Aşağıda doğrulama kuruluşlarının son yayımladığı analizler var (çoğu yanlış çıkmış iddialar). ` +
  `${siyasiFiltre ? 'Siyaset, parti, seçim, siyasetçi, dini kutuplaşma ve terör/şiddet içerenleri ELE. ' : ''}` +
  `Cinsellik, çıplaklık, iç çamaşırı, beden ve cinsel kimlik içerenleri de her zaman ELE. ` +
  `Yalnızca yayılan iddianın YANLIŞ ya da YANILTICI çıktığı analizleri seç (uydurma söz, yanlış kişiye atfedilen söz, ` +
  `başka yere/zamana ait video da yanlıştır). İçeriği DOĞRULAYAN yazıları (fotoğraf/video gerçek, "... ait olduğu ` +
  `belirtilerek kullanılıyor" diye künyesini onaylayan) ve derleme/genel bilgi yazılarını ("... vakaları") ELE. ` +
  `Kalanlardan X'te (Twitter) viral olmuş olma ihtimali en yüksek ${n} tanesini seç: şaşırtıcı video/fotoğraf, ` +
  `ünlü/kurum adına uydurma söz, "yasak geliyor" tarzı haberler. Her biri için:\n` +
  `- iddia: yayılan iddianın kendisi, doğruymuş gibi, tek cümle (ör. "Kanada'da sütyensiz gezen kadınlara para cezası kesilecek")\n` +
  `- kisa: 2-4 kelimelik konu (ör. "Kanada sütyen cezası")\n` +
  `- arama: X'te bu iddiayı paylaşan tweetleri bulacak 2-4 kelimelik Türkçe arama (tırnak, # ve operatör yok)\n` +
  `Yalnızca JSON: {"adaylar": [{"no": n, "iddia": "...", "kisa": "...", "arama": "..."}]}\n\n` +
  liste.map((c, i) => `${i}: [${c.kaynak} · ${c.tarih}] ${c.baslik}${c.ozet ? ` — ${c.ozet.slice(0, 160)}` : ''}`).join('\n');

export async function adaylariSec(liste: Curutme[], n: number, siyasiFiltre: boolean): Promise<Aday[]> {
  if (!liste.length) return [];
  const ham = jsonAl(await gundemDeps.chat(adayIstemi(liste, n, siyasiFiltre)).catch(() => ''));
  const out: Aday[] = [];
  for (const a of Array.isArray(ham?.adaylar) ? ham.adaylar : []) {
    const c = liste[Number(a?.no)];
    const iddia = String(a?.iddia ?? '').trim(), arama = String(a?.arama ?? '').replace(/["#]/g, '').trim();
    if (!c || !iddia || !arama || out.some(x => x.url === c.url)) continue;
    out.push({ ...c, iddia: iddia.slice(0, 200), kisa: String(a?.kisa ?? '').trim().slice(0, 40) || c.baslik.slice(0, 40), arama: arama.slice(0, 60) });
  }
  return out.slice(0, n);
}

/** Teyit'in sayfadaki hüküm etiketi → hüküm */
export function etiketHukmu(etiket: string | null | undefined): ViralHukum {
  const e = (etiket ?? '').toLocaleLowerCase('tr').trim();
  if (/^yanlış|^yanlis/.test(e)) return 'yanlis';
  if (/yanıltıcı|yaniltici|bağlam dışı|baglam disi/.test(e)) return 'yaniltici';
  if (/^doğru|^dogru/.test(e)) return 'dogru';
  return 'belirsiz';
}

/** Malumatfuruş: hüküm yazının metninde (etiket yok); model yalnızca yazının vardığı sonucu okur */
export async function metindenHukum(baslik: string, metin: string): Promise<ViralHukum> {
  const ham = jsonAl(await gundemDeps.chat(
    `Aşağıda bir doğrulama kuruluşunun analiz yazısı var. Yazının VARDIĞI SONUCU oku (kendi fikrini katma): ` +
    `iddia yanlış/uydurma/kurgu ise "yanlis", gerçek ama bağlamından koparılmış/eski/abartılı ise "yaniltici", ` +
    `doğruysa "dogru", yazı net sonuç vermiyorsa "belirsiz". Yalnızca JSON: {"hukum": "..."}\n\nBAŞLIK: ${baslik}\n\n${metin.slice(0, 6000)}`,
  ).catch(() => ''));
  const h = String(ham?.hukum ?? '');
  return (['yanlis', 'yaniltici', 'dogru'] as const).find(x => x === h) ?? 'belirsiz';
}

export const eslesmeIstemi = (iddia: string, tweetler: { metin: string }[]) =>
  `Doğrulama kuruluşlarının YANLIŞ çıkardığı iddia: "${iddia}"\n` +
  `Aşağıdaki tweetlerin her biri için karar ver:\n` +
  `- "yayiyor": tweet bu iddiayı doğruymuş gibi aktarıyor ya da paylaşıyor (soru sorarak yayması da sayılır)\n` +
  `- "yalanliyor": tweet iddianın yanlış olduğunu söylüyor ya da alay ediyor\n` +
  `- "ilgisiz": başka bir konu\n` +
  `Emin değilsen "ilgisiz" de. Yalnızca JSON: {"tweetler": [{"no": 1, "durum": "..."}]}\n\n` +
  tweetler.map((t, i) => `${i + 1}: ${t.metin.slice(0, 400).replace(/\s+/g, ' ')}`).join('\n');

export async function tweetleriEsle(iddia: string, tweetler: { metin: string }[]): Promise<TweetDurum[]> {
  const durum: TweetDurum[] = tweetler.map(() => 'ilgisiz');
  if (!tweetler.length) return durum;
  const ham = jsonAl(await gundemDeps.chat(eslesmeIstemi(iddia, tweetler)).catch(() => ''));
  for (const x of Array.isArray(ham?.tweetler) ? ham.tweetler : []) {
    const i = Number(x?.no) - 1;
    if (i >= 0 && i < durum.length && (x?.durum === 'yayiyor' || x?.durum === 'yalanliyor')) durum[i] = x.durum;
  }
  return durum;
}

/** X'in etkileşim satırından görüntülenme ("230K views", "1.2M views", "1,2 Mn görüntülenme", "45 B görüntülenme") */
export function goruntulenme(etiket: string | null | undefined): number | null {
  if (!etiket) return null;
  const m = /([\d.,]+)\s*(k|m|b|bin|mn|milyon)?\s*(views|görüntülenme)/i.exec(etiket);
  if (!m) return null;
  const ham = m[1], kat = (m[2] ?? '').toLowerCase();
  const tr = /görüntülenme/i.test(m[3]);
  // İngilizce: "1.2" ondalık, "1,234" binlik · Türkçe: "1,2" ondalık, "1.234" binlik
  let sayi = tr ? Number(ham.replace(/\./g, '').replace(',', '.')) : Number(ham.replace(/,/g, ''));
  if (!kat && !tr && /^\d{1,3}(,\d{3})+$/.test(ham)) sayi = Number(ham.replace(/,/g, ''));
  if (!Number.isFinite(sayi)) return null;
  const carpan = kat === 'k' || kat === 'bin' || (tr && kat === 'b') ? 1e3 : kat === 'm' || kat === 'mn' || kat === 'milyon' ? 1e6 : kat === 'b' ? 1e9 : 1;
  return Math.round(sayi * carpan);
}

/** Sesli okunacak sayı: 230 bin, 1,2 milyon */
export function sayiYaz(n: number): string {
  if (n >= 1e6) return `${(Math.round(n / 1e5) / 10).toString().replace('.', ',')} milyon`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} bin`;
  return String(n);
}

export const HUKUM_DAMGA: Record<'yanlis' | 'yaniltici', string> = { yanlis: '✗ YALAN', yaniltici: '⚠ YANILTICI' };

/** Kaç gün önce (damga alt yazısı için) */
export function kacGunOnce(tarih: string, simdi = Date.now()): string {
  const g = Math.floor((simdi - Date.parse(tarih)) / 86_400_000);
  return !Number.isFinite(g) || g <= 0 ? 'bugün' : g === 1 ? 'dün' : `${g} gün önce`;
}

// ---------------------------------------------------------------- Anlatım (Jarvis ne yaptığını söyler)
/** Sabit cümleler: istemci başta önceden seslendirir (anında çalsın) */
export const ANLATIM = {
  basla: 'Önce doğrulamacıların son listesine bakıyorum.',
  ara: 'Bakalım hâlâ paylaşan var mı…',
  buldum: 'Buldum. Bu hesap hâlâ yayıyor.',
  buldumCok: 'Buldum. Hâlâ yayan hesaplar var.',
  yok: 'Bunu artık kimse yaymıyor. Sıradaki.',
  dogru: 'Bu doğru çıkmış. Sıradaki.',
} as const;
export const taramaCumlesi = (n: number) => `${n} şüpheli iddiayı X'te tarıyorum.`;
export const taramaSonucuCumlesi = (k: number, kisa: string) => (k > 1 ? `${k} tanesi hâlâ yayılıyor. İlki: ${kisa}.` : `Biri hâlâ yayılıyor: ${kisa}.`);
export const siradakiCumlesi = (kisa: string) => `Sıradaki: ${kisa}.`;
export const hukumCumlesi = (kaynak: string, tarih: string, h: 'yanlis' | 'yaniltici', simdi = Date.now()) =>
  `${kaynak} bunu ${kacGunOnce(tarih, simdi)} ${h === 'yanlis' ? 'yanlışlamış' : 'yanıltıcı bulmuş'}.`;
export const damgaCumlesi = (h: 'yanlis' | 'yaniltici', gor: number) => `${h === 'yanlis' ? 'Yalan' : 'Yanıltıcı'}. ${gor ? `${sayiYaz(gor)} kişi görmüş.` : 'Damgayı bastım.'}`;
export const finalCumlesi = (n: number, toplam: number) =>
  n ? `${n} yalan${toplam ? `, ${sayiYaz(toplam)} görüntülenme` : ''}. Paylaşmadan önce bana sorun efendim.` : "Bugün X'te hâlâ yayılan bir yalan bulamadım efendim.";
/** Cümlenin seslendirme süresi tahmini (akış kilit anlarda bunu bekler; ses ile görüntü aynı anda düşsün) */
export const konusmaSuresi = (m: string) => 700 + m.trim().split(/\s+/).length * 400;

// ---------------------------------------------------------------- Geçmiş (her seferinde aynı yalanlar gelmesin)
/** kart: gösterildi (14 gün dinlenir) · bos: X'te yayan yok (3 gün) · dogru: hüküm yalan değil, bir daha aday olmaz (60 gün) */
export interface GecmisKaydi { url: string; tarih: string; sonuc: 'kart' | 'bos' | 'dogru' }
const DINLENME_GUN: Record<GecmisKaydi['sonuc'], number> = { kart: 14, bos: 3, dogru: 60 };
export function gecmisOku(): GecmisKaydi[] {
  try { const j = JSON.parse(readFileSync(viralDeps.gecmisDosya, 'utf8')); return Array.isArray(j) ? j : []; } catch { return []; }
}
export function gecmiseEkle(k: Omit<GecmisKaydi, 'tarih'>, simdi = Date.now()) {
  const liste = gecmisOku().filter(x => x.url !== k.url && simdi - Date.parse(x.tarih) < 60 * 86_400_000);
  liste.push({ ...k, tarih: new Date(simdi).toISOString() });
  try { mkdirSync(dirname(viralDeps.gecmisDosya), { recursive: true }); writeFileSync(viralDeps.gecmisDosya, JSON.stringify(liste, null, 1)); } catch { /* yazılamadı: çeşitlilik yalnızca bu çalıştırmada kaybolur */ }
}
/**
 * Yakında gösterilenleri (14 gün) ve X'te yayanı bulunamayanları (3 gün) sona iter; yeterince yeni iddia varsa
 * yalnızca onlar modele gider. Yeni iddialar kendi içinde karıştırılır (model hep aynı "en viral"i seçmesin).
 */
export function gecmiseGoreSirala<T extends { url: string }>(liste: T[], gecmis: GecmisKaydi[], enAz: number, simdi = Date.now(), r = Math.random): T[] {
  const yakin = (u: string) => gecmis.some(g => g.url === u && simdi - Date.parse(g.tarih) < (DINLENME_GUN[g.sonuc] ?? 3) * 86_400_000);
  const kalici = (u: string) => gecmis.some(g => g.url === u && g.sonuc === 'dogru' && simdi - Date.parse(g.tarih) < DINLENME_GUN.dogru * 86_400_000);
  const yeni = liste.filter(c => !yakin(c.url)), eski = liste.filter(c => yakin(c.url) && !kalici(c.url));
  for (let i = yeni.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [yeni[i], yeni[j]] = [yeni[j], yeni[i]]; }
  return yeni.length >= enAz ? yeni : [...yeni, ...eski];
}
