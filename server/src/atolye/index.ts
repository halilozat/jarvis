// Kod Atölyesi oturumu ve modül kaydı.
//   POST /api/atolye/basla {istek, kaynak}   → ajan çalışır, her adım SSE 'atolye' olayıyla ekrana gider
//   POST /api/atolye/onay  {karar}           → 'onayla': taslak Jarvis'e eklenir · 'iptal': atılır / durdurulur
//   GET  /api/atolye/durum                   → geç bağlanan ekran için oturumun bütün olayları
//   GET  /api/moduller · POST /api/moduller/:ad/calistir {metin} · DELETE /api/moduller/:ad
// Eklenen modüller server/data/moduller/<ad>/ altında (git'e girmez); her çağrı kum havuzunda çalışır.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ajanCalistir, MODEL, TASLAK_KOK, type Plan } from './ajan.js';
import { kutudaCalistir, SUNUCU, type TestSonucu } from './kutu.js';

export const MODUL_KOK = path.join(SUNUCU, 'data', 'moduller');
export type ModulBilgisi = NonNullable<TestSonucu['bilgi']> & { eklendi: string };

interface Oturum {
  id: string;
  istek: string;
  konusan: string;
  durum: 'calisiyor' | 'onay' | 'bitti';
  klasor: string;
  olaylar: Record<string, unknown>[];
  ctrl: AbortController;
  hazir?: { plan: Plan; test: TestSonucu; ozet: string };
}

let yayinla: (o: object) => void = () => {};
let oturum: Oturum | null = null;
let onayZamanlayici: NodeJS.Timeout | undefined;

export function initAtolye(broadcast: (o: object) => void) { yayinla = broadcast; }

function yay(o: Record<string, unknown>) {
  if (!oturum) return;
  const olay = { type: 'atolye', id: oturum.id, konusan: oturum.konusan, sira: oturum.olaylar.length, ...o };
  oturum.olaylar.push(olay);
  yayinla(olay);
}

const guvenliAd = (ad: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(ad) ? ad : null;

export function modulleriListele(): ModulBilgisi[] {
  if (!fs.existsSync(MODUL_KOK)) return [];
  const out: ModulBilgisi[] = [];
  for (const ad of fs.readdirSync(MODUL_KOK)) {
    try { out.push(JSON.parse(fs.readFileSync(path.join(MODUL_KOK, ad, 'bilgi.json'), 'utf8'))); } catch { /* yarım klasör */ }
  }
  return out.sort((a, b) => a.eklendi.localeCompare(b.eklendi));
}

/** Eski taslakları temizle (son 5 kalır) */
function taslakTemizle() {
  if (!fs.existsSync(TASLAK_KOK)) return;
  const d = fs.readdirSync(TASLAK_KOK).filter(x => /^\d+$/.test(x)).sort();
  for (const x of d.slice(0, -5)) fs.rmSync(path.join(TASLAK_KOK, x), { recursive: true, force: true });
}

export function atolyeBasla(istek: string, konusan: string): { ok: true } | { ok: false; error: string } {
  if (oturum && oturum.durum !== 'bitti') return { ok: false, error: oturum.durum === 'onay' ? 'Önceki modül onay bekliyor' : 'Kod Atölyesi zaten çalışıyor' };
  const id = String(Date.now());
  oturum = { id, istek, konusan, durum: 'calisiyor', klasor: path.join(TASLAK_KOK, id), olaylar: [], ctrl: new AbortController() };
  const o = oturum;
  taslakTemizle();
  console.log(`[atölye] başladı (${konusan}, ${MODEL()}): ${istek}`);
  yay({ adim: 'basladi', istek, model: MODEL() });
  ajanCalistir(istek, o.klasor, yay, o.ctrl.signal)
    .then(s => {
      if (oturum !== o || o.durum !== 'calisiyor') return;
      if (s.tur === 'hazir') {
        o.durum = 'onay';
        o.hazir = s;
        const b = s.test.bilgi!;
        const guncelleme = fs.existsSync(path.join(MODUL_KOK, b.ad, 'bilgi.json'));
        console.log(`[atölye] onay bekliyor: ${b.ad}`);
        yay({ adim: 'onay', ad: b.ad, baslik: b.baslik, ozet: s.ozet, ornekler: b.ornekler, guncelleme });
        // Cevapsız kalırsa 15 dk sonra taslak atılır
        clearTimeout(onayZamanlayici);
        onayZamanlayici = setTimeout(() => { if (oturum === o && o.durum === 'onay') { o.durum = 'bitti'; yay({ adim: 'iptal', neden: 'zaman aşımı' }); } }, 15 * 60_000);
      } else {
        o.durum = 'bitti';
        console.log(`[atölye] ${s.tur}: ${s.neden}`);
        yay(s.tur === 'vazgecti' ? { adim: 'vazgecti', metin: s.neden } : s.neden === 'iptal' ? { adim: 'iptal' } : { adim: 'hata', metin: s.neden });
      }
    })
    .catch(e => {
      if (oturum !== o || o.durum !== 'calisiyor') return;
      o.durum = 'bitti';
      const iptal = o.ctrl.signal.aborted;
      console.log(`[atölye] ${iptal ? 'iptal' : 'hata'}: ${(e as Error).message}`);
      yay(iptal ? { adim: 'iptal' } : { adim: 'hata', metin: (e as Error).message.slice(0, 240) });
    });
  return { ok: true };
}

/** Onaylanan taslağı modül klasörüne taşır (güncellemede depo.json korunur) */
function etkinlestir(o: Oturum): ModulBilgisi {
  const b = o.hazir!.test.bilgi!;
  const hedef = path.join(MODUL_KOK, b.ad);
  const depo = path.join(hedef, 'depo.json');
  const eskiDepo = fs.existsSync(depo) ? fs.readFileSync(depo) : null;
  fs.rmSync(hedef, { recursive: true, force: true });
  fs.mkdirSync(hedef, { recursive: true });
  for (const f of fs.readdirSync(o.klasor)) if (f.endsWith('.ts') || f === 'modul.mjs') fs.copyFileSync(path.join(o.klasor, f), path.join(hedef, f));
  if (eskiDepo) fs.writeFileSync(depo, eskiDepo); else fs.rmSync(depo, { force: true });
  const bilgi: ModulBilgisi = { ...b, eklendi: new Date().toISOString() };
  fs.writeFileSync(path.join(hedef, 'bilgi.json'), JSON.stringify(bilgi, null, 2));
  return bilgi;
}

export function atolyeOnay(karar: 'onayla' | 'iptal'): { ok: boolean; error?: string; bilgi?: ModulBilgisi } {
  const o = oturum;
  if (!o || o.durum === 'bitti') return { ok: false, error: 'Bekleyen bir modül yok' };
  if (karar === 'iptal') {
    if (o.durum === 'calisiyor') o.ctrl.abort();
    o.durum = 'bitti';
    clearTimeout(onayZamanlayici);
    yay({ adim: 'iptal' });
    return { ok: true };
  }
  if (o.durum !== 'onay') return { ok: false, error: 'Modül henüz hazır değil' };
  const bilgi = etkinlestir(o);
  o.durum = 'bitti';
  clearTimeout(onayZamanlayici);
  console.log(`[atölye] etkinleştirildi: ${bilgi.ad}`);
  yay({ adim: 'etkin', ad: bilgi.ad, baslik: bilgi.baslik, ornekler: bilgi.ornekler, moduller: modulleriListele() });
  return { ok: true, bilgi };
}

export function atolyeRouter(cihaz: (x: unknown) => string) {
  const r = Router();
  r.post('/api/atolye/basla', (req, res) => {
    const istek = String(req.body?.istek ?? '').trim().slice(0, 500);
    if (!istek) return res.status(400).json({ error: 'istek boş' });
    const s = atolyeBasla(istek, cihaz(req.body?.kaynak));
    if (!s.ok) return res.status(409).json({ error: s.error });
    res.json({ ok: true });
  });
  r.post('/api/atolye/onay', (req, res) => {
    const s = atolyeOnay(req.body?.karar === 'onayla' ? 'onayla' : 'iptal');
    if (!s.ok) return res.status(409).json({ error: s.error });
    res.json(s);
  });
  r.get('/api/atolye/durum', (_req, res) => res.json(oturum ? { id: oturum.id, durum: oturum.durum, olaylar: oturum.olaylar } : { id: null, durum: 'yok', olaylar: [] }));
  r.get('/api/moduller', (_req, res) => res.json({ moduller: modulleriListele() }));
  r.post('/api/moduller/:ad/calistir', async (req, res) => {
    const ad = guvenliAd(String(req.params.ad));
    const klasor = ad && path.join(MODUL_KOK, ad);
    if (!klasor || !fs.existsSync(path.join(klasor, 'modul.mjs'))) return res.status(404).json({ error: 'modül yok' });
    try {
      const s = await kutudaCalistir<{ ok: boolean; yanit?: { soz: string; kart?: unknown }; hata?: string }>(klasor, 'calistir', String(req.body?.metin ?? '').slice(0, 500));
      if (!s.ok) console.log(`[modül] ${ad}: ${s.hata}`);
      res.json(s);
    } catch (e) {
      res.status(500).json({ ok: false, hata: (e as Error).message.slice(0, 300) });
    }
  });
  r.delete('/api/moduller/:ad', (req, res) => {
    const ad = guvenliAd(String(req.params.ad));
    if (!ad || !fs.existsSync(path.join(MODUL_KOK, ad))) return res.status(404).json({ error: 'modül yok' });
    fs.rmSync(path.join(MODUL_KOK, ad), { recursive: true, force: true });
    console.log(`[atölye] kaldırıldı: ${ad}`);
    yayinla({ type: 'atolye-moduller', moduller: modulleriListele() });
    res.json({ ok: true, moduller: modulleriListele() });
  });
  return r;
}
