// El Kontrolü · ayna ayarı testleri: dönüşüm ve tersi, kutunun ekrandaki yeri, sırt kırpma, savurma yönü, varsayılanlar.
// Çalıştır: npm run test:kitap
import { ayna, aynaAdres, aynaVarsayilan } from './ayna';
import { ekranKutu, kirpmaKaynagi, kutuEkran, makeMapper, makeUnmapper, savurmaYonu, type Kutu } from './geometri';

let gecti = 0, kaldi = 0;
const ok = (k: boolean, ad: string) => { if (k) { gecti++; console.log(`✓ ${ad}`); } else { kaldi++; console.log(`✗ ${ad}`); } };
const yakin = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e;

// Ekran video oranından farklı (object-fit: cover kırpar)
const BOYUTLAR: [number, number, number, number][] = [[1920, 1080, 1920, 1080], [1920, 1080, 1440, 900], [1280, 720, 1024, 1366], [1080, 1920, 1920, 1080]];

for (const mirror of [true, false]) {
  const ad = mirror ? 'ayna açık' : 'ayna kapalı';
  // 1) makeMapper ↔ makeUnmapper birbirini geri çevirir
  let tamam = true;
  for (const [vw, vh, W, H] of BOYUTLAR) {
    const map = makeMapper(vw, vh, W, H, mirror), unmap = makeUnmapper(vw, vh, W, H, mirror);
    for (const [u, v] of [[0.1, 0.2], [0.5, 0.5], [0.83, 0.71], [0, 1]]) {
      const p = map(u, v), q = unmap(p.x, p.y);
      if (!yakin(q.u, u) || !yakin(q.v, v)) tamam = false;
    }
  }
  ok(tamam, `${ad}: makeMapper ve tersi birbirini geri çevirir (4 ekran/video oranı)`);

  // 2) Kutu ekranda doğru yere çizilir (video = ekran boyutu: kırpma yok)
  const map = makeMapper(1000, 500, 1000, 500, mirror);
  const k: Kutu = [0.2, 0.1, 0.6, 0.25]; // videonun SOLUNDA bir sırt
  const r = kutuEkran(k, map);
  const beklenenX = mirror ? 750 : 100; // aynada sağa geçer
  ok(yakin(r.x, beklenenX) && yakin(r.y, 100) && yakin(r.w, 150) && yakin(r.h, 200), `${ad}: kutu ekranda ${mirror ? 'sağda (aynalı)' : 'solda (olduğu gibi)'} · x=${r.x}`);
  ok(ekranKutu(r, makeUnmapper(1000, 500, 1000, 500, mirror)).every((x, i) => yakin(x, k[i])), `${ad}: ekran dikdörtgeni → kutu (düzenleyici) geri çevirir`);

  // 3) Sırt kırpma doğru bölgeyi alır; ekranda aynalıysa kırpıntı çevrilir
  const kr = kirpmaKaynagi(k, 1000, 500, mirror);
  ok(yakin(kr.sx, 100) && yakin(kr.sy, 100) && yakin(kr.sw, 150) && yakin(kr.sh, 200), `${ad}: kırpma kaynağı videodaki sırtın bölgesi (aynadan bağımsız)`);
  ok(kr.cevir === mirror, `${ad}: kırpıntı ${mirror ? 'çevrilerek' : 'çevrilmeden'} çizilir`);

  // 4) Savurma yönü EKRANDAKİ harekete göre: el videoda sağa gider → ekranda ayna açıksa sola, kapalıysa sağa
  const a = map(0.3, 0.5), b = map(0.6, 0.5);
  const vx = b.x - a.x;
  const yon = savurmaYonu(vx);
  ok(yon === (mirror ? 1 : -1), `${ad}: videoda sağa savurma → ekranda ${mirror ? 'sola → sonraki sayfa' : 'sağa → önceki sayfa'}`);
}
ok(savurmaYonu(-5) === 1 && savurmaYonu(5) === -1, 'ekranda sola savur = sonraki, sağa savur = önceki');

// 5) Varsayılan parametre etkin ayardan okunur
ayna.acik = false;
ok(makeMapper(1000, 500, 1000, 500)(0.1, 0).x === 100, 'makeMapper varsayılanı etkin ayna ayarını kullanır (kapalı)');
ayna.acik = true;
ok(makeMapper(1000, 500, 1000, 500)(0.1, 0).x === 900, 'makeMapper varsayılanı etkin ayna ayarını kullanır (açık)');

// 6) Kamera adına göre varsayılan
for (const [etiket, beklenen] of [['FaceTime HD Camera', true], ['MacBook Pro Kamerası', true], ['Logitech BRIO', true], ['iPhone 16 Pro Kamerası', false], ['Continuity Camera', false], ['Süreklilik Kamerası', false], ['Back Camera', false], ['Arka Kamera', false], ['', true]] as const)
  ok(aynaVarsayilan(etiket) === beklenen, `varsayılan ayna "${etiket || '(adsız)'}" → ${beklenen ? 'açık' : 'kapalı'}`);
ok(aynaAdres('?el=demo&kitaplik=1&ayna=0') === false && aynaAdres('?ayna=1') === true && aynaAdres('?el=1') === null, 'adres: ?ayna=0 / ?ayna=1 / yok');

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
