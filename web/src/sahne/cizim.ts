// Sahne Modu · film karesi (1920×1080). Karanlık sahne, üç nabız atan çekirdek (Jarvis camgöbeği halka, Ultron
// kırmızı göz, Friday mor dalga), konuşan öne çıkar, söz kesen parlar. Üstte bölüm başlığı ve o anki soru, altta
// konuşanın renginde büyük altyazı; kısa tepkiler küçük ve soluk; geçmiş bölüme atıfta "↩ Bölüm N" etiketi.
// Kayıt bu tuvalden alınır: geliştirici öğeleri burada çizilmez.
import type { Kim } from './api';
import { satirBol, sayfaSec } from './yardim';

export const G = 1920, Y = 1080;

/** t: belirme anı; bas/sure (ms): seslendirilen cümlenin başlangıcı ve süresi (varsa altyazı sesle sayfa sayfa ilerler) */
export interface Altyazi { kim: Kim | 'kullanici'; metin: string; atif?: number | null; t: number; bas?: number; sure?: number }
export interface CizimDurumu {
  baslik: string;
  bolumNo: number;
  soru: { no: number; metin: string; toplam: number } | null;
  sonSozler: boolean;
  katilimcilar: Kim[];
  renk: Record<Kim, string>;
  ad: Record<Kim, string>;
  kullanici: string;
  konusan: Kim | null;
  seviye(k: Kim): number;
  kullaniciSeviye: number;
  kullaniciKonusuyor: boolean;
  flas: { kim: Kim; t: number } | null;
  altyazi: Altyazi | null;
  tepkiler: { kim: Kim; metin: string; t: number }[];
  kamera: HTMLVideoElement | null;
  kameraYer: 'kose' | 'orta';
  /** Açılış/kapanış yazısı */
  perde: string | null;
}

const yumusak = new Map<string, number>();
const izle = (a: string, hedef: number, k = 0.18) => { const v = (yumusak.get(a) ?? hedef) + ((hedef - (yumusak.get(a) ?? hedef)) * k); yumusak.set(a, v); return v; };

function rgba(hex: string, a: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function arkaPlan(g: CanvasRenderingContext2D, d: CizimDurumu, t: number) {
  g.fillStyle = '#04060a';
  g.fillRect(0, 0, G, Y);
  const r = d.konusan ? d.renk[d.konusan] : '#4de1ff';
  const isik = g.createRadialGradient(G / 2, Y * 0.45, 50, G / 2, Y * 0.45, 1100);
  isik.addColorStop(0, rgba(r, izle('bg', d.konusan ? 0.13 : 0.06, 0.05)));
  isik.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = isik;
  g.fillRect(0, 0, G, Y);
  // İnce ızgara ve yavaş kayan tarama çizgisi
  g.strokeStyle = 'rgba(140,180,220,0.035)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x <= G; x += 80) { g.moveTo(x, 0); g.lineTo(x, Y); }
  for (let y = 0; y <= Y; y += 80) { g.moveTo(0, y); g.lineTo(G, y); }
  g.stroke();
  const ty = ((t / 9000) % 1) * Y;
  const tr = g.createLinearGradient(0, ty - 60, 0, ty);
  tr.addColorStop(0, 'rgba(120,200,255,0)'); tr.addColorStop(1, 'rgba(120,200,255,0.035)');
  g.fillStyle = tr; g.fillRect(0, ty - 60, G, 60);
  const v = g.createRadialGradient(G / 2, Y / 2, Y * 0.45, G / 2, Y / 2, Y * 1.05);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.75)');
  g.fillStyle = v; g.fillRect(0, 0, G, Y);
}

function ust(g: CanvasRenderingContext2D, d: CizimDurumu) {
  const genislik = d.kameraYer === 'kose' ? G - 80 - 384 - 140 : G - 160;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = 'rgba(200,220,240,0.55)';
  g.font = '600 22px "Inter", system-ui, sans-serif';
  if (d.bolumNo) g.fillText(`BÖLÜM ${d.bolumNo}`.split('').join(String.fromCharCode(8202)), 80, 78);
  g.fillStyle = '#eef4fb';
  g.font = '700 40px "Inter", system-ui, sans-serif';
  g.fillText(d.baslik, 80, 126, genislik);
  // Yazılan konuda ilk soru başlığın kendisi: aynı cümle iki kez yazılmaz
  const soru = d.sonSozler ? 'Son sözler' : d.soru?.metin !== d.baslik ? d.soru?.metin : undefined;
  if (soru) {
    const etiket = d.sonSozler ? '' : `SORU ${d.soru!.no + 1}/${d.soru!.toplam}`;
    g.font = '700 20px "Inter", system-ui, sans-serif';
    const ew = etiket ? g.measureText(etiket).width + 28 : 0;
    if (etiket) {
      g.fillStyle = 'rgba(77,225,255,0.14)';
      yuvarlak(g, 80, 152, ew, 36, 18); g.fill();
      g.fillStyle = '#9fe9ff'; g.fillText(etiket, 94, 177);
    }
    g.font = '500 30px "Inter", system-ui, sans-serif';
    g.fillStyle = 'rgba(226,236,246,0.86)';
    g.fillText(soru, 80 + ew + (etiket ? 16 : 0), 180, genislik - ew - 16);
  }
}

function yuvarlak(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function jarvis(g: CanvasRenderingContext2D, renk: string, lv: number, t: number, r: number) {
  g.lineCap = 'round';
  const nefes = 1 + Math.sin(t / 900) * 0.02;
  // Dış halka: dönen parçalar
  for (let i = 0; i < 3; i++) {
    const rr = r * (0.98 - i * 0.16) * nefes;
    const hiz = (i % 2 ? -1 : 1) * (t / (2600 + i * 900));
    g.strokeStyle = rgba(renk, 0.55 - i * 0.12 + lv * 0.35);
    g.lineWidth = 5 - i;
    const parca = 5 + i * 2;
    for (let k = 0; k < parca; k++) {
      const a = hiz + (k / parca) * Math.PI * 2;
      g.beginPath(); g.arc(0, 0, rr, a, a + (Math.PI * 2 / parca) * 0.62); g.stroke();
    }
  }
  // Çekirdek
  const ic = r * (0.28 + lv * 0.18);
  const p = g.createRadialGradient(0, 0, 0, 0, 0, ic * 2.2);
  p.addColorStop(0, 'rgba(255,255,255,0.95)'); p.addColorStop(0.25, rgba(renk, 0.9)); p.addColorStop(1, rgba(renk, 0));
  g.fillStyle = p; g.beginPath(); g.arc(0, 0, ic * 2.2, 0, Math.PI * 2); g.fill();
}

function ultron(g: CanvasRenderingContext2D, renk: string, lv: number, t: number, r: number) {
  // Dönen altıgen plakalar
  g.save(); g.rotate(t / 7000);
  g.strokeStyle = rgba(renk, 0.35 + lv * 0.3); g.lineWidth = 3;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    g.beginPath(); g.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); g.lineTo(Math.cos(a + 0.8) * r * 0.86, Math.sin(a + 0.8) * r * 0.86); g.stroke();
  }
  g.restore();
  // Göz kapağı (badem)
  const w = r * 0.92, h = r * (0.42 + lv * 0.08);
  g.beginPath();
  g.moveTo(-w, 0); g.quadraticCurveTo(0, -h * 1.6, w, 0); g.quadraticCurveTo(0, h * 1.6, -w, 0); g.closePath();
  g.fillStyle = 'rgba(20,0,0,0.85)'; g.fill();
  g.strokeStyle = rgba(renk, 0.85); g.lineWidth = 3; g.stroke();
  // İris ve dikey göz bebeği
  const ir = r * (0.3 + lv * 0.14);
  const p = g.createRadialGradient(0, 0, 0, 0, 0, ir);
  p.addColorStop(0, '#ffd2c8'); p.addColorStop(0.3, renk); p.addColorStop(1, rgba(renk, 0.05));
  g.fillStyle = p; g.beginPath(); g.arc(0, 0, ir, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#120000'; g.beginPath(); g.ellipse(0, 0, ir * 0.16, ir * 0.72, 0, 0, Math.PI * 2); g.fill();
}

function friday(g: CanvasRenderingContext2D, renk: string, lv: number, t: number, r: number) {
  for (let i = 0; i < 4; i++) {
    g.strokeStyle = rgba(renk, 0.75 - i * 0.15);
    g.lineWidth = 3.5 - i * 0.6;
    g.beginPath();
    for (let k = 0; k <= 180; k++) {
      const a = (k / 180) * Math.PI * 2;
      const dalga = Math.sin(a * (5 + i) + t / (420 + i * 130)) * (6 + lv * 42) + Math.sin(a * 3 - t / 900) * 4;
      const rr = r * (0.62 + i * 0.09) + dalga;
      k ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath(); g.stroke();
  }
  const p = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.5);
  p.addColorStop(0, rgba(renk, 0.55 + lv * 0.4)); p.addColorStop(1, rgba(renk, 0));
  g.fillStyle = p; g.beginPath(); g.arc(0, 0, r * 0.5, 0, Math.PI * 2); g.fill();
}

const CIZ: Record<Kim, typeof jarvis> = { jarvis, ultron, friday };

function kameraKutusu(g: CanvasRenderingContext2D, d: CizimDurumu, x: number, y: number, w: number, h: number) {
  g.save();
  yuvarlak(g, x, y, w, h, 22);
  g.fillStyle = '#0b0f15'; g.fill();
  g.clip();
  const v = d.kamera;
  if (v && v.readyState >= 2 && v.videoWidth) {
    // Ayna görüntüsü, kutuyu dolduracak şekilde kırpılır
    const o = Math.max(w / v.videoWidth, h / v.videoHeight);
    const vw = v.videoWidth * o, vh = v.videoHeight * o;
    g.translate(x + w, y); g.scale(-1, 1);
    g.drawImage(v, (w - vw) / 2, (h - vh) / 2, vw, vh);
  } else {
    g.fillStyle = 'rgba(230,240,250,0.5)'; g.font = '700 64px "Inter", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((d.kullanici[0] ?? '?').toLocaleUpperCase('tr'), x + w / 2, y + h / 2);
  }
  g.restore();
  g.lineWidth = d.kullaniciKonusuyor ? 4 : 2;
  g.strokeStyle = d.kullaniciKonusuyor ? `rgba(255,255,255,${0.6 + d.kullaniciSeviye * 0.4})` : 'rgba(255,255,255,0.18)';
  yuvarlak(g, x, y, w, h, 22); g.stroke();
  g.font = '600 22px "Inter", system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(0,0,0,0.55)'; const tw = g.measureText(d.kullanici).width + 24; yuvarlak(g, x + 14, y + h - 46, tw, 32, 16); g.fill();
  g.fillStyle = '#f2f6fa'; g.fillText(d.kullanici, x + 26, y + h - 23);
}

function altyazi(g: CanvasRenderingContext2D, d: CizimDurumu, t: number) {
  const a = d.altyazi;
  if (!a || !a.metin) return;
  const yas = t - a.t;
  const alfa = Math.min(1, yas / 120);
  const renk = a.kim === 'kullanici' ? '#ffffff' : d.renk[a.kim];
  const ad = a.kim === 'kullanici' ? d.kullanici : d.ad[a.kim];
  g.font = '600 54px "Inter", system-ui, sans-serif';
  const olc = (s: string) => g.measureText(s).width;
  // Karakter cümlesi: sesle eşli sayfalar; kullanıcının canlı sözü: son iki satır (konuştukça kayar)
  const satirlar = a.sure && a.bas !== undefined ? sayfaSec(satirBol(a.metin, olc, 1560, Infinity), 2, (t - a.bas) / a.sure) : satirBol(a.metin, olc, 1560, 2);
  const tabanY = 985;
  const ustY = tabanY - (satirlar.length - 1) * 68;
  g.globalAlpha = alfa;
  g.textAlign = 'center';
  // Konuşan adı
  g.font = '700 24px "Inter", system-ui, sans-serif';
  g.fillStyle = rgba(renk.startsWith('#') ? renk : '#ffffff', 0.9);
  g.fillText(a.kim === 'kullanici' ? ad.toLocaleUpperCase('tr') : ad.toUpperCase(), G / 2, ustY - 62);
  g.font = '600 54px "Inter", system-ui, sans-serif';
  g.lineJoin = 'round';
  satirlar.forEach((s, i) => {
    const y = ustY + i * 68;
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.78)'; g.strokeText(s, G / 2, y);
    g.fillStyle = a.kim === 'kullanici' ? '#ffffff' : karistir(renk, 0.55); g.fillText(s, G / 2, y);
  });
  if (a.atif) {
    const e = `↩ Bölüm ${a.atif}`;
    g.font = '600 24px "Inter", system-ui, sans-serif';
    const w = g.measureText(e).width + 30;
    g.fillStyle = 'rgba(255,255,255,0.12)'; yuvarlak(g, G / 2 - w / 2, tabanY + 22, w, 38, 19); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(e, G / 2, tabanY + 49);
  }
  g.globalAlpha = 1;
}

/** Rengi beyaza doğru aç (okunurluk) */
function karistir(hex: string, beyaz: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  const m = (c: number) => Math.round(c + (255 - c) * beyaz);
  return `rgb(${m((n >> 16) & 255)},${m((n >> 8) & 255)},${m(n & 255)})`;
}

export function ciz(g: CanvasRenderingContext2D, d: CizimDurumu, t: number) {
  arkaPlan(g, d, t);
  ust(g, d);
  const k = d.katilimcilar;
  const orta = d.kameraYer === 'orta';
  const yuvalar: (Kim | 'kamera')[] = orta ? [...k.slice(0, Math.ceil(k.length / 2)), 'kamera', ...k.slice(Math.ceil(k.length / 2))] : k;
  const cy = 520;
  yuvalar.forEach((x, i) => {
    const cx = (G * (i + 1)) / (yuvalar.length + 1);
    if (x === 'kamera') { kameraKutusu(g, d, cx - 200, cy - 125, 400, 250); return; }
    const lv = izle(`lv-${x}`, d.seviye(x), 0.35);
    const aktif = d.konusan === x;
    const olcek = izle(`o-${x}`, aktif ? 1.14 : d.konusan ? 0.9 : 1, 0.12);
    const alfa = izle(`a-${x}`, aktif || !d.konusan ? 1 : 0.42, 0.1);
    const r = (yuvalar.length > 3 ? 150 : 175) * olcek;
    g.save();
    g.translate(cx, cy);
    g.globalAlpha = alfa;
    // Hale
    const hale = g.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.7);
    hale.addColorStop(0, rgba(d.renk[x], 0.12 + lv * 0.25)); hale.addColorStop(1, rgba(d.renk[x], 0));
    g.fillStyle = hale; g.beginPath(); g.arc(0, 0, r * 1.7, 0, Math.PI * 2); g.fill();
    CIZ[x](g, d.renk[x], lv, t, r);
    // Söz kesme parlaması
    if (d.flas?.kim === x) {
      const f = (t - d.flas.t) / 450;
      if (f < 1) { g.globalAlpha = (1 - f) * alfa; g.strokeStyle = '#ffffff'; g.lineWidth = 10 * (1 - f); g.beginPath(); g.arc(0, 0, r * (1.05 + f * 0.6), 0, Math.PI * 2); g.stroke(); }
    }
    g.globalAlpha = alfa;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `700 ${aktif ? 32 : 28}px "Inter", system-ui, sans-serif`;
    g.fillStyle = rgba(d.renk[x], 0.95);
    g.fillText(d.ad[x].toUpperCase(), 0, r + 72);
    // Kısa tepki: küçük ve soluk
    const tp = d.tepkiler.filter(o => o.kim === x && t - o.t < 2200).at(-1);
    if (tp) {
      g.globalAlpha = Math.max(0, 0.6 * (1 - (t - tp.t) / 2200));
      g.font = 'italic 500 28px "Inter", system-ui, sans-serif';
      g.fillStyle = '#dfe8f2';
      g.fillText(tp.metin, 0, -r - 34 - (t - tp.t) / 90);
    }
    g.restore();
  });
  if (!orta) kameraKutusu(g, d, G - 80 - 384, 56, 384, 216);
  altyazi(g, d, t);
  if (d.perde) {
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, G, Y);
    g.fillStyle = '#eef4fb'; g.font = '600 46px "Inter", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(d.perde, G / 2, Y / 2);
  }
}
