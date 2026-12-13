// Ultron'un Gözü · nöbet. İki tür:
//  - Karadeniz: askerî/keşif uçağı Karadeniz kutusuna girince haber (adsb.lol, dakikada bir; en fazla 12 saat açık kalır).
//  - Uzay İstasyonu: sıradaki görünür geçişten 5 dk önce ve geçiş başlarken haber.
// Haber SSE ile gider ({type:'ultron-nobet'}); yalnızca nöbeti kuran cihaz sesli söyler. Durum diske yazılır (sunucu
// yeniden başlasa da nöbet sürer).
import fs from 'node:fs';
import path from 'node:path';
import { KATMAN, type KatmanVeri } from './goz/katmanlar.js';
import { karadenizde, VERI_DIZIN, yonAdi, type Gecis, type Hava } from './goz/izci.js';

type Yay = (e: object) => void;
export interface NobetOlay {
  type: 'ultron-nobet'; tur: 'askeri' | 'iss' | 'iss-simdi' | 'bitti'; konusan: string | null;
  /** Ultron'un cümlesi (Göz açıkken) ve Jarvis'in cümlesi (Göz kapalıyken) */
  metin: string; jarvis: string;
  hedef?: { hex: string; cs: string; lat: number; lon: number; irtifa: number | null; hiz: number | null; yon: number | null; t: number; kesif: boolean; tanim: string | null };
}
interface Durum {
  karadeniz: { bitis: number; konusan: string | null } | null;
  iss: { gecis: Gecis; konusan: string | null; ev: string; uyarildi: boolean; baslandi: boolean } | null;
  gorulen: Record<string, number>;
}

const DOSYA = path.join(VERI_DIZIN, 'nobet.json');
const KARADENIZ_SURE = 12 * 3_600_000;
let durum: Durum = { karadeniz: null, iss: null, gorulen: {} };
let yay: Yay = () => {};
let zamanlayici: NodeJS.Timeout | null = null;

function kaydet() { try { fs.mkdirSync(VERI_DIZIN, { recursive: true }); fs.writeFileSync(DOSYA, JSON.stringify(durum)); } catch { /* */ } }
export function nobetDurumu() {
  return { karadeniz: durum.karadeniz ? { bitis: durum.karadeniz.bitis } : null, iss: durum.iss ? { gorBas: durum.iss.gecis.gorBas, gorBit: durum.iss.gecis.gorBit } : null };
}

export function initNobet(b: Yay) {
  yay = b;
  try { durum = { ...durum, ...JSON.parse(fs.readFileSync(DOSYA, 'utf8')) }; } catch { /* yok */ }
  zamanlayici ??= setInterval(() => void tur(), 30_000);
  void tur();
}

const saatTR = (ms: number) => new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });

/** Karadeniz nöbeti: açılırken mevcut uçaklar "görüldü" sayılmaz (ilk turda var olan da haber verilir) */
export function karadenizNobeti(ac: boolean, konusan: string | null) {
  durum.karadeniz = ac ? { bitis: Date.now() + KARADENIZ_SURE, konusan } : null;
  if (!ac) durum.gorulen = {};
  kaydet();
  if (ac) void tur();
}

export function issNobeti(gecis: Gecis | null, konusan: string | null, ev: string) {
  durum.iss = gecis ? { gecis, konusan, ev, uyarildi: false, baslandi: false } : null;
  kaydet();
  if (gecis) void tur();
}

let suruyor = false;
async function tur() {
  if (suruyor) return;
  suruyor = true;
  try {
    const simdi = Date.now();
    // ---- Karadeniz
    if (durum.karadeniz && simdi > durum.karadeniz.bitis) {
      const k = durum.karadeniz.konusan;
      durum.karadeniz = null; durum.gorulen = {}; kaydet();
      yay({ type: 'ultron-nobet', tur: 'bitti', konusan: k, metin: 'Karadeniz nöbeti bitti. On iki saat izledim.', jarvis: 'Efendim, Ultron\'un Karadeniz nöbeti sona erdi.' } satisfies NobetOlay);
    }
    if (durum.karadeniz) {
      const v = (await KATMAN.askeri.getir()) as KatmanVeri<Hava>;
      if (v.durum !== 'yok') {
        for (const h of v.items) {
          if (!karadenizde(h.lat, h.lon)) continue;
          const son = durum.gorulen[h.hex];
          durum.gorulen[h.hex] = simdi;
          if (son && simdi - son < 3 * 3_600_000) continue; // aynı uçak 3 saat içinde tekrar bildirilmez
          const ad = h.kesif ?? h.tanim ?? 'askerî uçak';
          const irt = h.irtifa != null ? `, ${h.irtifa.toLocaleString('tr-TR')} metrede` : '';
          yay({
            type: 'ultron-nobet', tur: 'askeri', konusan: durum.karadeniz.konusan,
            metin: h.kesif ? `Karadeniz'de bir keşif uçağı belirdi. ${ad}${h.cs ? `, çağrı kodu ${h.cs}` : ''}${irt}.` : `Karadeniz üzerinde askerî bir uçak var. ${ad}${h.cs ? `, çağrı kodu ${h.cs}` : ''}${irt}.`,
            jarvis: h.kesif ? `Efendim, Ultron Karadeniz'de bir keşif uçağı yakaladı: ${ad}.` : `Efendim, Karadeniz üzerinde askerî bir uçak var: ${ad}.`,
            hedef: { hex: h.hex, cs: h.cs, lat: h.lat, lon: h.lon, irtifa: h.irtifa, hiz: h.hiz, yon: h.yon, t: h.t, kesif: !!h.kesif, tanim: ad },
          } satisfies NobetOlay);
        }
        for (const [hex, t] of Object.entries(durum.gorulen)) if (simdi - t > 6 * 3_600_000) delete durum.gorulen[hex];
        kaydet();
      }
    }
    // ---- Uzay İstasyonu
    const i = durum.iss;
    if (i && i.gecis.gorBas != null) {
      const bas = i.gecis.gorBas, bit = i.gecis.gorBit ?? bas;
      if (simdi > bit + 60_000) { durum.iss = null; kaydet(); }
      else {
        const nereden = yonAdi(i.gecis.gorBasAz ?? i.gecis.basAz), nereye = yonAdi(i.gecis.gorBitAz ?? i.gecis.bitAz);
        if (!i.uyarildi && simdi >= bas - 5 * 60_000 && simdi < bas - 30_000) {
          i.uyarildi = true; kaydet();
          const dk = Math.max(1, Math.round((bas - simdi) / 60_000));
          yay({ type: 'ultron-nobet', tur: 'iss', konusan: i.konusan,
            metin: `${dk} dakika sonra Uzay İstasyonu üstünden geçecek. ${nereden.charAt(0).toLocaleUpperCase('tr') + nereden.slice(1)} yönüne bak. Saat ${saatTR(bas)}.`,
            jarvis: `Efendim, ${dk} dakika sonra Uzay İstasyonu üstünüzden geçecek. ${nereden.charAt(0).toLocaleUpperCase('tr') + nereden.slice(1)} yönüne bakın.` } satisfies NobetOlay);
        }
        if (!i.baslandi && simdi >= bas - 15_000) {
          i.baslandi = true; i.uyarildi = true; kaydet();
          yay({ type: 'ultron-nobet', tur: 'iss-simdi', konusan: i.konusan,
            metin: `Şimdi. ${nereden.charAt(0).toLocaleUpperCase('tr') + nereden.slice(1)} ufkundan yükseliyor, ${nereye} yönüne süzülecek. Yanıp sönmeyen o parlak nokta.`,
            jarvis: `Efendim, Uzay İstasyonu şimdi ${nereden} ufkundan yükseliyor. Yanıp sönmeyen o parlak nokta.` } satisfies NobetOlay);
        }
      }
    }
  } catch (e) { console.warn('[ultron-nöbet]', (e as Error).message); }
  finally { suruyor = false; }
}
