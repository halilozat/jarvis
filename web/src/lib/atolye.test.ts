// Kod Atölyesi (gerçek) komut ve oynatıcı testleri. Çalıştır: npm run test:atolye
import { ilerle, modulEslestir, modulKaldirKomutu, onayKarari, ozellikEkleKomutu, yeniOynatici, yuzde, type AtolyeOlay, type ModulBilgisi } from './atolye';
import { gucKomutu } from './guc';
import { viralKomutu } from './gundem';

let gecti = 0, kaldi = 0;
const ok = (k: boolean, ad: string) => { if (k) { gecti++; console.log(`✓ ${ad}`); } else { kaldi++; console.log(`✗ ${ad}`); } };

for (const m of ['Jarvis kendine döviz kurunu söyleme özelliği ekle', 'kendine hava kalitesi modülü yaz', 'Jarvis, şu özelliği ekle: namaz vakitlerini söylesin', 'kendine yeni bir yetenek kazandır: deprem haberleri',
  'kendine yalan haber dedektörü ekle', 'yalan haber dedektörünü kur', 'kendine yallan haberleri çürüten bir modül kodla', 'bir alışveriş listesi modülü oluştur', 'kendine kripto para fiyatlarını söylemeyi öğren'])
  ok(ozellikEkleKomutu(m), `özellik ekle: "${m}"`);
for (const m of ['döviz kuru özelliğini ekledin mi', 'kendine bir kahve yap', 'bu kitaba not ekle', 'hava nasıl', 'modülü kodladın mı', 'döviz modülünü kaldır', "X'te yayılan yalanları bul", 'bilgisayarımı kapat', ''])
  ok(!ozellikEkleKomutu(m), `özellik ekle değil: "${m}"`);
ok(!viralKomutu('kendine yalan haber dedektörü ekle') && gucKomutu('kendine döviz modülü ekle') === null, 'diğer komutlarla çakışmıyor');

for (const [m, k] of [['onayla', 'onayla'], ['Jarvis, evet', 'onayla'], ['etkinleştir', 'onayla'], ['tamam ekle', 'onayla'], ['hayır', 'iptal'], ['iptal et', 'iptal'], ['vazgeçtim', 'iptal'], ['hava nasıl', null], ['dolar kaç', null]] as const)
  ok(onayKarari(m) === k, `onay: "${m}" → ${k}`);

const doviz: ModulBilgisi = { ad: 'doviz-kuru', baslik: 'Döviz Kuru', aciklama: '', komutlar: [{ source: '\\b(dolar|euro|doviz)\\w*\\b.*\\b(kac|ne kadar|kur\\w*)\\b', flags: '' }], ornekler: ['Dolar kaç?'], eklendi: '2026-12-07' };
const bozuk: ModulBilgisi = { ...doviz, ad: 'bozuk', komutlar: [{ source: '(', flags: '' }] };
ok(modulEslestir([bozuk, doviz], 'Jarvis, dolar ne kadar?')?.ad === 'doviz-kuru', 'modül eşleşir (bozuk kalıp atlanır)');
ok(modulEslestir([doviz], 'hava nasıl') === null, 'ilgisiz söz eşleşmez');
ok(modulKaldirKomutu([doviz], 'döviz kuru modülünü kaldır')?.ad === 'doviz-kuru' && modulKaldirKomutu([doviz], 'döviz kuru modülünü kaldırdın mı') === null, 'modül kaldırma');

// Oynatıcı: sıra korunur, dosya harf harf yazılır, sözler doğru anda
const e = (sira: number, adim: string, x: Record<string, unknown> = {}): AtolyeOlay => ({ type: 'atolye', id: '1', konusan: 'masaustu', sira, adim, ...x });
const kod = 'export const a = 1;\n'.repeat(20);
const olaylar = [e(0, 'basladi', { istek: 'döviz' }), e(1, 'plan', { ad: 'doviz-kuru', baslik: 'Döviz Kuru', dosyalar: ['index.ts'] }), e(2, 'dosya', { yol: 'index.ts', icerik: kod }),
  e(3, 'test', { durum: 'basladi' }), e(4, 'test', { durum: 'bitti', basarili: false, satirlar: ['✗ hata'] }), e(5, 'dosya', { yol: 'index.ts', icerik: kod + 'export const b = 2;\n' }),
  e(6, 'test', { durum: 'bitti', basarili: true, satirlar: ['✓ geçti'] }), e(7, 'onay', { ad: 'doviz-kuru', baslik: 'Döviz Kuru', ornekler: ['Dolar kaç?'] })];
let d = yeniOynatici();
let sozler: string[] = [];
let r = ilerle(d, olaylar, 16); d = r.d; sozler.push(...r.soz);
ok(d.aktif === 'index.ts' && (d.gorunen['index.ts'] ?? 0) < kod.length && d.asama === 'yaziyor', 'dosya hemen bitmez, yazılır');
ok(sozler.includes('Döviz Kuru modülünü yazıyorum efendim.') && !sozler.some(s => s.includes('hazır')), 'onay sözü yazım bitmeden gelmez');
for (let i = 0; i < 400 && !d.asama.startsWith('onay'); i++) { r = ilerle(d, olaylar, 50); d = r.d; sozler.push(...r.soz); }
ok(d.asama === 'onay' && d.gorunen['index.ts'] === kod.length + 20, 'sonunda onay, dosya tam');
ok(sozler.filter(s => s.includes('hata buldum')).length === 1 && sozler.at(-1)!.includes('Etkinleştireyim mi'), 'hata sözü bir kez, son söz onay sorusu');
ok(yuzde(d) === 100, 'yüzde 100');
const yeniden = ilerle({ ...yeniOynatici(), icerik: { 'index.ts': kod }, gorunen: { 'index.ts': kod.length }, aktif: 'index.ts' }, [e(0, 'dosya', { yol: 'index.ts', icerik: kod + 'x' })], 1).d;
ok(yeniden.gorunen['index.ts'] >= kod.length - 1, 'yeniden yazımda değişmeyen kısım baştan yazılmaz');

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
