// Ekran doğrulama testleri (sahte ekran, model ve kaynaklarla; internet gerekmez). Çalıştır: npm run test:ekran
import { aramaSorgusu, ekranDeps, ekraniDogrula, etiketler, gonderileriAyikla, hukumSuz, sesliOzet, type Kanit, type Sonuc } from './ekranDogrula.js';

let gecti = 0, kaldi = 0;
const ok = (k: boolean, ad: string) => { if (k) { gecti++; console.log(`✓ ${ad}`); } else { kaldi++; console.log(`✗ ${ad}`); } };

// ---- Gönderileri ayıklama
const ham = '```json\n[{"yazar":"@haber","metin":"Yarın İstanbul\'da 7 büyüklüğünde deprem olacak","iddia":"Yarın İstanbul\'da 7 büyüklüğünde deprem olacak","kutu":[100,200,300,800]},' +
  '{"yazar":"@ali","metin":"bugün hava çok güzel :)","iddia":null,"kutu":[320,200,420,800]},{"yazar":"bozuk","kutu":[0,0,2000,10]},{"yazar":"x","metin":"y","iddia":"null","kutu":[500,100,700,900]}]\n```';
const g = gonderileriAyikla(ham);
ok(g.length === 3, 'geçerli gönderiler ayıklanır, taşan kutu atılır');
ok(g[0].kutu[0] === 0.1 && g[0].kutu[3] === 0.8, 'kutu 0-1000 → 0..1');
ok(g[1].iddia === null && g[2].iddia === null, 'görüş ve "null" yazılı iddia → iddia yok');
ok(gonderileriAyikla('model cevap vermedi').length === 0, 'geçersiz cevap → boş liste');

// ---- Arama sorgusu
ok(aramaSorgusu('Yarın İstanbul\'da 7 büyüklüğünde bir deprem olacak.') === 'Yarın İstanbul 7 büyüklüğünde deprem olacak', 'sorgu: noktalama ve bağlaçlar atılır');

// ---- Hüküm kuralları
const K: Kanit[] = [
  { id: 'k1', tur: 'dogrulama', ad: 'Teyit', baslik: 'İstanbul\'da yarın deprem olacağı iddiası asılsız', url: 'https://teyit.org/a', tarih: '2026-12-01' },
  { id: 'k2', tur: 'haber', ad: 'NTV', baslik: 'AFAD: deprem tahmini yapılamaz', url: 'https://ntv/a', tarih: '2026-12-01' },
  { id: 'k3', tur: 'haber', ad: 'TRT Haber', baslik: 'Uzmanlar uyardı', url: 'https://trt/a', tarih: '2026-12-01' },
  { id: 'k4', tur: 'haber', ad: 'NTV', baslik: 'başka', url: 'https://ntv/b', tarih: '2026-12-01' },
];
ok(hukumSuz({ hukum: 'yanlis', kullanilan: ['k1'], ozet: 'Teyit asılsız dedi.' }, K).hukum === 'yanlis', 'yanlış: doğrulama kuruluşu kanıtıyla kabul');
ok(hukumSuz({ hukum: 'yanlis', kullanilan: ['k2', 'k3'] }, K).hukum === 'kanit-yok', 'yanlış: yalnızca haber kanıtıyla → kanıt bulunamadı (dayanaksız damga yok)');
ok(hukumSuz({ hukum: 'dogru', kullanilan: ['k2', 'k3'] }, K).hukum === 'dogru', 'doğru: iki farklı haber kaynağı yeter');
ok(hukumSuz({ hukum: 'dogru', kullanilan: ['k2', 'k4'] }, K).hukum === 'kanit-yok', 'doğru: aynı kaynağın iki haberi yetmez');
ok(hukumSuz({ hukum: 'dogru', kullanilan: ['k9'] }, K).hukum === 'kanit-yok', 'olmayan kanıt kimliği sayılmaz');
ok(hukumSuz(null, K).hukum === 'kanit-yok', 'model cevabı yoksa kanıt bulunamadı');
ok(hukumSuz({ hukum: 'kesin yalan', kullanilan: ['k1'] }, K).hukum === 'kanit-yok', 'tanınmayan hüküm → kanıt bulunamadı');

// ---- Etiketler ve sesli özet
const S = (hukum: Sonuc['hukum'], iddia: string | null, kaynaklar: Kanit[] = []): Sonuc => ({ gonderi: { id: 'g', yazar: '', metin: '', iddia, kutu: [0.1, 0.2, 0.3, 0.8] }, hukum, ozet: '', kaynaklar });
const e = etiketler([S('yanlis', 'a', [K[0]]), S('iddia-yok', null), S('dogru', 'b', [K[1], K[2]])]);
ok(e.length === 2 && e[0].baslik === '✗ YANLIŞ' && e[0].alt === 'Teyit' && e[1].alt === 'NTV · TRT Haber', 'etiketler: iddiasız gönderi etiketlenmez, kaynak adları altta');
ok(Math.abs(e[0].x - 0.2) < 1e-9 && Math.abs(e[0].w - 0.6) < 1e-9 && Math.abs(e[0].h - 0.2) < 1e-9, 'etiket konumu gönderi kutusundan');
ok(/3 haber iddiasına baktım.*1 tanesi yanlış.*1 tanesini kaynaklar doğruluyor.*1 tanesi için kanıt bulamadım.*Teyit bu iddiayı yalanlamış: deprem/.test(sesliOzet([S('yanlis', 'deprem', [K[0]]), S('dogru', 'b'), S('kanit-yok', 'c')])), 'sesli özet: sayılar ve yalanlayan kuruluş');
ok(/doğrulanacak bir haber iddiası yok/.test(sesliOzet([S('iddia-yok', null)])), 'sesli özet: iddia yoksa söyler');

// ---- Akış (sahte ekran, model, kaynaklar)
{
  const cagri: string[] = [];
  ekranDeps.yardimci = async (yol: string, govde?: any) => { cagri.push(yol + (govde?.etiketler ? `:${govde.etiketler.length}` : '')); return yol === '/yakala' ? { jpeg: 'AAA', ekran: { id: 7 } } : { ok: true }; };
  ekranDeps.vision = async () => ham;
  ekranDeps.dogrulamaAra = async () => [{ tur: 'dogrulama', ad: 'Teyit', baslik: 'Deprem iddiası asılsız', url: 'https://teyit.org/a', tarih: '2026-12-01' }];
  ekranDeps.sonDogrulamalar = async () => [];
  ekranDeps.haberler = async () => [{ tur: 'haber', ad: 'NTV', baslik: 'AFAD açıklama yaptı', url: 'https://ntv/a', tarih: '2026-12-01' }];
  ekranDeps.chat = async () => '{"hukum":"yanlis","kullanilan":["k1"],"ozet":"Teyit asılsız dedi."}';
  const durumlar: string[] = [];
  const r = await ekraniDogrula({ ekran: 'fare' }, d => durumlar.push(d));
  ok(r.sonuclar.length === 3 && r.sonuclar[0].hukum === 'yanlis' && r.sonuclar[1].hukum === 'iddia-yok', 'akış: iddialı gönderi hükmü, iddiasız gönderi atlanır');
  ok(cagri[0] === '/yakala' && cagri.includes('/etiketler:1') && cagri.at(-1) === '/etiketler:1', 'akış: ekran yakalanır, "kontrol ediliyor" ve sonuç etiketleri çizilir');
  ok(durumlar.join(',') === 'yakalaniyor,okunuyor,kontrol,bitti', 'akış: ilerleme sırası');
}

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
