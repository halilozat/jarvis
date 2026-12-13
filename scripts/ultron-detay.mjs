// Ultron'un Gözü · yakınlaşınca kullanılan ayrıntılı harita: world-atlas land-50m kıyıları + countries-50m ortak sınırları
// (Natural Earth, kamu malı) → web/src/data/detay.ts. 0,05° yuvarlanır, ardışık aynı noktalar atılır.
// Küre yalnızca yakınlaşınca bu dosyayı ayrı parça olarak yükler. Çalıştır: node scripts/ultron-detay.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../web/package.json', import.meta.url));
const { mesh } = await import(require.resolve('topojson-client'));
const yuv = x => Math.round(x * 20) / 20;
const sat = cizgiler => cizgiler.map(c => {
  const p = [];
  for (const [lo, la] of c) { const a = yuv(lo), b = yuv(la); if (p.length >= 2 && p[p.length - 2] === a && p[p.length - 1] === b) continue; p.push(a, b); }
  return p.length >= 4 ? p.join(',') : null;
}).filter(Boolean);
const kara = require('world-atlas/land-50m.json');
const ulke = require('world-atlas/countries-50m.json');
const kiyi = sat(mesh(kara, kara.objects.land).coordinates);
const sinir = sat(mesh(ulke, ulke.objects.countries, (a, b) => a !== b).coordinates);
fs.writeFileSync(new URL('../web/src/data/detay.ts', import.meta.url),
  `// Otomatik üretildi (scripts/ultron-detay.mjs): world-atlas 50m kıyı ve ülke sınırları (Natural Earth, kamu malı). "boylam,enlem,..." (0,05°)\n` +
  `export const KIYI_50: string[] = ${JSON.stringify(kiyi)};\nexport const SINIR_50: string[] = ${JSON.stringify(sinir)};\n`);
console.log(`${kiyi.length} kıyı, ${sinir.length} sınır çizgisi yazıldı`);
