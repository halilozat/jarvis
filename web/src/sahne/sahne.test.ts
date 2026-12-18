// Sahne Modu · istemci yardımcıları testi (tsx ile): altyazı satırları, PCM, planlı kesme kuyruğu, kısa kes,
// cümle arası sessizlik, bölüm işaretleri. Çalıştır: npm run test:sahne
import { ara, isaretEkle, sahneAcKomutu, kisaKes, pcm16, planliKes, satirBol, sayfaSec, sessizSure, type Ogeler } from './yardim';

let fail = 0, n = 0;
const ok = (ad: string, kosul: boolean, ayrinti = '') => { n++; if (!kosul) fail++; console.log(`${kosul ? '✓' : '✗'} ${ad}${ayrinti ? ` · ${ayrinti}` : ''}`); };
const olc = (s: string) => s.length * 10;

ok('altyazı: kısa metin tek satır', satirBol('Merhaba efendim.', olc, 500).length === 1);
const s = satirBol('bir iki üç dört beş altı yedi sekiz dokuz on on bir on iki on üç on dört', olc, 100, 2);
ok('altyazı: uzun metinde son 2 satır, başta "…"', s.length === 2 && s[0].startsWith('…') && s[1].endsWith('dört'), JSON.stringify(s));
{
  const L = ['a1 a1 a1', 'a2 a2 a2', 'b1 b1 b1', 'b2 b2 b2', 'c1'];
  ok('altyazı: sığan cümle olduğu gibi', sayfaSec(['x', 'y'], 2, 0.9).join('|') === 'x|y');
  ok('altyazı: uzun cümle sesle sayfa sayfa (baş, orta, son)', sayfaSec(L, 2, 0).join('|') === 'a1 a1 a1|a2 a2 a2' && sayfaSec(L, 2, 0.6).join('|') === 'b1 b1 b1|b2 b2 b2' && sayfaSec(L, 2, 0.99).join('|') === 'c1' && sayfaSec(L, 2, 1.5).join('|') === 'c1');
}
ok('altyazı: tek uzun kelime taşsa da gösterilir', satirBol('çokuzunbirkelimeburadadır', olc, 50).length === 1);

const p = pcm16(new Float32Array([0, 1, -1, 0.5, 2, -2]));
ok('PCM: 16 bit dönüşüm ve kırpma', p[0] === 0 && p[1] === 32767 && p[2] === -32768 && p[3] === 16383 && p[4] === 32767 && p[5] === -32768);

const c = (id: number, sira: number, kim = 'jarvis'): Ogeler => ({ tur: 'cumle', id, sira, kim, metin: `${id}.${sira}` });
const kuyruk = [c(4, 1), c(4, 2), c(5, 0, 'ultron')];
const r1 = planliKes(kuyruk, c(4, 0), 4);
ok('planlı kesme: ilk cümle çalarken sonrakiler atılır, ilk cümle kesilmez', r1.kuyruk.length === 1 && r1.kuyruk[0].id === 5 && !r1.calaniKes);
const r2 = planliKes([c(5, 0, 'ultron')], c(4, 1), 4);
ok('planlı kesme: ikinci cümle çalıyorsa o da kesilir (doğal araya girme)', r2.calaniKes && r2.kuyruk.length === 1);
const r3 = planliKes([c(5, 0, 'ultron')], c(5, 0, 'ultron'), 4);
ok('planlı kesme: başka konuşma çalıyorsa dokunulmaz', !r3.calaniKes && r3.kuyruk.length === 1);

ok('kısa kes: çalan cümle sunucuya bildirilir', JSON.stringify(kisaKes(c(7, 1), { id: 6, sira: 0 })) === '{"id":7,"sira":1}');
ok('kısa kes: çalan yoksa son cümle', JSON.stringify(kisaKes(null, { id: 6, sira: 2 })) === '{"id":6,"sira":2}');

ok('cümle arası: aynı konuşmacı kısa, değişince uzun, kesmede sıfır', ara({ kim: 'jarvis', id: 1 }, { kim: 'jarvis', id: 1 }) === 0.12 && ara({ kim: 'jarvis', id: 1 }, { kim: 'ultron', id: 2 }) === 0.28 && ara({ kim: 'jarvis', id: 1 }, { kim: 'ultron', id: 2, kesen: true }) === 0 && ara(null, { kim: 'x', id: 1 }) === 0);

let l = isaretEkle([], 1234.6, 'Soru 1');
l = isaretEkle(l, 2000, 'Soru 1');
l = isaretEkle(l, 90_000, 'Son sözler');
ok('bölüm işaretleri: tekrar eklenmez, ms yuvarlanır', l.length === 2 && l[0].t === 1235 && l[1].baslik === 'Son sözler');
ok('sessiz altyazı süresi makul', sessizSure('bir') === 1.2 && Math.abs(sessizSure('bir iki üç dört beş altı') - 2.16) < 1e-9);

ok('"sahne modunu aç" komutu (yalnızca kendisi)', sahneAcKomutu('Sahne modunu aç') && sahneAcKomutu('jarvis sahne modu') && !sahneAcKomutu('sahne modu nasıl çalışıyor anlat'));

console.log(`\n${n - fail}/${n} geçti`);
process.exit(fail ? 1 : 0);
