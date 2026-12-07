// Uzaktan Güç: ifade eşleştirme testleri. Çalıştır: npm run test:guc:birim
import { gucKomutu } from './guc';

let gecti = 0, kaldi = 0;
const bekle = (metin: string, beklenen: 'ac' | 'kapat' | null) => {
  const g = gucKomutu(metin);
  if (g === beklenen) { gecti++; console.log(`✓ "${metin}" → ${g}`); }
  else { kaldi++; console.log(`✗ "${metin}" → ${g} (beklenen ${beklenen})`); }
};

// Aç
for (const m of ['bilgisayarımı aç', 'Bilgisayarı aç', 'bilgisayarı açar mısın', 'ekranı aç', 'Jarvis bilgisayarı aç', 'carvis bilgisayarımı aç lütfen', 'Jarvis, ekranımı açar mısın?', 'bilgisayar aç', 'jervis bilgisayarı uyandır'])
  bekle(m, 'ac');
// Kapat
for (const m of ['bilgisayarı kapat', 'bilgisayarımı kapat', 'ekranı kapat', 'bilgisayarı uyut', 'bekleme moduna al', 'Jarvis, bekleme moduna geç', 'carvis bilgisayarı kapatır mısın'])
  bekle(m, 'kapat');
// Eşleşmemeli
for (const m of ['bilgisayarımı açtım', 'bilgisayar açık mı', 'bilgisayar açılmıyor', 'kapatma', 'kapattım', 'bilgisayarı kapatma', 'ışığı aç', 'müziği kapat', 'kapıyı aç', 'bilgisayar kapalı mı', 'ekranı açtım mı acaba', 'televizyonu kapat', ''])
  bekle(m, null);

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
