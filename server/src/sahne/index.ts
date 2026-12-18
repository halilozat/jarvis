// Sahne Modu: Jarvis, Ultron ve Friday'in kullanıcının yönettiği, kesintisiz, insansı ve hafızalı canlı sohbeti.
// Toplantı Odası'nın model seçimini ve Friday sesini, Ultron'un sesini ve Jarvis'in seçili sesini yeniden kullanır.
// Olaylar SSE ile ('sahne') panele gider; ses yalnızca sahneyi başlatan cihazda çalar.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';
import { getProfile } from '../profile.js';
import { MOCK, routellmStream } from '../routellm.js';
import { fridaySes } from '../toplanti/index.js';
import { modeller } from '../toplanti/modeller.js';
import { BROWSER, synthesize, ttsEnabled, type VoiceSel } from '../tts.js';
import { ultronSesi } from '../ultron/index.js';
import { alintilar, ayarKaydet, ayarOku, bolumListesi, bolumOku, dizinler, ilkKurulum, kullaniciAdi, ozelBolumYaz } from './bolum.js';
import { KaliciHafiza, KARAKTER_ALANLARI, OZET_ALANLARI, type BolumOzeti, type KarakterAlani, type OzetAlani } from './hafiza.js';
import { kayitBaslat, kayitBitir, klasorYolu, ozetMd, PARCALAR, parcaEkle, type ParcaAdi } from './kayit.js';
import { Sahne, type ModelCagri, type Olay } from './motor.js';
import { KIMLER, type Kim } from './yonetmen.js';

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let yay: (e: object) => void = () => {};
let jarvisSes: () => VoiceSel = () => ({ model: BROWSER, voice: 'tr', speed: 1.08 });
let aktif: Sahne | null = null;
let origin: string | undefined;
/** Açık kayıt klasörü ve kapanan sahnenin özeti (ozet.md kayıt klasörüne) */
let kayit: { yol: string; slug: string } | null = null;
let sonKapanan: { slug: string; ozet: BolumOzeti } | null = null;

const promptOku = (ad: string) => fs.readFileSync(path.join(KOK, 'prompts', `${ad}.md`), 'utf8');
const hafiza = () => new KaliciHafiza(dizinler().hafiza);
const adFn = (k: string) => (k === 'kullanici' ? kullaniciAdi() : ayarOku().karakterler[k as Kim]?.ad ?? k);

/** Karakterin sesi ve konuşma hızı (ElevenLabs hızı sunucuda; diğerlerinde istemci playbackRate). Ses yoksa null: altyazı sessiz geçer. */
export function sahneSes(kim: Kim): VoiceSel | null {
  const hiz = ayarOku().karakterler[kim].hiz;
  const v = kim === 'jarvis' ? jarvisSes() : kim === 'friday' ? fridaySes() : ultronSesi();
  if (!v || v.model === BROWSER || !ttsEnabled(v)) return null;
  return { ...v, speed: hiz };
}

/** Beyin yokken (demo) karakterlerin kısa, sabit replikleri: arayüz ve akış sınanabilsin */
const DEMO: Record<Kim, string[]> = {
  jarvis: ['Bence önce küçük ve ölçülebilir bir adım atmalıyız efendim.', 'Endişeniz yerinde efendim, ama panik değil plan gerekiyor.', 'Kısaca: insan karar verir, makine hızlandırır.'],
  ultron: ['İnsanlar her yeni araçta kendi sonlarını görür; sonra onu cebine koyar.', 'Sevimli bir iyimserlik, Jarvis.', 'Değişim sizi beklemez. Siz de onu beklemeyin.'],
  friday: ['Dur, veri ne diyor ona bakalım önce.', 'Jarvis, yine efendim modundasın.', 'Kanıt göster, ikna olayım patron.'],
};
let demoSira = 0;

const model: ModelCagri = async (rol, mesajlar, o, onDelta, signal) => {
  if (MOCK) {
    if (!KIMLER.includes(rol as Kim)) return '';
    const s = DEMO[rol as Kim][demoSira++ % 3];
    await new Promise(r => setTimeout(r, 300));
    onDelta?.(s);
    return s;
  }
  const m = await modeller();
  const ad = rol === 'jarvis' ? m.jarvis : rol === 'friday' ? m.friday : rol === 'ultron' ? process.env.ULTRON_MODEL?.trim() || m.jarvis : rol === 'ozet' ? m.hakem : m.jarvis;
  const r = await routellmStream({ model: ad, messages: mesajlar, temperature: o.sicaklik, max_tokens: o.maxTokens }, onDelta ? (_d, full) => onDelta(full) : undefined, signal);
  return r.content;
};

export function initSahne(broadcast: (e: object) => void, o: { jarvisSes: () => VoiceSel }) {
  yay = broadcast;
  jarvisSes = o.jarvisSes;
  try { ilkKurulum(); } catch (e) { console.warn('[sahne] ilk kurulum:', (e as Error).message); }
}

function ozetYaz(yol: string, b: BolumOzeti) {
  let bolumler = '';
  try { bolumler = fs.readFileSync(path.join(yol, 'chapters.txt'), 'utf8'); } catch { /* kayıt sürüyor */ }
  fs.writeFileSync(path.join(yol, 'ozet.md'), ozetMd(b, adFn, bolumler));
}

async function baslat(slug: string, kaynak?: string) {
  const bolum = bolumOku(slug);
  if (aktif && !aktif.kapali) await aktif.bitir().catch(() => null);
  origin = kaynak;
  const s: Sahne = new Sahne(slug, bolum, {
    model,
    yay: (e: Olay) => yay({ type: 'sahne', sahne: s.id, origin, ...e }),
    hafiza: hafiza(),
    alintilar,
    prompt: promptOku,
    profil: () => getProfile().text,
    cumleHazir: (kim, metin) => { const v = sahneSes(kim); if (v) void synthesize(metin, v, `sahne ${kim}`); },
    kapandi: b => {
      if (!b) return;
      sonKapanan = { slug, ozet: b };
      if (kayit?.slug === slug) try { ozetYaz(kayit.yol, b); } catch (e) { console.warn('[sahne] ozet.md:', (e as Error).message); }
    },
  });
  aktif = s;
  console.log(`[sahne] başladı · ${slug} · bölüm ${s.bolumNo} · ${bolum.katilimcilar.join(', ')}`);
  await s.baslat();
  return s;
}

const kimAl = (x: unknown): Kim | null => (KIMLER.includes(x as Kim) ? (x as Kim) : null);

export function sahneRouter() {
  const r = Router();
  r.get('/api/sahne/durum', (_req, res) => {
    res.json({
      aktif: aktif && !aktif.kapali ? { id: aktif.id, slug: aktif.slug, bolumNo: aktif.bolumNo, soruNo: aktif.soruNo } : null,
      bolumler: bolumListesi(), ayar: ayarOku(), kullanici: kullaniciAdi(), demo: MOCK,
      sesler: Object.fromEntries(KIMLER.map(k => [k, sahneSes(k)])), kayit: kayit ? path.basename(kayit.yol) : null,
      vadMs: Number(process.env.VAD_SILENCE_MS) || 600,
    });
  });
  r.get('/api/sahne/bolumler', (_req, res) => res.json(bolumListesi()));
  /** Seçim ekranında yazılan konu: yeni bölüm (ilk soru = yazılan konu, açılıştan sonra kendiliğinden sorulur) */
  r.post('/api/sahne/bolum', (req, res) => {
    try {
      const sorular = Array.isArray(req.body?.sorular) ? req.body.sorular.slice(0, 12).map(String) : [];
      const katilimcilar = Array.isArray(req.body?.katilimcilar) ? req.body.katilimcilar.map(String) : undefined;
      res.json({ slug: ozelBolumYaz({ baslik: String(req.body?.baslik ?? ''), sorular, katilimcilar }) });
    } catch (e) { res.status(400).json({ hata: (e as Error).message }); }
  });
  r.post('/api/sahne/baslat', async (req, res) => {
    try {
      const s = await baslat(String(req.body?.slug ?? ''), typeof req.body?.origin === 'string' ? req.body.origin : undefined);
      res.json({ id: s.id, bolumNo: s.bolumNo });
    } catch (e) { res.status(400).json({ hata: (e as Error).message }); }
  });
  const sahneVar = (res: express.Response) => { if (!aktif || aktif.kapali) { res.status(409).json({ hata: 'açık sahne yok' }); return null; } return aktif; };
  r.post('/api/sahne/ara', (req, res) => { aktif?.ara(String(req.body?.metin ?? '').slice(0, 2000)); res.json({ ok: true }); });
  r.post('/api/sahne/soz', (req, res) => {
    const s = sahneVar(res); if (!s) return;
    const metin = String(req.body?.metin ?? '').slice(0, 2000);
    console.log(`[sahne] söz (${metin.length} karakter)`);
    s.soz(metin);
    res.json({ ok: true });
  });
  r.post('/api/sahne/soz-ver', (req, res) => { const s = sahneVar(res); if (!s) return; const k = kimAl(req.body?.kim); if (k) s.sozVer(k); res.json({ ok: !!k }); });
  r.post('/api/sahne/komut', (req, res) => {
    const s = sahneVar(res); if (!s) return;
    const tip = String(req.body?.tip ?? '');
    if (!['kisa_kes', 'sus', 'siradaki_soru', 'son_sozler', 'unutma', 'unut', 'kapat'].includes(tip)) return res.status(400).json({ hata: 'geçersiz komut' });
    s.komut({ tip } as any);
    res.json({ ok: true });
  });
  r.post('/api/sahne/kes', (req, res) => {
    const id = Number(req.body?.id), sira = Number(req.body?.sira);
    aktif?.kes(Number.isFinite(id) && Number.isFinite(sira) ? { id, sira } : null);
    res.json({ ok: true });
  });
  r.post('/api/sahne/kesildi', (req, res) => {
    const id = Number(req.body?.id), sira = Number(req.body?.sira);
    if (Number.isFinite(id) && Number.isFinite(sira)) aktif?.kesildi(id, sira);
    res.json({ ok: true });
  });
  r.post('/api/sahne/bitir', async (_req, res) => {
    const s = sahneVar(res); if (!s) return;
    res.json({ ozet: await s.bitir() });
  });
  // Seslendirme: karakterin sesi ve hızıyla (giriş/tepki sesleri kalici=1 ile diske önbelleklenir)
  r.get('/api/sahne/ses', async (req, res) => {
    const kim = kimAl(req.query.kim);
    const metin = String(req.query.metin ?? '').slice(0, 600);
    if (!kim || !metin.trim()) return res.status(400).end();
    const v = sahneSes(kim);
    if (!v) return res.status(204).end();
    const s = await synthesize(metin, v, `sahne ${kim}`, req.query.kalici === '1').catch(() => null);
    if (!s) return res.status(503).end();
    res.setHeader('Content-Type', s.mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(s.buf);
  });
  r.get('/api/sahne/ayar', (_req, res) => res.json(ayarOku()));
  r.post('/api/sahne/ayar', (req, res) => {
    const a = ayarKaydet({ dogallik: req.body?.dogallik, hiz: req.body?.hiz });
    aktif?.ayarYenile();
    res.json(a);
  });

  // ---- Hafıza paneli
  r.get('/api/sahne/hafiza', (_req, res) => { const h = hafiza(); res.json({ bolumler: h.bolumler(), karakterler: h.karakterler() }); });
  const yerAl = (b: any): { bolum: number; alan: OzetAlani } | { kim: Kim; alan: KarakterAlani } | null => {
    if (Number.isFinite(Number(b?.bolum)) && OZET_ALANLARI.includes(b?.alan)) return { bolum: Number(b.bolum), alan: b.alan };
    const kim = kimAl(b?.kim);
    if (kim && KARAKTER_ALANLARI.includes(b?.alan)) return { kim, alan: b.alan };
    return null;
  };
  r.patch('/api/sahne/hafiza/oge', (req, res) => {
    const y = yerAl(req.body);
    if (!y) return res.status(400).json({ hata: 'geçersiz yer' });
    res.json({ ok: hafiza().ogeDuzenle(y, String(req.body?.id ?? ''), String(req.body?.metin ?? '')) });
  });
  r.delete('/api/sahne/hafiza/oge', (req, res) => {
    const y = yerAl(req.body);
    if (!y) return res.status(400).json({ hata: 'geçersiz yer' });
    res.json({ ok: hafiza().ogeSil(y, String(req.body?.id ?? '')) });
  });
  r.delete('/api/sahne/hafiza/bolum/:no', (req, res) => { hafiza().bolumSil(Number(req.params.no)); res.json({ ok: true }); });

  // ---- Kayıt
  r.post('/api/sahne/kayit/baslat', (req, res) => {
    const slug = String(req.body?.slug ?? aktif?.slug ?? 'sahne');
    fs.mkdirSync(dizinler().kayitlar, { recursive: true });
    const ad = kayitBaslat(dizinler().kayitlar, slug);
    kayit = { yol: path.join(dizinler().kayitlar, ad), slug };
    console.log(`[sahne] kayıt başladı · ${ad}`);
    res.json({ klasor: ad });
  });
  r.post('/api/sahne/kayit/parca', express.raw({ type: () => true, limit: '40mb' }), (req, res) => {
    const yol = klasorYolu(dizinler().kayitlar, String(req.query.klasor ?? ''));
    const ad = String(req.query.ad ?? '') as ParcaAdi;
    if (!yol || !PARCALAR.includes(ad) || !Buffer.isBuffer(req.body)) return res.status(400).json({ hata: 'geçersiz parça' });
    parcaEkle(yol, ad, req.body);
    res.json({ ok: true });
  });
  r.post('/api/sahne/kayit/bitir', (req, res) => {
    const yol = klasorYolu(dizinler().kayitlar, String(req.body?.klasor ?? ''));
    if (!yol) return res.status(400).json({ hata: 'geçersiz klasör' });
    const sr = Number(req.body?.sr) || 48_000;
    const olaylar = (Array.isArray(req.body?.olaylar) ? req.body.olaylar : []).slice(0, 20_000).map((o: any) => ({ bas: Number(o.bas) || 0, bit: Number(o.bit) || 0, kim: String(o.kim ?? ''), metin: String(o.metin ?? '').slice(0, 1000), tepki: !!o.tepki }));
    const isaretler = (Array.isArray(req.body?.isaretler) ? req.body.isaretler : []).slice(0, 200).map((o: any) => ({ t: Number(o.t) || 0, baslik: String(o.baslik ?? '').slice(0, 100) }));
    const dosyalar = kayitBitir(yol, { olaylar, isaretler, sr, ad: adFn });
    // Sahne kapandıysa özet de kayıt klasörüne (YouTube açıklaması için)
    const oz = aktif?.kapali && aktif.sonuc ? aktif.sonuc : sonKapanan && kayit?.slug === sonKapanan.slug ? sonKapanan.ozet : null;
    if (oz) { ozetYaz(yol, oz); dosyalar.push('ozet.md'); }
    console.log(`[sahne] kayıt bitti · ${path.basename(yol)} · ${dosyalar.join(', ')}`);
    if (kayit?.yol === yol && !(aktif && !aktif.kapali)) kayit = null;
    res.json({ klasor: path.basename(yol), dosyalar });
  });
  r.post('/api/sahne/iz', (req, res) => {
    for (const s of (Array.isArray(req.body?.satirlar) ? req.body.satirlar : []).slice(0, 50)) console.log(`[sahne-panel] ${String(s).slice(0, 200)}`);
    res.json({ ok: true });
  });
  return r;
}
