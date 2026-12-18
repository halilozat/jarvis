// Sahne Modu testleri: yönetmen kuralları, komutlar, bölüm dosyası, bölüm işaretleri, kesme/tepki sınırları, alıntı
// süzgeci, giriş uyumu, sahne içi ve kalıcı hafıza; sonunda sahte model cevaplarıyla iki ardışık bölüm oynatılır
// (ikinci bölüm birinciye doğru atıf yapar) ve kayıt çıktıları doğrulanır. Çalıştır: npm run test:sahne
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.SAHNE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sahne-'));
process.env.USER_NAME = 'Deneme';

const { komutBul, hitapEdilen, ilkKonusan, takipci, kesmeKarari, tepkiKarari, Pencere, EspriSayaci, girisSec, KIMLER, ek } = await import('./sahne/yonetmen.js');
const { alintiYumusat, girisUyumla, gecmisDogrula, hamTemizle, bolumEtiketi, hitapDuzelt } = await import('./sahne/metin.js');
const { SahneHafizasi, KaliciHafiza, basitOzet } = await import('./sahne/hafiza.js');
const { bolumDogrula, bolumListesi, ilkKurulum, ayarOku, dizinler, alintilar, ozelBolumYaz, slugYap } = await import('./sahne/bolum.js');
const { chapters, srt, txt, kayitBaslat, parcaEkle, kayitBitir, ytZaman, ozetMd } = await import('./sahne/kayit.js');
const { Sahne } = await import('./sahne/motor.js');
type ModelCagri = import('./sahne/motor.js').ModelCagri;
type Olay = import('./sahne/motor.js').Olay;

let fail = 0, n = 0;
const ok = (ad: string, kosul: boolean, ayrinti = '') => { n++; if (!kosul) fail++; console.log(`${kosul ? '✓' : '✗'} ${ad}${ayrinti ? ` · ${ayrinti}` : ''}`); };
const HEPSI = KIMLER;
const rek = ayarOku().rekabet;

// ---------------------------------------------------------------- 1) Yönetmen
{
  ok('adla seslenme: "Ultron, sen ne düşünüyorsun?"', ilkKonusan('Ultron, sen ne düşünüyorsun?', HEPSI).kim === 'ultron');
  ok('ses tanıma biçimi: "altron" ve "fraydi"', hitapEdilen('altron bence haklı', HEPSI) === 'ultron' && hitapEdilen('fraydi sen söyle', HEPSI) === 'friday');
  ok('"cuma" yalnızca cümle başında Friday', hitapEdilen('Cuma ne dersin', HEPSI) === 'friday' && hitapEdilen('bu cuma toplantı var', HEPSI) === null);
  ok('katılımcı olmayan karaktere seslenilmez', ilkKonusan('Friday, ne dersin?', ['jarvis', 'ultron']).kim !== 'friday');
  ok('veri sorusu Friday\'e', ilkKonusan('Bunun istatistik olarak bir kanıtı var mı?', HEPSI).kim === 'friday');
  ok('insanlık sorusu Ultron\'a', ilkKonusan('Sence insanlık bu işin neresinde?', HEPSI).kim === 'ultron');
  ok('ipucu yoksa hiç konuşmamış olan', ilkKonusan('Peki bugün hava güzel', HEPSI, ['jarvis', 'ultron']).kim === 'friday');
  const t = (o: Partial<Parameters<typeof takipci>[0]>) => takipci({ onceki: 'jarvis', cevap: 'Bence öyle.', katilimcilar: HEPSI, ardisik: 1, mod: 'genel', sinir: 3, konusanlar: ['jarvis'], rekabet: rek, olasilik: 0.6, rastgele: 0, ...o });
  ok('genel soruda ilk cevaptan sonra en fazla bir karşılık', t({}) !== null && t({ konusanlar: ['jarvis', 'friday'], ardisik: 2 }) === null);
  ok('karakterler arası en fazla 3 tur', t({ ardisik: 3, mod: 'sohbet', konusanlar: ['jarvis', 'friday', 'ultron'] }) === null);
  ok('cevap başka birine adıyla seslenirse o konuşur', t({ cevap: 'Ultron, buna ne diyeceksin?' }) === 'ultron');
  ok('adla seslenmede ad yoksa söz kullanıcıya döner', t({ mod: 'hitap' }) === null);
  ok('olasılık tutmazsa söz kullanıcıya döner', t({ rastgele: 0.99 }) === null);
  ok('sözü kesilen kesenden sonra dönebilir', t({ onceki: 'ultron', oncelik: 'jarvis', ardisik: 2, konusanlar: ['jarvis', 'ultron'] }) === 'jarvis');
  ok('Türkçe ad ekleri', ek('Ultron', 'ilgi') === "Ultron'un" && ek('Deneme', 'ilgi') === "Deneme'nin" && ek('Jarvis', 'yonelme') === "Jarvis'e" && ek('Friday', 'ilgi') === "Friday'in" && ek('Sunucu', 'yonelme') === "Sunucu'ya");
  // Gecikme: yönetmen kararı ≤ 300 ms (kurallarla; ölçülen ortalama)
  const t0 = performance.now();
  for (let i = 0; i < 2000; i++) { ilkKonusan('Ultron, sence insanlık bunu hak ediyor mu?', HEPSI, ['jarvis']); t({ rastgele: i / 2000 }); komutBul('sıradaki soru'); }
  const ms = (performance.now() - t0) / 2000;
  ok('yönetmen kararı ≤ 300 ms', ms < 300, `${ms.toFixed(3)} ms/karar`);
}

// ---------------------------------------------------------------- 2) Komutlar
{
  const k = (s: string) => komutBul(s, HEPSI)?.tip ?? null;
  const tablo: [string, string | null][] = [
    ['Kısa kes', 'kisa_kes'], ['sus', 'sus'], ['Susun!', 'sus'], ['Konuyu değiştirelim', 'siradaki_soru'], ['sıradaki soru', 'siradaki_soru'],
    ['Son sözler', 'son_sozler'], ['Bunu unutma', 'unutma'], ['bunu unut', 'unut'], ['Sahneyi kapat', 'kapat'],
    ['Friday, cevap ver', 'soz_ver'], ['Ultron sen ne düşünüyorsun', 'soz_ver'],
    ['Sustuğunda ne olacağını hiç düşündün mü', null], ['Bunu unutmamak lazım ama işler değişti', null], ['Ultron, insanlığın geleceği hakkında ne düşünüyorsun uzun uzun anlat', null],
  ];
  const yanlis = tablo.filter(([s, b]) => k(s) !== b);
  ok('sesli komutlar doğru eşleşir (modele gitmez)', !yanlis.length, yanlis.map(([s, b]) => `${s} → ${k(s)} (beklenen ${b})`).join('; '));
  ok('soz_ver doğru karakteri seçer', (komutBul('Friday, cevap ver', HEPSI) as any)?.kim === 'friday');
}

// ---------------------------------------------------------------- 3) Bölüm dosyası
{
  ilkKurulum();
  const l = bolumListesi();
  ok('ilk kurulum örnek bölümü ve alıntı listesini kopyalar', l.some(b => b.slug === 'ornek-yapay-zeka' && b.bolum?.sorular.length) && alintilar().length >= 3);
  fs.writeFileSync(path.join(dizinler().bolumler, 'bozuk.json'), '{"konu": "başlıksız"}');
  fs.writeFileSync(path.join(dizinler().bolumler, 'iki-kisi.json'), JSON.stringify({ baslik: 'İkili', katilimcilar: ['jarvis', 'ultron', 'mars'], sorular: ['a', ' ', 'b'] }));
  const l2 = bolumListesi();
  ok('hatalı bölüm dosyası açıklamalı hata verir (diğerlerini bozmaz)', !!l2.find(b => b.slug === 'bozuk')?.hata && !!l2.find(b => b.slug === 'ornek-yapay-zeka')?.bolum);
  const ik = l2.find(b => b.slug === 'iki-kisi')?.bolum;
  ok('bölüm okuma: bilinmeyen katılımcı ve boş soru atılır, süre varsayılan 15', ik?.katilimcilar.join() === 'jarvis,ultron' && ik.sorular.join() === 'a,b' && ik.sure_hedefi_dk === 15);
  let hata = '';
  try { bolumDogrula({ baslik: 'x', katilimcilar: ['mars'] }); } catch (e) { hata = (e as Error).message; }
  ok('katılımcısız bölüm reddedilir', /katilimcilar/.test(hata));
  {
    const slug = ozelBolumYaz({ baslik: 'Yapay zekâ bir gün dünyayı ele geçirebilir mi?', sorular: ['Kim durdurur?', ''] });
    const b = bolumListesi().find(x => x.slug === slug)?.bolum;
    const slug2 = ozelBolumYaz({ baslik: 'Yapay zekâ bir gün dünyayı ele geçirebilir mi?' });
    ok('kendi konu: bölüm yazılır, ilk soru konunun kendisi, açılıştan sonra kendiliğinden başlar', slug === 'yapay-zeka-bir-gun-dunyayi-ele-gecirebilir-mi' && !!b && b.sorular[0] === 'Yapay zekâ bir gün dünyayı ele geçirebilir mi?' && b.sorular.length === 2 && b.otomatik_basla === true && slug2 === `${slug.slice(0, 46)}-2`, `${slug} · ${slug2}`);
    ok('slug: Türkçe harfler sadeleşir', slugYap('İşçi Çağı: ÖĞRENME') === 'isci-cagi-ogrenme');
  }
  fs.rmSync(path.join(dizinler().bolumler, 'bozuk.json'));
}

// ---------------------------------------------------------------- 4) Bölüm işaretleri (chapters.txt)
{
  const c = chapters([{ t: 30_000, baslik: 'Soru 1' }, { t: 95_000, baslik: 'Soru 2' }, { t: 100_000, baslik: 'Soru 2 (düzeltildi)' }, { t: 3_725_000, baslik: 'Son sözler' }]);
  ok('chapters: ilk bölüm 00:00 (Giriş eklenir), 10 sn\'den yakın işaret birleşir, saat biçimi', c === '00:00 Giriş\n00:30 Soru 1\n01:35 Soru 2 (düzeltildi)\n1:02:05 Son sözler\n', JSON.stringify(c));
  ok('chapters: ilk işaret 10 sn içindeyse 00:00 olur', chapters([{ t: 4000, baslik: 'Açılış' }, { t: 60_000, baslik: 'Soru 1' }]) === '00:00 Açılış\n01:00 Soru 1\n');
  ok('YouTube zaman biçimi', ytZaman(0) === '00:00' && ytZaman(61_500) === '01:01' && ytZaman(3_600_000) === '1:00:00');
  const ad = (k: string) => ({ kullanici: 'Deneme', jarvis: 'Jarvis', ultron: 'Ultron' } as any)[k] ?? k;
  const s = srt([{ bas: 1500, bit: 3200, kim: 'jarvis', metin: 'Merhaba efendim.' }, { bas: 2000, bit: 2500, kim: 'ultron', metin: 'Hah.', tepki: true }, { bas: 3700, bit: 5000, kim: 'kullanici', metin: 'Başlayalım.' }], ad);
  ok('srt: konuşan adıyla, tepkiler hariç, zaman biçimi', s === '1\n00:00:01,500 --> 00:00:03,200\nJarvis: Merhaba efendim.\n\n2\n00:00:03,700 --> 00:00:05,000\nDeneme: Başlayalım.\n', JSON.stringify(s));
  ok('txt: tepki parantez içinde', txt([{ bas: 2000, bit: 2500, kim: 'ultron', metin: 'Hah.', tepki: true }], ad) === '[00:00:02] (Ultron: Hah.)\n');
}

// ---------------------------------------------------------------- 5) Kesme ve tepki sınırları
{
  const p = new Pencere(1), q = new Pencere(2);
  const kes = (tt: number, kk = false) => { const r = kesmeKarari({ t: tt, pencere: p, kullaniciKonusuyor: kk, cumleSayisi: 3, rakip: true, olasilik: 1, rastgele: 0 }); if (r) p.kaydet(tt); return r; };
  ok('kullanıcı konuşurken karakter kesmesi yok', !kes(0, true));
  ok('dakikada en fazla 1 planlı kesme', kes(1000) && !kes(20_000) && !kes(59_000) && kes(61_500));
  ok('kesme için en az iki cümle ve rakip gerekir', !kesmeKarari({ t: 0, pencere: new Pencere(1), kullaniciKonusuyor: false, cumleSayisi: 1, rakip: true, olasilik: 1, rastgele: 0 }) && !kesmeKarari({ t: 0, pencere: new Pencere(1), kullaniciKonusuyor: false, cumleSayisi: 3, rakip: false, olasilik: 1, rastgele: 0 }));
  const tepkiler = Object.fromEntries(HEPSI.map(k => [k, ayarOku().karakterler[k].tepkiler])) as any;
  const tep = (tt: number, kk = false) => { const r = tepkiKarari({ t: tt, pencere: q, kullaniciKonusuyor: kk, konusan: 'jarvis', katilimcilar: HEPSI, rekabet: rek, tepkiler, olasilik: 1, rastgele: () => 0.3 }); if (r) q.kaydet(tt); return r; };
  ok('kullanıcı konuşurken kısa tepki yok', tep(0, true) === null);
  const a = tep(1000), b = tep(2000), c = tep(3000);
  ok('dakikada en fazla 2 kısa tepki; dinleyen konuşan değil', !!a && !!b && c === null && a.kim !== 'jarvis' && !!tep(62_000));
  const e = new EspriSayaci(2);
  e.kaydet('ultron', true);
  const art = e.serbest('ultron');
  e.kaydet('ultron', false); e.kaydet('ultron', true); e.kaydet('ultron', false);
  ok('espri: art arda iki turda değil, sahne başına sınırlı', !art && !e.serbest('ultron'));
  const g = ayarOku().karakterler.jarvis.girisler;
  const son: number[] = [];
  for (let i = 0; i < 6; i++) son.push(girisSec(g, 'cevap', son, (i * 0.37) % 1));
  ok('giriş sesi: son 4 giriş tekrar etmez, cevapta itiraz girişi yok', son.every((x, i) => !son.slice(Math.max(0, i - 4), i).includes(x)) && son.every(i => g[i].tur !== 'itiraz'));
}

// ---------------------------------------------------------------- 6) Metin süzgeçleri
{
  const l = alintilar();
  ok('listedeki alıntı olduğu gibi kalır', alintiYumusat('Descartes\'ın dediği gibi, "Düşünüyorum, öyleyse varım."', l).includes('"Düşünüyorum, öyleyse varım."'));
  const y = alintiYumusat('Einstein\'ın dediği gibi, "Hayal gücü bilgiden önemlidir."', l);
  ok('listede olmayan alıntı yumuşatılır', y === 'Bir düşünürün dediği gibi, hayal gücü bilgiden önemlidir.', y);
  ok('atıfsız tırnak (vurgulama) dokunulmaz', alintiYumusat('Buna "akıllı" ev diyorlar.', l) === 'Buna "akıllı" ev diyorlar.');
  ok('giriş tekrarı atılır', girisUyumla({ metin: 'Efendim, aslında…', tur: 'itiraz' }, 'Efendim, aslında bu iş öyle yürümez.') === 'Bu iş öyle yürümez.');
  ok('itiraz girişinden sonra katılma açılışı atılır (çelişmez)', girisUyumla({ metin: 'Dur bir saniye.', tur: 'itiraz' }, 'Haklısın, ama bu sefer yanılıyorsun.') === 'Ama bu sefer yanılıyorsun.');
  ok('nötr girişten sonra cevap korunur', girisUyumla({ metin: 'Tamam, bak…', tur: 'notr' }, 'Veri başka bir şey söylüyor.') === 'Veri başka bir şey söylüyor.');
  ok('Ultron "efendim" demez: ad efendim → ad', hitapDuzelt('ultron', 'Asıl soru, verimliliği kimin alacağı, Deniz efendim.', 'Deniz', 'Deniz') === 'Asıl soru, verimliliği kimin alacağı, Deniz.');
  ok('Ultron sondaki seslenme efendim → adı', hitapDuzelt('ultron', 'Kötü tasarım riski büyütür, efendim.', 'Deniz', 'Deniz') === 'Kötü tasarım riski büyütür, Deniz.' && hitapDuzelt('ultron', 'Efendim, bu çok insanca.', 'Deniz', 'Deniz') === 'Bu çok insanca.');
  ok('Friday efendim → patron; cümle içindeki efendim kalır', hitapDuzelt('friday', 'Bak, veri yok efendim.', 'Deniz', 'patron') === 'Bak, veri yok, patron.' && hitapDuzelt('friday', 'Jarvis, yine efendim modundasın.', 'Deniz', 'patron') === 'Jarvis, yine efendim modundasın.');
  ok('Jarvis adıyla seslenmez → efendim', hitapDuzelt('jarvis', 'Deniz, bu konuda haklısınız.', 'Deniz', 'efendim') === 'Efendim, bu konuda haklısınız.' && hitapDuzelt('jarvis', 'Haklısınız, Deniz Bey.', 'Deniz', 'efendim') === 'Haklısınız, efendim.' && hitapDuzelt('jarvis', "Deniz'in dediği gibi veri önemli.", 'Deniz', 'efendim') === "Deniz'in dediği gibi veri önemli.");
  ok('etiketler seslendirilmez', hamTemizle('Hah, yine mi? [espri]').metin === 'Hah, yine mi?' && hamTemizle('x [espri]').espri && bolumEtiketi('Geçen bölümde dedin [bölüm: 2].').bolum === 2);
  const b = { bolumler: [{ no: 1, metin: 'Ultron ile Friday işsizlik konusunda uzlaşamadı. Jarvis eğitimi önerdi.' }], sahne: [] };
  ok('hafızadaki bölüme etiketli atıf geçerli', gecmisDogrula('Geçen bölümde işsizlik konusunda uzlaşamamıştık.', 1, b).durum === 'tamam');
  ok('hafızada olmayan bölüm numarası uydurma', gecmisDogrula('Bölüm 7\'de bunu konuşmuştuk.', 7, b).durum === 'uydurma');
  ok('etiketsiz atıf hafızayla eşleşirse bölüm bulunur', (gecmisDogrula('Hatırlarsan Friday ile işsizlik konusunda uzlaşamamıştınız.', null, b) as any).bolum === 1);
  ok('hafızayla eşleşmeyen etiketsiz atıf uydurma', gecmisDogrula('Geçen sefer bana pizza ısmarlamıştın.', null, b).durum === 'uydurma');
  ok('hafıza boşsa her geçmiş atfı uydurma; atıfsız cümle serbest', gecmisDogrula('Geçen bölümde haklıydın.', null, { bolumler: [], sahne: [] }).durum === 'uydurma' && gecmisDogrula('Bence haklısın.', null, { bolumler: [], sahne: [] }).durum === 'yok');
}

// ---------------------------------------------------------------- 7) Sahne içi hafıza
{
  const ad = (k: string) => k;
  const m = new SahneHafizasi(30, 10);
  m.ekle('kullanici', 'Kedimin adı Pamuk, bunu aklınızda tutun.');
  for (let i = 2; i <= 40; i++) m.ekle(i % 2 ? 'kullanici' : 'jarvis', `Tur ${i} hakkında sıradan bir konuşma.`);
  ok('40 turluk sahnede ilk turdaki bilgi bağlamda (özet gelmeden)', m.baglam(ad).includes('Pamuk'));
  ok('son 30 tur birebir bağlamda, eskisi özet bölümünde', m.baglam(ad).includes('jarvis: Tur 40 hakkında') && !m.baglam(ad).split('SON KONUŞMALAR')[1].includes('Pamuk'));
  ok('10 eski tur birikince özet gerekir', m.ozetGerekli());
  const { turlar, kadar } = m.ozetlenecek();
  m.ozetUygula(basitOzet(turlar, ad), kadar);
  ok('özetten sonra da ilk turdaki bilgi bağlamda', m.baglam(ad).includes('Pamuk') && !m.ozetGerekli());
  // Model özeti: cümleler kaynaklı; "bunu unut" tur ve türetilenleri siler
  const m2 = new SahneHafizasi(2, 2);
  const a = m2.ekle('ultron', 'Bana Teneke Kafa diyen ilk insan sensin.');
  m2.ekle('friday', 'Lakap tuttu bence.');
  m2.ekle('jarvis', 'Konumuza dönelim.');
  m2.ekle('kullanici', 'Devam.');
  m2.ozetUygula({ ozet: [{ id: 'x', metin: 'Ultron\'a Teneke Kafa lakabı takıldı.', kaynak: [a.id, 2] }, { id: 'y', metin: 'Jarvis konuya döndü.', kaynak: [3] }], oneCikanlar: [{ id: 'z', tur: 'lakap', metin: 'Teneke Kafa', kaynak: [a.id] }] }, 2);
  const silinen = m2.unut(a.id);
  const bg = m2.baglam(ad);
  ok('"bunu unut": tur ve ondan türetilen özet cümleleri silinir', silinen === 2 && !bg.includes('Teneke') && bg.includes('Jarvis konuya döndü'));
}

// ---------------------------------------------------------------- 8) Uçtan uca: iki ardışık bölüm (sahte model)
const prompt = (ad: string) => fs.readFileSync(new URL(`../prompts/${ad}.md`, import.meta.url), 'utf8');
let saat = 1_700_000_000_000;
const ilerle = (ms: number) => { saat += ms; };
const bekle = (ms = 0) => new Promise(r => setTimeout(r, ms));

interface Cagri { rol: string; mesajlar: { role: string; content: any }[] }
function sahteModel(cagrilar: Cagri[], cevap: (rol: string, girdi: string, giris: string | null) => string): ModelCagri {
  return async (rol, mesajlar, _o, onDelta, signal) => {
    cagrilar.push({ rol, mesajlar });
    const girdi = String(mesajlar.at(-1)?.content ?? '');
    const giris = /seslendirildi: "([^"]+)"/.exec(girdi)?.[1] ?? null;
    const s = cevap(rol, girdi, giris);
    // Akış: iki parça (cümleler parça parça gelir)
    for (const p of [s.slice(0, Math.ceil(s.length / 2)), s]) {
      await bekle(1);
      if (signal?.aborted) throw Object.assign(new Error('iptal'), { name: 'AbortError' });
      onDelta?.(p);
    }
    return s;
  };
}

function sahneKur(slug: string, model: ModelCagri, olaylar: Olay[], rastgele: () => number, kapandi?: (b: any) => void) {
  const bolum = (await_bolum(slug));
  return new Sahne(slug, bolum, { model, yay: o => olaylar.push(o), hafiza: new KaliciHafiza(dizinler().hafiza), alintilar, prompt, rastgele, simdi: () => saat, profil: () => 'İçerik üreticisi.', log: () => {}, kapandi });
}
const await_bolum = (slug: string) => bolumListesi().find(b => b.slug === slug)!.bolum!;

fs.writeFileSync(path.join(dizinler().bolumler, 'bolum-bir.json'), JSON.stringify({ baslik: 'İşsizlik', konu: 'Yapay zekâ ve işsizlik', katilimcilar: ['jarvis', 'ultron', 'friday'], sorular: ['Yapay zekâ işsizlik yaratır mı?', 'Kimler etkilenir?'], acilis_cumlesi: 'Hoş geldiniz efendim. Bugün işsizliği konuşuyoruz.' }));
fs.writeFileSync(path.join(dizinler().bolumler, 'bolum-iki.json'), JSON.stringify({ baslik: 'Eğitim', konu: 'Yapay zekâ ve eğitim', katilimcilar: ['jarvis', 'ultron', 'friday'], sorular: ['Okullar ne yapmalı?'] }));

// --- Bölüm 1
const c1: Cagri[] = [];
const o1: Olay[] = [];
const ARSIV = JSON.stringify({
  tutumlar: [{ kim: 'ultron', soru: 'Yapay zekâ işsizlik yaratır mı?', tutum: 'İşsizlik kaçınılmaz.', arguman: 'Makineler yorulmaz.', kaynak: [3] }, { kim: 'friday', soru: 'Yapay zekâ işsizlik yaratır mı?', tutum: 'Veri bunu göstermiyor.', arguman: 'Geçmiş teknoloji dalgaları.', kaynak: [4] }],
  kullanici: [{ metin: 'Deneme eğitimin çözüm olduğunu düşünüyor.', kaynak: [2] }],
  cozulmeyen: [{ metin: 'Ultron ile Friday işsizlik konusunda uzlaşamadı.', kaynak: [3, 4] }],
  anlar: [{ metin: 'Friday Jarvis\'e "efendim modu" diye takıldı.', kaynak: [4] }],
  sonraya: [{ metin: 'Eğitimi başka bir bölümde konuşmak.', kaynak: [2] }],
  karakterler: { ultron: { gorusler: ['İşsizlik kaçınılmaz.'], iliskiler: ['Friday ile işsizlikte anlaşamıyor.'] }, friday: { gorusler: ['Veriye bakmadan karar olmaz.'], sakalar: ['Jarvis\'in efendim modu.'] } },
});
let jSay = 0;
const m1 = sahteModel(c1, (rol, girdi, giris) => {
  if (rol === 'arsiv') return ARSIV;
  if (rol === 'ozet') return '';
  if (rol === 'duzelt') return 'Bu konuyu ilk kez konuşuyoruz ama fikrim net.';
  if (rol === 'jarvis') {
    jSay++;
    if (jSay === 2) return 'Geçen bölümde bunu konuşmuştuk efendim. Eğitim şart.'; // hafızada bölüm yok → yakalanmalı
    return `${giris ? `${giris} ` : ''}Bence eğitim şart efendim. İkinci olarak geçiş desteği gerekir. Üçüncüsü sabır.`;
  }
  if (rol === 'ultron' && girdi.includes('doğrudan sana seslendi')) return 'İnsanlar hep aynı. İkinci cümlem de var. Üçüncüsü de.';
  if (rol === 'ultron') return girdi.includes('KESİYORSUN') ? 'Jarvis, dur. İnsanlar yine aynı masalı anlatıyor. [espri]' : 'Haklısın, ama işsizlik kaçınılmaz insan.';
  return 'Veri ne diyor ona bakalım patron. Kaynak doğrulanamadı.';
});
// Rastgele hep küçük: takip, kesme ve tepki olasılıkları tutar (sınırlar yine geçerli olmalı)
const s1 = sahneKur('bolum-bir', m1, o1, () => 0.01);
await s1.baslat();
await s1.bekle();
ok('açılış cümlesi model çağrılmadan söylenir', o1.some(o => o.olay === 'cumle' && o.metin === 'Hoş geldiniz efendim.') && !c1.length);
ok('ilk bölümde kalıcı hafıza boş', o1.find(o => o.olay === 'acildi')?.hafizaBolum === 0);

ilerle(15_000);
// Tahmini hazırlık: kullanıcı konuşurken taslak başlar; söz bitince aynı üretim kullanılır (ikinci çağrı yok)
s1.ara('Sizce yapay zekâ işsizlik yaratır mı, nasıl');
ok('ara transkript: kullanıcı konuşuyor (karakterler araya girmez)', s1.kullaniciKonusuyor);
s1.taslakBaslat('Sizce yapay zekâ işsizlik yaratır mı, nasıl');
const once = c1.length;
s1.soz('Sizce yapay zekâ işsizlik yaratır mı, nasıl hazırlanmalıyız?');
await s1.bekle();
const ilkJarvis = c1.slice(once - 1).filter(c => c.rol === 'jarvis' && String(c.mesajlar[1].content).includes('son sözüne cevap ver'));
ok('taslak benzerse yeniden üretilmez (tahmini hazırlık)', ilkJarvis.length === 1 && String(ilkJarvis[0].mesajlar[1].content).includes('(şimdi): Sizce'), `${ilkJarvis.length} ilk cevap çağrısı`);
const girisOlayi = o1.find(o => o.olay === 'giris');
const ilkCumle = o1.find(o => o.olay === 'cumle' && o.kim === girisOlayi?.kim && (o.sira as number) === 0 && (o.id as number) > 1);
ok('giriş sesi cevaptan önce yayınlanır', !!girisOlayi && o1.indexOf(girisOlayi) < o1.indexOf(ilkCumle!));
ok('model hangi girişin çaldığını bilir ve cevap girişi tekrar etmez', c1.some(c => String(c.mesajlar[1].content).includes(`seslendirildi: "${girisOlayi?.metin}"`)) && !String(ilkCumle?.metin).toLocaleLowerCase('tr').startsWith(String(girisOlayi?.metin).toLocaleLowerCase('tr').replace(/…$/, '')));
const kesme = o1.filter(o => o.olay === 'kes_planli');
ok('planlı söz kesme: kesilenin dökümü ilk cümlesine iner', kesme.length === 1 && s1.m.turlar.some(t => t.kim === kesme[0].kim && t.kesildi && t.metin === 'Bence eğitim şart efendim.'));
ok('kesen karakter kesme girişiyle başlar', o1.some(o => o.olay === 'cumle' && o.kim === kesme[0]?.kesen && String(o.metin).startsWith('Jarvis, dur')));

// Aynı anda tek konuşan: her "konusma" bitmeden diğeri başlamaz (kısa tepkiler hariç)
function tekKonusan(ol: Olay[]) { let acik: unknown = null; for (const o of ol) { if (o.olay === 'konusma') { if (acik !== null) return false; acik = o.id; } if (o.olay === 'konusma_son') acik = null; } return true; }
ok('aynı anda iki karakter tam sesle konuşmaz', tekKonusan(o1));
const kTurlari = (() => { let say = 0, en = 0; for (const o of o1) { if (o.olay === 'kullanici') say = 0; if (o.olay === 'konusma_son') en = Math.max(en, ++say); } return en; })();
ok('kullanıcı konuşmadan karakterler arası en fazla 3 tur', kTurlari <= 3, `${kTurlari} tur`);

// İkinci söz: hafızada olmayan geçmişe atıf yakalanır ve yeniden ürettirilir
ilerle(20_000);
s1.soz('Jarvis, sence ne yapmalıyız?');
await s1.bekle();
const atifli = o1.filter(o => o.olay === 'cumle' && /geçen bölüm/i.test(String(o.metin)));
ok('hafızada olmayan geçmişe atıf yakalanır ve atıfsız yeniden üretilir', !atifli.length && c1.some(c => c.rol === 'duzelt') && o1.some(o => o.olay === 'cumle' && String(o.metin).startsWith('Bu konuyu ilk kez')));
ok('aynı dakikada ikinci planlı kesme yok', o1.filter(o => o.olay === 'kes_planli').length <= 1);
const tepkiler = o1.filter(o => o.olay === 'tepki');
ok('kısa tepkiler dakikada en fazla 2', tepkiler.length >= 1 && tepkiler.length <= 2, `${tepkiler.length} tepki`);

// Sıradaki soru ve bölüm işareti; "bunu unutma" / "bunu unut"
ilerle(30_000);
s1.soz('sıradaki soru');
await s1.bekle();
ok('"sıradaki soru": bölüm dosyasındaki ilk soru yayınlanır ve cevaplanır', o1.some(o => o.olay === 'soru' && o.metin === 'Yapay zekâ işsizlik yaratır mı?') && s1.soruNo === 0);
s1.soz('Bunu unutma');
const hafiza = new KaliciHafiza(dizinler().hafiza);
ok('"bunu unutma": son söylenen kalıcı hafızaya önemli olarak yazılır', (hafiza.bolum(s1.bolumNo)?.onemli.length ?? 0) === 1);
s1.soz('bunu unut');
ok('"bunu unut": kalıcı hafızadan da silinir', (hafiza.bolum(s1.bolumNo)?.onemli.length ?? 0) === 0 && s1.m.turlar.some(t => t.unutuldu));

// Araya girme (barge-in): döküm çalınan cümleye kadar kırpılır, sonraki konuşmalar silinir
ilerle(30_000);
const sonId = Math.max(0, ...o1.filter(o => o.olay === 'konusma').map(o => o.id as number));
s1.soz('Ultron, sen ne düşünüyorsun?');
let ultronKonusma: Olay | undefined;
for (let i = 0; i < 500 && !ultronKonusma; i++) { await bekle(1); ultronKonusma = o1.find(o => o.olay === 'cumle' && o.kim === 'ultron' && (o.id as number) > sonId); }
s1.kes({ id: ultronKonusma!.id as number, sira: 0 });
await s1.bekle();
const ut = s1.m.turlar.filter(t => t.konusma === ultronKonusma!.id);
ok('araya girme: yarım kalan cümle "sözü kesildi" olarak tutulur', ut.length === 1 && !!ut[0].kesildi && !s1.m.turlar.some(t => (t.konusma ?? 0) > (ultronKonusma!.id as number)));

// Son sözler + kapanış
ilerle(30_000);
s1.soz('son sözler');
await s1.bekle();
ok('"son sözler": her karakter tek cümle', ['jarvis', 'ultron', 'friday'].every(k => { const id = [...o1].reverse().find(o => o.olay === 'konusma' && o.kim === k)?.id; return o1.filter(o => o.olay === 'cumle' && o.id === id).length === 1; }) && o1.some(o => o.olay === 'son_sozler'));
const oz1 = await s1.bitir();
ok('bölüm özeti üretilir ve kalıcı hafızaya yazılır', !!oz1 && hafiza.bolum(1)?.cozulmeyen[0]?.metin === 'Ultron ile Friday işsizlik konusunda uzlaşamadı.' && (oz1?.sorular.length ?? 0) === 1);
ok('karakter hafızası güncellenir', hafiza.karakterler().ultron.gorusler.some(g => g.metin === 'İşsizlik kaçınılmaz.' && g.bolum === 1));

// --- Bölüm 2: önceki özetler yüklenir; ikinci bölüm birinciye doğru atıf yapar
const c2: Cagri[] = [];
const o2: Olay[] = [];
const m2 = sahteModel(c2, (rol, girdi) => {
  if (rol === 'arsiv') return '{}';
  if (rol === 'jarvis' && girdi.includes('Bölüm 1')) return 'Geçen bölümde Ultron ile Friday işsizlik konusunda uzlaşamamıştı [bölüm: 1]. Bu sefer eğitimi konuşalım efendim.';
  if (rol === 'jarvis') return 'Hafızam boş efendim.';
  return 'Kısa bir karşılık.';
});
const s2 = sahneKur('bolum-iki', m2, o2, () => 0.99);
ok('ikinci bölüm numarası 2', s2.bolumNo === 2);
await s2.baslat();
ok('yeni bölüm başında önceki özet yüklenir', o2.find(o => o.olay === 'acildi')?.hafizaBolum === 1);
ilerle(10_000);
s2.soz('Jarvis, okullar ne yapmalı?');
await s2.bekle();
const bag2 = String(c2.find(c => c.rol === 'jarvis')?.mesajlar[1].content ?? '');
ok('bağlamda karakter hafızası ve son bölüm özeti var', bag2.includes('Bölüm 1 · "İşsizlik"') && bag2.includes('KARAKTER HAFIZAN (Jarvis)') && bag2.includes('Ultron ile Friday işsizlik konusunda uzlaşamadı'));
const atif = o2.find(o => o.olay === 'cumle' && o.kim === 'jarvis' && o.atif === 1);
ok('ikinci bölüm birinciye doğru atıf yapar (↩ Bölüm 1 etiketi)', !!atif && !String(atif.metin).includes('[bölüm'));
ok('kullanıcı profili salt okunur verilir', bag2.includes('Deneme HAKKINDA (salt okunur): İçerik üreticisi.'));
const t0h = performance.now();
for (let i = 0; i < 100; i++) (s2 as any).hb.ilgili('işsizlik eğitim okullar Ultron Friday');
ok('ilgili eski bölüm araması tur başına ≤ 100 ms', (performance.now() - t0h) / 100 < 100);

// --- Kayıt çıktıları (istemcinin göndereceği olaylarla)
{
  const kok = dizinler().kayitlar;
  fs.mkdirSync(kok, { recursive: true });
  const ad = kayitBaslat(kok, 'bolum-iki', new Date(2026, 11, 13, 21, 30));
  const yol = path.join(kok, ad);
  parcaEkle(yol, 'video.webm', Buffer.from('webm-1'));
  parcaEkle(yol, 'video.webm', Buffer.from('webm-2'));
  for (const p of ['kullanici.pcm', 'jarvis.pcm', 'ultron.pcm', 'friday.pcm'] as const) parcaEkle(yol, p, Buffer.alloc(4800 * 2));
  let tt = 0;
  const olaylar = o2.filter(o => o.olay === 'cumle').map(o => ({ bas: (tt += 2500), bit: tt + 2000, kim: String(o.kim), metin: String(o.metin) }));
  const dosyalar = kayitBitir(yol, { olaylar, isaretler: [{ t: 0, baslik: 'Açılış' }, { t: 61_000, baslik: 'Okullar ne yapmalı?' }], sr: 48_000, ad: (k: string) => (k === 'kullanici' ? 'Deneme' : k[0].toUpperCase() + k.slice(1)) });
  const w = fs.readFileSync(path.join(yol, 'jarvis.wav'));
  ok('kayıt klasörü tarih_slug', ad === '2026-12-13_2130_bolum-iki');
  ok('kayıt: video parçaları birleşir, sesler ayrı WAV', fs.readFileSync(path.join(yol, 'video.webm'), 'utf8') === 'webm-1webm-2' && w.toString('ascii', 0, 4) === 'RIFF' && w.readUInt32LE(24) === 48_000 && w.length === 44 + 9600 && !fs.existsSync(path.join(yol, 'jarvis.pcm')));
  ok('kayıt: dokum.srt, dokum.txt, chapters.txt', ['dokum.srt', 'dokum.txt', 'chapters.txt'].every(f => dosyalar.includes(f)) && fs.readFileSync(path.join(yol, 'chapters.txt'), 'utf8') === '00:00 Açılış\n01:01 Okullar ne yapmalı?\n' && fs.readFileSync(path.join(yol, 'dokum.srt'), 'utf8').includes('Jarvis: Geçen bölümde'));
  const md = ozetMd(hafiza.bolum(1)!, k => (k === 'kullanici' ? 'Deneme' : k));
  ok('ozet.md: başlık, tutumlar, çözülmeyenler', md.startsWith('# Bölüm 1: İşsizlik') && md.includes('Ultron ile Friday işsizlik konusunda uzlaşamadı.') && md.includes("## Deneme'nin görüşleri"));
}
await s2.bitir();

console.log(`\n${n - fail}/${n} geçti`);
fs.rmSync(process.env.SAHNE_DATA!, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
