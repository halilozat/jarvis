// Gündem Dedektifi · başlık seçimi ve doğrulama.
// Doğrulama iki yoldan biriyle yapılır:
//  - ANTHROPIC_API_KEY varsa: Claude (web arama aracıyla, başlık başına en fazla 5 arama) + kullanıcının sistem istemi
//  - yoksa: kanıtlar Teyit/Malumatfuruş araması, son doğrulama yazıları ve Google Haberler'den (ekranDogrula.ts),
//    hüküm Jarvis'in modeli (RouteLLM) ile aynı sistem istemine göre
// Her iki yolda da sonuç KODLA süzülür: dayanaksız "doğru/yanlış" yok (kaynak yoksa "doğrulanamadı"); uydurma kaynak yok.
import { ekranDeps, kanitTopla, type Kanit } from '../ekranDogrula.js';
import type { Baslik, Tweet } from './tarayici.js';

export type Sonuc = 'dogru' | 'yanlis' | 'yaniltici' | 'dogrulanamadi';
export interface Kart {
  baslik: string; iddia: string; sonuc: Sonuc; guven: number; aciklama: string; gorsel_notu: string | null;
  kaynaklar: { ad: string; url: string }[]; sesli_ozet: string;
}

export const SISTEM_ISTEMI = `Sen Jarvis'in haber doğrulama birimisin. Sana X'te gündemde olan bir başlık ve o başlık altındaki öne çıkan tweetler verilecek.
Görevin:
1. Tweetlerdeki ana iddiayı tek cümleyle çıkar. Birden fazla iddia varsa en çok yayılanı seç.
2. Bu iddiayı web aramasıyla kontrol et. Öncelik sırası: resmi kurum açıklamaları, ilgili kişinin/kurumun kendi hesabı, bilinen haber ajansları ve gazeteler, teyit.org ve benzeri doğrulama platformları. Anonim hesaplar, forumlar ve tweetin kendisi kaynak sayılmaz.
3. Şu dört sonuçtan birini ver:
   - "dogru": Güvenilir en az iki bağımsız kaynak doğruluyor.
   - "yanlis": Güvenilir kaynaklar açıkça yalanlıyor ya da iddia somut olarak çürütülüyor.
   - "yaniltici": Olay gerçek ama tarih, bağlam, rakam veya görsel çarpıtılmış.
   - "dogrulanamadi": Yeterli güvenilir kaynak yok ya da olay çok yeni. Emin değilsen bunu seç; tahminle "dogru" ya da "yanlis" deme.
4. Görsel verildiyse: yapay zeka üretimi işaretleri (bozuk eller, anlamsız yazılar, tutarsız ışık), eski bir olaya ait olma ihtimali ya da bağlam dışı kullanım var mı, değerlendir. Bunu "ipucu" olarak belirt, kesin hüküm gibi sunma.
5. Siyasi yorum yapma, taraf tutma, kişiler hakkında yargıda bulunma. Sadece iddianın doğruluğunu değerlendir.
6. Tweet atan kişilerin kullanıcı adlarını çıktıda kullanma.
Yanıtını SADECE şu JSON formatında ver:
{
  "baslik": "gündem başlığı",
  "iddia": "ana iddia, tek cümle",
  "sonuc": "dogru | yanlis | yaniltici | dogrulanamadi",
  "guven": 0-100 arası sayı,
  "aciklama": "neden bu sonuca vardığın, en fazla 2 cümle, sade Türkçe",
  "gorsel_notu": "görsel varsa değerlendirme, yoksa null",
  "kaynaklar": [{"ad": "kaynak adı", "url": "link"}],
  "sesli_ozet": "Jarvis'in sesli söyleyeceği, en fazla 15 kelimelik doğal bir cümle"
}`;

export const jsonAl = (s: string) => {
  const t = String(s ?? '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  try { return a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null; } catch { return null; }
};
const jsonDizi = (s: string) => {
  const t = String(s ?? '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('['), b = t.lastIndexOf(']');
  try { return a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null; } catch { return null; }
};

/** Testte sahte cevap verilir */
export const gundemDeps = {
  chat: (p: string) => ekranDeps.chat(p),
  vision: (b64: string, p: string, mime: 'image/png' | 'image/jpeg' = 'image/jpeg') => ekranDeps.vision(b64, p, mime),
  kanit: (iddia: string) => kanitTopla(iddia),
  /** Claude + web arama (yalnız ANTHROPIC_API_KEY varsa) */
  async claude(sistem: string, icerik: object[]): Promise<string> {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 2000, system: sistem,
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }],
        messages: [{ role: 'user', content: icerik }],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `Claude HTTP ${r.status}`);
    return (j.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
  },
};
export const claudeVar = () => !!process.env.ANTHROPIC_API_KEY;

// ---------------------------------------------------------------- Seçim (siyasi filtre)

export const secimIstemi = (liste: Baslik[], n: number, siyasiFiltre: boolean) =>
  `Aşağıda X'te Türkiye gündemindeki başlıklar var. ${siyasiFiltre ? 'Siyaset, parti, seçim, siyasetçi, dini kutuplaşma ve terör/şiddet içerikli başlıkları ELE. ' : ''}` +
  `Kalanlardan, doğrulanabilir bir iddia (olay, açıklama, rakam, viral görüntü) içerme ihtimali en yüksek ${n} başlığı seç. ` +
  'Spor skoru, dizi bölümü, doğum günü ve kutlama gibi iddia içermeyenleri sona bırak. Yalnızca JSON döndür:\n' +
  '{"secilen": [sıra numaraları], "elenen": [{"sira": n, "neden": "siyaset|din|şiddet|iddia yok"}]}\n\n' +
  liste.map(b => `${b.sira}: ${b.baslik}${b.kategori ? ` (${b.kategori})` : ''}${b.gonderi ? ` · ${b.gonderi}` : ''}`).join('\n');

export async function basliklariSec(liste: Baslik[], n: number, siyasiFiltre: boolean, log: (s: string) => void): Promise<Baslik[]> {
  const ham = jsonAl(await gundemDeps.chat(secimIstemi(liste, n, siyasiFiltre)).catch(() => ''));
  if (!ham) return siyasiFiltre ? [] : liste.slice(0, n); // model cevap vermedi: filtre açıksa körlemesine seçme
  const secilen = (Array.isArray(ham?.secilen) ? ham.secilen : []).map(Number).filter((s: number) => liste.some(b => b.sira === s));
  // Yalnızca siyaset/din/şiddet gerçekten elenir; "iddia yok" sona kalır (liste eksikse onlarla tamamlanır)
  const yasakli = new Set<number>();
  for (const e of Array.isArray(ham?.elenen) ? ham.elenen : []) {
    const b = liste.find(x => x.sira === Number(e?.sira));
    if (!b) continue;
    const neden = String(e?.neden ?? '');
    if (/siyas|din|şiddet|siddet|terör|teror/i.test(neden)) yasakli.add(b.sira);
    log(`${yasakli.has(b.sira) ? 'elendi' : 'sona kaldı'}: "${b.baslik}" (${neden})`);
  }
  const sira = [...new Set<number>(secilen)].filter(s => !yasakli.has(s));
  for (const b of liste) if (sira.length < n && !sira.includes(b.sira) && !yasakli.has(b.sira)) sira.push(b.sira);
  return sira.slice(0, n).map(s => liste.find(b => b.sira === s)!);
}

// ---------------------------------------------------------------- Görselden okuma (DOM seçicileri bulunamazsa)

export async function basliklariGoruntudenOku(jpeg: string): Promise<Baslik[]> {
  const ham = jsonDizi(await gundemDeps.vision(jpeg, 'Bu X (Twitter) "Gündem" sayfasının ekran görüntüsü. Gündem başlıklarını sırayla oku. Yalnızca JSON dizi: [{"baslik": "...", "kategori": "...", "gonderi": "12,3 B gönderi ya da null"}]. En fazla 15. Uydurma.').catch(() => ''));
  return (Array.isArray(ham) ? ham : []).slice(0, 15).map((x: any, i: number) => ({ sira: i, baslik: String(x?.baslik ?? '').slice(0, 120), kategori: String(x?.kategori ?? ''), gonderi: x?.gonderi ? String(x.gonderi) : null })).filter(b => b.baslik);
}
export async function tweetleriGoruntudenOku(jpeg: string, n: number): Promise<Tweet[]> {
  const ham = jsonDizi(await gundemDeps.vision(jpeg, `Bu X arama sonuçları sayfasının ekran görüntüsü. İlk ${n} gönderinin metnini oku (kullanıcı adlarını yazma). Yalnızca JSON dizi: [{"metin": "..."}]. Uydurma.`).catch(() => ''));
  return (Array.isArray(ham) ? ham : []).slice(0, n).map((x: any) => ({ metin: String(x?.metin ?? '').slice(0, 600), gorsel: null })).filter(t => t.metin);
}

// ---------------------------------------------------------------- Doğrulama

const SONUCLAR: Sonuc[] = ['dogru', 'yanlis', 'yaniltici', 'dogrulanamadi'];

/**
 * Modelin kartını kurallarla süzer:
 * - kaynak yoksa ya da yalnızca X/Twitter bağlantısıysa: "doğrulanamadı"
 * - "doğru" için en az iki farklı alan adı; "yanlış/yanıltıcı" için en az bir kaynak
 * - (Jarvis yolu) yalnızca kanıt listesindeki bağlantılar geçerli (uydurma kaynak yok)
 */
export function kartSuz(ham: any, baslik: string, izinliUrl: Set<string> | null): Kart {
  const yazi = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  let kaynaklar = (Array.isArray(ham?.kaynaklar) ? ham.kaynaklar : [])
    .map((k: any) => ({ ad: yazi(k?.ad, 60), url: yazi(k?.url, 400) }))
    .filter((k: { ad: string; url: string }) => /^https?:\/\//.test(k.url) && !/(^|\.)(x|twitter)\.com\//.test(k.url.replace(/^https?:\/\//, '')) && (!izinliUrl || izinliUrl.has(k.url)))
    .slice(0, 4);
  const alanlar = new Set(kaynaklar.map((k: { url: string }) => { try { return new URL(k.url).hostname.replace(/^www\./, ''); } catch { return k.url; } }));
  let sonuc: Sonuc = SONUCLAR.includes(ham?.sonuc) ? ham.sonuc : 'dogrulanamadi';
  let aciklama = yazi(ham?.aciklama, 280);
  let sesli = yazi(ham?.sesli_ozet, 140);
  const dusur = () => {
    sonuc = 'dogrulanamadi';
    aciklama = 'Bu iddiayı doğrulayan ya da yalanlayan yeterli güvenilir kaynak bulunamadı.';
    sesli = `${baslik}: yeterli güvenilir kaynak bulamadım, doğrulanamadı.`;
  };
  if (sonuc === 'dogru' && alanlar.size < 2) dusur();
  if ((sonuc === 'yanlis' || sonuc === 'yaniltici') && !kaynaklar.length) dusur();
  if (sonuc === 'dogrulanamadi' && !aciklama) aciklama = 'Yeterli güvenilir kaynak bulunamadı ya da olay çok yeni.';
  const guven = Math.max(0, Math.min(100, Math.round(Number(ham?.guven) || 0)));
  if (!sesli) sesli = sonuc === 'dogru' ? `${baslik}: kaynaklar doğruluyor.` : sonuc === 'yanlis' ? `${baslik}: bu iddia yanlış.` : sonuc === 'yaniltici' ? `${baslik}: olay gerçek ama yanıltıcı aktarılmış.` : `${baslik}: doğrulanamadı.`;
  // Kullanıcı adları çıktıda yer almasın (@hesap)
  const temiz = (s: string) => s.replace(/@[A-Za-z0-9_]{2,}/g, 'bir hesap');
  return {
    baslik: yazi(ham?.baslik, 120) || baslik, iddia: temiz(yazi(ham?.iddia, 240)), sonuc, guven: sonuc === 'dogrulanamadi' ? Math.min(guven, 60) : guven,
    aciklama: temiz(aciklama), gorsel_notu: ham?.gorsel_notu ? temiz(yazi(ham.gorsel_notu, 280)) : null, kaynaklar: sonuc === 'dogrulanamadi' && !kaynaklar.length ? [] : kaynaklar,
    sesli_ozet: temiz(sesli).split(/\s+/).slice(0, 15).join(' '),
  };
}

const tweetMetni = (b: Baslik, t: Tweet[]) =>
  `GÜNDEM BAŞLIĞI: ${b.baslik}${b.gonderi ? ` (${b.gonderi})` : ''}\n\nÖNE ÇIKAN TWEETLER:\n` + t.map((x, i) => `${i + 1}. ${x.metin || '(yalnızca görsel)'}`).join('\n');

export async function basligiDogrula(b: Baslik, tweetler: Tweet[]): Promise<Kart> {
  if (!tweetler.length) return kartSuz({ sonuc: 'dogrulanamadi', aciklama: 'Bu başlıkta okunabilir tweet bulunamadı.' }, b.baslik, null);
  const gorselTweet = tweetler.find(t => t.gorsel);
  const gorsel = gorselTweet?.gorsel ?? null, gorselMime = gorselTweet?.gorselMime ?? 'image/png';
  if (claudeVar()) {
    const icerik: object[] = [{ type: 'text', text: tweetMetni(b, tweetler) }];
    if (gorsel) icerik.push({ type: 'image', source: { type: 'base64', media_type: gorselMime, data: gorsel } });
    const ham = jsonAl(await gundemDeps.claude(SISTEM_ISTEMI, icerik));
    return kartSuz(ham, b.baslik, null);
  }
  // Jarvis yolu: önce iddia, sonra kanıt, sonra hüküm (model yalnızca verilen kanıtlara bakar)
  const iddiaHam = jsonAl(await gundemDeps.chat(`${tweetMetni(b, tweetler)}\n\nBu tweetlerdeki ana iddiayı tek, tarafsız cümleyle yaz (kullanıcı adı yok). Doğrulanabilir bir olgu iddiası yoksa null. Yalnızca JSON: {"iddia": "..." | null}`).catch(() => ''));
  const iddia = typeof iddiaHam?.iddia === 'string' && iddiaHam.iddia.trim() ? iddiaHam.iddia.trim() : null;
  if (!iddia) return kartSuz({ baslik: b.baslik, iddia: '', sonuc: 'dogrulanamadi', aciklama: 'Tweetlerde doğrulanabilir bir olgu iddiası yok; görüş ve yorumlardan oluşuyor.' }, b.baslik, null);
  const kanitlar: Kanit[] = await gundemDeps.kanit(iddia).catch(() => []);
  const gorselNotu = gorsel ? await gundemDeps.vision(gorsel, 'Bu bir sosyal medya görseli. Yapay zekâ üretimi işaretleri (bozuk eller, anlamsız yazılar, tutarsız ışık), eski bir olaya ait olma ihtimali ya da bağlam dışı kullanım ipucu var mı? 1-2 cümle, kesin hüküm verme, "ipucu" olarak yaz.', gorselMime).catch(() => '') : '';
  const istem = `${SISTEM_ISTEMI}\n\nNOT: Web araması yerine aşağıdaki KANITLAR verildi; yalnızca bunlara dayan, "kaynaklar" alanına yalnızca buradaki bağlantıları yaz.\n\n${tweetMetni(b, tweetler)}\n\nANA İDDİA (önerilen): ${iddia}\n\nKANITLAR:\n` +
    (kanitlar.length ? kanitlar.map(k => `- ${k.tur === 'dogrulama' ? 'DOĞRULAMA' : 'HABER'} · ${k.ad} · ${k.tarih} · ${k.baslik} · ${k.url}`).join('\n') : '(kanıt bulunamadı)') +
    (gorselNotu ? `\n\nGÖRSEL İPUCU: ${gorselNotu}` : '');
  const ham = jsonAl(await gundemDeps.chat(istem).catch(() => ''));
  if (ham && gorselNotu && !ham.gorsel_notu) ham.gorsel_notu = gorselNotu;
  if (ham && !ham.iddia) ham.iddia = iddia;
  return kartSuz(ham ?? { iddia, sonuc: 'dogrulanamadi' }, b.baslik, new Set(kanitlar.map(k => k.url)));
}

export function sonOzet(kartlar: Kart[]): string {
  if (!kartlar.length) return 'Kontrol edilecek uygun bir gündem başlığı bulamadım efendim.';
  const say = (s: Sonuc) => kartlar.filter(k => k.sonuc === s).length;
  const p: string[] = [];
  if (say('dogru')) p.push(`${say('dogru')} doğru`);
  if (say('yanlis')) p.push(`${say('yanlis')} yanlış`);
  if (say('yaniltici')) p.push(`${say('yaniltici')} yanıltıcı`);
  if (say('dogrulanamadi')) p.push(`${say('dogrulanamadi')} doğrulanamadı`);
  return `${kartlar.length} haberi kontrol ettim: ${p.join(', ')}.`;
}
