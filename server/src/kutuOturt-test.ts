// Kutuyu sırta oturtma testleri (sentetik raf görüntüsü). Çalıştır: npm run test:kitap
import { kutuOturt, type Gri, type Kutu } from './kutuOturt.js';

let gecti = 0, kaldi = 0;
const ok = (k: boolean, ad: string) => { if (k) { gecti++; console.log(`✓ ${ad}`); } else { kaldi++; console.log(`✗ ${ad}`); } };

// 400×600 dikey kare: açık zemin, y 100..500 arası rafta yan yana sırtlar (farklı parlaklık), 500'de raf tahtası
const W = 400, H = 600;
const p = new Float32Array(W * H).fill(200);
const SIRTLAR = [[40, 70, 60], [70, 110, 140], [110, 135, 30], [135, 190, 110], [190, 230, 170], [230, 260, 50], [260, 330, 120]];
let tohum = 3; const gurultu = () => ((tohum = (tohum * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 8;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let v = 200;
  if (y >= 500 && y < 520) v = 235; // raf tahtası
  else if (y >= 130 && y < 500) for (const [a, b, c] of SIRTLAR) if (x >= a && x < b) v = c + ((y * 7 + x * 3) % 11); // sırt dokusu
  p[y * W + x] = v + gurultu();
}
const g: Gri = { w: W, h: H, p };
const px = (k: Kutu) => k.map((v, i) => Math.round(v * (i % 2 === 0 ? H : W)));
const yakin = (a: number, b: number, e = 4) => Math.abs(a - b) <= e;

// Sırt 3: x 110..135, y 130..500. Model kutusu sağa ve yukarı kaymış
{
  const k: Kutu = [100 / H, 118 / W, 470 / H, 142 / W];
  const [y0, x0, y1, x1] = px(kutuOturt(g, k));
  ok(yakin(x0, 110) && yakin(x1, 135), `dar sırt: x kenarları sırta oturur (${x0}..${x1}, beklenen 110..135)`);
  ok(yakin(y0, 130, 6) && yakin(y1, 500, 6), `dar sırt: üst kenar ve raf (${y0}..${y1}, beklenen 130..500)`);
}
// Sırt 4: x 135..190. Kutu sola taşmış ve kısa
{
  const k: Kutu = [170 / H, 125 / W, 460 / H, 180 / W];
  const [y0, x0, y1, x1] = px(kutuOturt(g, k));
  ok(yakin(x0, 135) && yakin(x1, 190), `geniş sırt: komşuya taşan kutu düzelir (${x0}..${x1}, beklenen 135..190)`);
  ok(yakin(y0, 130, 6) && yakin(y1, 500, 6), `geniş sırt: kısa kutu sırt boyuna uzar (${y0}..${y1})`);
}
// Doğru kutu bozulmaz
{
  const k: Kutu = [130 / H, 190 / W, 500 / H, 230 / W];
  const [y0, x0, y1, x1] = px(kutuOturt(g, k));
  ok(yakin(x0, 190, 2) && yakin(x1, 230, 2) && yakin(y0, 130, 3) && yakin(y1, 500, 3), `zaten doğru kutu yerinde kalır (${x0}..${x1}, ${y0}..${y1})`);
}
// Düz zemin (kenar yok): kutu olduğu gibi
{
  const duz: Gri = { w: W, h: H, p: new Float32Array(W * H).fill(150) };
  const k: Kutu = [0.2, 0.3, 0.6, 0.4];
  const r = kutuOturt(duz, k);
  ok(r.every((v, i) => Math.abs(v - k[i]) < 1e-9), 'kenar yoksa kutu değişmez');
}

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
