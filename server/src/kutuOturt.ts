// Kitaplık taraması · kutuyu sırta oturtma. Görüntü modelinin kutuları yaklaşık gelir (özellikle telefonla yakından, dikey
// karede): kenarlar sırtın ortasına ya da komşu kitaba taşabilir. Kutunun çevresinde görüntünün gerçek kenarlarına bakılır:
//  - x: sırtlar arası dikey çizgiler (yatay parlaklık farkı, kutunun orta yüksekliği boyunca toplanır)
//  - y: raf tahtası ve kitabın üst kenarı (dikey parlaklık farkı, kutunun genişliği boyunca toplanır)
// Kenar belirgin değilse (düz zemin, bulanık) kutu olduğu gibi kalır; kutu en fazla kendi boyunun bir kısmı kadar oynar.
import jpeg from 'jpeg-js';

export interface Gri { w: number; h: number; p: Float32Array }
export type Kutu = [number, number, number, number]; // [y0, x0, y1, x1], 0..1

export function jpegGri(base64: string, enFazla = 900): Gri | null {
  try {
    const r = jpeg.decode(Buffer.from(base64, 'base64'), { useTArray: true, maxMemoryUsageInMB: 256 });
    // Hız için küçült (kenar bulmaya yeter): en uzun kenar ≤ enFazla
    const k = Math.max(1, Math.ceil(Math.max(r.width, r.height) / enFazla));
    const w = Math.floor(r.width / k), h = Math.floor(r.height / k);
    const p = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y * k) * r.width + x * k) * 4;
      p[y * w + x] = 0.299 * r.data[i] + 0.587 * r.data[i + 1] + 0.114 * r.data[i + 2];
    }
    return { w, h, p };
  } catch { return null; }
}

const kenet = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Profilde [a, b] aralığında hedefe yakın en güçlü kenar; belirgin değilse null */
function enIyiKenar(prof: Float32Array, a: number, b: number, hedef: number, olcek: number): number | null {
  a = Math.max(1, Math.floor(a)); b = Math.min(prof.length - 2, Math.ceil(b));
  if (b <= a) return null;
  const degerler: number[] = [];
  for (let i = a; i <= b; i++) degerler.push(prof[i]);
  const sirali = [...degerler].sort((x, y) => x - y);
  const medyan = sirali[Math.floor(sirali.length / 2)] || 0;
  let en: { i: number; s: number; v: number } | null = null;
  for (let i = a; i <= b; i++) {
    const v = (prof[i - 1] + 2 * prof[i] + prof[i + 1]) / 4;
    const s = v / (1 + Math.abs(i - hedef) / Math.max(1, olcek)); // yakın kenar tercih
    if (!en || s > en.s) en = { i, s, v };
  }
  // Belirgin kenar: çevredeki ortanın en az 1,8 katı
  return en && en.v > medyan * 1.8 && en.v > 4 ? en.i : null;
}

/** Profilde [a, b] aralığındaki belirgin yerel tepeler (kenar adayları) */
function yerelTepeler(prof: Float32Array, a: number, b: number): number[] {
  const deg: number[] = [];
  for (let i = a; i <= b; i++) deg.push(prof[i]);
  const sirali = [...deg].sort((x, y) => x - y);
  const medyan = sirali[Math.floor(sirali.length / 2)] || 0;
  const esik = Math.max(4, medyan * 1.8);
  const out: number[] = [];
  for (let i = a + 1; i < b; i++) {
    const v = prof[i];
    if (v < esik || v < prof[i - 1] || v <= prof[i + 1]) continue;
    // Fark p[x+1]−p[x−1] olduğundan bir sınır iki komşu sütunda yükselir: ağırlık merkezi + 0,5 = sınırın kendisi
    const j = prof[i - 1] >= prof[i + 1] ? i - 1 : i + 1;
    const m = (i * v + j * prof[j]) / (v + prof[j]);
    out.push(prof[j] > v * 0.4 ? m + 0.5 : i);
  }
  return out;
}

/** Tek kutuyu görüntüdeki kenarlara oturtur (görüntü koordinatında 0..1 kutu döner) */
export function kutuOturt(g: Gri, k: Kutu): Kutu {
  const { w, h, p } = g;
  let X0 = k[1] * w, X1 = k[3] * w, Y0 = k[0] * h, Y1 = k[2] * h;
  const bw = X1 - X0, bh = Y1 - Y0;
  if (bw < 3 || bh < 6) return k;
  // --- x: dikey kenarlar (kutunun orta %70'lik yüksekliği boyunca)
  const ya = kenet(Math.round(Y0 + bh * 0.15), 0, h - 1), yb = kenet(Math.round(Y1 - bh * 0.15), 0, h - 1);
  const xa = kenet(Math.floor(X0 - bw * 0.6), 1, w - 2), xb = kenet(Math.ceil(X1 + bw * 0.6), 1, w - 2);
  const px = new Float32Array(w);
  for (let x = xa; x <= xb; x++) {
    let s = 0;
    for (let y = ya; y <= yb; y++) s += Math.abs(p[y * w + x + 1] - p[y * w + x - 1]);
    px[x] = s / Math.max(1, yb - ya + 1);
  }
  // Aday kenarlar (yerel tepe, belirgin); kenar çiftlerinden modelin kutusuyla en çok örtüşen sırt seçilir.
  // Kenar olan uç ödüllendirilir; eşitlikte genişliği modele en yakın olan.
  const kenarlar = yerelTepeler(px, xa, xb);
  const adayX0 = [X0, ...kenarlar], adayX1 = [X1, ...kenarlar];
  let en: { a: number; b: number; s: number; f: number } | null = null;
  for (const a of adayX0) for (const b of adayX1) {
    const gen = b - a;
    if (gen < bw * 0.45 || gen > bw * 2) continue;
    const ic = Math.max(0, Math.min(b, X1) - Math.max(a, X0)), bir = Math.max(b, X1) - Math.min(a, X0);
    const s2 = ic / bir + 0.25 * (Number(a !== X0) + Number(b !== X1));
    const f = Math.abs(gen - bw);
    if (!en || s2 > en.s + 1e-9 || (Math.abs(s2 - en.s) <= 1e-9 && f < en.f)) en = { a, b, s: s2, f };
  }
  if (en) { X0 = en.a; X1 = en.b; }
  // --- y: yatay kenarlar (oturtulmuş genişliğin orta %80'i boyunca)
  const nbw = X1 - X0;
  const xa2 = kenet(Math.round(X0 + nbw * 0.1), 0, w - 1), xb2 = kenet(Math.round(X1 - nbw * 0.1), 0, w - 1);
  const ya2 = kenet(Math.floor(Y0 - bh * 0.35), 1, h - 2), yb2 = kenet(Math.ceil(Y1 + bh * 0.35), 1, h - 2);
  const py = new Float32Array(h);
  for (let y = ya2; y <= yb2; y++) {
    let s = 0;
    for (let x = xa2; x <= xb2; x++) s += Math.abs(p[(y + 1) * w + x] - p[(y - 1) * w + x]);
    py[y] = s / Math.max(1, xb2 - xa2 + 1);
  }
  const ny0 = enIyiKenar(py, Y0 - bh * 0.3, Y0 + bh * 0.25, Y0, bh * 0.3);
  const ny1 = enIyiKenar(py, Y1 - bh * 0.25, Y1 + bh * 0.3, Y1, bh * 0.3);
  if (ny0 !== null && Y1 - ny0 >= bh * 0.5) Y0 = ny0;
  if (ny1 !== null && ny1 - Y0 >= bh * 0.5) Y1 = ny1;
  return [kenet(Y0 / h, 0, 1), kenet(X0 / w, 0, 1), kenet(Y1 / h, 0, 1), kenet(X1 / w, 0, 1)];
}
