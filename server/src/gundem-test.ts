// Gündem Dedektifi testleri (tarayıcı ve internet yok; model ve kanıtlar sahte). Çalıştır: npm run test:ekran
import { basligiDogrula, basliklariSec, gundemDeps, kartSuz, secimIstemi, sonOzet } from './gundem/dogrula.js';
import { rastgeleBekleme, trendAyikla } from './gundem/tarayici.js';

let gecti = 0, kaldi = 0;
const ok = (k: boolean, ad: string) => { if (k) { gecti++; console.log(`✓ ${ad}`); } else { kaldi++; console.log(`✗ ${ad}`); } };
delete process.env.ANTHROPIC_API_KEY;

// ---- Kart kuralları
const k1 = kartSuz({ sonuc: 'dogru', guven: 90, kaynaklar: [{ ad: 'NTV', url: 'https://www.ntv.com.tr/a' }] }, 'Başlık', null);
ok(k1.sonuc === 'dogrulanamadi', 'doğru: tek alan adı yetmez → doğrulanamadı');
const k2 = kartSuz({ sonuc: 'dogru', guven: 90, kaynaklar: [{ ad: 'NTV', url: 'https://www.ntv.com.tr/a' }, { ad: 'AA', url: 'https://www.aa.com.tr/b' }] }, 'Başlık', null);
ok(k2.sonuc === 'dogru' && k2.guven === 90, 'doğru: iki bağımsız alan adıyla kabul');
ok(kartSuz({ sonuc: 'yanlis', kaynaklar: [] }, 'B', null).sonuc === 'dogrulanamadi', 'yanlış: kaynaksız → doğrulanamadı');
ok(kartSuz({ sonuc: 'yanlis', kaynaklar: [{ ad: 'X', url: 'https://x.com/a/status/1' }] }, 'B', null).sonuc === 'dogrulanamadi', 'tweetin kendisi kaynak sayılmaz');
ok(kartSuz({ sonuc: 'yanlis', kaynaklar: [{ ad: 'Uydurma', url: 'https://uydurma.com/a' }] }, 'B', new Set(['https://teyit.org/a'])).sonuc === 'dogrulanamadi', 'Jarvis yolu: kanıt listesinde olmayan (uydurma) bağlantı atılır');
ok(kartSuz({ sonuc: 'yanlis', kaynaklar: [{ ad: 'Teyit', url: 'https://teyit.org/a' }] }, 'B', new Set(['https://teyit.org/a'])).sonuc === 'yanlis', 'yanlış: doğrulama kaynağıyla kabul');
const k3 = kartSuz({ sonuc: 'yaniltici', aciklama: '@hesap123 bunu 2019 fotoğrafıyla paylaştı', sesli_ozet: 'bir iki üç dört beş altı yedi sekiz dokuz on on bir on iki on üç on dört on beş on altı on yedi', kaynaklar: [{ ad: 'Teyit', url: 'https://teyit.org/b' }] }, 'B', null);
ok(!k3.aciklama.includes('@hesap123'), 'kullanıcı adları çıktıdan atılır');
ok(k3.sesli_ozet.split(/\s+/).length <= 15, 'sesli özet en fazla 15 kelime');
ok(kartSuz(null, 'B', null).sonuc === 'dogrulanamadi', 'model cevabı yoksa doğrulanamadı');
ok(sonOzet([k1, k2, kartSuz({ sonuc: 'yaniltici', kaynaklar: [{ ad: 'T', url: 'https://teyit.org/c' }] }, 'C', null)]) === '3 haberi kontrol ettim: 1 doğru, 1 yanıltıcı, 1 doğrulanamadı.', 'son özet cümlesi');

// ---- Gündem öğesi ayıklama (gerçek X düzeni)
{
  const a = trendAyikla(['1', '·', 'Trending in Turkey', '#KartalMeydanindayiz13Aralik', '6,261 posts'], 0);
  ok(a?.baslik === '#KartalMeydanindayiz13Aralik' && a.kategori === 'Trending in Turkey' && a.gonderi === '6,261 posts', 'İngilizce arayüz: başlık, kategori, gönderi');
  const b = trendAyikla(['2', '·', 'Politics · Trending', '#PPFyiBuHaftaTamOde', '12.6K posts'], 1);
  ok(b?.baslik === '#PPFyiBuHaftaTamOde' && b.kategori === 'Politics · Trending', 'İngilizce arayüz: siyaset kategorisi başlık sanılmaz');
  const c = trendAyikla(['Türkiye tarihinde gündemde', 'Kanada para cezası', '12,3 B gönderi'], 2);
  ok(c?.baslik === 'Kanada para cezası' && c.gonderi === '12,3 B gönderi', 'Türkçe arayüz');
  const d = trendAyikla(['3', '·', 'Spor · Gündemde', 'Galatasaray', 'Trending with Icardi, Osimhen'], 3);
  ok(d?.baslik === 'Galatasaray', 'Türkçe kategori ve "trending with" satırı');
  ok(trendAyikla(['1', '·'], 0) === null, 'başlıksız öğe atlanır');
}

// ---- Tempo
let tamam = true; for (let i = 0; i < 200; i++) { const v = rastgeleBekleme([1500, 4000]); if (v < 1500 || v > 4000) tamam = false; }
ok(tamam, 'bekleme 1500–4000 ms aralığında');

// ---- Seçim (siyasi filtre)
const liste = [{ sira: 0, baslik: 'Seçim anketi', kategori: 'Siyaset', gonderi: null }, { sira: 1, baslik: 'Kanada para cezası', kategori: 'Gündem', gonderi: '12 B gönderi' }, { sira: 2, baslik: '#GalatasarayFenerbahçe', kategori: 'Spor', gonderi: null }];
ok(/ELE/.test(secimIstemi(liste, 4, true)) && !/ELE/.test(secimIstemi(liste, 4, false)), 'seçim istemi: filtre açıkken siyasi başlıklar elenir');
{
  const loglar: string[] = [];
  gundemDeps.chat = async () => '{"secilen":[1,2],"elenen":[{"sira":0,"neden":"siyaset"}]}';
  const s = await basliklariSec(liste, 4, true, m => loglar.push(m));
  ok(s.map(b => b.sira).join() === '1,2' && loglar.some(l => l.includes('Seçim anketi')), 'seçilenler döner, elenenler yalnız log\'a yazılır');
  gundemDeps.chat = async () => '{"secilen":[],"elenen":[{"sira":0,"neden":"siyaset"},{"sira":1,"neden":"iddia yok"},{"sira":2,"neden":"iddia yok"}]}';
  ok((await basliklariSec(liste, 4, true, () => {})).map(b => b.sira).join() === '1,2', '"iddia yok" elenmez, sona kalır; siyaset elenir');
  gundemDeps.chat = async () => 'cevap yok';
  ok((await basliklariSec(liste, 4, true, () => {})).length === 0, 'model cevap vermezse filtre açıkken körlemesine seçilmez');
}

// ---- Doğrulama (Jarvis yolu: iddia → kanıt → hüküm)
{
  let istem = '';
  gundemDeps.chat = async (p: string) => {
    if (p.includes('Yalnızca JSON: {"iddia"')) return '{"iddia":"Kanada sütyensiz gezen kadınlara para cezası uygulayacak"}';
    istem = p;
    return '{"baslik":"Kanada para cezası","iddia":"Kanada sütyensiz gezen kadınlara para cezası uygulayacak","sonuc":"yanlis","guven":88,"aciklama":"Teyit iddianın asılsız olduğunu yazdı.","gorsel_notu":null,"kaynaklar":[{"ad":"Teyit","url":"https://teyit.org/analiz/kanada"},{"ad":"Uydurma","url":"https://uydurma.example/x"}],"sesli_ozet":"Kanada iddiası yanlış efendim."}';
  };
  gundemDeps.kanit = async () => [{ id: 'k1', tur: 'dogrulama', ad: 'Teyit', baslik: 'Kanada’da para cezası iddiası', url: 'https://teyit.org/analiz/kanada', tarih: '2026-12-07' }];
  const kart = await basligiDogrula(liste[1], [{ metin: 'Kanada sütyensiz gezen kadınlara ceza kesecekmiş!', gorsel: null }]);
  ok(kart.sonuc === 'yanlis' && kart.kaynaklar.length === 1 && kart.kaynaklar[0].ad === 'Teyit', 'Jarvis yolu: hüküm kanıta dayanır, uydurma kaynak atılır');
  ok(istem.includes('https://teyit.org/analiz/kanada') && istem.includes('Sen Jarvis'), 'hüküm istemi: sistem istemi + verilen kanıtlar');
  const bos = await basligiDogrula(liste[1], []);
  ok(bos.sonuc === 'dogrulanamadi', 'tweet okunamadıysa doğrulanamadı');
}

// ---- Yalan Avcısı (saf parçalar)
{
  const V = await import('./gundem/viral.js');
  ok(V.goruntulenme('12 replies, 340 reposts, 1.2K likes, 56 bookmarks, 230K views') === 230000, 'görüntülenme: 230K views');
  ok(V.goruntulenme('3 replies, 1.4M views') === 1400000, 'görüntülenme: 1.4M views');
  ok(V.goruntulenme('5 yanıt, 1,2 Mn görüntülenme') === 1200000, 'görüntülenme: 1,2 Mn (Türkçe)');
  ok(V.goruntulenme('45 B görüntülenme') === 45000, 'görüntülenme: 45 B (Türkçe bin)');
  ok(V.goruntulenme('8,693 views') === 8693, 'görüntülenme: 8,693 views');
  ok(V.goruntulenme('12 likes') === null && V.goruntulenme(null) === null, 'görüntülenme yoksa null');
  ok(V.sayiYaz(230000) === '230 bin' && V.sayiYaz(1400000) === '1,4 milyon', 'sesli sayı');
  ok(V.etiketHukmu('Yanlış') === 'yanlis' && V.etiketHukmu('YANILTICI') === 'yaniltici' && V.etiketHukmu('Doğru') === 'dogru' && V.etiketHukmu('Karma') === 'belirsiz' && V.etiketHukmu(null) === 'belirsiz', 'Teyit etiketi → hüküm');
  V.viralDeps.beslemeler = async () => [
    { kaynak: 'Teyit', baslik: 'IKEA’nın Çin’den çekildiği iddiası', ozet: '', url: 'https://teyit.org/a', tarih: '2026-12-07' },
    { kaynak: 'Teyit', baslik: 'Kanada’da sütyensiz gezen kadınlara para cezası uygulanacağı iddiası', ozet: '', url: 'https://teyit.org/s', tarih: '2026-12-07' },
    { kaynak: 'Malumatfuruş', baslik: 'Cenazede ağlaması için anlaştığı kurgusu', ozet: 'travestiyle anlaştığı öne sürülen', url: 'https://www.malumatfurus.org/c', tarih: '2026-12-06' },
    { kaynak: 'Teyit', baslik: 'Haftanın yanlış bilgi quizi', ozet: '', url: 'https://teyit.org/q', tarih: '2026-12-06' },
    { kaynak: 'Malumatfuruş', baslik: 'Eski yazı', ozet: '', url: 'https://www.malumatfurus.org/e', tarih: '2026-10-01' },
  ];
  const son = await V.sonCurutmeler(21, Date.parse('2026-12-08'));
  ok(son.length === 1 && son[0].url === 'https://teyit.org/a', 'son çürütmeler: quiz, eski ve cinsellik içeren yazılar atılır');
  gundemDeps.chat = async () => '{"adaylar":[{"no":0,"iddia":"IKEA Çin pazarından çekildi","kisa":"IKEA Çin’den çekildi","arama":"#IKEA \\"Çin çekildi\\""},{"no":7,"iddia":"x","arama":"y"}]}';
  const ad = await V.adaylariSec(son, 3, true);
  ok(ad.length === 1 && ad[0].arama === 'IKEA Çin çekildi' && ad[0].url === 'https://teyit.org/a', 'adaylar: geçersiz numara atılır, aramadan # ve tırnak temizlenir');
  gundemDeps.chat = async () => '{"tweetler":[{"no":1,"durum":"yayiyor"},{"no":2,"durum":"yalanliyor"},{"no":9,"durum":"yayiyor"},{"no":3,"durum":"belki"}]}';
  const d = await V.tweetleriEsle('iddia', [{ metin: 'a' }, { metin: 'b' }, { metin: 'c' }]);
  ok(d.join() === 'yayiyor,yalanliyor,ilgisiz', 'eşleştirme: bilinmeyen durum ve numara ilgisiz sayılır');
  // Anlatım
  ok(V.damgaCumlesi('yanlis', 2600000) === 'Yalan. 2,6 milyon kişi görmüş.' && V.damgaCumlesi('yaniltici', 0) === 'Yanıltıcı. Damgayı bastım.', 'damga cümlesi');
  ok(V.hukumCumlesi('Teyit', '2026-12-04', 'yanlis', Date.parse('2026-12-07T12:00:00Z')) === 'Teyit bunu 3 gün önce yanlışlamış.', 'hüküm cümlesi');
  ok(V.finalCumlesi(3, 2600000).startsWith('3 yalan, 2,6 milyon görüntülenme.') && V.finalCumlesi(0, 0).includes('bulamadım'), 'final cümlesi');
  ok(Object.values(V.ANLATIM).every(c => c.split(/\s+/).length <= 8), 'anlatım cümleleri kısa (≤8 kelime)');
  // Geçmiş: yakında gösterilen sona gider, X'te bulunamayan 3 gün sonra geri gelir
  const simdi = Date.parse('2026-12-07T12:00:00Z');
  const L = ['a', 'b', 'c', 'd'].map(u => ({ url: u }));
  const G = [{ url: 'a', tarih: '2026-12-05T00:00:00Z', sonuc: 'kart' as const }, { url: 'b', tarih: '2026-12-01T00:00:00Z', sonuc: 'bos' as const }];
  const s1 = V.gecmiseGoreSirala(L, G, 2, simdi, () => 0.5);
  ok(!s1.some(x => x.url === 'a') && s1.some(x => x.url === 'b') && s1.length === 3, 'geçmiş: 2 gün önce gösterilen elenir, 6 gün önce boş çıkan geri gelir');
  ok(V.gecmiseGoreSirala(L, G, 9, simdi, () => 0.5).map(x => x.url).at(-1) === 'a', 'geçmiş: yeni iddia azsa gösterilen sona eklenir');
  const G2 = [...G, { url: 'c', tarih: '2026-11-20T00:00:00Z', sonuc: 'dogru' as const }];
  ok(!V.gecmiseGoreSirala(L, G2, 9, simdi, () => 0.5).some(x => x.url === 'c'), 'geçmiş: hükmü doğru çıkan iddia, aday az olsa bile bir daha gelmez');
  ok(/DOĞRULAYAN/.test(V.adayIstemi([], 3, true)), 'aday istemi: doğrulayan/derleme yazıları elenir');
  const { tmpdir } = await import('node:os'); const { rmSync } = await import('node:fs');
  V.viralDeps.gecmisDosya = `${tmpdir()}/jarvis-gecmis-test-${process.pid}.json`;
  V.gecmiseEkle({ url: 'x', sonuc: 'kart' }, simdi); V.gecmiseEkle({ url: 'x', sonuc: 'bos' }, simdi);
  ok(V.gecmisOku().filter(g => g.url === 'x').length === 1 && V.gecmisOku().find(g => g.url === 'x')?.sonuc === 'bos', 'geçmiş dosyası: aynı iddia tek kayıt');
  rmSync(V.viralDeps.gecmisDosya, { force: true });
  ok(V.kacGunOnce('2026-12-04', Date.parse('2026-12-07T12:00:00Z')) === '3 gün önce' && V.kacGunOnce('2026-12-07', Date.parse('2026-12-07T12:00:00Z')) === 'bugün', 'kaç gün önce');
}

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
