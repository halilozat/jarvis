// Ekran doğrulama komutu testleri. Çalıştır: npm run test:ekran
import { ekranKomutu } from './ekran';

let gecti = 0, kaldi = 0;
const bekle = (m: string, b: boolean) => { const g = ekranKomutu(m); if (g === b) { gecti++; console.log(`✓ "${m}" → ${g}`); } else { kaldi++; console.log(`✗ "${m}" → ${g} (beklenen ${b})`); } };

for (const m of ['Jarvis, ekrandaki haberler doğru mu?', 'twitterdaki viral haberleri incele', 'bu haber doğru mu', 'bu tweet yalan mı', 'ekranı doğrula', 'gönderilerin doğruluğunu kontrol et', 'teyzemin attığı bu mesaj doğru mu', 'viral haberleri bul ve doğruluğunu kontrol et', 'bunlar gerçek mi'])
  bekle(m, true);
for (const m of ['bugünün haberlerini anlat', 'ekranı kapat', 'bu haberi kaynaklarla karşılaştır', 'bilgisayarı aç', 'hava nasıl', 'doğru mu söylüyorsun', 'Tarkan Kuzu Kuzu aç', ''])
  bekle(m, false);

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
