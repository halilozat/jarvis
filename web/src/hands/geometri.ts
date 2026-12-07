// El Kontrolü · video ↔ ekran geometrisi (saf; Node'da test edilir). Video normalize (0..1) ve AYNALANMAMIŞ koordinat
// her zaman kaynaktır (raf haritası da böyle saklanır); ekrana çizerken ve ekrandan girerken ayna ayarı uygulanır.
import { ayna } from './ayna';

export interface P { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }
/** Raf haritasındaki kutu: [y0, x0, y1, x1], video normalize, aynalanmamış */
export type Kutu = [number, number, number, number];

/** Videodaki normalize noktayı (0..1) ekran pikseline çevirir: object-fit: cover + (açıksa) ayna */
export function makeMapper(vw: number, vh: number, W: number, H: number, mirror = ayna.acik) {
  const s = Math.max(W / vw, H / vh);
  const dw = vw * s, dh = vh * s;
  const ox = (W - dw) / 2, oy = (H - dh) / 2;
  return (u: number, v: number): P => {
    const x = ox + u * dw;
    return { x: mirror ? W - x : x, y: oy + v * dh };
  };
}

/** makeMapper'ın tersi: ekran pikseli → video normalize (aynalanmamış) */
export function makeUnmapper(vw: number, vh: number, W: number, H: number, mirror = ayna.acik) {
  const s = Math.max(W / vw, H / vh);
  const dw = vw * s, dh = vh * s;
  const ox = (W - dw) / 2, oy = (H - dh) / 2;
  return (x: number, y: number): { u: number; v: number } => ({ u: ((mirror ? W - x : x) - ox) / dw, v: (y - oy) / dh });
}

/** Kutu → ekran dikdörtgeni (aynada x0 ile x1 yer değiştirir; dikdörtgen her zaman pozitif) */
export function kutuEkran(k: Kutu, map: (u: number, v: number) => P): Rect {
  const a = map(k[1], k[0]), c = map(k[3], k[2]);
  return { x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), w: Math.abs(c.x - a.x), h: Math.abs(c.y - a.y) };
}

/** Ekran dikdörtgeni → kutu (kutuEkran'ın tersi) */
export function ekranKutu(r: Rect, unmap: (x: number, y: number) => { u: number; v: number }): Kutu {
  const a = unmap(r.x, r.y), c = unmap(r.x + r.w, r.y + r.h);
  const cl = (v: number) => Math.max(0, Math.min(1, v));
  return [cl(Math.min(a.v, c.v)), cl(Math.min(a.u, c.u)), cl(Math.max(a.v, c.v)), cl(Math.max(a.u, c.u))];
}

/**
 * Sırt kırpma: videonun hangi bölgesi alınır ve ekranda göründüğü gibi olması için yatay çevrilir mi.
 * Kaynak bölge aynadan bağımsızdır (kutu aynalanmamış); ayna açıksa kırpıntı çevrilerek çizilir.
 */
export function kirpmaKaynagi(k: Kutu, vw: number, vh: number, mirror = ayna.acik) {
  const [y0, x0, y1, x1] = k;
  return { sx: x0 * vw, sy: y0 * vh, sw: Math.max(2, (x1 - x0) * vw), sh: Math.max(2, (y1 - y0) * vh), cevir: mirror };
}

/** Sayfa çevirme yönü EKRANDAKİ harekete göre: sola savur = sonraki (+1), sağa savur = önceki (−1) */
export const savurmaYonu = (vxEkran: number): 1 | -1 => (vxEkran < 0 ? 1 : -1);
