// Gündem Dedektifi komutu testleri. Çalıştır: npm run test:ekran
import { dedektorKurKomutu, gundemKomutu, viralKomutu } from './gundem';
import { ekranKomutu } from './ekran';

let gecti = 0, kaldi = 0;
const ok = (k: boolean, ad: string) => { if (k) { gecti++; console.log(`✓ ${ad}`); } else { kaldi++; console.log(`✗ ${ad}`); } };
for (const m of ["Jarvis, Twitter'da gündemde ne var, hangisi doğru bak", 'gündemdeki tweetleri getir', 'gündemi kontrol et', "X'teki gündemi kontrol et", 'gündem dedektifini başlat', 'twitter gündemini incele', 'tivitır gündeminde ne var'])
  ok(gundemKomutu(m) && !ekranKomutu(m), `gündem: "${m}"`);
for (const m of ['gündemde ne var', 'bugünün gündemi', 'ekrandaki haberler doğru mu', 'hava nasıl', ''])
  ok(!gundemKomutu(m), `gündem değil: "${m}"`);
ok(ekranKomutu('ekrandaki haberler doğru mu') && ekranKomutu('bu tweet yalan mı'), 'ekran komutları yerinde');
for (const m of ["Jarvis, X'te yayılan yalanları bul", 'twitterdaki yalanları avla', 'viral yalanları göster', 'yalan avına çık', 'Jarvis yalan avcısı', 'sahte haberleri bul', 'asılsız iddiaları tespit et', "Jarvis, X'te yayılan yalan haberleri görüyor musun?", "Jarvis, X'te yayılan yalan haberler var mı?", "Twitter'da dolaşan yalanlar neler", "Jarvis, X'te yayılan yalan haberleri saptayabiliyor musun?", "sosyal medyadaki sahte haberler", "X'teki yalanları sapta"])
  ok(viralKomutu(m), `yalan avı: "${m}"`);
for (const m of ['bu tweet yalan mı', 'bu tweet yalan mı görüyor musun', 'sen bana yalan mı söylüyorsun', 'yalan söyleme', 'gündemdeki tweetleri getir', 'ekrandaki haberler doğru mu', 'hava nasıl', ''])
  ok(!viralKomutu(m), `yalan avı değil: "${m}"`);

for (const m of ['Jarvis, kendine yalan haber dedektörü ekle', 'yalan haber dedektörünü kur', 'Çarşıs kendine yalan haber detektörü ekle', 'yalan haber dedektörü kurar mısın', 'kendine bir yalan dedektörü yükle', 'yalan haber dedektörünü oluştur', 'kendine yallan haberleri çürüten bir modül kodla', 'Jarvis kendine yalan haberleri çürüten bir modül kodla'])
  ok(dedektorKurKomutu(m), `dedektör kur: "${m}"`);
for (const m of ['yalan haber dedektörünü kurdun mu', 'yalan haber dedektörü ne işe yarar', "X'te yayılan yalanları bul", 'yalan haber dedektörü eklendi mi', 'yalan haber modülünü kodladın mı', ''])
  ok(!dedektorKurKomutu(m), `dedektör kur değil: "${m}"`);
console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
